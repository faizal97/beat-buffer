import type { Beatmap, Direction, Grade } from '../types/beatmap';
import type { GamePhase, ActiveRound, JudgmentResult, GameSnapshot } from './GameState';
import { getEffectiveConfig } from '../types/beatmap';
import { TimingEngine } from './TimingEngine';
import { TimingBar } from './TimingBar';
import { ScoreManager } from './ScoreManager';
import { InputManager } from './InputManager';
import { BeatmapRunner } from './BeatmapRunner';

const COUNTDOWN_BEATS = 3;
const SHOWING_BEATS = 0;
const JUDGMENT_BEATS = 1;

export class GameEngine {
  private _timing: TimingEngine;
  private _score: ScoreManager;
  private _input: InputManager;
  private _runner: BeatmapRunner;

  private _phase: GamePhase = 'countdown';
  private _phaseStartBeat: number = 0;
  private _activeRound: ActiveRound | null = null;
  private _lastJudgment: JudgmentResult | null = null;
  private _lastJudgmentTimeMs: number = 0;
  private _judgmentId: number = 0;
  private _countdownValue: number = 3;
  private _playingStartMs: number = 0;
  private _transitionPassesRemaining: number = 0;
  private _transitionStartMs: number = 0;
  private _started: boolean = false;

  constructor(beatmap: Beatmap) {
    this._timing = new TimingEngine(beatmap.defaultConfig.bpm, beatmap.startOffset);
    this._score = new ScoreManager();
    this._input = new InputManager();
    this._runner = new BeatmapRunner(beatmap);
  }

  start(currentTimeMs: number): void {
    this._timing.start(currentTimeMs);
    this._phase = 'countdown';
    this._phaseStartBeat = 0;
    this._started = true;
  }

  onKeyDown(direction: Direction, _timeMs: number): void {
    if (this._phase !== 'playing') return;
    this._input.processArrow(direction);
  }

  onSpacebar(timeMs: number): void {
    if (this._phase !== 'playing') return;
    this._resolveSpacebar(timeMs);
  }

  getSnapshot(currentTimeMs: number): GameSnapshot {
    if (this._started) {
      this._update(currentTimeMs);
    }

    const currentBeat = this._started ? this._timing.getCurrentBeat(currentTimeMs) : 0;

    return {
      phase: this._phase,
      currentBeat,
      activeRound: this._activeRound,
      judgment: this._lastJudgment,
      judgmentAgeMs: this._lastJudgment ? Math.max(0, currentTimeMs - this._lastJudgmentTimeMs) : 0,
      judgmentId: this._judgmentId,
      score: this._score.totalScore,
      combo: this._score.combo,
      maxCombo: this._score.maxCombo,
      level: this._activeRound?.event.level ?? 0,
      marker: this._runner.lastMarker,
      countdownValue: this._countdownValue,
      arrowStates: this._input.getArrowStates(),
      timingBarProgress: this._getTimingBarProgress(currentTimeMs),
      isComplete: this._phase === 'game_over',
    };
  }

  private _update(currentTimeMs: number): void {
    const beat = this._timing.getCurrentBeat(currentTimeMs);

    let transitioned = true;
    let maxIterations = 20;
    while (transitioned && maxIterations-- > 0) {
      transitioned = false;
      const elapsed = beat - this._phaseStartBeat;

      switch (this._phase) {
        case 'countdown':
          this._countdownValue = Math.max(0, Math.ceil(COUNTDOWN_BEATS - elapsed));
          if (elapsed >= COUNTDOWN_BEATS) {
            this._loadNextRound(this._phaseStartBeat + COUNTDOWN_BEATS, currentTimeMs);
            transitioned = true;
          }
          break;

        case 'showing_pattern':
          if (elapsed >= SHOWING_BEATS) {
            this._phase = 'playing';
            this._phaseStartBeat = this._phaseStartBeat + SHOWING_BEATS;
            this._playingStartMs = currentTimeMs - (elapsed - SHOWING_BEATS) * this._timing.beatDurationMs;
            transitioned = true;
          }
          break;

        case 'playing': {
          const barDurationMs = this._getBarDurationMs();
          const barElapsed = currentTimeMs - this._playingStartMs;
          if (barElapsed >= barDurationMs) {
            const offsetMs = TimingBar.getOffsetFromPerfect(barDurationMs, barDurationMs);
            this._resolveAsGrade('miss', offsetMs, currentTimeMs);
            transitioned = true;
          }
          break;
        }

        case 'judgment':
          if (elapsed >= JUDGMENT_BEATS) {
            this._enterTransitionOrNextRound(this._phaseStartBeat + JUDGMENT_BEATS, currentTimeMs);
            transitioned = true;
          }
          break;

        case 'transition': {
          const barDurationMs = this._getBarDurationMs();
          const barElapsed = currentTimeMs - this._transitionStartMs;
          if (barElapsed >= barDurationMs) {
            this._transitionPassesRemaining--;
            if (this._transitionPassesRemaining > 0) {
              // Start another empty sweep
              this._transitionStartMs = this._transitionStartMs + barDurationMs;
              transitioned = true;
            } else {
              // All passes done — load next round
              const newBeat = this._phaseStartBeat + elapsed;
              this._loadNextRound(newBeat, currentTimeMs);
              transitioned = true;
            }
          }
          break;
        }

        case 'skipped':
          if (elapsed >= 1) {
            this._loadNextRound(this._phaseStartBeat + 1, currentTimeMs);
            transitioned = true;
          }
          break;

        case 'next_round':
          this._loadNextRound(beat, currentTimeMs);
          transitioned = true;
          break;

        case 'game_over':
          break;
      }
    }
  }

  private _loadNextRound(beat: number, currentTimeMs: number): void {
    const round = this._runner.nextRound();
    if (!round) {
      this._phase = 'game_over';
      return;
    }

    const runnerConfig = this._runner.currentConfig;
    const config = getEffectiveConfig(runnerConfig, round);

    if (runnerConfig.bpm !== this._timing.bpm) {
      this._timing.setBpm(runnerConfig.bpm, currentTimeMs);
    }

    this._activeRound = { event: round, config, startBeat: beat };
    this._input.setPattern(round.arrows);

    this._phase = 'showing_pattern';
    this._phaseStartBeat = beat;
  }

  /** After judgment, enter transition passes or go directly to next round. */
  private _enterTransitionOrNextRound(beat: number, currentTimeMs: number): void {
    const level = this._activeRound?.event.level ?? 1;
    const configuredPasses = this._activeRound?.event.recoveryPasses;
    const basePasses = configuredPasses ?? (level >= 6 ? 1 : 0);

    // Miss+skip adds 1 more pass for the skipped round
    const didSkip = this._lastJudgment?.grade === 'miss'
      && (this._activeRound?.config.missSkipsNext ?? true);
    const totalPasses = basePasses + (didSkip ? 1 : 0);

    if (totalPasses > 0) {
      this._phase = 'transition';
      this._phaseStartBeat = beat;
      this._transitionPassesRemaining = totalPasses;
      this._transitionStartMs = currentTimeMs - (this._timing.getCurrentBeat(currentTimeMs) - beat) * this._timing.beatDurationMs;
    } else {
      this._loadNextRound(beat, currentTimeMs);
    }
  }

  private _resolveSpacebar(timeMs: number): void {
    const barDurationMs = this._getBarDurationMs();
    const barElapsed = timeMs - this._playingStartMs;
    const offsetMs = TimingBar.getOffsetFromPerfect(barElapsed, barDurationMs);

    const config = this._activeRound?.config ?? this._runner.currentConfig;
    const grade = TimingBar.calculateGrade(offsetMs, config);
    this._resolveAsGrade(grade, offsetMs, timeMs);
  }

  private _resolveAsGrade(grade: Grade, offsetMs: number, timeMs: number): void {
    const round = this._activeRound;
    if (!round) return;

    const correctArrows = this._input.correctCount;
    const totalArrows = this._input.patternLength;
    const level = round.event.level ?? 1;
    const scoreMultiplier = round.event.scoreMultiplier ?? 1;

    const points = this._score.scoreRound(grade, level, correctArrows, totalArrows, scoreMultiplier);

    this._lastJudgment = {
      grade,
      offsetMs,
      correctArrows,
      totalArrows,
      pointsEarned: points,
    };
    this._lastJudgmentTimeMs = timeMs;
    this._judgmentId++;

    this._phase = 'judgment';
    this._phaseStartBeat = this._timing.getCurrentBeat(timeMs);

    if (grade === 'miss' && (this._activeRound?.config.missSkipsNext ?? true)) {
      this._runner.skipNext();
    }
  }

  private _getBarDurationMs(): number {
    const beatsToInput = this._activeRound?.config.beatsToInput ?? 4;
    return beatsToInput * this._timing.beatDurationMs;
  }

  private _getTimingBarProgress(currentTimeMs: number): number {
    if (this._phase === 'playing') {
      const barDurationMs = this._getBarDurationMs();
      if (barDurationMs <= 0) return 1;
      return Math.max(0, (currentTimeMs - this._playingStartMs) / barDurationMs);
    }
    if (this._phase === 'judgment') {
      // Ball overshoots past bar end
      const barDurationMs = this._getBarDurationMs();
      if (barDurationMs <= 0) return 1;
      return Math.max(0, (currentTimeMs - this._playingStartMs) / barDurationMs);
    }
    if (this._phase === 'transition') {
      // Ball sweeps 0→1 for each transition pass
      const barDurationMs = this._getBarDurationMs();
      if (barDurationMs <= 0) return 1;
      const elapsed = currentTimeMs - this._transitionStartMs;
      return Math.max(0, Math.min(1, elapsed / barDurationMs));
    }
    return 0;
  }
}

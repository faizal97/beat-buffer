import type { Beatmap, Direction, Grade, GameConfig, RoundEvent } from '../types/beatmap';
import type { GamePhase, ActiveRound, JudgmentResult, GameSnapshot } from './GameState';
import { getEffectiveConfig } from '../types/beatmap';
import { TimingEngine } from './TimingEngine';
import { TimingBar } from './TimingBar';
import { ScoreManager } from './ScoreManager';
import { InputManager } from './InputManager';
import { BeatmapRunner } from './BeatmapRunner';

const COUNTDOWN_BEATS = 3;
const SHOWING_BEATS = 1;
const JUDGMENT_BEATS = 1;

export class GameEngine {
  private _timing: TimingEngine;
  private _score: ScoreManager;
  private _input: InputManager;
  private _runner: BeatmapRunner;
  private _lockToEventBeats: boolean;
  private _usePreBeatAnchor: boolean;
  private _timelineMarkers: Array<{ beat: number; label: string }>;
  private _timelineMarkerIndex: number = 0;
  private _activeTimelineMarker: string | null = null;
  private _timelineBeatOffset: number | null = null;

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
  private _transitionTargetBeat: number | null = null;
  private _started: boolean = false;

  constructor(beatmap: Beatmap) {
    this._timing = new TimingEngine(beatmap.defaultConfig.bpm, beatmap.startOffset);
    this._score = new ScoreManager();
    this._input = new InputManager();
    this._runner = new BeatmapRunner(beatmap);
    this._lockToEventBeats = beatmap.lockToEventBeats ?? false;
    this._usePreBeatAnchor = beatmap.usePreBeatAnchor ?? true;
    this._timelineMarkers = beatmap.timeline
      .filter((event): event is Extract<typeof event, { type: 'marker' }> => event.type === 'marker')
      .map((event) => ({ beat: event.beat, label: event.label }))
      .sort((a, b) => a.beat - b.beat);
    this._warnPotentialOverdueRounds(beatmap);
  }

  start(currentTimeMs: number): void {
    this._timing.start(currentTimeMs);
    this._phase = 'countdown';
    this._phaseStartBeat = 0;
    this._timelineMarkerIndex = 0;
    this._activeTimelineMarker = null;
    this._timelineBeatOffset = null;
    this._transitionTargetBeat = null;
    this._started = true;
  }

  onKeyDown(direction: Direction, _timeMs: number): void {
    if (this._phase !== 'playing' && this._phase !== 'showing_pattern') return;
    this._input.processArrow(direction);
  }

  onSpacebar(timeMs: number): void {
    // Spacebar is only valid after the full arrow pattern is completed.
    if (this._phase !== 'playing' || !this._input.isComplete) return;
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
      perfectCenterBeat: this._getPerfectCenterBeat(),
      activeRound: this._activeRound,
      judgment: this._lastJudgment,
      judgmentAgeMs: this._lastJudgment ? Math.max(0, currentTimeMs - this._lastJudgmentTimeMs) : 0,
      judgmentId: this._judgmentId,
      score: this._score.totalScore,
      combo: this._score.combo,
      maxCombo: this._score.maxCombo,
      level: this._activeRound?.event.level ?? 0,
      marker: this._activeTimelineMarker ?? this._runner.lastMarker,
      countdownValue: this._countdownValue,
      arrowStates: this._input.getArrowStates(),
      timingBarProgress: this._getTimingBarProgress(currentTimeMs),
      isComplete: this._phase === 'game_over',
    };
  }

  private _update(currentTimeMs: number): void {
    const beat = this._timing.getCurrentBeat(currentTimeMs);
    this._updateTimelineMarker(beat);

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
          if (elapsed >= this._getShowingBeats()) {
            this._phase = 'playing';
            this._phaseStartBeat = this._phaseStartBeat + this._getShowingBeats();
            this._playingStartMs = currentTimeMs - (elapsed - this._getShowingBeats()) * this._timing.beatDurationMs;
            transitioned = true;
          }
          break;

        case 'playing': {
          const barDurationMs = this._getBarDurationMs();
          const barElapsed = currentTimeMs - this._playingStartMs;
          const autoMissElapsedMs = this._getAutoMissElapsedMs(barDurationMs);
          if (barElapsed >= autoMissElapsedMs) {
            const perfectCenterOffsetMs = this._activeRound?.config.perfectCenterOffsetMs ?? 0;
            const perfectZonePosition = this._activeRound?.config.perfectZonePosition;
            const offsetMs = TimingBar.getOffsetFromPerfect(
              autoMissElapsedMs,
              barDurationMs,
              perfectCenterOffsetMs,
              perfectZonePosition,
            );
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
          if (this._transitionTargetBeat !== null) {
            if (beat >= this._transitionTargetBeat) {
              const targetBeat = this._transitionTargetBeat;
              this._transitionTargetBeat = null;
              this._loadNextRound(targetBeat, currentTimeMs);
              transitioned = true;
            }
            break;
          }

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
    if (this._lockToEventBeats && this._timelineBeatOffset !== null) {
      // Keep timeline sync strict: discard overdue rounds rather than rebasing.
      this._skipOverdueLockedRounds(beat);

      const nextBeat = this._runner.nextRoundBeat;
      if (nextBeat !== null) {
        const targetBeat = nextBeat + this._timelineBeatOffset;
        if (beat < targetBeat) {
          this._enterBeatLockedWait(beat, targetBeat, currentTimeMs);
          return;
        }
      }
    }

    const round = this._runner.nextRound();
    if (!round) {
      // Wait for the song to finish (outro) before ending the game
      const endBeat = this._lockToEventBeats && this._timelineBeatOffset !== null
        ? this._runner.endBeat + this._timelineBeatOffset
        : this._runner.endBeat;
      const beatsRemaining = endBeat - beat;
      if (beatsRemaining > 0) {
        if (this._lockToEventBeats) {
          this._enterBeatLockedWait(beat, endBeat, currentTimeMs);
        } else {
          const beatsPerPass = this._activeRound?.config.beatsToInput ?? 4;
          this._phase = 'transition';
          this._phaseStartBeat = beat;
          this._transitionPassesRemaining = Math.ceil(beatsRemaining / beatsPerPass);
          this._transitionStartMs = currentTimeMs
            - (this._timing.getCurrentBeat(currentTimeMs) - beat) * this._timing.beatDurationMs;
        }
        return;
      }
      this._transitionTargetBeat = null;
      this._phase = 'game_over';
      return;
    }

    const runnerConfig = this._runner.currentConfig;
    const config = getEffectiveConfig(runnerConfig, round);

    if (runnerConfig.bpm !== this._timing.bpm) {
      this._timing.setBpm(runnerConfig.bpm, currentTimeMs);
    }

    if (this._lockToEventBeats && this._timelineBeatOffset === null) {
      this._timelineBeatOffset = beat - round.beat;
    }
    const startBeat = this._lockToEventBeats && this._timelineBeatOffset !== null
      ? round.beat + this._timelineBeatOffset
      : beat;

    this._activeRound = { event: round, config, startBeat };
    this._input.setPattern(round.arrows);

    this._transitionTargetBeat = null;
    this._phase = 'showing_pattern';
    this._phaseStartBeat = startBeat;
  }

  private _skipOverdueLockedRounds(currentBeat: number): void {
    if (!this._lockToEventBeats || this._timelineBeatOffset === null) return;
    while (true) {
      const nextRoundBeat = this._runner.nextRoundBeat;
      if (nextRoundBeat === null) return;
      const targetBeat = nextRoundBeat + this._timelineBeatOffset;
      if (targetBeat >= currentBeat) return;
      const skipped = this._runner.nextRound();
      if (!skipped) return;
    }
  }

  private _updateTimelineMarker(currentBeat: number): void {
    while (
      this._timelineMarkerIndex < this._timelineMarkers.length
      && currentBeat >= this._timelineMarkers[this._timelineMarkerIndex].beat
    ) {
      this._activeTimelineMarker = this._timelineMarkers[this._timelineMarkerIndex].label;
      this._timelineMarkerIndex++;
    }
  }

  private _warnPotentialOverdueRounds(beatmap: Beatmap): void {
    if (!beatmap.lockToEventBeats) return;
    let currentConfig: GameConfig = { ...beatmap.defaultConfig };
    let prev: { round: RoundEvent; config: GameConfig } | null = null;
    const issues: Array<{
      fromBeat: number;
      toBeat: number;
      gap: number;
      required: number;
      deficit: number;
      level: number;
    }> = [];

    for (const event of beatmap.timeline) {
      if (event.type === 'config') {
        currentConfig = { ...currentConfig, ...event.changes };
        continue;
      }
      if (event.type !== 'round') continue;

      const roundConfig = getEffectiveConfig(currentConfig, event);
      if (prev) {
        const gap = event.beat - prev.round.beat;
        const required = this._estimateRoundRequiredBeats(prev.round, prev.config);
        if (gap + 1e-6 < required) {
          issues.push({
            fromBeat: Number(prev.round.beat.toFixed(3)),
            toBeat: Number(event.beat.toFixed(3)),
            gap: Number(gap.toFixed(3)),
            required: Number(required.toFixed(3)),
            deficit: Number((required - gap).toFixed(3)),
            level: prev.round.level ?? 0,
          });
        }
      }

      prev = { round: event, config: roundConfig };
      currentConfig = roundConfig;
    }

    if (issues.length > 0) {
      console.warn(`[beat-lock] overdue risk detected: ${issues.length} dense gaps`, issues.slice(0, 12));
    }
  }

  private _estimateRoundRequiredBeats(round: RoundEvent, config: GameConfig): number {
    const beatsToInput = config.beatsToInput ?? 4;
    const perfectZonePosition = this._getSafePerfectZonePosition(config.perfectZonePosition);
    const barBeats = this._usePreBeatAnchor
      ? beatsToInput
      : beatsToInput / perfectZonePosition;
    const beatDurationMs = 60000 / config.bpm;
    const barDurationMs = barBeats * beatDurationMs;
    const perfectCenterOffsetMs = config.perfectCenterOffsetMs ?? 0;
    const perfectCenterBeats = TimingBar.getPerfectCenterMs(
      barDurationMs,
      perfectCenterOffsetMs,
      perfectZonePosition,
    ) / beatDurationMs;
    const prePlayableBeats = this._usePreBeatAnchor ? beatsToInput * (1 - perfectZonePosition) : 0;
    const showingBeats = SHOWING_BEATS + prePlayableBeats;
    const recoveryPasses = round.recoveryPasses ?? ((round.level ?? 1) >= 6 ? 1 : 0);
    const transitionPassBeats = barBeats;
    return showingBeats + perfectCenterBeats + JUDGMENT_BEATS + recoveryPasses * transitionPassBeats;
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
      this._transitionTargetBeat = null;
      this._transitionPassesRemaining = totalPasses;
      this._transitionStartMs = currentTimeMs - (this._timing.getCurrentBeat(currentTimeMs) - beat) * this._timing.beatDurationMs;
    } else {
      this._loadNextRound(beat, currentTimeMs);
    }
  }

  private _enterBeatLockedWait(beat: number, targetBeat: number, currentTimeMs: number): void {
    this._phase = 'transition';
    this._phaseStartBeat = beat;
    this._transitionTargetBeat = targetBeat;
    this._transitionPassesRemaining = 0;
    this._transitionStartMs = currentTimeMs - (this._timing.getCurrentBeat(currentTimeMs) - beat) * this._timing.beatDurationMs;
  }

  private _resolveSpacebar(timeMs: number): void {
    const barDurationMs = this._getBarDurationMs();
    const barElapsed = timeMs - this._playingStartMs;
    const perfectCenterOffsetMs = this._activeRound?.config.perfectCenterOffsetMs ?? 0;
    const perfectZonePosition = this._activeRound?.config.perfectZonePosition;
    const offsetMs = TimingBar.getOffsetFromPerfect(
      barElapsed,
      barDurationMs,
      perfectCenterOffsetMs,
      perfectZonePosition,
    );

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
      perfectCombo: this._score.combo,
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
    const config = this._activeRound?.config ?? this._runner.currentConfig;
    const beatsToInput = config.beatsToInput ?? 4;
    if (this._usePreBeatAnchor) {
      return beatsToInput * this._timing.beatDurationMs;
    }
    const perfectZonePosition = this._getSafePerfectZonePosition(config.perfectZonePosition);
    return (beatsToInput / perfectZonePosition) * this._timing.beatDurationMs;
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
      if (this._transitionTargetBeat !== null) {
        const currentBeat = this._timing.getCurrentBeat(currentTimeMs);
        const total = this._transitionTargetBeat - this._phaseStartBeat;
        if (total <= 0) return 1;
        return Math.max(0, Math.min(1, (currentBeat - this._phaseStartBeat) / total));
      }
      // Ball sweeps 0→1 for each transition pass
      const barDurationMs = this._getBarDurationMs();
      if (barDurationMs <= 0) return 1;
      const elapsed = currentTimeMs - this._transitionStartMs;
      return Math.max(0, Math.min(1, elapsed / barDurationMs));
    }
    return 0;
  }

  private _getPerfectCenterBeat(): number | null {
    const round = this._activeRound;
    if (!round) return null;
    const beatsToInput = round.config.beatsToInput ?? 4;
    const beatDurationMs = 60000 / round.config.bpm;
    const perfectZonePosition = this._getSafePerfectZonePosition(round.config.perfectZonePosition);
    const barDurationMs = beatsToInput * beatDurationMs;
    const perfectCenterOffsetMs = round.config.perfectCenterOffsetMs ?? 0;
    const perfectMsIntoPlaying = TimingBar.getPerfectCenterMs(
      barDurationMs,
      perfectCenterOffsetMs,
      perfectZonePosition,
    );
    const perfectBeatsIntoPlaying = perfectMsIntoPlaying / beatDurationMs;
    return round.startBeat + this._getShowingBeats(round.config) + perfectBeatsIntoPlaying;
  }

  /**
   * Non-playable pre-beat segment before the playable bar starts.
   * Keeps 85% as "on beat" while preserving a 4-beat playable bar.
   */
  private _getPrePlayableBeats(config?: { beatsToInput?: number; perfectZonePosition?: number }): number {
    if (!this._usePreBeatAnchor) return 0;
    const source = config ?? this._activeRound?.config ?? this._runner.currentConfig;
    const beatsToInput = source.beatsToInput ?? 4;
    const perfectZonePosition = this._getSafePerfectZonePosition(source.perfectZonePosition);
    return beatsToInput * (1 - perfectZonePosition);
  }

  private _getShowingBeats(config?: { beatsToInput?: number; perfectZonePosition?: number }): number {
    return SHOWING_BEATS + this._getPrePlayableBeats(config);
  }

  /**
   * Auto-miss as soon as input is no longer possible (past late BAD window),
   * instead of waiting for the ball to reach the bar end.
   */
  private _getAutoMissElapsedMs(barDurationMs: number): number {
    const config = this._activeRound?.config ?? this._runner.currentConfig;
    const perfectZonePosition = this._getSafePerfectZonePosition(config.perfectZonePosition);
    const perfectCenterOffsetMs = config.perfectCenterOffsetMs ?? 0;
    const perfectCenterMs = TimingBar.getPerfectCenterMs(
      barDurationMs,
      perfectCenterOffsetMs,
      perfectZonePosition,
    );
    const badWindowMs = config.badWindowMs ?? 150;
    return Math.min(barDurationMs, perfectCenterMs + badWindowMs);
  }

  private _getSafePerfectZonePosition(perfectZonePosition: number | undefined): number {
    const zone = perfectZonePosition ?? 0.85;
    if (!Number.isFinite(zone)) return 0.85;
    return Math.max(0.01, Math.min(1, zone));
  }

}

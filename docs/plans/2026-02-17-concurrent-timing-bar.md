# Concurrent Timing Bar Redesign

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Redesign the timing bar so the beat ball moves continuously during the entire turn (arrow input + spacebar happen concurrently), with the perfect zone on the right side — matching how AyoDance actually plays.

**Architecture:** Merge the `awaiting_input` and `timing_bar` phases into a single `playing` phase. During `playing`, the ball moves left-to-right synced to BPM while the player simultaneously inputs arrows and watches for the perfect zone. The perfect zone sits at ~85% of the bar (right side). If the ball passes the zone without a spacebar press, it's an auto-miss.

**Tech Stack:** TypeScript, Vitest, HTML5 Canvas

---

## What Changes (and What Doesn't)

**Changes:**
- `GameState.ts` — Replace `awaiting_input` + `timing_bar` with single `playing` phase
- `GameEngine.ts` — Merge two phases into one; ball starts moving when round starts; spacebar accepted anytime during `playing`
- `TimingBar.ts` — Perfect center moves from 50% to 85% of bar duration
- `TimingBarRenderer.ts` — Perfect zone glow moves to right side
- `Renderer.ts` — Merge the two rendering cases into one `playing` case
- `main.ts` — Arrow input + spacebar both accepted during `playing` phase
- All related tests

**Does NOT change:**
- `ScoreManager.ts` — scoring formula unchanged
- `InputManager.ts` — arrow sequence tracking unchanged
- `BeatmapRunner.ts` — timeline processing unchanged
- `TimingEngine.ts` — beat/time math unchanged
- `AudioManager.ts` — sounds unchanged
- `beatmap.ts` types — `beatsToInput` now means "total round duration" instead of "arrow input window"

---

## Task 1: Update GameState — Merge Phases

**Files:**
- Modify: `src/game/GameState.ts`

**Step 1: Write the change**

Replace the `GamePhase` type. Remove `awaiting_input` and `timing_bar`, add `playing`:

```typescript
export type GamePhase =
  | 'countdown'
  | 'showing_pattern'
  | 'playing'           // was: awaiting_input + timing_bar
  | 'judgment'
  | 'next_round'
  | 'skipped'
  | 'game_over';
```

No other changes to this file. `GameSnapshot.timingBarProgress` stays — it's still needed (the ball is always moving during `playing`).

**Step 2: Verify tsc catches all broken references**

Run: `npx tsc --noEmit`
Expected: FAIL — errors in GameEngine.ts, Renderer.ts, main.ts referencing the old `awaiting_input` and `timing_bar` phases. This confirms all files that need updating.

**Step 3: Commit**

```bash
git add src/game/GameState.ts
git commit -m "refactor: replace awaiting_input + timing_bar phases with unified playing phase"
```

---

## Task 2: Update TimingBar — Perfect Zone to Right Side

**Files:**
- Modify: `src/game/TimingBar.ts`
- Modify: `src/game/__tests__/TimingBar.test.ts`

**Step 1: Update tests for new perfect zone position**

The perfect zone is now at 85% of the bar (right side), not 50% (center). `calculateGrade` stays the same (it takes an offset in ms). But we need a new constant and helper for the perfect center position.

Replace the entire test file:

```typescript
// src/game/__tests__/TimingBar.test.ts
import { describe, it, expect } from 'vitest';
import { TimingBar, PERFECT_ZONE_POSITION } from '../TimingBar';
import { DEFAULT_CONFIG } from '../../types/beatmap';
import type { GameConfig } from '../../types/beatmap';

describe('TimingBar', () => {
  const config = DEFAULT_CONFIG;

  it('PERFECT_ZONE_POSITION is 0.85 (right side)', () => {
    expect(PERFECT_ZONE_POSITION).toBe(0.85);
  });

  describe('calculateGrade', () => {
    it('returns perfect within +/-20ms', () => {
      expect(TimingBar.calculateGrade(0, config)).toBe('perfect');
      expect(TimingBar.calculateGrade(15, config)).toBe('perfect');
      expect(TimingBar.calculateGrade(-20, config)).toBe('perfect');
    });

    it('returns great within +/-50ms', () => {
      expect(TimingBar.calculateGrade(25, config)).toBe('great');
      expect(TimingBar.calculateGrade(-45, config)).toBe('great');
    });

    it('returns cool within +/-100ms', () => {
      expect(TimingBar.calculateGrade(75, config)).toBe('cool');
      expect(TimingBar.calculateGrade(-80, config)).toBe('cool');
    });

    it('returns bad within +/-150ms', () => {
      expect(TimingBar.calculateGrade(120, config)).toBe('bad');
      expect(TimingBar.calculateGrade(-140, config)).toBe('bad');
    });

    it('returns miss beyond +/-150ms', () => {
      expect(TimingBar.calculateGrade(200, config)).toBe('miss');
      expect(TimingBar.calculateGrade(-180, config)).toBe('miss');
    });

    it('respects custom window overrides', () => {
      const tightConfig: GameConfig = {
        ...DEFAULT_CONFIG,
        perfectWindowMs: 10,
        greatWindowMs: 25,
        coolWindowMs: 50,
        badWindowMs: 75,
      };
      expect(TimingBar.calculateGrade(15, tightConfig)).toBe('great');
      expect(TimingBar.calculateGrade(60, tightConfig)).toBe('bad');
    });
  });

  describe('getPerfectCenterMs', () => {
    it('returns 85% of bar duration', () => {
      // 500ms bar (1 beat at 120 BPM) -> perfect at 425ms
      expect(TimingBar.getPerfectCenterMs(500)).toBe(425);
    });

    it('works with different bar durations', () => {
      expect(TimingBar.getPerfectCenterMs(1000)).toBe(850);
      expect(TimingBar.getPerfectCenterMs(2000)).toBe(1700);
    });
  });

  describe('getOffsetFromPerfect', () => {
    it('returns 0 when pressed exactly at perfect center', () => {
      // Bar = 500ms, perfect at 425ms, pressed at 425ms
      expect(TimingBar.getOffsetFromPerfect(425, 500)).toBe(0);
    });

    it('returns negative when pressed early', () => {
      // pressed at 400ms, perfect at 425ms -> -25ms (early)
      expect(TimingBar.getOffsetFromPerfect(400, 500)).toBe(-25);
    });

    it('returns positive when pressed late', () => {
      // pressed at 450ms, perfect at 425ms -> +25ms (late)
      expect(TimingBar.getOffsetFromPerfect(450, 500)).toBe(25);
    });
  });

  describe('ball position', () => {
    it('returns 0 at start of bar', () => {
      expect(TimingBar.getBallPosition(0)).toBe(0);
    });

    it('returns 1 at end of bar', () => {
      expect(TimingBar.getBallPosition(1)).toBe(1);
    });

    it('clamps to 0-1 range', () => {
      expect(TimingBar.getBallPosition(-0.5)).toBe(0);
      expect(TimingBar.getBallPosition(1.5)).toBe(1);
    });
  });

  describe('calculateProgress', () => {
    it('calculates progress from elapsed time and bar duration', () => {
      const barDurationMs = 500;
      expect(TimingBar.calculateProgress(0, barDurationMs)).toBe(0);
      expect(TimingBar.calculateProgress(250, barDurationMs)).toBe(0.5);
      expect(TimingBar.calculateProgress(500, barDurationMs)).toBe(1);
    });
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/__tests__/TimingBar.test.ts`
Expected: FAIL — `PERFECT_ZONE_POSITION` and new methods not found

**Step 3: Update TimingBar implementation**

```typescript
// src/game/TimingBar.ts
import type { GameConfig, Grade } from '../types/beatmap';

/** Perfect zone is at 85% of the bar (right side), matching AyoDance. */
export const PERFECT_ZONE_POSITION = 0.85;

export class TimingBar {
  /**
   * Given the timing offset (ms from perfect center), return the grade.
   * offsetMs: negative = early, positive = late, 0 = dead center
   */
  static calculateGrade(offsetMs: number, config: GameConfig): Grade {
    const abs = Math.abs(offsetMs);
    if (abs <= config.perfectWindowMs) return 'perfect';
    if (abs <= config.greatWindowMs) return 'great';
    if (abs <= config.coolWindowMs) return 'cool';
    if (abs <= config.badWindowMs) return 'bad';
    return 'miss';
  }

  /** Get the ms timestamp within the bar where the perfect center is. */
  static getPerfectCenterMs(barDurationMs: number): number {
    return barDurationMs * PERFECT_ZONE_POSITION;
  }

  /** Get the offset in ms from the perfect center. Negative = early, positive = late. */
  static getOffsetFromPerfect(elapsedMs: number, barDurationMs: number): number {
    return elapsedMs - TimingBar.getPerfectCenterMs(barDurationMs);
  }

  /** Ball position as 0-1, clamped. */
  static getBallPosition(progress: number): number {
    return Math.max(0, Math.min(1, progress));
  }

  /** Calculate bar progress (0-1) from elapsed time and total bar duration. */
  static calculateProgress(elapsedMs: number, barDurationMs: number): number {
    if (barDurationMs <= 0) return 1;
    return Math.max(0, Math.min(1, elapsedMs / barDurationMs));
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/__tests__/TimingBar.test.ts`
Expected: PASS (14 tests)

**Step 5: Commit**

```bash
git add src/game/TimingBar.ts src/game/__tests__/TimingBar.test.ts
git commit -m "refactor: move perfect zone to 85% (right side) with helper methods"
```

---

## Task 3: Update GameEngine — Unified `playing` Phase

This is the biggest change. The `awaiting_input` and `timing_bar` cases merge into a single `playing` case where the ball is always moving and arrow input + spacebar both work concurrently.

**Files:**
- Modify: `src/game/GameEngine.ts`
- Modify: `src/game/__tests__/GameEngine.test.ts`

**Step 1: Rewrite GameEngine tests**

The key behavioral change: after `showing_pattern`, we enter `playing` (not `awaiting_input`). During `playing`, the ball moves and both arrows + spacebar are accepted. If the ball reaches the end without spacebar, it's a miss.

Replace the entire test file:

```typescript
// src/game/__tests__/GameEngine.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { GameEngine } from '../GameEngine';
import { DEFAULT_CONFIG, createRoundEvent } from '../../types/beatmap';
import type { Beatmap } from '../../types/beatmap';

function makeBeatmap(): Beatmap {
  return {
    title: 'Test',
    audioSrc: '',
    startOffset: 0,
    defaultConfig: { ...DEFAULT_CONFIG, bpm: 120 },
    timeline: [
      createRoundEvent(0, { level: 1, arrowCount: 2, beatsToInput: 4 }),
      createRoundEvent(8, { level: 2, arrowCount: 3, beatsToInput: 4 }),
      createRoundEvent(16, { level: 3, arrowCount: 4, beatsToInput: 4 }),
    ],
  };
}

describe('GameEngine', () => {
  let engine: GameEngine;

  beforeEach(() => {
    engine = new GameEngine(makeBeatmap());
  });

  it('starts in countdown phase', () => {
    engine.start(0);
    expect(engine.getSnapshot(0).phase).toBe('countdown');
  });

  it('transitions from countdown to showing_pattern after 3 beats', () => {
    engine.start(0);
    const snap = engine.getSnapshot(1500);
    expect(snap.phase).toBe('showing_pattern');
  });

  it('transitions from showing_pattern to playing after 1 beat', () => {
    engine.start(0);
    // countdown(3) + showing(1) = 4 beats = 2000ms
    const snap = engine.getSnapshot(2000);
    expect(snap.phase).toBe('playing');
  });

  it('has timing bar moving during playing phase', () => {
    engine.start(0);
    engine.getSnapshot(2000); // enter playing
    // beatsToInput=4 -> bar duration = 4 beats = 2000ms
    // At 2500ms (500ms into playing), progress = 500/2000 = 0.25
    const snap = engine.getSnapshot(2500);
    expect(snap.phase).toBe('playing');
    expect(snap.timingBarProgress).toBeCloseTo(0.25, 1);
  });

  it('accepts arrow input during playing phase', () => {
    engine.start(0);
    engine.getSnapshot(2000); // enter playing
    const arrows = engine.getSnapshot(2000).activeRound!.event.arrows;
    engine.onKeyDown(arrows[0], 2100);
    const snap = engine.getSnapshot(2100);
    expect(snap.arrowStates[0].state).toBe('correct');
  });

  it('accepts spacebar during playing phase for judgment', () => {
    engine.start(0);
    engine.getSnapshot(2000);
    const arrows = engine.getSnapshot(2000).activeRound!.event.arrows;
    // Input all arrows
    arrows.forEach((a, i) => engine.onKeyDown(a, 2100 + i * 50));
    // Press spacebar near the perfect zone
    // beatsToInput=4 -> 2000ms bar, perfect at 85% = 1700ms into bar
    // bar started at 2000ms, so spacebar at 2000 + 1700 = 3700ms
    engine.onSpacebar(3700);
    const snap = engine.getSnapshot(3700);
    expect(snap.phase).toBe('judgment');
    expect(snap.judgment).not.toBeNull();
    expect(snap.judgment!.grade).toBe('perfect');
  });

  it('allows spacebar even before all arrows are entered', () => {
    engine.start(0);
    engine.getSnapshot(2000);
    // Only enter 1 of 2 arrows, then press spacebar
    const arrows = engine.getSnapshot(2000).activeRound!.event.arrows;
    engine.onKeyDown(arrows[0], 2100);
    // Spacebar near perfect zone
    engine.onSpacebar(3700);
    const snap = engine.getSnapshot(3700);
    expect(snap.phase).toBe('judgment');
    expect(snap.judgment!.correctArrows).toBe(1);
    expect(snap.judgment!.totalArrows).toBe(2);
  });

  it('auto-misses when ball reaches end of bar without spacebar', () => {
    engine.start(0);
    engine.getSnapshot(2000); // enter playing
    // beatsToInput=4 -> 2000ms bar, starts at 2000ms, ends at 4000ms
    const snap = engine.getSnapshot(4000);
    expect(snap.phase).toBe('judgment');
    expect(snap.judgment!.grade).toBe('miss');
  });

  it('advances to next round after judgment', () => {
    engine.start(0);
    engine.getSnapshot(2000);
    const arrows = engine.getSnapshot(2000).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2100 + i * 50));
    engine.onSpacebar(3700);
    engine.getSnapshot(3700); // judgment
    // Judgment lasts 1 beat = 500ms
    const snap = engine.getSnapshot(4200);
    expect(snap.phase).toBe('showing_pattern');
  });

  it('reports isComplete false initially', () => {
    engine.start(0);
    expect(engine.getSnapshot(0).isComplete).toBe(false);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/__tests__/GameEngine.test.ts`
Expected: FAIL — `'playing'` phase doesn't exist in engine yet

**Step 3: Rewrite GameEngine**

Key changes from the current implementation:
- Remove `_enterTimingBar()` method entirely
- Remove `_resolveTimingBar()` method — inline the logic into `onSpacebar`
- `showing_pattern` now transitions to `playing` (was `awaiting_input`)
- `playing` phase: ball moves for the full `beatsToInput` duration. Arrow keys AND spacebar both work. Ball starts at the left, perfect zone at 85%.
- Auto-miss when bar progress reaches 1.0
- `onKeyDown` accepts during `playing` (was `awaiting_input`)
- `onSpacebar` accepts during `playing` (was `timing_bar`)

```typescript
// src/game/GameEngine.ts
import type { Beatmap, Direction, Grade } from '../types/beatmap';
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

  private _phase: GamePhase = 'countdown';
  private _phaseStartBeat: number = 0;
  private _activeRound: ActiveRound | null = null;
  private _judgment: JudgmentResult | null = null;
  private _countdownValue: number = 3;
  private _playingStartMs: number = 0;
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
      judgment: this._judgment,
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
            // Ball reached the end — auto-miss
            this._resolveAsGrade('miss', barDurationMs, currentTimeMs);
            transitioned = true;
          }
          break;
        }

        case 'judgment':
          if (elapsed >= JUDGMENT_BEATS) {
            this._advanceAfterJudgment(this._phaseStartBeat + JUDGMENT_BEATS, currentTimeMs);
            transitioned = true;
          }
          break;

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
    this._judgment = null;

    this._phase = 'showing_pattern';
    this._phaseStartBeat = beat;
  }

  /** Spacebar pressed during playing — resolve grade based on ball position. */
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

    this._judgment = {
      grade,
      offsetMs,
      correctArrows,
      totalArrows,
      pointsEarned: points,
    };

    this._phase = 'judgment';
    this._phaseStartBeat = this._timing.getCurrentBeat(timeMs);

    if (grade === 'miss' && (this._activeRound?.config.missSkipsNext ?? true)) {
      this._runner.skipNext();
    }
  }

  private _advanceAfterJudgment(beat: number, currentTimeMs: number): void {
    this._loadNextRound(beat, currentTimeMs);
  }

  /** Total bar duration in ms = beatsToInput * beatDuration. */
  private _getBarDurationMs(): number {
    const beatsToInput = this._activeRound?.config.beatsToInput ?? 4;
    return beatsToInput * this._timing.beatDurationMs;
  }

  private _getTimingBarProgress(currentTimeMs: number): number {
    if (this._phase !== 'playing') return 0;
    const barDurationMs = this._getBarDurationMs();
    return TimingBar.calculateProgress(currentTimeMs - this._playingStartMs, barDurationMs);
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/__tests__/GameEngine.test.ts`
Expected: PASS (10 tests)

**Step 5: Run all tests**

Run: `npx vitest run`
Expected: Some tests pass, but tsc and other test files may still reference old phases. That's fine — we fix those in the next tasks.

**Step 6: Commit**

```bash
git add src/game/GameEngine.ts src/game/__tests__/GameEngine.test.ts
git commit -m "refactor: merge awaiting_input + timing_bar into concurrent playing phase"
```

---

## Task 4: Update TimingBarRenderer — Perfect Zone on Right

**Files:**
- Modify: `src/rendering/TimingBarRenderer.ts`

**Step 1: Move perfect zone to 85% (right side)**

```typescript
// src/rendering/TimingBarRenderer.ts
import { PERFECT_ZONE_POSITION } from '../game/TimingBar';

export class TimingBarRenderer {
  private readonly barWidth = 600;
  private readonly barHeight = 20;

  draw(
    ctx: CanvasRenderingContext2D,
    progress: number,
    x: number,
    y: number,
    isActive: boolean,
  ): void {
    const barX = x - this.barWidth / 2;

    // Bar background
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.roundRect(barX, y, this.barWidth, this.barHeight, 10);
    ctx.fill();

    // Perfect zone glow (at 85% — right side)
    const perfectCenter = barX + this.barWidth * PERFECT_ZONE_POSITION;
    const perfectWidth = 60;
    const gradient = ctx.createRadialGradient(
      perfectCenter, y + this.barHeight / 2, 0,
      perfectCenter, y + this.barHeight / 2, perfectWidth,
    );
    gradient.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
    gradient.addColorStop(0.5, 'rgba(100, 200, 255, 0.15)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(perfectCenter - perfectWidth, y - 5, perfectWidth * 2, this.barHeight + 10);

    // Zone marker line
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(perfectCenter, y);
    ctx.lineTo(perfectCenter, y + this.barHeight);
    ctx.stroke();

    // Ball
    if (isActive) {
      const ballX = barX + progress * this.barWidth;
      const ballY = y + this.barHeight / 2;
      const ballRadius = 10;

      ctx.save();
      ctx.shadowColor = '#4af';
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(ballX, ballY, ballRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.restore();
    }

    // Bar border
    ctx.strokeStyle = isActive ? '#4af' : '#333';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(barX, y, this.barWidth, this.barHeight, 10);
    ctx.stroke();
  }
}
```

**Step 2: Commit**

```bash
git add src/rendering/TimingBarRenderer.ts
git commit -m "refactor: move perfect zone glow to right side (85%) and use ctx.save/restore"
```

---

## Task 5: Update Renderer — Merged `playing` Case

**Files:**
- Modify: `src/rendering/Renderer.ts`

**Step 1: Replace `showing_pattern` + `awaiting_input` + `timing_bar` cases**

During `playing`, both arrows AND the timing bar are shown simultaneously. The ball is always active.

```typescript
// src/rendering/Renderer.ts
import type { GameSnapshot } from '../game/GameState';
import { ArrowRenderer } from './ArrowRenderer';
import { TimingBarRenderer } from './TimingBarRenderer';
import { ScoreRenderer } from './ScoreRenderer';
import { EffectsRenderer } from './EffectsRenderer';
import type { Grade } from '../types/beatmap';

const GRADE_PARTICLE_COLORS: Record<Grade, string> = {
  perfect: '#00ffff',
  great: '#00ff00',
  cool: '#ffff00',
  bad: '#ff6600',
  miss: '#ff0000',
};

export class Renderer {
  private arrows = new ArrowRenderer();
  private timingBar = new TimingBarRenderer();
  private scoreUI = new ScoreRenderer();
  private effects = new EffectsRenderer();
  private lastPhase: string = '';

  draw(ctx: CanvasRenderingContext2D, snap: GameSnapshot, dt: number): void {
    const w = ctx.canvas.width;
    const h = ctx.canvas.height;

    // Clear
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, w, h);

    // Update effects
    this.effects.update(dt);

    switch (snap.phase) {
      case 'countdown':
        this.scoreUI.drawCountdown(ctx, snap.countdownValue, w / 2, h / 2);
        break;

      case 'showing_pattern':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        if (snap.marker) this.scoreUI.drawMarker(ctx, snap.marker, w / 2, 120);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, 0, w / 2, h / 2 + 40, false);
        break;

      case 'playing':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        if (snap.marker) this.scoreUI.drawMarker(ctx, snap.marker, w / 2, 120);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, h / 2 + 40, true);
        // Hint text
        ctx.font = '16px monospace';
        ctx.fillStyle = '#666';
        ctx.textAlign = 'center';
        ctx.fillText('Enter arrows + press SPACE on the beat!', w / 2, h / 2 + 100);
        break;

      case 'judgment':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        if (snap.judgment) {
          this.scoreUI.drawGrade(ctx, snap.judgment.grade, w / 2, h / 2 - 20);
          if (snap.judgment.pointsEarned > 0) {
            ctx.font = '20px monospace';
            ctx.fillStyle = '#fff';
            ctx.textAlign = 'center';
            ctx.fillText(`+${snap.judgment.pointsEarned}`, w / 2, h / 2 + 40);
          }
          if (this.lastPhase !== 'judgment') {
            this.effects.spawnGradeParticles(
              w / 2, h / 2,
              GRADE_PARTICLE_COLORS[snap.judgment.grade],
            );
          }
        }
        break;

      case 'skipped':
        ctx.font = '24px monospace';
        ctx.fillStyle = '#666';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('Skipped...', w / 2, h / 2);
        break;

      case 'next_round':
        // Instant phase — resolved before rendering
        break;

      case 'game_over':
        this.scoreUI.drawGameOver(ctx, snap.score, snap.maxCombo, w / 2, h / 2);
        break;
    }

    // Draw particles on top
    this.effects.draw(ctx);

    this.lastPhase = snap.phase;
  }
}
```

**Step 2: Commit**

```bash
git add src/rendering/Renderer.ts
git commit -m "refactor: merge arrow + timing bar rendering into unified playing phase"
```

---

## Task 6: Update main.ts — Input During `playing` Phase

**Files:**
- Modify: `src/main.ts`

**Step 1: Update input handling**

Both arrows and spacebar are now accepted during the `playing` phase (was: arrows in `awaiting_input`, spacebar in `timing_bar`).

```typescript
// src/main.ts
import { GameEngine } from './game/GameEngine';
import { Renderer } from './rendering/Renderer';
import { AudioManager } from './audio/AudioManager';
import { InputManager } from './game/InputManager';
import { TEST_BEATMAP } from './data/testBeatmap';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = 1280;
canvas.height = 720;

const audio = new AudioManager();
const renderer = new Renderer();
let engine = new GameEngine(TEST_BEATMAP);
let started = false;
let lastTimestamp = 0;

async function startGame(): Promise<void> {
  await audio.resume();
  engine = new GameEngine(TEST_BEATMAP);
  engine.start(audio.currentTimeMs);
  started = true;
}

document.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  if (!started) {
    startGame();
    return;
  }

  const timeMs = audio.currentTimeMs;
  const snap = engine.getSnapshot(timeMs);

  // Restart on game over
  if (snap.isComplete && e.key === ' ') {
    startGame();
    return;
  }

  // Arrow input — accepted during playing phase
  const dir = InputManager.keyToDirection(e.code);
  if (dir) {
    e.preventDefault();
    if (snap.phase === 'playing') {
      const prevCorrect = snap.arrowStates.filter(a => a.state === 'correct').length;
      engine.onKeyDown(dir, timeMs);
      const postSnap = engine.getSnapshot(timeMs);
      const newCorrect = postSnap.arrowStates.filter(a => a.state === 'correct').length;
      if (newCorrect > prevCorrect) {
        audio.playArrowBlip();
      }
    }
    return;
  }

  // Spacebar — accepted during playing phase
  if (InputManager.isSpacebar(e.key)) {
    e.preventDefault();
    if (snap.phase === 'playing') {
      engine.onSpacebar(timeMs);
      const postSnap = engine.getSnapshot(timeMs);
      if (postSnap.judgment) {
        audio.playGradeSound(postSnap.judgment.grade);
      }
    }
  }
});

function gameLoop(timestamp: number): void {
  const dt = lastTimestamp ? (timestamp - lastTimestamp) / 1000 : 0;
  lastTimestamp = timestamp;

  if (!started) {
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 48px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Beat Buffer', canvas.width / 2, canvas.height / 2 - 40);
    ctx.font = '20px monospace';
    ctx.fillStyle = '#666';
    ctx.fillText('Press any key to start', canvas.width / 2, canvas.height / 2 + 20);
  } else {
    const timeMs = audio.currentTimeMs;
    const snap = engine.getSnapshot(timeMs);
    renderer.draw(ctx, snap, dt);
  }

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
```

**Step 2: Commit**

```bash
git add src/main.ts
git commit -m "refactor: accept arrows + spacebar during unified playing phase"
```

---

## Task 7: Run Full Test Suite & Type Check

**Step 1: Run all tests**

Run: `npx vitest run`
Expected: ALL PASS (should be ~65 tests, some counts may change due to test rewrites)

**Step 2: Run type check**

Run: `npx tsc --noEmit`
Expected: Zero errors. If any files still reference `awaiting_input` or `timing_bar`, fix them.

**Step 3: Commit if any fixes were needed**

```bash
git add -A
git commit -m "fix: resolve any remaining references to old phase names"
```

---

## Task 8: Manual Verification

Play through the test beatmap and verify:

- [ ] Ball starts moving immediately when arrows appear (not waiting for input)
- [ ] Perfect zone glow is on the RIGHT side of the bar
- [ ] Player can input arrows while ball is moving
- [ ] Spacebar works anytime during the round (not just after arrows)
- [ ] Pressing spacebar when ball is near the right glow = PERFECT
- [ ] Pressing spacebar too early = lower grade (GREAT/COOL/BAD)
- [ ] Not pressing spacebar at all = MISS (ball reaches end)
- [ ] Partial arrow input + spacebar gives partial score (arrowBonus < 1.0)
- [ ] All arrows correct + perfect timing = full score
- [ ] Score, combo, miss-skip, game over all still work correctly

**Step 1: Fix any issues found**

**Step 2: Final commit**

```bash
git add -A
git commit -m "fix: polish concurrent timing bar after manual testing"
```

---

## Summary

| Task | What | Tests |
|------|------|-------|
| 1 | GameState — merge phases | Type check only |
| 2 | TimingBar — perfect zone to 85% | 14 unit tests |
| 3 | GameEngine — unified `playing` phase | 10 unit tests |
| 4 | TimingBarRenderer — visual perfect zone right | Manual |
| 5 | Renderer — merged rendering | Manual |
| 6 | main.ts — input during `playing` | Manual |
| 7 | Full test suite + type check | All tests + tsc |
| 8 | Manual verification | Gameplay checklist |

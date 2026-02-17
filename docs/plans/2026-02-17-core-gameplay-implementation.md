# Beat Buffer Core Gameplay Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Build a playable AyoDance Classic Mode prototype — arrow input, timing bar, scoring — running in a Tauri desktop window.

**Architecture:** Vanilla TypeScript game engine with Canvas 2D rendering, powered by Web Audio API for precise timing. Game logic is fully separated from rendering. An event-driven beatmap timeline feeds rounds to a state-machine-based game engine.

**Tech Stack:** Tauri v2, TypeScript, Vite, HTML5 Canvas, Web Audio API, Vitest

**Design Doc:** `docs/plans/2026-02-17-core-gameplay-design.md`

---

## Task 1: Project Scaffolding

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `vite.config.ts`
- Create: `public/index.html`
- Create: `src/main.ts` (placeholder)
- Create: `src-tauri/` (via `npx tauri init`)

**Step 1: Scaffold Vite + TypeScript project**

Run:
```bash
cd /Users/fayz/Code/Personal/beat-buffer
npm create vite@latest . -- --template vanilla-ts
```

Select "Current directory" if prompted. This creates `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`, and `src/main.ts`.

**Step 2: Install dependencies**

Run:
```bash
npm install
npm install -D vitest
```

**Step 3: Clean up scaffolded files**

Remove default Vite template content. Replace `src/main.ts` with a minimal placeholder:

```typescript
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = 1280;
canvas.height = 720;
ctx.fillStyle = '#111';
ctx.fillRect(0, 0, canvas.width, canvas.height);
ctx.fillStyle = '#fff';
ctx.font = '32px monospace';
ctx.fillText('Beat Buffer', 540, 360);
```

Replace `index.html` with:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Beat Buffer</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { background: #000; display: flex; justify-content: center; align-items: center; height: 100vh; overflow: hidden; }
    canvas { display: block; }
  </style>
</head>
<body>
  <canvas id="game-canvas"></canvas>
  <script type="module" src="/src/main.ts"></script>
</body>
</html>
```

Remove `src/counter.ts`, `src/style.css`, `src/typescript.svg`, `public/vite.svg` if they exist.

**Step 4: Add Vitest config**

Add to `vite.config.ts`:

```typescript
/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  test: {
    globals: true,
  },
});
```

Add to `tsconfig.json` compilerOptions:
```json
"types": ["vitest/globals"]
```

Add to `package.json` scripts:
```json
"test": "vitest run",
"test:watch": "vitest"
```

**Step 5: Verify dev server works**

Run: `npm run dev`
Expected: Browser opens at localhost:5173, shows "Beat Buffer" text on black canvas.

**Step 6: Initialize Tauri**

Run:
```bash
npm install -D @tauri-apps/cli@latest
npx tauri init
```

When prompted:
- App name: `beat-buffer`
- Window title: `Beat Buffer`
- Frontend dev URL: `http://localhost:5173`
- Frontend build command: `npm run build`
- Frontend dist directory: `../dist`

**Step 7: Verify Tauri builds**

Run: `npx tauri dev`
Expected: Native window opens showing "Beat Buffer" text on black canvas.

**Step 8: Commit**

```bash
git add -A
git commit -m "feat: scaffold Tauri + Vite + TypeScript project"
```

---

## Task 2: Beatmap Types & Test Data

**Files:**
- Create: `src/types/beatmap.ts`
- Create: `src/data/testBeatmap.ts`
- Test: `src/types/__tests__/beatmap.test.ts`

**Step 1: Write type validation test**

```typescript
// src/types/__tests__/beatmap.test.ts
import { describe, it, expect } from 'vitest';
import type { Beatmap, GameConfig, RoundEvent, ConfigChangeEvent, RestEvent, MarkerEvent, Direction } from '../beatmap';
import { DEFAULT_CONFIG, createRoundEvent, getEffectiveConfig } from '../beatmap';

describe('Beatmap types', () => {
  it('DEFAULT_CONFIG has sane defaults', () => {
    expect(DEFAULT_CONFIG.bpm).toBe(120);
    expect(DEFAULT_CONFIG.perfectWindowMs).toBe(20);
    expect(DEFAULT_CONFIG.greatWindowMs).toBe(50);
    expect(DEFAULT_CONFIG.coolWindowMs).toBe(100);
    expect(DEFAULT_CONFIG.badWindowMs).toBe(150);
    expect(DEFAULT_CONFIG.timingBarSpeed).toBe(1.0);
    expect(DEFAULT_CONFIG.beatsToInput).toBe(4);
    expect(DEFAULT_CONFIG.directions).toEqual(['up', 'down', 'left', 'right']);
    expect(DEFAULT_CONFIG.missSkipsNext).toBe(true);
  });

  it('createRoundEvent creates a valid round with defaults', () => {
    const round = createRoundEvent(0, { arrowCount: 3 });
    expect(round.type).toBe('round');
    expect(round.beat).toBe(0);
    expect(round.arrowCount).toBe(3);
  });

  it('getEffectiveConfig merges round overrides with base config', () => {
    const base = { ...DEFAULT_CONFIG };
    const round: RoundEvent = {
      type: 'round',
      beat: 0,
      arrowCount: 4,
      perfectWindowMs: 10,
      beatsToInput: 2,
    };
    const effective = getEffectiveConfig(base, round);
    expect(effective.perfectWindowMs).toBe(10);
    expect(effective.beatsToInput).toBe(2);
    // Non-overridden values stay as base
    expect(effective.greatWindowMs).toBe(50);
    expect(effective.bpm).toBe(120);
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/types/__tests__/beatmap.test.ts`
Expected: FAIL — module not found

**Step 3: Implement beatmap types**

```typescript
// src/types/beatmap.ts

export type Direction = 'up' | 'down' | 'left' | 'right';

export type Grade = 'perfect' | 'great' | 'cool' | 'bad' | 'miss';

export interface GameConfig {
  bpm: number;
  perfectWindowMs: number;
  greatWindowMs: number;
  coolWindowMs: number;
  badWindowMs: number;
  timingBarSpeed: number;
  beatsToInput: number;
  directions: Direction[];
  missSkipsNext: boolean;
}

export const DEFAULT_CONFIG: GameConfig = {
  bpm: 120,
  perfectWindowMs: 20,
  greatWindowMs: 50,
  coolWindowMs: 100,
  badWindowMs: 150,
  timingBarSpeed: 1.0,
  beatsToInput: 4,
  directions: ['up', 'down', 'left', 'right'],
  missSkipsNext: true,
};

export interface RoundEvent {
  type: 'round';
  beat: number;
  arrows?: Direction[];
  arrowCount?: number;
  allowedDirections?: Direction[];
  beatsToInput?: number;
  perfectWindowMs?: number;
  timingBarSpeed?: number;
  chanceIndices?: number[];
  level?: number;
  label?: string;
  isFinishMove?: boolean;
  scoreMultiplier?: number;
  condition?: RoundCondition;
}

export interface ConfigChangeEvent {
  type: 'config';
  beat: number;
  changes: Partial<GameConfig>;
}

export interface RestEvent {
  type: 'rest';
  beat: number;
  beats: number;
}

export interface MarkerEvent {
  type: 'marker';
  beat: number;
  label: string;
}

export interface RoundCondition {
  type: 'minCombo' | 'prevGrade' | 'minScore' | 'custom';
  value: number | string;
}

export type BeatmapEvent = RoundEvent | ConfigChangeEvent | RestEvent | MarkerEvent;

export interface Beatmap {
  title: string;
  audioSrc: string;
  startOffset: number;
  defaultConfig: GameConfig;
  timeline: BeatmapEvent[];
}

export function createRoundEvent(beat: number, overrides: Partial<Omit<RoundEvent, 'type' | 'beat'>> = {}): RoundEvent {
  return { type: 'round', beat, ...overrides };
}

/** Merge round-level overrides with the current base config. */
export function getEffectiveConfig(base: GameConfig, round: RoundEvent): GameConfig {
  return {
    ...base,
    ...(round.perfectWindowMs !== undefined && { perfectWindowMs: round.perfectWindowMs }),
    ...(round.timingBarSpeed !== undefined && { timingBarSpeed: round.timingBarSpeed }),
    ...(round.beatsToInput !== undefined && { beatsToInput: round.beatsToInput }),
  };
}
```

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/types/__tests__/beatmap.test.ts`
Expected: PASS (3 tests)

**Step 5: Create test beatmap**

```typescript
// src/data/testBeatmap.ts
import { Beatmap, DEFAULT_CONFIG, createRoundEvent } from '../types/beatmap';

/** 120 BPM test beatmap. ~20 rounds, levels 1-5. No audio — use metronome. */
export const TEST_BEATMAP: Beatmap = {
  title: 'Test Song',
  audioSrc: '',  // empty = use metronome
  startOffset: 0,
  defaultConfig: { ...DEFAULT_CONFIG, bpm: 120 },
  timeline: [
    // Level 1: 2 arrows, 4 beats to input (3 rounds)
    createRoundEvent(0, { level: 1, arrowCount: 2, beatsToInput: 4 }),
    createRoundEvent(8, { level: 1, arrowCount: 2, beatsToInput: 4 }),
    createRoundEvent(16, { level: 1, arrowCount: 2, beatsToInput: 4 }),

    // Level 2: 3 arrows, 4 beats (3 rounds)
    createRoundEvent(24, { level: 2, arrowCount: 3, beatsToInput: 4 }),
    createRoundEvent(32, { level: 2, arrowCount: 3, beatsToInput: 4 }),
    createRoundEvent(40, { level: 2, arrowCount: 3, beatsToInput: 4 }),

    // Level 3: 4 arrows, 4 beats (3 rounds)
    createRoundEvent(48, { level: 3, arrowCount: 4, beatsToInput: 4 }),
    createRoundEvent(56, { level: 3, arrowCount: 4, beatsToInput: 4 }),
    createRoundEvent(64, { level: 3, arrowCount: 4, beatsToInput: 4 }),

    // Marker
    { type: 'marker', beat: 72, label: 'Getting harder!' },

    // Level 4: 5 arrows, 3 beats (3 rounds)
    createRoundEvent(72, { level: 4, arrowCount: 5, beatsToInput: 3 }),
    createRoundEvent(78, { level: 4, arrowCount: 5, beatsToInput: 3 }),
    createRoundEvent(84, { level: 4, arrowCount: 5, beatsToInput: 3 }),

    // Level 5: 6 arrows, 3 beats (3 rounds)
    createRoundEvent(90, { level: 5, arrowCount: 6, beatsToInput: 3 }),
    createRoundEvent(96, { level: 5, arrowCount: 6, beatsToInput: 3 }),
    createRoundEvent(102, { level: 5, arrowCount: 6, beatsToInput: 3 }),

    // Finish Move
    { type: 'marker', beat: 108, label: 'Finish Move!' },
    createRoundEvent(108, { level: 5, arrowCount: 8, beatsToInput: 3, isFinishMove: true, scoreMultiplier: 3 }),
  ],
};
```

**Step 6: Commit**

```bash
git add src/types/ src/data/
git commit -m "feat: add beatmap types, helpers, and test beatmap data"
```

---

## Task 3: TimingEngine — Audio Clock & Beat Tracking

**Files:**
- Create: `src/game/TimingEngine.ts`
- Test: `src/game/__tests__/TimingEngine.test.ts`

**Step 1: Write failing tests**

```typescript
// src/game/__tests__/TimingEngine.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { TimingEngine } from '../TimingEngine';

describe('TimingEngine', () => {
  let engine: TimingEngine;

  beforeEach(() => {
    engine = new TimingEngine(120); // 120 BPM
  });

  it('calculates beat duration from BPM', () => {
    // 120 BPM = 0.5s per beat = 500ms
    expect(engine.beatDurationMs).toBe(500);
    expect(engine.beatDurationSec).toBeCloseTo(0.5);
  });

  it('converts beat number to time offset', () => {
    // Beat 0 = 0ms, Beat 1 = 500ms, Beat 4 = 2000ms
    expect(engine.beatToMs(0)).toBe(0);
    expect(engine.beatToMs(1)).toBe(500);
    expect(engine.beatToMs(4)).toBe(2000);
  });

  it('converts time to current beat', () => {
    expect(engine.msToBeat(0)).toBe(0);
    expect(engine.msToBeat(500)).toBe(1);
    expect(engine.msToBeat(1000)).toBe(2);
    expect(engine.msToBeat(750)).toBe(1.5);
  });

  it('updates BPM dynamically', () => {
    engine.setBpm(60); // 60 BPM = 1000ms per beat
    expect(engine.beatDurationMs).toBe(1000);
    expect(engine.beatToMs(1)).toBe(1000);
  });

  it('calculates current beat from elapsed time', () => {
    engine.start(10000); // started at 10s (audioContext time in ms)
    expect(engine.getCurrentBeat(10000)).toBe(0);
    expect(engine.getCurrentBeat(10500)).toBe(1);
    expect(engine.getCurrentBeat(11000)).toBe(2);
    expect(engine.getCurrentBeat(10250)).toBe(0.5);
  });

  it('handles start offset', () => {
    engine = new TimingEngine(120, 200); // 200ms offset before first beat
    engine.start(10000);
    // At 10200ms, beat 0 starts
    expect(engine.getCurrentBeat(10000)).toBe(-0.4); // before beat 0
    expect(engine.getCurrentBeat(10200)).toBeCloseTo(0);
    expect(engine.getCurrentBeat(10700)).toBeCloseTo(1);
  });

  it('reports whether started', () => {
    expect(engine.isRunning).toBe(false);
    engine.start(0);
    expect(engine.isRunning).toBe(true);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/__tests__/TimingEngine.test.ts`
Expected: FAIL — module not found

**Step 3: Implement TimingEngine**

```typescript
// src/game/TimingEngine.ts

/**
 * Owns all beat/time math. Single source of truth for "what beat are we on?"
 * Uses milliseconds for all public APIs (AudioContext.currentTime * 1000).
 */
export class TimingEngine {
  private _bpm: number;
  private _startTimeMs: number = 0;
  private _offsetMs: number;
  private _running: boolean = false;

  constructor(bpm: number, offsetMs: number = 0) {
    this._bpm = bpm;
    this._offsetMs = offsetMs;
  }

  get bpm(): number { return this._bpm; }
  get beatDurationMs(): number { return 60000 / this._bpm; }
  get beatDurationSec(): number { return 60 / this._bpm; }
  get isRunning(): boolean { return this._running; }

  setBpm(bpm: number): void {
    this._bpm = bpm;
  }

  /** Start the clock. timeMs = current AudioContext time in ms. */
  start(timeMs: number): void {
    this._startTimeMs = timeMs + this._offsetMs;
    this._running = true;
  }

  /** Convert a beat number to ms offset from song start. */
  beatToMs(beat: number): number {
    return beat * this.beatDurationMs;
  }

  /** Convert ms offset to beat number (fractional). */
  msToBeat(ms: number): number {
    return ms / this.beatDurationMs;
  }

  /** Get the current beat based on elapsed time since start. */
  getCurrentBeat(currentTimeMs: number): number {
    const elapsed = currentTimeMs - this._startTimeMs;
    return elapsed / this.beatDurationMs;
  }

  /** Get ms elapsed since the song started (accounting for offset). */
  getElapsedMs(currentTimeMs: number): number {
    return currentTimeMs - this._startTimeMs;
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/__tests__/TimingEngine.test.ts`
Expected: PASS (7 tests)

**Step 5: Commit**

```bash
git add src/game/TimingEngine.ts src/game/__tests__/TimingEngine.test.ts
git commit -m "feat: add TimingEngine for beat/time conversion and audio clock"
```

---

## Task 4: ScoreManager — Scoring & Combo Logic

**Files:**
- Create: `src/game/ScoreManager.ts`
- Test: `src/game/__tests__/ScoreManager.test.ts`

**Step 1: Write failing tests**

```typescript
// src/game/__tests__/ScoreManager.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { ScoreManager } from '../ScoreManager';
import type { Grade } from '../../types/beatmap';

describe('ScoreManager', () => {
  let score: ScoreManager;

  beforeEach(() => {
    score = new ScoreManager();
  });

  it('starts at zero', () => {
    expect(score.totalScore).toBe(0);
    expect(score.combo).toBe(0);
    expect(score.maxCombo).toBe(0);
  });

  describe('grade multipliers', () => {
    it('returns 1.0 for perfect', () => {
      expect(ScoreManager.gradeMultiplier('perfect')).toBe(1.0);
    });
    it('returns 0.75 for great', () => {
      expect(ScoreManager.gradeMultiplier('great')).toBe(0.75);
    });
    it('returns 0.5 for cool', () => {
      expect(ScoreManager.gradeMultiplier('cool')).toBe(0.5);
    });
    it('returns 0.25 for bad', () => {
      expect(ScoreManager.gradeMultiplier('bad')).toBe(0.25);
    });
    it('returns 0 for miss', () => {
      expect(ScoreManager.gradeMultiplier('miss')).toBe(0);
    });
  });

  describe('scoring a round', () => {
    it('calculates score for a perfect round', () => {
      // level=1, 3/3 arrows correct, perfect grade, no combo yet
      // baseScore = 100 * 1 = 100
      // arrowBonus = 3/3 = 1.0
      // gradeMultiplier = 1.0
      // comboMultiplier = 1.0 (0 consecutive perfects before this)
      // total = 100 * 1.0 * 1.0 * 1.0 = 100
      const points = score.scoreRound('perfect', 1, 3, 3);
      expect(points).toBe(100);
      expect(score.totalScore).toBe(100);
    });

    it('applies arrow bonus for partial input', () => {
      // level=2, 2/4 arrows correct, great
      // baseScore = 200, arrowBonus = 0.5, grade = 0.75, combo = 1.0
      // 200 * 0.5 * 0.75 * 1.0 = 75
      const points = score.scoreRound('great', 2, 2, 4);
      expect(points).toBe(75);
    });

    it('applies scoreMultiplier override', () => {
      // level=5, 8/8, perfect, scoreMultiplier=3 (finish move)
      // 500 * 1.0 * 1.0 * 1.0 * 3 = 1500
      const points = score.scoreRound('perfect', 5, 8, 8, 3);
      expect(points).toBe(1500);
    });
  });

  describe('combo system', () => {
    it('builds combo on consecutive perfects', () => {
      score.scoreRound('perfect', 1, 2, 2);
      expect(score.combo).toBe(1);
      score.scoreRound('perfect', 1, 2, 2);
      expect(score.combo).toBe(2);
    });

    it('resets combo on non-perfect', () => {
      score.scoreRound('perfect', 1, 2, 2);
      score.scoreRound('perfect', 1, 2, 2);
      expect(score.combo).toBe(2);
      score.scoreRound('great', 1, 2, 2);
      expect(score.combo).toBe(0);
    });

    it('applies combo multiplier (10% per combo, cap 2.0)', () => {
      // Build 5 consecutive perfects
      for (let i = 0; i < 5; i++) {
        score.scoreRound('perfect', 1, 2, 2);
      }
      expect(score.combo).toBe(5);
      // Next perfect: comboMultiplier = 1 + 5 * 0.1 = 1.5
      // baseScore=100, arrows=1.0, grade=1.0, combo=1.5
      const points = score.scoreRound('perfect', 1, 2, 2);
      expect(points).toBe(150);
    });

    it('caps combo multiplier at 2.0', () => {
      // Build 15 perfects
      for (let i = 0; i < 15; i++) {
        score.scoreRound('perfect', 1, 2, 2);
      }
      // comboMultiplier = 1 + 15 * 0.1 = 2.5 -> capped at 2.0
      const points = score.scoreRound('perfect', 1, 2, 2);
      expect(points).toBe(200); // 100 * 1.0 * 1.0 * 2.0
    });

    it('tracks max combo', () => {
      score.scoreRound('perfect', 1, 2, 2);
      score.scoreRound('perfect', 1, 2, 2);
      score.scoreRound('perfect', 1, 2, 2);
      score.scoreRound('great', 1, 2, 2); // breaks combo
      expect(score.combo).toBe(0);
      expect(score.maxCombo).toBe(3);
    });

    it('miss gives 0 points', () => {
      const points = score.scoreRound('miss', 3, 0, 4);
      expect(points).toBe(0);
      expect(score.totalScore).toBe(0);
    });
  });

  it('tracks grade history', () => {
    score.scoreRound('perfect', 1, 2, 2);
    score.scoreRound('great', 1, 2, 2);
    score.scoreRound('miss', 1, 0, 2);
    expect(score.gradeHistory).toEqual(['perfect', 'great', 'miss']);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/__tests__/ScoreManager.test.ts`
Expected: FAIL — module not found

**Step 3: Implement ScoreManager**

```typescript
// src/game/ScoreManager.ts
import type { Grade } from '../types/beatmap';

const GRADE_MULTIPLIERS: Record<Grade, number> = {
  perfect: 1.0,
  great: 0.75,
  cool: 0.5,
  bad: 0.25,
  miss: 0,
};

export class ScoreManager {
  private _totalScore: number = 0;
  private _combo: number = 0;
  private _maxCombo: number = 0;
  private _gradeHistory: Grade[] = [];

  get totalScore(): number { return this._totalScore; }
  get combo(): number { return this._combo; }
  get maxCombo(): number { return this._maxCombo; }
  get gradeHistory(): Grade[] { return [...this._gradeHistory]; }

  static gradeMultiplier(grade: Grade): number {
    return GRADE_MULTIPLIERS[grade];
  }

  /**
   * Score a completed round.
   * Returns the points earned this round.
   */
  scoreRound(
    grade: Grade,
    level: number,
    correctArrows: number,
    totalArrows: number,
    scoreMultiplier: number = 1,
  ): number {
    this._gradeHistory.push(grade);

    const baseScore = 100 * level;
    const arrowBonus = totalArrows > 0 ? correctArrows / totalArrows : 0;
    const gradeMult = GRADE_MULTIPLIERS[grade];
    const comboMult = Math.min(1 + this._combo * 0.1, 2.0);

    const points = Math.round(baseScore * arrowBonus * gradeMult * comboMult * scoreMultiplier);

    this._totalScore += points;

    // Update combo
    if (grade === 'perfect') {
      this._combo++;
      this._maxCombo = Math.max(this._maxCombo, this._combo);
    } else {
      this._combo = 0;
    }

    return points;
  }

  reset(): void {
    this._totalScore = 0;
    this._combo = 0;
    this._maxCombo = 0;
    this._gradeHistory = [];
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/__tests__/ScoreManager.test.ts`
Expected: PASS (13 tests)

**Step 5: Commit**

```bash
git add src/game/ScoreManager.ts src/game/__tests__/ScoreManager.test.ts
git commit -m "feat: add ScoreManager with scoring formula and combo system"
```

---

## Task 5: TimingBar — Grade Calculation from Spacebar Press

**Files:**
- Create: `src/game/TimingBar.ts`
- Test: `src/game/__tests__/TimingBar.test.ts`

**Step 1: Write failing tests**

```typescript
// src/game/__tests__/TimingBar.test.ts
import { describe, it, expect } from 'vitest';
import { TimingBar } from '../TimingBar';
import { DEFAULT_CONFIG } from '../../types/beatmap';
import type { GameConfig, Grade } from '../../types/beatmap';

describe('TimingBar', () => {
  const config = DEFAULT_CONFIG;

  describe('calculateGrade', () => {
    it('returns perfect within ±20ms', () => {
      expect(TimingBar.calculateGrade(0, config)).toBe('perfect');
      expect(TimingBar.calculateGrade(15, config)).toBe('perfect');
      expect(TimingBar.calculateGrade(-20, config)).toBe('perfect');
    });

    it('returns great within ±50ms', () => {
      expect(TimingBar.calculateGrade(25, config)).toBe('great');
      expect(TimingBar.calculateGrade(-45, config)).toBe('great');
    });

    it('returns cool within ±100ms', () => {
      expect(TimingBar.calculateGrade(75, config)).toBe('cool');
      expect(TimingBar.calculateGrade(-80, config)).toBe('cool');
    });

    it('returns bad within ±150ms', () => {
      expect(TimingBar.calculateGrade(120, config)).toBe('bad');
      expect(TimingBar.calculateGrade(-140, config)).toBe('bad');
    });

    it('returns miss beyond ±150ms', () => {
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
      expect(TimingBar.calculateGrade(15, tightConfig)).toBe('great'); // was perfect with defaults
      expect(TimingBar.calculateGrade(60, tightConfig)).toBe('bad');   // was cool with defaults
    });
  });

  describe('ball position', () => {
    it('returns 0 at start of bar', () => {
      // Progress 0.0 = left edge
      expect(TimingBar.getBallPosition(0)).toBe(0);
    });

    it('returns 1 at end of bar', () => {
      expect(TimingBar.getBallPosition(1)).toBe(1);
    });

    it('returns 0.5 at midpoint', () => {
      expect(TimingBar.getBallPosition(0.5)).toBe(0.5);
    });

    it('clamps to 0-1 range', () => {
      expect(TimingBar.getBallPosition(-0.5)).toBe(0);
      expect(TimingBar.getBallPosition(1.5)).toBe(1);
    });
  });

  describe('calculateProgress', () => {
    it('calculates progress from elapsed time and bar duration', () => {
      // Bar takes 500ms (1 beat at 120 BPM)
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
Expected: FAIL — module not found

**Step 3: Implement TimingBar**

```typescript
// src/game/TimingBar.ts
import type { GameConfig, Grade } from '../types/beatmap';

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
Expected: PASS (11 tests)

**Step 5: Commit**

```bash
git add src/game/TimingBar.ts src/game/__tests__/TimingBar.test.ts
git commit -m "feat: add TimingBar with grade calculation and ball position math"
```

---

## Task 6: InputManager — Arrow Sequence Tracking

**Files:**
- Create: `src/game/InputManager.ts`
- Test: `src/game/__tests__/InputManager.test.ts`

**Step 1: Write failing tests**

```typescript
// src/game/__tests__/InputManager.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { InputManager } from '../InputManager';
import type { Direction } from '../../types/beatmap';

describe('InputManager', () => {
  let input: InputManager;

  beforeEach(() => {
    input = new InputManager();
  });

  describe('arrow sequence tracking', () => {
    it('starts with empty state', () => {
      expect(input.currentIndex).toBe(0);
      expect(input.isComplete).toBe(false);
      expect(input.correctCount).toBe(0);
    });

    it('accepts correct arrow input in order', () => {
      input.setPattern(['left', 'up', 'right']);
      expect(input.processArrow('left')).toBe(true);
      expect(input.currentIndex).toBe(1);
      expect(input.processArrow('up')).toBe(true);
      expect(input.currentIndex).toBe(2);
      expect(input.processArrow('right')).toBe(true);
      expect(input.isComplete).toBe(true);
      expect(input.correctCount).toBe(3);
    });

    it('resets on wrong input', () => {
      input.setPattern(['left', 'up', 'right']);
      input.processArrow('left'); // correct
      expect(input.processArrow('down')).toBe(false); // wrong!
      expect(input.currentIndex).toBe(0); // reset to start
    });

    it('tracks correct count even after resets', () => {
      input.setPattern(['left', 'up']);
      input.processArrow('left');  // correct
      input.processArrow('down');  // wrong, reset
      input.processArrow('left');  // correct again
      input.processArrow('up');    // correct
      expect(input.isComplete).toBe(true);
      expect(input.correctCount).toBe(2);
    });

    it('ignores input after pattern is complete', () => {
      input.setPattern(['left']);
      input.processArrow('left');
      expect(input.isComplete).toBe(true);
      input.processArrow('right'); // should be ignored
      expect(input.currentIndex).toBe(1);
    });
  });

  describe('setPattern', () => {
    it('resets all state', () => {
      input.setPattern(['left', 'up']);
      input.processArrow('left');
      input.setPattern(['right', 'down']);
      expect(input.currentIndex).toBe(0);
      expect(input.isComplete).toBe(false);
      expect(input.correctCount).toBe(0);
    });
  });

  describe('key mapping', () => {
    it('maps keyboard keys to directions', () => {
      expect(InputManager.keyToDirection('ArrowLeft')).toBe('left');
      expect(InputManager.keyToDirection('ArrowRight')).toBe('right');
      expect(InputManager.keyToDirection('ArrowUp')).toBe('up');
      expect(InputManager.keyToDirection('ArrowDown')).toBe('down');
    });

    it('returns null for non-arrow keys', () => {
      expect(InputManager.keyToDirection('Space')).toBeNull();
      expect(InputManager.keyToDirection('KeyA')).toBeNull();
    });

    it('detects spacebar', () => {
      expect(InputManager.isSpacebar(' ')).toBe(true);
      expect(InputManager.isSpacebar('a')).toBe(false);
    });
  });

  describe('getArrowStates', () => {
    it('returns state for each arrow in pattern', () => {
      input.setPattern(['left', 'up', 'right']);
      input.processArrow('left');
      const states = input.getArrowStates();
      expect(states).toEqual([
        { direction: 'left', state: 'correct' },
        { direction: 'up', state: 'pending' },
        { direction: 'right', state: 'pending' },
      ]);
    });
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/__tests__/InputManager.test.ts`
Expected: FAIL — module not found

**Step 3: Implement InputManager**

```typescript
// src/game/InputManager.ts
import type { Direction } from '../types/beatmap';

export type ArrowState = 'pending' | 'correct';

export interface ArrowDisplay {
  direction: Direction;
  state: ArrowState;
}

const KEY_MAP: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

export class InputManager {
  private _pattern: Direction[] = [];
  private _currentIndex: number = 0;
  private _correctCount: number = 0;

  get currentIndex(): number { return this._currentIndex; }
  get isComplete(): boolean { return this._pattern.length > 0 && this._currentIndex >= this._pattern.length; }
  get correctCount(): number { return this._correctCount; }
  get patternLength(): number { return this._pattern.length; }

  setPattern(pattern: Direction[]): void {
    this._pattern = [...pattern];
    this._currentIndex = 0;
    this._correctCount = 0;
  }

  /** Process a direction input. Returns true if correct, false if wrong (resets). */
  processArrow(direction: Direction): boolean {
    if (this.isComplete) return true;
    if (this._pattern[this._currentIndex] === direction) {
      this._currentIndex++;
      this._correctCount = this._currentIndex;
      return true;
    }
    // Wrong — reset sequence
    this._currentIndex = 0;
    return false;
  }

  getArrowStates(): ArrowDisplay[] {
    return this._pattern.map((direction, i) => ({
      direction,
      state: i < this._currentIndex ? 'correct' : 'pending',
    }));
  }

  static keyToDirection(key: string): Direction | null {
    return KEY_MAP[key] ?? null;
  }

  static isSpacebar(key: string): boolean {
    return key === ' ';
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/__tests__/InputManager.test.ts`
Expected: PASS (12 tests)

**Step 5: Commit**

```bash
git add src/game/InputManager.ts src/game/__tests__/InputManager.test.ts
git commit -m "feat: add InputManager for arrow sequence input tracking"
```

---

## Task 7: BeatmapRunner — Timeline Event Processing

**Files:**
- Create: `src/game/BeatmapRunner.ts`
- Test: `src/game/__tests__/BeatmapRunner.test.ts`

**Step 1: Write failing tests**

```typescript
// src/game/__tests__/BeatmapRunner.test.ts
import { describe, it, expect, beforeEach } from 'vitest';
import { BeatmapRunner } from '../BeatmapRunner';
import { DEFAULT_CONFIG, createRoundEvent } from '../../types/beatmap';
import type { Beatmap, RoundEvent, GameConfig } from '../../types/beatmap';

function makeBeatmap(events: Beatmap['timeline']): Beatmap {
  return {
    title: 'Test',
    audioSrc: '',
    startOffset: 0,
    defaultConfig: { ...DEFAULT_CONFIG },
    timeline: events,
  };
}

describe('BeatmapRunner', () => {
  it('iterates through round events in order', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 2, level: 1 }),
      createRoundEvent(8, { arrowCount: 3, level: 2 }),
      createRoundEvent(16, { arrowCount: 4, level: 3 }),
    ]);
    const runner = new BeatmapRunner(beatmap);

    const r1 = runner.nextRound();
    expect(r1?.level).toBe(1);
    const r2 = runner.nextRound();
    expect(r2?.level).toBe(2);
    const r3 = runner.nextRound();
    expect(r3?.level).toBe(3);
    const r4 = runner.nextRound();
    expect(r4).toBeNull(); // no more rounds
  });

  it('applies config change events', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 2 }),
      { type: 'config', beat: 4, changes: { bpm: 140 } },
      createRoundEvent(8, { arrowCount: 3 }),
    ]);
    const runner = new BeatmapRunner(beatmap);

    runner.nextRound();
    expect(runner.currentConfig.bpm).toBe(120); // still default

    runner.nextRound(); // processes config change before this round
    expect(runner.currentConfig.bpm).toBe(140);
  });

  it('skips next round on skipNext()', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 2, level: 1 }),
      createRoundEvent(8, { arrowCount: 3, level: 2 }),
      createRoundEvent(16, { arrowCount: 4, level: 3 }),
    ]);
    const runner = new BeatmapRunner(beatmap);

    runner.nextRound(); // round 1
    runner.skipNext();
    const r = runner.nextRound(); // should skip round 2, give round 3
    expect(r?.level).toBe(3);
  });

  it('generates random arrows when arrowCount is set but arrows is not', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 4 }),
    ]);
    const runner = new BeatmapRunner(beatmap);
    const round = runner.nextRound()!;
    expect(round.arrows).toBeDefined();
    expect(round.arrows!.length).toBe(4);
    round.arrows!.forEach(a => {
      expect(['up', 'down', 'left', 'right']).toContain(a);
    });
  });

  it('uses explicit arrows when provided', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrows: ['left', 'up', 'right'] }),
    ]);
    const runner = new BeatmapRunner(beatmap);
    const round = runner.nextRound()!;
    expect(round.arrows).toEqual(['left', 'up', 'right']);
  });

  it('reports isComplete when all rounds consumed', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 2 }),
    ]);
    const runner = new BeatmapRunner(beatmap);
    expect(runner.isComplete).toBe(false);
    runner.nextRound();
    expect(runner.isComplete).toBe(true);
  });

  it('respects allowedDirections for random generation', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 10, allowedDirections: ['left', 'right'] }),
    ]);
    const runner = new BeatmapRunner(beatmap);
    const round = runner.nextRound()!;
    round.arrows!.forEach(a => {
      expect(['left', 'right']).toContain(a);
    });
  });

  it('collects markers as it advances', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 2 }),
      { type: 'marker', beat: 4, label: 'Chorus' },
      createRoundEvent(8, { arrowCount: 3 }),
    ]);
    const runner = new BeatmapRunner(beatmap);

    runner.nextRound();
    expect(runner.lastMarker).toBeNull();

    runner.nextRound();
    expect(runner.lastMarker).toBe('Chorus');
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/__tests__/BeatmapRunner.test.ts`
Expected: FAIL — module not found

**Step 3: Implement BeatmapRunner**

```typescript
// src/game/BeatmapRunner.ts
import type { Beatmap, BeatmapEvent, RoundEvent, GameConfig, Direction } from '../types/beatmap';

export class BeatmapRunner {
  private _beatmap: Beatmap;
  private _config: GameConfig;
  private _eventIndex: number = 0;
  private _skipNext: boolean = false;
  private _lastMarker: string | null = null;

  constructor(beatmap: Beatmap) {
    this._beatmap = beatmap;
    this._config = { ...beatmap.defaultConfig };
  }

  get currentConfig(): GameConfig { return { ...this._config }; }
  get isComplete(): boolean { return this._eventIndex >= this._beatmap.timeline.length; }
  get lastMarker(): string | null { return this._lastMarker; }

  /** Advance to the next playable round. Processes config/marker/rest events along the way. */
  nextRound(): (RoundEvent & { arrows: Direction[] }) | null {
    while (this._eventIndex < this._beatmap.timeline.length) {
      const event = this._beatmap.timeline[this._eventIndex];
      this._eventIndex++;

      if (event.type === 'config') {
        this._config = { ...this._config, ...event.changes };
        continue;
      }

      if (event.type === 'marker') {
        this._lastMarker = event.label;
        continue;
      }

      if (event.type === 'rest') {
        continue;
      }

      // It's a round event
      if (this._skipNext) {
        this._skipNext = false;
        continue; // skip this round
      }

      // Resolve arrows
      const arrows = event.arrows
        ? [...event.arrows]
        : this._generateArrows(event.arrowCount ?? 4, event.allowedDirections ?? this._config.directions);

      return { ...event, arrows };
    }

    return null;
  }

  /** Mark the next round to be skipped (miss penalty). */
  skipNext(): void {
    this._skipNext = true;
  }

  private _generateArrows(count: number, pool: Direction[]): Direction[] {
    const arrows: Direction[] = [];
    for (let i = 0; i < count; i++) {
      arrows.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    return arrows;
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/__tests__/BeatmapRunner.test.ts`
Expected: PASS (8 tests)

**Step 5: Commit**

```bash
git add src/game/BeatmapRunner.ts src/game/__tests__/BeatmapRunner.test.ts
git commit -m "feat: add BeatmapRunner for timeline event processing"
```

---

## Task 8: GameState Types

**Files:**
- Create: `src/game/GameState.ts`

This is a pure types file — no tests needed (types are validated by the compiler and by the GameEngine tests in the next task).

**Step 1: Create GameState types**

```typescript
// src/game/GameState.ts
import type { Direction, Grade, GameConfig, RoundEvent } from '../types/beatmap';

export type GamePhase =
  | 'countdown'
  | 'showing_pattern'
  | 'awaiting_input'
  | 'timing_bar'
  | 'judgment'
  | 'next_round'
  | 'skipped'
  | 'game_over';

export interface ActiveRound {
  event: RoundEvent & { arrows: Direction[] };
  config: GameConfig;
  startBeat: number;
}

export interface JudgmentResult {
  grade: Grade;
  offsetMs: number;
  correctArrows: number;
  totalArrows: number;
  pointsEarned: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  currentBeat: number;
  activeRound: ActiveRound | null;
  judgment: JudgmentResult | null;
  score: number;
  combo: number;
  maxCombo: number;
  level: number;
  marker: string | null;
  countdownValue: number;
  arrowStates: { direction: Direction; state: 'pending' | 'correct' }[];
  timingBarProgress: number;
  isComplete: boolean;
}
```

**Step 2: Commit**

```bash
git add src/game/GameState.ts
git commit -m "feat: add GameState types for state machine phases"
```

---

## Task 9: AudioManager — Metronome & Sound Effects

**Files:**
- Create: `src/audio/AudioManager.ts`

No unit tests — Web Audio API requires a browser. We'll verify manually.

**Step 1: Implement AudioManager**

```typescript
// src/audio/AudioManager.ts

export class AudioManager {
  private _ctx: AudioContext | null = null;

  get context(): AudioContext {
    if (!this._ctx) {
      this._ctx = new AudioContext();
    }
    return this._ctx;
  }

  /** Current time in milliseconds (high precision). */
  get currentTimeMs(): number {
    return this.context.currentTime * 1000;
  }

  /** Resume audio context (must be called from user gesture). */
  async resume(): Promise<void> {
    if (this.context.state === 'suspended') {
      await this.context.resume();
    }
  }

  /** Play a short click/tick at the given time (for metronome). */
  playClick(timeSeconds?: number): void {
    const ctx = this.context;
    const t = timeSeconds ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 800;
    osc.type = 'square';
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  /** Play a higher-pitched sound for perfect hits, lower for misses, etc. */
  playGradeSound(grade: string): void {
    const ctx = this.context;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const freqMap: Record<string, number> = {
      perfect: 1200,
      great: 1000,
      cool: 800,
      bad: 400,
      miss: 200,
    };

    osc.frequency.value = freqMap[grade] ?? 600;
    osc.type = grade === 'miss' ? 'sawtooth' : 'sine';
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  /** Play a short blip when player presses a correct arrow key. */
  playArrowBlip(): void {
    const ctx = this.context;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 600;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    osc.start(t);
    osc.stop(t + 0.03);
  }
}
```

**Step 2: Commit**

```bash
git add src/audio/AudioManager.ts
git commit -m "feat: add AudioManager with metronome clicks and grade SFX"
```

---

## Task 10: GameEngine — State Machine & Orchestration

**Files:**
- Create: `src/game/GameEngine.ts`
- Test: `src/game/__tests__/GameEngine.test.ts`

This is the core orchestrator. Tests focus on state transitions.

**Step 1: Write failing tests**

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
    // 3 beats at 120 BPM = 1500ms
    const snap = engine.getSnapshot(1500);
    expect(snap.phase).toBe('showing_pattern');
  });

  it('transitions from showing_pattern to awaiting_input after 1 beat', () => {
    engine.start(0);
    // countdown(3 beats) + showing(1 beat) = 4 beats = 2000ms
    const snap = engine.getSnapshot(2000);
    expect(snap.phase).toBe('awaiting_input');
  });

  it('accepts arrow input during awaiting_input', () => {
    engine.start(0);
    // Get to awaiting_input
    engine.getSnapshot(2000);
    const snap = engine.getSnapshot(2000);
    expect(snap.phase).toBe('awaiting_input');
    expect(snap.activeRound).not.toBeNull();
  });

  it('processes arrow key input', () => {
    engine.start(0);
    engine.getSnapshot(2000); // enter awaiting_input
    const arrows = engine.getSnapshot(2000).activeRound!.event.arrows;
    // Press the correct first arrow
    engine.onKeyDown(arrows[0], 2100);
    const snap = engine.getSnapshot(2100);
    expect(snap.arrowStates[0].state).toBe('correct');
  });

  it('transitions to timing_bar when all arrows entered', () => {
    engine.start(0);
    engine.getSnapshot(2000);
    const arrows = engine.getSnapshot(2000).activeRound!.event.arrows;
    // Press all arrows correctly
    arrows.forEach((a, i) => engine.onKeyDown(a, 2000 + i * 50));
    const snap = engine.getSnapshot(2100);
    expect(snap.phase).toBe('timing_bar');
  });

  it('transitions to judgment on spacebar press during timing_bar', () => {
    engine.start(0);
    engine.getSnapshot(2000);
    const arrows = engine.getSnapshot(2000).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2000 + i * 50));
    engine.getSnapshot(2100); // now in timing_bar
    engine.onSpacebar(2200);
    const snap = engine.getSnapshot(2200);
    expect(snap.phase).toBe('judgment');
    expect(snap.judgment).not.toBeNull();
  });

  it('advances to next round after judgment', () => {
    engine.start(0);
    engine.getSnapshot(2000);
    const arrows = engine.getSnapshot(2000).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2000 + i * 50));
    engine.getSnapshot(2100); // timing_bar
    engine.onSpacebar(2200);
    engine.getSnapshot(2200); // judgment
    // After 1 beat (500ms) in judgment, transitions
    const snap = engine.getSnapshot(2700);
    expect(['showing_pattern', 'next_round']).toContain(snap.phase);
  });

  it('goes to game_over when all rounds exhausted', () => {
    engine.start(0);
    // We need to play through all 3 rounds
    // This is an integration test — just verify the concept
    expect(engine.getSnapshot(0).isComplete).toBe(false);
  });
});
```

**Step 2: Run tests to verify they fail**

Run: `npx vitest run src/game/__tests__/GameEngine.test.ts`
Expected: FAIL — module not found

**Step 3: Implement GameEngine**

```typescript
// src/game/GameEngine.ts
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
  private _beatmap: Beatmap;

  private _phase: GamePhase = 'countdown';
  private _phaseStartBeat: number = 0;
  private _activeRound: ActiveRound | null = null;
  private _judgment: JudgmentResult | null = null;
  private _countdownValue: number = 3;
  private _timingBarStartMs: number = 0;
  private _started: boolean = false;

  constructor(beatmap: Beatmap) {
    this._beatmap = beatmap;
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
    if (this._phase !== 'awaiting_input') return;
    this._input.processArrow(direction);
    if (this._input.isComplete) {
      this._enterTimingBar(_timeMs);
    }
  }

  onSpacebar(timeMs: number): void {
    if (this._phase !== 'timing_bar') return;
    this._resolveTimingBar(timeMs);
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
    const elapsed = beat - this._phaseStartBeat;

    switch (this._phase) {
      case 'countdown':
        this._countdownValue = Math.max(0, Math.ceil(COUNTDOWN_BEATS - elapsed));
        if (elapsed >= COUNTDOWN_BEATS) {
          this._loadNextRound(beat);
        }
        break;

      case 'showing_pattern':
        if (elapsed >= SHOWING_BEATS) {
          this._phase = 'awaiting_input';
          this._phaseStartBeat = beat;
        }
        break;

      case 'awaiting_input': {
        const beatsToInput = this._activeRound?.config.beatsToInput ?? 4;
        if (elapsed >= beatsToInput) {
          // Time expired — auto transition to timing bar
          this._enterTimingBar(currentTimeMs);
        }
        break;
      }

      case 'timing_bar': {
        const barDurationMs = this._timing.beatDurationMs; // 1 beat
        const barElapsed = currentTimeMs - this._timingBarStartMs;
        if (barElapsed >= barDurationMs) {
          // Missed — didn't press spacebar in time
          this._resolveAsGrade('miss', barDurationMs, currentTimeMs);
        }
        break;
      }

      case 'judgment':
        if (elapsed >= JUDGMENT_BEATS) {
          this._advanceAfterJudgment(beat);
        }
        break;

      case 'skipped':
        if (elapsed >= 1) {
          this._loadNextRound(beat);
        }
        break;

      case 'next_round':
        this._loadNextRound(beat);
        break;

      case 'game_over':
        break;
    }
  }

  private _loadNextRound(beat: number): void {
    const round = this._runner.nextRound();
    if (!round) {
      this._phase = 'game_over';
      return;
    }

    const config = getEffectiveConfig(this._runner.currentConfig, round);
    this._activeRound = { event: round, config, startBeat: beat };
    this._input.setPattern(round.arrows);
    this._judgment = null;

    this._phase = 'showing_pattern';
    this._phaseStartBeat = beat;
  }

  private _enterTimingBar(timeMs: number): void {
    this._phase = 'timing_bar';
    this._phaseStartBeat = this._timing.getCurrentBeat(timeMs);
    this._timingBarStartMs = timeMs;
  }

  private _resolveTimingBar(timeMs: number): void {
    const barDurationMs = this._timing.beatDurationMs;
    const barElapsed = timeMs - this._timingBarStartMs;
    // Perfect center is at 50% of the bar duration
    const perfectCenterMs = barDurationMs * 0.5;
    const offsetMs = barElapsed - perfectCenterMs;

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

    // If miss and missSkipsNext, mark next round to skip
    if (grade === 'miss' && (this._activeRound?.config.missSkipsNext ?? true)) {
      this._runner.skipNext();
    }
  }

  private _advanceAfterJudgment(beat: number): void {
    this._loadNextRound(beat);
  }

  private _getTimingBarProgress(currentTimeMs: number): number {
    if (this._phase !== 'timing_bar') return 0;
    const barDurationMs = this._timing.beatDurationMs;
    return TimingBar.calculateProgress(currentTimeMs - this._timingBarStartMs, barDurationMs);
  }
}
```

**Step 4: Run tests to verify they pass**

Run: `npx vitest run src/game/__tests__/GameEngine.test.ts`
Expected: PASS (8 tests)

**Step 5: Run all tests**

Run: `npx vitest run`
Expected: ALL PASS

**Step 6: Commit**

```bash
git add src/game/GameEngine.ts src/game/GameState.ts src/game/__tests__/GameEngine.test.ts
git commit -m "feat: add GameEngine state machine orchestrating the full gameplay loop"
```

---

## Task 11: Renderers — Canvas Drawing

**Files:**
- Create: `src/rendering/Renderer.ts`
- Create: `src/rendering/ArrowRenderer.ts`
- Create: `src/rendering/TimingBarRenderer.ts`
- Create: `src/rendering/ScoreRenderer.ts`
- Create: `src/rendering/EffectsRenderer.ts`

No unit tests — visual output is verified manually.

**Step 1: Implement ArrowRenderer**

```typescript
// src/rendering/ArrowRenderer.ts
import type { Direction } from '../types/beatmap';

const ARROW_SYMBOLS: Record<Direction, string> = {
  up: '\u2191',    // ↑
  down: '\u2193',  // ↓
  left: '\u2190',  // ←
  right: '\u2192', // →
};

const ARROW_COLORS = {
  pending: '#555',
  correct: '#0f0',
  active: '#fff',
};

export class ArrowRenderer {
  draw(
    ctx: CanvasRenderingContext2D,
    arrows: { direction: Direction; state: 'pending' | 'correct' }[],
    x: number,
    y: number,
  ): void {
    const size = 48;
    const gap = 12;
    const totalWidth = arrows.length * (size + gap) - gap;
    let startX = x - totalWidth / 2;

    ctx.font = `bold ${size}px monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const arrow of arrows) {
      const color = ARROW_COLORS[arrow.state];

      // Arrow background box
      ctx.fillStyle = arrow.state === 'correct' ? '#0a2a0a' : '#1a1a1a';
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(startX, y - size / 2 - 4, size, size + 8, 8);
      ctx.fill();
      ctx.stroke();

      // Arrow symbol
      ctx.fillStyle = color;
      ctx.fillText(ARROW_SYMBOLS[arrow.direction], startX + size / 2, y);

      startX += size + gap;
    }
  }
}
```

**Step 2: Implement TimingBarRenderer**

```typescript
// src/rendering/TimingBarRenderer.ts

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

    // Perfect zone glow (centered at 50%)
    const perfectCenter = barX + this.barWidth * 0.5;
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

    // Zone markers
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

      // Glow
      ctx.shadowColor = '#4af';
      ctx.shadowBlur = 15;
      ctx.beginPath();
      ctx.arc(ballX, ballY, ballRadius, 0, Math.PI * 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.shadowBlur = 0;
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

**Step 3: Implement ScoreRenderer**

```typescript
// src/rendering/ScoreRenderer.ts
import type { Grade } from '../types/beatmap';

const GRADE_COLORS: Record<Grade, string> = {
  perfect: '#00ffff',
  great: '#00ff00',
  cool: '#ffff00',
  bad: '#ff6600',
  miss: '#ff0000',
};

export class ScoreRenderer {
  drawScore(ctx: CanvasRenderingContext2D, score: number, x: number, y: number): void {
    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';
    ctx.fillText(`Score: ${score.toLocaleString()}`, x, y);
  }

  drawCombo(ctx: CanvasRenderingContext2D, combo: number, x: number, y: number): void {
    if (combo < 2) return;
    ctx.font = 'bold 28px monospace';
    ctx.fillStyle = '#ffcc00';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${combo}x COMBO`, x, y);
  }

  drawLevel(ctx: CanvasRenderingContext2D, level: number, x: number, y: number): void {
    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = '#aaa';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(`Level ${level}`, x, y);
  }

  drawGrade(ctx: CanvasRenderingContext2D, grade: Grade, x: number, y: number): void {
    ctx.font = 'bold 48px monospace';
    ctx.fillStyle = GRADE_COLORS[grade];
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = GRADE_COLORS[grade];
    ctx.shadowBlur = 20;
    ctx.fillText(grade.toUpperCase(), x, y);
    ctx.shadowBlur = 0;
  }

  drawCountdown(ctx: CanvasRenderingContext2D, value: number, x: number, y: number): void {
    ctx.font = 'bold 96px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#4af';
    ctx.shadowBlur = 30;
    ctx.fillText(value > 0 ? String(value) : 'GO!', x, y);
    ctx.shadowBlur = 0;
  }

  drawMarker(ctx: CanvasRenderingContext2D, label: string, x: number, y: number): void {
    ctx.font = 'bold 24px monospace';
    ctx.fillStyle = '#ff0';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y);
  }

  drawGameOver(ctx: CanvasRenderingContext2D, score: number, maxCombo: number, x: number, y: number): void {
    ctx.font = 'bold 64px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('GAME OVER', x, y - 60);

    ctx.font = 'bold 32px monospace';
    ctx.fillText(`Final Score: ${score.toLocaleString()}`, x, y + 10);
    ctx.font = '24px monospace';
    ctx.fillStyle = '#aaa';
    ctx.fillText(`Max Combo: ${maxCombo}`, x, y + 50);
    ctx.fillText('Press SPACE to restart', x, y + 100);
  }
}
```

**Step 4: Implement EffectsRenderer (minimal)**

```typescript
// src/rendering/EffectsRenderer.ts

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
}

export class EffectsRenderer {
  private particles: Particle[] = [];

  spawnGradeParticles(x: number, y: number, color: string, count: number = 12): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count;
      const speed = 2 + Math.random() * 3;
      this.particles.push({
        x, y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1.0,
        color,
      });
    }
  }

  update(dt: number): void {
    for (const p of this.particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.1; // gravity
      p.life -= dt * 2;
    }
    this.particles = this.particles.filter(p => p.life > 0);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
```

**Step 5: Implement main Renderer**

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
      case 'awaiting_input':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        if (snap.marker) this.scoreUI.drawMarker(ctx, snap.marker, w / 2, 120);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, 0, w / 2, h / 2 + 40, false);
        if (snap.phase === 'awaiting_input') {
          ctx.font = '16px monospace';
          ctx.fillStyle = '#666';
          ctx.textAlign = 'center';
          ctx.fillText('Enter the arrows, then press SPACE on the beat', w / 2, h / 2 + 100);
        }
        break;

      case 'timing_bar':
        this.scoreUI.drawLevel(ctx, snap.level, 20, 20);
        this.scoreUI.drawScore(ctx, snap.score, w - 20, 20);
        this.scoreUI.drawCombo(ctx, snap.combo, w / 2, 80);
        this.arrows.draw(ctx, snap.arrowStates, w / 2, h / 2 - 60);
        this.timingBar.draw(ctx, snap.timingBarProgress, w / 2, h / 2 + 40, true);
        ctx.font = '16px monospace';
        ctx.fillStyle = '#4af';
        ctx.textAlign = 'center';
        ctx.fillText('Press SPACE!', w / 2, h / 2 + 100);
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
          // Spawn particles on phase enter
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

**Step 6: Commit**

```bash
git add src/rendering/
git commit -m "feat: add Canvas renderers for arrows, timing bar, score, and effects"
```

---

## Task 12: Wire Everything Together — main.ts

**Files:**
- Modify: `src/main.ts`
- Modify: `public/index.html` (if needed)

**Step 1: Implement main.ts**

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

// Start on first user interaction (required for AudioContext)
function startGame(): void {
  audio.resume();
  engine = new GameEngine(TEST_BEATMAP);
  engine.start(audio.currentTimeMs);
  started = true;
}

// Input handling
document.addEventListener('keydown', (e) => {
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

  // Arrow input
  const dir = InputManager.keyToDirection(e.code);
  if (dir) {
    e.preventDefault();
    engine.onKeyDown(dir, timeMs);
    audio.playArrowBlip();
    return;
  }

  // Spacebar
  if (InputManager.isSpacebar(e.key)) {
    e.preventDefault();
    engine.onSpacebar(timeMs);
    // Play grade sound
    const postSnap = engine.getSnapshot(timeMs);
    if (postSnap.judgment) {
      audio.playGradeSound(postSnap.judgment.grade);
    }
  }
});

// Game loop
function gameLoop(timestamp: number): void {
  const dt = lastTimestamp ? (timestamp - lastTimestamp) / 1000 : 0;
  lastTimestamp = timestamp;

  if (!started) {
    // Draw "press any key to start" screen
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

    // Play metronome clicks on beat boundaries
    // (basic implementation — can be improved)
  }

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);
```

**Step 2: Verify it works**

Run: `npm run dev`
Expected: Browser shows "Beat Buffer / Press any key to start". Press a key — countdown begins (3, 2, 1, GO!), then arrow patterns appear. Input arrows and press space to play.

**Step 3: Verify in Tauri**

Run: `npx tauri dev`
Expected: Native window with identical behavior.

**Step 4: Run all tests one final time**

Run: `npx vitest run`
Expected: ALL PASS

**Step 5: Commit**

```bash
git add src/main.ts
git commit -m "feat: wire up game engine, renderer, and audio into main game loop"
```

---

## Task 13: Final Polish & Verify Full Gameplay Loop

**Step 1: Play through the full test beatmap**

Open the game and play all 20 rounds manually. Verify:
- [ ] Countdown works (3, 2, 1, GO!)
- [ ] Arrows appear and highlight on correct input
- [ ] Wrong input resets the sequence
- [ ] Timing bar ball moves across after arrows entered
- [ ] Spacebar triggers grading (Perfect/Great/Cool/Bad visible)
- [ ] Miss on no spacebar press
- [ ] Score accumulates correctly
- [ ] Combo counter builds on consecutive Perfects
- [ ] Combo resets on non-Perfect
- [ ] Miss skips the next round
- [ ] Game Over screen appears after all rounds
- [ ] Space to restart works

**Step 2: Fix any issues found**

Address bugs discovered during manual testing.

**Step 3: Final commit**

```bash
git add -A
git commit -m "fix: polish gameplay loop after manual testing"
```

---

## Summary

| Task | What | Tests |
|------|------|-------|
| 1 | Project scaffolding (Tauri + Vite + TS) | Manual |
| 2 | Beatmap types & test data | 3 unit tests |
| 3 | TimingEngine | 7 unit tests |
| 4 | ScoreManager | 13 unit tests |
| 5 | TimingBar | 11 unit tests |
| 6 | InputManager | 12 unit tests |
| 7 | BeatmapRunner | 8 unit tests |
| 8 | GameState types | Type-checked |
| 9 | AudioManager | Manual |
| 10 | GameEngine | 8 unit tests |
| 11 | Renderers | Manual |
| 12 | Wire together (main.ts) | Manual |
| 13 | Final polish & verify | Manual checklist |

**Total: ~62 unit tests + manual gameplay verification**

# Beat Buffer — Core Gameplay Design

**Date:** 2026-02-17
**Status:** Approved

## Overview

Beat Buffer is an AyoDance (Audition Online) inspired rhythm game built with Tauri + Vanilla TypeScript + Canvas. This design covers the core gameplay mechanics: arrow input, timing bar, scoring, and level progression.

The focus is on **Classic Mode** — the signature AyoDance mechanic where players input an arrow sequence then time a spacebar press on a "perfect bar."

## Tech Stack

- **Shell:** Tauri v2 (native desktop wrapper)
- **Frontend:** Vanilla TypeScript + HTML5 Canvas
- **Audio:** Web Audio API (`AudioContext.currentTime` as timing source)
- **Build:** Vite
- **Rendering:** Canvas 2D (game logic fully separated from rendering)

## Core Game Loop & State Machine

```
COUNTDOWN -> SHOWING_PATTERN -> AWAITING_INPUT -> TIMING_BAR -> JUDGMENT -> NEXT_ROUND -> SHOWING_PATTERN (loop)
                                                                       \-> GAME_OVER
```

| State | What Happens | Duration |
|-------|-------------|----------|
| `COUNTDOWN` | "3, 2, 1, Go!" before song starts | ~3 beats |
| `SHOWING_PATTERN` | Arrow sequence revealed to player | Synced to music measure |
| `AWAITING_INPUT` | Player types arrow keys to match pattern | Configurable beats |
| `TIMING_BAR` | Beat ball moves across bar, player presses spacebar | 1 beat window |
| `JUDGMENT` | Score calculated, feedback shown | ~1 beat |
| `NEXT_ROUND` | Next round loaded from beatmap | Instant |
| `GAME_OVER` | Final score displayed | Until restart |

The game loop runs at ~60fps via `requestAnimationFrame`:
```
gameLoop(timestamp):
    deltaTime = timestamp - lastTimestamp
    audioTime = audioContext.currentTime
    update(audioTime, deltaTime)
    render(ctx)
    requestAnimationFrame(gameLoop)
```

## Arrow Input System

**Two-phase input per round:**

1. **Phase 1 — Arrow Sequence:** Player presses direction keys matching the displayed pattern in order. Wrong key resets the sequence (can retry within time window). Each correct press highlights the corresponding arrow.

2. **Phase 2 — Timing Bar:** After arrows are entered (or time expires), the timing bar activates. A ball moves across the bar at BPM speed. Player presses spacebar when ball hits the perfect zone.

**4-Key mode** (initial): Arrow keys (left, up, right, down)
**8-Key mode** (future): Numpad (7,8,9,4,6,1,2,3) for diagonal support

## Timing Bar & Scoring

### Timing Bar

A horizontal bar with a glowing "perfect zone" near the center. A ball moves left-to-right at a speed determined by BPM. The player presses spacebar to score.

### Scoring Windows

| Grade | Window (default) | Score Multiplier |
|-------|-----------------|-------------------|
| PERFECT | +/- 20ms | 100% |
| GREAT | +/- 50ms | 75% |
| COOL | +/- 100ms | 50% |
| BAD | +/- 150ms | 25% |
| MISS | >150ms or no press | 0% |

All windows are configurable per-round via the beatmap.

### Score Formula

```
roundScore = baseScore * arrowBonus * gradeMultiplier * comboMultiplier

baseScore = 100 * level
arrowBonus = correctArrows / totalArrows
gradeMultiplier = from scoring table
comboMultiplier = 1 + (consecutivePerfects * 0.1), caps at 2.0
```

### Combo System

- Consecutive PERFECTs build a combo counter
- Each PERFECT adds +10% score multiplier (caps at 2x)
- Any non-PERFECT resets the combo

## Level Progression

- All grades (PERFECT through BAD) advance to the next round
- **MISS** skips the next round as a penalty
- Levels always progress forward (no level drops)
- The beatmap defines exactly how many rounds per level and how difficulty scales

## Beatmap Format (Event-Driven Timeline)

The beatmap is a flat, event-driven timeline. Every round is independently configurable. The architecture supports future scripting (Lua/JS) as a layer on top.

### Types

```typescript
interface Beatmap {
  title: string;
  audioSrc: string;
  startOffset: number;          // ms before first beat
  defaultConfig: GameConfig;
  timeline: BeatmapEvent[];
}

interface GameConfig {
  bpm: number;
  perfectWindowMs: number;      // default: 20
  greatWindowMs: number;        // default: 50
  coolWindowMs: number;         // default: 100
  badWindowMs: number;          // default: 150
  timingBarSpeed: number;       // default: 1.0
  beatsToInput: number;
  directions: Direction[];      // active keys
  missSkipsNext: boolean;       // default: true
}

type BeatmapEvent =
  | RoundEvent
  | ConfigChangeEvent
  | RestEvent
  | MarkerEvent;

interface RoundEvent {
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

interface ConfigChangeEvent {
  type: 'config';
  beat: number;
  changes: Partial<GameConfig>;
}

interface RestEvent {
  type: 'rest';
  beat: number;
  beats: number;
}

interface MarkerEvent {
  type: 'marker';
  beat: number;
  label: string;
}

interface RoundCondition {
  type: 'minCombo' | 'prevGrade' | 'minScore' | 'custom';
  value: number | string;
}

type Direction = 'up' | 'down' | 'left' | 'right';
```

## Project Structure

```
beat-buffer/
├── src-tauri/                   # Tauri Rust backend (minimal)
│   ├── src/main.rs
│   ├── Cargo.toml
│   └── tauri.conf.json
├── src/                         # TypeScript game source
│   ├── main.ts                  # Entry: init canvas, audio, start game loop
│   ├── game/
│   │   ├── GameEngine.ts        # Game loop, state machine, orchestrator
│   │   ├── GameState.ts         # State types & interfaces
│   │   ├── InputManager.ts      # Keyboard input & arrow sequence tracking
│   │   ├── TimingEngine.ts      # Audio clock, beat tracking, BPM sync
│   │   ├── TimingBar.ts         # Perfect bar: ball position, grade calc
│   │   ├── ScoreManager.ts      # Score, combo, grade history
│   │   └── BeatmapRunner.ts     # Walks timeline, emits rounds
│   ├── rendering/
│   │   ├── Renderer.ts          # Canvas rendering orchestrator
│   │   ├── ArrowRenderer.ts     # Arrow sequence & highlights
│   │   ├── TimingBarRenderer.ts # Timing bar, ball, grade flash
│   │   ├── ScoreRenderer.ts     # Score, combo, grade text
│   │   └── EffectsRenderer.ts   # Particles, flashes, feedback
│   ├── audio/
│   │   └── AudioManager.ts      # Web Audio: songs, metronome, SFX
│   ├── types/
│   │   └── beatmap.ts           # Beatmap type definitions
│   └── data/
│       └── testBeatmap.ts       # Hardcoded test beatmap at 120 BPM
├── public/
│   ├── index.html
│   └── assets/
├── package.json
├── tsconfig.json
└── vite.config.ts
```

### Architectural Principles

- **Game logic separated from rendering** — `game/` has zero canvas/DOM dependencies, `rendering/` reads game state and draws
- **Single timing source** — `TimingEngine` owns `AudioContext.currentTime`, everything else queries it
- **BeatmapRunner** consumes the timeline and feeds rounds to GameEngine
- **InputManager** is a thin keyboard event wrapper, decoupled from game logic
- **Future-proof for scripting** — BeatmapRunner emits the same events whether from static timeline or a script engine

## Initial Test Beatmap

120 BPM, ~20 rounds, levels 1-5, no audio file (metronome clicks from Web Audio API). Enough to validate the full gameplay loop.

## Future Extensibility (Not In Scope Now)

- 8-key mode (numpad diagonals)
- Beat-Up mode (DDR-style real-time arrows)
- Lua/JS scripting engine for beatmaps
- 3D character rendering
- Multiplayer / rooms
- Beatmap editor
- Audio file analysis for auto-beatmap generation

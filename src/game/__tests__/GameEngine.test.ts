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

function makeHighLevelBeatmap(): Beatmap {
  return {
    title: 'Hard',
    audioSrc: '',
    startOffset: 0,
    defaultConfig: { ...DEFAULT_CONFIG, bpm: 120 },
    timeline: [
      createRoundEvent(0, { level: 6, arrowCount: 2, beatsToInput: 4 }),
      createRoundEvent(8, { level: 7, arrowCount: 3, beatsToInput: 4 }),
      createRoundEvent(16, { level: 8, arrowCount: 4, beatsToInput: 4 }),
    ],
  };
}

// At 120 BPM: beat = 500ms
// Countdown = 3 beats = 1500ms, playing starts at 1500ms
// Bar duration = 4 beats = 2000ms
// Perfect zone at 85%: 1500 + 1700 = 3200ms
// Bar end: 1500 + 2000 = 3500ms
// Judgment lasts 1 beat = 500ms (ends at 3700ms for spacebar at 3200ms)

describe('GameEngine', () => {
  let engine: GameEngine;

  beforeEach(() => {
    engine = new GameEngine(makeBeatmap());
  });

  it('starts in countdown phase', () => {
    engine.start(0);
    expect(engine.getSnapshot(0).phase).toBe('countdown');
  });

  it('transitions from countdown directly to playing', () => {
    engine.start(0);
    const snap = engine.getSnapshot(1500);
    expect(snap.phase).toBe('playing');
  });

  it('has timing bar moving during playing phase', () => {
    engine.start(0);
    const snap = engine.getSnapshot(2000);
    expect(snap.phase).toBe('playing');
    expect(snap.timingBarProgress).toBeCloseTo(0.25, 1);
  });

  it('accepts arrow input during playing phase', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    engine.onKeyDown(arrows[0], 1600);
    const snap = engine.getSnapshot(1600);
    expect(snap.arrowStates[0].state).toBe('correct');
  });

  it('enters judgment phase on spacebar with correct grade', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    const snap = engine.getSnapshot(3200);
    expect(snap.phase).toBe('judgment');
    expect(snap.judgment!.grade).toBe('perfect');
  });

  it('allows spacebar even before all arrows are entered', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    engine.onKeyDown(arrows[0], 1600);
    engine.onSpacebar(3200);
    const snap = engine.getSnapshot(3200);
    expect(snap.judgment!.correctArrows).toBe(1);
    expect(snap.judgment!.totalArrows).toBe(2);
  });

  it('auto-misses when ball reaches end of bar without spacebar', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const snap = engine.getSnapshot(3500);
    expect(snap.phase).toBe('judgment');
    expect(snap.judgment!.grade).toBe('miss');
  });

  it('levels 1-5: goes directly to next round after judgment (no transition)', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    // Judgment at beat 6.4, lasts 1 beat → ends at 3700ms
    const snap = engine.getSnapshot(3700);
    expect(snap.phase).toBe('playing');
    expect(snap.level).toBe(2);
  });

  it('provides judgmentAgeMs for overlay fade-out', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    const snap = engine.getSnapshot(3300);
    expect(snap.judgment!.grade).toBe('perfect');
    expect(snap.judgmentAgeMs).toBe(100);
  });

  it('increments judgmentId on each judgment', () => {
    engine.start(0);
    expect(engine.getSnapshot(0).judgmentId).toBe(0);

    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    expect(engine.getSnapshot(3200).judgmentId).toBe(1);
  });

  it('reports isComplete false initially', () => {
    engine.start(0);
    expect(engine.getSnapshot(0).isComplete).toBe(false);
  });
});

describe('GameEngine — recovery passes', () => {
  it('level 6+: enters transition after judgment (1 empty bar sweep)', () => {
    const engine = new GameEngine(makeHighLevelBeatmap());
    engine.start(0);
    engine.getSnapshot(1500); // enter playing
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200); // perfect
    // Judgment ends at ~3700ms, then transition starts
    const snap = engine.getSnapshot(3700);
    expect(snap.phase).toBe('transition');
  });

  it('level 6+: transition ball sweeps 0→1 over bar duration', () => {
    const engine = new GameEngine(makeHighLevelBeatmap());
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    // Transition starts at ~3700ms, bar = 2000ms
    // At 4700ms (1000ms into transition), progress = 1000/2000 = 0.5
    const snap = engine.getSnapshot(4700);
    expect(snap.phase).toBe('transition');
    expect(snap.timingBarProgress).toBeCloseTo(0.5, 1);
  });

  it('level 6+: loads next round after transition completes', () => {
    const engine = new GameEngine(makeHighLevelBeatmap());
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    // Judgment: 500ms, transition: 2000ms → next round at ~5700ms
    const snap = engine.getSnapshot(5700);
    expect(snap.phase).toBe('playing');
    expect(snap.level).toBe(7);
  });

  it('level 6+ miss: 2 transition passes (recovery + skip)', () => {
    const engine = new GameEngine(makeHighLevelBeatmap());
    engine.start(0);
    engine.getSnapshot(1500);
    // Don't press any arrows, let it auto-miss at 3500ms
    const missSnap = engine.getSnapshot(3500);
    expect(missSnap.judgment!.grade).toBe('miss');
    // Judgment (1 beat = 500ms) ends at ~4000ms, then 2 transition passes (2 * 2000ms)
    const transSnap = engine.getSnapshot(4000);
    expect(transSnap.phase).toBe('transition');
    // After 2 * 2000ms = 4000ms of transition → next round at ~8000ms
    const nextSnap = engine.getSnapshot(8000);
    expect(nextSnap.phase).toBe('playing');
    // Round 2 was skipped, so level 8 (round 3)
    expect(nextSnap.level).toBe(8);
  });

  it('recoveryPasses can be overridden per round', () => {
    const beatmap: Beatmap = {
      title: 'Custom',
      audioSrc: '',
      startOffset: 0,
      defaultConfig: { ...DEFAULT_CONFIG, bpm: 120 },
      timeline: [
        // Level 1 with forced recovery pass
        createRoundEvent(0, { level: 1, arrowCount: 2, beatsToInput: 4, recoveryPasses: 1 }),
        createRoundEvent(8, { level: 1, arrowCount: 2, beatsToInput: 4 }),
      ],
    };
    const engine = new GameEngine(beatmap);
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    // Should enter transition despite being level 1
    const snap = engine.getSnapshot(3700);
    expect(snap.phase).toBe('transition');
  });
});

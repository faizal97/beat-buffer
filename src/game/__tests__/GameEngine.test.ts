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

// At 120 BPM: beat = 500ms
// Countdown = 3 beats = 1500ms
// Playing starts at 1500ms (showing_pattern + judgment are instant)
// Bar duration = beatsToInput * 500ms = 4 * 500 = 2000ms
// Perfect zone at 85%: 1500 + 1700 = 3200ms
// Bar end: 1500 + 2000 = 3500ms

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
    // countdown = 3 beats = 1500ms, showing + judgment = 0 beats
    const snap = engine.getSnapshot(1500);
    expect(snap.phase).toBe('playing');
  });

  it('has timing bar moving during playing phase', () => {
    engine.start(0);
    // playing starts at 1500ms, bar duration = 2000ms
    // At 2000ms (500ms into playing), progress = 500/2000 = 0.25
    const snap = engine.getSnapshot(2000);
    expect(snap.phase).toBe('playing');
    expect(snap.timingBarProgress).toBeCloseTo(0.25, 1);
  });

  it('accepts arrow input during playing phase', () => {
    engine.start(0);
    engine.getSnapshot(1500); // enter playing
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    engine.onKeyDown(arrows[0], 1600);
    const snap = engine.getSnapshot(1600);
    expect(snap.arrowStates[0].state).toBe('correct');
  });

  it('accepts spacebar during playing phase for judgment', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    // spacebar at perfect zone: 1500 + 1700 = 3200ms
    engine.onSpacebar(3200);
    const snap = engine.getSnapshot(3200);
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
    engine.getSnapshot(1500); // enter playing
    // bar ends at 1500 + 2000 = 3500ms
    const snap = engine.getSnapshot(3500);
    expect(snap.judgment!.grade).toBe('miss');
  });

  it('advances to next round immediately after judgment', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    const snap = engine.getSnapshot(3200);
    // Already advanced to round 2
    expect(snap.phase).toBe('playing');
    expect(snap.level).toBe(2);
  });

  it('provides judgmentAgeMs for overlay fade-out', () => {
    engine.start(0);
    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    const snap = engine.getSnapshot(3300); // 100ms after judgment
    expect(snap.judgment!.grade).toBe('perfect');
    expect(snap.judgmentAgeMs).toBe(100);
  });

  it('increments judgmentId on each judgment', () => {
    engine.start(0);
    const snap0 = engine.getSnapshot(0);
    expect(snap0.judgmentId).toBe(0);

    engine.getSnapshot(1500);
    const arrows = engine.getSnapshot(1500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 1600 + i * 50));
    engine.onSpacebar(3200);
    const snap1 = engine.getSnapshot(3200);
    expect(snap1.judgmentId).toBe(1);
  });

  it('reports isComplete false initially', () => {
    engine.start(0);
    expect(engine.getSnapshot(0).isComplete).toBe(false);
  });
});

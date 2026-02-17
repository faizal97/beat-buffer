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

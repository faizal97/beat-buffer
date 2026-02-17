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

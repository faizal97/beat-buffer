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
// Countdown = 3 beats = 1500ms
// Showing includes 1 beat + hidden pre-playable 0.6 beat (for 85% zone), so playing starts at 2300ms
// Playable bar duration stays 4 beats = 2000ms
// Perfect zone (85%) lands 1700ms into playing => absolute 4000ms
// Bar end: 2300 + 2000 = 4300ms
// Judgment lasts 1 beat = 500ms (ends at 4500ms for spacebar at 4000ms)

describe('GameEngine', () => {
  let engine: GameEngine;

  beforeEach(() => {
    engine = new GameEngine(makeBeatmap());
  });

  it('starts in countdown phase', () => {
    engine.start(0);
    expect(engine.getSnapshot(0).phase).toBe('countdown');
  });

  it('transitions from countdown to showing_pattern then playing', () => {
    engine.start(0);
    const snap = engine.getSnapshot(1500);
    expect(snap.phase).toBe('showing_pattern');
    const playingSnap = engine.getSnapshot(2301);
    expect(playingSnap.phase).toBe('playing');
  });

  it('has timing bar moving during playing phase', () => {
    engine.start(0);
    const snap = engine.getSnapshot(2500);
    expect(snap.phase).toBe('playing');
    expect(snap.timingBarProgress).toBeCloseTo(0.1, 1);
  });

  it('accepts arrow input during playing phase', () => {
    engine.start(0);
    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    engine.onKeyDown(arrows[0], 2600);
    const snap = engine.getSnapshot(2600);
    expect(snap.arrowStates[0].state).toBe('correct');
  });

  it('accepts arrow input during showing_pattern pre-beat', () => {
    engine.start(0);
    const previewSnap = engine.getSnapshot(2000); // still in showing_pattern
    expect(previewSnap.phase).toBe('showing_pattern');
    const arrows = previewSnap.activeRound!.event.arrows;
    engine.onKeyDown(arrows[0], 2000);
    const snap = engine.getSnapshot(2000);
    expect(snap.arrowStates[0].state).toBe('correct');
  });

  it('enters judgment phase on spacebar with correct grade', () => {
    engine.start(0);
    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 50));
    engine.onSpacebar(4000);
    const snap = engine.getSnapshot(4000);
    expect(snap.phase).toBe('judgment');
    expect(snap.judgment!.grade).toBe('perfect');
  });

  it('ignores spacebar before all arrows are entered', () => {
    engine.start(0);
    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    engine.onKeyDown(arrows[0], 2600);
    engine.onSpacebar(4000);
    const snap = engine.getSnapshot(4000);
    expect(snap.phase).toBe('playing');
    expect(snap.judgment).toBeNull();
  });

  it('auto-misses when ball reaches end of bar without spacebar', () => {
    engine.start(0);
    engine.getSnapshot(2500);
    const snap = engine.getSnapshot(4200);
    expect(snap.phase).toBe('judgment');
    expect(snap.judgment!.grade).toBe('miss');
  });

  it('levels 1-5: goes directly to next round after judgment (no transition)', () => {
    engine.start(0);
    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 50));
    engine.onSpacebar(4000);
    // Judgment starts at beat 8, lasts 1 beat -> next round starts showing at 4500ms
    const snap = engine.getSnapshot(4500);
    expect(snap.phase).toBe('showing_pattern');
    // Next round enters playing after showing_pattern + hidden pre-playable segment
    const nextSnap = engine.getSnapshot(5301);
    expect(nextSnap.phase).toBe('playing');
    expect(nextSnap.level).toBe(2);
  });

  it('provides judgmentAgeMs for overlay fade-out', () => {
    engine.start(0);
    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 50));
    engine.onSpacebar(4000);
    const snap = engine.getSnapshot(4100);
    expect(snap.judgment!.grade).toBe('perfect');
    expect(snap.judgmentAgeMs).toBe(100);
  });

  it('increments judgmentId on each judgment', () => {
    engine.start(0);
    expect(engine.getSnapshot(0).judgmentId).toBe(0);

    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 50));
    engine.onSpacebar(4000);
    expect(engine.getSnapshot(4000).judgmentId).toBe(1);
  });

  it('tracks perfect combo on judgments', () => {
    engine.start(0);

    // First perfect (round 1 at ~4000ms)
    let snap = engine.getSnapshot(2500);
    let arrows = snap.activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 40));
    engine.onSpacebar(4000);
    snap = engine.getSnapshot(4000);
    expect(snap.judgment!.grade).toBe('perfect');
    expect(snap.judgment!.perfectCombo).toBe(1);

    // Second perfect (round 2 at ~7000ms)
    snap = engine.getSnapshot(5301);
    arrows = snap.activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 5400 + i * 40));
    engine.onSpacebar(7000);
    snap = engine.getSnapshot(7000);
    expect(snap.judgment!.grade).toBe('perfect');
    expect(snap.judgment!.perfectCombo).toBe(2);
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
    engine.getSnapshot(2500); // enter playing
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 50));
    engine.onSpacebar(4000); // perfect
    // Judgment ends at ~4500ms, then transition starts
    const snap = engine.getSnapshot(4500);
    expect(snap.phase).toBe('transition');
  });

  it('level 6+: transition ball sweeps 0→1 over bar duration', () => {
    const engine = new GameEngine(makeHighLevelBeatmap());
    engine.start(0);
    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 50));
    engine.onSpacebar(4000);
    // Transition starts at ~4500ms, bar = 2000ms
    // At 5500ms, progress is near 0.5
    const snap = engine.getSnapshot(5500);
    expect(snap.phase).toBe('transition');
    expect(snap.timingBarProgress).toBeCloseTo(0.5, 1);
  });

  it('level 6+: loads next round after transition completes', () => {
    const engine = new GameEngine(makeHighLevelBeatmap());
    engine.start(0);
    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 50));
    engine.onSpacebar(4000);
    // Jumping straight to ~7200ms lands on showing_pattern in this update tick.
    const snap = engine.getSnapshot(7200);
    expect(snap.phase).toBe('showing_pattern');
    const playingSnap = engine.getSnapshot(8001);
    expect(playingSnap.phase).toBe('playing');
    expect(playingSnap.level).toBe(7);
  });

  it('level 6+ miss: 2 transition passes (recovery + skip)', () => {
    const engine = new GameEngine(makeHighLevelBeatmap());
    engine.start(0);
    engine.getSnapshot(2500);
    // Don't press any arrows, let it auto-miss after late BAD edge (~4150ms)
    const missSnap = engine.getSnapshot(4200);
    expect(missSnap.judgment!.grade).toBe('miss');
    // Judgment ends, then 2 transition passes (2 * 2000ms)
    const transSnap = engine.getSnapshot(5000);
    expect(transSnap.phase).toBe('transition');
    // Jumping straight to ~9200ms lands on showing_pattern in this update tick.
    const nextSnap = engine.getSnapshot(9200);
    expect(nextSnap.phase).toBe('showing_pattern');
    const playingSnap = engine.getSnapshot(10001);
    expect(playingSnap.phase).toBe('playing');
    // Round 2 was skipped, so level 8 (round 3)
    expect(playingSnap.level).toBe(8);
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
    engine.getSnapshot(2500);
    const arrows = engine.getSnapshot(2500).activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2600 + i * 50));
    engine.onSpacebar(4000);
    // Should enter transition despite being level 1
    const snap = engine.getSnapshot(4500);
    expect(snap.phase).toBe('transition');
  });
});

describe('GameEngine — beat lock', () => {
  it('waits for absolute event beat when lockToEventBeats is enabled', () => {
    const beatmap: Beatmap = {
      title: 'Locked',
      audioSrc: '',
      startOffset: 0,
      lockToEventBeats: true,
      defaultConfig: { ...DEFAULT_CONFIG, bpm: 120, missSkipsNext: false },
      timeline: [
        createRoundEvent(0, { level: 1, arrowCount: 2, beatsToInput: 4 }),
        createRoundEvent(20, { level: 2, arrowCount: 3, beatsToInput: 4 }),
      ],
    };

    const engine = new GameEngine(beatmap);
    engine.start(0);

    // Round 1 is active by 2500ms (playing started at ~2300ms)
    const firstPlayingSnap = engine.getSnapshot(2500);
    // Complete pattern, then force immediate judgment so flow reaches round-change quickly
    const arrows = firstPlayingSnap.activeRound!.event.arrows;
    arrows.forEach((a, i) => engine.onKeyDown(a, 2500 + i * 10));
    engine.onSpacebar(2500);
    // Judgment ends at 3000ms; with beat lock, it should wait for beat 23 (~11500ms)
    const waitingSnap = engine.getSnapshot(3000);
    expect(waitingSnap.phase).toBe('transition');

    const almostSnap = engine.getSnapshot(11400);
    expect(almostSnap.phase).toBe('transition');

    const dueSnap = engine.getSnapshot(11500);
    expect(dueSnap.phase).toBe('showing_pattern');
    const secondPlayingSnap = engine.getSnapshot(12400);
    expect(secondPlayingSnap.phase).toBe('playing');
    expect(secondPlayingSnap.level).toBe(2);
  });

  it('skips overdue locked rounds to prevent timeline drift', () => {
    const beatmap: Beatmap = {
      title: 'Locked NoPreBeat',
      audioSrc: '',
      startOffset: 0,
      lockToEventBeats: true,
      usePreBeatAnchor: false,
      defaultConfig: { ...DEFAULT_CONFIG, bpm: 120, missSkipsNext: false },
      timeline: [
        createRoundEvent(0, { level: 1, arrowCount: 2, beatsToInput: 4 }),
        createRoundEvent(5, { level: 2, arrowCount: 3, beatsToInput: 4 }),   // expected overdue
        createRoundEvent(12, { level: 3, arrowCount: 3, beatsToInput: 4 }),  // should become next
      ],
    };

    const engine = new GameEngine(beatmap);
    engine.start(0);

    // Trigger auto-miss first, then advance so next round resolution runs.
    engine.getSnapshot(4200);
    const waitingSnap = engine.getSnapshot(4700);
    expect(waitingSnap.phase).toBe('transition');

    // Overdue round at beat 5 is skipped; round at beat 12 starts on schedule.
    const dueSnap = engine.getSnapshot(7500);
    expect(dueSnap.phase).toBe('showing_pattern');
    expect(dueSnap.level).toBe(3);
    const playingStartSnap = engine.getSnapshot(8001);
    expect(playingStartSnap.phase).toBe('playing');
    expect(playingStartSnap.level).toBe(3);
    expect(playingStartSnap.timingBarProgress).toBeCloseTo(0, 2);
  });
});

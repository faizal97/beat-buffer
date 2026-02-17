import { describe, it, expect } from 'vitest';
import { BeatmapRunner } from '../BeatmapRunner';
import { DEFAULT_CONFIG, createRoundEvent } from '../../types/beatmap';
import type { Beatmap } from '../../types/beatmap';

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
    expect(r4).toBeNull();
  });

  it('applies config change events', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 2 }),
      { type: 'config', beat: 4, changes: { bpm: 140 } },
      createRoundEvent(8, { arrowCount: 3 }),
    ]);
    const runner = new BeatmapRunner(beatmap);

    runner.nextRound();
    expect(runner.currentConfig.bpm).toBe(120);

    runner.nextRound();
    expect(runner.currentConfig.bpm).toBe(140);
  });

  it('skips next round on skipNext()', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 2, level: 1 }),
      createRoundEvent(8, { arrowCount: 3, level: 2 }),
      createRoundEvent(16, { arrowCount: 4, level: 3 }),
    ]);
    const runner = new BeatmapRunner(beatmap);

    runner.nextRound();
    runner.skipNext();
    const r = runner.nextRound();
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

  it('reports nextRoundBeat and respects skipNext', () => {
    const beatmap = makeBeatmap([
      createRoundEvent(0, { arrowCount: 2, level: 1 }),
      createRoundEvent(8, { arrowCount: 3, level: 2 }),
      createRoundEvent(16, { arrowCount: 4, level: 3 }),
    ]);
    const runner = new BeatmapRunner(beatmap);

    expect(runner.nextRoundBeat).toBe(0);
    runner.nextRound();
    expect(runner.nextRoundBeat).toBe(8);
    runner.skipNext();
    expect(runner.nextRoundBeat).toBe(16);
  });
});

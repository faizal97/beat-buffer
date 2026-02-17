import { describe, it, expect } from 'vitest';
import type { RoundEvent } from '../beatmap';
import { DEFAULT_CONFIG, createRoundEvent, getEffectiveConfig } from '../beatmap';

describe('Beatmap types', () => {
  it('DEFAULT_CONFIG has sane defaults', () => {
    expect(DEFAULT_CONFIG.bpm).toBe(120);
    expect(DEFAULT_CONFIG.perfectWindowMs).toBe(20);
    expect(DEFAULT_CONFIG.greatWindowMs).toBe(50);
    expect(DEFAULT_CONFIG.coolWindowMs).toBe(100);
    expect(DEFAULT_CONFIG.badWindowMs).toBe(150);
    expect(DEFAULT_CONFIG.perfectCenterOffsetMs).toBe(0);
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
      perfectCenterOffsetMs: -120,
      beatsToInput: 2,
    };
    const effective = getEffectiveConfig(base, round);
    expect(effective.perfectWindowMs).toBe(10);
    expect(effective.perfectCenterOffsetMs).toBe(-120);
    expect(effective.beatsToInput).toBe(2);
    // Non-overridden values stay as base
    expect(effective.greatWindowMs).toBe(50);
    expect(effective.bpm).toBe(120);
  });
});

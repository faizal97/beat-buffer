import { describe, it, expect } from 'vitest';
import { TimingBar } from '../TimingBar';
import { DEFAULT_CONFIG } from '../../types/beatmap';
import type { GameConfig } from '../../types/beatmap';

describe('TimingBar', () => {
  const config = DEFAULT_CONFIG;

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

  describe('ball position', () => {
    it('returns 0 at start of bar', () => {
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
      const barDurationMs = 500;
      expect(TimingBar.calculateProgress(0, barDurationMs)).toBe(0);
      expect(TimingBar.calculateProgress(250, barDurationMs)).toBe(0.5);
      expect(TimingBar.calculateProgress(500, barDurationMs)).toBe(1);
    });
  });
});

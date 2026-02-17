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
      const points = score.scoreRound('perfect', 1, 3, 3);
      expect(points).toBe(100);
      expect(score.totalScore).toBe(100);
    });

    it('applies arrow bonus for partial input', () => {
      const points = score.scoreRound('great', 2, 2, 4);
      expect(points).toBe(75);
    });

    it('applies scoreMultiplier override', () => {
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
      for (let i = 0; i < 5; i++) {
        score.scoreRound('perfect', 1, 2, 2);
      }
      expect(score.combo).toBe(5);
      const points = score.scoreRound('perfect', 1, 2, 2);
      expect(points).toBe(150);
    });

    it('caps combo multiplier at 2.0', () => {
      for (let i = 0; i < 15; i++) {
        score.scoreRound('perfect', 1, 2, 2);
      }
      const points = score.scoreRound('perfect', 1, 2, 2);
      expect(points).toBe(200);
    });

    it('tracks max combo', () => {
      score.scoreRound('perfect', 1, 2, 2);
      score.scoreRound('perfect', 1, 2, 2);
      score.scoreRound('perfect', 1, 2, 2);
      score.scoreRound('great', 1, 2, 2);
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

import type { Grade } from '../types/beatmap';

const GRADE_MULTIPLIERS: Record<Grade, number> = {
  perfect: 1.0,
  great: 0.75,
  cool: 0.5,
  bad: 0.25,
  miss: 0,
};

export class ScoreManager {
  private _totalScore: number = 0;
  private _combo: number = 0;
  private _maxCombo: number = 0;
  private _gradeHistory: Grade[] = [];

  get totalScore(): number { return this._totalScore; }
  get combo(): number { return this._combo; }
  get maxCombo(): number { return this._maxCombo; }
  get gradeHistory(): Grade[] { return [...this._gradeHistory]; }

  static gradeMultiplier(grade: Grade): number {
    return GRADE_MULTIPLIERS[grade];
  }

  /**
   * Score a completed round.
   * Returns the points earned this round.
   */
  scoreRound(
    grade: Grade,
    level: number,
    correctArrows: number,
    totalArrows: number,
    scoreMultiplier: number = 1,
  ): number {
    this._gradeHistory.push(grade);

    const baseScore = 100 * level;
    const arrowBonus = totalArrows > 0 ? correctArrows / totalArrows : 0;
    const gradeMult = GRADE_MULTIPLIERS[grade];
    const comboMult = Math.min(1 + this._combo * 0.1, 2.0);

    const points = Math.round(baseScore * arrowBonus * gradeMult * comboMult * scoreMultiplier);

    this._totalScore += points;

    // Update combo
    if (grade === 'perfect') {
      this._combo++;
      this._maxCombo = Math.max(this._maxCombo, this._combo);
    } else {
      this._combo = 0;
    }

    return points;
  }

  reset(): void {
    this._totalScore = 0;
    this._combo = 0;
    this._maxCombo = 0;
    this._gradeHistory = [];
  }
}

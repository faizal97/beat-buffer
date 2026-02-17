import type { GameConfig, Grade } from '../types/beatmap';

export class TimingBar {
  /**
   * Given the timing offset (ms from perfect center), return the grade.
   * offsetMs: negative = early, positive = late, 0 = dead center
   */
  static calculateGrade(offsetMs: number, config: GameConfig): Grade {
    const abs = Math.abs(offsetMs);
    if (abs <= config.perfectWindowMs) return 'perfect';
    if (abs <= config.greatWindowMs) return 'great';
    if (abs <= config.coolWindowMs) return 'cool';
    if (abs <= config.badWindowMs) return 'bad';
    return 'miss';
  }

  /** Ball position as 0-1, clamped. */
  static getBallPosition(progress: number): number {
    return Math.max(0, Math.min(1, progress));
  }

  /** Calculate bar progress (0-1) from elapsed time and total bar duration. */
  static calculateProgress(elapsedMs: number, barDurationMs: number): number {
    if (barDurationMs <= 0) return 1;
    return Math.max(0, Math.min(1, elapsedMs / barDurationMs));
  }
}

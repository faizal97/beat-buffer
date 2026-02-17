import type { GameConfig, Grade } from '../types/beatmap';

/** Perfect zone is at 85% of the bar (right side), matching AyoDance. */
export const PERFECT_ZONE_POSITION = 0.85;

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

  /** Get the ms timestamp within the bar where the perfect center is. */
  static getPerfectCenterMs(
    barDurationMs: number,
    perfectCenterOffsetMs: number = 0,
    perfectZonePosition: number = PERFECT_ZONE_POSITION,
  ): number {
    const center = barDurationMs * perfectZonePosition + perfectCenterOffsetMs;
    return Math.max(0, Math.min(barDurationMs, center));
  }

  /** Get the offset in ms from the perfect center. Negative = early, positive = late. */
  static getOffsetFromPerfect(
    elapsedMs: number,
    barDurationMs: number,
    perfectCenterOffsetMs: number = 0,
    perfectZonePosition: number = PERFECT_ZONE_POSITION,
  ): number {
    return elapsedMs - TimingBar.getPerfectCenterMs(barDurationMs, perfectCenterOffsetMs, perfectZonePosition);
  }

  /** Get perfect center as normalized position [0..1] on the bar. */
  static getPerfectPosition(
    barDurationMs: number,
    perfectCenterOffsetMs: number = 0,
    perfectZonePosition: number = PERFECT_ZONE_POSITION,
  ): number {
    if (barDurationMs <= 0) return PERFECT_ZONE_POSITION;
    return TimingBar.getPerfectCenterMs(barDurationMs, perfectCenterOffsetMs, perfectZonePosition) / barDurationMs;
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

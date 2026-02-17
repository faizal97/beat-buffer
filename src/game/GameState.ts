import type { Direction, Grade, GameConfig, RoundEvent } from '../types/beatmap';

export type GamePhase =
  | 'countdown'
  | 'showing_pattern'
  | 'playing'
  | 'judgment'
  | 'transition'        // empty bar sweep(s) between rounds
  | 'next_round'
  | 'skipped'
  | 'game_over';

export interface ActiveRound {
  event: RoundEvent & { arrows: Direction[] };
  config: GameConfig;
  startBeat: number;
}

export interface JudgmentResult {
  grade: Grade;
  offsetMs: number;
  correctArrows: number;
  totalArrows: number;
  pointsEarned: number;
  /** Current perfect streak combo after this judgment. */
  perfectCombo: number;
}

export interface GameSnapshot {
  phase: GamePhase;
  currentBeat: number;
  /** Absolute beat where the current round's perfect center occurs, if available. */
  perfectCenterBeat: number | null;
  activeRound: ActiveRound | null;
  judgment: JudgmentResult | null;
  judgmentAgeMs: number;
  judgmentId: number;
  score: number;
  combo: number;
  maxCombo: number;
  level: number;
  marker: string | null;
  countdownValue: number;
  arrowStates: { direction: Direction; state: 'pending' | 'correct' }[];
  timingBarProgress: number;
  isComplete: boolean;
}

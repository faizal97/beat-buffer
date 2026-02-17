export type Direction = 'up' | 'down' | 'left' | 'right';

export type Grade = 'perfect' | 'great' | 'cool' | 'bad' | 'miss';

export interface GameConfig {
  bpm: number;
  perfectWindowMs: number;
  greatWindowMs: number;
  coolWindowMs: number;
  badWindowMs: number;
  timingBarSpeed: number;
  beatsToInput: number;
  directions: Direction[];
  missSkipsNext: boolean;
}

export const DEFAULT_CONFIG: GameConfig = {
  bpm: 120,
  perfectWindowMs: 20,
  greatWindowMs: 50,
  coolWindowMs: 100,
  badWindowMs: 150,
  timingBarSpeed: 1.0,
  beatsToInput: 4,
  directions: ['up', 'down', 'left', 'right'],
  missSkipsNext: true,
};

export interface RoundEvent {
  type: 'round';
  beat: number;
  arrows?: Direction[];
  arrowCount?: number;
  allowedDirections?: Direction[];
  beatsToInput?: number;
  perfectWindowMs?: number;
  timingBarSpeed?: number;
  chanceIndices?: number[];
  level?: number;
  label?: string;
  isFinishMove?: boolean;
  scoreMultiplier?: number;
  /** Empty bar passes after this round before next arrows appear. Default: level >= 6 ? 1 : 0. */
  recoveryPasses?: number;
  condition?: RoundCondition;
}

export interface ConfigChangeEvent {
  type: 'config';
  beat: number;
  changes: Partial<GameConfig>;
}

export interface RestEvent {
  type: 'rest';
  beat: number;
  beats: number;
}

export interface MarkerEvent {
  type: 'marker';
  beat: number;
  label: string;
}

export interface RoundCondition {
  type: 'minCombo' | 'prevGrade' | 'minScore' | 'custom';
  value: number | string;
}

export type BeatmapEvent = RoundEvent | ConfigChangeEvent | RestEvent | MarkerEvent;

export interface Beatmap {
  title: string;
  audioSrc: string;
  startOffset: number;
  defaultConfig: GameConfig;
  timeline: BeatmapEvent[];
}

export function createRoundEvent(beat: number, overrides: Partial<Omit<RoundEvent, 'type' | 'beat'>> = {}): RoundEvent {
  return { type: 'round', beat, ...overrides };
}

/** Merge round-level overrides with the current base config. */
export function getEffectiveConfig(base: GameConfig, round: RoundEvent): GameConfig {
  return {
    ...base,
    ...(round.perfectWindowMs !== undefined && { perfectWindowMs: round.perfectWindowMs }),
    ...(round.timingBarSpeed !== undefined && { timingBarSpeed: round.timingBarSpeed }),
    ...(round.beatsToInput !== undefined && { beatsToInput: round.beatsToInput }),
  };
}

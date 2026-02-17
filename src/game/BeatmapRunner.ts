import type { Beatmap, RoundEvent, GameConfig, Direction } from '../types/beatmap';

export class BeatmapRunner {
  private _beatmap: Beatmap;
  private _config: GameConfig;
  private _eventIndex: number = 0;
  private _skipNext: boolean = false;
  private _lastMarker: string | null = null;

  constructor(beatmap: Beatmap) {
    this._beatmap = beatmap;
    this._config = { ...beatmap.defaultConfig };
  }

  get currentConfig(): GameConfig { return { ...this._config }; }
  get isComplete(): boolean { return this._eventIndex >= this._beatmap.timeline.length; }
  get lastMarker(): string | null { return this._lastMarker; }

  /** Advance to the next playable round. Processes config/marker/rest events along the way. */
  nextRound(): (RoundEvent & { arrows: Direction[] }) | null {
    while (this._eventIndex < this._beatmap.timeline.length) {
      const event = this._beatmap.timeline[this._eventIndex];
      this._eventIndex++;

      if (event.type === 'config') {
        this._config = { ...this._config, ...event.changes };
        continue;
      }

      if (event.type === 'marker') {
        this._lastMarker = event.label;
        continue;
      }

      if (event.type === 'rest') {
        continue;
      }

      // It's a round event
      if (this._skipNext) {
        this._skipNext = false;
        continue; // skip this round
      }

      // Resolve arrows
      const arrows = event.arrows
        ? [...event.arrows]
        : this._generateArrows(event.arrowCount ?? 4, event.allowedDirections ?? this._config.directions);

      return { ...event, arrows };
    }

    return null;
  }

  /** Mark the next round to be skipped (miss penalty). */
  skipNext(): void {
    this._skipNext = true;
  }

  private _generateArrows(count: number, pool: Direction[]): Direction[] {
    const arrows: Direction[] = [];
    for (let i = 0; i < count; i++) {
      arrows.push(pool[Math.floor(Math.random() * pool.length)]);
    }
    return arrows;
  }
}

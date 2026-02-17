import type { Beatmap, RoundEvent, GameConfig, Direction } from '../types/beatmap';

export class BeatmapRunner {
  private _beatmap: Beatmap;
  private _config: GameConfig;
  private _eventIndex: number = 0;
  private _skipNext: boolean = false;
  private _lastMarker: string | null = null;
  private _endBeat: number;

  constructor(beatmap: Beatmap) {
    this._beatmap = beatmap;
    this._config = { ...beatmap.defaultConfig };
    this._endBeat = this._computeEndBeat();
  }

  get currentConfig(): GameConfig { return { ...this._config }; }
  get isComplete(): boolean { return this._eventIndex >= this._beatmap.timeline.length; }
  get lastMarker(): string | null { return this._lastMarker; }
  /** Beat of the next playable round (respects skipNext), or null if none. */
  get nextRoundBeat(): number | null {
    let skipNext = this._skipNext;
    for (let i = this._eventIndex; i < this._beatmap.timeline.length; i++) {
      const event = this._beatmap.timeline[i];
      if (event.type !== 'round') continue;
      if (skipNext) {
        skipNext = false;
        continue;
      }
      return event.beat;
    }
    return null;
  }

  /** The beat at which the entire timeline ends (including trailing rests). */
  get endBeat(): number { return this._endBeat; }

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

  private _computeEndBeat(): number {
    let maxBeat = 0;
    for (const event of this._beatmap.timeline) {
      if (event.type === 'rest') {
        maxBeat = Math.max(maxBeat, event.beat + event.beats);
      } else {
        maxBeat = Math.max(maxBeat, event.beat);
      }
    }
    return maxBeat;
  }
}

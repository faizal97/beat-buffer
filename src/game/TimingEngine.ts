/**
 * Owns all beat/time math. Single source of truth for "what beat are we on?"
 * Uses milliseconds for all public APIs (AudioContext.currentTime * 1000).
 */
export class TimingEngine {
  private _bpm: number;
  private _startTimeMs: number = 0;
  private _offsetMs: number;
  private _running: boolean = false;

  constructor(bpm: number, offsetMs: number = 0) {
    this._bpm = bpm;
    this._offsetMs = offsetMs;
  }

  get bpm(): number { return this._bpm; }
  get beatDurationMs(): number { return 60000 / this._bpm; }
  get beatDurationSec(): number { return 60 / this._bpm; }
  get isRunning(): boolean { return this._running; }

  setBpm(bpm: number, currentTimeMs?: number): void {
    if (currentTimeMs !== undefined && this._running) {
      const currentBeat = this.getCurrentBeat(currentTimeMs);
      this._startTimeMs = currentTimeMs - (currentBeat * (60000 / bpm));
    }
    this._bpm = bpm;
  }

  /** Start the clock. timeMs = current AudioContext time in ms. */
  start(timeMs: number): void {
    this._startTimeMs = timeMs + this._offsetMs;
    this._running = true;
  }

  /** Convert a beat number to ms offset from song start. */
  beatToMs(beat: number): number {
    return beat * this.beatDurationMs;
  }

  /** Convert ms offset to beat number (fractional). */
  msToBeat(ms: number): number {
    return ms / this.beatDurationMs;
  }

  /** Get the current beat based on elapsed time since start. */
  getCurrentBeat(currentTimeMs: number): number {
    const elapsed = currentTimeMs - this._startTimeMs;
    return elapsed / this.beatDurationMs;
  }

  /** Get ms elapsed since the song started (accounting for offset). */
  getElapsedMs(currentTimeMs: number): number {
    return currentTimeMs - this._startTimeMs;
  }
}

import type { Direction } from '../types/beatmap';

export type ArrowState = 'pending' | 'correct';

export interface ArrowDisplay {
  direction: Direction;
  state: ArrowState;
}

const KEY_MAP: Record<string, Direction> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

export class InputManager {
  private _pattern: Direction[] = [];
  private _currentIndex: number = 0;
  private _correctCount: number = 0;

  get currentIndex(): number { return this._currentIndex; }
  get isComplete(): boolean { return this._pattern.length > 0 && this._currentIndex >= this._pattern.length; }
  get correctCount(): number { return this._correctCount; }
  get patternLength(): number { return this._pattern.length; }

  setPattern(pattern: Direction[]): void {
    this._pattern = [...pattern];
    this._currentIndex = 0;
    this._correctCount = 0;
  }

  /** Process a direction input. Returns true if correct, false if wrong (resets). */
  processArrow(direction: Direction): boolean {
    if (this.isComplete) return true;
    if (this._pattern[this._currentIndex] === direction) {
      this._currentIndex++;
      this._correctCount = this._currentIndex;
      return true;
    }
    // Wrong — reset sequence
    this._currentIndex = 0;
    return false;
  }

  getArrowStates(): ArrowDisplay[] {
    return this._pattern.map((direction, i) => ({
      direction,
      state: i < this._currentIndex ? 'correct' : 'pending',
    }));
  }

  static keyToDirection(key: string): Direction | null {
    return KEY_MAP[key] ?? null;
  }

  static isSpacebar(key: string): boolean {
    return key === ' ';
  }
}

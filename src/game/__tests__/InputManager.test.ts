import { describe, it, expect, beforeEach } from 'vitest';
import { InputManager } from '../InputManager';
import type { Direction } from '../../types/beatmap';

describe('InputManager', () => {
  let input: InputManager;

  beforeEach(() => {
    input = new InputManager();
  });

  describe('arrow sequence tracking', () => {
    it('starts with empty state', () => {
      expect(input.currentIndex).toBe(0);
      expect(input.isComplete).toBe(false);
      expect(input.correctCount).toBe(0);
    });

    it('accepts correct arrow input in order', () => {
      input.setPattern(['left', 'up', 'right']);
      expect(input.processArrow('left')).toBe(true);
      expect(input.currentIndex).toBe(1);
      expect(input.processArrow('up')).toBe(true);
      expect(input.currentIndex).toBe(2);
      expect(input.processArrow('right')).toBe(true);
      expect(input.isComplete).toBe(true);
      expect(input.correctCount).toBe(3);
    });

    it('resets on wrong input', () => {
      input.setPattern(['left', 'up', 'right']);
      input.processArrow('left'); // correct
      expect(input.processArrow('down')).toBe(false); // wrong!
      expect(input.currentIndex).toBe(0); // reset to start
    });

    it('tracks correct count even after resets', () => {
      input.setPattern(['left', 'up']);
      input.processArrow('left');  // correct
      input.processArrow('down');  // wrong, reset
      input.processArrow('left');  // correct again
      input.processArrow('up');    // correct
      expect(input.isComplete).toBe(true);
      expect(input.correctCount).toBe(2);
    });

    it('ignores input after pattern is complete', () => {
      input.setPattern(['left']);
      input.processArrow('left');
      expect(input.isComplete).toBe(true);
      input.processArrow('right'); // should be ignored
      expect(input.currentIndex).toBe(1);
    });
  });

  describe('setPattern', () => {
    it('resets all state', () => {
      input.setPattern(['left', 'up']);
      input.processArrow('left');
      input.setPattern(['right', 'down']);
      expect(input.currentIndex).toBe(0);
      expect(input.isComplete).toBe(false);
      expect(input.correctCount).toBe(0);
    });
  });

  describe('key mapping', () => {
    it('maps keyboard keys to directions', () => {
      expect(InputManager.keyToDirection('ArrowLeft')).toBe('left');
      expect(InputManager.keyToDirection('ArrowRight')).toBe('right');
      expect(InputManager.keyToDirection('ArrowUp')).toBe('up');
      expect(InputManager.keyToDirection('ArrowDown')).toBe('down');
    });

    it('returns null for non-arrow keys', () => {
      expect(InputManager.keyToDirection('Space')).toBeNull();
      expect(InputManager.keyToDirection('KeyA')).toBeNull();
    });

    it('detects spacebar', () => {
      expect(InputManager.isSpacebar(' ')).toBe(true);
      expect(InputManager.isSpacebar('a')).toBe(false);
    });
  });

  describe('getArrowStates', () => {
    it('returns state for each arrow in pattern', () => {
      input.setPattern(['left', 'up', 'right']);
      input.processArrow('left');
      const states = input.getArrowStates();
      expect(states).toEqual([
        { direction: 'left', state: 'correct' },
        { direction: 'up', state: 'pending' },
        { direction: 'right', state: 'pending' },
      ]);
    });
  });
});

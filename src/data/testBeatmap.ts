import { Beatmap, DEFAULT_CONFIG, createRoundEvent } from '../types/beatmap';

/** 120 BPM test beatmap. ~20 rounds, levels 1-5. No audio — use metronome. */
export const TEST_BEATMAP: Beatmap = {
  title: 'Test Song',
  audioSrc: '',  // empty = use metronome
  startOffset: 0,
  defaultConfig: { ...DEFAULT_CONFIG, bpm: 120 },
  timeline: [
    // Level 1: 2 arrows, 4 beats to input (3 rounds)
    createRoundEvent(0, { level: 1, arrowCount: 2, beatsToInput: 4 }),
    createRoundEvent(8, { level: 1, arrowCount: 2, beatsToInput: 4 }),
    createRoundEvent(16, { level: 1, arrowCount: 2, beatsToInput: 4 }),

    // Level 2: 3 arrows, 4 beats (3 rounds)
    createRoundEvent(24, { level: 2, arrowCount: 3, beatsToInput: 4 }),
    createRoundEvent(32, { level: 2, arrowCount: 3, beatsToInput: 4 }),
    createRoundEvent(40, { level: 2, arrowCount: 3, beatsToInput: 4 }),

    // Level 3: 4 arrows, 4 beats (3 rounds)
    createRoundEvent(48, { level: 3, arrowCount: 4, beatsToInput: 4 }),
    createRoundEvent(56, { level: 3, arrowCount: 4, beatsToInput: 4 }),
    createRoundEvent(64, { level: 3, arrowCount: 4, beatsToInput: 4 }),

    // Marker
    { type: 'marker', beat: 72, label: 'Getting harder!' },

    // Level 4: 5 arrows, 3 beats (3 rounds)
    createRoundEvent(72, { level: 4, arrowCount: 5, beatsToInput: 3 }),
    createRoundEvent(78, { level: 4, arrowCount: 5, beatsToInput: 3 }),
    createRoundEvent(84, { level: 4, arrowCount: 5, beatsToInput: 3 }),

    // Level 5: 6 arrows, 3 beats (3 rounds)
    createRoundEvent(90, { level: 5, arrowCount: 6, beatsToInput: 3 }),
    createRoundEvent(96, { level: 5, arrowCount: 6, beatsToInput: 3 }),
    createRoundEvent(102, { level: 5, arrowCount: 6, beatsToInput: 3 }),

    // Finish Move
    { type: 'marker', beat: 108, label: 'Finish Move!' },
    createRoundEvent(108, { level: 5, arrowCount: 8, beatsToInput: 3, isFinishMove: true, scoreMultiplier: 3 }),
  ],
};

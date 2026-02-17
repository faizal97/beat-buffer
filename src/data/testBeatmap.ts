import { Beatmap, DEFAULT_CONFIG, createRoundEvent } from '../types/beatmap';
import type { BeatmapEvent, RoundEvent } from '../types/beatmap';

/**
 * Build a timeline aligned to Apink - I Don't Know's actual song structure.
 *
 * First hit (perfect center) = 34s (first lyric "Ireoji mayo").
 * At 132 BPM, 1 beat = 454.5ms. Section boundaries are tuned to lyric timestamps.
 * Difficulty follows the song's emotional arc: gentle verse → building
 * pre-chorus → explosive chorus → calm bridge → climactic high notes.
 */
function buildTimeline(): BeatmapEvent[] {
  let b = 0;
  const t: BeatmapEvent[] = [];

  const marker = (label: string) => {
    t.push({ type: 'marker', beat: b, label });
  };

  const rest = (beats: number) => {
    t.push({ type: 'rest', beat: b, beats });
    b += beats;
  };

  // All rounds use 4 beats to input and fixed sync-friendly spacing.
  const rounds = (
    count: number,
    level: number,
    arrows: number,
    overrides: Partial<Omit<RoundEvent, 'type' | 'beat'>> = {},
  ) => {
    const bti = overrides.beatsToInput ?? 4;
    const recoveryPasses = overrides.recoveryPasses ?? 0;
    const perRound = bti + 2 + recoveryPasses * bti;
    for (let i = 0; i < count; i++) {
      t.push(createRoundEvent(b, { level, arrowCount: arrows, beatsToInput: bti, recoveryPasses, ...overrides }));
      b += perRound;
    }
  };

  // === Verse 1 (beat 0–64, 0:34–1:03) ===
  // Naeun/Chorong: "Ireoji mayo, Baby geudaeneun mollayo"
  marker('Ireoji mayo~');
  rounds(5, 1, 2);        // L1: 2 arrows — gentle intro
  rounds(5, 2, 3);        // L2: 3 arrows — easing in
  rest(4);                 // align to beat 64

  // === Pre-Chorus (beat 64–124, 1:03–1:30) ===
  // Yookyung/Bomi: "Haruedo subaek beon ni saenggakhae moreulgeol"
  marker('Haruedo subaek beon~');
  rounds(5, 3, 4);        // L3: 4 arrows — building energy
  rounds(5, 4, 5);        // L4: 5 arrows — emotions rising

  // === Chorus 1 (beat 124–161, 1:30–1:47) ===
  // Eunji: "Eojjeom geurido babo gateunji"
  marker('Eojjeom geuri mollayo?');
  rounds(6, 5, 6);        // L5: 6 arrows — first emotional peak
  rest(1);                 // finish chorus tail
  rest(15);                // gap between chorus 1 and verse 2

  // === Verse 2 (beat 176–207, 1:54–2:08) ===
  // Hayoung: "Jakku tteollyeoyo"
  marker('Jakku tteollyeoyo~');
  rounds(5, 3, 4);        // L3: 4 arrows — step back, higher baseline
  rest(1);                 // align to beat 207

  // === Pre-Chorus 2 (beat 207–268, 2:08–2:36) ===
  // Namjoo/Bomi: "Naega gobaekhae"
  marker('Naega gobaekhae!');
  rounds(5, 4, 5);        // L4: 5 arrows
  rounds(5, 5, 6);        // L5: 6 arrows — building higher than PC1
  rest(1);                 // align to beat 268

  // === Chorus 2 (beat 268–301, 2:36–2:51) ===
  marker('Babo gateunji~');
  rounds(5, 6, 7);        // L6: 7 arrows — harder peak
  rest(3);                 // finish chorus tail
  rest(3);                 // brief pause into bridge

  // === Bridge – Calm (beat 304–334, 2:52–3:06) ===
  // Chorong/Naeun/Hayoung: "Maeil jamdo mot ja na, Doraseoseo nal jom bwa"
  marker('Maeil jamdo mot ja na~');
  rounds(5, 4, 5);        // L4: 5 arrows — calm before the storm

  // === Bridge – High Notes (beat 334–358, 3:06–3:17) ===
  // Eunji: "Ajikdo geudaen mollayo, oh, woah!" / "Oh, oh-oh-oh-oh!"
  marker('Oh oh oh oh!');
  rounds(4, 8, 9, { scoreMultiplier: 2 }); // L8: 9 arrows, 2× score — THE CLIMAX

  // === Final Chorus (beat 358–400, 3:17–3:36) ===
  // Bomi: "Eojjeom geurido babo gateunji"
  marker('Final Chorus!');
  rounds(7, 7, 8);        // L7: 8 arrows — still intense, easing from climax

  // === Outro (beat 400–421, 3:36–finish) ===
  marker('Mollayo~');
  rounds(3, 5, 6);        // L5: 6 arrows — winding down

  // Finish move!
  marker('Finish!');
  t.push(createRoundEvent(b, {
    level: 8, arrowCount: 10, beatsToInput: 4,
    isFinishMove: true, scoreMultiplier: 3, recoveryPasses: 0,
  }));
  b += 6;

  // Let the song finish playing before game over
  rest(12);

  return t;
}

/**
 * Apink - I Don't Know (몰라요) | 132 BPM, F minor, 4/4, 3:44
 *
 * 51 rounds across 10 sections + finish move.
 * Difficulty follows the song's emotional arc (L1→L8→L7→L5).
 * Bridge high notes (3:06–3:17) are the climax with 2× score multiplier.
 *
 * First hit is pinned to FIRST_SPACEBAR_WINDOW_MS (34.000s target).
 * startOffset is derived from FIRST_SPACEBAR_WINDOW_BEAT:
 *   34000 − 8 × beatDuration ≈ 30364ms
 * Perfect center uses a small negative offset tuned from tap tracker.
 * Beat 0 is in the intro. With 3-beat countdown + 1-beat preview:
 * - arrows first show before the first hit window
 * - first hit lands at 34.00s
 *
 * For this map we use hidden pre-beat anchoring (`usePreBeatAnchor: true`):
 * - keeps overall song sync across long timelines
 * - 85% perfect zone still maps to on-beat feel
 * Fine-tune FIRST_SPACEBAR_WINDOW_MS ±100ms if timing feels early/late.
 *
 * Trailing rest ensures the song finishes before game over.
 * Total gameplay: 436 beats ≈ 198s. Song coverage: ~32s intro + 198s = 3:50
 */
const BPM = 132;
const FIRST_SPACEBAR_WINDOW_MS = 34000;       // pin first hit to 0:34.000
const FIRST_SPACEBAR_WINDOW_BEAT = 8;         // first-hit beat in pre-beat-anchor mode
const PERFECT_CENTER_OFFSET_MS = 0;           // reset perfect-center offset (neutral)
const BEAT_DURATION_MS = 60000 / BPM;         // ≈ 454.5ms

export const TEST_BEATMAP: Beatmap = {
  title: "Apink - I Don't Know (몰라요)",
  audioSrc: '/music/apink-i-dont-know.mp3',
  startOffset: Math.round(FIRST_SPACEBAR_WINDOW_MS - FIRST_SPACEBAR_WINDOW_BEAT * BEAT_DURATION_MS),
  lockToEventBeats: true,
  usePreBeatAnchor: true,
  defaultConfig: { ...DEFAULT_CONFIG, bpm: BPM, perfectCenterOffsetMs: PERFECT_CENTER_OFFSET_MS },
  timeline: buildTimeline(),
};

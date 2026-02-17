import { describe, expect, it } from 'vitest';
import type { Beatmap } from '../beatmap';
import { DEFAULT_CONFIG, createRoundEvent } from '../beatmap';
import {
  BEATMAP_PACKAGE_FORMAT,
  BEATMAP_PACKAGE_VERSION,
  parseBeatmapImport,
  parseBeatmapPackageImport,
  serializeBeatmapPackage,
} from '../beatmapTransfer';

function makeBeatmap(): Beatmap {
  return {
    title: 'Transfer Test',
    audioSrc: '',
    startOffset: 250,
    lockToEventBeats: true,
    usePreBeatAnchor: false,
    defaultConfig: { ...DEFAULT_CONFIG, bpm: 132 },
    timeline: [
      { type: 'marker', beat: 0, label: 'intro' },
      createRoundEvent(1, { arrowCount: 3, level: 1 }),
      { type: 'config', beat: 4, changes: { bpm: 140, beatsToInput: 3 } },
      createRoundEvent(5, { arrows: ['left', 'right'], perfectWindowMs: 18 }),
      { type: 'rest', beat: 9, beats: 2 },
    ],
  };
}

describe('beatmapTransfer', () => {
  it('serializes to versioned package and round-trips', () => {
    const beatmap = makeBeatmap();
    const json = serializeBeatmapPackage(beatmap);
    const pkg = JSON.parse(json) as { format: string; version: number; beatmap: Beatmap };

    expect(pkg.format).toBe(BEATMAP_PACKAGE_FORMAT);
    expect(pkg.version).toBe(BEATMAP_PACKAGE_VERSION);

    const imported = parseBeatmapImport(json);
    expect(imported).toEqual(beatmap);
  });

  it('bundles and restores audio bytes', () => {
    const beatmap = makeBeatmap();
    beatmap.audioSrc = '/music/test.mp3';
    const audioBytes = new Uint8Array([1, 2, 3, 4, 250]);

    const json = serializeBeatmapPackage(beatmap, {
      fileName: 'test.mp3',
      mimeType: 'audio/mpeg',
      bytes: audioBytes,
      sourceAudioSrc: beatmap.audioSrc,
    });

    const imported = parseBeatmapPackageImport(json);
    expect(imported.beatmap).toEqual(beatmap);
    expect(imported.audio?.fileName).toBe('test.mp3');
    expect(imported.audio?.mimeType).toBe('audio/mpeg');
    expect(Array.from(imported.audio?.bytes ?? [])).toEqual(Array.from(audioBytes));
  });

  it('imports raw beatmap JSON for backward compatibility', () => {
    const beatmap = makeBeatmap();
    const imported = parseBeatmapImport(JSON.stringify(beatmap));
    expect(imported).toEqual(beatmap);
  });

  it('accepts zero-length rest events for transfer compatibility', () => {
    const beatmap = makeBeatmap();
    beatmap.timeline.push({ type: 'rest', beat: 20, beats: 0 });
    const imported = parseBeatmapImport(JSON.stringify(beatmap));
    expect(imported).toEqual(beatmap);
  });

  it('imports v1 package JSON for backward compatibility', () => {
    const beatmap = makeBeatmap();
    const v1Json = JSON.stringify({
      format: BEATMAP_PACKAGE_FORMAT,
      version: 1,
      beatmap,
    });
    const imported = parseBeatmapPackageImport(v1Json);
    expect(imported.packageVersion).toBe(1);
    expect(imported.beatmap).toEqual(beatmap);
    expect(imported.audio).toBeUndefined();
  });

  it('rejects unsupported package versions', () => {
    const beatmap = makeBeatmap();
    const badVersion = JSON.stringify({
      format: BEATMAP_PACKAGE_FORMAT,
      version: 99,
      beatmap,
    });
    expect(() => parseBeatmapImport(badVersion)).toThrow('package.version must be 1 or 2');
  });

  it('rejects invalid directions in rounds', () => {
    const beatmap = makeBeatmap();
    const raw = JSON.stringify({
      ...beatmap,
      timeline: [{ type: 'round', beat: 0, arrows: ['left', 'diagonal'] }],
    });
    expect(() => parseBeatmapImport(raw)).toThrow('must be one of: up, down, left, right');
  });

  it('normalizes unsorted timeline beats', () => {
    const beatmap = makeBeatmap();
    const raw = JSON.stringify({
      ...beatmap,
      timeline: [
        { type: 'marker', beat: 5, label: 'late' },
        { type: 'marker', beat: 4, label: 'early' },
      ],
    });
    const imported = parseBeatmapImport(raw);
    expect(imported.timeline[0]).toEqual({ type: 'marker', beat: 4, label: 'early' });
    expect(imported.timeline[1]).toEqual({ type: 'marker', beat: 5, label: 'late' });
  });
});

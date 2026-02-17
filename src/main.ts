import { GameEngine } from './game/GameEngine';
import { Renderer } from './rendering/Renderer';
import { AudioManager } from './audio/AudioManager';
import { InputManager } from './game/InputManager';
import { TEST_BEATMAP } from './data/testBeatmap';
import type { GamePhase, GameSnapshot } from './game/GameState';
import { invoke } from '@tauri-apps/api/core';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type { Beatmap } from './types/beatmap';
import type { ExportAudioAsset } from './types/beatmapTransfer';
import { parseBeatmapPackageImport, serializeBeatmapPackage } from './types/beatmapTransfer';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

function resizeCanvas(): void {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
}

resizeCanvas();
window.addEventListener('resize', resizeCanvas);

const audio = new AudioManager();
const renderer = new Renderer();
interface BeatmapLibraryItem {
  id: string;
  beatmap: Beatmap;
  source: 'seed' | 'imported';
  importedFromFile?: string;
  hasBundledAudio: boolean;
}

const beatmapLibrary: BeatmapLibraryItem[] = [{
  id: 'seed:test',
  beatmap: TEST_BEATMAP,
  source: 'seed',
  hasBundledAudio: false,
}];

let selectedBeatmapIndex = 0;
let nextImportedBeatmapId = 1;
let activeBeatmap: Beatmap = beatmapLibrary[selectedBeatmapIndex].beatmap;
let engine = new GameEngine(activeBeatmap);
let started = false;
let startInFlight = false;
let lastTimestamp = 0;
let prevCombo = 0;
let prevPhase: GamePhase = 'countdown';
let prevLevel = 0;
let mapModeEnabled = false;
let tapTrackerEnabled = false;
let mapStatusMessage = '';
let mapStatusUntilMs = 0;
let lastExportPath: string | null = null;
let lastExportError: string | null = null;
const importedBeatmapAudioUrls: Set<string> = new Set();
type MenuView = 'main' | 'play' | 'transfer' | 'editor' | 'settings';
const MAIN_MENU_OPTIONS = ['Play', 'Editor (edit beatmap)', 'Export/Import', 'Settings'] as const;
const TRANSFER_MENU_OPTIONS = [
  'Export Selected Beatmap (.bbpack)',
  'Import Beatmap (.bbpack/.json)',
  'Remove Selected Beatmap',
  'Back',
] as const;
let menuView: MenuView = 'main';
let mainMenuIndex = 0;
let transferMenuIndex = 0;

interface BeatmapMarker {
  label: string;
  songMs: number;
  beat: number;
  phase: GamePhase;
  section: string | null;
  level: number;
}

const beatmapMarkers: BeatmapMarker[] = [];

interface BeatTap {
  songMs: number;
  beat: number;
  nearestBeat: number;
  offsetMs: number;
  barPerfectOffsetMs: number | null;
  inBarWindow: boolean;
  phase: GamePhase;
}

const beatTaps: BeatTap[] = [];
const beatmapImportInput = document.createElement('input');
beatmapImportInput.type = 'file';
beatmapImportInput.accept = '.bbpack,.json,.bbmap,.beatmap,.bbmap.json';
beatmapImportInput.style.display = 'none';
document.body.appendChild(beatmapImportInput);

const MAP_LABEL_BY_DIGIT: Record<string, string> = {
  Digit1: 'verse1',
  Digit2: 'prechorus1',
  Digit3: 'chorus1',
  Digit4: 'verse2',
  Digit5: 'prechorus2',
  Digit6: 'chorus2',
  Digit7: 'bridge',
  Digit8: 'bridge_oh',
  Digit9: 'final_chorus',
  Digit0: 'outro',
};

window.addEventListener('beforeunload', () => {
  for (const url of importedBeatmapAudioUrls) {
    URL.revokeObjectURL(url);
  }
  importedBeatmapAudioUrls.clear();
});

function setMapStatus(message: string, ttlMs: number = 2600): void {
  mapStatusMessage = message;
  mapStatusUntilMs = performance.now() + ttlMs;
  console.info('[map-status]', message);
}

function formatSongTime(ms: number): string {
  const total = Math.max(0, Math.round(ms));
  const minutes = Math.floor(total / 60000);
  const seconds = Math.floor((total % 60000) / 1000);
  const millis = total % 1000;
  return `${minutes}:${String(seconds).padStart(2, '0')}.${String(millis).padStart(3, '0')}`;
}

function getSongTimeMs(): number {
  return audio.currentMusicTimeMs ?? 0;
}

function getBeatDurationMs(snap: GameSnapshot): number {
  const bpm = snap.activeRound?.config.bpm ?? activeBeatmap.defaultConfig.bpm;
  return 60000 / bpm;
}

function getSelectedBeatmapItem(): BeatmapLibraryItem | null {
  if (beatmapLibrary.length === 0) return null;
  return beatmapLibrary[selectedBeatmapIndex] ?? null;
}

function moveMenuSelection(delta: number): void {
  if (beatmapLibrary.length === 0) return;
  const maxIndex = beatmapLibrary.length - 1;
  selectedBeatmapIndex = Math.max(0, Math.min(maxIndex, selectedBeatmapIndex + delta));
}

function syncMenuSelectionToActiveBeatmap(): void {
  const idx = beatmapLibrary.findIndex(item => item.beatmap === activeBeatmap);
  if (idx >= 0) {
    selectedBeatmapIndex = idx;
  }
}

function trackImportedBeatmapAudioUrl(url: string): void {
  importedBeatmapAudioUrls.add(url);
}

function pathFromAudioSrc(audioSrc: string): string {
  try {
    return new URL(audioSrc, window.location.href).pathname;
  } catch {
    return audioSrc;
  }
}

function inferAudioMimeType(audioSrc: string): string | null {
  const path = pathFromAudioSrc(audioSrc).toLowerCase();
  if (path.endsWith('.mp3')) return 'audio/mpeg';
  if (path.endsWith('.wav')) return 'audio/wav';
  if (path.endsWith('.ogg')) return 'audio/ogg';
  if (path.endsWith('.m4a')) return 'audio/mp4';
  if (path.endsWith('.flac')) return 'audio/flac';
  return null;
}

function extensionFromMimeType(mimeType: string): string {
  const normalized = mimeType.toLowerCase();
  if (normalized === 'audio/mpeg') return '.mp3';
  if (normalized === 'audio/wav') return '.wav';
  if (normalized === 'audio/ogg') return '.ogg';
  if (normalized === 'audio/mp4') return '.m4a';
  if (normalized === 'audio/flac') return '.flac';
  return '.bin';
}

function inferAudioFileName(audioSrc: string, mimeType: string): string {
  const path = pathFromAudioSrc(audioSrc);
  const candidate = path.split('/').pop() ?? '';
  if (candidate.trim()) return candidate;
  return `audio${extensionFromMimeType(mimeType)}`;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function readBundledExportAudio(beatmap: Beatmap): Promise<ExportAudioAsset | null> {
  if (!beatmap.audioSrc) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  let response: Response;
  try {
    response = await fetch(beatmap.audioSrc, { signal: controller.signal });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`audio fetch failed: ${message}`);
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    throw new Error(`audio fetch failed (${response.status})`);
  }
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength === 0) {
    throw new Error('audio file is empty');
  }
  const mimeType = (response.headers.get('content-type') ?? '').split(';')[0].trim()
    || inferAudioMimeType(beatmap.audioSrc)
    || 'audio/mpeg';
  return {
    fileName: inferAudioFileName(beatmap.audioSrc, mimeType),
    mimeType,
    bytes,
    sourceAudioSrc: beatmap.audioSrc,
  };
}

function safeBeatmapPackFilename(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${slug || 'beatmap'}.bbpack`;
}

function downloadBinaryFile(filename: string, bytes: Uint8Array, mimeType: string): void {
  const blob = new Blob([bytes], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

async function trySaveBytesViaTauri(filename: string, bytes: Uint8Array): Promise<{ path: string | null; error: string | null }> {
  try {
    const outputPath = await withTimeout(
      invoke('save_beatmap_file_base64', {
        filename,
        contentBase64: uint8ToBase64(bytes),
      }) as Promise<unknown>,
      8000,
      'native save',
    );
    if (typeof outputPath === 'string' && outputPath.length > 0) {
      return { path: outputPath, error: null };
    }
    return { path: null, error: 'native save returned empty path' };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { path: null, error: message };
  }
}

function deepCloneBeatmap(beatmap: Beatmap): Beatmap {
  return JSON.parse(JSON.stringify(beatmap)) as Beatmap;
}

function findPackedAudioFile(zipEntries: Record<string, Uint8Array>, requestedPath: string): Uint8Array | null {
  if (!requestedPath) return null;
  const normalized = requestedPath.replace(/^\.\/+/, '').replace(/\\/g, '/');
  if (zipEntries[normalized]) return zipEntries[normalized];

  const fileName = normalized.split('/').pop() ?? normalized;
  if (!fileName) return null;
  for (const [name, bytes] of Object.entries(zipEntries)) {
    if (name.split('/').pop() === fileName) {
      return bytes;
    }
  }
  return null;
}

async function buildBbpackBytes(beatmap: Beatmap): Promise<{ bytes: Uint8Array; bundledMusic: boolean }> {
  let audioAsset: ExportAudioAsset | null = null;
  if (beatmap.audioSrc) {
    try {
      audioAsset = await readBundledExportAudio(beatmap);
    } catch (err) {
      console.warn('Beatmap audio bundle failed, exporting pack without audio:', err);
      audioAsset = null;
    }
  }

  const beatmapForPack = deepCloneBeatmap(beatmap);
  if (audioAsset) {
    beatmapForPack.audioSrc = audioAsset.fileName;
  } else if (beatmapForPack.audioSrc) {
    // Keep .bbpack portable: remove unresolved external references.
    beatmapForPack.audioSrc = '';
  }

  const beatmapJson = serializeBeatmapPackage(beatmapForPack);
  const zipEntries: Record<string, Uint8Array> = {
    'beatmap.json': strToU8(beatmapJson),
  };
  if (audioAsset) {
    const audioBytes = audioAsset.bytes instanceof Uint8Array
      ? audioAsset.bytes
      : new Uint8Array(audioAsset.bytes);
    zipEntries[audioAsset.fileName] = audioBytes;
  }
  const bytes = zipSync(zipEntries, { level: 6 });
  return { bytes, bundledMusic: Boolean(audioAsset) };
}

async function exportBeatmapEntry(entry: BeatmapLibraryItem): Promise<void> {
  try {
    const beatmap = entry.beatmap;
    setMapStatus(`Exporting "${beatmap.title}"...`, 2200);

    const pack = await buildBbpackBytes(beatmap);
    const filename = safeBeatmapPackFilename(beatmap.title);
    const nativeResult = await trySaveBytesViaTauri(filename, pack.bytes);
    const nativePath = nativeResult.path;
    lastExportError = nativeResult.error;

    if (nativePath) {
      lastExportPath = nativePath;
    } else {
      downloadBinaryFile(filename, pack.bytes, 'application/octet-stream');
      lastExportPath = `Browser download: ${filename}`;
    }

    const statusText = pack.bundledMusic
      ? `Exported "${beatmap.title}" as .bbpack with music`
      : `Exported "${beatmap.title}" as .bbpack (no music)`;
    setMapStatus(nativePath ? `${statusText} — saved to ${nativePath}` : `${statusText} — browser download attempted`, 8000);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    lastExportError = message;
    setMapStatus(`Export failed: ${message}`, 8000);
    console.error('[beatmap-export] failed', err);
  }
}

function importBeatmapToLibrary(beatmap: Beatmap, sourceFile: string, hasBundledAudio: boolean): void {
  beatmapLibrary.push({
    id: `imported:${nextImportedBeatmapId++}`,
    beatmap,
    source: 'imported',
    importedFromFile: sourceFile,
    hasBundledAudio,
  });
  selectedBeatmapIndex = beatmapLibrary.length - 1;
  activeBeatmap = beatmap;
}

function removeSelectedBeatmap(): void {
  if (beatmapLibrary.length === 0) return;
  const selected = getSelectedBeatmapItem();
  if (!selected) return;

  const [removed] = beatmapLibrary.splice(selectedBeatmapIndex, 1);
  if (!removed) return;

  const audioSrc = removed.beatmap.audioSrc;
  if (audioSrc && importedBeatmapAudioUrls.has(audioSrc)) {
    URL.revokeObjectURL(audioSrc);
    importedBeatmapAudioUrls.delete(audioSrc);
  }

  if (selectedBeatmapIndex >= beatmapLibrary.length) {
    selectedBeatmapIndex = Math.max(0, beatmapLibrary.length - 1);
  }
  const next = getSelectedBeatmapItem();
  if (next) {
    activeBeatmap = next.beatmap;
    setMapStatus(`Removed beatmap: "${removed.beatmap.title}"`, 4000);
  } else {
    setMapStatus(`Removed "${removed.beatmap.title}". Library is empty, import a beatmap.`, 5000);
  }
}

async function importFromBbpackFile(file: File): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const zipEntries = unzipSync(bytes);
  const beatmapEntryKey = Object.keys(zipEntries).find(k => k.toLowerCase() === 'beatmap.json');
  if (!beatmapEntryKey) {
    throw new Error('bbpack missing beatmap.json');
  }

  const beatmapJson = strFromU8(zipEntries[beatmapEntryKey]);
  const parsed = parseBeatmapPackageImport(beatmapJson);
  const beatmap = parsed.beatmap;
  let hasBundledAudio = false;

  if (parsed.audio) {
    const blob = new Blob([parsed.audio.bytes], { type: parsed.audio.mimeType });
    const url = URL.createObjectURL(blob);
    trackImportedBeatmapAudioUrl(url);
    beatmap.audioSrc = url;
    hasBundledAudio = true;
  } else if (beatmap.audioSrc) {
    const audioBytes = findPackedAudioFile(zipEntries, beatmap.audioSrc);
    if (audioBytes) {
      const mimeType = inferAudioMimeType(beatmap.audioSrc) ?? 'audio/mpeg';
      const blob = new Blob([audioBytes], { type: mimeType });
      const url = URL.createObjectURL(blob);
      trackImportedBeatmapAudioUrl(url);
      beatmap.audioSrc = url;
      hasBundledAudio = true;
    } else {
      beatmap.audioSrc = '';
    }
  }

  importBeatmapToLibrary(beatmap, file.name, hasBundledAudio);
  setMapStatus(
    hasBundledAudio
      ? `Imported "${beatmap.title}" from .bbpack with music`
      : `Imported "${beatmap.title}" from .bbpack`,
    5000,
  );
}

async function importFromJsonFile(file: File): Promise<void> {
  const text = await file.text();
  const parsed = parseBeatmapPackageImport(text);
  const beatmap = parsed.beatmap;
  let hasBundledAudio = false;
  if (parsed.audio) {
    const audioBlob = new Blob([parsed.audio.bytes], { type: parsed.audio.mimeType });
    const createdAudioUrl = URL.createObjectURL(audioBlob);
    beatmap.audioSrc = createdAudioUrl;
    trackImportedBeatmapAudioUrl(createdAudioUrl);
    hasBundledAudio = true;
  }

  importBeatmapToLibrary(beatmap, file.name, hasBundledAudio);
  setMapStatus(
    hasBundledAudio
      ? `Imported "${beatmap.title}" with music`
      : `Imported "${beatmap.title}"`,
    5000,
  );
}

async function importBeatmapFile(file: File): Promise<void> {
  try {
    const lower = file.name.toLowerCase();
    if (lower.endsWith('.bbpack')) {
      await importFromBbpackFile(file);
    } else {
      await importFromJsonFile(file);
    }
  } catch (err) {
    // Try bbpack fallback if extension wasn't .bbpack.
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.bbpack')) {
      try {
        await importFromBbpackFile(file);
        return;
      } catch (fallbackErr) {
        const fallbackMessage = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
        console.warn('Beatmap import fallback failed:', fallbackErr);
        setMapStatus(`Beatmap import failed: ${fallbackMessage}`, 5000);
        return;
      }
    }
    console.warn('Beatmap import failed:', err);
    const message = err instanceof Error ? err.message : String(err);
    setMapStatus(`Beatmap import failed: ${message}`, 5000);
  }
}

function selectMainMenuOption(index: number): void {
  mainMenuIndex = Math.max(0, Math.min(MAIN_MENU_OPTIONS.length - 1, index));
}

function selectTransferMenuOption(index: number): void {
  transferMenuIndex = Math.max(0, Math.min(TRANSFER_MENU_OPTIONS.length - 1, index));
}

async function startSelectedBeatmap(): Promise<void> {
  const selected = getSelectedBeatmapItem();
  if (!selected) {
    setMapStatus('No beatmaps available. Import one first.', 4000);
    return;
  }
  activeBeatmap = selected.beatmap;
  beatmapMarkers.length = 0;
  beatTaps.length = 0;
  await startGame();
}

function promptBeatmapImport(): void {
  beatmapImportInput.click();
}

beatmapImportInput.addEventListener('change', () => {
  const file = beatmapImportInput.files?.[0];
  beatmapImportInput.value = '';
  if (!file) return;
  void importBeatmapFile(file);
});

function pushBeatTap(snap: GameSnapshot): void {
  const beat = snap.currentBeat;
  const nearestBeat = Math.round(beat);
  const offsetBeats = beat - nearestBeat;
  const offsetMs = offsetBeats * getBeatDurationMs(snap);
  const inBarWindow = snap.phase === 'playing' || snap.phase === 'judgment';
  const barPerfectOffsetMs = (inBarWindow && snap.perfectCenterBeat !== null)
    ? (snap.currentBeat - snap.perfectCenterBeat) * getBeatDurationMs(snap)
    : null;
  const tap: BeatTap = {
    songMs: getSongTimeMs(),
    beat,
    nearestBeat,
    offsetMs,
    barPerfectOffsetMs,
    inBarWindow,
    phase: snap.phase,
  };
  beatTaps.push(tap);
  console.info('[beat-tap]', {
    ...tap,
    songTime: formatSongTime(tap.songMs),
    offsetMs: Number(tap.offsetMs.toFixed(1)),
    barPerfectOffsetMs: tap.barPerfectOffsetMs === null ? null : Number(tap.barPerfectOffsetMs.toFixed(1)),
  });
}

function getTapStats(): { avgOffsetMs: number; stdDevMs: number; avgAbsMs: number } | null {
  if (beatTaps.length === 0) return null;
  const values = beatTaps.map(t => t.offsetMs);
  const avgOffsetMs = values.reduce((sum, v) => sum + v, 0) / values.length;
  const avgAbsMs = values.reduce((sum, v) => sum + Math.abs(v), 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - avgOffsetMs) ** 2, 0) / values.length;
  return { avgOffsetMs, stdDevMs: Math.sqrt(variance), avgAbsMs };
}

function getBarTapStats(): { avgOffsetMs: number; stdDevMs: number; avgAbsMs: number; count: number } | null {
  const values = beatTaps
    .map(t => t.barPerfectOffsetMs)
    .filter((v): v is number => v !== null);
  if (values.length === 0) return null;
  const avgOffsetMs = values.reduce((sum, v) => sum + v, 0) / values.length;
  const avgAbsMs = values.reduce((sum, v) => sum + Math.abs(v), 0) / values.length;
  const variance = values.reduce((sum, v) => sum + (v - avgOffsetMs) ** 2, 0) / values.length;
  return { avgOffsetMs, stdDevMs: Math.sqrt(variance), avgAbsMs, count: values.length };
}

function tapsToCsv(): string {
  const header = 'index,song_time,song_ms,beat,nearest_beat,offset_ms,bar_perfect_offset_ms,in_bar_window,phase';
  const rows = beatTaps.map((t, idx) => [
    idx + 1,
    formatSongTime(t.songMs),
    Math.round(t.songMs),
    t.beat.toFixed(3),
    t.nearestBeat,
    t.offsetMs.toFixed(1),
    t.barPerfectOffsetMs === null ? '' : t.barPerfectOffsetMs.toFixed(1),
    t.inBarWindow ? '1' : '0',
    t.phase,
  ].join(','));
  return [header, ...rows].join('\n');
}

function tapsToJson(): string {
  return JSON.stringify(
    beatTaps.map((t, idx) => ({
      index: idx + 1,
      songTime: formatSongTime(t.songMs),
      songMs: Math.round(t.songMs),
      beat: Number(t.beat.toFixed(3)),
      nearestBeat: t.nearestBeat,
      offsetMs: Number(t.offsetMs.toFixed(1)),
      barPerfectOffsetMs: t.barPerfectOffsetMs === null ? null : Number(t.barPerfectOffsetMs.toFixed(1)),
      inBarWindow: t.inBarWindow,
      phase: t.phase,
    })),
    null,
    2,
  );
}

function exportBeatTaps(): void {
  if (beatTaps.length === 0) {
    setMapStatus('No taps to export. Press SPACE/ENTER while tap tracker is ON.');
    return;
  }
  const csv = tapsToCsv();
  const json = tapsToJson();
  const stats = getTapStats();
  const barStats = getBarTapStats();
  const preferredOffset = barStats?.avgOffsetMs ?? stats?.avgOffsetMs ?? 0;
  const suggestion = `suggested_start_offset_adjust_ms=${Math.round(preferredOffset)}`;
  const beatSuggestion = stats
    ? `suggested_nearest_beat_adjust_ms=${Math.round(stats.avgOffsetMs)}`
    : 'suggested_nearest_beat_adjust_ms=0';
  const barSuggestion = barStats
    ? `suggested_bar_perfect_adjust_ms=${Math.round(barStats.avgOffsetMs)}`
    : 'suggested_bar_perfect_adjust_ms=0';
  const exportText = [
    '# Beat Tap Export',
    suggestion,
    beatSuggestion,
    barSuggestion,
    '',
    '## CSV',
    csv,
    '',
    '## JSON',
    json,
  ].join('\n');

  console.info('--- BEAT TAPS SUMMARY ---', {
    count: beatTaps.length,
    avgOffsetMs: stats ? Number(stats.avgOffsetMs.toFixed(1)) : 0,
    avgAbsMs: stats ? Number(stats.avgAbsMs.toFixed(1)) : 0,
    stdDevMs: stats ? Number(stats.stdDevMs.toFixed(1)) : 0,
    suggestedStartOffsetAdjustMs: stats ? Math.round(stats.avgOffsetMs) : 0,
    barTapCount: barStats?.count ?? 0,
    avgBarPerfectOffsetMs: barStats ? Number(barStats.avgOffsetMs.toFixed(1)) : 0,
    avgBarPerfectAbsMs: barStats ? Number(barStats.avgAbsMs.toFixed(1)) : 0,
    barPerfectStdDevMs: barStats ? Number(barStats.stdDevMs.toFixed(1)) : 0,
    suggestedBarPerfectAdjustMs: barStats ? Math.round(barStats.avgOffsetMs) : 0,
  });
  console.info('--- BEAT TAPS CSV ---\n' + csv);
  console.info('--- BEAT TAPS JSON ---\n' + json);

  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(exportText)
      .then(() => setMapStatus(`Taps exported (${beatTaps.length}) and copied to clipboard`))
      .catch(() => setMapStatus(`Taps exported (${beatTaps.length}); clipboard blocked, check console`));
  } else {
    setMapStatus(`Taps exported (${beatTaps.length}); check console`);
  }
}

function pushBeatmapMarker(label: string, snap: GameSnapshot): void {
  const marker: BeatmapMarker = {
    label,
    songMs: getSongTimeMs(),
    beat: snap.currentBeat,
    phase: snap.phase,
    section: snap.marker,
    level: snap.level,
  };
  beatmapMarkers.push(marker);
  console.info('[beatmap-marker]', {
    ...marker,
    songTime: formatSongTime(marker.songMs),
  });
}

function markersToCsv(): string {
  const header = 'label,song_time,song_ms,beat,phase,section,level';
  const rows = beatmapMarkers.map((m) => {
    const safeSection = m.section ?? '';
    return [
      m.label,
      formatSongTime(m.songMs),
      Math.round(m.songMs),
      m.beat.toFixed(3),
      m.phase,
      safeSection,
      m.level,
    ].join(',');
  });
  return [header, ...rows].join('\n');
}

function markersToJson(): string {
  return JSON.stringify(
    beatmapMarkers.map((m) => ({
      ...m,
      songTime: formatSongTime(m.songMs),
      songMs: Math.round(m.songMs),
      beat: Number(m.beat.toFixed(3)),
    })),
    null,
    2,
  );
}

function exportBeatmapMarkers(): void {
  if (beatmapMarkers.length === 0) {
    setMapStatus('No markers to export. Use 1-0 / Shift+1-0 / K first.');
    return;
  }
  const csv = markersToCsv();
  const json = markersToJson();
  const exportText = [
    '# Beatmap Marker Export',
    '',
    '## CSV',
    csv,
    '',
    '## JSON',
    json,
  ].join('\n');

  console.info('--- BEATMAP MARKERS CSV ---\n' + csv);
  console.info('--- BEATMAP MARKERS JSON ---\n' + json);

  if (navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(exportText)
      .then(() => setMapStatus(`Markers exported (${beatmapMarkers.length}) and copied to clipboard`))
      .catch(() => setMapStatus(`Markers exported (${beatmapMarkers.length}); clipboard blocked, check console`));
  } else {
    setMapStatus(`Markers exported (${beatmapMarkers.length}); check console`);
  }
}

function drawMapModeOverlay(snap: GameSnapshot): void {
  const x = 20;
  const y = 140;
  const width = 540;
  const rowHeight = 22;

  const songMs = getSongTimeMs();
  const tapStats = getTapStats();
  const barTapStats = getBarTapStats();
  const lines = [
    'MAP MODE',
    `Song: ${formatSongTime(songMs)} (${Math.round(songMs)} ms)`,
    `Beat: ${snap.currentBeat.toFixed(3)} | Phase: ${snap.phase}`,
    `Section: ${snap.marker ?? '-'} | Level: ${snap.level} | Map: ${activeBeatmap.title}`,
    `Tap tracker: ${tapTrackerEnabled ? 'ON' : 'OFF'} (T toggle)`,
    tapStats
      ? `Tap avg: ${tapStats.avgOffsetMs.toFixed(1)}ms | abs: ${tapStats.avgAbsMs.toFixed(1)}ms | sd: ${tapStats.stdDevMs.toFixed(1)}`
      : 'Tap avg: -',
    barTapStats
      ? `Bar avg: ${barTapStats.avgOffsetMs.toFixed(1)}ms | abs: ${barTapStats.avgAbsMs.toFixed(1)}ms | n=${barTapStats.count}`
      : 'Bar avg: -',
    'Menu: ESC to return (Play / Export-Import / Editor / Settings)',
    'Hotkeys: 1-0 start, Shift+1-0 end, K bookmark',
    'Tap: SPACE/ENTER, U undo tap, L clear taps, O export taps',
    'Backspace undo marker, C clear markers, P export active data, M toggle map',
  ];

  const recent = beatmapMarkers.slice(-8);
  const recentTaps = beatTaps.slice(-5);
  const height = 24 + lines.length * rowHeight + 16 + recent.length * 18 + 10 + recentTaps.length * 18 + 12;

  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
  ctx.fillRect(x, y, width, height);
  ctx.strokeStyle = 'rgba(100, 220, 255, 0.6)';
  ctx.lineWidth = 1;
  ctx.strokeRect(x, y, width, height);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '14px monospace';
  ctx.fillStyle = '#bdefff';
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], x + 12, y + 10 + i * rowHeight);
  }

  ctx.fillStyle = '#fff';
  ctx.font = '13px monospace';
  const recentStartY = y + 10 + lines.length * rowHeight + 8;
  for (let i = 0; i < recent.length; i++) {
    const m = recent[i];
    const n = beatmapMarkers.length - recent.length + i + 1;
    ctx.fillText(
      `${n}. ${m.label} @ ${formatSongTime(m.songMs)} | beat ${m.beat.toFixed(3)}`,
      x + 12,
      recentStartY + i * 18,
    );
  }

  const tapStartY = recentStartY + recent.length * 18 + 8;
  ctx.fillStyle = '#ffdca8';
  ctx.fillText('Recent taps:', x + 12, tapStartY);
  ctx.fillStyle = '#fff';
  for (let i = 0; i < recentTaps.length; i++) {
    const t = recentTaps[i];
    const n = beatTaps.length - recentTaps.length + i + 1;
    const sign = t.offsetMs >= 0 ? '+' : '';
    const barSign = (t.barPerfectOffsetMs ?? 0) >= 0 ? '+' : '';
    const barText = t.barPerfectOffsetMs === null ? 'bar n/a' : `bar ${barSign}${t.barPerfectOffsetMs.toFixed(1)}ms`;
    ctx.fillText(
      `${n}. ${formatSongTime(t.songMs)} | beat ${t.beat.toFixed(3)} | ${sign}${t.offsetMs.toFixed(1)}ms | ${barText}`,
      x + 12,
      tapStartY + 18 + i * 18,
    );
  }
  if (performance.now() < mapStatusUntilMs && mapStatusMessage) {
    ctx.fillStyle = '#8effd1';
    ctx.font = '13px monospace';
    ctx.fillText(mapStatusMessage, x + 12, y + height - 24);
  }
  ctx.restore();
}

async function startGame(): Promise<void> {
  if (startInFlight) return;
  startInFlight = true;
  try {
    await audio.resume();
    if (!audio.hasSfx('arrow-blip')) {
      await audio.loadAllSfx();
    }

    // Load music if beatmap specifies an audio source.
    const beatmap = activeBeatmap;
    audio.unloadMusic();
    if (beatmap.audioSrc) {
      try {
        await audio.loadMusic(beatmap.audioSrc);
      } catch (err) {
        console.warn('Music load failed, continuing without music:', err);
        audio.unloadMusic();
      }
    }

    engine = new GameEngine(beatmap);
    engine.start(audio.currentTimeMs);

    // Start music playback synced to AudioContext.currentTime.
    if (audio.isMusicLoaded) {
      audio.playMusic();
    }

    started = true;
    prevCombo = 0;
    prevPhase = 'countdown';
    prevLevel = 0;
  } finally {
    startInFlight = false;
  }
}

document.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  if (!started) {
    if (menuView === 'main') {
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        selectMainMenuOption(mainMenuIndex - 1);
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        selectMainMenuOption(mainMenuIndex + 1);
        return;
      }
      if (e.code === 'Digit1') {
        selectMainMenuOption(0);
        menuView = 'play';
        syncMenuSelectionToActiveBeatmap();
        return;
      }
      if (e.code === 'Digit2') {
        selectMainMenuOption(1);
        menuView = 'editor';
        setMapStatus('Editor mode is not implemented yet.', 3200);
        return;
      }
      if (e.code === 'Digit3') {
        selectMainMenuOption(2);
        menuView = 'transfer';
        transferMenuIndex = 0;
        syncMenuSelectionToActiveBeatmap();
        return;
      }
      if (e.code === 'Digit4') {
        selectMainMenuOption(3);
        menuView = 'settings';
        setMapStatus('Settings screen is not implemented yet.', 3200);
        return;
      }
      if (e.code === 'Enter' || InputManager.isSpacebar(e.key)) {
        e.preventDefault();
        if (mainMenuIndex === 0) {
          menuView = 'play';
          syncMenuSelectionToActiveBeatmap();
        } else if (mainMenuIndex === 1) {
          menuView = 'editor';
          setMapStatus('Editor mode is not implemented yet.', 3200);
        } else if (mainMenuIndex === 2) {
          menuView = 'transfer';
          transferMenuIndex = 0;
          syncMenuSelectionToActiveBeatmap();
        } else {
          menuView = 'settings';
          setMapStatus('Settings screen is not implemented yet.', 3200);
        }
        return;
      }
      return;
    }

    if (menuView === 'play') {
      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        menuView = 'main';
        return;
      }
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        moveMenuSelection(-1);
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        moveMenuSelection(1);
        return;
      }
      if (e.code === 'KeyM') {
        mapModeEnabled = !mapModeEnabled;
        setMapStatus(`Map mode ${mapModeEnabled ? 'enabled' : 'disabled'} for next run`);
        return;
      }
      if (e.code === 'KeyT') {
        tapTrackerEnabled = !tapTrackerEnabled;
        if (tapTrackerEnabled) mapModeEnabled = true;
        setMapStatus(`Tap tracker ${tapTrackerEnabled ? 'enabled' : 'disabled'} for next run`);
        return;
      }
      if (e.code === 'Enter' || InputManager.isSpacebar(e.key)) {
        e.preventDefault();
        void startSelectedBeatmap();
        return;
      }
      return;
    }

    if (menuView === 'transfer') {
      if (e.code === 'Escape' || e.code === 'Backspace') {
        e.preventDefault();
        menuView = 'main';
        return;
      }
      if (e.code === 'ArrowUp') {
        e.preventDefault();
        selectTransferMenuOption(transferMenuIndex - 1);
        return;
      }
      if (e.code === 'ArrowDown') {
        e.preventDefault();
        selectTransferMenuOption(transferMenuIndex + 1);
        return;
      }
      if (e.code === 'ArrowLeft') {
        e.preventDefault();
        moveMenuSelection(-1);
        return;
      }
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        moveMenuSelection(1);
        return;
      }
      if (e.code === 'KeyI') {
        e.preventDefault();
        promptBeatmapImport();
        return;
      }
      if (e.code === 'KeyD') {
        e.preventDefault();
        removeSelectedBeatmap();
        return;
      }
      if (e.code === 'KeyJ') {
        e.preventDefault();
        const selected = getSelectedBeatmapItem();
        if (!selected) {
          setMapStatus('No beatmaps to export. Import one first.', 4000);
          return;
        }
        void exportBeatmapEntry(selected);
        return;
      }
      if (e.code === 'Enter' || InputManager.isSpacebar(e.key)) {
        e.preventDefault();
        if (transferMenuIndex === 0) {
          const selected = getSelectedBeatmapItem();
          if (!selected) {
            setMapStatus('No beatmaps to export. Import one first.', 4000);
          } else {
            void exportBeatmapEntry(selected);
          }
        } else if (transferMenuIndex === 1) {
          promptBeatmapImport();
        } else if (transferMenuIndex === 2) {
          removeSelectedBeatmap();
        } else {
          menuView = 'main';
        }
        return;
      }
      return;
    }

    if (menuView === 'editor' || menuView === 'settings') {
      if (e.code === 'Escape' || e.code === 'Backspace' || e.code === 'Enter' || InputManager.isSpacebar(e.key)) {
        e.preventDefault();
        menuView = 'main';
        return;
      }
      return;
    }

    return;
  }

  const timeMs = audio.currentTimeMs;
  const snap = engine.getSnapshot(timeMs);

  if (e.code === 'Escape') {
    e.preventDefault();
    audio.stopMusic();
    started = false;
    menuView = 'main';
    syncMenuSelectionToActiveBeatmap();
    setMapStatus('Returned to main menu');
    return;
  }

  if (e.code === 'KeyM') {
    mapModeEnabled = !mapModeEnabled;
    setMapStatus(`Map mode ${mapModeEnabled ? 'enabled' : 'disabled'}`);
    return;
  }
  if (e.code === 'KeyT') {
    tapTrackerEnabled = !tapTrackerEnabled;
    if (tapTrackerEnabled) mapModeEnabled = true;
    setMapStatus(`Tap tracker ${tapTrackerEnabled ? 'enabled' : 'disabled'}`);
    return;
  }

  if (mapModeEnabled) {
    if (tapTrackerEnabled && (InputManager.isSpacebar(e.key) || e.code === 'Enter')) {
      e.preventDefault();
      pushBeatTap(snap);
      return;
    }
    if (e.code === 'KeyU') {
      const removed = beatTaps.pop();
      if (removed) {
        console.info('[beat-tap] removed', formatSongTime(removed.songMs), `${removed.offsetMs.toFixed(1)}ms`);
      }
      return;
    }
    if (e.code === 'KeyL') {
      beatTaps.length = 0;
      setMapStatus('Cleared all taps');
      return;
    }
    if (e.code === 'KeyO') {
      exportBeatTaps();
      return;
    }
    if (e.code === 'Backspace') {
      e.preventDefault();
      const removed = beatmapMarkers.pop();
      if (removed) {
        console.info('[beatmap-marker] removed', removed.label, formatSongTime(removed.songMs));
      }
      return;
    }
    if (e.code === 'KeyC') {
      beatmapMarkers.length = 0;
      setMapStatus('Cleared all markers');
      return;
    }
    if (e.code === 'KeyP') {
      if (tapTrackerEnabled && beatTaps.length > 0) {
        exportBeatTaps();
      } else if (beatmapMarkers.length > 0) {
        exportBeatmapMarkers();
      } else if (tapTrackerEnabled) {
        setMapStatus('No taps yet. Press SPACE/ENTER to record beats.');
      } else {
        setMapStatus('No markers yet. Use 1-0 / Shift+1-0 / K.');
      }
      return;
    }
    if (e.code === 'KeyK') {
      pushBeatmapMarker(`bookmark_${beatmapMarkers.length + 1}`, snap);
      return;
    }

    const base = MAP_LABEL_BY_DIGIT[e.code];
    if (base) {
      e.preventDefault();
      const label = `${base}_${e.shiftKey ? 'end' : 'start'}`;
      pushBeatmapMarker(label, snap);
      return;
    }
  }

  // Restart on game over
  if (snap.isComplete && e.key === ' ') {
    startGame();
    return;
  }

  // Arrow input — accepted during playing phase
  const dir = InputManager.keyToDirection(e.code);
  if (dir) {
    e.preventDefault();
    if (snap.phase === 'playing') {
      const prevCorrect = snap.arrowStates.filter(a => a.state === 'correct').length;
      engine.onKeyDown(dir, timeMs);
      const postSnap = engine.getSnapshot(timeMs);
      const newCorrect = postSnap.arrowStates.filter(a => a.state === 'correct').length;
      if (newCorrect > prevCorrect) {
        audio.playArrowBlip();
      } else if (newCorrect === 0 && prevCorrect > 0) {
        audio.playArrowWrong();
      }
    }
    return;
  }

  // Spacebar — accepted during playing phase
  if (InputManager.isSpacebar(e.key)) {
    e.preventDefault();
    if (snap.phase === 'playing') {
      engine.onSpacebar(timeMs);
      const postSnap = engine.getSnapshot(timeMs);
      if (postSnap.judgment) {
        audio.playGradeSound(postSnap.judgment.grade, postSnap.judgment.perfectCombo);
      }
    }
  }
});

function gameLoop(timestamp: number): void {
  const dt = lastTimestamp ? (timestamp - lastTimestamp) / 1000 : 0;
  lastTimestamp = timestamp;

  if (!started) {
    const cw = canvas.width;
    const ch = canvas.height;

    // Background gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, ch);
    bgGrad.addColorStop(0, '#060612');
    bgGrad.addColorStop(0.5, '#0a0818');
    bgGrad.addColorStop(1, '#060612');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cw, ch);

    // Vignette
    const vig = ctx.createRadialGradient(cw / 2, ch / 2, cw * 0.2, cw / 2, ch / 2, cw * 0.65);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(0,0,0,0.45)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, cw, ch);

    // Title
    ctx.save();
    ctx.font = '72px "Audiowide", sans-serif';
    ctx.fillStyle = '#eeeef4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = '#00e5ff';
    ctx.shadowBlur = 40;
    ctx.fillText('BEAT BUFFER', cw / 2, ch / 2 - 50);
    ctx.restore();

    // Decorative line
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cw / 2 - 160, ch / 2 - 4);
    ctx.lineTo(cw / 2 + 160, ch / 2 - 4);
    ctx.stroke();

    const menuX = cw / 2 - 360;
    const menuY = ch / 2 + 30;
    const menuWidth = 720;
    const menuHeight = 340;

    ctx.save();
    ctx.fillStyle = 'rgba(4, 8, 20, 0.8)';
    ctx.fillRect(menuX, menuY, menuWidth, menuHeight);
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.28)';
    ctx.lineWidth = 1;
    ctx.strokeRect(menuX, menuY, menuWidth, menuHeight);

    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '600 22px "Chakra Petch", sans-serif';
    ctx.fillStyle = '#e3f5ff';
    ctx.fillText('MAIN MENU', menuX + 20, menuY + 16);

    if (menuView === 'main') {
      ctx.font = '500 20px "Chakra Petch", sans-serif';
      for (let i = 0; i < MAIN_MENU_OPTIONS.length; i++) {
        const y = menuY + 62 + i * 42;
        const selected = i === mainMenuIndex;
        if (selected) {
          ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
          ctx.fillRect(menuX + 16, y - 4, menuWidth - 32, 34);
        }
        ctx.fillStyle = selected ? '#aef1ff' : '#93a7c4';
        ctx.fillText(`${i + 1}. ${MAIN_MENU_OPTIONS[i]}`, menuX + 30, y);
      }

      ctx.font = '400 14px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#6f86a8';
      ctx.fillText('Up/Down to move, Enter to open, or press 1-4', menuX + 24, menuY + menuHeight - 44);
    } else if (menuView === 'play') {
      ctx.font = '500 18px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#9ac3e6';
      ctx.fillText('PLAY: Select Beatmap', menuX + 22, menuY + 52);

      const listTop = menuY + 86;
      const listRow = 30;
      const maxRows = 7;
      const start = Math.max(0, Math.min(selectedBeatmapIndex - Math.floor(maxRows / 2), Math.max(0, beatmapLibrary.length - maxRows)));
      const end = Math.min(beatmapLibrary.length, start + maxRows);
      for (let i = start; i < end; i++) {
        const rowIndex = i - start;
        const y = listTop + rowIndex * listRow;
        const entry = beatmapLibrary[i];
        const selected = i === selectedBeatmapIndex;
        if (selected) {
          ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
          ctx.fillRect(menuX + 18, y - 3, menuWidth - 36, 24);
        }
        ctx.font = '500 15px "Chakra Petch", sans-serif';
        ctx.fillStyle = selected ? '#cfffff' : '#b6c7de';
        const sourceTag = entry.source === 'imported' ? 'imported' : 'seed';
        const audioTag = entry.beatmap.audioSrc ? 'audio' : 'silent';
        ctx.fillText(
          `${i + 1}. ${entry.beatmap.title}  [${sourceTag}] [${audioTag}]`,
          menuX + 28,
          y,
        );
      }

      if (beatmapLibrary.length === 0) {
        ctx.font = '500 15px "Chakra Petch", sans-serif';
        ctx.fillStyle = '#a5b7cf';
        ctx.fillText('No beatmaps in library. Go to Export/Import and import a .bbpack.', menuX + 28, listTop + 8);
      }

      ctx.font = '400 14px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#6f86a8';
      ctx.fillText('Up/Down select beatmap, Enter/Space start, M/T set map mode, Esc back', menuX + 24, menuY + menuHeight - 44);
    } else if (menuView === 'transfer') {
      const selectedBeatmap = getSelectedBeatmapItem();
      ctx.font = '500 18px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#9ac3e6';
      ctx.fillText('EXPORT / IMPORT', menuX + 22, menuY + 52);

      ctx.font = '500 15px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#cfffff';
      const selectedTitle = selectedBeatmap ? selectedBeatmap.beatmap.title : '(none)';
      ctx.fillText(`Selected beatmap: ${selectedTitle}`, menuX + 24, menuY + 86);
      ctx.font = '400 13px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#7f9abe';
      ctx.fillText('Left/Right changes beatmap for export', menuX + 24, menuY + 110);

      ctx.font = '500 17px "Chakra Petch", sans-serif';
      for (let i = 0; i < TRANSFER_MENU_OPTIONS.length; i++) {
        const y = menuY + 148 + i * 40;
        const selected = i === transferMenuIndex;
        if (selected) {
          ctx.fillStyle = 'rgba(0, 229, 255, 0.18)';
          ctx.fillRect(menuX + 20, y - 4, menuWidth - 40, 30);
        }
        ctx.fillStyle = selected ? '#aef1ff' : '#a5b7cf';
        ctx.fillText(`${i + 1}. ${TRANSFER_MENU_OPTIONS[i]}`, menuX + 30, y);
      }

      ctx.font = '400 14px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#6f86a8';
      ctx.fillText('Up/Down choose action, Enter runs action, J export, I import, D remove, Esc back', menuX + 24, menuY + menuHeight - 44);

      if (lastExportPath) {
        ctx.font = '400 12px "Chakra Petch", sans-serif';
        ctx.fillStyle = '#8effd1';
        const maxLen = 86;
        const displayPath = lastExportPath.length > maxLen
          ? `...${lastExportPath.slice(lastExportPath.length - (maxLen - 3))}`
          : lastExportPath;
        ctx.fillText(`Last export: ${displayPath}`, menuX + 24, menuY + menuHeight - 24);
      }
      if (lastExportError) {
        ctx.font = '400 12px "Chakra Petch", sans-serif';
        ctx.fillStyle = '#ff9c9c';
        const maxLen = 86;
        const err = lastExportError.length > maxLen
          ? `...${lastExportError.slice(lastExportError.length - (maxLen - 3))}`
          : lastExportError;
        ctx.fillText(`Native save warning: ${err}`, menuX + 24, menuY + menuHeight - 8);
      }
    } else if (menuView === 'editor') {
      ctx.font = '500 18px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#9ac3e6';
      ctx.fillText('EDITOR (edit beatmap)', menuX + 22, menuY + 56);
      ctx.font = '400 16px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#b6c7de';
      ctx.fillText('Editor UI not implemented yet.', menuX + 22, menuY + 102);
      ctx.fillStyle = '#6f86a8';
      ctx.fillText('Press Esc, Backspace, Enter, or Space to return', menuX + 22, menuY + menuHeight - 44);
    } else {
      ctx.font = '500 18px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#9ac3e6';
      ctx.fillText('SETTINGS', menuX + 22, menuY + 56);
      ctx.font = '400 16px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#b6c7de';
      ctx.fillText('Settings UI not implemented yet.', menuX + 22, menuY + 102);
      ctx.fillStyle = '#6f86a8';
      ctx.fillText('Press Esc, Backspace, Enter, or Space to return', menuX + 22, menuY + menuHeight - 44);
    }

    if (performance.now() < mapStatusUntilMs && mapStatusMessage) {
      ctx.font = '500 14px "Chakra Petch", sans-serif';
      ctx.fillStyle = '#8effd1';
      ctx.fillText(mapStatusMessage, menuX + 22, menuY + menuHeight - 22);
    }
    ctx.restore();
  } else {
    const timeMs = audio.currentTimeMs;
    const snap = engine.getSnapshot(timeMs);

    // SFX triggers based on state changes
    if (snap.combo === 0 && prevCombo > 0 && snap.phase !== 'countdown') {
      audio.playComboBreak();
    }
    if (snap.phase === 'showing_pattern' && prevPhase !== 'showing_pattern') {
      audio.playRoundStart();
    }
    if (snap.phase === 'game_over' && prevPhase !== 'game_over') {
      audio.playGameOver();
      audio.stopMusic();
    }
    if (snap.level > prevLevel && prevLevel > 0) {
      audio.playLevelUp();
    }
    prevCombo = snap.combo;
    prevPhase = snap.phase;
    prevLevel = snap.level;

    renderer.draw(ctx, snap, dt);
    if (mapModeEnabled) {
      drawMapModeOverlay(snap);
    }
  }

  requestAnimationFrame(gameLoop);
}

requestAnimationFrame(gameLoop);

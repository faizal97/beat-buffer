import type {
  Beatmap,
  BeatmapEvent,
  ConfigChangeEvent,
  Direction,
  GameConfig,
  MarkerEvent,
  RestEvent,
  RoundCondition,
  RoundEvent,
} from './beatmap';

export const BEATMAP_PACKAGE_FORMAT = 'beat-buffer.beatmap';
export const BEATMAP_PACKAGE_VERSION = 2;

interface BeatmapPackageV1 {
  format: typeof BEATMAP_PACKAGE_FORMAT;
  version: 1;
  beatmap: Beatmap;
}

export interface BeatmapAudioAsset {
  fileName: string;
  mimeType: string;
  base64: string;
  sourceAudioSrc?: string;
}

export interface BeatmapPackageV2 {
  format: typeof BEATMAP_PACKAGE_FORMAT;
  version: typeof BEATMAP_PACKAGE_VERSION;
  beatmap: Beatmap;
  audio?: BeatmapAudioAsset;
}

export type BeatmapPackage = BeatmapPackageV1 | BeatmapPackageV2;

export interface ExportAudioAsset {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array | ArrayBuffer;
  sourceAudioSrc?: string;
}

export interface ImportedAudioAsset {
  fileName: string;
  mimeType: string;
  bytes: Uint8Array;
  sourceAudioSrc?: string;
}

export interface ParsedBeatmapImport {
  beatmap: Beatmap;
  packageVersion: number | null;
  audio?: ImportedAudioAsset;
}

const DIRECTION_SET = new Set<Direction>(['up', 'down', 'left', 'right']);
const CONDITION_SET = new Set<RoundCondition['type']>(['minCombo', 'prevGrade', 'minScore', 'custom']);

function fail(message: string): never {
  throw new Error(`Invalid beatmap import: ${message}`);
}

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${label} must be an object`);
  }
  return value as Record<string, unknown>;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== 'string') {
    fail(`${label} must be a string`);
  }
  return value;
}

function asNonEmptyString(value: unknown, label: string): string {
  const v = asString(value, label).trim();
  if (!v) fail(`${label} cannot be empty`);
  return v;
}

function asFiniteNumber(value: unknown, label: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    fail(`${label} must be a finite number`);
  }
  return value;
}

function asBoolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') fail(`${label} must be a boolean`);
  return value;
}

function asPositiveNumber(value: unknown, label: string): number {
  const n = asFiniteNumber(value, label);
  if (n <= 0) fail(`${label} must be > 0`);
  return n;
}

function asNonNegativeNumber(value: unknown, label: string): number {
  const n = asFiniteNumber(value, label);
  if (n < 0) fail(`${label} must be >= 0`);
  return n;
}

function asDirectionArray(value: unknown, label: string): Direction[] {
  if (!Array.isArray(value) || value.length === 0) {
    fail(`${label} must be a non-empty array`);
  }
  const out: Direction[] = [];
  for (let i = 0; i < value.length; i++) {
    const dir = asString(value[i], `${label}[${i}]`) as Direction;
    if (!DIRECTION_SET.has(dir)) {
      fail(`${label}[${i}] must be one of: up, down, left, right`);
    }
    out.push(dir);
  }
  return out;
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

function base64ToUint8(base64: string, label: string): Uint8Array {
  let binary = '';
  try {
    binary = atob(base64);
  } catch {
    fail(`${label} is not valid base64`);
  }
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  if (bytes.length === 0) {
    fail(`${label} cannot be empty`);
  }
  return bytes;
}

function normalizeExportAudioAsset(asset: ExportAudioAsset): BeatmapAudioAsset {
  const fileName = asset.fileName.trim();
  if (!fileName) {
    throw new Error('Invalid beatmap export: audio fileName cannot be empty');
  }
  const mimeType = asset.mimeType.trim();
  if (!mimeType) {
    throw new Error('Invalid beatmap export: audio mimeType cannot be empty');
  }
  const bytes = asset.bytes instanceof Uint8Array ? asset.bytes : new Uint8Array(asset.bytes);
  if (bytes.length === 0) {
    throw new Error('Invalid beatmap export: audio bytes cannot be empty');
  }
  const out: BeatmapAudioAsset = {
    fileName,
    mimeType,
    base64: uint8ToBase64(bytes),
  };
  if (asset.sourceAudioSrc !== undefined) {
    const src = asset.sourceAudioSrc.trim();
    if (src) out.sourceAudioSrc = src;
  }
  return out;
}

function parseRoundCondition(value: unknown, label: string): RoundCondition {
  const obj = asRecord(value, label);
  const type = asString(obj.type, `${label}.type`) as RoundCondition['type'];
  if (!CONDITION_SET.has(type)) {
    fail(`${label}.type must be one of: minCombo, prevGrade, minScore, custom`);
  }
  const raw = obj.value;
  if (typeof raw !== 'number' && typeof raw !== 'string') {
    fail(`${label}.value must be a number or string`);
  }
  return { type, value: raw };
}

function parseRequiredConfig(value: unknown, label: string): GameConfig {
  const obj = asRecord(value, label);
  return {
    bpm: asPositiveNumber(obj.bpm, `${label}.bpm`),
    perfectWindowMs: asNonNegativeNumber(obj.perfectWindowMs, `${label}.perfectWindowMs`),
    greatWindowMs: asNonNegativeNumber(obj.greatWindowMs, `${label}.greatWindowMs`),
    coolWindowMs: asNonNegativeNumber(obj.coolWindowMs, `${label}.coolWindowMs`),
    badWindowMs: asNonNegativeNumber(obj.badWindowMs, `${label}.badWindowMs`),
    perfectZonePosition: (() => {
      const v = asFiniteNumber(obj.perfectZonePosition, `${label}.perfectZonePosition`);
      if (v <= 0 || v > 1) fail(`${label}.perfectZonePosition must be > 0 and <= 1`);
      return v;
    })(),
    perfectCenterOffsetMs: asFiniteNumber(obj.perfectCenterOffsetMs, `${label}.perfectCenterOffsetMs`),
    timingBarSpeed: asPositiveNumber(obj.timingBarSpeed, `${label}.timingBarSpeed`),
    beatsToInput: asPositiveNumber(obj.beatsToInput, `${label}.beatsToInput`),
    directions: asDirectionArray(obj.directions, `${label}.directions`),
    missSkipsNext: asBoolean(obj.missSkipsNext, `${label}.missSkipsNext`),
  };
}

function parseConfigPatch(value: unknown, label: string): Partial<GameConfig> {
  const obj = asRecord(value, label);
  const out: Partial<GameConfig> = {};

  if ('bpm' in obj) out.bpm = asPositiveNumber(obj.bpm, `${label}.bpm`);
  if ('perfectWindowMs' in obj) out.perfectWindowMs = asNonNegativeNumber(obj.perfectWindowMs, `${label}.perfectWindowMs`);
  if ('greatWindowMs' in obj) out.greatWindowMs = asNonNegativeNumber(obj.greatWindowMs, `${label}.greatWindowMs`);
  if ('coolWindowMs' in obj) out.coolWindowMs = asNonNegativeNumber(obj.coolWindowMs, `${label}.coolWindowMs`);
  if ('badWindowMs' in obj) out.badWindowMs = asNonNegativeNumber(obj.badWindowMs, `${label}.badWindowMs`);
  if ('perfectZonePosition' in obj) {
    const v = asFiniteNumber(obj.perfectZonePosition, `${label}.perfectZonePosition`);
    if (v <= 0 || v > 1) fail(`${label}.perfectZonePosition must be > 0 and <= 1`);
    out.perfectZonePosition = v;
  }
  if ('perfectCenterOffsetMs' in obj) out.perfectCenterOffsetMs = asFiniteNumber(obj.perfectCenterOffsetMs, `${label}.perfectCenterOffsetMs`);
  if ('timingBarSpeed' in obj) out.timingBarSpeed = asPositiveNumber(obj.timingBarSpeed, `${label}.timingBarSpeed`);
  if ('beatsToInput' in obj) out.beatsToInput = asPositiveNumber(obj.beatsToInput, `${label}.beatsToInput`);
  if ('directions' in obj) out.directions = asDirectionArray(obj.directions, `${label}.directions`);
  if ('missSkipsNext' in obj) out.missSkipsNext = asBoolean(obj.missSkipsNext, `${label}.missSkipsNext`);

  if (Object.keys(out).length === 0) {
    fail(`${label} must include at least one config field`);
  }
  return out;
}

function parseRoundEvent(value: unknown, index: number): RoundEvent {
  const label = `timeline[${index}]`;
  const obj = asRecord(value, label);
  const beat = asFiniteNumber(obj.beat, `${label}.beat`);
  const out: RoundEvent = { type: 'round', beat };

  if ('arrows' in obj) out.arrows = asDirectionArray(obj.arrows, `${label}.arrows`);
  if ('arrowCount' in obj) out.arrowCount = asPositiveNumber(obj.arrowCount, `${label}.arrowCount`);
  if ('allowedDirections' in obj) out.allowedDirections = asDirectionArray(obj.allowedDirections, `${label}.allowedDirections`);
  if ('beatsToInput' in obj) out.beatsToInput = asPositiveNumber(obj.beatsToInput, `${label}.beatsToInput`);
  if ('perfectWindowMs' in obj) out.perfectWindowMs = asNonNegativeNumber(obj.perfectWindowMs, `${label}.perfectWindowMs`);
  if ('perfectZonePosition' in obj) {
    const zone = asFiniteNumber(obj.perfectZonePosition, `${label}.perfectZonePosition`);
    if (zone <= 0 || zone > 1) fail(`${label}.perfectZonePosition must be > 0 and <= 1`);
    out.perfectZonePosition = zone;
  }
  if ('perfectCenterOffsetMs' in obj) out.perfectCenterOffsetMs = asFiniteNumber(obj.perfectCenterOffsetMs, `${label}.perfectCenterOffsetMs`);
  if ('timingBarSpeed' in obj) out.timingBarSpeed = asPositiveNumber(obj.timingBarSpeed, `${label}.timingBarSpeed`);
  if ('chanceIndices' in obj) {
    if (!Array.isArray(obj.chanceIndices)) fail(`${label}.chanceIndices must be an array`);
    out.chanceIndices = obj.chanceIndices.map((v, i) => asNonNegativeNumber(v, `${label}.chanceIndices[${i}]`));
  }
  if ('level' in obj) out.level = asNonNegativeNumber(obj.level, `${label}.level`);
  if ('label' in obj) out.label = asNonEmptyString(obj.label, `${label}.label`);
  if ('isFinishMove' in obj) out.isFinishMove = asBoolean(obj.isFinishMove, `${label}.isFinishMove`);
  if ('scoreMultiplier' in obj) out.scoreMultiplier = asPositiveNumber(obj.scoreMultiplier, `${label}.scoreMultiplier`);
  if ('recoveryPasses' in obj) out.recoveryPasses = asNonNegativeNumber(obj.recoveryPasses, `${label}.recoveryPasses`);
  if ('condition' in obj) out.condition = parseRoundCondition(obj.condition, `${label}.condition`);

  return out;
}

function parseConfigEvent(value: unknown, index: number): ConfigChangeEvent {
  const label = `timeline[${index}]`;
  const obj = asRecord(value, label);
  return {
    type: 'config',
    beat: asFiniteNumber(obj.beat, `${label}.beat`),
    changes: parseConfigPatch(obj.changes, `${label}.changes`),
  };
}

function parseRestEvent(value: unknown, index: number): RestEvent {
  const label = `timeline[${index}]`;
  const obj = asRecord(value, label);
  return {
    type: 'rest',
    beat: asFiniteNumber(obj.beat, `${label}.beat`),
    beats: asNonNegativeNumber(obj.beats, `${label}.beats`),
  };
}

function parseMarkerEvent(value: unknown, index: number): MarkerEvent {
  const label = `timeline[${index}]`;
  const obj = asRecord(value, label);
  return {
    type: 'marker',
    beat: asFiniteNumber(obj.beat, `${label}.beat`),
    label: asNonEmptyString(obj.label, `${label}.label`),
  };
}

function parseEvent(value: unknown, index: number): BeatmapEvent {
  const obj = asRecord(value, `timeline[${index}]`);
  const type = asString(obj.type, `timeline[${index}].type`);
  switch (type) {
    case 'round':
      return parseRoundEvent(obj, index);
    case 'config':
      return parseConfigEvent(obj, index);
    case 'rest':
      return parseRestEvent(obj, index);
    case 'marker':
      return parseMarkerEvent(obj, index);
    default:
      fail(`timeline[${index}].type is unsupported: ${type}`);
  }
}

function parseBeatmap(value: unknown): Beatmap {
  const obj = asRecord(value, 'beatmap');
  const timelineRaw = obj.timeline;
  if (!Array.isArray(timelineRaw)) {
    fail('beatmap.timeline must be an array');
  }

  const timeline = timelineRaw
    .map((event, i) => ({ event: parseEvent(event, i), idx: i }))
    .sort((a, b) => {
      const beatDiff = a.event.beat - b.event.beat;
      if (beatDiff !== 0) return beatDiff;
      // Stable tie-break by original index for deterministic output.
      return a.idx - b.idx;
    })
    .map(item => item.event);

  const beatmap: Beatmap = {
    title: asNonEmptyString(obj.title, 'beatmap.title'),
    audioSrc: asString(obj.audioSrc, 'beatmap.audioSrc'),
    startOffset: asFiniteNumber(obj.startOffset, 'beatmap.startOffset'),
    defaultConfig: parseRequiredConfig(obj.defaultConfig, 'beatmap.defaultConfig'),
    timeline,
  };

  if ('lockToEventBeats' in obj) {
    beatmap.lockToEventBeats = asBoolean(obj.lockToEventBeats, 'beatmap.lockToEventBeats');
  }
  if ('usePreBeatAnchor' in obj) {
    beatmap.usePreBeatAnchor = asBoolean(obj.usePreBeatAnchor, 'beatmap.usePreBeatAnchor');
  }

  return beatmap;
}

function parseImportedAudio(value: unknown, label: string): ImportedAudioAsset {
  const obj = asRecord(value, label);
  const fileName = asNonEmptyString(obj.fileName, `${label}.fileName`);
  const mimeType = asNonEmptyString(obj.mimeType, `${label}.mimeType`);
  const base64 = asNonEmptyString(obj.base64, `${label}.base64`);
  const out: ImportedAudioAsset = {
    fileName,
    mimeType,
    bytes: base64ToUint8(base64, `${label}.base64`),
  };
  if ('sourceAudioSrc' in obj) {
    const src = asString(obj.sourceAudioSrc, `${label}.sourceAudioSrc`).trim();
    if (src) out.sourceAudioSrc = src;
  }
  return out;
}

export function buildBeatmapPackage(beatmap: Beatmap, audio?: ExportAudioAsset): BeatmapPackageV2 {
  const out: BeatmapPackageV2 = {
    format: BEATMAP_PACKAGE_FORMAT,
    version: BEATMAP_PACKAGE_VERSION,
    beatmap: parseBeatmap(beatmap),
  };
  if (audio) {
    out.audio = normalizeExportAudioAsset(audio);
  }
  return out;
}

export function serializeBeatmapPackage(beatmap: Beatmap, audio?: ExportAudioAsset): string {
  return JSON.stringify(buildBeatmapPackage(beatmap, audio), null, 2);
}

export function parseBeatmapPackageImport(text: string): ParsedBeatmapImport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    fail('input is not valid JSON');
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    fail('root must be an object');
  }

  const root = parsed as Record<string, unknown>;
  const looksLikePackage = 'format' in root || 'version' in root || ('beatmap' in root && !('title' in root));
  if (!looksLikePackage) {
    return { beatmap: parseBeatmap(root), packageVersion: null };
  }

  const format = asString(root.format, 'package.format');
  if (format !== BEATMAP_PACKAGE_FORMAT) {
    fail(`package.format must be "${BEATMAP_PACKAGE_FORMAT}"`);
  }

  const version = asFiniteNumber(root.version, 'package.version');
  if (version === 1) {
    return { beatmap: parseBeatmap(root.beatmap), packageVersion: 1 };
  }
  if (version !== BEATMAP_PACKAGE_VERSION) {
    fail(`package.version must be 1 or ${BEATMAP_PACKAGE_VERSION}`);
  }

  const result: ParsedBeatmapImport = {
    beatmap: parseBeatmap(root.beatmap),
    packageVersion: BEATMAP_PACKAGE_VERSION,
  };

  if ('audio' in root && root.audio !== undefined && root.audio !== null) {
    result.audio = parseImportedAudio(root.audio, 'package.audio');
  }
  return result;
}

export function parseBeatmapImport(text: string): Beatmap {
  return parseBeatmapPackageImport(text).beatmap;
}

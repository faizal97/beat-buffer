import { GameEngine } from './game/GameEngine';
import { Renderer } from './rendering/Renderer';
import { AudioManager } from './audio/AudioManager';
import { InputManager } from './game/InputManager';
import { TEST_BEATMAP } from './data/testBeatmap';
import type { GamePhase, GameSnapshot } from './game/GameState';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = 1280;
canvas.height = 720;

const audio = new AudioManager();
const renderer = new Renderer();
let engine = new GameEngine(TEST_BEATMAP);
let started = false;
let lastTimestamp = 0;
let prevCombo = 0;
let prevPhase: GamePhase = 'countdown';
let prevLevel = 0;
let mapModeEnabled = false;
let tapTrackerEnabled = false;
let mapStatusMessage = '';
let mapStatusUntilMs = 0;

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
  const bpm = snap.activeRound?.config.bpm ?? TEST_BEATMAP.defaultConfig.bpm;
  return 60000 / bpm;
}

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
    `Section: ${snap.marker ?? '-'} | Level: ${snap.level}`,
    `Tap tracker: ${tapTrackerEnabled ? 'ON' : 'OFF'} (T toggle)`,
    tapStats
      ? `Tap avg: ${tapStats.avgOffsetMs.toFixed(1)}ms | abs: ${tapStats.avgAbsMs.toFixed(1)}ms | sd: ${tapStats.stdDevMs.toFixed(1)}`
      : 'Tap avg: -',
    barTapStats
      ? `Bar avg: ${barTapStats.avgOffsetMs.toFixed(1)}ms | abs: ${barTapStats.avgAbsMs.toFixed(1)}ms | n=${barTapStats.count}`
      : 'Bar avg: -',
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
  await audio.resume();
  if (!audio.hasSfx('arrow-blip')) {
    await audio.loadAllSfx();
  }

  // Load music if beatmap specifies an audio source
  const beatmap = TEST_BEATMAP;
  if (beatmap.audioSrc) {
    try {
      await audio.loadMusic(beatmap.audioSrc);
    } catch (err) {
      console.warn('Music load failed, continuing without music:', err);
    }
  }

  engine = new GameEngine(beatmap);
  engine.start(audio.currentTimeMs);

  // Start music playback synced to AudioContext.currentTime
  if (audio.isMusicLoaded) {
    audio.playMusic();
  }

  started = true;
  prevCombo = 0;
  prevPhase = 'countdown';
  prevLevel = 0;
}

document.addEventListener('keydown', (e) => {
  if (e.repeat) return;

  if (!started) {
    if (e.code === 'KeyM') {
      mapModeEnabled = true;
    }
    if (e.code === 'KeyT') {
      mapModeEnabled = true;
      tapTrackerEnabled = true;
    }
    startGame();
    return;
  }

  const timeMs = audio.currentTimeMs;
  const snap = engine.getSnapshot(timeMs);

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
        audio.playGradeSound(postSnap.judgment.grade);
      }
    }
  }
});

function gameLoop(timestamp: number): void {
  const dt = lastTimestamp ? (timestamp - lastTimestamp) / 1000 : 0;
  lastTimestamp = timestamp;

  if (!started) {
    ctx.fillStyle = '#0a0a0a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.font = 'bold 48px monospace';
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Beat Buffer', canvas.width / 2, canvas.height / 2 - 40);
    ctx.font = '20px monospace';
    ctx.fillStyle = '#666';
    ctx.fillText('Press any key to start', canvas.width / 2, canvas.height / 2 + 20);
    ctx.font = '16px monospace';
    ctx.fillStyle = '#4bb7d8';
    ctx.fillText('Press M for map mode, or T for tap tracker mode', canvas.width / 2, canvas.height / 2 + 54);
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

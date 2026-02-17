import type { Grade } from '../types/beatmap';
import { SFX_FILES, type SfxName } from './sfx';

export class AudioManager {
  private _ctx: AudioContext | null = null;
  private _sfxBuffers: Map<SfxName, AudioBuffer> = new Map();
  private _musicStartTimeSec: number | null = null;
  private _musicStartOffsetSec: number = 0;

  get context(): AudioContext {
    if (!this._ctx) {
      this._ctx = new AudioContext();
    }
    return this._ctx;
  }

  /** Current time in milliseconds (high precision). */
  get currentTimeMs(): number {
    return this.context.currentTime * 1000;
  }

  /** Resume audio context (must be called from user gesture). */
  async resume(): Promise<void> {
    if (this.context.state === 'suspended') {
      await this.context.resume();
    }
  }

  /** Play a short click/tick at the given time (for metronome). */
  playClick(timeSeconds?: number): void {
    const ctx = this.context;
    const t = timeSeconds ?? ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 800;
    osc.type = 'square';
    gain.gain.setValueAtTime(0.3, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  /** Play a grade feedback sound. Uses SFX buffer if loaded, else oscillator.
   *  For perfect judgments, `perfectCombo` controls streak escalation effects. */
  playGradeSound(grade: Grade, perfectCombo: number = 0): void {
    if (this.hasSfx(grade as SfxName)) {
      this.playSfx(grade as SfxName);
    } else {
      this._playGradeOscillator(grade);
    }

    if (grade === 'perfect') {
      const streak = Math.max(1, perfectCombo || 1);
      this._playPerfectStreakLayer(streak);
    }
  }

  /** Original oscillator-based grade sound (fallback). */
  private _playGradeOscillator(grade: Grade): void {
    const ctx = this.context;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);

    const freqMap: Record<Grade, number> = {
      perfect: 1200,
      great: 1000,
      cool: 800,
      bad: 400,
      miss: 200,
    };

    osc.frequency.value = freqMap[grade] ?? 600;
    osc.type = grade === 'miss' ? 'sawtooth' : 'sine';
    gain.gain.setValueAtTime(0.2, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  private _playPerfectStreakLayer(streak: number): void {
    const ctx = this.context;
    const t = ctx.currentTime;

    if (streak < 2) return;

    if (streak === 2) {
      this._playTone(1480, t + 0.01, 0.12, 0.05, 'triangle');
      return;
    }

    if (streak === 3) {
      this._playTone(1320, t + 0.01, 0.1, 0.05, 'triangle');
      this._playTone(1760, t + 0.08, 0.13, 0.055, 'triangle');
      return;
    }

    if (streak === 4) {
      this._playTone(1100, t + 0.01, 0.11, 0.055, 'triangle');
      this._playTone(1480, t + 0.07, 0.12, 0.06, 'triangle');
      this._playTone(1980, t + 0.14, 0.16, 0.065, 'sine');
      return;
    }

    // x5+ banger layer
    const extra = Math.min(streak - 5, 5);
    const scale = 1 + extra * 0.08;

    this._playTone(220, t, 0.24, 0.13 * scale, 'sine');
    this._playTone(440, t + 0.01, 0.34, 0.09 * scale, 'square');
    this._playTone(554.37, t + 0.015, 0.36, 0.08 * scale, 'square');
    this._playTone(659.25, t + 0.02, 0.38, 0.08 * scale, 'square');
    this._playTone(1320, t + 0.02, 0.22, 0.08 * scale, 'triangle');
    this._playTone(1760, t + 0.08, 0.24, 0.07 * scale, 'triangle');

    // Layer existing SFX for extra impact when available.
    this._playSfxLayer('level-up', 0.85);
    this._playSfxLayer('round-start', 0.35);
  }

  private _playTone(
    frequency: number,
    startTime: number,
    durationSec: number,
    volume: number,
    type: OscillatorType,
  ): void {
    const ctx = this.context;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + durationSec);
    osc.start(startTime);
    osc.stop(startTime + durationSec);
  }

  private _playSfxLayer(name: SfxName, volume: number): void {
    const buffer = this._sfxBuffers.get(name);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    source.connect(gain);
    gain.connect(this.context.destination);
    gain.gain.value = Math.max(0, Math.min(1, volume));
    source.start();
  }

  /** Decode an ArrayBuffer and store it as a named SFX.
   *  Note: decodeAudioData() detaches (consumes) the ArrayBuffer — it cannot be reused after this call. */
  async loadSfx(name: SfxName, data: ArrayBuffer): Promise<void> {
    const buffer = await this.context.decodeAudioData(data);
    this._sfxBuffers.set(name, buffer);
  }

  /** Check if an SFX has been loaded. */
  hasSfx(name: SfxName): boolean {
    return this._sfxBuffers.has(name);
  }

  /** Fetch and decode all SFX files from the manifest. Failures are logged, not thrown. */
  async loadAllSfx(): Promise<void> {
    const entries = Object.entries(SFX_FILES) as [SfxName, string][];
    await Promise.all(
      entries.map(async ([name, path]) => {
        try {
          const response = await fetch(path);
          if (!response.ok) {
            console.warn(`SFX load failed: ${name} (${response.status})`);
            return;
          }
          const data = await response.arrayBuffer();
          await this.loadSfx(name, data);
        } catch (err) {
          console.warn(`SFX load error: ${name}`, err);
        }
      }),
    );
  }

  /** Play a pre-loaded SFX by name. No-op if not loaded. */
  playSfx(name: SfxName): void {
    const buffer = this._sfxBuffers.get(name);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.context.destination);
    source.start();
  }

  /** Play arrow input blip. Uses SFX buffer if loaded, else oscillator. */
  playArrowBlip(): void {
    if (this.hasSfx('arrow-blip')) {
      this.playSfx('arrow-blip');
      return;
    }
    this._playArrowBlipOscillator();
  }

  /** Original oscillator-based arrow blip (fallback). */
  private _playArrowBlipOscillator(): void {
    const ctx = this.context;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = 600;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.1, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    osc.start(t);
    osc.stop(t + 0.03);
  }

  /** Play wrong arrow sound. No-op if SFX not loaded. */
  playArrowWrong(): void { this.playSfx('arrow-wrong'); }

  /** Play combo break sound. No-op if SFX not loaded. */
  playComboBreak(): void { this.playSfx('combo-break'); }

  /** Play round start notification. No-op if SFX not loaded. */
  playRoundStart(): void { this.playSfx('round-start'); }

  /** Play game over sound. No-op if SFX not loaded. */
  playGameOver(): void { this.playSfx('game-over'); }

  /** Play level up sound. No-op if SFX not loaded. */
  playLevelUp(): void { this.playSfx('level-up'); }

  // ── Music ──────────────────────────────────────

  private _musicBuffer: AudioBuffer | null = null;
  private _musicSource: AudioBufferSourceNode | null = null;

  /** Whether a music track is loaded and ready to play. */
  get isMusicLoaded(): boolean {
    return this._musicBuffer !== null;
  }

  /** Current playback position in the loaded music track (seconds). Null if not currently playing. */
  get currentMusicTimeSec(): number | null {
    if (!this._musicSource || this._musicStartTimeSec === null) return null;
    const elapsed = this.context.currentTime - this._musicStartTimeSec;
    const position = this._musicStartOffsetSec + elapsed;
    if (!this._musicBuffer) return Math.max(0, position);
    return Math.max(0, Math.min(position, this._musicBuffer.duration));
  }

  /** Current playback position in milliseconds. Null if not currently playing. */
  get currentMusicTimeMs(): number | null {
    const sec = this.currentMusicTimeSec;
    return sec === null ? null : sec * 1000;
  }

  /** Load a music track from a URL/path. Stops any currently playing music first. */
  async loadMusic(url: string): Promise<void> {
    this.stopMusic();
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Music load failed: ${url} (${response.status})`);
    }
    const data = await response.arrayBuffer();
    this._musicBuffer = await this.context.decodeAudioData(data);
  }

  /**
   * Start music playback.
   * @param offsetSec — Seconds into the track to start from (default 0).
   */
  playMusic(offsetSec: number = 0): void {
    if (!this._musicBuffer) return;
    this.stopMusic();
    const source = this.context.createBufferSource();
    source.buffer = this._musicBuffer;
    source.connect(this.context.destination);
    source.onended = () => {
      this._musicSource = null;
      this._musicStartTimeSec = null;
      this._musicStartOffsetSec = 0;
    };
    source.start(this.context.currentTime, offsetSec);
    this._musicStartTimeSec = this.context.currentTime;
    this._musicStartOffsetSec = offsetSec;
    this._musicSource = source;
  }

  /** Stop music playback. */
  stopMusic(): void {
    if (this._musicSource) {
      try { this._musicSource.stop(); } catch { /* already stopped */ }
      this._musicSource = null;
    }
    this._musicStartTimeSec = null;
    this._musicStartOffsetSec = 0;
  }

  /** Stop playback and clear the currently loaded music buffer. */
  unloadMusic(): void {
    this.stopMusic();
    this._musicBuffer = null;
  }
}

import type { Grade } from '../types/beatmap';
import type { SfxName } from './sfx';

export class AudioManager {
  private _ctx: AudioContext | null = null;
  private _sfxBuffers: Map<string, AudioBuffer> = new Map();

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

  /** Play a higher-pitched sound for perfect hits, lower for misses, etc. */
  playGradeSound(grade: Grade): void {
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

  /** Decode an ArrayBuffer and store it as a named SFX. */
  async loadSfx(name: SfxName, data: ArrayBuffer): Promise<void> {
    const buffer = await this.context.decodeAudioData(data);
    this._sfxBuffers.set(name, buffer);
  }

  /** Check if an SFX has been loaded. */
  hasSfx(name: SfxName): boolean {
    return this._sfxBuffers.has(name);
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

  /** Play a short blip when player presses a correct arrow key. */
  playArrowBlip(): void {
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
}

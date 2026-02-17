/**
 * Generates placeholder WAV SFX files for development.
 * Run with: npx tsx scripts/generate-sfx.ts
 *
 * Each file is a short sine/sawtooth wave matching the original oscillator params.
 */
import { writeFileSync, mkdirSync } from 'fs';

const SAMPLE_RATE = 44100;

interface SfxDef {
  name: string;
  freq: number;
  duration: number;
  waveform: 'sine' | 'sawtooth' | 'square';
  gain: number;
}

const SFX_DEFS: SfxDef[] = [
  { name: 'arrow-blip', freq: 600, duration: 0.03, waveform: 'sine', gain: 0.1 },
  { name: 'arrow-wrong', freq: 300, duration: 0.1, waveform: 'sawtooth', gain: 0.2 },
  { name: 'perfect', freq: 1200, duration: 0.15, waveform: 'sine', gain: 0.2 },
  { name: 'great', freq: 1000, duration: 0.15, waveform: 'sine', gain: 0.2 },
  { name: 'cool', freq: 800, duration: 0.15, waveform: 'sine', gain: 0.2 },
  { name: 'bad', freq: 400, duration: 0.15, waveform: 'sine', gain: 0.2 },
  { name: 'miss', freq: 200, duration: 0.15, waveform: 'sawtooth', gain: 0.2 },
  { name: 'combo-break', freq: 150, duration: 0.3, waveform: 'sawtooth', gain: 0.25 },
  { name: 'round-start', freq: 900, duration: 0.08, waveform: 'sine', gain: 0.1 },
  { name: 'game-over', freq: 250, duration: 0.5, waveform: 'sawtooth', gain: 0.2 },
  { name: 'level-up', freq: 1400, duration: 0.2, waveform: 'sine', gain: 0.15 },
];

function generateSamples(def: SfxDef): Float32Array {
  const numSamples = Math.ceil(SAMPLE_RATE * def.duration);
  const samples = new Float32Array(numSamples);
  for (let i = 0; i < numSamples; i++) {
    const t = i / SAMPLE_RATE;
    const envelope = def.gain * Math.max(0, 1 - t / def.duration);
    let sample: number;
    if (def.waveform === 'sine') {
      sample = Math.sin(2 * Math.PI * def.freq * t);
    } else if (def.waveform === 'sawtooth') {
      sample = 2 * ((def.freq * t) % 1) - 1;
    } else {
      sample = Math.sin(2 * Math.PI * def.freq * t) >= 0 ? 1 : -1;
    }
    samples[i] = sample * envelope;
  }
  return samples;
}

function encodeWav(samples: Float32Array): Buffer {
  const numSamples = samples.length;
  const bytesPerSample = 2;
  const dataSize = numSamples * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // fmt chunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * bytesPerSample, 28);
  buffer.writeUInt16LE(bytesPerSample, 32);
  buffer.writeUInt16LE(16, 34);

  // data chunk
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    const int16 = Math.round(clamped * 32767);
    buffer.writeInt16LE(int16, 44 + i * bytesPerSample);
  }

  return buffer;
}

mkdirSync('public/sfx', { recursive: true });
for (const def of SFX_DEFS) {
  const samples = generateSamples(def);
  const wav = encodeWav(samples);
  const path = `public/sfx/${def.name}.wav`;
  writeFileSync(path, wav);
  console.log(`Generated ${path} (${wav.length} bytes, ${def.duration}s)`);
}
console.log('Done! All placeholder SFX generated.');

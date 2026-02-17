# Audio System Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace oscillator-based audio with sample-based SFX playback and add background music loading/playback synced to the game clock.

**Architecture:** Extend the existing `AudioManager` with two subsystems: (1) a pre-loaded SFX buffer map that replaces oscillator synthesis, and (2) a music loader/player that decodes and plays background tracks synced to `AudioContext.currentTime`. Both use `decodeAudioData()` for zero-latency playback. Oscillator methods remain as fallback when WAV files haven't loaded.

**Tech Stack:** Web Audio API (`AudioBuffer`, `AudioBufferSourceNode`, `decodeAudioData`), Vitest for testing with mocked `AudioContext`

**Design Doc:** `docs/plans/2026-02-17-audio-system-design.md`

---

## Task 1: SFX Type Definitions and Manifest

**Files:**
- Create: `src/audio/sfx.ts`
- Test: `src/audio/__tests__/sfx.test.ts`

**Step 1: Write the failing test**

```typescript
// src/audio/__tests__/sfx.test.ts
import { SFX_FILES, type SfxName } from '../sfx';

describe('SFX Manifest', () => {
  it('maps every SfxName to a file path', () => {
    const expectedNames: SfxName[] = [
      'arrow-blip', 'arrow-wrong',
      'perfect', 'great', 'cool', 'bad', 'miss',
      'combo-break', 'round-start', 'game-over', 'level-up',
    ];
    for (const name of expectedNames) {
      expect(SFX_FILES[name]).toMatch(/^\/sfx\/.+\.wav$/);
    }
  });

  it('has no extra entries beyond the defined SfxName union', () => {
    expect(Object.keys(SFX_FILES)).toHaveLength(11);
  });

  it('maps grade names to SfxName values', () => {
    // Grades from the game ('perfect', 'great', 'cool', 'bad', 'miss') are valid SfxName values
    const grades = ['perfect', 'great', 'cool', 'bad', 'miss'] as const;
    for (const grade of grades) {
      expect(SFX_FILES[grade]).toBeDefined();
    }
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/audio/__tests__/sfx.test.ts`
Expected: FAIL — module `../sfx` does not exist

**Step 3: Write minimal implementation**

```typescript
// src/audio/sfx.ts

export type SfxName =
  | 'arrow-blip'
  | 'arrow-wrong'
  | 'perfect'
  | 'great'
  | 'cool'
  | 'bad'
  | 'miss'
  | 'combo-break'
  | 'round-start'
  | 'game-over'
  | 'level-up';

export const SFX_FILES: Record<SfxName, string> = {
  'arrow-blip': '/sfx/arrow-blip.wav',
  'arrow-wrong': '/sfx/arrow-wrong.wav',
  'perfect': '/sfx/perfect.wav',
  'great': '/sfx/great.wav',
  'cool': '/sfx/cool.wav',
  'bad': '/sfx/bad.wav',
  'miss': '/sfx/miss.wav',
  'combo-break': '/sfx/combo-break.wav',
  'round-start': '/sfx/round-start.wav',
  'game-over': '/sfx/game-over.wav',
  'level-up': '/sfx/level-up.wav',
};
```

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/audio/__tests__/sfx.test.ts`
Expected: PASS (all 3 tests)

**Step 5: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 6: Commit**

```bash
git add src/audio/sfx.ts src/audio/__tests__/sfx.test.ts
git commit -m "feat(audio): add SFX type definitions and manifest"
```

---

## Task 2: AudioManager — SFX Buffer Storage and Playback

**Files:**
- Modify: `src/audio/AudioManager.ts`
- Create: `src/audio/__tests__/AudioManager.test.ts`

This task adds the buffer `Map`, a `playSfx()` method, and `loadSfx()` for loading a single buffer. The existing oscillator methods remain untouched for now.

**Step 1: Write the failing tests**

```typescript
// src/audio/__tests__/AudioManager.test.ts
import { AudioManager } from '../AudioManager';

// Mock AudioContext and related APIs
function createMockAudioContext() {
  const mockGainNode = {
    gain: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
  };
  const mockSourceNode = {
    buffer: null as AudioBuffer | null,
    connect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
  };
  const mockBuffer = {
    duration: 0.1,
    length: 4410,
    numberOfChannels: 1,
    sampleRate: 44100,
    getChannelData: vi.fn(() => new Float32Array(4410)),
    copyFromChannel: vi.fn(),
    copyToChannel: vi.fn(),
  } as AudioBuffer;

  const ctx = {
    state: 'running',
    currentTime: 1.0,
    destination: {},
    resume: vi.fn().mockResolvedValue(undefined),
    createBufferSource: vi.fn(() => mockSourceNode),
    createGain: vi.fn(() => mockGainNode),
    createOscillator: vi.fn(() => ({
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn(),
      frequency: { value: 0 },
      type: 'sine',
    })),
    decodeAudioData: vi.fn().mockResolvedValue(mockBuffer),
  } as unknown as AudioContext;

  return { ctx, mockBuffer, mockSourceNode, mockGainNode };
}

describe('AudioManager SFX', () => {
  let audio: AudioManager;
  let mock: ReturnType<typeof createMockAudioContext>;

  beforeEach(() => {
    mock = createMockAudioContext();
    audio = new AudioManager();
    // Inject mock context
    audio['_ctx'] = mock.ctx;
  });

  describe('loadSfx', () => {
    it('decodes array buffer and stores it by name', async () => {
      const fakeData = new ArrayBuffer(100);
      await audio.loadSfx('perfect', fakeData);
      expect(mock.ctx.decodeAudioData).toHaveBeenCalledWith(fakeData);
      expect(audio.hasSfx('perfect')).toBe(true);
    });

    it('reports false for unloaded SFX', () => {
      expect(audio.hasSfx('perfect')).toBe(false);
    });
  });

  describe('playSfx', () => {
    it('creates buffer source and plays loaded SFX', async () => {
      const fakeData = new ArrayBuffer(100);
      await audio.loadSfx('perfect', fakeData);
      audio.playSfx('perfect');

      expect(mock.ctx.createBufferSource).toHaveBeenCalled();
      expect(mock.mockSourceNode.buffer).toBe(mock.mockBuffer);
      expect(mock.mockSourceNode.connect).toHaveBeenCalledWith(mock.ctx.destination);
      expect(mock.mockSourceNode.start).toHaveBeenCalled();
    });

    it('does nothing silently for unloaded SFX', () => {
      // Should not throw
      audio.playSfx('perfect');
      expect(mock.ctx.createBufferSource).not.toHaveBeenCalled();
    });
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/audio/__tests__/AudioManager.test.ts`
Expected: FAIL — `loadSfx`, `hasSfx`, `playSfx` do not exist on `AudioManager`

**Step 3: Write minimal implementation**

Add to `src/audio/AudioManager.ts`:

```typescript
// Add import at top
import type { SfxName } from './sfx';

// Add to class body:
  private _sfxBuffers: Map<string, AudioBuffer> = new Map();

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
```

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/audio/__tests__/AudioManager.test.ts`
Expected: PASS (all 4 tests)

**Step 5: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 6: Commit**

```bash
git add src/audio/AudioManager.ts src/audio/__tests__/AudioManager.test.ts
git commit -m "feat(audio): add SFX buffer loading and playback to AudioManager"
```

---

## Task 3: AudioManager — Bulk SFX Loading

**Files:**
- Modify: `src/audio/AudioManager.ts`
- Modify: `src/audio/__tests__/AudioManager.test.ts`

Adds `loadAllSfx()` that fetches all SFX files from the manifest and decodes them.

**Step 1: Write the failing test**

Add to `src/audio/__tests__/AudioManager.test.ts`:

```typescript
describe('loadAllSfx', () => {
  it('fetches and decodes all SFX from manifest', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(100)),
    });
    vi.stubGlobal('fetch', fakeFetch);

    await audio.loadAllSfx();

    // Should have fetched all 11 SFX files
    expect(fakeFetch).toHaveBeenCalledTimes(11);
    expect(audio.hasSfx('perfect')).toBe(true);
    expect(audio.hasSfx('miss')).toBe(true);
    expect(audio.hasSfx('arrow-blip')).toBe(true);

    vi.unstubAllGlobals();
  });

  it('continues loading if one file fails', async () => {
    let callCount = 0;
    const fakeFetch = vi.fn().mockImplementation(() => {
      callCount++;
      if (callCount === 1) return Promise.resolve({ ok: false, status: 404 });
      return Promise.resolve({
        ok: true,
        arrayBuffer: () => Promise.resolve(new ArrayBuffer(100)),
      });
    });
    vi.stubGlobal('fetch', fakeFetch);

    await audio.loadAllSfx();

    // 10 out of 11 should have loaded (one failed)
    const loadedCount = Object.keys(
      Object.fromEntries([...audio['_sfxBuffers']])
    ).length;
    expect(loadedCount).toBe(10);

    vi.unstubAllGlobals();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/audio/__tests__/AudioManager.test.ts`
Expected: FAIL — `loadAllSfx` does not exist

**Step 3: Write minimal implementation**

Add to `src/audio/AudioManager.ts`:

```typescript
// Add import at top
import { SFX_FILES } from './sfx';
// (SfxName import should already exist from Task 2)

// Add to class body:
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
```

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/audio/__tests__/AudioManager.test.ts`
Expected: PASS (all 6 tests)

**Step 5: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 6: Commit**

```bash
git add src/audio/AudioManager.ts src/audio/__tests__/AudioManager.test.ts
git commit -m "feat(audio): add bulk SFX loading from manifest"
```

---

## Task 4: Replace Oscillator Methods with SFX Playback

**Files:**
- Modify: `src/audio/AudioManager.ts`
- Modify: `src/audio/__tests__/AudioManager.test.ts`

Modify `playGradeSound()` and `playArrowBlip()` to use `playSfx()` when buffers are loaded, falling back to oscillator synthesis when not. Also add `playArrowWrong()`, `playComboBreak()`, `playRoundStart()`, `playGameOver()`, `playLevelUp()`. Keep `playClick()` as-is (metronome always uses oscillator).

**Step 1: Write the failing tests**

Add to `src/audio/__tests__/AudioManager.test.ts`:

```typescript
describe('grade sound routing', () => {
  it('uses SFX buffer when loaded', async () => {
    const fakeData = new ArrayBuffer(100);
    await audio.loadSfx('perfect', fakeData);

    audio.playGradeSound('perfect');

    // Should use buffer source, not oscillator
    expect(mock.ctx.createBufferSource).toHaveBeenCalled();
    expect(mock.ctx.createOscillator).not.toHaveBeenCalled();
  });

  it('falls back to oscillator when SFX not loaded', () => {
    audio.playGradeSound('perfect');

    expect(mock.ctx.createBufferSource).not.toHaveBeenCalled();
    expect(mock.ctx.createOscillator).toHaveBeenCalled();
  });
});

describe('arrow blip routing', () => {
  it('uses SFX buffer when loaded', async () => {
    const fakeData = new ArrayBuffer(100);
    await audio.loadSfx('arrow-blip', fakeData);

    audio.playArrowBlip();

    expect(mock.ctx.createBufferSource).toHaveBeenCalled();
    expect(mock.ctx.createOscillator).not.toHaveBeenCalled();
  });

  it('falls back to oscillator when SFX not loaded', () => {
    audio.playArrowBlip();

    expect(mock.ctx.createBufferSource).not.toHaveBeenCalled();
    expect(mock.ctx.createOscillator).toHaveBeenCalled();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/audio/__tests__/AudioManager.test.ts`
Expected: FAIL — `playGradeSound` still always uses oscillator

**Step 3: Modify implementation**

Update the `playGradeSound` method in `src/audio/AudioManager.ts`:

```typescript
  /** Play a grade feedback sound. Uses SFX buffer if loaded, else oscillator. */
  playGradeSound(grade: Grade): void {
    if (this.hasSfx(grade as SfxName)) {
      this.playSfx(grade as SfxName);
      return;
    }
    this._playGradeOscillator(grade);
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
```

Update `playArrowBlip`:

```typescript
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
```

Add convenience methods for the new SFX (no oscillator fallback needed — they're new sounds):

```typescript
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
```

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/audio/__tests__/AudioManager.test.ts`
Expected: PASS (all tests)

**Step 5: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 6: Commit**

```bash
git add src/audio/AudioManager.ts src/audio/__tests__/AudioManager.test.ts
git commit -m "feat(audio): route grade/arrow sounds through SFX buffers with oscillator fallback"
```

---

## Task 5: Generate Placeholder SFX WAV Files

**Files:**
- Create: `scripts/generate-sfx.ts`
- Create: `public/sfx/` directory with 11 WAV files

This task creates a Node.js script that programmatically generates WAV files matching the current oscillator frequencies. These are development placeholders — the user will replace them with real AyoDance-style sounds later.

**Step 1: Create the generator script**

```typescript
// scripts/generate-sfx.ts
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
  duration: number; // seconds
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
    const envelope = def.gain * Math.max(0, 1 - t / def.duration); // linear fade
    let sample: number;
    if (def.waveform === 'sine') {
      sample = Math.sin(2 * Math.PI * def.freq * t);
    } else if (def.waveform === 'sawtooth') {
      sample = 2 * ((def.freq * t) % 1) - 1;
    } else {
      // square
      sample = Math.sin(2 * Math.PI * def.freq * t) >= 0 ? 1 : -1;
    }
    samples[i] = sample * envelope;
  }
  return samples;
}

function encodeWav(samples: Float32Array): Buffer {
  const numSamples = samples.length;
  const bytesPerSample = 2; // 16-bit
  const dataSize = numSamples * bytesPerSample;
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);

  // fmt chunk
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);        // chunk size
  buffer.writeUInt16LE(1, 20);         // PCM format
  buffer.writeUInt16LE(1, 22);         // mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * bytesPerSample, 28); // byte rate
  buffer.writeUInt16LE(bytesPerSample, 32); // block align
  buffer.writeUInt16LE(16, 34);        // bits per sample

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

// Generate all SFX
mkdirSync('public/sfx', { recursive: true });
for (const def of SFX_DEFS) {
  const samples = generateSamples(def);
  const wav = encodeWav(samples);
  const path = `public/sfx/${def.name}.wav`;
  writeFileSync(path, wav);
  console.log(`Generated ${path} (${wav.length} bytes, ${def.duration}s)`);
}
console.log('Done! All placeholder SFX generated.');
```

**Step 2: Install tsx (TypeScript runner for Node) and run the script**

Run:
```bash
npm install -D tsx
npx tsx scripts/generate-sfx.ts
```

Expected: 11 WAV files created in `public/sfx/`, each a few KB.

**Step 3: Verify the files exist**

Run: `ls -la public/sfx/`
Expected: 11 `.wav` files (arrow-blip.wav, arrow-wrong.wav, perfect.wav, great.wav, cool.wav, bad.wav, miss.wav, combo-break.wav, round-start.wav, game-over.wav, level-up.wav)

**Step 4: Commit**

```bash
git add scripts/generate-sfx.ts public/sfx/ package.json package-lock.json
git commit -m "feat(audio): add placeholder SFX WAV files and generator script"
```

---

## Task 6: Wire SFX Loading into Game Startup

**Files:**
- Modify: `src/main.ts`

Wire `loadAllSfx()` into the startup flow so SFX buffers are ready before gameplay begins.

**Step 1: Modify main.ts to load SFX**

In `src/main.ts`, update the `startGame()` function:

```typescript
async function startGame(): Promise<void> {
  await audio.resume();
  await audio.loadAllSfx();
  engine = new GameEngine(TEST_BEATMAP);
  engine.start(audio.currentTimeMs);
  started = true;
}
```

**Note:** `loadAllSfx()` is called once per game start. It's idempotent — calling it again just re-decodes the same files. On the first call it populates the buffer map. If SFX are already loaded from a previous game, the `fetch` calls hit the browser cache and complete instantly.

**Step 2: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 3: Manual test**

Run: `npm run dev`
Open `http://localhost:5173` in browser. Press any key to start. Play through a few rounds. Verify:
- Arrow key presses produce sounds (from WAV files now, should sound slightly different from oscillators)
- Spacebar produces grade feedback sounds
- No console errors about failed SFX loads

**Step 4: Commit**

```bash
git add src/main.ts
git commit -m "feat(audio): load SFX buffers on game startup"
```

---

## Task 7: Wire New SFX Events into main.ts

**Files:**
- Modify: `src/main.ts`

Now that AudioManager has `playArrowWrong()`, `playComboBreak()`, `playRoundStart()`, `playGameOver()`, and `playLevelUp()`, trigger them at the right moments.

**Step 1: Add wrong-arrow, combo-break, and game-over triggers**

In the `keydown` handler in `src/main.ts`, add wrong arrow sound:

```typescript
// Inside the arrow direction handling block, after the correct check:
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
      // Reset happened = wrong arrow
      audio.playArrowWrong();
    }
  }
  return;
}
```

In the game loop, add combo break, round start, game over, and level up detection. This requires tracking previous state. Add tracking variables near the top of `main.ts`:

```typescript
let prevCombo = 0;
let prevPhase: string = 'countdown';
let prevLevel = 0;
```

In the game loop's `else` branch (when `started` is true), after getting the snapshot:

```typescript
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
}
if (snap.level > prevLevel && prevLevel > 0) {
  audio.playLevelUp();
}
prevCombo = snap.combo;
prevPhase = snap.phase;
prevLevel = snap.level;

renderer.draw(ctx, snap, dt);
```

**Step 2: Reset tracking vars on game start**

In `startGame()`, after `started = true`:

```typescript
prevCombo = 0;
prevPhase = 'countdown';
prevLevel = 0;
```

**Step 3: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 4: Manual test**

Run: `npm run dev`. Play through multiple rounds and verify:
- Wrong arrow input produces a buzz sound
- Combo break plays when combo drops from >0 to 0
- New round start plays a notification blip
- Level up plays when difficulty increases
- Game over plays its sound

**Step 5: Commit**

```bash
git add src/main.ts
git commit -m "feat(audio): wire up wrong-arrow, combo-break, round-start, game-over, level-up SFX triggers"
```

---

## Task 8: AudioManager — Music Loading and Playback

**Files:**
- Modify: `src/audio/AudioManager.ts`
- Modify: `src/audio/__tests__/AudioManager.test.ts`

Add methods to load a music track from a URL/path, play it synced to the game clock, and stop it.

**Step 1: Write the failing tests**

Add to `src/audio/__tests__/AudioManager.test.ts`:

```typescript
describe('Music', () => {
  it('loads music from a URL', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(1000)),
    });
    vi.stubGlobal('fetch', fakeFetch);

    await audio.loadMusic('/music/song.mp3');

    expect(fakeFetch).toHaveBeenCalledWith('/music/song.mp3');
    expect(mock.ctx.decodeAudioData).toHaveBeenCalled();
    expect(audio.isMusicLoaded).toBe(true);

    vi.unstubAllGlobals();
  });

  it('reports not loaded when no music loaded', () => {
    expect(audio.isMusicLoaded).toBe(false);
  });

  it('plays music through buffer source', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(1000)),
    });
    vi.stubGlobal('fetch', fakeFetch);
    await audio.loadMusic('/music/song.mp3');

    audio.playMusic();

    expect(mock.ctx.createBufferSource).toHaveBeenCalled();
    expect(mock.mockSourceNode.connect).toHaveBeenCalledWith(mock.ctx.destination);
    expect(mock.mockSourceNode.start).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('stops music when stopMusic is called', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(1000)),
    });
    vi.stubGlobal('fetch', fakeFetch);
    await audio.loadMusic('/music/song.mp3');
    audio.playMusic();
    audio.stopMusic();

    expect(mock.mockSourceNode.stop).toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it('does not throw if stopMusic called when not playing', () => {
    expect(() => audio.stopMusic()).not.toThrow();
  });

  it('starts music with a time offset for startOffset sync', async () => {
    const fakeFetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(1000)),
    });
    vi.stubGlobal('fetch', fakeFetch);
    await audio.loadMusic('/music/song.mp3');

    // Start offset of 2 seconds = music starts at time 0 but beat 0 is at 2s
    // When called with startOffsetSec, playback starts at AudioContext.currentTime
    // but the beat timeline is delayed by startOffsetSec
    audio.playMusic(0);

    expect(mock.mockSourceNode.start).toHaveBeenCalledWith(mock.ctx.currentTime, 0);

    vi.unstubAllGlobals();
  });
});
```

**Step 2: Run test to verify it fails**

Run: `npx vitest run src/audio/__tests__/AudioManager.test.ts`
Expected: FAIL — `loadMusic`, `isMusicLoaded`, `playMusic`, `stopMusic` do not exist

**Step 3: Write minimal implementation**

Add to `src/audio/AudioManager.ts`:

```typescript
  private _musicBuffer: AudioBuffer | null = null;
  private _musicSource: AudioBufferSourceNode | null = null;

  /** Whether a music track is loaded and ready to play. */
  get isMusicLoaded(): boolean {
    return this._musicBuffer !== null;
  }

  /** Load a music track from a URL/path. */
  async loadMusic(url: string): Promise<void> {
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
    source.start(this.context.currentTime, offsetSec);
    this._musicSource = source;
  }

  /** Stop music playback. */
  stopMusic(): void {
    if (this._musicSource) {
      try { this._musicSource.stop(); } catch { /* already stopped */ }
      this._musicSource = null;
    }
  }
```

**Step 4: Run test to verify it passes**

Run: `npx vitest run src/audio/__tests__/AudioManager.test.ts`
Expected: PASS (all tests)

**Step 5: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 6: Commit**

```bash
git add src/audio/AudioManager.ts src/audio/__tests__/AudioManager.test.ts
git commit -m "feat(audio): add music loading and playback to AudioManager"
```

---

## Task 9: Wire Music Playback into Game Flow

**Files:**
- Modify: `src/main.ts`

Load music from the beatmap's `audioSrc` and play it synced with the game start.

**Step 1: Update startGame to load and play music**

In `src/main.ts`, modify `startGame()`:

```typescript
async function startGame(): Promise<void> {
  await audio.resume();
  await audio.loadAllSfx();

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

  // Start music playback — synced to AudioContext.currentTime
  if (audio.isMusicLoaded) {
    audio.playMusic();
  }

  started = true;
  prevCombo = 0;
  prevPhase = 'countdown';
  prevLevel = 0;
}
```

**Note on sync:** Both the `TimingEngine` (via `engine.start(audio.currentTimeMs)`) and the music (via `audio.playMusic()`) start at the same `AudioContext.currentTime`. The beatmap's `startOffset` is already handled by `TimingEngine` — it delays beat 0 by `startOffset` ms after the engine starts. The music begins immediately, and the gameplay catches up after the offset period.

Also, stop music when game ends. In the game loop, after the game-over detection:

```typescript
if (snap.phase === 'game_over' && prevPhase !== 'game_over') {
  audio.playGameOver();
  // Music fades out or stops on game over — stop for now
  audio.stopMusic();
}
```

**Step 2: Verify build**

Run: `npx tsc --noEmit`
Expected: No errors

**Step 3: Manual test with metronome (no audioSrc)**

Run: `npm run dev`
Verify: Game still works with `TEST_BEATMAP` (which has `audioSrc: ''`). No music loads, metronome still plays, no errors.

**Step 4: Commit**

```bash
git add src/main.ts
git commit -m "feat(audio): wire music loading and playback into game startup"
```

---

## Task 10: Test with Real Audio File

**Files:**
- Modify: `src/data/testBeatmap.ts` (temporarily, for testing)
- Create: Place a test MP3 file at a web-accessible path

This is a manual integration test to verify end-to-end audio playback.

**Step 1: Get a test audio file**

Download the user's chosen test song as MP3 and place it in the project:

```bash
mkdir -p public/music
# Place your test MP3 file as public/music/test-song.mp3
```

**Step 2: Update the test beatmap to reference it**

Temporarily modify `src/data/testBeatmap.ts`:

```typescript
export const TEST_BEATMAP: Beatmap = {
  title: 'Test Song',
  audioSrc: '/music/test-song.mp3',  // was ''
  startOffset: 0,  // adjust based on the song's intro
  // ... rest stays the same
};
```

**Step 3: Run and verify**

Run: `npm run dev`
Open `http://localhost:5173`. Press any key to start.

Verify:
- [ ] Music begins playing on game start
- [ ] Arrow sequences appear and are timed to the music (adjust `startOffset` if needed)
- [ ] SFX play on top of the music (arrow blips, grade sounds)
- [ ] Music stops on game over
- [ ] Restarting the game restarts the music

**Step 4: Adjust startOffset as needed**

If arrows appear too early or too late relative to the music, adjust `startOffset` in `testBeatmap.ts`. The `startOffset` value is in milliseconds — positive values delay beat 0 (the music plays that many ms before the first round starts).

**Step 5: Revert testBeatmap if keeping metronome as default**

If you want the default test beatmap to stay as metronome mode, revert the `audioSrc` change. Otherwise keep it pointing to the test song.

**Step 6: Run all tests and build check**

Run:
```bash
npm test
npx tsc --noEmit
```

Expected: All tests pass, build clean.

**Step 7: Commit**

```bash
git add -A
git commit -m "feat(audio): complete audio system with SFX and music playback"
```

---

## Summary

| Task | What it does | Type |
|------|-------------|------|
| 1 | SFX type definitions & manifest | Pure data (TDD) |
| 2 | AudioManager buffer storage & playSfx | Core feature (TDD) |
| 3 | Bulk SFX loading (loadAllSfx) | Feature (TDD) |
| 4 | Replace oscillator with SFX + fallback | Refactor (TDD) |
| 5 | Generate placeholder WAV files | Tooling |
| 6 | Wire SFX loading into startup | Integration |
| 7 | Wire new SFX event triggers | Integration |
| 8 | Music loading & playback | Core feature (TDD) |
| 9 | Wire music into game flow | Integration |
| 10 | Manual test with real audio | Verification |

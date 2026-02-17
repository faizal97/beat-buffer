import { AudioManager } from '../AudioManager';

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
      audio.playSfx('perfect');
      expect(mock.ctx.createBufferSource).not.toHaveBeenCalled();
    });
  });

  describe('loadAllSfx', () => {
    it('fetches and decodes all SFX from manifest', async () => {
      const fakeFetch = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(100)),
      });
      vi.stubGlobal('fetch', fakeFetch);

      await audio.loadAllSfx();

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

      const loadedCount = audio['_sfxBuffers'].size;
      expect(loadedCount).toBe(10);

      vi.unstubAllGlobals();
    });
  });

  describe('grade sound routing', () => {
    it('uses SFX buffer when loaded', async () => {
      const fakeData = new ArrayBuffer(100);
      await audio.loadSfx('perfect', fakeData);

      audio.playGradeSound('perfect');

      expect(mock.ctx.createBufferSource).toHaveBeenCalled();
      expect(mock.ctx.createOscillator).not.toHaveBeenCalled();
    });

    it('falls back to oscillator when SFX not loaded', () => {
      audio.playGradeSound('perfect');

      expect(mock.ctx.createBufferSource).not.toHaveBeenCalled();
      expect(mock.ctx.createOscillator).toHaveBeenCalled();
    });

    it('adds escalation layer for perfect streak x2+', async () => {
      const fakeData = new ArrayBuffer(100);
      await audio.loadSfx('perfect', fakeData);

      audio.playGradeSound('perfect', 2);

      // Base perfect SFX + synth accent layer
      expect(mock.ctx.createBufferSource).toHaveBeenCalled();
      expect(mock.ctx.createOscillator).toHaveBeenCalled();
    });

    it('uses banger stack at perfect streak x5+', async () => {
      const fakeData = new ArrayBuffer(100);
      await audio.loadSfx('perfect', fakeData);
      await audio.loadSfx('level-up', fakeData);
      await audio.loadSfx('round-start', fakeData);

      audio.playGradeSound('perfect', 5);

      // Base perfect + level-up + round-start layers.
      expect(mock.ctx.createBufferSource).toHaveBeenCalledTimes(3);
      // Banger synth chord/stack should also fire.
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

    it('starts music with a time offset', async () => {
      const fakeFetch = vi.fn().mockResolvedValue({
        ok: true,
        arrayBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(1000)),
      });
      vi.stubGlobal('fetch', fakeFetch);
      await audio.loadMusic('/music/song.mp3');

      audio.playMusic(0);

      expect(mock.mockSourceNode.start).toHaveBeenCalledWith(mock.ctx.currentTime, 0);

      vi.unstubAllGlobals();
    });
  });
});

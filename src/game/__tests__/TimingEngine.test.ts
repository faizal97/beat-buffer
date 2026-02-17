import { describe, it, expect, beforeEach } from 'vitest';
import { TimingEngine } from '../TimingEngine';

describe('TimingEngine', () => {
  let engine: TimingEngine;

  beforeEach(() => {
    engine = new TimingEngine(120); // 120 BPM
  });

  it('calculates beat duration from BPM', () => {
    // 120 BPM = 0.5s per beat = 500ms
    expect(engine.beatDurationMs).toBe(500);
    expect(engine.beatDurationSec).toBeCloseTo(0.5);
  });

  it('converts beat number to time offset', () => {
    // Beat 0 = 0ms, Beat 1 = 500ms, Beat 4 = 2000ms
    expect(engine.beatToMs(0)).toBe(0);
    expect(engine.beatToMs(1)).toBe(500);
    expect(engine.beatToMs(4)).toBe(2000);
  });

  it('converts time to current beat', () => {
    expect(engine.msToBeat(0)).toBe(0);
    expect(engine.msToBeat(500)).toBe(1);
    expect(engine.msToBeat(1000)).toBe(2);
    expect(engine.msToBeat(750)).toBe(1.5);
  });

  it('updates BPM dynamically', () => {
    engine.setBpm(60); // 60 BPM = 1000ms per beat
    expect(engine.beatDurationMs).toBe(1000);
    expect(engine.beatToMs(1)).toBe(1000);
  });

  it('calculates current beat from elapsed time', () => {
    engine.start(10000); // started at 10s (audioContext time in ms)
    expect(engine.getCurrentBeat(10000)).toBe(0);
    expect(engine.getCurrentBeat(10500)).toBe(1);
    expect(engine.getCurrentBeat(11000)).toBe(2);
    expect(engine.getCurrentBeat(10250)).toBe(0.5);
  });

  it('handles start offset', () => {
    engine = new TimingEngine(120, 200); // 200ms offset before first beat
    engine.start(10000);
    // At 10200ms, beat 0 starts
    expect(engine.getCurrentBeat(10000)).toBe(-0.4); // before beat 0
    expect(engine.getCurrentBeat(10200)).toBeCloseTo(0);
    expect(engine.getCurrentBeat(10700)).toBeCloseTo(1);
  });

  it('rebases elapsed time on mid-song BPM change', () => {
    engine.start(0);
    // At 2500ms we're at beat 5 (120 BPM, 500ms/beat)
    expect(engine.getCurrentBeat(2500)).toBe(5);
    // Change to 60 BPM at 2500ms — beat should still be 5
    engine.setBpm(60, 2500);
    expect(engine.getCurrentBeat(2500)).toBeCloseTo(5);
    // At new BPM (1000ms/beat), 1 second later = beat 6
    expect(engine.getCurrentBeat(3500)).toBeCloseTo(6);
  });

  it('reports whether started', () => {
    expect(engine.isRunning).toBe(false);
    engine.start(0);
    expect(engine.isRunning).toBe(true);
  });
});

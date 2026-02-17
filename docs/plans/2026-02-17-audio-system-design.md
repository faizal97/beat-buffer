# Audio System Design

## Overview

Add real audio to Beat Buffer: background music from player-provided files in beatmap folders, and polished sound effects bundled with the game. Replaces the current oscillator-based synthesis with sample-based playback while keeping the same `AudioContext.currentTime` clock for synchronization.

## Audio Formats

- **Background music:** MP3 (primary), OGG Vorbis (secondary) — player-provided, lives in beatmap folders
- **Sound effects:** WAV — bundled with the game in `public/sfx/`. WAV has zero encoder padding, critical for rhythm game timing precision (MP3 adds ~20-50ms of silence at file start)

## Beatmap Folder Structure

```
~/.beatbuffer/beatmaps/              # Tauri app_data_dir()/beatmaps
  song-folder/                       # One folder per beatmap
    beatmap.json                     # Beatmap definition (audioSrc: "audio.mp3")
    audio.mp3                        # Background music track
    cover.jpg                        # (optional) Album art for song select
```

### audioSrc Resolution

The `audioSrc` field in `beatmap.json` is resolved as follows:
- `""` (empty) → metronome mode, no music (already implemented)
- `"audio.mp3"` → relative to the beatmap folder
- Path resolved by Tauri's filesystem API

### Timing

- `startOffset` (already in Beatmap type) defines the delay in ms between music start and beat 0 of the timeline
- Inter-round and inter-iteration gaps are controlled by beat spacing in the timeline (no new fields needed)

## Sound Effects Catalog

All files live in `public/sfx/` and ship with the game.

| File | Trigger | Description |
|------|---------|-------------|
| `arrow-blip.wav` | Correct arrow key press | Quick tap feedback |
| `arrow-wrong.wav` | Wrong arrow key press | Error buzz |
| `perfect.wav` | Perfect timing grade | High-pitched success chime |
| `great.wav` | Great timing grade | Slightly lower success sound |
| `cool.wav` | Cool timing grade | Neutral feedback |
| `bad.wav` | Bad timing grade | Low dull sound |
| `miss.wav` | Timeout miss | Failure/stumble sound |
| `combo-break.wav` | Combo resets to 0 | Distinct break sound |
| `round-start.wav` | New arrow sequence appears | Subtle notification |
| `game-over.wav` | HP reaches 0 | Game over jingle |
| `level-up.wav` | Difficulty increases | Level transition sound |

**Style:** AyoDance-faithful. Source from sfxr.me or freesound.org (CC0/CC-BY for open source compatibility).

## AudioManager Architecture

### SFX Subsystem

1. On initialization, fetch all WAV files from `public/sfx/`
2. Decode each via `AudioContext.decodeAudioData()` into `AudioBuffer`
3. Store in `Map<string, AudioBuffer>` keyed by sound name
4. To play: create `AudioBufferSourceNode` → connect to destination → `.start()`
5. Replaces current oscillator-based `playClick()`, `playGradeSound()`, `playArrowBlip()`

### Music Subsystem

1. When beatmap is selected, read `audioSrc` from beatmap JSON
2. Resolve path relative to beatmap folder
3. Fetch audio file via Tauri filesystem API
4. Decode into `AudioBuffer` via `decodeAudioData()`
5. On game start: create `AudioBufferSourceNode`, schedule playback at precise `AudioContext.currentTime`
6. `TimingEngine` beat 0 begins at `AudioContext.currentTime + (startOffset / 1000)`

### Synchronization

Music and gameplay share the same `AudioContext.currentTime` hardware clock. No additional sync mechanism needed — this is inherent to the Web Audio API architecture.

## Development Setup

- Download a test song as MP3 (e.g., from YouTube for personal use)
- Create `~/.beatbuffer/beatmaps/test-song/` with `beatmap.json` + `audio.mp3`
- Generate placeholder WAV SFX using sfxr.me, or keep oscillator synthesis as initial v1
- Existing test beatmap continues to work in metronome mode (`audioSrc: ""`)

## Non-Goals

- No URL-based streaming (can be added later)
- No base64-embedded audio in beatmap JSON
- No audio editing or visualization tools
- No FLAC or lossless format support (unnecessary for rhythm game use case)

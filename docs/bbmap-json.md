# Beat Buffer `.bbmap` JSON Format

This file explains how to create a beatmap JSON file that Beat Buffer can import.

## 1) File extension and import

- Recommended names: `my-song.bbmap.json`, `my-song.bbmap`, or `my-song.json`
- Import from the app menu: `Main Menu -> Export/Import -> Import Beatmap`

## 2) Top-level shape

Your JSON can be either:

1. A raw beatmap object (most common for `.bbmap` files), or
2. A packaged object (`format` + `version` + `beatmap`)

For manual authoring, use the raw beatmap object:

```json
{
  "title": "My Beatmap",
  "audioSrc": "",
  "startOffset": 0,
  "lockToEventBeats": false,
  "usePreBeatAnchor": true,
  "defaultConfig": {
    "bpm": 120,
    "perfectWindowMs": 20,
    "greatWindowMs": 50,
    "coolWindowMs": 100,
    "badWindowMs": 150,
    "perfectZonePosition": 0.85,
    "perfectCenterOffsetMs": 0,
    "timingBarSpeed": 1,
    "beatsToInput": 4,
    "directions": ["up", "down", "left", "right"],
    "missSkipsNext": true
  },
  "timeline": [
    {
      "type": "marker",
      "beat": 0,
      "label": "intro"
    },
    {
      "type": "round",
      "beat": 4,
      "arrowCount": 2,
      "allowedDirections": ["left", "right"],
      "label": "warmup"
    },
    {
      "type": "config",
      "beat": 16,
      "changes": {
        "bpm": 128,
        "timingBarSpeed": 1.15
      }
    },
    {
      "type": "rest",
      "beat": 24,
      "beats": 4
    }
  ]
}
```

## 3) Required fields

- `title`: non-empty string
- `audioSrc`: string (can be `""` for silent/no bundled audio)
- `startOffset`: finite number (milliseconds)
- `defaultConfig`: object with all required config fields
- `timeline`: array of events

`lockToEventBeats` and `usePreBeatAnchor` are optional booleans.

## 4) `defaultConfig` rules

Required keys:

- `bpm` > 0
- `perfectWindowMs` >= 0
- `greatWindowMs` >= 0
- `coolWindowMs` >= 0
- `badWindowMs` >= 0
- `perfectZonePosition` > 0 and <= 1
- `perfectCenterOffsetMs` finite number
- `timingBarSpeed` > 0
- `beatsToInput` > 0
- `directions` non-empty array of: `up`, `down`, `left`, `right`
- `missSkipsNext` boolean

## 5) Timeline event types

Supported `timeline[i].type` values:

- `round`
- `config`
- `rest`
- `marker`

### `round` event

Required:

- `type: "round"`
- `beat`: finite number

Optional:

- `arrows`: non-empty direction array
- `arrowCount`: number > 0
- `allowedDirections`: non-empty direction array
- `beatsToInput`: number > 0
- `perfectWindowMs`: number >= 0
- `perfectZonePosition`: > 0 and <= 1
- `perfectCenterOffsetMs`: finite number
- `timingBarSpeed`: number > 0
- `chanceIndices`: array of numbers >= 0
- `level`: number >= 0
- `label`: non-empty string
- `isFinishMove`: boolean
- `scoreMultiplier`: number > 0
- `recoveryPasses`: number >= 0
- `condition`: `{ "type": "...", "value": number|string }`

`condition.type` must be one of:

- `minCombo`
- `prevGrade`
- `minScore`
- `custom`

### `config` event

Required:

- `type: "config"`
- `beat`: finite number
- `changes`: object with at least one valid config field

### `rest` event

Required:

- `type: "rest"`
- `beat`: finite number
- `beats`: number >= 0

### `marker` event

Required:

- `type: "marker"`
- `beat`: finite number
- `label`: non-empty string

## 6) Ordering and portability notes

- Timeline entries are imported in beat order (ascending). Keep your file sorted by `beat` for readability.
- For sharing with audio, export/import `.bbpack` (zip with `beatmap.json` + optional audio).
- Raw `.bbmap` JSON does not embed binary audio by itself.

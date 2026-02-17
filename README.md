# Beat Buffer

Beat Buffer is a rhythm game + beatmap editor built with TypeScript/Vite and Tauri.

## Features

- Main menu flow: `Play`, `Editor (edit beatmap)`, `Export/Import`, `Settings`
- Beatmap library with selection, import, export, and remove
- Portable `.bbpack` sharing format (beatmap + optional bundled audio)
- Backward-compatible `.json`/`.bbmap` beatmap import

## Beatmap Format Docs

- `.bbmap` JSON authoring guide: [`docs/bbmap-json.md`](docs/bbmap-json.md)

## Development

```bash
npm install
npm run dev
```

## Validation

```bash
npm test
npx tsc --noEmit
```


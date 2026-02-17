# Contributing

Thanks for contributing to Beat Buffer.

## Setup

```bash
npm install
```

## Local Development

```bash
npm run dev
```

## Before Opening a PR

Run these checks and ensure they pass:

```bash
npm test
npx tsc --noEmit
```

If you changed Tauri/native code, also run:

```bash
cd src-tauri
cargo check
```

## Pull Request Guidelines

- Keep changes focused and explain the user-facing behavior change.
- Include validation steps in the PR description.
- Avoid committing local beatmap/audio assets that are ignored for testing.


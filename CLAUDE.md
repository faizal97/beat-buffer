# Beat Buffer

AyoDance/Audition Online inspired rhythm game. Classic Mode: arrow sequence input → timing bar → scoring.

## Stack
- Tauri v2 + Vanilla TypeScript + HTML5 Canvas + Web Audio API
- Build: Vite | Tests: Vitest (globals mode) | Desktop: Tauri

## Commands
- `npm run dev` — Vite dev server (localhost:5173)
- `npx tauri dev` — native Tauri window with hot reload
- `npm test` — run vitest once
- `npm run test:watch` — vitest in watch mode
- `npm run build` — tsc + vite build (production)

## Architecture
- `src/game/` — pure game logic (no DOM/Canvas deps), fully unit-testable
- `src/rendering/` — Canvas 2D renderers, reads GameSnapshot, zero game logic
- `src/audio/` — Web Audio API (AudioContext.currentTime = single timing source)
- `src/types/` — beatmap format types (event-driven timeline)
- `src/data/` — hardcoded test beatmaps
- Design doc: `docs/plans/2026-02-17-core-gameplay-design.md`
- Implementation plan: `docs/plans/2026-02-17-core-gameplay-implementation.md`

## Gotchas
- `tsconfig.json` has `noUnusedLocals: true` and `noUnusedParameters: true` — unused `import type` in test files WILL break `npm run build`. Always run `npx tsc --noEmit` after writing tests.
- Prefer domain types (`Grade`, `Direction`) over `string` at API boundaries — weak typing hides bugs silently.
- `RoundCondition` is defined in beatmap types but NOT evaluated by `BeatmapRunner.nextRound()` yet. Rounds with conditions play unconditionally.
- Vitest bypasses tsc (uses its own transform), so tests pass even when tsc fails. Don't assume green tests = buildable.
- `TimingEngine.setBpm()` requires `currentTimeMs` param to rebase beat tracking. Never call without it mid-song or beat numbers go wrong.
- Web Audio `AudioContext` requires user gesture to start. Game uses first keypress to `resume()`.
- All keyboard handlers MUST start with `if (e.repeat) return;` — key repeat floods InputManager with rapid correct/reset cycles.
- BPM lives in both BeatmapRunner._config and TimingEngine._bpm. ConfigChangeEvents update BeatmapRunner only — GameEngine must manually sync TimingEngine.setBpm() when BPM changes. Currently not wired up.
- `'skipped'` phase exists in GameState/Renderer but is dead code — GameEngine never enters it. BeatmapRunner handles skips silently.
- `audio.resume()` is async — must be awaited before reading `currentTimeMs` or the clock starts at 0.

## Conventions
- Game logic classes go in `src/game/`, tests colocated in `src/game/__tests__/`
- Renderers are stateless where possible; state machine lives in GameEngine
- Beatmap format is a flat event timeline — no imposed structure (iterations/levels are patterns in data, not code)
- Score formula: `baseScore * arrowBonus * gradeMultiplier * comboMultiplier * scoreMultiplier`
- Data flows one-way: Beatmap → BeatmapRunner → GameEngine → GameSnapshot → Renderer. No reverse dependencies.
- GameEngine._update() uses a `while (transitioned)` loop to chain instant transitions in one frame (prevents flicker).
- Phase start beats are computed deterministically (`phaseStartBeat + DURATION`) not from current beat — prevents drift.

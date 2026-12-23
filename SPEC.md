# Go — SPEC

718labs client-only game. Zero-build vanilla HTML/CSS/ES modules, no server components.

## Game
- Two-player pass-and-play Go, editable names, Black first.
- Board sizes 9×9 (default) and 13×13 via Board button (starts new game).
- Chinese rules: captures, suicide illegal, simple ko, pass, resign (confirm-gated).
- Two consecutive passes enter scoring: tap groups to mark/unmark dead stones
  (simple agreement), live area score, Confirm score or Resume play.
- Area scoring: living stones + surrounded empty points; White + 7.5 komi, no draws.
- Capture counters in HUD, last-move ring, ko point marked, move history with
  coordinates (I skipped) and capture counts, undo (un-counts finished-game stats),
  restart/rematch/review, save/resume in localStorage, win stats, Web Audio sounds
  with mute, dark/felt/light themes, teaching rules dialog.
- Engine pure/immutable/DOM-free (`src/engine.js`): createGame, checkMove,
  playMove, passTurn, resign, score, finishScoring, serialize/deserialize. AI-ready later.

## UX / input
- Mobile-first responsive, modern clean gamey style modeled on Five Dice/Five
  Letters/Solitaire. SVG board fits phone width, no horizontal scroll.
- Unified Pointer Events (`pointerdown`) for mouse/trackpad/touch/pen on board
  intersections; hover ghost stone only under `@media (hover:hover) and (pointer:fine)`,
  never required. Controls ≥44px.
- Airport family target: offline pass-and-play, quick to learn on 9×9.

## PWA
- `manifest.webmanifest` standalone, start_url/scope ".", 192/512/maskable icons.
- `sw.js` precaches app shell, cache-first static, network-first navigation fallback,
  versioned cache with old-cache cleanup.
- Install button via `beforeinstallprompt`, iOS Share → Add to Home Screen hint,
  permanent "Install on your phone" section in rules dialog.
- Favicons PNG/ICO/Apple-touch at repo root (binary, web-upload route).

## Asset versioning
- CSS/JS URLs carry `?v=20261223-go00001`; service-worker cache name tied to it.
- Bump the version on every CSS/JS change, in index.html, src/app.js (pwa import),
  and sw.js together.

## Tests
- `npm test` — engine (capture, ko, suicide, scoring, resign, serialize, playouts)
  and PWA wiring. `npm run check` syntax-checks JS.

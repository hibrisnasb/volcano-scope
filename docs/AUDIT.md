# Volcano Scope: code audit (28 Nov 2026)

Scope: the Volcano Scope page as it was before the TypeScript port: `visuals/scope/` (11 classic scripts, ~1,600
lines, plus `index.html` and `styles.css`), joined into one page by `visuals/build_scope.py`. The Python pipeline,
`site/` and the 16:9 reel (`visuals/index.html`) were outside the scope of the port and are unchanged.

Baseline check: building the old source reproduced the published GitHub Pages `index.html` byte for byte, so the
port started from exactly what is live.

## Structure

| Finding | Effect | Resolution |
|---|---|---|
| 11 classic scripts sharing one scope, ~60 mutable globals (`S`, `cur`, `geo`, `morph`, `env`, `hits`, `flash`, `push`, `AC`, `AN`, …) written from several files | Any file could change any state; the load order in `index.html` was load-bearing (e.g. `gl.js` needs `cv` from `core.js`, `render.js` needs `S` at load time) | ES modules with explicit imports. State lives in a few owners: `Settings`, `Scene` (simulation), `SoundAnalyser`, `LiveAudioInput`, `Renderer`, `App` |
| Simulation, analysis, DOM and rendering mixed in one function (`tick` read the analyser, updated DOM labels, ran the morph and drew) | Impossible to run the picture without a screen or at a fixed frame rate, so no video export, no tests | `Scene.step(dt, paused, features) -> FrameState` is pure simulation; `Renderer.render(frame, options)` only draws; UI reads results |
| The beat/drop detector wrote to the DOM (`#h-build`, `#h-drop`) and triggered volcano changes directly | Detector could not be reused offline or tested | `SoundAnalyser` returns `{level, spectrum, hits, drop, tension}`; the Scene decides what a drop does, the HUD shows it |
| Audio sources tied to `AnalyserNode` | Sound could only be analysed in real time | `AudioWindow` ingestion format; `OfflineSpectrum` reproduces the AnalyserNode spectrum (Blackman window, dB, byte scale) so decoded files analyse identically, faster than real time |
| Settings keys were 2-5 letter codes (`bthr`, `clo`, `fx.loud`, `adv`) | Hard to read and easy to mix up | Readable names, typed `Settings` interface; old saves (`volcano-scope-2`) are migrated once to `volcano-scope-3` (tested) |
| Shaders were template strings inside JS | No syntax highlighting, hard to diff | `.glsl` files with `#include <common>` / `#include <shade>` chunks, assembled at build time (tested) |
| No types, no lint, no tests, no CI | Regressions only found by eye | TypeScript strict, ESLint, Prettier, Vitest (22 tests), GitHub Actions workflow |

## Bugs and risks found

| # | Finding | Severity | Resolution |
|---|---|---|---|
| 1 | A saved `look` that no longer exists (or a corrupt save) crashed the frame loop: `LOOKS[S.look]` was `undefined` in `tick` | High (black page until localStorage is cleared) | `normalize()` repairs `look`, `drawAs`, `view`, `autoAdvanceSec` |
| 2 | `fetch(... .txt)` never checked `res.ok`: a 404 page was passed to `atob` and failed with an unrelated error | Medium | HTTP status checked, clear error per file |
| 3 | A shader compile/link error was reported as "Could not load the terrain" | Low (misleading) | `WebGLUnavailableError` shows its own message; shader errors are thrown with the GL log |
| 4 | `upload()` re-allocated the segment buffer with `bufferData` on every morph frame (~60x per second, several MB each) | Medium (GC / driver churn during morphs) | Buffer grows with 50% headroom; morph frames use `bufferSubData` |
| 5 | `playFile()` left `src` at the previous source while the new file was starting, and on failure the button showed "none" while `src` still said otherwise | Low | `LiveAudioInput` sets one `source` value and emits it |
| 6 | Dead code: `resumeFile()` was never called (CLAUDE.md says the Sound button resumes the last source; it always asked for the microphone); the `sAdv` handler still parsed a `'drop'` option that no longer exists; `if (sound) revealed = true` inside the `!sound` branch | Low | Removed. The Sound button keeps its actual behaviour (microphone); the CLAUDE.md note is corrected |
| 7 | Glow (mip levels) and grain were in pixels, so the picture would change look with resolution | Blocks 4K export | `resScale` uniform (output width / 2560) shifts the mip level and grain size; 1 in the live view, so the live picture is unchanged |
| 8 | Drag-to-turn was enabled from the eased 3D mix (`m3 < 0.5`), the rest of the code used the setting | Cosmetic | Uses the setting |
| 9 | The custom band was analysed every frame even when its effect is Off | Negligible (5 short loops) | Kept: the spectrum view shows it, cost is tiny |
| 10 | `Int16Array` over the decoded bytes assumed a little-endian machine | Theoretical | `DataView.getInt16(…, true)` |

## Behaviour kept exactly

Everything in CLAUDE.md's Volcano Scope section: rise and sweep timing, morph, pulse/trail, all reactions and their
defaults, detection v2 (spectral flux, kick-over-bass rule), drop detection, fragments, edge fade and haze, looks and
post pass, Solid mountain, camera (sway, push, zoom, drag), HUD, keys, idle fade. The GLSL is the same code, only
reformatted; the one addition is `resScale` (finding 7), which is 1 in the live view.

## Added

- **Audio ingestion** (`src/audio/`): live sources (demo synth, file, microphone) and offline sources (any file the
  browser decodes, the demo rendered in an `OfflineAudioContext`, silence), all producing `AudioWindow`s.
- **Video export** (`src/export/`, Settings > Export video): frame-exact offline rendering at 4K / 1440p / 1080p,
  30 or 60 fps, H.264 (fallbacks HEVC, VP9, AV1) + AAC (fallback Opus) in MP4, streamed to disk with the File System
  Access API when available. Measured on this Mac (Chrome): 4K 30 fps ~21-55 frames/s rendered, 4K 60 fps ~59 frames/s,
  i.e. about real time; output checked with ffprobe (3840x2160, H.264 High@5.1, bitrate on target).

## Not done / follow-ups

- The volcano name label is not drawn into exported videos (it is a DOM overlay and off by default).
- The microphone cannot be exported directly; record it to a file first (a "record a take" mode would close this).
- A headless export CLI (Playwright driving `window.volcanoScope`) would allow batch renders without opening the page.
- The Claude artifact copy was not republished; `dist/index.html` is the file to publish (the page is now a Vite build,
  ~600 KB unminified, mostly the MP4 muxer).

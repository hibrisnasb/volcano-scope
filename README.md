# Ecuador in Contours

Clean contour-line maps of Ecuador's highlands on black, coloured by height, with a 2D view, a rotatable 3D view,
and an animated "rise" + travelling pulse that sweeps from the lowest line to the summit and back.

- Live (Claude artifact, private until shared): https://claude.ai/artifact/BbsxJg8tRvt2Guc71vprm9
- Snapshot in this folder: published version `1795661199-4a78` (26 Nov 2026). `site/` is byte-identical to it.

## On GitHub (hibrisnasb/volcano-scope)
- `source` branch: this source code only (pipeline, hand-written pages, experiments' code, notes). Nothing generated:
  no elevation tiles, no WebP maps, no height grids. Rebuild those with the commands below.
- `main` branch: the published Volcano Scope site (GitHub Pages), built from `src/` (`npm run build` -> `dist/`) by `pipeline/13_pages.sh`.

## What's inside

| Folder | What it is |
|---|---|
| `site/` | The finished website, exactly as published: `index.html` (the page), `index.json` (list of all 63 places), one `.webp` (2D map) + one `.json` (3D/animation line data) per place, `overview.webp`. |
| `visuals/` | Second artifact, the 16:9 "visual experience" reel (https://claude.ai/artifact/VS7EwBfyz8NuHthAGMGuxL): `index.html` (hand-written, WebGL2), `mountains.json`, one `.txt` height grid per volcano (base64 of gzip'd int16 deltas, 640x360). Rebuild the grids with `.venv/bin/python pipeline/12_visuals.py`. |
| `src/`, `index.html` | Volcano Scope (TypeScript + WebGL2, built with Vite; see below). `npm run build` writes `dist/`: `index.html` (JS + CSS inlined) + `mountains.json` + the 19 height grids. That folder is what the artifact and GitHub Pages publish. |
| `pages/` | Public GitHub Pages copy of Volcano Scope only (https://hibrisnasb.github.io/volcano-scope/), its own git repo. Update with `bash pipeline/13_pages.sh "message"` (runs `npm run build` and copies `dist/`). |
| `docs/` | `AUDIT.md`: audit of the Volcano Scope code before the TypeScript port, what changed and why. |
| `pipeline/` | Python that rebuilds every file in `site/` from elevation data (except `index.html`, which is hand-written). |
| `cache/tiles/` | 736 downloaded elevation tiles, so a rebuild needs no network. |
| `experiments/` | Earlier work: contours pulled from the scanned paper map, Pisaca hill in 3D, the contour-reading diagram demo. See `experiments/NOTES.md`. |
| `reference-images/` | The scanned IGM Catacocha sheet, the two "how to read contours" charts, and two feedback screenshots. |

## Volcano Scope (npm + TypeScript)
Needs Node 20+. The height grids come from the pipeline (`pipeline/12_visuals.py` writes them to `visuals/`); the dev
server serves them from there and the build copies them into `dist/`.
```
npm install
npm run dev          # http://localhost:5173, hot reload
npm run check        # typecheck + lint + tests + build
npm run build        # dist/ = the publishable site
```

| Folder | Job |
|---|---|
| `src/config/` | shared height palette, looks, settings (typed, with migration of older saves) |
| `src/terrain/` | height grid decoding + cache, marching-squares contours |
| `src/audio/` | sound ingestion and analysis: every source becomes an `AudioWindow` (live: demo synth, audio file, microphone through an `AnalyserNode`; offline: decoded files, the demo rendered in an `OfflineAudioContext`, silence, through an FFT that matches the `AnalyserNode`). `SoundAnalyser` turns windows into loudness, spectrum, beats per band and drops |
| `src/scene/` | the per-frame simulation (rise, sweep, morph, pulse, effects) -> `FrameState` |
| `src/render/` | WebGL2 renderer, camera, GLSL shaders (`.glsl` files with shared chunks) |
| `src/export/` | offline video export: renders the scene frame by frame at a fixed rate and encodes MP4 with WebCodecs (H.264 + AAC; up to 4K, 30/60 fps) |
| `src/ui/` | Settings drawer, HUD and keys, camera input, export panel |
| `tests/` | Vitest unit tests (settings migration, grid decoding, contours, FFT, beat detection, scene, shaders) |

Export a video: Settings (S) > Export video. Choose the sound (an audio file, the demo rhythm, or silent), length,
resolution, frame rate and quality, then Render video. The export uses the current volcano, look, view and reactions;
it renders offline, so it is frame-exact whatever the machine's speed (about real time at 4K on an M-series Mac).
Where the browser allows it the MP4 streams straight to a file you pick; otherwise it downloads when done.

## View the site locally
The page loads its data with `fetch`, so open it through a local server, not by double-clicking:
```
cd site && python3 -m http.server 8000     # then open http://localhost:8000
```

## Rebuild everything
```
python3 -m venv .venv
.venv/bin/pip install -r requirements-lock.txt   # exact versions that work on this Mac (Python 3.9)
PATH="$PWD/.venv/bin:$PATH" bash pipeline/run_all.sh   # ~4-5 min; output goes to pipeline/build/site
```
Verified (cloud sandbox): a full rebuild reproduced all 129 files in `site/` byte for byte.
Verified (this Mac, 26 Nov 2026, `requirements-lock.txt`): `index.html`, `index.json` and all 63 data `.json` files are
byte-identical; the 64 `.webp` pictures differ only by encoder/rounding noise (mean 1/255 per pixel, 8 are 1 px shorter or narrower).

## Contents of the site (63 places)
- **Overview**: the Avenue of Volcanoes, 0.50 N to 2.25 S, 79.35 to 77.75 W, 200 m lines, clickable peaks.
- **8 great volcanoes** (40 m lines): Chimborazo, Cotopaxi, Cayambe, Antisana, El Altar, Illiniza, Sangay, Tungurahua.
- **12 smaller peaks** (40 m; Ilaló and Quilotoa 20 m): Guagua & Rucu Pichincha, Ilaló, Pasochoa, Imbabura, Cotacachi,
  Fuya Fuya (Mojanda), Atacazo, Corazón, Rumiñahui, Sincholagua, Carihuairazo, Quilotoa.
- **42 IGM 1:50,000 sheets** with median elevation >= 2,500 m (from the UT Austin PCL list, no coast/Amazon),
  including 7 combined sheets, plus the original **Catacocha** sheet (3681-I).

See `CLAUDE.md` for the rules and decisions behind all of this.

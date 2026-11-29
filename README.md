# Ecuador in Contours

Clean contour-line maps of Ecuador's highlands on black, coloured by height, with a 2D view, a rotatable 3D view,
and an animated "rise" + travelling pulse that sweeps from the lowest line to the summit and back.

- Live (Claude artifact, private until shared): https://claude.ai/artifact/BbsxJg8tRvt2Guc71vprm9
- Snapshot in this folder: published version `1795661199-4a78` (26 Nov 2026). `site/` is byte-identical to it.

## On GitHub (hibrisnasb/volcano-scope)
- `source` branch: this source code only (pipeline, hand-written pages, experiments' code, notes). Nothing generated:
  no elevation tiles, no WebP maps, no height grids. Rebuild those with the commands below.
- `main` branch: the published Volcano Scope site (GitHub Pages), produced from `visuals/scope.html` by `pipeline/13_pages.sh`.

## What's inside

| Folder | What it is |
|---|---|
| `site/` | The finished website, exactly as published: `index.html` (the page), `index.json` (list of all 63 places), one `.webp` (2D map) + one `.json` (3D/animation line data) per place, `overview.webp`. |
| `visuals/` | Second artifact, the 16:9 "visual experience" reel (https://claude.ai/artifact/VS7EwBfyz8NuHthAGMGuxL): `index.html` (hand-written, WebGL2), `mountains.json`, one `.txt` height grid per volcano (base64 of gzip'd int16 deltas, 640x360). Rebuild the grids with `.venv/bin/python pipeline/12_visuals.py`. |
| `visuals/scope/` | Volcano Scope SOURCE: `index.html`, `styles.css`, `js/*.js` (one file per job). `python3 visuals/build_scope.py` joins them into `visuals/scope.html` (the single file used by the artifact and the public site; do not edit it). Dev: `cd visuals && python3 -m http.server 8000`, open http://localhost:8000/scope/. |
| `pages/` | Public GitHub Pages copy of Volcano Scope only (https://hibrisnasb.github.io/volcano-scope/), its own git repo. Update with `bash pipeline/13_pages.sh "message"`. |
| `pipeline/` | Python that rebuilds every file in `site/` from elevation data (except `index.html`, which is hand-written). |
| `cache/tiles/` | 736 downloaded elevation tiles, so a rebuild needs no network. |
| `experiments/` | Earlier work: contours pulled from the scanned paper map, Pisaca hill in 3D, the contour-reading diagram demo. See `experiments/NOTES.md`. |
| `reference-images/` | The scanned IGM Catacocha sheet, the two "how to read contours" charts, and two feedback screenshots. |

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

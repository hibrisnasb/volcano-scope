# Ecuador in Contours: project memory for Claude Code

Read README.md first. This file records the decisions and rules agreed with the user, so new work stays consistent.

## The look (keep it)
- Black background, contour lines only, coloured by absolute height on ONE shared scale for every map
  (so a colour means the same height everywhere). Stops (metres -> hex), in `pipeline/style.py` and in `index.html` (`CS`):
  0 #1d5f7a, 1000 #2a9d8f, 2000 #8ab94a, 2800 #e9c46a, 3600 #f4a261, 4400 #e76f51, 5000 #d16ba5, 5500 #b8a1f0, 6300 #f2f5ff.
- Line interval 40 m (20 m when a view's relief < 1,100 m); every 200 m line is drawn thicker. Overview: 200 m, 1,000 m thicker.
- Font: Hanken Grotesk. UI text in English; place names keep Spanish accents (Ilaló, Rumiñahui, Corazón, Cañar...).

## Animation (in `site/index.html`, both 2D canvas and 3D Plotly)
1. **Rise**: lines switch on one level at a time from the lowest to the summit; in 3D the terrain also grows from flat to full height.
   Duration = min(9 s, 3.5 s + relief_m x 1.6 ms). Never skips a level; if rendering falls >2.2x behind it jumps to the end.
2. **Sweep** (loops forever after the rise): all lines on, others dimmed to 45%; the pulse eases down summit -> lowest -> summit...
   Only the current level is lit, so the light visibly moves around the map.
- The pulse is the SAME THICKNESS as other lines (user asked); it differs only by colour = height colour mixed toward white (85%),
  with a short fading trail behind it in the direction of travel.
- Buttons: "Replay rise", "Pause pulse/Resume pulse". Sweep holds while the user drags the 3D view. prefers-reduced-motion -> static.

## Data
- Elevation: Mapzen/AWS Terrain Tiles, terrarium PNGs: `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png`,
  height = R*256 + G + B/256 - 32768. z12 (~38 m/px) for volcanoes and sheets, z13 for smaller peaks, z10 for the overview.
  (In the Claude cloud sandbox that host had to be allow-listed in Settings > Capabilities.)
- Summits read a few tens of metres below official heights (pixel averaging), e.g. Chimborazo 6262 (6263), Cotopaxi 5882 (5897).

## IGM sheet codes -> bounds (verified on Catacocha, Cayambe, Cotopaxi, Machachi, Otavalo)
Code `XXYY Q`: west = -80 + (XX-36) x 0.5 deg; north = -4 + (YY-81)/3 deg; each 1:100k sheet is 0.5 x 1/3 deg.
Quadrant (15' x 10'): I = NE, II = SE, III = SW, IV = NW. See `pipeline/06_sheet_stats.py`.
The UT Austin list (https://maps.lib.utexas.edu/maps/topo/ecuador/) stops at "P" (no Quito, Riobamba, Sangolquí, Tulcán...).

## Rules the user set (do not break)
1. **Show the full mountain peak.** A summit must never be cut by the edge of a view. Sheets whose highest point touches an edge are
   widened on that side until the summit is >= 2 km inside (`render.fit`, max +0.12 deg per side). Pilaló's ridge hit that cap.
2. **Each summit appears in full only once.** Sheets that would show the same summit are MERGED into one combined sheet
   (`11_merge_shared_summits.py`): Chimborazo+Guaranda, Nevado Cayambe+Cayambe+Cangahua, Papallacta+Laguna de Mica (Antisana),
   Machachi+Jatunloma+Mulaló (Illiniza), Imantag+Otavalo (Cotacachi), Angarmarca+Pilaló, Cañar+Azogues.
3. **Mountain views centre on their own summit**, which must be the highest point in view. Carihuairazo is framed 3 km NE of its summit
   to keep Chimborazo out (`10_reframe_mountains.py`); Quilotoa is a crater, so it gets a tight crop around the lake.
4. High-altitude only: sheets need a median elevation >= 2,500 m; no coastal places.

## Gotchas already hit
- Scope page renders into an offscreen framebuffer (for glow): call `gl.depthMask(true)` before `gl.clear`, or the depth buffer
  is never cleared and old frames hide the lines (showed up as missing terrain when changing height exaggeration).
- Matplotlib `contour(..., origin='upper')` combined with `set_ylim(H-1,0)` flips the map north-south. Don't pass origin when you set ylim.
- In 3D the dark ground surface is drawn 70 m below the lines, or it hides lines on steep cones (Cotopaxi).
- Atacazo's summit is at -0.357, -78.619 (4,429 m in the data), not the commonly quoted coordinates.
- Peak coordinates for the smaller peaks were snapped to the DEM maximum (`pipeline/data/small_peaks.json`).

## Pipeline order (`pipeline/run_all.sh`)
01 mountains -> 02 small peaks -> 03 fix small-peak heights -> 04 overview (also sets hotspot positions) -> 05 PNG->WebP
-> 06 sheet stats (UT list + elevation medians) -> 07 build sheets -> 08 assemble index -> 09 widen cut sheets
-> 10 reframe Carihuairazo/Quilotoa -> 11 merge shared summits -> 05 again.
Shared helpers: `dem.py` (tile fetch + stitch), `render.py` (`fit` and `build` = 2D WebP + 3D JSON), `style.py` (palette).

## Second artifact: the 16:9 reel (`visuals/`, https://claude.ai/artifact/VS7EwBfyz8NuHthAGMGuxL)
- 19 volcanoes north to south (Quilotoa left out: no 16:9 frame shows the whole crater with the rim as the highest point).
  Each frame is centred on its summit; `pipeline/12_visuals.py` shrinks the crop until the summit is the highest point in view.
- Cycle: RISE (pulse climbs lowest -> summit, lines switch on behind it; same duration formula as the site) -> HOLD 1.6 s ->
  FALL 10 s (pulse descends while the height field blends into the next volcano; lines above the pulse ghost at 50%).
  The first rise starts from nothing; later rises start from the ghosted lines.
- Contours are re-traced from the blended heights every morph frame (marching squares, ~3-4 ms) and drawn in WebGL2 as
  instanced quads with MAX blending; pulse/trail/ghost/colour are computed in the shader. Canvas 2D was too slow (~15 fps).
- 3D by default (user asked): perspective camera, heights x2.2, gentle 14 deg sway, drag to turn, double-click resets;
  black ground mesh 70 m below the lines hides what is behind ridges. "Flat map" glides the camera to straight overhead.
- Artifacts refuse binary files, so grids ship as base64 `.txt`.

## Third artifact: Volcano Scope (`src/` + `index.html`, npm/TypeScript, https://claude.ai/artifact/M5s5T12qZL9JivDhrD4sCZ)
- SOURCE LAYOUT (since 28 Nov 2026, user asked for a proper npm + TypeScript repo with readable code): root `package.json`,
  Vite 8, TypeScript strict, ESLint, Prettier (width 110, single quotes), Vitest. Modules: `src/config` (palette, looks,
  settings), `src/terrain` (grids, contours), `src/audio` (ingestion + analysis), `src/scene` (simulation ->
  FrameState), `src/render` (WebGL2, camera, `.glsl` shaders with `#include <common>`/`<shade>`), `src/export`
  (video), `src/ui`. `npm run build` -> `dist/index.html` (single file, NOT minified on purpose, JS+CSS inlined) +
  mountains.json + .txt grids copied from `visuals/` by the `terrainData` Vite plugin. The old `visuals/scope/` +
  `build_scope.py` were removed (see docs/AUDIT.md). `npm run check` = typecheck + lint + tests + build.
- Architecture rule: `Scene.step(dtMs, paused, AudioFeatures)` is pure simulation (no DOM, no GL); `Renderer.render`
  only draws; `SoundAnalyser` only analyses `AudioWindow`s. This is what lets the exporter run the same code at a
  fixed frame rate. Keep it that way.
- Settings are saved under `volcano-scope-3` with readable keys; old `volcano-scope-2` saves are migrated once.
- Music-driven camera (Dec 2026, user asked): `CameraDirector` in `src/scene/director.ts`, stepped inside `Scene.step`
  (pure, no randomness, so the video export gets the same moves). 5 shots in order: orbit (30 deg), ridge pass (12 deg,
  1.3x), overview (62 deg, 0.85x), summit (40 deg, 2.1x, aimed at the summit), low wide (18 deg).
  Contemplative by default (user asked for "a slow drone flight", 7 Dec 2026): next shot after 32 kicks AND >= 20 s,
  8 s eased glide; a drop -> 4 s glide to the next shot; slow drift (0.4x), a gentle float (elevation +-2.5 deg / 19 s,
  zoom +-5% / 27 s) and output smoothing (1.2 s). Energetic only for fast, loud music (kick tempo >= 140 BPM from the
  median of recent kick gaps and 3 s average loudness >= 0.35; back below 130 BPM or when quieter): hard cut every 16
  kicks, a drop -> CUT skipping one shot. No beat for 4 s: 30 s per shot, 10 s glide. Constants in `PACING`. FrameState.camera = the pose (null =
  Classic); `computeCamera` applies it (scaled by viewMix, so the flat map stays flat); drag/zoom/beat push still add
  on top. Setting `camera`: 'music' (default) | 'classic' (old fixed 30 deg view + optional sway). Tests:
  tests/director.test.ts.
- Drop detection (fixed 7 Dec 2026; drops had never fired since detection v2): the detector works on the kick band's
  LINEAR mean magnitude (`BandState.energy`), not the dB-mapped 0..255 level. In dB a breakdown with a bass pad still
  leaking into 40-100 Hz only fell to ~40-70% of the reference, never below the 50% that builds tension. Same rules as
  before: kick under 0.5x its 15 s reference for ~2 s = full tension (Build), back to 0.9x after that = drop, 8 s
  cooldown; the reference warms up fast only while it is below `SILENT_ENERGY` (2e-4, ~-74 dB). Tests render the demo
  without Web Audio (`tests/demo-render.ts`, same score via `demoStep` in `src/audio/demo.ts`) and expect exactly one
  drop per phrase, on the returning kick, at full and quarter level, and none in steady music.
- Mycelium (Dec 2026, user asked, "as biological and natural as possible", petri-dish references): Draw as = Lines /
  Solid mountain / Mycelium. `src/terrain/mycelium.ts` grows one network per volcano (seeded by `hashKey(key)`, cached
  in Scene): 8 inoculation points = lowest ground in each compass sector around the summit (so it climbs from every
  side; a single-lowest-valley choice piled everything on one side), 10 spokes each, tip growth 1.3 cells/step with
  wander, outward heading 0.35 + uphill 0.12 (strong uphill made everything converge on the summit), apical branching
  0.14/step eased as the colony nears 5,000 tips, tips stop in cells already crossed twice (fusion), cap 150k segments.
  Width = sqrt(tips fed / max) (pipe model; a log scale made everything look the same). Birth = 0.7 x growth-order
  rank + 0.3 x height, never earlier than its parent. Rendered by `mycelium.vert.glsl` (reuses lines.frag) as strands
  on the surface (height texture R32F on unit 1, bilinear by texelFetch, +12 m), ADDITIVE blend, tint per look
  (height 0.12 .. red 0.6). Sound ("both" chosen): loudness -> reach (grows dt/2500, withers dt/6000), kick/bass ->
  nutrient pulse travelling outward along birth (swells strands), hats -> tip glint, drop -> +0.3 reach burst; silent
  -> grows over 25 s then breathes; switching volcano -> old network withers, then the new one grows. Contour lines
  stay at ~28% as a map. Tests: tests/mycelium.test.ts + Scene mycelium tests.
- Echo (Dec 2026, user asked for "shaking ... duplicating the vision" from a sliced-streak reference; chose both):
  a post-pass effect (`echoSample` in post.frag.glsl). The frame is cut into 4 px horizontal bands that shift
  sideways, a few taller 26 px blocks jump further (torn frame), each band smears to the left with fading copies,
  two ghost copies sit left/right, and band gaps darken like scanlines. Two sources: "Echo" is a 5th effect in the
  Reactions table (a hit = 1, decays 0.86/frame at 60 fps, x "Echo" strength, default 70%), and "Echo vibration
  with loudness" (default 20%) adds 0.45 x level while sound is on. Pattern reseeds every 70 ms (FrameState.echoSeed),
  computed in Scene so the video export matches. Both sliders at 0 = off. Echo (vibration included) is OFF
  unless at least one Reactions row is set to Echo (user asked). Tests: Scene "echo" tests.
- Live recording (Dec 2026, user asked for "just a live recording option" next to the offline export):
  `src/export/recorder.ts` (`LiveRecorder`) records the canvas (`captureStream(60)`, 16 Mbit/s) plus the sound tapped
  from the analyser (`LiveAudioInput.recordingStream()`, a MediaStreamDestination that survives source changes, so the
  MICROPHONE is recorded without being played aloud) with MediaRecorder: MP4 (H.264+AAC) first, WebM fallback.
  HUD button "Record"/"Stop" + R key; a "REC m:ss" indicator outside the canvas (never in the video); on stop the file
  downloads as volcano-scope-<volcano>-<yyyy-mm-dd-hhmm>.<ext>. Picture = live canvas size. Saving works on the public
  site; inside a Claude artifact downloads are blocked. Verified: 5 s take -> playable MP4 1952x1098 with audio.
- Mycelium made organic/3D (Dec 2026, user said it looked static and the look colours didn't affect it): a smooth
  drift field sways the network and breathes strand widths (same value at the same place, so joined segments move
  together); fine aerial hyphae lift 35-145 m off the ground while cords hug it; beads of nutrient stream outward
  along birth (speed = `flow`, eased toward 0.15 + 0.85 x loudness, 0.25 in silence); tube shading in
  `mycelium.frag.glsl` (bright core, highlight, hair-style key-light term); colour = look colour (tint 0.7 height,
  0.55 thermal, 0.8 inferno, 0.85 red), growing tips near white; reach grows dt/1200 and withers dt/3500; kick/bass
  swell 2x. Don't name a GLSL local `look`: the shared shade chunk has a `look` uniform.
- Video export (Settings > Export video): own Scene + SoundAnalyser + Renderer on an OffscreenCanvas, audio decoded
  or rendered offline (`src/audio/ingest.ts`, `OfflineSpectrum` matches the AnalyserNode), mediabunny muxes MP4
  (H.264 > HEVC > VP9 > AV1; AAC > Opus). `resScale` uniform (= width/2560) keeps glow and grain the same at 4K;
  line width = 2 x width/2560. Pass bitrates as `new Quality({ bitrate })` (a bare number is NOT a bitrate: first
  test gave 645 Mbit/s). Verified 4K30/4K60 output with ffprobe; ~real-time render speed on this Mac.
- Mountain-only page; everything else is in a Settings drawer (S key) and a HUD that fades after 2.5 s idle. Labels off by default.
- Switching volcano (picker, arrows, auto-advance 20/45/90 s) always uses the reel's morph (length 3-20 s, default 10).
- Sound sources: None / Demo rhythm (synthesised in Web Audio, 112 bpm, 4-bar pad swell) / Audio file (pick or drop) /
  Microphone. Claude artifacts never get the microphone (no capability for it), so the mic only works in the local copy.
- Reactions (user chose both, switchable): "Loudness lifts the pulse" (smoothed RMS sets the pulse height; lines below it lit;
  bass hits flash) and "Beats send pulses" (silent-style sweep continues; each bass beat sends a pulse up the mountain).
- The rise reacts too (what the user meant): the mountain stays at full, fixed height and lines ABOVE the sound level are
  hidden, so the mountain draws itself up to the level of the sound ("Lines above the sound level": Hidden (default) / Faint).
  Optional extra "Terrain height follows sound" (default 0%) scales the 3D height with the loudness. Settings key: volcano-scope-2.
- Looks: Height colours (shared palette) and Thermal white-hot (greyscale by height within the view, warm-grey ground,
  mip-based glow, soft focus, grain, vignette), modelled on the user's thermal-camera reference. Settings saved in localStorage.
- "Draw as": Lines or Solid mountain (ash particles + eruption were tried and removed: user found them too retro).
  Solid = the ground mesh lit with dFdx/dFdy normals, height colours (greys in thermal), darkened so the lines read on top;
  it fills only up to the pulse level like the lines.
- With sound, loudness ALWAYS sets the drawn level (both modes). Reaction only picks what beats do: "Beats flash the lines"
  or "Beats send pulses". Beat = chosen band (Kick 40-120 Hz, Bass 20-250, Snare & claps 1.5-5 kHz, Hi-hats 7-14 kHz)
  jumps above its running average by the threshold (default 1.35x), no sooner than the minimum gap (default 250 ms).
  (Before: Beats mode kept the silent sweep for the level, which looked black and out of sync to the user.)
- Beats: all four bands are detected at once (fftSize 4096): Kick 40-100 Hz, Bass 100-250 Hz (above the kick thump),
  Snare & claps 1.5-4 kHz (the snap), Hi-hats 8-16 kHz. "What each sound does" maps each band to an effect:
  Off / Shockwave / Flash / Flash areas / Camera push / Sparkle. Defaults: kick=shockwave, bass=push, snare=areas, hats=sparkle.
  Flash = lightning double strobe that reveals the whole shape; Flash areas = 2 random patches light up and show the shape;
  Sparkle = brief glints on random line pieces. Labels under the meter blink per band.
- Drop detection (`dropWatch`): kick-band energy, fast avg (300 ms) vs long-run ref (15 s). Kick below half its ref for
  ~2 s builds "tension" (Build label fills); kick back above 0.9x ref after full tension = DROP (8 s cooldown).
  Drop: big hit (lightning flash + strong shockwave + push; "Big hit on drops" checkbox) and, if Move on automatically =
  "On each drop", a 2.5 s morph to the next volcano. Demo rhythm has a 4-bar breakdown every 16 bars; verified 2 drops in
  84 s, 34.2 s apart (one phrase), no false triggers.
- "Spectrum lights the levels": 24 log bands (40 Hz-12 kHz), each normalised to its own recent peak, laid over the height
  (bass at the foot, highs at the summit) and multiplied into line/surface brightness.
- Lines mode has a pure black base in every look. Solid mode is lit BY the lines (light pools around each lit contour,
  one-sided key so the far side falls into shadow, the pulse is a moving light), not painted with a base colour.
- "Mountain shows" (with sound): Up to the sound level (default) / Only on hits (black until flash, flash areas, sparkle or a
  shockwave lights it; P forced below everything) / All the time (whole mountain, no pulse).
- HUD: Settings button has a mixer-faders icon; the old Pause button was replaced by a Sound on/off button. Sound off ->
  asks for the microphone and opens Settings at Sound; Sound on -> stops (S.lastSrc is saved but not used by it). Pause/freeze is still on the space bar.
- Atmosphere (user picked this as the visual priority): "Edge fade" (default .22 of the frame; y uses 1.6x for the 16:9
  grid) fades lines, surface and all effects to black toward the data border, so there is no visible slab; "Distance haze"
  (default 60%, 3D only) dims by view distance between D-0.45 and D+0.9 (D = camera distance), down to 10%.
- Sound panel = ONE "Reactions" table (user agreed): Loudness (Draws up to the level / Brightness follows the sound /
  Always all / Off = hits only), Kick, Bass, Snare & claps, Hi-hats (effect per band), Drop (Off / Next volcano (2.5 s
  morph) / Flash / Shockwave), Spectrum (Lights the levels / Off). Then "Strengths" and "Detection" groups.
  Removed: "Mountain shows", "Big hit on drops", the "On each drop" auto-advance option (older saves are migrated).
- Balance: the loudness layer draws at "Base brightness" (default 45%, uniform baseA); effects always go to 100% + white,
  so they stay visible over it. "Lines above the sound level" only shows when Loudness = Draws up to the level.
- Detection v2: onsets by SPECTRAL FLUX per band (linear magnitudes from getFloatFrequencyData, analyser smoothing 0),
  threshold = band's recent mean + k x std (k from Beat threshold: 1.1->1, 1.35->1.6, 2.2->3.5), min energy -74 dB, min gap.
  Kick wins over bass when both fire in the same frame (kick body leaks into 100-250 Hz). Demo check: kicks exact
  (14 in 8 s), bass 1, snare 0 (old method gave 32 false snares).
- Custom band row: user-set range (two log sliders 20 Hz-16 kHz) with its own effect. Live spectrum view in the drawer
  (log axis, band zones shaded, zone darkens when it fires) so users can aim at the sound they want.
- Shockwave now runs DOWN THE SLOPES along the contours (front is a height, summit -> valley; W.z<0 in rip()); the old
  radial version is the "Ring" effect. Loudness mode "Fragments up to the level": lines below the level show as pieces
  (hash per 5-cell chunk), coverage 12%->100% with loudness.
- Fragments tuned (it looked like dense noise once Auto level kept the mic level high): pieces are 10-cell chunks
  (read as dashes), coverage = 0.08 + (Fragment amount - 0.08) x drive, drive = 0.3 + 2.5 x (loudness - its ~3 s
  average), so it opens up on loud moments and thins out on calm ones. "Fragment amount" slider default 60%.
- Panel CSS: `.panel>*{flex-shrink:0}` (without it the flex column squeezed sections and they overlapped).
- Effect colour (user asked): flash, flash areas, sparkle, shockwave crest and spectrum intensify the LOOK'S OWN colour
  (base x (1 + 1.7 x fx), only 8% toward white); only the pulse line still mixes toward white (85%).
- Look switches: "Show contour lines" (off + Solid = lit surface only; the surface is still lit by the lines' logic)
  and "Show pulse line" (uniform `pulseOn` removes the pulse highlight/trail and the pulse light on the surface).
- 4th look "Red light" from the user's photo reference (black -> crimson -> red -> hot orange). Post pass has a soft
  highlight roll-off above 0.75 instead of clipping.
- Looks: Height colours, Thermal white-hot, Inferno (deep purple -> magenta -> orange -> pale gold by height; from the user's
  reference image). Inferno is on BLACK (user asked) with a purple halo around the mountain's shape only (post pass, masked
  where the scene is already bright). Works with Lines and Solid.
- "Camera push on beats" (default 40%): the camera pushes in up to 12% on each beat and eases back.
- Settings drawer: white frosted glass (88% white, blur 22px), black text/controls, line icons per section (speaker for Sound).
- 3D zoom: wheel / trackpad pinch / two-finger pinch / Zoom slider (0.6-3x); double-click resets view and zoom.
- Gotcha: inside draw() a local `D` (camera distance) once shadowed a uniform table named `D`; keep uniform tables
  named so they can't collide (U, G, Q).
- Kept vanilla JS + WebGL2 (user offered React; not needed, the work is in the renderer).

- First-run fix (user saw a black screen with the mic in a quiet room): "Auto level" (default on) tracks the loudest recent
  level (falls 0.6 dB/s, floor -45 dB) and maps the 36 dB below it to 0..1, so quiet mics still fill the mountain; and
  "Lines above the sound level" defaults to Faint, drawn at ghost x 0.35 while sound is on, so the shape never vanishes.
  Settings version flag S.v=3 migrates older saves once.

## Public site: GitHub Pages (for microphone testing)
- https://hibrisnasb.github.io/volcano-scope/ (repo hibrisnasb/volcano-scope, PUBLIC). Holds ONLY Volcano Scope:
  `pages/` = dist/index.html + mountains.json + the 19 .txt grids + README + .nojekyll.
  Pipeline, site/, cache, reference images and experiments are NOT published.
- Update after changing the app: `bash pipeline/13_pages.sh "what changed"` (runs `npm run build`, copies `dist/`, commits, pushes).
- Claude artifact: republish `dist/index.html` to https://claude.ai/artifact/M5s5T12qZL9JivDhrD4sCZ (the .txt grids and
  mountains.json are already stored there). Video export cannot save files inside an artifact (no `downloads` capability
  declared), and the mic is blocked there; both work on the public site.
- `npm run check` on the user's Mac needs `.venv/` ignored by ESLint/Prettier (done 29 Nov 2026), because the pipeline's
  virtualenv lives in the project folder. Install with `npm ci --ignore-scripts`.
- Privacy: the pages repo commits as the GitHub noreply address (274375314+hibrisnasb@users.noreply.github.com),
  set in pages/.git only, so the user's work email is not public. Keep it that way.
- The page states that sound is analysed in the browser and nothing is recorded or sent.

## Source branch
- The project folder itself is a git repo on branch `source`, pushed to hibrisnasb/volcano-scope (public). It holds only
  hand-written source; `.gitignore` keeps out cache/, generated site/ files, visuals/*.txt + mountains.json, experiment
  images/arrays, reference-images/ (third-party scans), .claude/ and pages/ (its own repo for branch main).
  Commits use the noreply address (set in this repo's .git/config too). Never merge `source` into `main`.

## Ideas the user mentioned for later
- Keep evolving the look; possibly more places/sheets (needs sheet codes for the ones missing from the UT list).
- Option discussed, not done: stretch colours per mountain instead of the shared scale.

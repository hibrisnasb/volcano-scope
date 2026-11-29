# Experiments (earlier steps, kept for reference)

These came before the main site and are not needed to build it.

## catacocha-paper-map/
Extracting contour lines from the scanned 1:50,000 IGM sheet (Catacocha 3681-I) and showing them amber-on-black.
`extract_contours.py` reproduces `contours_dark.png` / `mask.npy` and the Pisaca crop mask.
Lessons: OCR (tesseract) could not read the elevation labels (tiny, rotated, overprinted), so labels were read by eye:
Pisaca 2452 m (trig point), Pisaquilla 2170, Santo Domingo 2175 (or 2176), spot 2003 (or 2008), contour labels 2000/2200/2000/1800.

## pisaca-hill-3d/  (published as the "Pisaca Hill 3D" artifact)
3D of Pisaca hill built from the scanned map only.
- `hill.py`: counting rings outward from the summit; failed (gaps in lines -> undercount).
- `fit.py`: snapping lines to anchors; failed in the west (too few anchors).
- `eik.py`: what worked: line spacing -> slope (40 m per spacing), fast-marching downhill from the 2452 m summit,
  calibrated to the 2200/2000/2003 m points. `index.html` + `hill.json` is the page.

## contours-to-3d-diagrams/  (published as the "Contours to 3D" artifact)
The "how to read contour lines" chart: rings found, nesting depth counted, surface built. `build_rings.py` + page.

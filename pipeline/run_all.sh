#!/usr/bin/env bash
# Rebuild the whole site from elevation data into ./build/site (the published copy in ../site is never touched).
# Needs: python3 with numpy scipy scikit-image matplotlib pillow, and network access to
# elevation-tiles-prod.s3.amazonaws.com (tiles are cached in ../cache/tiles, so a rebuild works offline).
set -euo pipefail
cd "$(dirname "$0")"
rm -rf build && mkdir -p build/site && cp *.py build/ && cp -r data build/
mkdir -p ../cache/tiles && ln -s "$(cd ../cache/tiles && pwd)" build/tiles
cp ../site/index.html build/site/            # the page itself is hand-written, not generated
cd build
for s in 01_mountains 02_small_peaks 03_fix_small_peak_heights 04_overview 05_convert_webp \
         06_sheet_stats 07_sheets 08_assemble_index 09_extend_cut_sheets 10_reframe_mountains \
         11_merge_shared_summits 05_convert_webp; do
  echo "== $s"; python3 "$s.py" > "log_$s.txt"
done
echo "Done: $(pwd)/site"

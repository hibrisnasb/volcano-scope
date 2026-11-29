#!/usr/bin/env bash
# Copy Volcano Scope (only) into ../pages, the public GitHub Pages repo, and push it.
# Only the page and its height data go public; the pipeline, site/, cache and reference images stay private.
# Usage: bash pipeline/13_pages.sh "commit message"
set -euo pipefail
cd "$(dirname "$0")/.."
npm run build                               # src/ (TypeScript) -> dist/: index.html (JS + CSS inlined) + the height data
mkdir -p pages
cp dist/index.html dist/mountains.json dist/*.txt pages/
touch pages/.nojekyll
cat > pages/README.md <<'EOF'
# Volcano Scope

Sound-reactive 3D contour maps of 19 Ecuadorian volcanoes. Open the site, choose **Microphone** (or the demo rhythm,
or an audio file) and the mountain reacts to what it hears. Settings > Export video renders an MP4 (up to 4K).

Elevation: Mapzen/AWS Terrain Tiles. Sound is analysed live in your browser; nothing is recorded, stored or sent.
EOF
cd pages
if [ -d .git ] && ! git diff --quiet HEAD -- . 2>/dev/null || [ -n "$(git status --porcelain 2>/dev/null)" ]; then
  git add -A
  git commit -q -m "${1:-Update Volcano Scope}

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
  git push -q
  echo "pushed"
else
  echo "nothing to update"
fi

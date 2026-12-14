#!/usr/bin/env bash
# Bundle the ES modules into one script and inline it into dist/index.html.
set -euo pipefail
cd "$(dirname "$0")/.."
npx --yes esbuild@0.24.0 js/main.js --bundle --format=iife --minify --target=es2020 --outfile=dist/game.js
node tools/inline.mjs
rm dist/game.js

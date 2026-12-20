#!/usr/bin/env bash
# The build step of the Workers Builds trigger (run from site/). A merge to main deploys
# whatever this leaves in public/, so it must fail on anything that should not ship.
set -euo pipefail
# Page dates come from git history. In a shallow clone every page would look edited today.
if [ "$(git rev-parse --is-shallow-repository)" = true ]; then
  git fetch --unshallow --quiet
fi
npm run build:site
npm run audit:content
npm run audit:seo

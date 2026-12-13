#!/usr/bin/env bash
# Stage ONLY the flatwrite service site for `wrangler pages deploy`
# (project: flatwrite-creds → flatwrite.creds.im).
# Same allowlist pattern as deploy.sh — leaks impossible by construction.
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf .deploy-stage-flatwrite
mkdir -p .deploy-stage-flatwrite

cp flatwrite/index.html flatwrite/site.css flatwrite/theme.js flatwrite/openapi.yaml .deploy-stage-flatwrite/
cp favicon.svg .deploy-stage-flatwrite/
cp -R flatwrite/docs flatwrite/dashboard .deploy-stage-flatwrite/
cp flatwrite/_redirects .deploy-stage-flatwrite/

echo "Staged $(find .deploy-stage-flatwrite -type f | wc -l | tr -d ' ') files in .deploy-stage-flatwrite/"

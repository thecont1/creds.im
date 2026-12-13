#!/usr/bin/env bash
# Stage ONLY the public site for `wrangler pages deploy`.
# Mirrors the c2pa-viewer stage-site.sh pattern: an allowlist makes leaks
# impossible by construction (.git, node_modules, local files never ship).
set -euo pipefail
cd "$(dirname "$0")/.."

rm -rf .deploy-stage
mkdir -p .deploy-stage

cp index.html .deploy-stage/
cp favicon.svg .deploy-stage/
cp -R opman .deploy-stage/
cp -R functions .deploy-stage/
cp -R samples .deploy-stage/

echo "Staged $(find .deploy-stage -type f | wc -l | tr -d ' ') files in .deploy-stage/"

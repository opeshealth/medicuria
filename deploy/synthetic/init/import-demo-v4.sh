#!/bin/sh
# SYNTHETIC-DEMO ONLY, opt-in. Imports the owner's Demo Dataset v4 (500 fictional patients) into the running synthetic stack through the owner
# service APIs (deploy/synthetic/import/run-v4.mjs). Never run by CI, seed.sh or seed-clinical.sh. Refuses unless MEDICURIA_DEMO_IMPORT_V4=1.
# Usage (inside a node container on the stack network with the secrets volume at /s):  import-demo-v4.sh <dataset-dir> <out-dir> [--dry-run]
set -eu
DATASET=${1:?dataset dir (csv/ and COVERAGE.json)}; OUT=${2:?output dir}; shift 2
HERE=$(dirname "$0")/../import
if [ "${1:-}" = "--dry-run" ]; then exec node "$HERE/run-v4.mjs" --dataset "$DATASET" --dry-run --out "$OUT"; fi
[ "${MEDICURIA_DEMO_IMPORT_V4:-}" = "1" ] || { echo "refused: MEDICURIA_DEMO_IMPORT_V4=1 is required" >&2; exit 3; }
node "$HERE/run-v4.mjs" --dataset "$DATASET" --dry-run --out "$OUT"
exec node "$HERE/run-v4.mjs" --dataset "$DATASET" --apply --out "$OUT" "$@"

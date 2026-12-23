#!/usr/bin/env bash
# The files a release cannot do without: every database file, and the scripts, compose files and init files of the installation. A new file that nobody
# added to the commit is missing on the server without a word; this list, which is in the commit, names it.
#   bash deploy/release/release-files.sh write             writes registers/release-files.txt from this folder; do it before the commit
#   bash deploy/release/release-files.sh check [folder]    names what the folder of a release lacks; build-images.sh and deploy.sh ask this first
set -euo pipefail
REPO=${2:-$(cd "$(dirname "$0")/../.." && pwd)}; LIST=registers/release-files.txt
# Without it the clinical migrations run apart from their rights, and the migrator cannot know (V1231, V1241, V1242, V1249).
PAIRS=services/clinical-core/db/apply-together.txt
cd "$REPO"
present() {
  { find services/*/db -type f \( -name '*.sql' -o -name apply-together.txt \)
    find deploy/release deploy/live deploy/synthetic/init deploy/production/images/migrator -type f
    find deploy/synthetic -maxdepth 1 -type f \( -name '*.sh' -o -name '*.yaml' \); } | LC_ALL=C sort
}
case "${1:-}" in
  write) [ -s "$PAIRS" ] || { echo "FAILED: $PAIRS is not here" >&2; exit 1; }
    present > "$LIST.new"; mv "$LIST.new" "$LIST"; echo "$(grep -c . "$LIST") files in $LIST" ;;
  check) bad=0
    [ -s "$LIST" ] || { echo "MISSING: $LIST" >&2; exit 1; }
    while IFS= read -r f || [ -n "$f" ]; do f=${f%$'\r'}; [ -z "$f" ] || [ -f "$f" ] || { echo "MISSING: $f" >&2; bad=1; }; done < "$LIST"
    [ -s "$PAIRS" ] || { echo "MISSING: $PAIRS" >&2; bad=1; }
    [ "$bad" = 0 ] || { echo "the release folder $REPO is not complete: the files above were not in the commit" >&2; exit 1; }
    echo "release files: all $(grep -c . "$LIST") are there" ;;
  *) echo "usage: release-files.sh write | check [folder]" >&2; exit 2 ;;
esac

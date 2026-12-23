#!/usr/bin/env bash
# Brings a release to a hospital without internet, on a disk.
#   offline-release.sh pack <full-sha> <folder>    on a computer with internet: pulls the images of the release and writes them there
#   offline-release.sh load <folder>               on the hospital's server: checks the files and loads the images; starts nothing
# <folder> then holds images.tar.gz, medicuria-source.tar.gz (the compose files, scripts and migrations of the same commit), RELEASE (the commit)
# and SHA256SUMS. After "load", unpack the source and deploy from it with MEDICURIA_DEPLOY_OFFLINE=1:
#   MEDICURIA_DEPLOY_OFFLINE=1 bash deploy/release/deploy.sh <full-sha> --target live
# The database image is not in it: an installation has it already, and it stays the same. A new server needs the internet once to fetch it.
set -euo pipefail
cd "$(dirname "$0")/../.."
REPO=$PWD
LIST=deploy/synthetic/compose.images.yaml
PREFIX=ghcr.io/opeshealth/medicuria-
usage() { sed -n '3,4p' "$REPO/deploy/synthetic/offline-release.sh" | sed 's/^# *//' >&2; exit 2; }
die() { echo "FAILED: $*" >&2; exit 1; }
case "${1:-}" in
  pack)
    [ $# = 3 ] || usage
    SHA=$2; [[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "give the full 40-character commit"
    [ -d "$3" ] || die "no such folder: $3"
    OUT=$(cd "$3" && pwd); [ -z "$(ls -A "$OUT")" ] || die "$OUT is not empty"
    git cat-file -e "$SHA^{commit}" 2>/dev/null || die "this checkout does not hold the commit $SHA"
    images=()
    # The images the release script uses, from the file it uses.
    for name in $(git show "$SHA:$LIST" | grep -oE "image: ${PREFIX}[a-z0-9-]+:" | sed "s#^image: $PREFIX##; s#:\$##" | sort -u); do images+=("$PREFIX$name:$SHA"); done
    [ "${#images[@]}" -gt 0 ] || die "no image names in $LIST"
    for i in "${images[@]}"; do echo "-- $i"; docker pull --quiet "$i" >/dev/null || die "could not pull $i"; done
    echo "$SHA" > "$OUT/RELEASE"
    docker save "${images[@]}" | gzip -c > "$OUT/images.tar.gz"
    git -c core.autocrlf=false -c core.eol=lf archive --format=tar.gz -o "$OUT/medicuria-source.tar.gz" "$SHA"
    (cd "$OUT" && sha256sum RELEASE images.tar.gz medicuria-source.tar.gz > SHA256SUMS)
    echo "PACKED release $SHA: ${#images[@]} images. Copy the whole folder $OUT to the disk." ;;
  load)
    [ $# = 2 ] || usage
    IN=$(cd "$2" && pwd) || die "no such folder: $2"
    (cd "$IN" && sha256sum --strict -c SHA256SUMS) || die "the files are not the ones that were packed; copy them again"
    SHA=$(tr -d '\r\n' < "$IN/RELEASE"); [[ "$SHA" =~ ^[0-9a-f]{40}$ ]] || die "RELEASE does not name a commit"
    gzip -dc "$IN/images.tar.gz" | docker load || die "the images were not loaded"
    echo "LOADED release $SHA. Nothing was started. Next: unpack medicuria-source.tar.gz into its own folder and deploy from there." ;;
  *) usage ;;
esac

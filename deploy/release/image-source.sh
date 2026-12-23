# Read by deploy.sh and build-images.sh: which source an image is made of, and whether an image on this machine was made from the release at hand.
# Needs REG (registers/published-images.json), REPO (the folder of the release) and SHA.
IMAGE_PREFIX=ghcr.io/opeshealth/medicuria-
RELEASES=${MEDICURIA_RELEASES_DIR:-${MEDICURIA_LIVE_ROOT:-/opt/medicuria}/releases}
image_paths() { # <image>: the paths of the published image list, without the files that only say how the list is published
  awk -F'"' -v want="$1" '$2=="image"{i=$4; sub(/.*medicuria-/,"",i); p=0} $2=="paths"{p=1; next} /\]/{p=0} p&&$2!=""&&i==want{print $2}' "$REG" \
    | grep -vE '^(registers/published-images\.json|\.github/)' || true
}
source_sum() { # <release folder> <image>: one checksum over the names and contents of its source; nothing when there is none
  local paths
  mapfile -t paths < <(image_paths "$2")
  [ "${#paths[@]}" -gt 0 ] || return 0
  ( cd "$1" || exit 0
    # shellcheck disable=SC2086 # a path of the list may hold a *
    for p in "${paths[@]}"; do find ${p%/} -type d \( -name node_modules -o -name target -o -name .next \) -prune -o -type f -print0 2>/dev/null || true; done \
      | LC_ALL=C sort -zu | xargs -0 -r sha256sum ) | { IFS= read -r first || exit 0; { echo "$first"; cat; } | sha256sum | cut -d' ' -f1; }
}
revision_of() { docker image inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$1" 2>/dev/null || true; }
folder_of() { # <commit>: its release folder; folders and labels may carry the commit shortened (at least 7 signs). Nothing when none or several fit
  local d n hit=""
  [[ "$1" =~ ^[0-9a-f]{7,40}$ ]] || return 0
  for d in "$RELEASES"/*/; do
    n=$(basename "$d"); [[ "$n" =~ ^[0-9a-f]{7,40}$ ]] || continue
    case "$1" in "$n"*) ;; *) case "$n" in "$1"*) ;; *) continue ;; esac ;; esac
    [ -z "$hit" ] || return 0
    hit=$RELEASES/$n
  done
  echo "$hit"
}
# An image counts as made from this release when its label names the commit, or names an earlier release whose folder is still here and holds exactly the
# same source for this image. Anything else, "unknown" too, does not count.
made_here() { # <image> <reference>
  local rev old a b
  rev=$(revision_of "$2" | tr -d '\r')
  [ "$rev" != "$SHA" ] || return 0
  old=$(folder_of "$rev"); [ -n "$old" ] || return 1
  a=$(source_sum "$old" "$1"); b=$(source_sum "$REPO" "$1")
  [ -n "$a" ] && [ "$a" = "$b" ]
}

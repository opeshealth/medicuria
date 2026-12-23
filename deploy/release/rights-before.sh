#!/bin/sh
# The rights of the staff accounts from before a release, kept beside the files themselves on the secrets volume. Run by deploy.sh (save) and by the two
# rollback scripts (restore), in the secrets-init container, read from stdin because an earlier release does not have this file:
#   sh -s save|restore <stamp of the deploy>
# An earlier service refuses a whole sign-in that carries a right it does not know, so going back must take the added rights out of the accounts again.
# Restore: every line of before comes back; an account, service login or roster entry that was added since stays, because running services may use it.
set -eu
DO=$1; STAMP=$2; S=${MEDICURIA_SECRETS_DIR:-/secrets}; B=$S/.rights-before; umask 077
FILES="issuer/personas.txt staff-signin/personas.txt clinical-core/roster.txt seed/ops_roster.txt seed/ops_grants.txt"
case "$DO" in
  save)
    mkdir -p "$B"; rm -f "$B/stamp"
    for f in $FILES; do t=$B/$(printf %s "$f" | tr / _); rm -f "$t"; [ ! -f "$S/$f" ] || cat "$S/$f" > "$t"; done
    echo "$STAMP" > "$B/stamp"; echo "rights before the release: kept" ;;
  restore)
    [ "$(cat "$B/stamp" 2>/dev/null || true)" = "$STAMP" ] || { echo "the rights kept are not those of $STAMP; nothing was changed" >&2; exit 1; }
    for f in $FILES; do
      t=$B/$(printf %s "$f" | tr / _); [ -s "$t" ] && [ -f "$S/$f" ] || continue
      # Written in place, so owner and mode stay. The key is what stands before the first | = or space.
      awk '{k=$0; sub(/[|= ].*/,"",k)} NR==FNR{had[k]=1; print; next} k!="" && k!~/^#/ && !(k in had)' "$t" "$S/$f" > "$B/new"
      cat "$B/new" > "$S/$f"; rm -f "$B/new"
    done
    echo "rights before the release: put back" ;;
  *) echo "usage: rights-before.sh save|restore <stamp>" >&2; exit 2 ;;
esac

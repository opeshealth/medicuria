#!/bin/sh
# Gives clinical-core and pharmacy-core their own key to check a second person's PIN. Each key is derived from the unlock secret of staff sign-in, so it
# can neither unlock a screen nor sign another kind of proof. Run by staff-signin-init.sh, and alone on a running hospital (deploy/release/deploy.sh),
# where it touches nothing else (no persona button, staff ID, login name or database). Prints "witness keys: changed" or "unchanged"; after "changed",
# recreate the two services. No key is ever printed.
set -eu
S=${1:-/secrets}; STATE=unchanged
UNLOCK=$(sed -n "s/^export MEDICURIA_SIGNIN_UNLOCK_SECRET='\(.*\)'$/\1/p" "$S/staff-signin/service.env")
[ "${#UNLOCK}" -ge 32 ] || { echo "no unlock secret of staff sign-in: run staff-signin-init.sh first" >&2; exit 1; }
# service folder | what the key signs | setting that names the file | what does not work without it
key() {
  E="$S/$1/service.env"; W="$S/$1/witness_proof_key"
  if [ ! -f "$E" ] || ! command -v openssl >/dev/null 2>&1; then echo "witness PIN key of $1 not written: $4" >&2; return 0; fi
  K=$(printf '%s' "$2" | openssl dgst -sha256 -hmac "$UNLOCK" -r | cut -d' ' -f1)
  if [ "$(cat "$W" 2>/dev/null || true)" != "$K" ]; then
    rm -f "$W"; (umask 077; printf '%s\n' "$K" > "$W"); STATE=changed
  fi
  chown 10001:10001 "$W" 2>/dev/null || [ "$(id -u)" != 0 ]
  chmod 400 "$W"
  if ! grep -q "$3" "$E"; then
    [ -z "$(tail -c1 "$E")" ] || echo >> "$E"
    echo "export $3='/run/medicuria/witness_proof_key'" >> "$E"; STATE=changed
  fi
}
key clinical-core medicuria-medication-witness-v1 MEDICURIA_M09_WITNESS_PROOF_KEY_FILE "the witness of a dose confirms from their own sign-in"
key pharmacy-core medicuria-pharmacy-witness-v1 MEDICURIA_M13_WITNESS_PROOF_KEY_FILE "a controlled medicine cannot be handed over at the pharmacy"
echo "witness keys: $STATE"

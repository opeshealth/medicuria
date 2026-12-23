#!/usr/bin/env bash
# The settings of one hospital installation, kept in one file outside the release folder so that every later command uses the same values.
# Written by install-hospital.sh, read by upgrade.sh, restore-server.sh and install-hospital.sh itself (they "source" this file).
# The file: MEDICURIA_HOSPITAL_ENV, default /opt/medicuria/hospital.env. One MEDICURIA_NAME=value per line; the values are read as text and never run
# as commands. A value set for the command itself wins. An installation without the file (every one made before it existed) works as before.
# The file names places and choices; it holds no password and no passphrase.
MEDICURIA_SETTINGS_FILE="${MEDICURIA_HOSPITAL_ENV:-/opt/medicuria/hospital.env}"

medicuria_load_settings() {
  [ -f "$MEDICURIA_SETTINGS_FILE" ] || return 0
  local line name value
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"; line="${line#export }"; name="${line%%=*}"
    [[ "$name" =~ ^MEDICURIA_[A-Z0-9_]+$ ]] && [ "$line" != "$name" ] || continue
    value="${line#*=}"
    case "$value" in \"*\"|\'*\') value="${value:1:${#value}-2}" ;; esac
    [ -n "${!name+set}" ] || export "$name=$value"
  done < "$MEDICURIA_SETTINGS_FILE"
}

# When the certificate of the address staff open ends (UTC, ISO 8601); nothing when no address is set or it does not answer.
# Behind a proxy with a certificate of its own this is not the certificate the services see, so only the server itself can look.
medicuria_public_certificate_end() {
  [[ "${MEDICURIA_SYNTHETIC_ISSUER:-}" =~ ^https://([A-Za-z0-9.-]+)(:([0-9]+))?(/|$) ]] || return 0
  local host="${BASH_REMATCH[1]}" port="${BASH_REMATCH[3]:-443}" ends
  ends="$(timeout 20 openssl s_client -connect "$host:$port" -servername "$host" </dev/null 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)"
  [ -z "$ends" ] || date -u -d "$ends" +%Y-%m-%dT%H:%M:%SZ
}

# Every MEDICURIA_ setting of this run, without the ones that hold a secret, allow a deletion or belong to one run only.
medicuria_save_settings() {
  local name tmp="$MEDICURIA_SETTINGS_FILE.new"
  ( umask 077
    echo "# Settings of this hospital's installation, written by install-hospital.sh on $(date -u +%Y-%m-%dT%H:%M:%SZ)."
    for name in $(compgen -e MEDICURIA_ | sort); do
      case "$name" in
        MEDICURIA_BACKUP_PASSPHRASE_FILE) ;;
        *WIPE*|*SECRET*|*PASSWORD*|*PASSPHRASE*|*TOKEN*|MEDICURIA_SYNTHETIC_TIMEOUT|MEDICURIA_IMAGE_TAG|MEDICURIA_REVISION|MEDICURIA_HOSPITAL_ENV|MEDICURIA_DEMO_DATA_DIR) continue ;;
      esac
      case "${!name}" in *$'\n'*) echo "refused: $name holds a line break" >&2; exit 1 ;; esac
      printf '%s=%s\n' "$name" "${!name}"
    done ) > "$tmp" && chmod 600 "$tmp" && mv -f -- "$tmp" "$MEDICURIA_SETTINGS_FILE"
}

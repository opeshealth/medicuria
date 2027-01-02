#!/usr/bin/env bash
# Is this installation in hospital mode, and do its settings allow that? Read ("source") by the release, going-back, update and restore scripts.
# Hospital mode: MEDICURIA_PROFILE=hospital in the settings (docs/spec/09-operations.md, "Hospital mode"). It is never a way around the declaration of a
# test installation: with one test switch beside it nothing starts. Prints names of settings, never values.
# The same list as TEST_SWITCHES in apps/web/lib/deployment-mode.mjs and Issuer.java; a test compares them.
MEDICURIA_TEST_SWITCHES="MEDICURIA_TEST_DEPLOYMENT MEDICURIA_SYNTHETIC_DATA_ACK MEDICURIA_DEMO_LOGIN MEDICURIA_SYNTHETIC_IN_PROCESS MEDICURIA_SYNTHETIC_DEMO_TITLES MEDICURIA_SYNTHETIC_DEMO_PERSONAS MEDICURIA_SYNTHETIC_JOB_CLINICIANS MEDICURIA_DEMO_IMPORT_V4"
MEDICURIA_GATED_MODULES="M07 M08 M09 M10 M11 M12 M13 M14 M15 M17 M18 M19 M20 M36"

medicuria_hospital_mode() { [ "${MEDICURIA_PROFILE:-}" = hospital ]; }

# A word that only fills the place of a reference: the same rule as AuthorizationReference of clinical-core.
medicuria_placeholder() {
  local low joined
  low=$(printf '%s' "$1" | tr 'A-Z' 'a-z'); joined=$(printf '%s' "$low" | tr -cd 'a-z0-9')
  [ "$(printf '%s' "$joined" | fold -w1 | sort -u | grep -c .)" -ge 3 ] || return 0
  case "$joined" in *synthetic*|*notauthori*|*unauthori*|*changeme*|*replaceme*|*placeholder*) return 0 ;; esac
  printf '%s\n' "$low" | tr -cs 'a-z0-9' '\n' | sed 's/[0-9]*$//' | grep -cxE 'synthetic|synth|tests?|testing|ci|example|sample|todo|tbd|dummy|fake|demo|none|null' >/dev/null
}
medicuria_reference_ok() { [[ "$1" =~ ^[A-Za-z0-9][A-Za-z0-9:/_.-]{7,127}$ ]] && ! medicuria_placeholder "$1"; }

# One line for each reason why these settings may not run in hospital mode; nothing when they may.
medicuria_hospital_refusals() {
  local n v today
  for n in $MEDICURIA_TEST_SWITCHES; do
    case "${!n:-}" in ''|0|false) ;; *) echo "$n belongs to a test installation" ;; esac
  done
  medicuria_reference_ok "${MEDICURIA_HOSPITAL_AUTHORIZATION_REF:-}" || echo "MEDICURIA_HOSPITAL_AUTHORIZATION_REF is missing, or not the reference of a written authorisation (8 to 128 letters, digits and : / _ . -)"
  v=${MEDICURIA_HOSPITAL_AUTHORIZATION_DATE:-}; today=$(date -u -d '+1 hour' +%Y-%m-%d)
  if ! [[ "$v" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || [ "$(date -u -d "$v" +%Y-%m-%d 2>/dev/null)" != "$v" ]; then echo "MEDICURIA_HOSPITAL_AUTHORIZATION_DATE is missing or not a day (YYYY-MM-DD)"
  elif [[ "$v" > "$today" ]]; then echo "MEDICURIA_HOSPITAL_AUTHORIZATION_DATE is still to come"; fi
  v=${MEDICURIA_HOSPITAL_AUTHORIZATION_JOB:-}
  # The clinical service checks the letters exactly (with accents); here only what would break a settings file.
  if [ "${#v}" -lt 3 ] || [ "${#v}" -gt 100 ] || [[ "$v" == *[\"\$\`\\\;\|\&\<\>=]* ]] || [[ "$v" == *$'\n'* ]] || medicuria_placeholder "$v"; then echo "MEDICURIA_HOSPITAL_AUTHORIZATION_JOB is missing or not a job"; fi
  [[ "${MEDICURIA_SYNTHETIC_ISSUER:-}" =~ ^https://[a-z0-9.-]+(:[0-9]+)?/oidc$ ]] && ! [[ "${MEDICURIA_SYNTHETIC_ISSUER}" =~ \.(test|invalid|example|localhost)(:[0-9]+)?/ ]] \
    || echo "MEDICURIA_SYNTHETIC_ISSUER is not the public address of this hospital (https://<name>/oidc)"
  for n in $MEDICURIA_GATED_MODULES; do
    v=MEDICURIA_${n}_ENABLED; case "${!v:-}" in
      true) v=MEDICURIA_${n}_AUTHORIZATION_REF; medicuria_reference_ok "${!v:-}" || echo "$v is missing or not a reference, and module $n is in use" ;;
      false) [ "$n" != M19 ] || echo "MEDICURIA_M19_ENABLED=false: billing would be off and nobody would wait for a payment" ;;
      *) echo "MEDICURIA_${n}_ENABLED is not answered: true (in use, with its reference) or false" ;;
    esac
  done
}
# 0 in hospital mode with settings that allow it, 1 outside hospital mode. Refused settings end the script that reads this file.
medicuria_hospital_guard() {
  medicuria_hospital_mode || return 1
  local why; why=$(medicuria_hospital_refusals)
  [ -z "$why" ] || { echo "refused: hospital mode is set, and these settings do not allow it. Nothing was changed." >&2; sed 's/^/  /' <<<"$why" >&2; exit 2; }
}
# The mode of the keys and the mode of the settings must be the same one. <what init/hospital-mode.sh said>
medicuria_mode_agrees() {
  case "$(tr -d '\r\n ' <<<"$1")" in
    hospital) medicuria_hospital_mode || { echo "refused: the keys of this installation are in hospital mode, and the settings do not say MEDICURIA_PROFILE=hospital. Nothing was changed." >&2; return 1; } ;;
    *) ! medicuria_hospital_mode || { echo "refused: the settings say hospital mode, and the keys of this installation do not. Make the switch with deploy/live/hospital-mode.sh. Nothing was changed." >&2; return 1; } ;;
  esac
}

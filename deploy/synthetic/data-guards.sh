#!/usr/bin/env bash
# Shared by up.sh, e2e/up-e2e.sh and upgrade.sh (they "source" this file from deploy/synthetic). It answers two questions before a script
# touches the stack:
#   1. May this run delete the stack's data?   Only when somebody asked for exactly that. The default is always: keep everything.
#   2. Does this stack keep its database in the named volume "pgdata"?   Then every compose call must say so (compose.pgdata.yaml).
# Nothing here deletes anything. "docker compose down -v" deletes the database, the secrets (with the key that opens patient data), the
# backups and the backup key; the scripts run it only after medicuria_decide_wipe has said yes.

MEDICURIA_GUARD_PROJECT="${COMPOSE_PROJECT_NAME:-${MEDICURIA_SYNTHETIC_PROJECT:-medicuria-synthetic}}"

# True when this machine already has volumes or containers of the stack, in other words: when there may be data to lose.
medicuria_stack_has_data() {
  local found
  found="$(docker volume ls -q --filter "label=com.docker.compose.project=$MEDICURIA_GUARD_PROJECT" 2>/dev/null
           docker ps -aq --filter "label=com.docker.compose.project=$MEDICURIA_GUARD_PROJECT" 2>/dev/null)"
  [ -n "$found" ]
}

# Prints why this is the live hospital stack and returns 0, or returns 1. Three signs, any one is enough:
#   MEDICURIA_LIVE=1 is set; the live overlay (compose.live.yaml) is named for this run; or the containers that are running now were
#   started with the live overlay (Docker remembers the compose files of every container, so this still works when a setting is forgotten).
medicuria_stack_is_live() {
  if [ "${MEDICURIA_LIVE:-}" = 1 ]; then echo "MEDICURIA_LIVE=1 is set"; return 0; fi
  local overlay
  medicuria_overlays=${MEDICURIA_SYNTHETIC_EXTRA_COMPOSE:-}; for overlay in ${medicuria_overlays//,/ }; do
    case "$(basename -- "$overlay")" in
      *live*) echo "the live overlay ${overlay} is in use"; return 0 ;;
    esac
  done
  if docker ps -a --filter "label=com.docker.compose.project=$MEDICURIA_GUARD_PROJECT" \
       --format '{{.Label "com.docker.compose.project.config_files"}}' 2>/dev/null | grep -q 'compose\.live'; then
    echo "its containers were started with compose.live.yaml"; return 0
  fi
  return 1
}

# Decides whether this run may delete the stack. Sets MEDICURIA_WIPE (1 = delete everything first, 0 = keep everything) and
# MEDICURIA_HAD_DATA (1 = the stack existed before this run). Ends the script with exit 2 when a wipe was asked for but is not allowed.
medicuria_decide_wipe() {
  local live
  MEDICURIA_WIPE=0; MEDICURIA_HAD_DATA=0
  if medicuria_stack_has_data; then MEDICURIA_HAD_DATA=1; fi
  if [ "${MEDICURIA_SYNTHETIC_WIPE:-}" = yes-delete-everything ]; then
    if live="$(medicuria_stack_is_live)"; then
      if [ "${MEDICURIA_LIVE_WIPE:-}" != yes-delete-the-live-hospital-data ]; then
        echo "refused: this is the live hospital stack ($live). MEDICURIA_SYNTHETIC_WIPE alone does not delete it."
        echo "         Nothing was changed. Use upgrade.sh to update it. To really delete the live database, its keys and its backups,"
        echo "         take a backup first and then also set MEDICURIA_LIVE_WIPE=yes-delete-the-live-hospital-data."
        exit 2
      fi
      echo "WARNING: deleting the LIVE hospital stack ($live): database, secrets, keys and backups."
    fi
    MEDICURIA_WIPE=1
    return 0
  fi
  # A stack that people are using holds data they entered. The file .pilot-keep (made by hand: touch deploy/synthetic/.pilot-keep) stops
  # the start scripts altogether; upgrade.sh updates such a stack.
  if [ -f ./.pilot-keep ]; then
    echo "refused: .pilot-keep is present, so this stack keeps its data. Use upgrade.sh, or set MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything to wipe it."
    exit 2
  fi
  if [ "$MEDICURIA_HAD_DATA" = 1 ]; then
    echo "This stack already holds data. Nothing is deleted: the database, the secrets and the backups stay as they are,"
    echo "and the services are started or refreshed on top of them."
    echo "(To start again from nothing, set MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything. That deletes the database, the keys and the backups.)"
  fi
  return 0
}

# True when the stack keeps its database in the named volume "pgdata" (compose.pgdata.yaml): either the volume already exists, or
# MEDICURIA_SYNTHETIC_PGDATA=1 asks for it on a new stack. Never with the failover set, which has its own named volumes (compose.ha.yaml).
# An existing stack is moved to the named volume by hand, once: deploy/recovery/NAMED_DATABASE_VOLUME.md.
medicuria_uses_pgdata() {
  [ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] && return 1
  [ "${MEDICURIA_SYNTHETIC_PGDATA:-}" = 1 ] && return 0
  docker volume inspect "${MEDICURIA_GUARD_PROJECT}_pgdata" >/dev/null 2>&1
}

# Asking for the named volume on a stack that already holds its data in a nameless volume would start an EMPTY database beside the real
# one. Refused (exit 2) until the data has been moved; a wipe (MEDICURIA_WIPE=1) or a new stack has nothing to move.
medicuria_refuse_unmoved_pgdata() {
  [ "${MEDICURIA_SYNTHETIC_PGDATA:-}" = 1 ] || return 0
  [ "${MEDICURIA_SYNTHETIC_FAILOVER:-}" = 1 ] && return 0
  [ "${MEDICURIA_WIPE:-0}" = 1 ] && return 0
  docker volume inspect "${MEDICURIA_GUARD_PROJECT}_pgdata" >/dev/null 2>&1 && return 0
  medicuria_stack_has_data || return 0
  echo "refused: MEDICURIA_SYNTHETIC_PGDATA=1 asks for the named database volume, but this stack already holds data and that volume does"
  echo "         not exist yet. Starting now would give an empty database. Move the data first: deploy/recovery/NAMED_DATABASE_VOLUME.md"
  exit 2
}

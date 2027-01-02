#!/usr/bin/env bash
# Runs backup-nightly.sh once every night, from the crontab of the user who calls this script. That user must be allowed to run docker.
# Nothing else schedules backup-nightly.sh: without this line (or a scheduler of your own) no nightly backup is ever taken.
#   backup-schedule.sh             show the line that would be installed; change nothing
#   backup-schedule.sh --install   add the line, or replace the one installed earlier. Every other job in the crontab is kept.
#   backup-schedule.sh --remove    take the line out again
# Settings (the same two backup-nightly.sh needs, plus the time):
#   MEDICURIA_BACKUP_DIR               folder for the backup sets, outside the repository, ideally on another disk
#   MEDICURIA_BACKUP_PASSPHRASE_FILE   file whose first line is the backup passphrase (chmod 600, never inside the backup folder)
#   MEDICURIA_BACKUP_AT                HH:MM in the server's own time. Default 01:15.
#   MEDICURIA_BACKUP_NETWORK_DIR       optional: second place for every set, a mounted network share (existing folder)
#   MEDICURIA_BACKUP_OFFSITE_DIR       optional: a place outside the building, mounted as a folder
#   MEDICURIA_HOSPITAL_ENV             optional: the installation settings, when they are not in /opt/medicuria/hospital.env. They are read every
#                                      night, so a second place added there later is used without installing the line again.
#   MEDICURIA_BACKUP_KEEP_DAYS         optional: days to keep (backup-nightly.sh keeps 14 by default)
# A night that fails writes a FAIL line into <backup folder>/medicuria-backup.log and leaves no .sha256 file for that night. When the
# server can send mail to the crontab's owner (MAILTO), cron also mails one line on a failed night, and nothing on a good one.
# Windows (Git Bash) has no crontab: use Task Scheduler there (docs/program/handoffs/ui-v24-2026-12-05/backup-restore.md).
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd -P)"
# Started through the link of the running release, the schedule keeps the link: after the next release it runs that release's script, and a release
# folder that is cleared away later does not take the nightly backup with it.
CURRENT="${MEDICURIA_LIVE_ROOT:-/opt/medicuria}/current/deploy/synthetic"
if [ "$(cd "$CURRENT" 2>/dev/null && pwd -P)" = "$HERE" ]; then HERE="$CURRENT"; fi
MARK="# medicuria-nightly-backup"
die() { echo "refused: $*" >&2; exit 2; }

MODE="${1:-}"
case "$MODE" in ""|--install|--remove) ;; *) die "unknown option $MODE (use --install, --remove or nothing)" ;; esac
command -v crontab >/dev/null 2>&1 || die "this machine has no crontab command"

# The crontab as it is now. An error other than "this user has no crontab yet" stops everything: writing a new crontab then would
# throw away jobs that could not be read.
current="$(crontab -l 2>&1)"; rc=$?
if [ "$rc" -ne 0 ]; then
  case "$current" in *"no crontab"*) current="" ;; *) die "cannot read the current crontab: $current" ;; esac
fi
others="$(printf '%s\n' "$current" | grep -vF -- "$MARK" || true)"
write() { if [ -n "$1" ]; then printf '%s\n' "$1" | crontab -; else printf '' | crontab -; fi; }

if [ "$MODE" = --remove ]; then
  write "$others" || die "crontab did not accept the change"
  echo "The nightly backup line was removed. No nightly backup is scheduled now."
  exit 0
fi

[ -n "${MEDICURIA_BACKUP_DIR:-}" ] && [ -d "$MEDICURIA_BACKUP_DIR" ] || die "MEDICURIA_BACKUP_DIR is not set or is not an existing folder"
DIR="$(cd "$MEDICURIA_BACKUP_DIR" && pwd -P)" || die "cannot resolve MEDICURIA_BACKUP_DIR"
PASSFILE="${MEDICURIA_BACKUP_PASSPHRASE_FILE:-}"
[ -n "$PASSFILE" ] && [ -f "$PASSFILE" ] || die "MEDICURIA_BACKUP_PASSPHRASE_FILE is not set or is not an existing file"
PASSFILE="$(cd "$(dirname -- "$PASSFILE")" && pwd -P)/$(basename -- "$PASSFILE")" || die "cannot resolve MEDICURIA_BACKUP_PASSPHRASE_FILE"
AT="${MEDICURIA_BACKUP_AT:-01:15}"
[[ "$AT" =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]] || die "MEDICURIA_BACKUP_AT must be a time as HH:MM, for example 01:15"
HOUR=$((10#${BASH_REMATCH[1]})); MINUTE=$((10#${BASH_REMATCH[2]}))
KEEP=""
if [ -n "${MEDICURIA_BACKUP_KEEP_DAYS:-}" ]; then
  case "$MEDICURIA_BACKUP_KEEP_DAYS" in *[!0-9]*) die "MEDICURIA_BACKUP_KEEP_DAYS must be a whole number of days" ;; esac
  KEEP=" MEDICURIA_BACKUP_KEEP_DAYS=$MEDICURIA_BACKUP_KEEP_DAYS"
fi
# The folder with images and attachments goes into the nightly set when it is named here.
DOCS="${MEDICURIA_DOCUMENT_STORE_HOST_DIR:-}"; DOCSET=""
if [ -n "$DOCS" ]; then
  [ -d "$DOCS" ] || die "MEDICURIA_DOCUMENT_STORE_HOST_DIR is not an existing folder"
  DOCS="$(cd "$DOCS" && pwd -P)"; DOCSET=" MEDICURIA_DOCUMENT_STORE_HOST_DIR='$DOCS'"
fi
# Second places and the installation settings, only when they are named.
MORE=""; MORE_PATHS=()
for name in MEDICURIA_BACKUP_NETWORK_DIR MEDICURIA_BACKUP_OFFSITE_DIR MEDICURIA_HOSPITAL_ENV; do
  value="${!name:-}"; [ -n "$value" ] || continue
  [ -e "$value" ] || die "$name does not exist: $value"
  value="$(cd "$(dirname -- "$value")" && pwd -P)/$(basename -- "$value")" || die "cannot resolve $name"
  MORE+=" $name='$value'"; MORE_PATHS+=("$value")
done
# cron reads % as a line break and the paths sit between single quotes, so neither character may be in a path.
for path in "$DIR" "$PASSFILE" "$HERE" "$DOCS" ${MORE_PATHS[@]+"${MORE_PATHS[@]}"}; do
  case "$path" in *"'"*|*%*|*$'\n'*) die "a path with a quote, a percent sign or a line break cannot be scheduled: $path" ;; esac
done

LINE="$MINUTE $HOUR * * * PATH=/usr/local/bin:/usr/bin:/bin MEDICURIA_BACKUP_DIR='$DIR' MEDICURIA_BACKUP_PASSPHRASE_FILE='$PASSFILE'$KEEP$DOCSET$MORE bash '$HERE/backup-nightly.sh' >/dev/null 2>&1 || echo 'Medicuria nightly backup FAILED. Read $DIR/medicuria-backup.log' $MARK"

if [ "$MODE" = --install ]; then
  if [ -n "$others" ]; then write "$others"$'\n'"$LINE"; else write "$LINE"; fi || die "crontab did not accept the change"
  echo "Installed. The backup runs every night at $AT (server time):"
  echo "$LINE"
  echo "Check tomorrow: $DIR/medicuria-backup.log must end with a 'done' line, and a new medicuria-<date>.sha256 file must be there."
else
  echo "Nothing was changed. This line would be installed with --install (every night at $AT, server time):"
  echo "$LINE"
fi

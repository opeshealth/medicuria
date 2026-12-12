#!/usr/bin/env bash
# Unit checks for restore-drill.sh helpers. No Docker, no database: run with `bash deploy/synthetic/tests/restore_drill_test.sh`.
# Independent review 2026-12-09 report 01 R1: the drill counted ' TABLE [^D]' (also grants and comments) and could not see a missing database.
set -u
HERE="$(cd "$(dirname "$0")" && pwd -P)"
MEDICURIA_RESTORE_DRILL_LIB=1 . "$HERE/../restore-drill.sh"
fails=0
check() { if [ "$2" = "$3" ]; then echo "ok   $1"; else echo "FAIL $1: expected [$2] got [$3]"; fails=$((fails+1)); fi; }

LISTING=';
; Archive created at 2026-12-07 02:00:01 UTC
;     dbname: clinical_synthetic_test
3; 2615 16386 SCHEMA - medicuria_clinical postgres
220; 1259 16390 TABLE medicuria_clinical encounters postgres
221; 1259 16400 TABLE medicuria_clinical "table with space" postgres
222; 1259 16401 TABLE public notes postgres
4101; 0 16390 TABLE DATA medicuria_clinical encounters postgres
4102; 0 16400 TABLE DATA medicuria_clinical "table with space" postgres
5001; 0 0 ACL - TABLE encounters postgres
5002; 0 0 COMMENT medicuria_clinical TABLE encounters postgres
5003; 3256 16500 POLICY medicuria_clinical encounters encounters_cell postgres
5004; 0 0 ACL medicuria_clinical TABLE notes postgres'
check "counts TABLE entries only, not data, grants, comments or policies" 3 "$(printf '%s\n' "$LISTING" | archive_table_count)"
check "empty listing counts zero" 0 "$(printf '' | archive_table_count)"

check "no database missing" "" "$(missing_databases $'audit_synthetic_test\nclinical_synthetic_test' 20261207T020001Z medicuria-20261207T020001Z-audit_synthetic_test.dump medicuria-20261207T020001Z-clinical_synthetic_test.dump)"
check "reports a listed database with no dump" "signin_synthetic_test" "$(missing_databases $'audit_synthetic_test\nsignin_synthetic_test' 20261207T020001Z medicuria-20261207T020001Z-audit_synthetic_test.dump)"

check "globals file is not a dump" "globals" "$(set_member_kind medicuria-20261207T020001Z-globals.sql 20261207T020001Z)"
check "database list is not a dump" "databases" "$(set_member_kind medicuria-20261207T020001Z-databases.txt 20261207T020001Z)"
check "dump is a dump" "dump" "$(set_member_kind medicuria-20261207T020001Z-audit_synthetic_test.dump 20261207T020001Z)"

# Encrypted sets (backup-nightly.sh since 12 December 2026): the same kinds with .enc, plus the secrets archive.
check "encrypted dump is a dump" "dump" "$(set_member_kind medicuria-20261207T020001Z-audit_synthetic_test.dump.enc 20261207T020001Z)"
check "encrypted globals file is globals" "globals" "$(set_member_kind medicuria-20261207T020001Z-globals.sql.enc 20261207T020001Z)"
check "secrets archive is secrets, not a dump" "secrets" "$(set_member_kind medicuria-20261207T020001Z-secrets.tar.gz.enc 20261207T020001Z)"
check "an unencrypted secrets archive is not accepted" "unknown" "$(set_member_kind medicuria-20261207T020001Z-secrets.tar.gz 20261207T020001Z)"
check "an encrypted dump counts for its database" "" "$(missing_databases $'audit_synthetic_test' 20261207T020001Z medicuria-20261207T020001Z-audit_synthetic_test.dump.enc)"
check "database of an encrypted dump" "audit_synthetic_test" "$(dump_database medicuria-20261207T020001Z-audit_synthetic_test.dump.enc 20261207T020001Z)"
check "database of an unencrypted dump" "audit_synthetic_test" "$(dump_database medicuria-20261207T020001Z-audit_synthetic_test.dump 20261207T020001Z)"
# plain: an unencrypted member is passed through, an encrypted one is opened with the passphrase and refused with a wrong one.
SCRATCH="$(mktemp -d)"; DIR="$SCRATCH"
printf 'CREATE ROLE drill_check;\n' >"$SCRATCH/clear.sql"
MEDICURIA_BACKUP_PASSPHRASE='drill test passphrase 2026' openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -salt -pass env:MEDICURIA_BACKUP_PASSPHRASE <"$SCRATCH/clear.sql" >"$SCRATCH/sealed.sql.enc"
DRILL_PASS=''; check "plain passes an unencrypted member through" "CREATE ROLE drill_check;" "$(plain clear.sql)"
DRILL_PASS='drill test passphrase 2026'; check "plain opens an encrypted member" "CREATE ROLE drill_check;" "$(plain sealed.sql.enc)"
DRILL_PASS='a wrong passphrase'; if plain sealed.sql.enc 2>/dev/null | grep -q 'CREATE ROLE'; then r=1; else r=0; fi
check "plain does not open an encrypted member with a wrong passphrase" 0 "$r"
rm -f -- "$SCRATCH/clear.sql" "$SCRATCH/sealed.sql.enc"; rmdir -- "$SCRATCH"

grep -q 'docker rm -f -v' "$HERE/../restore-drill.sh"; check "cleanup removes the drill container's anonymous volume" 0 "$?"
if grep -q -- '--no-owner\|--no-acl' "$HERE/../restore-drill.sh"; then r=1; else r=0; fi
check "restores owners and grants (roles come from the globals export)" 0 "$r"

[ "$fails" -eq 0 ] && echo "PASS" || { echo "FAIL ($fails)"; exit 1; }

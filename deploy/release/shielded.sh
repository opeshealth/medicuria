#!/usr/bin/env bash
# Sourced by deploy.sh and deploy-release.sh. A lost SSH session or Ctrl-C reaches every program of the terminal at once and would cut a migration or a
# swap in the middle. shielded <command> runs it out of the reach of the terminal, waits for it, hands the first HUP, INT or TERM to that one process
# only, and gives its exit code. Bash there lets the step at hand finish and then ends by its own trap.
shielded() {
  local rc again m=0
  SHIELDED=""; SHIELDED_SENT=""
  case $- in *m*) m=1 ;; esac
  hand_on() {
    [ -z "$SHIELDED_SENT" ] || return 0
    SHIELDED_SENT=$1; echo "stopped by $1: the step at hand is finished first, then the way back. Do not end it a second time" >&2 || true
    [ -z "$SHIELDED" ] || kill -s "$1" "$SHIELDED" 2>/dev/null || true
  }
  trap 'hand_on HUP' HUP; trap 'hand_on INT' INT; trap 'hand_on TERM' TERM
  trap '' TTOU   # a program of the group that sets the terminal must not be put to sleep for it
  set -m         # a process group of its own, in which INT is not ignored
  RELEASE_SHIELD=1 "$@" </dev/null &
  SHIELDED=$!
  [ "$m" = 1 ] || set +m
  trap '' PIPE
  [ -z "$SHIELDED_SENT" ] || kill -s "$SHIELDED_SENT" "$SHIELDED" 2>/dev/null || true
  while :; do
    rc=0; wait "$SHIELDED" || rc=$?
    kill -0 "$SHIELDED" 2>/dev/null || break
  done
  if [ -n "$SHIELDED_SENT" ]; then again=0; wait "$SHIELDED" 2>/dev/null || again=$?; [ "$again" = 127 ] || rc=$again; fi   # not the code of the interrupted wait
  return "$rc"
}

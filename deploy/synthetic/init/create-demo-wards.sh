#!/bin/bash
# SYNTHETIC demo set-up of the wards, run from the host: ./create-demo-wards.sh [https://medicuria.hospital:13443]. The work is in create-demo-wards.mjs.
set -eu
DEMO_WEB_ORIGIN=${1:-${DEMO_WEB_ORIGIN:-https://medicuria.hospital:13443}} exec node "$(dirname "$0")/create-demo-wards.mjs"

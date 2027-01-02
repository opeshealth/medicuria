---
name: release
description: Bring verified Medicuria work to the demo and then to live, with the backup first and the way back known.
disable-model-invocation: false
argument-hint: [demo or live]
---
Release to: $ARGUMENTS

AGENTS.md section 7 holds the commands. The order never changes:

1. Everything that goes out is TESTED in the tracker and on `main`. Nothing loose in the folder.
2. Migrations and identity SQL: list them in order, each service before the web app that uses it. Say which step cannot be taken back.
3. **Demo**: build one service at a time, recreate only named services, wait for ready, staff sign-in, then the journey of the change by hand. Record `seen`.
4. **Live**: backup first, and look that it is there and not empty. Dry run. Then the release, detached, with its log. Never inside a time limit.
5. Look from outside: sign-in page, every service healthy, no new error in the logs, the version that runs is the version that was sent.
6. If a desk stands still: the version before, at once. Repair afterwards.
7. Clean up images and temporary files. Say what changed for staff, and what is not proven.

Wiping data, real patient data, money and messages to people need the owner's clear yes for exactly that.

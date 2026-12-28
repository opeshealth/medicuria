# Installation, release, going back, backup and restore

For the hospital's IT person. **One installation serves one hospital, on its own server.** This page is the map; the commands are in the linked pages. All commands run on the server in `deploy/synthetic`. The word "synthetic" is an old name and does not mean test data.

## Which page do I need?

| I want to | Page |
|---|---|
| Know what the server needs | [HARDWARE.md](../deployment-manager/operations/HARDWARE.md): at least 8 processors, 32 GB memory, 500 GB disk |
| Install a new hospital | [INSTALL-HOSPITAL.md](../deployment-manager/operations/INSTALL-HOSPITAL.md) |
| Do the daily work, or something is broken | [RUNBOOK.md](../deployment-manager/operations/RUNBOOK.md), English and French |
| Understand how a version reaches a hospital | [RELEASE-AND-DEPLOY.md](../operations/RELEASE-AND-DEPLOY.md) |
| Run a release, or go back | [deploy/release/README.md](../../deploy/release/README.md) |
| Know what is in a backup | [RECOVERY_INVENTORY.md](../../deploy/recovery/RECOVERY_INVENTORY.md) |
| Restore after losing the server | [RUNBOOK.md](../deployment-manager/operations/RUNBOOK.md), "The server is lost", and [RESTORE_SEQUENCE.md](../../deploy/recovery/RESTORE_SEQUENCE.md) |
| Make a slow server faster | [PERFORMANCE-TUNING.md](../operations/PERFORMANCE-TUNING.md) |
| Connect X-ray machines to a local picture archive | [deploy/pacs/README.md](../../deploy/pacs/README.md) |
| Set up the phone apps | [MOBILE_APPS_LIVE_CONFIGURATION.md](../deployment/MOBILE_APPS_LIVE_CONFIGURATION.md) |

## In short

**Install.** `install-hospital.sh` checks the machine, lists what is missing, then installs. It refuses a machine that already has the system.

**After the installation.** Enter the hospital's name and seal, departments, wards, beds, prices, tests, normal ranges and critical limits. Give each person a named account. Lock the accounts that came with the installation.

**Release.** One version is one commit. GitHub builds it once and the server downloads it; a server can also build it itself, or receive it on a disk where there is no internet. First comes a rehearsal on a copy of the data (`--rehearse`) and a dry run (`--dry-run`), which change nothing. The script then works in this order:

```mermaid
flowchart LR
  A[Check] --> B[Backup, read back] --> C[Download] --> D[Try the database changes on a copy]
  D --> E[Change the database and swap the services, group by group] --> F[Check sign-in]
  F -->|good| G[Done]
  E -->|failure| H[Earlier services come back]
  F -->|failure| H
```

**Demo and live.** Both are updated from a merged commit, the demo first. The same script does the work; it makes the backup, changes the database, swaps the services and checks sign-in. Never do these steps by hand.

| Where | Command |
|---|---|
| Demo, on the owner's computer, in Git Bash | `bash deploy/release/deploy.sh "$(git rev-parse HEAD)" --target demo` |
| Live, on the server, in the release folder of that commit | `bash deploy/live/deploy-release.sh <full commit>`, first with `--rehearse`, then with `--dry-run` |
| Go back, demo | `bash deploy/release/rollback.sh --target demo` |
| Go back, live | `bash deploy/live/rollback-release.sh <the commit that was deployed>` |

Choose a quiet hour for live. What the server must have ready is written at the top of each script. The address and the keys of the server are not in this repository.

**Going back.** The earlier programs return. **The database does not go back**, so nothing that staff typed is lost. Database changes only add things, so that the earlier programs can still work with them. The payment checks may be switched off after going back, because the earlier programs cannot answer them; the cash desk then checks by hand. Restoring a backup loses everything typed after it: that is a last resort and a decision of the hospital's management.

**Backup.** Every night, and before each release: all databases, the keys, the documents and the settings, encrypted. It is copied to a second place when one is set. A set is complete only when its `.sha256` file exists. **A set cannot be opened without the passphrase.** Two people keep it away from the server.

**Restore.** One database: from the Backups screen; one person asks, another approves. It goes into a separate empty database, so the working one is not changed. The whole server: `restore-server.sh`, first with `--check`. Work done after the backup is entered again from paper.

**When the system is down.** Staff write on the paper sheets printed beforehand and enter them later: [offline work](../workflows/22-offline-and-phones.md).

## Never

- Never `docker compose down -v`, and never delete a Docker volume. It deletes the records and the keys.
- Never edit a table by hand.
- Never change a file on the server. Correct it in the code and release it.
- Never keep the passphrase in the backup folder.

## Not proven yet

Installing on an empty machine, restoring a whole server on a spare machine, and going back after a finished release. Rehearse them before relying on them. See [not built, not proven](12-not-built-not-proven.md).

Step by step for the people involved: [backup, release and going back](../workflows/24-backup-release-and-going-back.md).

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

**Release.** One version is one commit. The server downloads the images that GitHub built, makes them itself from the same commit while the workflows on GitHub do not run, or receives them on a disk where there is no internet. First comes a rehearsal on a copy of the data (`--rehearse`) and a dry run (`--dry-run`), which change nothing. The script then works in this order:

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
| Live, on the server, in the release folder of that commit | `bash deploy/live/deploy-release.sh <full commit>`, first with `--rehearse`, then with `--dry-run`. Images made on the server: [release guide](../../deploy/release/README.md) |
| Go back, demo | `bash deploy/release/rollback.sh --target demo` |
| Go back, live | `bash deploy/live/rollback-release.sh <the commit that was deployed>` |

Choose a quiet hour for live. What the server must have ready is written at the top of each script. The address and the keys of the server are not in this repository.

**Going back.** The earlier programs return. **The database does not go back**, so nothing that staff typed is lost. Database changes only add things, so that the earlier programs can still work with them. The payment checks may be switched off after going back, because the earlier programs cannot answer them; the cash desk then checks by hand. Restoring a backup loses everything typed after it: that is a last resort and a decision of the hospital's management.

**Backup.** Every night, and before each release: all databases, the keys, the documents and the settings, encrypted. It is copied to a second place when one is set. A set is complete only when its `.sha256` file exists. **A set cannot be opened without the passphrase.** Two people keep it away from the server.

**Restore.** One database: from the Backups screen; one person asks, another approves. It goes into a separate empty database, so the working one is not changed. The whole server: `restore-server.sh`, first with `--check`. Work done after the backup is entered again from paper.

**Failures.** Every five minutes `error-watch.sh` reads what the services, the web server and the browsers wrote about failures. It keeps the kind, the place in the program, the version, the count and the time. **It never keeps the message of a failure, because that can hold patient data.** It runs beside the services, so it cannot slow the work of staff.

| What goes wrong | Where the IT administrator sees it |
|---|---|
| A failure in a service, the web server or a page in the browser; a service that ended and came back; too little memory | Control panel, **Server and services**, "Failures in 24 hours" |
| Ten failures within an hour (`errors_warn_per_hour`), or the watch itself has stopped | The same page, and a message |
| A service does not answer, the disk or the memory is almost full, a backup failed or is late, a certificate ends | The same page or **Backups**, and a message |
| Slow answers | In the list as `slow_answers` |
| The whole server is off | **Nobody is told.** This needs a second machine |

| Step, in `deploy/synthetic` on the server | Command |
|---|---|
| Switch on (a new hospital has it) | `MEDICURIA_BACKUP_HOST_DIR` must be in the settings file, then `MEDICURIA_HOSPITAL_ENV=<settings file> bash error-watch.sh --install` |
| Look now | `MEDICURIA_HOSPITAL_ENV=<settings file> bash error-watch.sh` |
| Switch off | the same with `--remove` |

*Optional: search failures over 30 days.* GlitchTip is a small program that speaks the Sentry protocol (MIT licence). It runs inside the hospital and needs up to 768 MB of memory: **do not start it on a server with less than 2 GB free.**

1. Put `MEDICURIA_ERRORS_DB_PASSWORD` and `MEDICURIA_ERRORS_SECRET_KEY`, each made with `openssl rand -hex 32`, in `/opt/medicuria/errors.env` (`chmod 600`).
2. `docker compose --env-file /opt/medicuria/errors.env -f compose.errors.yaml up -d`
3. From your computer: `ssh -L 8089:127.0.0.1:8089 <server>`, open `http://127.0.0.1:8089`, register the first person (after that nobody else can), make a project and copy its DSN.
4. Add `MEDICURIA_ERROR_RECEIVER_DSN=<the DSN>` to the settings file, then `MEDICURIA_HOSPITAL_ENV=<settings file> bash error-watch.sh --test`.

An address outside the hospital's own network is refused. Empty means off. To remove it: `docker compose -f compose.errors.yaml down`. The Sentry program library is not used: the services only write to their own log, so a receiver that is down can hold up nothing, and pages do not get heavier.

**When the system is down.** Staff write on the paper sheets printed beforehand and enter them later: [offline work](../workflows/22-offline-and-phones.md).

## Hospital mode

An installation starts in test mode and declares that it holds no real patient. An installation with real patients runs in hospital mode instead. A release never switches it on: a person does, once, after the hospital signed this sentence:

> "I, [name], [job] of [hospital], authorise Medicuria to hold and process the real records of our patients at [address] from [date], with the modules [list], under our reference [number]."

1. Make a backup today: `bash deploy/synthetic/backup-nightly.sh`.
2. Run `bash deploy/live/hospital-mode.sh`. It changes nothing. It says what is missing and what would change: an encrypted backup of today, a named administrator, the reference, day and job from the signed paper, yes or no with a reference for each module, no list of one-time passwords left, and forced row-level security on every table.
3. Run it with `--apply` at a quiet hour. It asks for what is missing and never fills it in. Everybody signs in again afterwards.
4. Make a new backup.

In hospital mode the sign-in by job, test accounts, test data and probes do not exist. A test switch beside hospital mode stops the start. The signing key is readable by the sign-in service only, and the key of the patient data keeps its bytes in a file of its own.

Going back: `--back` returns to test mode until the first patient is registered. After that only an earlier release of hospital mode can be put back. A server is restored with the settings of the same mode as its backup.

## Never

- Never `docker compose down -v`, and never delete a Docker volume. It deletes the records and the keys.
- Never edit a table by hand.
- Never change a file on the server. Correct it in the code and release it.
- Never keep the passphrase in the backup folder.

## Not proven yet

Installing on an empty machine, restoring a whole server on a spare machine, going back after a finished release, and the switch to hospital mode. Rehearse them before relying on them. See [not built, not proven](12-not-built-not-proven.md).

Step by step for the people involved: [backup, release and going back](../workflows/24-backup-release-and-going-back.md).

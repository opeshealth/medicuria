# Installing a hospital on its own server

One command installs everything: `deploy/synthetic/install-hospital.sh`. The folder, the databases and the containers carry the word "synthetic" in their
names for historical reasons. They keep it: a renamed database or volume would no longer be found by an existing installation.
Following this page is not a clinical or production approval. It has been tested with a pretend Docker only; **a first run on an empty machine is still to be done.**

## 1. Before
- A Linux server that meets the minimums in [HARDWARE.md](HARDWARE.md), with Docker, Docker Compose, Git, openssl and cron, and a name in the hospital's DNS.
- The internet for the first installation (images). Later updates can come on a disk: section 6.
- Two people who will each keep a copy of the backup passphrase away from the server.
- A second place for the backups: a folder of another machine mounted on this one, or a place outside the building. User 10001 must be able to write in it. A folder on a disk of this server is refused.

## 2. Install

```bash
sudo -i
export MEDICURIA_SYNTHETIC_WEB_HOST=emr.myhospital.org MEDICURIA_SYNTHETIC_WEB_PORT=443 MEDICURIA_SYNTHETIC_HTTP_PORT=80
export MEDICURIA_SYNTHETIC_BIND_ADDRESS=0.0.0.0                       # other computers of the hospital may connect
export MEDICURIA_BACKUP_DIR=/srv/backup MEDICURIA_BACKUP_PASSPHRASE_FILE=/root/medicuria-backup-passphrase
export MEDICURIA_BACKUP_NETWORK_DIR=/mnt/backup-server                # or MEDICURIA_BACKUP_OFFSITE_DIR
export MEDICURIA_BACKUP_KEY_HOLDERS="First Person, Second Person"
bash deploy/synthetic/install-hospital.sh
```

It refuses a machine that already has the stack, and lists everything that is missing before it starts anything. What a new hospital gets:

| Choice | New hospital | Existing installation |
|---|---|---|
| Sign-in | Staff ID or email with password or PIN; no job buttons | Unchanged |
| Database | In the named volume `<project>_pgdata` | Unchanged; moved by hand with [NAMED_DATABASE_VOLUME.md](../../../deploy/recovery/NAMED_DATABASE_VOLUME.md) |
| Backup | Every night at 01:15, encrypted, copied to the second place; the first one is taken at once | Unchanged; [LIVE-SERVER-STEPS.md](LIVE-SERVER-STEPS.md) |
| A service that hangs | Restarted after two failed looks, five minutes apart | Unchanged; same page |
| Memory | A limit for each service, none for the database | Unchanged; same page |
| Fictional patients | None | Unchanged |

The choices are kept in `/opt/medicuria/hospital.env`; `upgrade.sh` reads them. It holds no password.

## 3. The first two administrators
Do this on the first day, with two real people. Nobody can approve their own account.

1. Read the one-time passwords of the installed accounts with the command the installer printed (`... run --rm staff-signin-handout`). Do not send them by message.
2. Sign in as the installed IT administrator (`jobitadministrator`), open **Staff accounts** and add the first real administrator by name, with the job IT administrator. Add the second one, and the head of Human Resources with the HR job.
3. Sign in as the installed HR officer (`jobhrofficer`) and approve the three accounts. Who approves is a setting (`m33.staff.accountApprover`).
4. Each of the three signs in with the one-time password, chooses their own, and sets a PIN.
5. One new administrator then locks **every** installed account in Staff accounts. Real staff get accounts by name from now on.
6. Check: sign out, and try one of the locked accounts. It must be refused.

## 4. The hospital's own certificate
The server makes its own certificate. Browsers show a warning until each device trusts the authority file `web/ca.pem` of the secrets volume. A hospital with its own
certificate puts a reverse proxy (nginx, Caddy, IIS) in front, as the online installation does. The certificate lives in the proxy only; the certificates between the services stay.

1. Install with `MEDICURIA_SYNTHETIC_EXTRA_COMPOSE=compose.live.yaml` and `MEDICURIA_SYNTHETIC_ISSUER=https://emr.myhospital.org/oidc`. Medicuria then listens on this server only (127.0.0.1:13443).
2. nginx:

```nginx
server {
  listen 443 ssl;
  server_name emr.myhospital.org;
  ssl_certificate     /etc/ssl/hospital/fullchain.pem;
  ssl_certificate_key /etc/ssl/hospital/key.pem;
  client_max_body_size 200m;
  location / {
    proxy_pass https://127.0.0.1:13443;
    proxy_http_version 1.1;
    proxy_ssl_server_name on;
    proxy_ssl_name $host;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 120s;
  }
}
```

3. Renewing it: replace the two files and reload the proxy. Medicuria is not restarted. Its inner certificates have their own end date: `renew-certificates.sh`. The administrator is told 30 days before either ends.

## 5. Before staff use it
`check-links.sh` says every link is there; `medicuria-backup.log` ends with `done`; `restore-server.sh <set>.sha256 --check` says the set is complete and opens; both passphrase copies are away from the server.

## 6. Updates without internet
On a computer with internet: `offline-release.sh pack <full-sha> <empty folder>`. On the server: `offline-release.sh load <folder>`, unpack `medicuria-source.tar.gz` into its own
folder, then `MEDICURIA_DEPLOY_OFFLINE=1 bash deploy/release/deploy.sh <full-sha> --target live`. Files that changed on the way are refused.
This is for an installation that runs published images behind a proxy (`compose.live.yaml`). One that builds its own images with `upgrade.sh` needs the internet.

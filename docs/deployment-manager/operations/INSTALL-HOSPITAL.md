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

### What to fill in before opening, in this order
Nothing below is filled in on a new hospital. "Second person" means that somebody else approves: nobody approves their own proposal unless the hospital changed that rule.

| | What | Page | Who | Until it is done |
|---|---|---|---|---|
| 1 | **Staff accounts**: every doctor, nurse, cashier and pharmacist, with their job. Do not hand out the first passwords yet (line 12) | Onboarding and verification, `/workforce/access/account-onboarding-and-verification` | IT administrator prepares, Human Resources approves | Nobody can sign in |
| 2 | **Hospital name** and address | Control panel, Hospital profile and structure, `/workforce/facility/facility-hierarchy?view=settings&section=profile` | IT administrator or hospital director | Papers cannot be prepared (line 9) |
| 3 | **Consultation points and their doctors**: each room, its door and its doctor | Check-in points, `/workforce?desk=points` | Receptionist | A room without a doctor is never chosen by itself |
| 4 | **Currency** (XAF, 0 decimals in Cameroon), tab Currencies. Also the default currency in the control panel, `/workforce/facility/facility-hierarchy?view=settings&section=billing` | Prices and billing setup, `/workforce/billing/prices-and-billing-setup` | Billing officer or finance manager proposes; second person: finance manager, hospital director or IT administrator | No price and no payment |
| 5 | **Ledger accounts**: at least cash, patients owing and income, tab Ledger accounts | The same page | As line 4 | Lines 6 and 7 have no account to choose |
| 6 | **System accounts**: "patients owing" (`PATIENT_RECEIVABLE`), tab System accounts. Add `PATIENT_DEPOSITS` if deposits are taken | The same page | As line 4 | No charge or payment can be written |
| 7 | **Ways to pay**: at least cash, on the cash account; mobile money if used | The same page | As line 4 | The cashier cannot take money |
| 8 | **Consultation price**: "New item" with its price, approve it, then "Use as consultation fee". The fee itself is approved on Prices and billing setup | Price list, `/workforce/billing/billing-account?tab=prices` | As line 4 | Patients go on without paying (`missing_consultation_fee_holds_patient`) |
| 9 | **Receipt and invoice papers**: "Prepare the missing papers", then "Second person: approve all", tab Print templates | Prices and billing setup, `/workforce/billing/prices-and-billing-setup` | As line 4 | A receipt is marked "not official"; the other papers are refused |
| 10 | **Triage priority list**, from the hospital's own approved policy | Bottom of Triage assessment, `/workforce/triage/triage-assessment`, or of First-day clinical set-up | Pharmacist proposes, head pharmacist approves; the hospital director and the IT administrator may too | The priority stays in the triage note and does not reach the doctor's queue |
| 11 | **Medicines with prescribing rules**: publish the rules, approve the medicines, then put the rules in use; the page shows the state of each | First-day clinical set-up, `/workforce/clinical/first-day-setup` | Rules: a pharmacist writes, the head pharmacist and the medical director review. Medicines: the medical director approves. Rules in use: a pharmacist proposes, the head pharmacist approves | The doctor cannot prescribe and is told that no rules are in force |
| 12 | **First passwords**: hand them over in person in the last days before opening. Each is shown once and **ends after 72 hours** (`m33.staff.oneTimePasswordHours`); then the IT administrator makes a new one | Staff accounts, `/workforce/access/workforce-accounts` | IT administrator | The person cannot sign in |

Then try one visit from arrival to receipt with the hospital's own staff. The laboratory, imaging, theatre and blood bank have their own lists: they are linked from First-day clinical set-up.

## 6. Updates without internet
On a computer with internet: `offline-release.sh pack <full-sha> <empty folder>`. On the server: `offline-release.sh load <folder>`, unpack `medicuria-source.tar.gz` into its own
folder, then `MEDICURIA_DEPLOY_OFFLINE=1 bash deploy/release/deploy.sh <full-sha> --target live`. Files that changed on the way are refused.
This is for an installation that runs published images behind a proxy (`compose.live.yaml`). One that builds its own images with `upgrade.sh` needs the internet.

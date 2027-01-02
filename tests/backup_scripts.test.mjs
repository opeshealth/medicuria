// Checks for deploy/synthetic/backup-nightly.sh, backup-schedule.sh and restore-drill.sh. Never runs the real docker: the full backup run
// further down uses a pretend one.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, readdirSync, existsSync, chmodSync, utimesSync, symlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname, delimiter } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const backup = join(root, 'deploy/synthetic/backup-nightly.sh');
const drill = join(root, 'deploy/synthetic/restore-drill.sh');
const src = (p) => readFileSync(p, 'utf8');
// Run with docker hidden: PATH points at an empty folder plus bash's own dir is not needed for the refusal path.
const runBackup = (env) => spawnSync('bash', [backup], { env: { ...process.env, ...env, PATH: process.env.PATH }, encoding: 'utf8' });

for (const p of [backup, drill]) {
  test(`bash -n ${p}`, () => {
    const r = spawnSync('bash', ['-n', p], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
  });
  test(`no destructive or secret patterns in ${p}`, () => {
    const s = src(p);
    assert.doesNotMatch(s, /down\s+-v/);
    assert.doesNotMatch(s, /(?<!--cap-)\bDROP\b/i); // SQL DROP; docker's --cap-drop (fewer rights for the helper container) is not one
    assert.doesNotMatch(s, /rm\s+-rf?\s+\//);
    assert.doesNotMatch(s, /rm\s+-r/);
    assert.doesNotMatch(s, /PGPASSWORD|PASSWORD=['"][^$]/);
    assert.doesNotMatch(s, /volume\s+rm|system\s+prune/);
  });
}

test('backup refuses when MEDICURIA_BACKUP_DIR is unset', () => {
  const env = { ...process.env }; delete env.MEDICURIA_BACKUP_DIR;
  const r = spawnSync('bash', [backup], { env, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /MEDICURIA_BACKUP_DIR is not set/);
});

test('backup refuses an output folder inside the git worktree', () => {
  const r = runBackup({ MEDICURIA_BACKUP_DIR: join(root, 'deploy') });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /inside the git worktree/);
});

test('backup refuses a non-numeric retention', () => {
  const r = runBackup({ MEDICURIA_BACKUP_DIR: mkdtempSync(join(tmpdir(), 'mbk-')), MEDICURIA_BACKUP_KEEP_DAYS: 'x' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /whole number/);
});

test('backup deletes only its own exact name pattern', () => {
  const s = src(backup);
  // Every use of the rm command. docker's own "run --rm" flag (remove the finished helper container, nothing else) is not one.
  const rms = s.split('\n').filter((l) => /(?<!--)\brm\s/.test(l));
  assert.ok(rms.length > 0);
  for (const l of rms) assert.match(l, /rm -f -- "\$(part|place\/\$b|OUT\/\$gfile\.part|MANIFEST\.part)"/, l);
  // The set holds the dumps, the globals export, the database list and the secrets archive, (and the settings), here and in the second places, so retention may prune exactly those kinds
  // of file. The unencrypted names of sets written before 12 December 2026 are still pruned, so old clear dumps do not stay for ever.
  assert.ok(s.includes(String.raw`DUMP_RE='^medicuria-[0-9]{8}T[0-9]{6}Z-([a-z0-9_]+\.dump(\.enc)?|globals\.sql(\.enc)?|databases\.txt|secrets\.tar\.gz\.enc|documents\.tar\.gz\.enc|settings\.env\.enc)$'`));
  assert.ok(s.includes(String.raw`SUM_RE='^medicuria-[0-9]{8}T[0-9]{6}Z\.sha256$'`));
  assert.match(s, /\[\[ "\$b" =~ \$DUMP_RE \|\| "\$b" =~ \$SUM_RE \]\]/);
  assert.match(s, /-maxdepth 1 -type f/);
});

test('backup is read-only and uses the stack reader role', () => {
  const s = src(backup);
  assert.match(s, /READER="medicuria_backup_reader"/);
  assert.match(s, /pg_dump -U "\$READER" -d "\$db" -Fc/);
  assert.doesNotMatch(s, /pg-witness/);
  // pg_restore appears only to read a dump back (-f -, nothing is restored anywhere): see the read-back test below.
  assert.doesNotMatch(s, /pg_restore -d|pg_restore -U|CREATE |INSERT |UPDATE |DELETE /);
});

test('drill uses a throw-away loopback container and always removes it, and only it', () => {
  const s = src(drill);
  assert.match(s, /-p "127\.0\.0\.1:\$PORT:5432"/);
  assert.match(s, /postgres:18\.6@sha256:/);
  // The scratch container and its anonymous data volume are removed by an EXIT trap, so also when the drill fails or is interrupted.
  assert.match(s, /cleanup\(\) \{ if \[ -n "\$CID" \]; then docker rm -f -v "\$CID"/);
  assert.match(s, /^\s*trap cleanup EXIT$/m);
  assert.ok(s.indexOf('trap cleanup EXIT') < s.indexOf('docker run'), 'the trap must be set before the container starts');
  assert.doesNotMatch(s, /trap\s+-\s|trap\s+''/);
  assert.doesNotMatch(s, /docker compose/);
  assert.equal((s.match(/docker rm/g) || []).length, 1);
});

// ---------------------------------------------------------------------------------------------------------------------------------
// The backup run end to end, against a pretend "docker" (no container, volume or database is touched). The pretend docker answers as a
// healthy single-database stack would: it lists two databases, hands out a small fake dump for each, and hands out a fake secrets
// volume as the tar stream the helper container would send. The real openssl, gzip, tar and sha256sum of this machine do the work.
const schedule = join(root, 'deploy/synthetic/backup-schedule.sh');
const ROW = 'PLAINTEXT-ROW-MARKER', KEY = 'PLAINTEXT-KEY-MARKER', PASSPHRASE = 'correct horse battery staple 2026';
const fwd = (p) => p.replaceAll('\\', '/');
const STUB = `#!/usr/bin/env bash
printf '%s\\n' "$*" >>"$STUB_LOG"
args="$*"
case "$args" in
  "compose "*" ps --status running --services") printf 'postgres\\nclinical-core\\n'; exit 0 ;;
  "compose "*" ps -q postgres") echo cid123; exit 0 ;;
  "compose "*"pg_is_in_recovery"*) echo f; exit 0 ;;
  "compose "*"SELECT datname"*) printf '%s\\n' clinical_synthetic_test audit_synthetic_test; exit 0 ;;
  "compose "*" pg_dumpall "*) echo "CREATE ROLE medicuria_clinical_runtime;"; for i in $(seq 1 6000); do echo "ALTER ROLE medicuria_role_$i WITH NOSUPERUSER NOINHERIT NOCREATEROLE NOCREATEDB LOGIN;"; done; exit 0 ;;
  "compose "*" pg_dump "*)
    db=; prev=; for a in "$@"; do [ "$prev" = -d ] && db="$a"; prev="$a"; done
    if [ "$db" = "\${STUB_BAD_DB:-}" ]; then
      case "\${STUB_BAD_MODE:-}" in fail) exit 1 ;; empty) exit 0 ;; garbage) echo "this is not a dump"; exit 0 ;; esac
    fi
    printf 'PGDMP fake dump of %s ${ROW}\\n' "$db"; exit 0 ;;
  "compose "*" pg_restore "*) data="$(cat)"; case "$data" in PGDMP*) exit 0 ;; esac; exit 1 ;;
  "inspect "*medicuria-documents*) echo "\${STUB_DOCS:-}"; exit 0 ;;
  "inspect "*) echo sha256:feedbeef; exit 0 ;;
  "volume inspect "*) [ "\${STUB_SECRETS_MODE:-ok}" = novolume ] && exit 1; exit 0 ;;
  "run "*/vol/documents*) tar -C "$STUB_DOCS" -czf - .; exit $? ;;
  "run "*)
    case "\${STUB_SECRETS_MODE:-ok}" in
      ok) tar -C "$STUB_SECRETS" -czf - secrets; exit $? ;;
      empty) tar -C "$STUB_SECRETS/hollow" -czf - secrets; exit $? ;;
      fail) exit 1 ;;
    esac ;;
esac
exit 0
`;

function backupBox() {
  const dir = fwd(mkdtempSync(join(tmpdir(), 'mbk-run-')));
  const out = `${dir}/out`, bin = `${dir}/bin`, keys = `${dir}/keys`, sec = `${dir}/vol/secrets`;
  for (const d of [out, bin, keys, `${sec}/clinical-core`, `${sec}/db`, `${dir}/vol/hollow/secrets`]) mkdirSync(d, { recursive: true });
  writeFileSync(`${sec}/.done`, '');
  writeFileSync(`${sec}/clinical-core/service.env`, `export MEDICURIA_TEST_DB_PASSWORD='x'\nexport MEDICURIA_TEST_DATA_KEY_B64='${KEY}'\n`);
  writeFileSync(`${sec}/db/postgres_password`, 'admin-password');
  writeFileSync(`${sec}/db/role_passwords`, 'clinical_synthetic_test medicuria_clinical_runtime pw\n');
  for (let i = 0; i < 20; i++) { mkdirSync(`${sec}/service-${i}`); writeFileSync(`${sec}/service-${i}/service.env`, `export N=${i}\n`); }
  writeFileSync(`${bin}/docker`, STUB); chmodSync(`${bin}/docker`, 0o755);
  writeFileSync(`${keys}/passphrase`, PASSPHRASE + '\n'); chmodSync(`${keys}/passphrase`, 0o600);
  return { dir, out, bin, keys, log: `${dir}/docker.log`, pass: `${keys}/passphrase` };
}
function backupRun(box, env = {}) {
  const clean = { ...process.env };
  for (const k of Object.keys(clean)) if (/^(MEDICURIA_|STUB_)/.test(k)) delete clean[k];
  const r = spawnSync('bash', [backup], { encoding: 'utf8', env: { ...clean, PATH: box.bin + delimiter + process.env.PATH, STUB_LOG: box.log,
    STUB_SECRETS: `${box.dir}/vol`, MEDICURIA_BACKUP_DIR: box.out, MEDICURIA_BACKUP_PASSPHRASE_FILE: box.pass, ...env } });
  const files = readdirSync(box.out).filter((f) => f !== 'status').sort();
  const calls = existsSync(box.log) ? readFileSync(box.log, 'utf8').split('\n').filter(Boolean) : [];
  return { status: r.status, err: r.stderr, files, calls, set: files.filter((f) => /^medicuria-\d{8}T\d{6}Z/.test(f)) };
}
// What the platform is told about the night: the status file as names and values.
const told = (box, dir = box.out) => Object.fromEntries(readFileSync(`${dir}/status/medicuria-server.status`, 'utf8').split('\n').filter(Boolean).map((l) => l.split(/=(.*)/s).slice(0, 2)));
// Opens one encrypted member with the passphrase, the way a person restoring by hand would (RECOVERY_INVENTORY.md gives this command).
const open = (box, file, then = 'cat') => spawnSync('bash', ['-c',
  `openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:MEDICURIA_BACKUP_PASSPHRASE <"$1" | ${then}`, 'open', file],
  { cwd: box.out, encoding: 'utf8', env: { ...process.env, MEDICURIA_BACKUP_PASSPHRASE: PASSPHRASE } });

test('backup refuses to run without a passphrase file, so it never writes an unencrypted set', () => {
  const box = backupBox();
  const r = backupRun(box, { MEDICURIA_BACKUP_PASSPHRASE_FILE: '' });
  assert.notEqual(r.status, 0);
  assert.match(r.err, /MEDICURIA_BACKUP_PASSPHRASE_FILE is not set/);
  assert.deepEqual(r.set, []);
  assert.deepEqual(r.calls, [], 'refused before the database is asked for anything');
});

test('backup refuses a passphrase kept beside the backups, and a short one', () => {
  const box = backupBox();
  writeFileSync(`${box.out}/passphrase`, PASSPHRASE + '\n'); chmodSync(`${box.out}/passphrase`, 0o600);
  const beside = backupRun(box, { MEDICURIA_BACKUP_PASSPHRASE_FILE: `${box.out}/passphrase` });
  assert.notEqual(beside.status, 0);
  assert.match(beside.err, /inside the backup folder/);
  writeFileSync(box.pass, 'short\n');
  const short = backupRun(box);
  assert.notEqual(short.status, 0);
  assert.match(short.err, /at least 20 characters/);
  assert.deepEqual(short.set, []);
});

test('backup refuses a passphrase file that other users of the server can read', { skip: process.platform === 'win32' }, () => {
  const box = backupBox();
  chmodSync(box.pass, 0o644);
  const r = backupRun(box);
  assert.notEqual(r.status, 0);
  assert.match(r.err, /chmod 600/);
});

test('a full run writes an encrypted set that holds every database, the roles and the secrets volume with the patient-data key', () => {
  const box = backupBox();
  const r = backupRun(box);
  assert.equal(r.status, 0, r.err);
  const stamp = r.set[0].slice('medicuria-'.length, 'medicuria-'.length + 16);
  const name = (rest) => `medicuria-${stamp}${rest}`;
  assert.deepEqual(r.set, [name('-audit_synthetic_test.dump.enc'), name('-clinical_synthetic_test.dump.enc'), name('-databases.txt'),
    name('-globals.sql.enc'), name('-secrets.tar.gz.enc'), name('.sha256')].sort());
  assert.ok(!r.files.some((f) => f.endsWith('.part')), 'no half-written file is left behind');
  // Nothing readable on disk: not the rows, not the key, not the passphrase, also not in the log.
  for (const f of r.files) {
    const bytes = readFileSync(`${box.out}/${f}`);
    for (const secret of [ROW, KEY, PASSPHRASE, 'CREATE ROLE']) assert.ok(!bytes.includes(secret), `${f} holds "${secret}" in clear`);
    if (f.endsWith('.enc')) assert.equal(bytes.subarray(0, 8).toString('latin1'), 'Salted__', `${f} is not an openssl-encrypted file`);
  }
  // With the passphrase every member opens again, and the key that seals patient data is in the secrets archive.
  assert.match(open(box, name('-clinical_synthetic_test.dump.enc')).stdout, new RegExp(`^PGDMP fake dump of clinical_synthetic_test ${ROW}`));
  assert.match(open(box, name('-globals.sql.enc')).stdout, /CREATE ROLE medicuria_clinical_runtime/);
  assert.match(open(box, name('-secrets.tar.gz.enc'), 'tar -xzOf - secrets/clinical-core/service.env').stdout, new RegExp(`MEDICURIA_TEST_DATA_KEY_B64='${KEY}'`));
  assert.equal(open(box, name('-secrets.tar.gz.enc'), 'gzip -t').status, 0);
  // The checksum list covers every member, and the script says what it verified.
  const manifest = readFileSync(`${box.out}/${name('.sha256')}`, 'utf8');
  for (const f of r.set.filter((x) => !x.endsWith('.sha256'))) assert.ok(manifest.includes(f), `${f} is missing from the checksum list`);
  assert.match(readFileSync(`${box.out}/medicuria-backup.log`, 'utf8'), /verified: 2 of 2 databases, roles, secrets \(24 files\)/);
  // The secrets volume is only ever read: mounted read-only into a container without network.
  const helper = r.calls.find((c) => c.startsWith('run '));
  assert.match(helper, /--network none/);
  assert.match(helper, /medicuria-synthetic_secrets:\/vol\/secrets:ro/);
  assert.doesNotMatch(r.calls.join('\n'), new RegExp(PASSPHRASE), 'the passphrase is never put on a command line');
});

test('in hospital mode the set holds the patient-data key from its own file, and a set without that key fails', () => {
  const box = backupBox(), cc = `${box.dir}/vol/secrets/clinical-core`;
  writeFileSync(`${cc}/service.env`, "export MEDICURIA_HOSPITAL_DATA_KEY_FILE='/run/medicuria/data-key.b64'\n");
  const none = backupRun(box); assert.notEqual(none.status, 0); assert.match(none.err, /does not hold the patient-data key/);
  const ok = backupBox(), at = `${ok.dir}/vol/secrets/clinical-core`;
  writeFileSync(`${at}/service.env`, "export MEDICURIA_HOSPITAL_DATA_KEY_FILE='/run/medicuria/data-key.b64'\n"); writeFileSync(`${at}/data-key.b64`, Buffer.alloc(32, 7).toString('base64') + '\n');
  const r = backupRun(ok); assert.equal(r.status, 0, r.err);
});

test('images and attachments are in the set when their folder is named, and a missing folder fails the night', () => {
  const box = backupBox(), docs = `${box.dir}/documents`;
  mkdirSync(`${docs}/2026`, { recursive: true }); writeFileSync(`${docs}/2026/scan.enc`, 'PICTURE-BYTES');
  const r = backupRun(box, { MEDICURIA_DOCUMENT_STORE_HOST_DIR: docs });
  assert.equal(r.status, 0, r.err);
  const member = r.set.find((f) => f.endsWith('-documents.tar.gz.enc'));
  assert.equal(open(box, member, 'tar -xzOf - ./2026/scan.enc').stdout, 'PICTURE-BYTES');
  assert.ok(readFileSync(`${box.out}/${r.set.find((f) => f.endsWith('.sha256'))}`, 'utf8').includes(member));
  assert.match(r.err, /secrets \(24 files\), documents \(1 files\)/);
  const gone = backupRun(backupBox(), { MEDICURIA_DOCUMENT_STORE_HOST_DIR: `${box.dir}/nowhere` });
  assert.notEqual(gone.status, 0);
  assert.match(gone.err, /FAIL: documents backup/);
  assert.ok(!gone.set.some((f) => f.endsWith('.sha256')));
  const inside = backupRun(backupBox(), {}); assert.match(inside.err, /images and attachments are not in this set/);
  assert.match(scheduleRun(box, [], { MEDICURIA_DOCUMENT_STORE_HOST_DIR: docs }).out, /MEDICURIA_DOCUMENT_STORE_HOST_DIR='[^']+\/documents' bash/);
});

test('images and attachments are found through the running service when no folder is named', () => {
  const box = backupBox(), docs = `${box.dir}/documents`;
  mkdirSync(docs); writeFileSync(`${docs}/scan.enc`, 'PICTURE-BYTES');
  const r = backupRun(box, { STUB_DOCS: docs });
  assert.equal(r.status, 0, r.err);
  assert.equal(open(box, r.set.find((f) => f.endsWith('-documents.tar.gz.enc')), 'tar -xzOf - ./scan.enc').stdout, 'PICTURE-BYTES');
  assert.match(r.calls.find((c) => c.includes('/vol/documents')), /--network none .*:\/vol\/documents:ro/);
});

test('a finished set is copied to the second place with the settings of the hospital; a place that is gone fails the night', () => {
  const box = backupBox(), share = `${box.dir}/share`, settings = `${box.dir}/hospital.env`;
  mkdirSync(share); writeFileSync(settings, 'MEDICURIA_SYNTHETIC_WEB_HOST=emr.hospital.test\n');
  const env = { MEDICURIA_BACKUP_NETWORK_DIR: share, MEDICURIA_BACKUP_SAME_DISK: '1', MEDICURIA_HOSPITAL_ENV: settings };
  const r = backupRun(box, env);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(readdirSync(share).sort(), r.set);
  assert.equal(told(box)['outside-copy'], 'OK');
  assert.equal(open(box, r.set.find((f) => f.endsWith('-settings.env.enc'))).stdout, 'MEDICURIA_SYNTHETIC_WEB_HOST=emr.hospital.test\n');
  const line = scheduleRun(box, [], env).out;
  assert.match(line, /MEDICURIA_BACKUP_NETWORK_DIR='[^']+\/share' MEDICURIA_HOSPITAL_ENV='[^']+\/hospital\.env' bash/);
  const gone = backupRun(backupBox(), { MEDICURIA_BACKUP_NETWORK_DIR: `${box.dir}/nowhere` });
  assert.notEqual(gone.status, 0); assert.match(gone.err, /second backup place is not there/);
  // The check of restore-server.sh reads that very set, and changes nothing.
  const check = spawnSync('bash', [join(root, 'deploy/synthetic/restore-server.sh'), `${share}/${r.set.find((f) => f.endsWith('.sha256'))}`, '--check'],
    { encoding: 'utf8', env: { ...process.env, PATH: box.bin + delimiter + process.env.PATH, STUB_LOG: `${box.dir}/check.log`, MEDICURIA_BACKUP_PASSPHRASE_FILE: box.pass } });
  assert.equal(check.status, 0, check.stderr);
  assert.match(check.stdout, /complete and opens: 2 databases.*settings/);
});

test('the administrator can be told that no copy left the server: a share that is not mounted, no second place, and the written choice', () => {
  const box = backupBox(), share = `${box.dir}/share`, status = () => told(box)['outside-copy'];
  mkdirSync(share);
  // An old set of the server itself: it goes also when the second place fails, or weeks without the share would fill the disk.
  const old = `${box.out}/medicuria-20260101T000000Z.sha256`;
  writeFileSync(old, ''); utimesSync(old, new Date('2026-01-01'), new Date('2026-01-01'));
  const same = backupRun(box, { MEDICURIA_BACKUP_NETWORK_DIR: share });
  assert.notEqual(same.status, 0);
  assert.match(same.err, /is no second place/);
  assert.deepEqual(readdirSync(share), [], 'nothing is copied into an empty mount point');
  assert.equal(status(), 'FAILED'); assert.equal(told(box)['last-result'], 'OK', 'the set itself is good; only its copy failed');
  assert.ok(!existsSync(old) && same.set.some((f) => f.endsWith('.sha256')));
  const none = backupRun(box);
  assert.equal(none.status, 0, none.err); assert.equal(status(), 'NONE');
  backupRun(box, { MEDICURIA_BACKUP_SECOND_PLACE: 'none' });
  assert.equal(status(), 'NOT_WANTED');
});

test('the status tells a failed night at once, keeps the last good one, and holds nothing else', () => {
  const box = backupBox(), host = `${box.dir}/host`; mkdirSync(host);
  const good = backupRun(box, { MEDICURIA_BACKUP_SECOND_PLACE: 'none' });
  assert.equal(good.status, 0, good.err);
  const set = good.set.find((f) => f.endsWith('.sha256')).replace('.sha256', ''), first = told(box);
  assert.equal(first['last-result'], 'OK'); assert.equal(first['last-good-set'], set);
  assert.match(first['last-good'], /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  // The folder the platform was given may be another one than the folder of the backups: it is told there too.
  const bad = backupRun(box, { STUB_SECRETS_MODE: 'fail', MEDICURIA_BACKUP_HOST_DIR: host });
  assert.notEqual(bad.status, 0);
  for (const dir of [box.out, host]) {
    const now = told(box, dir);
    assert.deepEqual([now['last-result'], now['last-good-set'], now['last-good'], now['outside-copy']], ['FAILED', set, first['last-good'], 'NOT_WANTED']);
  }
  assert.deepEqual(readdirSync(`${box.out}/status`), ['medicuria-server.status']);
  // A night that stops before it begins is told as well: a passphrase file that went missing.
  const early = backupBox();
  assert.notEqual(backupRun(early, { MEDICURIA_BACKUP_PASSPHRASE_FILE: '' }).status, 0);
  const t = told(early); assert.equal(t['last-result'], 'FAILED'); assert.ok(!('last-good' in t));
});

test('a disk with too little room stops the backup before anything is written', () => {
  const box = backupBox();
  const r = backupRun(box, { MEDICURIA_BACKUP_MIN_FREE_GB: '900000' });
  assert.notEqual(r.status, 0);
  assert.match(r.err, /not enough free space/); assert.deepEqual(r.set, []); assert.deepEqual(r.calls, []);
  assert.equal(told(box)['last-result'], 'FAILED');
  assert.match(backupRun(box, { MEDICURIA_BACKUP_MIN_FREE_GB: 'x' }).err, /whole number of gigabytes/);
});

test('a second place added to the settings file later is used without a new schedule line', () => {
  const box = backupBox(), share = `${box.dir}/share`, settings = `${box.dir}/hospital.env`;
  mkdirSync(share); writeFileSync(settings, `MEDICURIA_BACKUP_OFFSITE_DIR=${share}\nMEDICURIA_BACKUP_SAME_DISK=1\n`);
  const r = backupRun(box, { MEDICURIA_HOSPITAL_ENV: settings });
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(readdirSync(share).sort(), r.set);
});

test('the release script encrypts its backup with the same settings, reads it back, and removes old ones only when asked', () => {
  const s = src(join(root, 'deploy/release/deploy.sh'));
  assert.equal(spawnSync('bash', ['-n', join(root, 'deploy/release/deploy.sh')]).status, 0);
  assert.match(s, /gzip -c \| seal > "\$BACKUP_FILE"/);
  assert.match(s, /unseal "\$BACKUP_FILE" \| gzip -t/);
  assert.ok(s.includes('-aes-256-cbc -pbkdf2 -iter 200000 -md sha256'));
  assert.match(s, /MEDICURIA_DEPLOY_KEEP_BACKUPS:-0/);
  for (const p of ['deploy/release/deploy.sh', 'deploy/release/rollback.sh', 'deploy/live/rollback-release.sh']) {
    assert.equal(spawnSync('bash', ['-n', join(root, p)]).status, 0, p);
    assert.match(src(join(root, p)), /compose\.pgdata\.yaml/, p);
  }
});

test('a wrong passphrase does not open the set', () => {
  const box = backupBox();
  const r = backupRun(box);
  assert.equal(r.status, 0, r.err);
  const dump = r.set.find((f) => f.endsWith('.dump.enc'));
  assert.ok(dump, 'the run wrote an encrypted dump');
  const wrong = spawnSync('bash', ['-c', 'openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -md sha256 -pass env:P <"$1"', 'open', dump],
    { cwd: box.out, encoding: 'latin1', env: { ...process.env, P: 'not the passphrase at all' } });
  assert.ok(wrong.status !== 0 || !wrong.stdout.includes(ROW));
});

// A previous "secrets backup" on the live server was a 335-byte archive: the job had failed and nobody was told.
for (const [mode, why] of [['empty', 'holds almost nothing'], ['fail', 'could not be read'], ['novolume', 'does not exist']]) {
  test(`a secrets archive that ${why} fails the run instead of passing as a backup`, () => {
    const box = backupBox();
    const r = backupRun(box, { STUB_SECRETS_MODE: mode });
    assert.notEqual(r.status, 0);
    assert.match(r.err, /FAIL: .*secrets/);
    assert.ok(!r.set.some((f) => f.includes('secrets')), 'a useless secrets archive is not kept');
    assert.ok(!r.set.some((f) => f.endsWith('.sha256')), 'no checksum list: a set with one is complete and was read back');
    assert.ok(!r.files.some((f) => f.endsWith('.part')));
  });
}

for (const [mode, why] of [['fail', 'fails'], ['empty', 'comes out empty'], ['garbage', 'is not a readable archive']]) {
  test(`a database dump that ${why} fails the run`, () => {
    const box = backupBox();
    const r = backupRun(box, { STUB_BAD_DB: 'audit_synthetic_test', STUB_BAD_MODE: mode });
    assert.notEqual(r.status, 0);
    assert.match(r.err, /FAIL: .*audit_synthetic_test/);
    assert.match(r.err, /1 of 2 databases/);
    assert.ok(!r.set.some((f) => f.includes('audit_synthetic_test')));
    assert.ok(!r.set.some((f) => f.endsWith('.sha256')));
    assert.match(r.err, /retention skipped/);
  });
}

test('every dump is read back in full after it is written, and pg_restore is never pointed at a database', () => {
  const code = src(backup).split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n');
  assert.match(code, /unseal "\$part" \| dc exec -T "\$PRIMARY" pg_restore -f - >\/dev\/null/);
  assert.doesNotMatch(code, /pg_restore(?! -f - >\/dev\/null)/);
  assert.match(code, /sha256sum --strict -c/);
});

// --- the schedule: one line in the crontab of the user who runs docker ---
const CRON_STUB = `#!/usr/bin/env bash
if [ "\${1:-}" = -l ]; then [ -f "$STUB_CRONTAB" ] && cat "$STUB_CRONTAB"; exit 0; fi
cat >"$STUB_CRONTAB"
`;
function scheduleRun(box, args, env = {}) {
  writeFileSync(`${box.bin}/crontab`, CRON_STUB); chmodSync(`${box.bin}/crontab`, 0o755);
  const clean = { ...process.env };
  for (const k of Object.keys(clean)) if (/^(MEDICURIA_|STUB_)/.test(k)) delete clean[k];
  const r = spawnSync('bash', [schedule, ...args], { encoding: 'utf8', env: { ...clean, PATH: box.bin + delimiter + process.env.PATH,
    STUB_CRONTAB: `${box.dir}/crontab.txt`, MEDICURIA_BACKUP_DIR: box.out, MEDICURIA_BACKUP_PASSPHRASE_FILE: box.pass, ...env } });
  const tab = existsSync(`${box.dir}/crontab.txt`) ? readFileSync(`${box.dir}/crontab.txt`, 'utf8').split('\n').filter(Boolean) : [];
  return { status: r.status, out: r.stdout, err: r.stderr, tab };
}

test('schedule: bash -n and LF line endings', () => {
  assert.equal(spawnSync('bash', ['-n', schedule], { encoding: 'utf8' }).status, 0);
  for (const p of [schedule, backup, drill]) assert.ok(!src(p).includes('\r'), `${p} has CRLF line endings`);
});

test('schedule: printing changes nothing and shows one nightly line that runs backup-nightly.sh', () => {
  const box = backupBox();
  const r = scheduleRun(box, []);
  assert.equal(r.status, 0, r.err);
  assert.deepEqual(r.tab, []);
  const line = r.out.split('\n').find((l) => l.includes('backup-nightly.sh'));
  assert.match(line, /^15 1 \* \* \* /);
  assert.match(line, /MEDICURIA_BACKUP_DIR='[^']+\/out'/);
  assert.match(line, /MEDICURIA_BACKUP_PASSPHRASE_FILE='[^']+\/keys\/passphrase'/);
  assert.match(line, /# medicuria-nightly-backup$/);
  assert.doesNotMatch(r.out, new RegExp(PASSPHRASE));
});

test('schedule: installing adds the line once, keeps every other job, and installing again does not add a second line', () => {
  const box = backupBox();
  writeFileSync(`${box.dir}/crontab.txt`, '0 3 * * * /usr/local/bin/something-else\n');
  assert.equal(scheduleRun(box, ['--install']).status, 0);
  const again = scheduleRun(box, ['--install'], { MEDICURIA_BACKUP_AT: '02:40' });
  assert.equal(again.status, 0, again.err);
  assert.equal(again.tab.length, 2);
  assert.equal(again.tab[0], '0 3 * * * /usr/local/bin/something-else');
  assert.match(again.tab[1], /^40 2 \* \* \* .*backup-nightly\.sh.* # medicuria-nightly-backup$/);
  const removed = scheduleRun(box, ['--remove']);
  assert.equal(removed.status, 0);
  assert.deepEqual(removed.tab, ['0 3 * * * /usr/local/bin/something-else']);
});

test('schedule: started from the running release it names the "current" link, so the next release keeps the backup', { skip: process.platform === 'win32' }, () => {
  const box = backupBox();
  symlinkSync(root, `${box.dir}/current`);
  const line = scheduleRun(box, [], { MEDICURIA_LIVE_ROOT: box.dir }).out;
  assert.ok(line.includes(`bash '${box.dir}/current/deploy/synthetic/backup-nightly.sh'`), line);
  assert.ok(scheduleRun(box, [], { MEDICURIA_LIVE_ROOT: `${box.dir}/nowhere` }).out.includes(`bash '${root}/deploy/synthetic/backup-nightly.sh'`));
});

test('schedule: refuses a missing folder, a missing passphrase file and a time that is not HH:MM', () => {
  const box = backupBox();
  for (const [env, msg] of [[{ MEDICURIA_BACKUP_DIR: `${box.dir}/nowhere` }, /MEDICURIA_BACKUP_DIR/], [{ MEDICURIA_BACKUP_PASSPHRASE_FILE: `${box.dir}/nokey` }, /MEDICURIA_BACKUP_PASSPHRASE_FILE/],
    [{ MEDICURIA_BACKUP_AT: '25:00' }, /HH:MM/], [{ MEDICURIA_BACKUP_AT: '1am' }, /HH:MM/]]) {
    const r = scheduleRun(box, ['--install'], env);
    assert.equal(r.status, 2, JSON.stringify(env));
    assert.match(r.err, msg);
    assert.deepEqual(r.tab, []);
  }
});

// --- the restore drill reads the encrypted set ---
test('drill opens encrypted members with the passphrase file and never writes them to disk in clear', () => {
  const s = src(drill);
  assert.match(s, /MEDICURIA_BACKUP_PASSPHRASE_FILE/);
  assert.match(s, /plain "\$f" \| docker exec -i "\$CID" pg_restore -U postgres -d "drill_\$db"/);
  assert.doesNotMatch(s.split('\n').filter((l) => !l.trimStart().startsWith('#')).join('\n'), /openssl enc -d[^\n]*>\s*"?\$?[A-Za-z/]/, 'decrypted bytes only ever go down a pipe');
  assert.match(s, /the set has no secrets archive/);
});

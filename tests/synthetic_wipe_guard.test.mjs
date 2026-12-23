// The start scripts of the synthetic stack (deploy/synthetic/up.sh, e2e/up-e2e.sh, upgrade.sh) must never delete a stack's data unless
// somebody asked for exactly that. These tests run the real scripts in a scratch copy with a pretend "docker" that only writes down what
// it was asked to do, so no container, volume or server is ever touched.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, copyFileSync, existsSync, chmodSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname, delimiter } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const synthetic = join(root, 'deploy/synthetic');
const WIPE = { MEDICURIA_SYNTHETIC_WIPE: 'yes-delete-everything' };
const LIVE_WIPE = { MEDICURIA_LIVE_WIPE: 'yes-delete-the-live-hospital-data' };

// The pretend docker. It records every call, answers the few questions the scripts ask, and fails the first image build (unless told
// otherwise) so a script stops right after it has decided what to do with the existing data.
const STUB = `#!/usr/bin/env bash
printf '%s\\n' "$*" >>"$STUB_LOG"
case "$1 \${2:-}" in
  "volume ls") if [ -n "\${STUB_VOLUMES:-}" ]; then printf '%s\\n' $STUB_VOLUMES; fi; exit 0 ;;
  "volume inspect") [ "\${STUB_PGDATA:-}" = 1 ] && exit 0; exit 1 ;;
  "ps "*)
    case "$*" in
      *config_files*) printf '%s\\n' "\${STUB_CONFIG_FILES:-}" ;;
      *) if [ -n "\${STUB_CONTAINERS:-}" ]; then printf '%s\\n' "$STUB_CONTAINERS"; fi ;;
    esac
    exit 0 ;;
esac
if [ "$1" = compose ] && [ "\${STUB_BUILD_OK:-}" != 1 ]; then
  for a in "$@"; do if [ "$a" = build ]; then exit 1; fi; done
fi
exit 0
`;

// A scratch copy of the scripts, laid out as in the repository, with the pretend docker first on the PATH.
function sandbox() {
  const dir = mkdtempSync(join(tmpdir(), 'mwg-'));
  const stack = join(dir, 'deploy/synthetic');
  mkdirSync(join(stack, 'e2e'), { recursive: true });
  mkdirSync(join(dir, 'bin'));
  for (const f of ['up.sh', 'upgrade.sh', 'readiness.sh', 'data-guards.sh', 'e2e/up-e2e.sh', 'install-hospital.sh', 'hospital-settings.sh', 'backup-schedule.sh',
    'restart-unhealthy.sh', 'restore-server.sh', 'restore-drill.sh', 'compose.staff-signin.yaml', 'compose.identity.yaml', 'compose.limits.yaml', 'compose.backup-share.yaml']) {
    if (existsSync(join(synthetic, f))) copyFileSync(join(synthetic, f), join(stack, f));
  }
  writeFileSync(join(dir, 'bin/docker'), STUB);
  chmodSync(join(dir, 'bin/docker'), 0o755);
  return { dir, stack, log: join(dir, 'docker.log') };
}

function run(box, script, args = [], env = {}) {
  const clean = { ...process.env };
  for (const k of Object.keys(clean)) if (/^(MEDICURIA_|COMPOSE_|STUB_)/.test(k)) delete clean[k];
  const r = spawnSync('bash', [join(box.stack, script), ...args], {
    encoding: 'utf8',
    env: { ...clean, PATH: join(box.dir, 'bin') + delimiter + process.env.PATH, STUB_LOG: box.log, MEDICURIA_SYNTHETIC_TIMEOUT: '0',
      MEDICURIA_BACKUP_HOST_DIR: box.dir, ...env },
  });
  const calls = existsSync(box.log) ? readFileSync(box.log, 'utf8').split('\n').filter(Boolean) : [];
  const downs = calls.filter((c) => /^compose\b.*\sdown(\s|$)/.test(c));
  return { status: r.status, out: r.stdout + r.stderr, calls, downs, wipes: downs.filter((c) => /\s(-v|--volumes)(\s|$)/.test(c)),
    builds: calls.filter((c) => /^compose\b.*\sbuild\s/.test(c)) };
}

const HAS_DATA = { STUB_VOLUMES: 'medicuria-synthetic_secrets medicuria-synthetic_backup-archive', STUB_CONTAINERS: 'c0ffee' };
const STARTERS = ['up.sh', 'e2e/up-e2e.sh'];

for (const script of STARTERS) {
  test(`${script}: a stack that already holds data is kept, and the script says so`, () => {
    const r = run(sandbox(), script, [], HAS_DATA);
    assert.deepEqual(r.downs, [], 'no "down" of any kind: with or without -v it would detach the database from its data');
    assert.match(r.out, /already holds data/i);
    assert.match(r.out, /nothing is deleted/i);
    assert.ok(r.builds.length > 0, 'the script carries on and refreshes the stack');
  });

  test(`${script}: a first start on an empty machine deletes nothing and starts the build`, () => {
    const r = run(sandbox(), script);
    assert.deepEqual(r.wipes, []);
    assert.doesNotMatch(r.out, /already holds data|refused/i);
    assert.ok(r.builds.length > 0);
  });

  test(`${script}: the stack is wiped only with MEDICURIA_SYNTHETIC_WIPE=yes-delete-everything`, () => {
    const r = run(sandbox(), script, [], { ...HAS_DATA, ...WIPE });
    assert.equal(r.wipes.length, 1, r.calls.join('\n'));
    assert.ok(r.calls.indexOf(r.wipes[0]) < r.calls.indexOf(r.builds[0]), 'the wipe comes before the build');
  });

  test(`${script}: any other value of the wipe setting does not wipe`, () => {
    for (const v of ['yes', '1', 'true', 'YES-DELETE-EVERYTHING']) {
      const r = run(sandbox(), script, [], { ...HAS_DATA, MEDICURIA_SYNTHETIC_WIPE: v });
      assert.deepEqual(r.downs, [], v);
    }
  });

  test(`${script}: .pilot-keep still refuses the start, as before`, () => {
    const box = sandbox();
    writeFileSync(join(box.stack, '.pilot-keep'), '');
    const r = run(box, script, [], HAS_DATA);
    assert.equal(r.status, 2);
    assert.match(r.out, /refused: \.pilot-keep/);
    assert.deepEqual(r.downs, []);
    assert.deepEqual(r.builds, []);
  });

  test(`${script}: on the live stack the wipe setting alone is refused`, () => {
    for (const live of [{ MEDICURIA_LIVE: '1' }, { STUB_CONFIG_FILES: '/opt/medicuria/current/deploy/synthetic/compose.yaml,/opt/medicuria/current/deploy/synthetic/compose.live.yaml' }]) {
      const r = run(sandbox(), script, [], { ...HAS_DATA, ...WIPE, ...live });
      assert.equal(r.status, 2, JSON.stringify(live));
      assert.match(r.out, /refused/i);
      assert.match(r.out, /live/i);
      assert.deepEqual(r.downs, []);
      assert.deepEqual(r.builds, [], 'a refused wipe stops the script before anything is built or started');
    }
  });

  test(`${script}: the live stack is wiped only with the second, live-only confirmation`, () => {
    const r = run(sandbox(), script, [], { ...HAS_DATA, ...WIPE, ...LIVE_WIPE, MEDICURIA_LIVE: '1' });
    assert.equal(r.wipes.length, 1);
  });

  test(`${script}: the live confirmation without the wipe setting wipes nothing`, () => {
    const r = run(sandbox(), script, [], { ...HAS_DATA, ...LIVE_WIPE, MEDICURIA_LIVE: '1' });
    assert.deepEqual(r.downs, []);
  });
}

test('up-e2e.sh: the live overlay named in MEDICURIA_SYNTHETIC_EXTRA_COMPOSE marks the stack as live', () => {
  const r = run(sandbox(), 'e2e/up-e2e.sh', [], { ...HAS_DATA, ...WIPE, MEDICURIA_SYNTHETIC_EXTRA_COMPOSE: 'compose.live.yaml' });
  assert.equal(r.status, 2);
  assert.match(r.out, /live/i);
  assert.deepEqual(r.downs, []);
});

test('up.sh --down: refused on a stack that already holds data', () => {
  const r = run(sandbox(), 'up.sh', ['--down'], HAS_DATA);
  assert.equal(r.status, 2);
  assert.match(r.out, /refused/i);
  assert.deepEqual(r.downs, []);
  assert.deepEqual(r.builds, []);
});

test('up.sh --down: on an empty machine the test stack is removed with its volumes afterwards, as before', () => {
  const r = run(sandbox(), 'up.sh', ['--down'], { STUB_BUILD_OK: '1' });
  assert.equal(r.wipes.length, 1, r.out);
  assert.ok(r.calls.indexOf(r.wipes[0]) > r.calls.findIndex((c) => /\sup -d\s/.test(c)), 'the removal comes after the start');
});

// --- the named database volume (compose.pgdata.yaml) ---
const usesPgdata = (r) => r.calls.filter((c) => /^compose\b/.test(c)).every((c) => c.includes('-f compose.pgdata.yaml'));
const neverPgdata = (r) => r.calls.every((c) => !c.includes('compose.pgdata.yaml'));
const CASES = [['up.sh', []], ['e2e/up-e2e.sh', []], ['upgrade.sh', ['web']]];

for (const [script, args] of CASES) {
  test(`${script}: once the named database volume exists, every compose call includes compose.pgdata.yaml`, () => {
    const r = run(sandbox(), script, args, { ...HAS_DATA, STUB_PGDATA: '1' });
    assert.ok(r.calls.some((c) => /^compose\b/.test(c)));
    assert.ok(usesPgdata(r), r.calls.join('\n'));
  });
  test(`${script}: MEDICURIA_SYNTHETIC_PGDATA=1 asks for the named database volume on a new stack`, () => {
    const r = run(sandbox(), script, args, { MEDICURIA_SYNTHETIC_PGDATA: '1' });
    assert.ok(usesPgdata(r), r.calls.join('\n'));
  });
  test(`${script}: asking for the named volume on a stack whose data was not moved yet is refused`, () => {
    const r = run(sandbox(), script, args, { ...HAS_DATA, MEDICURIA_SYNTHETIC_PGDATA: '1' });
    assert.equal(r.status, 2);
    assert.match(r.out, /refused/i);
    assert.match(r.out, /NAMED_DATABASE_VOLUME\.md/);
    assert.deepEqual(r.calls.filter((c) => /^compose\b/.test(c)), [], 'no compose call: an empty database must never be started beside the real one');
  });
  test(`${script}: without the volume and without the setting nothing changes`, () => {
    assert.ok(neverPgdata(run(sandbox(), script, args)));
  });
  test(`${script}: the failover set has its own named volumes, so the overlay is left out`, () => {
    assert.ok(neverPgdata(run(sandbox(), script, args, { STUB_PGDATA: '1', MEDICURIA_SYNTHETIC_PGDATA: '1', MEDICURIA_SYNTHETIC_FAILOVER: '1' })));
  });
}

test('compose.pgdata.yaml mounts the named volume where the PostgreSQL 18 image keeps its data', () => {
  const overlay = readFileSync(join(synthetic, 'compose.pgdata.yaml'), 'utf8');
  const lines = overlay.split('\n').filter((l) => !l.trimStart().startsWith('#'));
  const body = lines.join('\n');
  // postgres:18 declares VOLUME /var/lib/postgresql and writes to /var/lib/postgresql/18/docker. A mount at .../data would be ignored.
  assert.match(body, /source: pgdata, target: \/var\/lib\/postgresql \}/);
  assert.doesNotMatch(body, /\/var\/lib\/postgresql\/data/);
  assert.match(body, /^volumes:\n {2}pgdata: \{\}/m);
  assert.match(body, /^services:\n {2}postgres:/m);
  // The base file is left alone: giving an existing server a new, empty named volume there would start an empty database.
  assert.doesNotMatch(readFileSync(join(synthetic, 'compose.yaml'), 'utf8'), /pgdata/);
});

// --- a new hospital (install-hospital.sh) ---
function installRun(env = {}, box = sandbox()) {
  mkdirSync(join(box.dir, 'sets'), { recursive: true }); mkdirSync(join(box.dir, 'share'), { recursive: true });
  writeFileSync(join(box.dir, 'bin/crontab'), '#!/usr/bin/env bash\nif [ "${1:-}" = -l ]; then echo "no crontab for x" >&2; exit 1; fi\ncat >/dev/null\n');
  chmodSync(join(box.dir, 'bin/crontab'), 0o755);
  const fwd = (p) => join(box.dir, p).replaceAll('\\', '/');
  const r = run(box, 'install-hospital.sh', [], { MEDICURIA_HOSPITAL_ENV: fwd('site/hospital.env'), MEDICURIA_BACKUP_SCHEDULED_ELSEWHERE: '1', ...env });
  return { ...r, box, fwd, settings: existsSync(fwd('site/hospital.env')) ? readFileSync(fwd('site/hospital.env'), 'utf8') : '' };
}
const DECIDED = (box) => ({ MEDICURIA_SYNTHETIC_WEB_HOST: 'emr.hospital.test', MEDICURIA_BACKUP_DIR: join(box.dir, 'sets').replaceAll('\\', '/'),
  MEDICURIA_BACKUP_PASSPHRASE_FILE: join(box.dir, 'keys/passphrase').replaceAll('\\', '/'), MEDICURIA_BACKUP_KEY_HOLDERS: 'Head of IT, Director',
  MEDICURIA_BACKUP_NETWORK_DIR: join(box.dir, 'share').replaceAll('\\', '/'), MEDICURIA_BACKUP_SAME_DISK: '1' });

test('install-hospital.sh: without the backup and address decisions nothing starts, and everything missing is listed at once', () => {
  const r = installRun();
  assert.equal(r.status, 2, r.out);
  for (const w of ['WEB_HOST', 'BACKUP_DIR', 'PASSPHRASE_FILE', 'KEY_HOLDERS', 'NETWORK_DIR or']) assert.ok(r.out.includes(w), w);
  assert.deepEqual(r.calls.filter((c) => /^(compose|run)\b/.test(c)), []);
  assert.equal(r.settings, '');
});

test('install-hospital.sh: a new hospital has no sign-in without a password, a named database volume and memory limits, and keeps its settings', () => {
  const box = sandbox(), r = installRun(DECIDED(box), box);
  const started = r.calls.filter((c) => /^compose\b.*\sbuild\s/.test(c));
  assert.ok(started.length > 0, r.out);
  for (const f of ['compose.pgdata.yaml', 'compose.limits.yaml', 'compose.backup-share.yaml', 'compose.staff-signin.yaml']) assert.ok(started[0].includes('-f ' + f), f);
  for (const l of ['MEDICURIA_DEMO_LOGIN_FOR=reviewers', 'MEDICURIA_SYNTHETIC_DEMO_PERSONAS=0', 'MEDICURIA_SYNTHETIC_DEMO_RECORDS=0', 'MEDICURIA_SYNTHETIC_PGDATA=1',
    'MEDICURIA_SYNTHETIC_ISSUER=https://emr.hospital.test:13443/oidc', 'MEDICURIA_DEPLOY_KEEP_BACKUPS=5']) assert.ok(r.settings.split('\n').includes(l), l + '\n' + r.settings);
  const phrase = readFileSync(join(box.dir, 'keys/passphrase'), 'utf8').trim();
  assert.ok(phrase.length >= 20);
  assert.ok(!r.out.includes(phrase) && !r.settings.includes(phrase), 'the passphrase is neither shown nor copied');
});

test('install-hospital.sh: a second place on a disk of this server is refused before anything starts', () => {
  const box = sandbox(), r = installRun({ ...DECIDED(box), MEDICURIA_BACKUP_SAME_DISK: '' }, box);
  assert.equal(r.status, 2, r.out); assert.match(r.out, /a second place on another machine or disk/);
  assert.deepEqual(r.calls.filter((c) => /^(compose|run)\b/.test(c)), []);
});

test('install-hospital.sh: a machine that has the stack is refused before anything is written', () => {
  const box = sandbox(), r = installRun({ ...DECIDED(box), ...HAS_DATA }, box);
  assert.equal(r.status, 2); assert.equal(r.settings, ''); assert.ok(!existsSync(join(box.dir, 'keys')));
});

test('upgrade.sh: uses the settings of the hospital as text, and a value given to the command wins', () => {
  const box = sandbox(), file = join(box.dir, 'h.env');
  writeFileSync(file, '# c\nMEDICURIA_SYNTHETIC_EXTRA_COMPOSE=compose.staff-signin.yaml,compose.identity.yaml\nMEDICURIA_X=$(touch ran)\nPATH=/nowhere\n');
  const env = { ...HAS_DATA, MEDICURIA_HOSPITAL_ENV: file.replaceAll('\\', '/') };
  const r = run(box, 'upgrade.sh', ['web'], env);
  assert.ok(r.builds[0].includes('-f compose.identity.yaml'), r.out);
  assert.ok(!existsSync(join(box.stack, 'ran')));
  assert.ok(!run(sandbox(), 'upgrade.sh', ['web'], { ...env, MEDICURIA_SYNTHETIC_EXTRA_COMPOSE: 'compose.staff-signin.yaml' }).builds[0].includes('identity'));
});

test('upgrade.sh: makes the login of the portal relay before the new portal starts, and only then; a failure does not stop the update', () => {
  const relay = (c) => c.includes('db-init /init/portal-dispatcher.sh');
  const swap = (c) => c.includes('--force-recreate portal-core');
  for (const fails of ['', '1']) {
    const box = sandbox();
    writeFileSync(join(box.dir, 'bin/docker'), STUB.replace('if [ "$1" = compose ]', 'case "$*" in *portal-dispatcher.sh*) [ -z "${STUB_RELAY_FAILS:-}" ] || exit 1 ;; esac\nif [ "$1" = compose ]'));
    const r = run(box, 'upgrade.sh', ['portal-core'], { STUB_BUILD_OK: '1', STUB_RELAY_FAILS: fails });
    const calls = readFileSync(box.log, 'utf8').split('\n');
    assert.equal(calls.filter(relay).length, 1);
    assert.ok(calls.findIndex((c) => / build portal-core/.test(c)) < calls.findIndex(relay) && calls.findIndex(relay) < calls.findIndex(swap), calls.join('\n'));
    assert.equal(/portal relay login was not made/.test(JSON.stringify(r)), fails === '1');
  }
  const other = sandbox(); run(other, 'upgrade.sh', ['web'], { STUB_BUILD_OK: '1' });
  assert.ok(!readFileSync(other.log, 'utf8').includes('portal-dispatcher'));
});

test('restore-server.sh: the login of the portal relay comes after the databases and before the services, and its password is not set before the login is there', () => {
  const s = readFileSync(join(synthetic, 'restore-server.sh'), 'utf8');
  const at = ['say "3/5 databases"', 'db-init /init/portal-dispatcher.sh', 'open="$(db psql', 'up -d --no-build --no-deps "${SERVICES[@]}"'].map((x) => s.indexOf(x));
  assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), String(at));
  assert.ok(s.includes('sed "/^medicuria_portal_dispatcher /d" db/helper_roles'));
});

test('restore-server.sh: asks only for the services it started, gives the backup service its volume, and looks for the backup folders first', () => {
  const s = readFileSync(join(synthetic, 'restore-server.sh'), 'utf8');
  // db-init, the seeds and the other first-start steps have no container after a restore: the unnamed list would always end in "not ready".
  assert.match(s, /readiness\.sh --wait "[^"]+" "\$\{SERVICES\[@\]\}"/);
  assert.match(s, /_backup-archive:\/vol" "\$IMAGE" -c 'chown 10001:10001/);
  assert.ok(s.indexOf('MEDICURIA_BACKUP_OFFSITE_DIR; do') < s.indexOf('docker volume create'));
});

test('full_restore_rehearsal.sh: refuses without the written word that the machine may be emptied, and where the stack already is', () => {
  const box = sandbox();
  mkdirSync(join(box.stack, 'tests')); copyFileSync(join(synthetic, 'tests/full_restore_rehearsal.sh'), join(box.stack, 'tests/full_restore_rehearsal.sh'));
  const plain = run(box, 'tests/full_restore_rehearsal.sh');
  assert.equal(plain.status, 2, plain.out); assert.match(plain.out, /refused/); assert.deepEqual(plain.calls, []);
  const used = run(box, 'tests/full_restore_rehearsal.sh', [], { ...HAS_DATA, MEDICURIA_RESTORE_REHEARSAL: 'this-machine-may-be-emptied' });
  assert.equal(used.status, 2, used.out); assert.match(used.out, /already has the stack/);
  assert.ok(used.calls.every((c) => /^(volume ls|ps) /.test(c)), used.calls.join('\n'));
});

test('restore-server.sh: refused on a machine that already has the stack', () => {
  const r = run(sandbox(), 'restore-server.sh', ['/nowhere/medicuria-20260101T000000Z.sha256'], HAS_DATA);
  assert.equal(r.status, 2); assert.match(r.out, /refused/); assert.deepEqual(r.calls.filter((c) => /^(compose|run|volume create)\b/.test(c)), []);
});

test('compose.limits.yaml: every long-running service has a limit except the database', () => {
  const names = (f) => [...readFileSync(join(synthetic, f), 'utf8').replaceAll('\r', '').split(/^services:$/m)[1].split(/^\S/m)[0].matchAll(/^ {2}([a-z0-9-]+):/gm)].map((m) => m[1]);
  const limited = new Set(names('compose.limits.yaml'));
  const all = new Set(['compose.yaml', 'compose.e2e.yaml', 'compose.staff-signin.yaml', 'compose.identity.yaml'].flatMap(names));
  assert.deepEqual([...all].filter((s) => !limited.has(s) && !/^(seed|db-init|.*-(init|seed|authority|probe|handout))$/.test(s)), ['postgres']);
  assert.deepEqual([...limited].filter((s) => !all.has(s)), []);
});

test('restart-unhealthy.sh: only a service that failed two looks in a row, a limited number of times, and never when the database is ill', () => {
  const box = sandbox(), state = join(box.dir, 'state').replaceAll('\\', '/');
  writeFileSync(join(box.dir, 'bin/docker'), '#!/usr/bin/env bash\nprintf "%s\\n" "$*" >>"$STUB_LOG"\ncase "$1" in ps) printf "%b" "$STUB_SICK" ;; esac\n');
  const look = (sick, max = '1') => run(box, 'restart-unhealthy.sh', [], { STUB_SICK: sick, MEDICURIA_RESTART_STATE_DIR: state, MEDICURIA_RESTART_HUNG_MAX: max }).calls.filter((c) => c.startsWith('restart')).length;
  assert.equal(look('a1 web\\n'), 0, 'first look');
  assert.equal(look('a1 web\\nb2 postgres\\n'), 0, 'the database is ill');
  assert.equal(look('a1 web\\n'), 1);
  assert.equal(look('a1 web\\n'), 1, 'no second restart in the hour');
});

for (const f of ['up.sh', 'upgrade.sh', 'data-guards.sh', 'e2e/up-e2e.sh', 'install-hospital.sh', 'hospital-settings.sh', 'restart-unhealthy.sh', 'restore-server.sh',
  'tests/full_restore_rehearsal.sh', 'renew-certificates.sh']) {
  test(`bash -n and LF line endings: ${f}`, () => {
    const p = join(synthetic, f);
    assert.equal(spawnSync('bash', ['-n', p], { encoding: 'utf8' }).status, 0);
    assert.ok(!readFileSync(p, 'utf8').includes('\r'), 'a shell script with CRLF fails on the server');
  });
}

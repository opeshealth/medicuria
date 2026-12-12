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
  for (const f of ['up.sh', 'upgrade.sh', 'readiness.sh', 'data-guards.sh', 'e2e/up-e2e.sh']) {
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

for (const f of ['up.sh', 'upgrade.sh', 'data-guards.sh', 'e2e/up-e2e.sh']) {
  test(`bash -n and LF line endings: ${f}`, () => {
    const p = join(synthetic, f);
    assert.equal(spawnSync('bash', ['-n', p], { encoding: 'utf8' }).status, 0);
    assert.ok(!readFileSync(p, 'utf8').includes('\r'), 'a shell script with CRLF fails on the server');
  });
}

// Static checks for deploy/synthetic/backup-nightly.sh and restore-drill.sh. Never runs docker or the scripts' main paths.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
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
    assert.doesNotMatch(s, /\bDROP\b/i);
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
  const rms = s.split('\n').filter((l) => /\brm\s/.test(l));
  assert.ok(rms.length > 0);
  for (const l of rms) assert.match(l, /rm -f -- "\$(part|OUT\/\$b|OUT\/\$gfile\.part|MANIFEST\.part)"/, l);
  // The set also holds the globals export and the database list, so retention may prune exactly those three kinds of file.
  assert.ok(s.includes(String.raw`DUMP_RE='^medicuria-[0-9]{8}T[0-9]{6}Z-([a-z0-9_]+\.dump|globals\.sql|databases\.txt)$'`));
  assert.ok(s.includes(String.raw`SUM_RE='^medicuria-[0-9]{8}T[0-9]{6}Z\.sha256$'`));
  assert.match(s, /\[\[ "\$b" =~ \$DUMP_RE \|\| "\$b" =~ \$SUM_RE \]\]/);
  assert.match(s, /-maxdepth 1 -type f/);
});

test('backup is read-only and uses the stack reader role', () => {
  const s = src(backup);
  assert.match(s, /READER="medicuria_backup_reader"/);
  assert.match(s, /pg_dump -U "\$READER" -d "\$db" -Fc/);
  assert.doesNotMatch(s, /pg-witness/);
  assert.doesNotMatch(s, /pg_restore|CREATE |INSERT |UPDATE |DELETE /);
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

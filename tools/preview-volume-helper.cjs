'use strict';
/** Copies a preview build and proves by hash that the copy equals the source. Links and unsafe names are refused. */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const assert = require('node:assert/strict');
const sha = value => crypto.createHash('sha256').update(value).digest('hex');
function relativeName(value) {
  assert.equal(typeof value, 'string');
  assert.ok(value.length > 0 && value.length <= 4096, 'Invalid path length');
  assert.ok(!/[\\:\x00-\x1f\x7f]/.test(value) && !value.startsWith('/'), 'Unsafe relative path');
  for (const part of value.split('/')) {
    assert.ok(part && part !== '.' && part !== '..' && !/[. ]$/.test(part), 'Unsafe path component');
    assert.ok(!/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part), 'Reserved path component');
  }
  return value;
}
function rootDirectory(root) {
  root = path.resolve(root);
  let current = root;
  while (true) {
    if (fs.existsSync(current)) assert.ok(!fs.lstatSync(current).isSymbolicLink(), 'Symlink/reparse root refused');
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  assert.ok(fs.lstatSync(root).isDirectory(), 'Snapshot root must be a directory');
  return root;
}
function fileHash(file) {
  const before = fs.lstatSync(file);
  assert.ok(before.isFile() && !before.isSymbolicLink(), 'Only regular files are allowed');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const opened = fs.fstatSync(fd);
    assert.ok(opened.isFile() && opened.ino === before.ino && opened.dev === before.dev, 'Source type changed');
    const hash = crypto.createHash('sha256'), buffer = Buffer.alloc(128 * 1024);
    let n, size = 0;
    while ((n = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) { hash.update(buffer.subarray(0, n)); size += n; }
    const after = fs.fstatSync(fd), linked = fs.lstatSync(file);
    assert.ok(!linked.isSymbolicLink() && linked.isFile() && linked.ino === opened.ino && linked.dev === opened.dev && opened.size === size && after.size === size && opened.mtimeMs === after.mtimeMs && linked.mtimeMs === after.mtimeMs, 'Source changed while hashing');
    return {size, sha256: hash.digest('hex')};
  } finally { fs.closeSync(fd); }
}
function manifestDigest(manifest) {
  return sha(JSON.stringify({version: 1, buildId: manifest.buildId, entries: manifest.entries}));
}
function validateManifest(manifest) {
  assert.deepEqual(Object.keys(manifest).sort(), ['buildId', 'digest', 'entries', 'version']);
  assert.equal(manifest.version, 1);
  assert.match(manifest.buildId, /^[A-Za-z0-9_-]{1,100}$/);
  assert.ok(Array.isArray(manifest.entries) && manifest.entries.length > 0 && manifest.entries.length <= 1000000);
  const names = new Map(), types = new Map();
  let previous = '';
  for (const entry of manifest.entries) {
    relativeName(entry.path);
    assert.ok(entry.path > previous, 'Entries must be uniquely sorted'); previous = entry.path;
    const folded = entry.path.normalize('NFC').toLowerCase();
    assert.ok(!names.has(folded), 'Case/Unicode path collision'); names.set(folded, true);
    assert.ok(entry.type === 'directory' || entry.type === 'file', 'Unknown entry type');
    assert.deepEqual(Object.keys(entry).sort(), entry.type === 'file' ? ['path', 'sha256', 'size', 'type'] : ['path', 'type']);
    if (entry.type === 'file') { assert.ok(Number.isSafeInteger(entry.size) && entry.size >= 0); assert.match(entry.sha256, /^[a-f0-9]{64}$/); }
    types.set(entry.path, entry.type);
  }
  for (const entry of manifest.entries) {
    const pieces = entry.path.split('/'); pieces.pop();
    while (pieces.length) { assert.equal(types.get(pieces.join('/')), 'directory', 'Missing/wrong parent type'); pieces.pop(); }
  }
  assert.equal(types.get('BUILD_ID'), 'file', 'BUILD_ID is required');
  assert.equal(manifest.digest, manifestDigest(manifest), 'Manifest digest mismatch');
  return manifest;
}
function buildManifest(root, {excludeCache = false, virtualCache = false} = {}) {
  root = rootDirectory(root);
  const entries = [];
  function walk(relative) {
    const directory = path.join(root, ...relative.split('/').filter(Boolean));
    for (const name of fs.readdirSync(directory)) {
      const rel = relative ? relative + '/' + name : name;
      if (excludeCache && rel === 'cache') continue;
      relativeName(rel);
      const full = path.join(root, ...rel.split('/')), stat = fs.lstatSync(full);
      assert.ok(!stat.isSymbolicLink(), 'Symlink/reparse entries refused');
      if (stat.isDirectory()) { entries.push({path: rel, type: 'directory'}); walk(rel); }
      else { assert.ok(stat.isFile(), 'Non-regular entry refused'); entries.push({path: rel, type: 'file', ...fileHash(full)}); }
    }
  }
  walk('');
  if (virtualCache) entries.push({path: 'cache', type: 'directory'});
  entries.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
  const buildEntry = entries.find(entry => entry.path === 'BUILD_ID'); assert.ok(buildEntry?.type === 'file');
  const buildId = fs.readFileSync(path.join(root, 'BUILD_ID'), 'utf8').trim();
  const manifest = {version: 1, buildId, entries}; manifest.digest = manifestDigest(manifest);
  return validateManifest(manifest);
}
function verify(root, expected) {
  validateManifest(expected);
  const actual = buildManifest(root);
  assert.equal(actual.digest, expected.digest, 'Snapshot content/type/tree mismatch');
  assert.deepEqual(actual.entries, expected.entries, 'Snapshot entry mismatch');
  return actual;
}
/** Copies a build into an empty place and verifies each file against the manifest. Neither folder may lie inside the other. */
function copyVerified(source, destination, expected) {
  source = rootDirectory(source); destination = path.resolve(destination);
  const relation = path.relative(source, destination);
  assert.ok(relation && !(!relation.startsWith('..' + path.sep) && relation !== '..' && !path.isAbsolute(relation)), 'Destination overlaps source');
  const reverse = path.relative(destination, source);
  assert.ok(reverse && (reverse === '..' || reverse.startsWith('..' + path.sep) || path.isAbsolute(reverse)), 'Source overlaps destination');
  validateManifest(expected);
  if (!fs.existsSync(destination)) fs.mkdirSync(destination);
  rootDirectory(destination); assert.equal(fs.readdirSync(destination).length, 0, 'Destination must be empty'); fs.chmodSync(destination,0o755);
  for (const entry of expected.entries.filter(e => e.type === 'directory').sort((a, b) => a.path.split('/').length - b.path.split('/').length)) {const directory=path.join(destination,...entry.path.split('/'));fs.mkdirSync(directory,{mode:0o755});fs.chmodSync(directory,0o755);}
  for (const entry of expected.entries.filter(e => e.type === 'file')) {
    const input = path.join(source, ...entry.path.split('/')), output = path.join(destination, ...entry.path.split('/'));
    const before = fs.lstatSync(input); assert.ok(before.isFile() && !before.isSymbolicLink(), 'Source file type mismatch');
    const read = fs.openSync(input, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
    let write;
    try {
      const opened = fs.fstatSync(read); assert.ok(opened.ino === before.ino && opened.dev === before.dev, 'Source changed before open');
      write = fs.openSync(output, fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL | (fs.constants.O_NOFOLLOW || 0), 0o644);
      const hash = crypto.createHash('sha256'), buffer = Buffer.alloc(128 * 1024); let n, size = 0;
      while ((n = fs.readSync(read, buffer, 0, buffer.length, null)) > 0) { let offset = 0; while (offset < n) offset += fs.writeSync(write, buffer, offset, n - offset); hash.update(buffer.subarray(0, n)); size += n; }
      fs.fchmodSync(write,0o644); fs.fsyncSync(write);
      const after = fs.fstatSync(read), linked = fs.lstatSync(input);
      assert.ok(after.size === opened.size && after.mtimeMs === opened.mtimeMs && linked.isFile() && !linked.isSymbolicLink() && linked.ino === opened.ino && linked.dev === opened.dev && linked.mtimeMs === after.mtimeMs, 'Source changed during copy');
      assert.equal(size, entry.size); assert.equal(hash.digest('hex'), entry.sha256, 'Copied file hash mismatch');
    } finally { fs.closeSync(read); if (write !== undefined) fs.closeSync(write); }
  }
  return verify(destination, expected);
}
function cloneSnapshot(source, destination) {
  const expected = buildManifest(source, {excludeCache: true, virtualCache: true});
  copyVerified(source, destination, expected);
  assert.equal(buildManifest(source, {excludeCache: true, virtualCache: true}).digest, expected.digest, 'Build changed during host snapshot');
  return expected;
}
function verifySeal(root,manifest){
  verify(root,manifest);
  for(const entry of manifest.entries){const file=path.join(root,...entry.path.split('/'));const stat=fs.lstatSync(file);assert.ok(!stat.isSymbolicLink()&&(entry.type==='file'?stat.isFile():stat.isDirectory()),'Type changed while sealing');fs.chmodSync(file,entry.type==='file'?0o644:0o755);}
  fs.chmodSync(root,0o755);return manifest;
}
module.exports = {relativeName, validateManifest, buildManifest, manifestDigest, verify, copyVerified, cloneSnapshot, verifySeal};
if (require.main === module) {
  const [mode, source, target, manifestPath] = process.argv.slice(2);
  try {
    let manifest;
    if (mode === 'clone') { manifest = cloneSnapshot(source, target); fs.writeFileSync(manifestPath, JSON.stringify(manifest)); }
    else if (mode === 'manifest') { manifest = buildManifest(source); fs.writeFileSync(target, JSON.stringify(manifest)); }
    else if (mode === 'verify-seal') { manifest = verifySeal(source, JSON.parse(fs.readFileSync(target,'utf8'))); }
    else if (mode === 'verify') { manifest = verify(source, JSON.parse(fs.readFileSync(target, 'utf8'))); }
    else throw Error('Unknown manifest operation');
    console.log(JSON.stringify({buildId: manifest.buildId, digest: manifest.digest, entries: manifest.entries.length}));
  } catch (error) { console.error('Snapshot verification failed: ' + error.message); process.exitCode = 1; }
}

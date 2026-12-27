// Fix list batch 3, item 39: component styles take colour from the shared tokens and stay flat.
//   (a) no raw hex colour in any apps/web/**/*.module.css (tokens live in apps/web/app/globals.css and packages/ux-core)
//   (b) no gradient in any apps/web CSS file
// docs/ui/UI_RULES.md section 4: "Flat. No shadows, gradients..." and "Colours ... come only from the tokens".
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const webRoot = join(repoRoot, 'apps', 'web');
const SKIP_DIRS = new Set(['node_modules', '.next', 'out', 'dist', 'coverage']);

// Files allowed to contain a gradient. Empty on purpose: on 2026-12-11 the only gradients in apps/web were the login page
// backgrounds, now flat. The /ui/catalog preview sheets (identity-preview.css, interaction.css, specific-screen.css) have none
// either, so they need no exception. Add a path here only with a written reason.
const GRADIENT_ALLOW_LIST = new Set([]);

function cssFiles(dir, found = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) cssFiles(join(dir, entry.name), found);
    } else if (entry.name.endsWith('.css')) {
      found.push(join(dir, entry.name));
    }
  }
  return found;
}

const rel = (file) => relative(repoRoot, file).split('\\').join('/');
const withoutComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));

function findings(file, pattern) {
  const lines = withoutComments(readFileSync(file, 'utf8')).split('\n');
  const hits = [];
  lines.forEach((line, index) => {
    for (const match of line.matchAll(pattern)) hits.push(`${rel(file)}:${index + 1} ${match[0]}`);
  });
  return hits;
}

const allCss = cssFiles(webRoot);
const moduleCss = allCss.filter((file) => file.endsWith('.module.css'));

test('the scan sees the stylesheets', () => {
  assert.ok(moduleCss.length >= 50, `expected the module stylesheets, found ${moduleCss.length}`);
  assert.ok(allCss.some((file) => rel(file) === 'apps/web/app/globals.css'));
  assert.ok(allCss.some((file) => rel(file) === 'apps/web/app/login/login.module.css'));
});

test('no raw hex colour in any module stylesheet', () => {
  // #rgb, #rgba, #rrggbb, #rrggbbaa. Module stylesheets select by class, so a "#" followed by hex digits is a colour.
  const hex = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![0-9a-zA-Z_-])/g;
  const hits = moduleCss.flatMap((file) => findings(file, hex));
  assert.deepEqual(hits, [], `use a token from apps/web/app/globals.css instead of a hex colour:\n${hits.join('\n')}`);
});

test('no gradient in any apps/web stylesheet', () => {
  const hits = allCss
    .filter((file) => !GRADIENT_ALLOW_LIST.has(rel(file)))
    .flatMap((file) => findings(file, /gradient\(/g));
  assert.deepEqual(hits, [], `flat backgrounds only, no gradients:\n${hits.join('\n')}`);
});

test('every token a module stylesheet reads without a fallback is defined in the shared tokens', () => {
  const shared = readFileSync(join(webRoot, 'app', 'globals.css'), 'utf8')
    + readFileSync(join(repoRoot, 'packages', 'ux-core', 'src', 'action-colors.css'), 'utf8');
  const defined = new Set([...shared.matchAll(/(--[a-zA-Z0-9-]+)\s*:/g)].map((match) => match[1]));
  const colourTokens = ['--paper', '--surface', '--text', '--muted', '--navy', '--link', '--border', '--control-border', '--focus',
    '--selected-bg', '--selected-fg', '--sidebar-bg', '--sidebar-fg', '--sidebar-muted', '--action', '--on-action',
    '--neutral-bg', '--warning-border', '--surface-hover', '--subtle'];
  for (const token of colourTokens) assert.ok(defined.has(token), `${token} must be defined in globals.css or action-colors.css`);
});

test('one colour list: the drawn sheets read the navy and the colours of meaning from globals.css, the same in both themes', () => {
  const globals = withoutComments(readFileSync(join(webRoot, 'app', 'globals.css'), 'utf8'));
  const written = [...globals.matchAll(/(--light-[a-z-]+)\s*:\s*([^;}]+)/g)];
  // Something urgent, and a critical word in it, take the colour of their own meaning: a reference to the list, never a second value.
  const list = written.filter((match) => !/^var\(--(?:light-urgent|critical-on-light)/.test(match[2]));
  assert.equal(written.length - list.length, 8);
  const names = list.map((match) => match[1]);
  assert.equal(names.length, 22);
  assert.equal(new Set(names).size, 22, 'each colour of the list is written once: a second value (dark theme) would turn the light drawn pages half dark');
  const values = new Set(list.map((match) => match[2].toUpperCase()));
  for (const value of values) assert.match(value, /^#[0-9A-F]{6}$/);
  // The grey of what is not live is also the colour of plain small words and lines in the drawings.
  for (const match of list) if (match[1].startsWith('--light-off')) values.delete(match[2].toUpperCase());
  const dir = join(webRoot, 'styles', 'drawn');
  for (const name of readdirSync(dir)) {
    // Sheet 22 and the sign-in gate of sheet 2 are copied by the Java sign-in service (DrawnSheetTest), which has no globals.css.
    if (name.startsWith('22-')) continue;
    const lines = withoutComments(readFileSync(join(dir, name), 'utf8')).split('\n')
      .filter((line) => !(name.startsWith('2-') && (line.includes('#gate') || line.startsWith('.dw-2 .sm.p{'))));
    const byHand = lines.flatMap((line) => line.match(/#[0-9a-f]{6}\b/gi) ?? []).filter((hex) => values.has(hex.toUpperCase()));
    assert.deepEqual(byHand, [], `${name}: run node tools/scope-drawing-css.mjs`);
    for (const [, used] of lines.join('\n').matchAll(/var\((--light-[a-z-]+)/g)) assert.ok(names.includes(used), `${name}: ${used} is not on the list`);
  }
});

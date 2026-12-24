/** Every joined page and button exists in the drawing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/index.ts');
const { SPEC } = await app('src/drawn/spec.ts');
const en = (s) => s.split('|')[0];
const bi = (s, at) => assert.match(s, /^[^|]+(\|[^|]+)?$/, `${at}: ${s}`);

test('every wired page is a page of the drawing, and every home is a desk', () => {
  const ids = new Set(Object.keys(SPEC.screens).map((k) => k.slice(k.indexOf(':') + 1)));
  for (const k of Object.keys(SCREENS)) assert.ok(k.includes(':') ? SPEC.screens[k] : ids.has(k), k);
  for (const d of Object.keys(HOME)) assert.ok(SPEC.desks[d], d);
});
test('every wired button is drawn on its page, or is an extra step with both languages', () => {
  for (const [k, w] of Object.entries(SCREENS)) {
    const pages = Object.entries(SPEC.screens).filter(([id]) => id === k || (!k.includes(':') && id.endsWith(`:${k}`))).map(([, s]) => s);
    for (const [of, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) for (const [label, a] of Object.entries(map ?? {})) {
      const drawn = pages.some((s) => s[of].some((b) => en(b.label) === en(label)));
      assert.ok(drawn || label.includes('|'), `${k}: "${label}" is not drawn and has no French`);
      if (a.kind === 'missing') assert.ok(a.why.includes('|'), `${k}: ${label}: the reason needs French`);
      for (const f of a.fields ?? []) { bi(f.l, k); assert.ok(f.ty, `${k}: ${f.l}`); }
    }
  }
});
test('nobody is offered a sex other than male or female', () => {
  for (const [k, w] of Object.entries(SCREENS)) for (const a of [...Object.values(w.actions ?? {}), ...Object.values(w.rowActions ?? {})]) for (const f of a.fields ?? [])
    if (/^sex/i.test(f.l)) assert.deepEqual((f.o ?? []).map(en).sort(), ['Female', 'Male'], k);
});

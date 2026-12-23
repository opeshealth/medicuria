import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';

const { buttonsOf } = await app('src/drawn/buttons.ts');
const { SCREENS } = await app('src/drawn/wire/index.ts');
const { documentHtml } = await app('src/drawn/printHtml.ts');
const b = (label, more = {}) => ({ label, ...more });
const page = { title: 'T', sub: '', steps: [], tabs: [], listed: true, rowButtons: [], buttons: [b('All|Tous'), b('Save|Garder', { form: { title: 'S', submit: 'S', fields: [] } }), b('Preview and print this list|Aperçu', { doc: 'gp' })] };

test('a drawn form without a service is named as not on the phone, never opened', () => {
  assert.deepEqual(buttonsOf('reception', 'test-page', page, 'page').map((x) => x.target.kind), ['filter', 'missing', 'doc']);
});
test('a wired button works, and one that does not fit the record is left out', () => {
  SCREENS['test-page'] = { actions: { Save: { submit: async () => ({ kind: 'sent' }) } }, rowActions: { 'Close|Fermer': { submit: async () => ({ kind: 'sent' }), when: (r) => r.raw.open } } };
  assert.equal(buttonsOf('reception', 'test-page', page, 'page')[1].target.kind, 'form');
  assert.equal(buttonsOf('reception', 'test-page', page, 'record', { id: '1', title: 'a', raw: { open: false } }).length, 0);
  assert.equal(buttonsOf('reception', 'test-page', page, 'record', { id: '1', title: 'a', raw: { open: true } })[0].label, 'Close|Fermer');
  delete SCREENS['test-page'];
});
test('a printed page never carries typed code', () => {
  const h = documentHtml({ title: '<script>x</script>', paper: 'A4', facts: [['a', '<b>']], head: [], lines: [['"&']], totals: [], text: [], signs: [], footer: '' }, { name: '<i>', address: null, city: null, phone: null, email: null, sealUri: null }, 'en');
  assert.ok(!/<script|<b>&|<i>/.test(h.replace(/<b>/, '').replace(/<b>/, '')) && h.includes('&#60;script&#62;'));
});

test('the main button is the one drawn navy, else the first action that is not a danger, and icons are those drawn', async () => {
  const { mainButton } = await app('src/drawn/buttons.ts');
  const { SPEC } = await app('src/drawn/spec.ts');
  const b = (label, drawn) => ({ label, key: label, drawn, target: { kind: 'form' } });
  const list = [b('Print', { doc: 'gp' }), b('Write handover', { act: 0 }), b('Hand over the ward', { act: 1 })];
  assert.equal(mainButton(list).key, 'Write handover');
  assert.equal(mainButton([b('Void', { act: 0, danger: true }), list[1]]), null);
  assert.equal(mainButton([list[0]]), null);
  assert.equal(mainButton([b('Report an incident', { act: 0 })]), null, 'drawn white');
  const walkIn = SPEC.screens['reception:arrivals'].buttons.find((x) => x.label.startsWith('Add walk-in'));
  assert.deepEqual([walkIn.main, walkIn.icon], [true, 'plus']);
});

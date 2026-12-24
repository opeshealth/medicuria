/** Icons and colours follow the drawing. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';

const { iconFor, deskIcon, fieldIconFor, rowTone, toneFor } = await app('src/drawn/icons.ts');
const { DRAWN_ICONS } = await app('src/components/drawnIcons.generated.ts');
const { SPEC } = await app('src/drawn/spec.ts');

test('every desk, page and field uses an icon of the drawing', () => {
  assert.equal(Object.keys(DRAWN_ICONS).length, 68);
  for (const d of Object.keys(SPEC.desks)) assert.ok(deskIcon(d) !== 'file' && DRAWN_ICONS[deskIcon(d)], d);
  for (const s of Object.values(SPEC.screens)) assert.ok(DRAWN_ICONS[iconFor(s.title)], s.title);
  assert.deepEqual(['Collect specimen', 'Take payment|Encaisser', 'Wards and beds', 'My check-in code'].map(iconFor), ['tube', 'cash', 'bed', 'scan']);
  assert.deepEqual(['Quantity', 'Patient', 'Reason'].map(fieldIconFor), ['box', 'user', 'note']);
});
test('a button is coloured by what it does', () => {
  assert.deepEqual(['Remove from the queue|Retirer', 'Emergency: skip payment', 'Confirm arrival', 'Queue ticket'].map(toneFor), ['bad', 'warn', 'ok', null]);
});
test('a line is coloured by its own state or its urgent mark, never by its words, so both languages agree', () => {
  assert.deepEqual([{ status: { label: 'Expired|Périmé', tone: 'bad' } }, { status: { label: 'To pay|À payer', tone: 'warn' } }, { status: { label: 'Ready|Prêt', tone: 'ok' } }, { urgent: true, status: { label: 'To collect|À prélever', tone: 'info' } }, {}].map(rowTone), ['bad', 'warn', null, 'bad', null]);
  for (const title of ['Urgent results ready within, minutes', 'Résultats urgents', 'expires 20/01/2027', 'périme le 20/01/2027', 'Allergy']) assert.equal(rowTone({ title, sub: title, status: { label: title, tone: 'plain' } }), null, title);
});

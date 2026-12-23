import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from './bench.mjs';

const { iconFor, deskIcon, fieldIconFor, flagOf, toneFor } = await app('src/drawn/icons.ts');
const { DRAWN_ICONS } = await app('src/components/drawnIcons.generated.ts');
const { SPEC } = await app('src/drawn/spec.ts');

test('every desk, page and field uses an icon of the drawing', () => {
  assert.equal(Object.keys(DRAWN_ICONS).length, 68);
  for (const d of Object.keys(SPEC.desks)) assert.ok(deskIcon(d) !== 'file' && DRAWN_ICONS[deskIcon(d)], d);
  for (const s of Object.values(SPEC.screens)) assert.ok(DRAWN_ICONS[iconFor(s.title)], s.title);
  assert.deepEqual(['Collect specimen', 'Take payment|Encaisser', 'Wards and beds', 'My check-in code'].map(iconFor), ['tube', 'cash', 'bed', 'file']);
  assert.deepEqual(['Quantity', 'Patient', 'Reason'].map(fieldIconFor), ['box', 'user', 'note']);
});
test('a button is coloured by what it does', () => {
  assert.deepEqual(['Remove from the queue|Retirer', 'Emergency: skip payment', 'Confirm arrival', 'Queue ticket'].map(toneFor), ['bad', 'warn', 'ok', null]);
});
test('a line is coloured by its words, and never red when the words say there is no danger', () => {
  assert.deepEqual(['Allergy: Penicillin', 'Allergie : pénicilline', 'Expired 3 Dec', 'To pay', 'En attente', 'Medical A'].map(flagOf), ['bad', 'bad', 'bad', 'warn', 'warn', null]);
  assert.deepEqual(['No known allergy', 'Aucune allergie connue', 'Not urgent', 'No allergies'].map(flagOf), [null, null, null, null]);
});

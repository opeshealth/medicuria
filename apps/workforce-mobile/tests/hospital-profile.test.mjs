/** The phone follows the hospital profile: how a day is written and typed, the currency, and how long a paused form is kept. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, hospital } from './bench.mjs';

const u = await app('src/drawn/wire/util.ts'), { tr } = await app('src/drawn/spec.ts'), paused = await app('src/drawn/paused.ts');
const { refreshHospitalDisplay } = await app('src/hospital/display.ts');
const PATH = 'GET operations/operations/M29/facility-profile/display';
const answer = (dateFormat, defaultCurrency, pausedFormHours) => ({ [PATH]: { configured: true, values: { dateFormat, defaultCurrency }, timeZone: 'Africa/Douala', pausedFormHours } });

test('a day is shown, typed and hinted in the same order, whatever the hospital chose', async () => {
  const late = '2026-12-23T23:30:00Z';
  for (const [format, day, hint] of [['DD/MM/YYYY', '24/12/2026', 'JJ/MM/AAAA'], ['MM/DD/YYYY', '12/24/2026', 'MM/JJ/AAAA'], ['YYYY-MM-DD', '2026-12-24', 'AAAA-MM-JJ']]) {
    hospital(answer(format, 'XAF', 12)); await refreshHospitalDisplay();
    assert.deepEqual([u.showDate(late, 'en'), u.showDate(late, 'fr'), u.typedDate('2026-12-24'), u.isoDate(day), u.dayHint('fr')], [day, day, day, '2026-12-24', hint], format);
    assert.ok(u.showDateTime(late, 'en').startsWith(day)); assert.ok(u.hospitalInstant(day, '00:30'));
  }
  hospital(answer('DD/MM/YYYY', 'XAF', 12)); await refreshHospitalDisplay();
});
test('the currency of the hospital is on amounts and in the words of a form', async () => {
  assert.match(u.fcfa(1500, 'en'), /FCFA$/); assert.equal(tr('Amount FCFA|Montant FCFA', 'fr'), 'Montant FCFA');
  hospital(answer('DD/MM/YYYY', 'EUR', 12)); await refreshHospitalDisplay();
  assert.match(u.fcfa(1500, 'en'), /EUR$/); assert.equal(tr('Amount FCFA|Montant FCFA', 'fr'), 'Montant EUR');
  hospital({ [PATH]: [503, {}] }); await refreshHospitalDisplay(); assert.match(u.fcfa(1500, 'en'), /EUR$/, 'a failed read changes nothing');
  hospital(answer('DD/MM/YYYY', 'XAF', 12)); await refreshHospitalDisplay();
});
test('a paused form is kept for the hours the hospital chose, never longer than three days', async () => {
  const now = Date.now;
  try {
    await paused.pauseForm(7, { href: '/x', title: 'X|X', values: { 0: 'a' } });
    hospital(answer('DD/MM/YYYY', 'XAF', 2)); await refreshHospitalDisplay();
    assert.ok(paused.keptForm('/x')); Date.now = () => now() + 3 * 3_600_000; assert.equal(paused.keptForm('/x'), null);
    hospital(answer('DD/MM/YYYY', 'XAF', 500)); await refreshHospitalDisplay(); assert.equal(paused.keptForm('/x'), null, 'a number outside 1 to 72 is not taken');
    hospital(answer('DD/MM/YYYY', 'XAF', 24)); await refreshHospitalDisplay(); assert.ok(paused.keptForm('/x'));
  } finally { Date.now = now; await paused.clearPausedForms(); }
});

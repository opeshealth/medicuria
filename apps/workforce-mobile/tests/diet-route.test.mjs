/** A diet from the order to the tray that comes back: what the phone offers each job and what it sends, held against services/nutrition-core. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/doctor.ts');
const { SCREENS: SUPPLY } = await app('src/drawn/wire/supply.ts');
const { mayUse } = await app('src/drawn/access.ts');
const { default: JOBS } = await import('../src/medicuria/jobRights.generated.json', { with: { type: 'json' } });
const P1 = '11111111-1111-4111-8111-111111111111', E1 = '22222222-2222-4222-8222-222222222222', X = '33333333-3333-4333-8333-333333333333';
const N = 'nutrition/nutrition', c = ctx('kitchen'), diet = SCREENS['w-diet-orders'];
const bed = { patientRef: P1, patientLabel: 'TEST ONE', wardCode: 'MED', bedCode: '1', allergenCodes: ['PEANUT'] };
const own = { items: [{ id: X, patientRef: P1, status: 'PRESCRIBED', version: 1, dietCategory: 'DIABETIC', texture: 'NORMAL', prescriberId: 'staff-1' }] };
const people = (value) => ({ settings: [{ key: 'meal_cutoff_hours', value: 4 }, { key: 'diet_order_people', value }] });

test('the author may put the diet in force when the hospital asks for one person, and not when it asks for two or does not say', async () => {
  const approve = diet.rowActions['Approve|Approuver'];
  for (const [settings, offered] of [[people(1), true], [people(2), false], [{ settings: [] }, false], [[403, {}], false]]) {
    hospital({ [`GET ${N}/worklist`]: { items: [bed] }, [`GET ${N}/orders`]: own, [`GET ${N}/facility-settings`]: settings });
    const [row] = await diet.list.load(c);
    assert.equal(approve.when(row), offered, JSON.stringify(settings));
  }
});

test('a new diet for a patient without one is an order; with one in force it is an amendment that keeps the food rules', async () => {
  const send = async (patient, status = {}) => {
    const calls = hospital({ [`GET ${N}/worklist`]: { items: [patient] }, [`POST ${N}/orders`]: status, [`POST ${N}/orders/${E1}/amend`]: status });
    await diet.actions['New diet order'].submit({ values: { 0: P1, 1: 'Low salt', 2: 'peanut' }, row: null, key: KEY, ctx: c });
    return calls.filter((x) => x.method === 'POST');
  };
  let [post, ...more] = await send(bed);
  assert.equal(more.length, 0); assert.equal(post.path, `${N}/orders`); assert.deepEqual(post.body.excludedAllergens, ['PEANUT']); assert.deepEqual(post.body.restrictions, []);
  [post, ...more] = await send({ ...bed, orderId: E1, orderStatus: 'APPROVED', orderVersion: 2, restrictions: ['LOW_POTASSIUM'], excludedAllergens: ['PEANUT', 'MILK'] });
  assert.equal(more.length, 0); assert.equal(post.path, `${N}/orders/${E1}/amend`); assert.equal(post.key, KEY);
  assert.equal(post.body.expectedVersion, 2); assert.ok(post.body.reason.trim() && post.body.reason.length <= 300);
  const o = post.body.content;
  assert.equal(o.patientRef, P1); assert.equal(o.diet, 'LOW_SODIUM'); assert.deepEqual(o.restrictions, ['LOW_POTASSIUM']); assert.deepEqual(o.excludedAllergens, ['PEANUT', 'MILK']);
});

test('the allergy text fits the 500 letters the service accepts', () => {
  const check = diet.actions['New diet order'].check;
  assert.deepEqual(check({ 0: P1, 1: 'Normal', 2: 'none' }), []); assert.equal(check({ 0: P1, 1: 'Normal', 2: 'x'.repeat(401) }).length, 1);
});

test('each step of the kitchen has a job that may do it', () => {
  const k = SUPPLY['w-kit-production'], t = SUPPLY['w-kitchen-trays'], d = SUPPLY['w-meal-delivery'];
  const find = (map, name) => Object.entries(map).find(([l]) => l.split('|')[0] === name)[1];
  const may = (job, w) => mayUse(w.needs, JOBS[job].rights);
  const steps = [['jobdietitian', diet.actions, 'New diet order'], ['jobdietitian', diet.rowActions, 'Stop the order'], ['jobdietitian2', diet.rowActions, 'Approve'], ['jobdietitian', k.actions, 'Plan a meal'], ['jobdietitian', k.rowActions, 'Cancel this meal'],
    ['jobdietitian2', k.rowActions, 'Close the list'], ['jobkitchenstaff', k.rowActions, 'Meals are cooked'], ['jobdietitian2', k.rowActions, 'Allow to leave'], ['jobkitchenstaff', t.rowActions, 'Put on a tray'], ['jobkitchenstaff', k.actions, 'Check a tray'],
    ['jobkitchenstaff', t.rowActions, 'Mark ready'], ['jobkitchenstaff', t.rowActions, 'Give to the patient'], ['jobkitchenstaff', d.rowActions, 'Mark delivered'], ['jobkitchenstaff', d.rowActions, 'Report a problem'], ['jobkitchenstaff', d.rowActions, 'Tray is back'], ['jobkitchenstaff', k.actions, 'Report a tray problem']];
  for (const [job, map, name] of steps) assert.equal(may(job, find(map, name)), true, `${job}: ${name}`);
  // The cook neither writes a diet nor lets the meals leave.
  assert.equal(may('jobkitchenstaff', diet.actions['New diet order']), false); assert.equal(may('jobkitchenstaff', find(k.rowActions, 'Allow to leave')), false);
});

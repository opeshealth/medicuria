/** Giving a bed as the bed service asks for it: the admission approved, the bed reserved for the visit, then the bed given. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital } from './bench.mjs';

const { SCREENS } = await app('src/drawn/wire/index.ts');
const { requestAdmission } = await app('src/doctor/consultEncounter.ts');
const P = '11111111-1111-4111-8111-111111111111', E = '33333333-3333-4333-8333-333333333333', BED = '44444444-4444-4444-8444-444444444444', OLD = '55555555-5555-4555-8555-555555555555';
const visit = `clinical/clinical/patients/${P}/encounters/${E}`;
let n = 0;
const newKey = () => `9c5b94b1-35ad-49bb-b118-${String(++n).padStart(12, '0')}`;
/** The checks of GatedPlacementGuard, EncounterActions and BedOccupancyJdbc.place, in their order. */
function service({ requested = true, approved = true, held = null, loseGiven = false } = {}) {
  const s = { requested, approved, held, rev: 7, placed: null, seen: new Map() };
  const calls = hospital({
    [`GET ${visit}/summary`]: () => ({ revision: s.rev, admissionRequested: s.requested, admissionApproved: s.approved, bedProposed: !!s.held }),
    [`POST ${visit}/commands`]: ({ body: b }) => {
      if (s.seen.has(b.commandId)) return { revision: s.seen.get(b.commandId), replay: true };
      if (b.expectedRevision !== s.rev) return [409, { code: 'stale_revision' }];
      if (b.operation === 'encounter.approve_admission') s.approved = true;
      else if (b.operation === 'encounter.release_bed_proposal' && s.held) s.held = null;
      else if (b.operation === 'encounter.propose_bed' && s.approved && !s.held) s.held = b.inputs.bedId;
      else return [409, { code: 'state_conflict' }];
      s.seen.set(b.commandId, ++s.rev);
      return { revision: s.rev };
    },
    [`POST clinical/clinical/beds/${BED}/assignments`]: ({ body: b }) => {
      if (s.placed === b.commandId) return { replay: true };
      if (!s.approved) return [409, { code: 'admission_not_approved' }];
      if (s.held !== BED) return [409, { code: 'bed_not_proposed' }];
      if (s.placed) return [409, { code: 'bed_occupied' }];
      s.placed = b.commandId;
      if (loseGiven) { loseGiven = false; return 'no answer'; }
      return [201, {}];
    },
  });
  return { s, calls };
}
const pages = [
  ['ward desk, Admit to this ward', (key, tail) => SCREENS['w-ward-beds'].rowActions['Admit to this ward'].submit({ values: { 0: `${P}~${E}${tail}` }, row: { id: BED, title: '', raw: {} }, key, ctx: ctx('ward_nurse') })],
  ['inpatients, Give a bed', (key) => SCREENS['ward_nurse:w-inpatients'].actions['Give a bed|Donner un lit'].submit({ values: { 0: `${P}~${E}`, 1: BED }, row: null, key, ctx: ctx('ward_nurse') })],
];
for (const [name, give] of pages) {
  test(`${name}: approved, waiting for approval, or with another bed reserved, the patient gets the bed`, async () => {
    for (const start of [{}, { approved: false }, { held: OLD }, { held: BED }]) {
      const { s } = service(start);
      await give(newKey(), start.approved === false ? '~approve' : '');
      assert.ok(s.placed, JSON.stringify(start));
    }
  });
  test(`${name}: a repeat after a lost answer finds the same placement`, async () => {
    const { s } = service({ loseGiven: true }), key = newKey();
    await assert.rejects(give(key, ''));
    const first = s.placed;
    assert.ok(first);
    await give(key, '');
    assert.equal(s.placed, first);
  });
}
test('nobody asked for the admission: said plainly, and nothing is reserved', async () => {
  const { s } = service({ requested: false, approved: false });
  await assert.rejects(pages[1][1](newKey()), /Nobody asked for this admission/);
  assert.equal(s.held, null); assert.equal(s.placed, null);
});
test('a refused bed is explained', async () => {
  hospital({ [`POST clinical/clinical/beds/${BED}/assignments`]: [409, { code: 'bed_not_clean' }] });
  await assert.rejects(pages[0][1](newKey(), ''), /not marked clean/);
});
test('a long admission reason fits the service, and the ward asked is sent with it', async () => {
  const calls = hospital({ [`GET ${visit}/summary`]: { revision: 1 }, [`POST ${visit}/commands`]: { revision: 2 }, [`POST clinical/clinical/adt/encounters/${E}/admission-request`]: {} });
  await requestAdmission({ patientId: P, encounterId: E }, 1, 'x'.repeat(3000), 'Medicine', BED);
  const [ask, ward] = calls.filter((c) => c.method === 'POST').map((c) => c.body);
  assert.ok(ask.inputs.reason.length <= 1000 && ask.inputs.reason.endsWith('Medicine'));
  assert.equal(ward.wardId, BED); assert.ok(ward.reason.length <= 1000);
});

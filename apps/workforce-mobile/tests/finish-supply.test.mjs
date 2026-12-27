/** Supply desks: the papers asked for from a page's button, and the maintenance steps of one piece of equipment. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SPEC } = await app('src/drawn/spec.ts');
const { wireOf } = await app('src/drawn/wire/index.ts');
const { buttonsOf, buttonOf } = await app('src/drawn/buttons.ts');
const { shownButtons } = await app('src/drawn/access.ts');
const { rowById } = await app('src/drawn/wire/rows.ts');
const { setWireZone } = await app('src/drawn/wire/util.ts');
setWireZone('Africa/Douala');
const O = 'operations/operations', PO = `${O}/M21/procurement/office`, SO = `${O}/M22/stores/office`, ID = '11111111-1111-4111-8111-111111111111', ID2 = '22222222-2222-4222-8222-222222222222';
const V = (...xs) => Object.fromEntries(xs.map((x, i) => [i, x]));
const button = (desk, id, key, of = 'page') => buttonOf(desk, id, SPEC.screens[`${desk}:${id}`], of, key);

/** Presses a "choose the paper" button and follows its link the way the document page does. */
async function paper(desk, screen, key, routes, choice, lang = 'en') {
  const calls = hospital(routes), c = ctx(desk, lang), b = button(desk, screen, key);
  assert.equal(b?.target.kind, 'form', `${desk}:${screen} ${key}`);
  const w = b.target.wire, options = await w.fields[0].options(c, null);
  const out = await w.submit({ values: { 0: choice ?? options[0].value }, row: null, key: KEY, ctx: c });
  const q = new URL(out.open, 'https://app.test').searchParams, row = rowById(q.get('row'));
  assert.ok(SPEC.screens[`${desk}:${q.get('screen')}`], 'the paper belongs to this desk');
  const doc = button(desk, q.get('screen'), q.get('a'), q.get('of'));
  assert.equal(doc?.target.kind, 'doc', `${desk}: ${out.open}`);
  assert.ok(row);
  const data = await doc.target.wire.load(c, row);
  assert.deepEqual(calls.filter((x) => x.method !== 'GET'), [], 'printing sends nothing');
  return { options, data, doc };
}

const REQS = [{ itemId: ID, title: 'Requisition: Paper', status: 'APPROVED' }, { itemId: ID2, title: 'Requisition: Soap', status: 'CLOSED' }];
test('a quote request can be printed before any quotation is in, from the three pages that offer it', async () => {
  const routes = { [`GET ${PO}/requisitions`]: REQS, [`GET ${PO}/documents/${ID}/request-for-quotation`]: { requisitionTitle: 'Requisition: Paper', lines: [{ description: 'Paper A4', quantity: 5 }] } };
  for (const [screen, key] of [['w-buy-follow', 'Print quote request'], ['w-quotations', 'Preview request for quotation'], ['w-print-documents', 'Request for quotation · A4']]) {
    const { options, data, doc } = await paper('buyer', screen, key, routes);
    assert.deepEqual(options.map((o) => o.value), [ID], 'a closed purchase is not offered');
    assert.match(options[0].label, /^Paper/);
    assert.deepEqual(data.lines, [['Paper A4', '5', '']]);
    assert.match(doc.label, /^Request for quotation\|/, 'the paper carries its own name');
  }
});
test('quotations of one purchase: the comparison and the best offer', async () => {
  const routes = { [`GET ${PO}/quotations-overview`]: [{ itemId: ID, title: 'Requisition: Paper', status: 'APPROVED', quotations: 2 }], [`GET ${PO}/orders`]: [], [`GET ${PO}/suppliers`]: [{ supplierId: 'a', title: 'Supplier A' }, { supplierId: 'b', title: 'Supplier B' }],
    [`GET ${O}/M21/procurement/${ID}/quotation-comparison`]: { quotations: [{ supplierRef: 'a', quoteRef: 'Q1', amountMinor: 500, currency: 'XAF' }, { supplierRef: 'b', quoteRef: 'Q2', amountMinor: 700, currency: 'XAF' }] } };
  assert.equal((await paper('buyer', 'w-quotations', 'Preview comparison', routes)).data.lines.length, 2);
  assert.deepEqual((await paper('buyer', 'w-quotations', 'Preview supplier quotation', routes)).data.lines.map((l) => l[0]), ['Supplier A']);
});
const ORDER = { itemId: ID, purchaseRef: 'PO-1', supplierTitle: 'Supplier A', title: 'Requisition: Paper', status: 'ORDERED', amountMinor: 500, currency: 'XAF' };
test('a purchase order is printed from the page of deliveries and from Print documents', async () => {
  const routes = { [`GET ${PO}/orders`]: [ORDER], [`GET ${O}/M21/procurement/${ID}/documents/purchase-order`]: { purchaseRef: 'PO-1', currency: 'XAF', totalMinor: 500, lines: [{ description: 'Paper A4', quantity: 5, unitPriceMinor: 100 }] } };
  for (const [screen, key] of [['w-buy-follow', 'Print purchase order'], ['w-print-documents', 'Purchase order · A4']]) assert.equal((await paper('buyer', screen, key, routes)).data.number, 'PO-1');
});
test('a stock card is printed for the chosen article; a line that left the list is refused in words', async () => {
  const routes = { [`GET ${SO}/items-overview`]: [{ itemId: ID, title: 'Gloves', sku: 'GLV' }, { itemId: ID2, title: 'Soap', sku: 'SOAP' }], [`GET ${SO}/items/${ID2}/stock-card`]: { sku: 'SOAP', title: 'Soap', movements: [], balances: [{ onHand: 4 }] } };
  for (const [screen, key] of [['w-stk-ledger', 'Print stock card'], ['w-print-documents', 'Stock card · A4']]) assert.equal((await paper('stock', screen, key, routes, ID2)).data.number, 'SOAP');
  await assert.rejects(() => paper('stock', 'w-stk-ledger', 'Print stock card', routes, 'gone'), /no longer in the list/);
});
test('Print documents of the four desks: every paper opens, and none asks for more than the right of its page', async () => {
  const { heldBy } = await app('src/medicuria/permissions.ts');
  for (const [desk, job] of [['stock', 'jobstorekeeper'], ['buyer', 'jobprocurementofficer'], ['biomedical', 'jobbiomedicalandfacilitiestechnician']]) {
    const s = SPEC.screens[`${desk}:w-print-documents`];
    assert.deepEqual(buttonsOf(desk, 'w-print-documents', s, 'page').filter((b) => b.target.kind === 'missing' || b.target.kind === 'filter').map((b) => b.key), [], desk);
    const drawn = new Set(s.buttons.map((b) => b.label.split('|')[0]));
    assert.equal(shownButtons(desk, 'w-print-documents', s, 'page', { desk, role: null, job, held: heldBy({ role: null, desk, job }) }).length, drawn.size, desk);
  }
  for (const k of ['Diet sheet and tray label · A5', 'Production list · A4', 'Tray labels · A4']) assert.notEqual(button('kitchen', 'w-print-documents', k).target.kind, 'missing');
});

const asset = (status, fields = {}) => ({ id: ID, title: 'Monitor', raw: { id: ID, version: 4, status, recordType: 'ASSET', fields: { title: 'Monitor', serial: 'M-1', ...fields } } });
const E = () => wireOf('biomedical', 'w-equipment').rowActions;
test('calibration: the certificate and both dates go to the hospital in hospital time, a failed one is stopped', async () => {
  const w = E()['Record calibration'], to = `POST ${O}/M23/maintenance/assets/${ID}/calibrations`, c = ctx('biomedical'), row = asset('ACTIVE'), values = V('Passed', 'CAL-9', '01/06/2099', '01/12/2026');
  assert.deepEqual(w.needs, ['m23:calibrate']);
  assert.deepEqual(w.check(values, c, row), []);
  assert.match(w.check(V('Failed', 'CAL-9', '01/06/2099', '01/12/2026'), c, row)[0], /must not be used/);
  assert.equal(w.check(V('Passed', 'CAL-9', '01/01/2020', '01/12/2099'), c, row).length, 2);
  const calls = hospital({ [to]: { calibrationId: ID2 } });
  for (let i = 0; i < 2; i += 1) await w.submit({ values, row, key: KEY, ctx: c });
  for (const x of calls) { assert.equal(x.key, KEY); assert.deepEqual(x.body, { performedAt: '2026-11-30T23:00:00.000Z', nextDueAt: '2099-05-31T23:00:00.000Z', evidenceRef: 'CAL-9', commandId: KEY }); }
  await assert.rejects(() => w.submit({ values: V('Failed', 'CAL-9', '01/06/2099', '01/12/2026'), row, key: KEY, ctx: c }));
  hospital({ [to]: [403, { error: 'trusted_evidence_required' }] });
  await assert.rejects(() => w.submit({ values, row, key: KEY, ctx: c }), /records office/);
  assert.equal(w.when(asset('REGISTERED')), false); assert.equal(w.when(asset('RETIRED')), false);
});
test('retiring needs the reason, what becomes of it, its paper and the person’s own confirmation', async () => {
  const w = E().Retire, c = ctx('biomedical'), row = asset('MAINTENANCE', { description: 'Bought used.' }), to = `POST ${O}/M23/items/${ID}/transitions`;
  assert.deepEqual(w.needs, ['m23:retire']);
  assert.ok(w.fields.every((f) => f.req)); assert.equal(w.fields[3].ty, 'checkbox');
  assert.equal(w.check(V('old', 'SCRAP', 'no spaces here', 'yes'), c, row).length, 2);
  const calls = hospital({ [to]: {} });
  await w.submit({ values: V('Beyond repair', 'SCRAP', 'REF-12', 'yes'), row, key: KEY, ctx: c });
  assert.deepEqual(calls[0].body, { action: 'RETIRE', expectedVersion: 4, commandId: KEY, fields: { disposalMethod: 'SCRAP', disposalRef: 'REF-12', description: 'Bought used. Retired: Beyond repair' } });
  hospital({ [to]: [403, { error: 'maker_checker_denied' }] });
  await assert.rejects(() => w.submit({ values: V('Beyond repair', 'SCRAP', 'REF-12', 'yes'), row, key: KEY, ctx: c }), /different person/);
  assert.equal(w.when(asset('REGISTERED')), false);
});
test('the work order of a piece of equipment: the open one first, words when there is none; the register keeps its other buttons', async () => {
  const work = (id, status, title, assetRef = ID) => ({ id, version: 1, status, recordType: 'WORK_ORDER', fields: { title, assetRef } }), c = ctx('biomedical'), w = E()['Work order'];
  hospital({ [`GET ${O}/M23/items`]: [work('w0', 'WORK_OPEN', 'Other machine', ID2), work('w1', 'WORK_VERIFIED', 'Old'), work('w2', 'WORK_OPEN', 'No display')] });
  const d = await w.load(c, asset('ACTIVE'));
  assert.equal(d.facts[0][1], 'No display'); assert.equal(d.facts[1][1], 'Monitor');
  hospital({ [`GET ${O}/M23/items`]: [] });
  await assert.rejects(() => w.load(c, asset('ACTIVE')), /No recent work order/);
  assert.deepEqual(buttonsOf('biomedical', 'w-equipment', SPEC.screens['biomedical:w-equipment'], 'record').filter((b) => b.target.kind === 'missing'), []);
  assert.ok(E()['Report a fault'].submit && E()['Log maintenance'].href && wireOf('biomedical', 'w-equipment').actions['Add equipment'].submit);
  assert.equal(wireOf('lab', 'w-equipment').rowActions.Retire, undefined, 'the laboratory’s own analysers are untouched');
});
test('the supply pages stay whole: short distinct buttons, both languages, a right on every button', async () => {
  const { shortLabel, fitsButton } = await app('src/drawn/words.ts');
  const { SCREENS } = await app('src/drawn/wire/supply.ts');
  const { SUPPLY_NEEDS } = await app('src/drawn/wire/supply/needs.ts');
  for (const [k, w] of Object.entries(SCREENS)) {
    assert.ok(w.needs?.length, k);
    const all = [...Object.entries(w.actions ?? {}), ...Object.entries(w.rowActions ?? {})];
    for (const [l, a] of all) {
      if (a.kind !== 'missing') assert.ok(a.needs?.length, `${k}: ${l}`);
      for (const t of [a.note, a.why, a.title, a.submitLabel, ...(a.fields ?? []).flatMap((x) => [x.l, x.hint, ...(x.o ?? [])])]) if (t !== undefined) assert.ok(t.includes('|'), `${k}: ${l}: ${t}`);
    }
    for (const l of Object.keys(SUPPLY_NEEDS[k][1] ?? {})) assert.ok(all.some(([x]) => x.split('|')[0] === l), `${k}: ${l}`);
    for (const [key, s] of Object.entries(SPEC.screens)) {
      const [desk, id] = key.split(':');
      if (key !== k && id !== k) continue;
      for (const of of ['page', 'record']) for (const lang of [0, 1]) {
        const names = buttonsOf(desk, id, s, of).filter((b) => b.target.kind !== 'filter').map((b) => shortLabel(b.label).split('|')[lang] ?? shortLabel(b.label));
        assert.equal(new Set(names).size, names.length, `${key} ${of}: ${names}`);
        for (const n of names) assert.ok(fitsButton(n), `${key}: ${n}`);
      }
    }
  }
});
test('the note about the second person follows the hospital, and keeps its words when the hospital cannot be asked', async () => {
  const { personNote } = await app('src/drawn/wire/supply/common.ts');
  const HOLD = 'stock_hold_needs_second_person', WARM = 'stock_excursion_needs_second_person';
  const note = async (settings) => { hospital(settings ? { [`GET ${O}/M22/facility-settings`]: { settings: Object.entries(settings).map(([key, value]) => ({ key, value })) } } : {}); return personNote('M22', 'Another person closes it|Une autre personne le clôt', HOLD, WARM)(); };
  assert.equal(await note({ [HOLD]: 1, [WARM]: 1 }), 'Another person closes it.|Une autre personne le clôt.');
  assert.match(await note({ [HOLD]: 0, [WARM]: 0 }), /one person may do both steps\.\|.*une seule personne peut faire les deux étapes\.$/);
  // An older server, two rules that differ, or no answer: true in every hospital.
  for (const s of [{ [HOLD]: 1 }, { [HOLD]: 0, [WARM]: 1 }, null]) assert.match(await note(s), /unless the hospital lets one person do both\.\|.*sauf si/);
});

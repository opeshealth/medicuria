/** Supply desks: lists read the hospital's real answers, forms send exactly what the Java handlers take, refusals are never hidden. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { app, ctx, hospital, KEY } from './bench.mjs';

const { SCREENS, HOME } = await app('src/drawn/wire/supply.ts');
const SPEC = await app('src/drawn/spec.ts').then((m) => m.SPEC ?? m.default?.SPEC);
const { ApiError, setRequestLanguage } = await app('src/api/client.ts');
const { errorText } = await app('src/stores/kit.tsx');
const { CODES } = await app('src/stores/codes.ts').catch(() => ({ CODES: null }));
const O = 'operations/operations';
const ID = '11111111-1111-4111-8111-111111111111', ID2 = '22222222-2222-4222-8222-222222222222';
const row = (raw, id = ID) => ({ id, title: 'x', raw });
const en = (b) => String(b).split('|')[0];
const V = (...xs) => Object.fromEntries(xs.map((x, i) => [i, x]));
const sentBy = (calls) => calls.filter((c) => c.method !== 'GET');

/** Sends a form twice with one key (a lost reply) and checks path, body and key. */
async function sends({ wire, values, raw = null, desk = 'stock', routes = {}, to, body, plain = false, answer = {} }) {
  const route = `POST ${to}`;
  const calls = hospital({ ...routes, [route]: answer });
  const r = raw === null ? null : row(raw);
  const c = ctx(desk);
  assert.deepEqual(wire.check?.(values, c, r) ?? [], [], 'the entry is accepted');
  const out = await wire.submit({ values, row: r, key: KEY, ctx: c });
  await wire.submit({ values, row: r, key: KEY, ctx: c });
  const [a, b] = sentBy(calls);
  assert.equal(`${a.method} ${a.path}`, route);
  assert.deepEqual(a.body, plain ? body : { ...body, commandId: KEY });
  assert.equal(a.key, KEY);
  assert.deepEqual(b.body, a.body); assert.equal(b.key, KEY);
  assert.equal(out.kind, 'sent'); assert.ok(out.message.includes('|'));
  for (const status of [403, 409, 422]) {
    hospital({ ...routes, [route]: [status, { code: 'refused' }] });
    await assert.rejects(() => wire.submit({ values, row: r, key: KEY, ctx: c }), (e) => e.status === status || (status === 403 && e.status === 422));
  }
}

const ASSIGNED = new Set(('stock:approve stock:suppliers buyer:suppliers ' + ['request-queue', 'picking-queue', 'items', 'scan', 'issue-notes', 'ward-par-levels', 'transfers', 'returns', 'loans-and-consignment', 'batches-and-expiry', 'stores-and-bins', 'cold-chain', 'kits', 'receiving-queue',
  'supplier-returns', 'donations', 'stock-counts', 'adjustments', 'recall-and-quarantine', 'disposal', 'quality-complaints', 'store-inspections', 'count-reconciliation', 'issued-vs-received', 'controlled-register', 'batch-trace', 'stk-control', 'stk-ledger'].map((x) => `stock:w-${x}`).join(' ')
  + ' buyer:w-items buyer:w-batches-and-expiry buyer:w-receiving-queue buyer:w-supplier-returns buyer:w-donations ' + ['reorder', 'purchase-requisitions', 'purchase-orders', 'quotations', 'invoice-matching', 'supplier-categories', 'contracts', 'budgets', 'three-way-match', 'supplier-statements', 'buy-follow', 'buy-suppliers'].map((x) => `buyer:w-${x}`).join(' ')
  + ' finance:w-budgets director:w-budgets finance:w-supplier-statements biomedical:w-work-orders biomedical:w-bio-safety biomedical:w-bio-plan kitchen:w-kitchen-trays kitchen:w-meal-delivery kitchen:w-kit-production').split(' '));
test('every assigned page is wired, with every drawn button answered', () => {
  const pages = Object.entries(SPEC.screens).filter(([k]) => /^(stock|buyer|kitchen|biomedical):/.test(k) || ASSIGNED.has(k));
  const open = [];
  for (const [k, s] of pages) {
    const id = k.split(':')[1], w = SCREENS[k] ?? SCREENS[id];
    if (!w && ASSIGNED.has(k)) open.push(`${k}: page`);
    if (!w) continue;
    for (const [of, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) for (const b of s[of]) {
      if (b.screen || b.doc === 'gp' || /^Preview and print/.test(b.label)) continue;
      if (!Object.keys(map ?? {}).some((l) => en(l) === en(b.label))) open.push(`${k}: ${en(b.label)}`);
    }
    assert.ok(w.list || w.noList, k);
  }
  assert.deepEqual(open, []);
});
test('every text the person reads is there in both languages', () => {
  for (const [k, w] of Object.entries(SCREENS)) for (const [l, a] of [...Object.entries(w.actions ?? {}), ...Object.entries(w.rowActions ?? {})]) {
    for (const t of [a.note, a.why, ...(a.fields ?? []).flatMap((x) => [x.l, x.hint, ...(x.o ?? [])])]) if (t !== undefined) assert.ok(t.includes('|'), `${k}: ${l}: ${t}`);
  }
});

const REQ = { requestNo: 'SR-0001', unitCode: 'MAT', status: 'SUBMITTED', priority: 'URGENT', version: 3, lineCount: 2, firstTitle: 'Gloves', neededBy: '2026-12-24' };
const UNITS = [{ unitCode: 'MAT', en: 'Maternity', fr: 'Maternité' }];
test('requests name the department and the approval sends every line', async () => {
  hospital({ [`GET ${O}/M22/stores/requests`]: [REQ], [`GET ${O}/M22/stores/office/forms/departments`]: UNITS });
  const [r] = await SCREENS['w-request-queue'].list.load(ctx('stock', 'fr'));
  assert.equal(r.title, 'Maternité'); assert.equal(en(r.status.label), 'Waiting for approval');
  await sends({
    wire: SCREENS.approve.rowActions.Approve, values: V('Less of some articles', '2', '4', '', '', '', '', ''), raw: REQ, to: `${O}/M22/stores/requests/SR-0001/approve`,
    routes: { [`GET ${O}/M22/stores/requests/SR-0001`]: { lines: [{ lineNo: 1, title: 'Gloves', quantityRequested: 10 }, { lineNo: 2, title: 'Soap', quantityRequested: 6 }], picks: [] } },
    body: { lines: [{ lineNo: 1, approvedQuantity: 10 }, { lineNo: 2, approvedQuantity: 4 }], note: null, expectedVersion: 3 },
  });
  await sends({ wire: SCREENS.approve.rowActions.Reject, values: V('Not needed'), raw: REQ, to: `${O}/M22/stores/requests/SR-0001/reject`, body: { reason: 'Not needed', expectedVersion: 3 } });
});
test('picking takes the proposed batch, never more, then hands over and can be undone', async () => {
  const p = SCREENS['w-picking-queue'].rowActions, raw = { ...REQ, status: 'APPROVED' };
  hospital({ [`GET ${O}/M22/stores/requests/SR-0001/pick-suggestion`]: [{ lineNo: 1, lot: 'L1', bin: 'A1', quantity: 5, expiryDate: '2027-01-31' }], [`GET ${O}/M22/stores/requests/SR-0001`]: { lines: [{ lineNo: 1, title: 'Gloves' }], picks: [] } });
  const [o] = await p.Pick.fields[0].options(ctx('stock'), row(raw));
  assert.ok(o.label.includes('Gloves'));
  assert.equal(p.Pick.check(V(o.value, '6')).length, 1);
  await sends({ wire: p.Pick, values: V(o.value, '4'), raw, to: `${O}/M22/stores/requests/SR-0001/pick`, body: { picks: [{ lineNo: 1, lot: 'L1', bin: 'A1', quantity: 4 }], expectedVersion: 3 } });
  await sends({ wire: p.Issue, values: V('A. Porter'), raw, to: `${O}/M22/stores/requests/SR-0001/issue`, body: { carriedBy: 'A. Porter', expectedVersion: 3 } });
  await sends({ wire: p['Undo pick'], values: {}, raw, to: `${O}/M22/stores/requests/SR-0001/undo-pick`, body: { expectedVersion: 3 } });
  assert.equal(p.Issue.when(row(raw)), false);
});
/** A day some days from now, as a person types it. */
const isoIn = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10).split('-').reverse().join('/');
test('goods received: the line, the batch and the condition; an expired batch is stopped', async () => {
  const w = SCREENS['w-receiving-queue'].rowActions['Receive goods'], raw = { itemId: ID, kind: 'ORDER' };
  assert.equal(w.check(V('BL-1', '1', 'L9', '01/01/2020', '5', '5', '', 'A1')).length, 1);
  await sends({ wire: w, raw, values: V('BL-1', '1', 'L9', '31/12/2030', '5', '3', 'Damaged', 'A1'), to: `${O}/M21/procurement/${ID}/receipts`,
    body: { receiptRef: 'BL-1', lines: [{ lineNo: 1, quantityReceived: 5, quantityAccepted: 3, condition: 'DAMAGED', lot: 'L9', bin: 'A1', expiryDate: '2030-12-31' }] } });
  await sends({ wire: SCREENS['w-receiving-queue'].rowActions['Inspect and release'], raw: { holdId: ID, kind: 'HOLD' }, values: V('Reject', 'Wet boxes'), to: `${O}/M22/stores/office/intake-holds/${ID}/decision`, body: { release: false, decisionNote: 'Wet boxes' } });
});
test('goods that expire soon: the phone asks what the hospital asks, no more and no less', async () => {
  const w = SCREENS['w-receiving-queue'].rowActions['Receive goods'], raw = { itemId: ID, kind: 'ORDER' }, to = `POST ${O}/M21/procurement/${ID}/receipts`;
  const soon = isoIn(20), later = isoIn(400), asks = (v) => [8, 9].filter((i) => w.fields[i].when(v));
  const rules = (accept) => ({ [`GET ${O}/M22/facility-settings`]: { settings: [{ key: 'expiry_warning_days', value: 60 }, { key: 'receipt_min_shelf_life_days', value: 90 }, { key: 'short_dated_acceptance', value: accept }] }, [to]: {} });
  let calls = hospital(rules('NAMED_PERSON')); await w.initial(ctx('stock'), row(raw));
  const v = V('BL-1', '1', 'L9', soon, '5', '5', '', 'A1');
  assert.deepEqual(asks(v), [8, 9]); assert.deepEqual(asks({ ...v, 3: later }), []); assert.deepEqual(asks({ ...v, 5: '0' }), [], 'nothing accepted: nothing to explain');
  assert.equal(w.check({ ...v, 8: '' }).length, 1);
  await w.submit({ values: { ...v, 8: 'Needed this week', 9: ID2 }, row: row(raw), key: KEY, ctx: ctx('stock') });
  const line = calls.find((c) => c.method === 'POST').body.lines[0];
  assert.equal(line.shortDatedReason, 'Needed this week'); assert.equal(line.shortDatedApprovedBy, ID2);
  hospital(rules('RECEIVER_ALONE')); await w.initial(ctx('stock'), row(raw)); assert.deepEqual(asks(v), [8]);
  hospital({}); await w.initial(ctx('stock'), row(raw)); assert.deepEqual(asks(v), [], 'unread: the service decides');
});
test('an adjustment names a second person only where the hospital wants one', async () => {
  const { storeRules, ruleNumber } = await app('src/drawn/wire/supply/common.ts');
  hospital({ [`GET ${O}/M22/facility-settings`]: { settings: [{ key: 'adjustment_needs_second_person', value: 0 }] } });
  assert.equal(ruleNumber(await storeRules(), 'adjustment_needs_second_person'), 0);
  hospital({}); assert.equal(ruleNumber(await storeRules(), 'adjustment_needs_second_person'), null);
});
test('a planned meal proposes the closing time of the hospital, and nothing when it is not read', async () => {
  const plan = Object.values(SCREENS).map((x) => x.actions?.['Plan a meal']).find(Boolean);
  hospital({ 'GET nutrition/nutrition/facility-settings': { settings: [{ key: 'meal_cutoff_hours', value: 0 }] } });
  assert.match((await plan.initial(ctx('kitchen'), null))[2], /^\d{2}:\d{2}$/);
  hospital({}); assert.deepEqual(await plan.initial(ctx('kitchen'), null), {});
});
test('counts are blind, need another person to sign and a reason for a difference', async () => {
  const c = SCREENS['w-stock-counts'].rowActions;
  await sends({ wire: c['Enter count'], raw: { itemId: ID, kind: 'PLAN' }, values: V(`${ID}|L1|A1`, '0'), to: `${O}/integrations/M22/stock-counts/${ID}`, body: { lot: 'L1', bin: 'A1', countedOnHand: 0 } });
  const raw = { countId: ID2, state: 'PENDING', variance: -2 };
  assert.equal(c['Sign the count'].check(V('yes', ''), ctx('stock'), row(raw)).length, 1);
  await sends({ wire: c['Sign the count'], raw, values: V('yes', 'Broken boxes'), to: `${O}/M22/stores/office/counts/${ID2}/sign`, body: { reason: 'Broken boxes' } });
  hospital({ [`GET ${O}/M22/stores/office/batches`]: { items: [{ itemId: ID, title: 'Gloves', lot: 'L1', bin: 'A1', onHand: 77 }] } });
  const d = await c['Stock count sheet'].load(ctx('stock'), row({ itemId: ID, sku: 'GLV' }));
  assert.deepEqual(d.lines, [['Gloves · L1', 'A1', '']]);
});
test('items: a new article and its levels', async () => {
  const w = SCREENS['w-items'];
  await sends({ wire: w.actions['New item'], values: V('Bleach', 'bottle', '4', 'blc-1', 'Housekeeping', '20', ''), to: `${O}/M22/stores/office/items`,
    body: { sku: 'BLC-1', title: 'Bleach', unit: 'bottle', stockClass: 'HOUSEKEEPING', reorderPoint: 4, maximum: 20, confirmSimilarName: false } });
  await sends({ wire: w.rowActions['Edit item profile'], raw: { itemId: ID, reorderVersion: 2 }, values: V('5', '10', ''), plain: true, to: `${O}/M22/stores/items/${ID}/reorder-level`, body: { reorderPoint: 5, reorderQuantity: 10, maxLevel: null, expectedVersion: 2 } });
});
test('stock moves keep item, batch and bin together', async () => {
  const w = SCREENS['w-transfers'].actions['New transfer'];
  assert.equal(w.check(V(`${ID}|L1|A1`, '2', 'A1')).length, 1);
  await sends({ wire: w, values: V(`${ID}|L1|A1`, '2', 'B1'), to: `${O}/M22/stores/items/${ID}/transfers`, body: { lot: 'L1', fromBin: 'A1', toBin: 'B1', quantity: 2, referenceCode: `TR-${KEY.replace(/-/g, '').slice(0, 12).toUpperCase()}`, twoStep: true } });
});
test('destruction and controlled checks always carry a witness, and never the person signed in', async () => {
  const d = SCREENS['w-disposal'].rowActions['Record destruction'], c = SCREENS['w-controlled-register'].rowActions['Witnessed check'];
  hospital({ [`GET ${O}/M22/stores/office/forms/staff-options`]: [{ actorId: 'staff-1', label: 'me' }, { actorId: ID2, label: 'Other' }] });
  assert.deepEqual((await c.fields[1].options(ctx('stock'), null)).map((o) => o.value), [ID2]);
  assert.ok(d.fields[0].req && c.fields[1].req);
  await sends({ wire: d, raw: { disposalId: ID, lot: 'L1', status: 'APPROVED' }, values: V(ID2, 'Burned'), to: `${O}/M22/stores/office/forms`, body: { kind: 'DESTRUCTION', page: 'disposal', subjectRef: 'L1', subjectId: ID, witnessId: ID2, fields: { method: 'Burned' } } });
  await sends({ wire: c, raw: { itemId: ID, sku: 'MOR' }, values: V('12', ID2), to: `${O}/M22/stores/office/forms`, body: { kind: 'BALANCE_CHECK', page: 'controlled-register', subjectRef: 'MOR', subjectId: ID, witnessId: ID2, fields: { q: '12' } } });
});
test('buying: request, quotation, order, matching', async () => {
  const f = SCREENS['w-buy-follow'].actions, d = 'buyer';
  await sends({ desk: d, wire: SCREENS['w-reorder'].rowActions['Create requisition'], raw: { itemId: ID }, values: V('3', '2500', 'Low stock'), to: `${O}/M21/procurement/office/forms/requisitions`.replace('/office', ''), body: { stockItemId: ID, packs: 3, pricePerPackMinor: 2500, reason: 'Low stock', currency: 'XAF' } });
  await sends({ desk: d, wire: f['Record a quotation'], values: V(ID, ID2, '90000', '7', 'yes'), to: `${O}/M21/procurement/forms/requisitions/${ID}/quotations`, body: { supplierId: ID2, totalMinor: 90000, currency: 'XAF', deliveryDays: 7, noInterest: true } });
  await sends({ desk: d, wire: f['Chase a delivery'], values: V(ID, 'Truck broke down', '31/12/2030'), to: `${O}/M21/procurement/office/orders/${ID}/delivery-dates`, body: { dueOn: '2030-12-31', reason: 'Truck broke down' } });
  await sends({ desk: d, wire: SCREENS['w-quotations'].rowActions['Choose supplier'], raw: { itemId: ID }, values: V(ID2, 'Cheapest'), to: `${O}/M21/procurement/forms/requisitions/${ID}/choice`, body: { supplierId: ID2, reason: 'Cheapest' } });
  const m = SCREENS['w-three-way-match'].rowActions['Record decision'];
  assert.equal(m.check(V('Query the supplier', 'x')).length, 1);
  await sends({ desk: d, wire: m, raw: { itemId: ID, status: 'RECEIVED', invoiceMinor: 5 }, values: V('Pay what was received', 'ok'), to: `${O}/M21/procurement/forms/orders/${ID}/match`, body: { note: 'ok' } });
  const calls = hospital({ [`POST ${O}/M21/items/${ID}/transitions`]: { id: ID } });
  await SCREENS['w-purchase-requisitions'].rowActions['Create purchase order'].submit({ values: V(ID2, 'PO-7'), row: row({ status: 'APPROVED', item: { id: ID, version: 4, status: 'APPROVED', recordType: 'REQUISITION', fields: {} } }), key: KEY, ctx: ctx(d) });
  assert.equal(calls[0].body.action, 'ORDER'); assert.equal(calls[0].body.expectedVersion, 4); assert.deepEqual(calls[0].body.fields, { purchaseRef: 'PO-7', supplierRef: ID2 });
});
const TRAY = { id: ID, trayCode: 'T-1', status: 'LOADED', version: 2, patientRef: 'p1', patientLabel: 'N. Test', wardCode: 'MAT', bedCode: '4', mealType: 'DINNER', dietCategory: 'DIABETIC', texture: 'NORMAL', mealStatus: 'LOADED' };
test('kitchen: a tray shows diet and allergy, and an unknown allergy says so', async () => {
  const page = (items) => ({ items, page: 0, size: 100, total: items.length });
  hospital({ 'GET nutrition/nutrition/trays': (c) => page(c.query?.status === 'LOADED' || String(c.path + JSON.stringify(c.query)).includes('LOADED') ? [TRAY] : []), 'GET nutrition/nutrition/trays/awaiting': [], 'GET nutrition/nutrition/worklist': page([{ patientRef: 'p1', allergenCodes: ['PEANUT'], excludedAllergens: [] }]) });
  let [r] = await SCREENS['w-kitchen-trays'].list.load(ctx('kitchen'));
  assert.equal(r.title, 'N. Test'); assert.equal(r.facts[1][1], 'peanut'); assert.ok(r.sub.includes('Supper'));
  hospital({ 'GET nutrition/nutrition/trays': page([TRAY]), 'GET nutrition/nutrition/trays/awaiting': [], 'GET nutrition/nutrition/worklist': [403, {}] });
  [r] = await SCREENS['w-kitchen-trays'].list.load(ctx('kitchen'));
  assert.ok(/ask the ward/.test(r.facts[1][1]));
});
test('kitchen: nothing leaves or is given on a No', async () => {
  const k = SCREENS['w-kitchen-trays'].rowActions, raw = { tray: TRAY };
  assert.equal(k['Mark ready'].check(V('Yes', 'No')).length, 1); assert.equal(k['Give to the patient'].check(V('No')).length, 1);
  const calls = hospital({}); await assert.rejects(() => k['Give to the patient'].submit({ values: V('No'), row: row(raw), key: KEY, ctx: ctx('kitchen') })); assert.equal(calls.length, 0);
  await sends({ desk: 'kitchen', plain: true, wire: k['Mark ready'], raw, values: V('Yes', 'Yes'), to: `nutrition/nutrition/trays/${ID}/dispatch`, body: { expectedVersion: 2 } });
  await sends({ desk: 'kitchen', plain: true, wire: k['Give to the patient'], raw, values: V('Yes'), to: `nutrition/nutrition/trays/${ID}/deliver`, body: { expectedVersion: 2, scannedPatientRef: 'p1', identityMethod: 'DUAL_VERBAL' } });
  const p = SCREENS['w-kit-production'].actions;
  await sends({ desk: 'kitchen', plain: true, wire: p['Report a tray problem'], values: V(`${ID}|2`, 'Wrong diet', 'Serious', 'Sugar on tray'), to: `nutrition/nutrition/trays/${ID}/exceptions`, body: { expectedVersion: 2, incidentType: 'DIET_MISMATCH', severity: 'HIGH', description: 'Sugar on tray' } });
  await sends({ desk: 'kitchen', plain: true, wire: p['Plan a meal'], values: V('Supper', '31/12/2030', '10:30', 'MAT'), to: 'nutrition/nutrition/batches', body: { wardCode: 'MAT', mealDate: '2030-12-31', mealType: 'DINNER', cutoffAt: '2030-12-31T09:30:00.000Z' } });
});
test('maintenance: starting names the technician, a failed test never closes the work', async () => {
  const w = SCREENS['w-work-orders'].rowActions, raw = { id: ID, version: 1, status: 'WORK_OPEN', recordType: 'WORK_ORDER', fields: {} };
  const calls = hospital({ [`POST ${O}/M23/items/${ID}/transitions`]: { id: ID } });
  await w['Start work'].submit({ values: {}, row: row(raw), key: KEY, ctx: ctx('biomedical') });
  assert.equal(calls[0].body.action, 'ASSIGN_WORK'); assert.deepEqual(calls[0].body.fields, { technicianRef: 'staff-1' }); assert.equal(calls[0].key, KEY);
  assert.equal(w['Close work order'].check(V('Fixed', 'none', 'Failed', '')).length, 1);
  const s = SCREENS['w-bio-safety'].actions;
  await sends({ desk: 'biomedical', wire: s['Mark unsafe'], values: V(ID, 'ELECTRICAL'), to: `${O}/M23/maintenance/assets/${ID}/holds`, body: { kind: 'OUT_OF_SERVICE_HOLD', noticeRef: `UNSAFE-${KEY.replace(/-/g, '').slice(0, 12).toUpperCase()}`, reasonCode: 'ELECTRICAL' } });
  await sends({ desk: 'biomedical', wire: SCREENS['w-bio-plan'].actions['Plan maintenance'], values: V(ID, '31/12/2030', '3 months'), to: `${O}/M23/maintenance/plans`,
    routes: { 'GET scheduling/scheduling/facility/settings': {} }, body: { assetId: ID, serviceType: 'PREVENTIVE', intervalDays: 90, timezone: 'Africa/Douala', anchorDate: '2030-12-31', localTime: '08:00', calendarRule: 'EXACT_DAY' } });
});
test('the maintenance calendar is asked in instants of the hospital clock', async () => {
  const calls = hospital({ [`GET ${O}/M23/maintenance/calendar`]: [{ occurrenceId: ID, kind: 'PREVENTIVE', dueAt: '2030-01-05T07:00:00Z', state: 'PLANNED', assetTitle: 'Monitor', locationRef: 'ICU' }],
    [`GET ${O}/M23/facility-settings`]: { settings: [{ key: 'planner_horizon_days', value: 45 }] } });
  const [r] = await SCREENS['w-bio-plan'].list.load(ctx('biomedical'));
  assert.equal(r.title, 'Monitor');
  const asked = calls.find((c) => c.path.includes('/calendar')), q = JSON.stringify(asked.query) + asked.path; assert.ok(/T23(:|%3A)00/.test(q), q); assert.ok(!q.includes('null'), q);
});
test('unsafe equipment is in its tab', async () => {
  hospital({ [`GET ${O}/M23/items`]: [{ id: ID, version: 1, status: 'ACTIVE', recordType: 'ASSET', fields: { title: 'Monitor', serial: 'M-100' } }], [`GET ${O}/M23/maintenance/holds`]: [{ holdId: ID2, assetRef: ID, placedAt: '2026-12-20T08:00:00Z', active: true }] });
  const [r] = await SCREENS['w-bio-safety'].list.load(ctx('biomedical'));
  assert.deepEqual(r.tags, ['Unsafe', 'To check']); assert.equal(r.status.tone, 'bad');
});
test('the home shows only what waits, leaves out a refused list, and tells when nothing answers', async () => {
  const at = `GET ${O}/M22/stores/requests`;
  hospital({ [at]: [REQ, REQ], [`GET ${O}/M22/stores/office/intake-holds`]: [403, {}] });
  const lines = await HOME.stock(ctx('stock'));
  assert.equal(lines.length, 3); assert.equal(lines[0].count, 2);
  hospital({}); await assert.rejects(() => HOME.buyer(ctx('buyer')));
});
test('extra steps carry their French, and every page opens on an empty hospital', async () => {
  const pages = Object.entries(SPEC.screens);
  for (const [k, w] of Object.entries(SCREENS)) {
    const mine = pages.filter(([id]) => id === k || (!k.includes(':') && id.endsWith(`:${k}`))).map(([, s]) => s);
    assert.ok(mine.length, k);
    for (const [of, map] of [['buttons', w.actions], ['rowButtons', w.rowActions]]) for (const l of Object.keys(map ?? {})) assert.ok(l.includes('|') || mine.some((s) => s[of].some((b) => en(b.label) === l)), `${k}: ${l}`);
    hospital(new Proxy({}, { get: (_, r) => (typeof r === 'string' && /approvals|reorder-suggestions|batches|items-overview|nutrition\//.test(r) && !/awaiting/.test(r) ? { items: [], total: 0 } : []), has: () => true, ownKeys: () => [] }));
    // “Print documents” leads to other pages and has no list of its own.
    assert.ok(w.list || k.endsWith('w-print-documents'), k);
    if (w.list) assert.deepEqual(await w.list.load(ctx('stock', 'fr')), [], k);
  }
});
test('a refusal of the stores is said in the language of the person, not as a missing permission', async () => {
  const w = SCREENS['w-disposal'].rowActions['Approve disposal|Approuver la destruction'], to = `POST ${O}/M22/stores/office/disposals/${ID}/decision`;
  const ask = (wire, values, raw, lang = 'en') => wire.submit({ values, row: row(raw), key: KEY, ctx: ctx('stock', lang) });
  try {
    for (const [lang, words] of [['en', /different person/], ['fr', /autre personne/]]) {
      setRequestLanguage(lang);
      hospital({ [to]: [403, { error: 'maker_checker_denied' }] });
      await assert.rejects(() => ask(w, {}, { disposalId: ID }, lang), (e) => e.status === 422 && words.test(e.message) && e.data.error === 'maker_checker_denied');
    }
    setRequestLanguage('en');
    hospital({ [to]: [403, { error: 'invalid_disposal' }] });
    await assert.rejects(() => ask(w, {}, { disposalId: ID }), (e) => e.status === 422 && /Check the fields/.test(e.message));
    hospital({ [to]: [403, { error: 'capability_denied' }] });
    await assert.rejects(() => ask(w, {}, { disposalId: ID }), (e) => /role does not allow/.test(e.message));
    hospital({ [to]: [502, { error: 'maker_checker_denied' }] });
    await assert.rejects(() => ask(w, {}, { disposalId: ID }), (e) => e.status === 502);
    hospital({ [`POST ${O}/M23/items/${ID}/transitions`]: [403, { error: 'technician_not_on_verified_shift' }] });
    await assert.rejects(() => ask(SCREENS['w-work-orders'].rowActions['Start work'], {}, { id: ID, version: 1, status: 'WORK_OPEN', recordType: 'WORK_ORDER', fields: {} }), (e) => e.status === 422 && /shift/.test(e.message));
  } finally { setRequestLanguage(null); }
});
test('text typed on several lines is sent on one: the service refuses line breaks', async () => {
  await sends({ wire: SCREENS['w-stk-control'].actions['Report damaged or expired stock'], values: V(`${ID}|L1|A1`, '2', 'Water leak\nin the store', 'Burning'), to: `${O}/M22/stores/office/disposals`, body: { itemId: ID, lot: 'L1', bin: 'A1', quantity: 2, reason: 'Water leak in the store', method: 'INCINERATION' } });
  const calls = hospital({ [`POST ${O}/M23/items/${ID}/transitions`]: { id: ID } });
  await SCREENS['w-work-orders'].rowActions['Close work order'].submit({ values: V('Changed fuse\nand cable', 'fuse', 'Passed', 'REP-1'), row: row({ id: ID, version: 1, status: 'WORK_ASSIGNED', recordType: 'WORK_ORDER', fields: {} }), key: KEY, ctx: ctx('biomedical') });
  assert.equal(calls[0].body.fields.description, 'Changed fuse and cable. Parts used: fuse');
});
test('"1,000" is one thousand, never one; a part of a whole is refused', async () => {
  const w = SCREENS['w-stock-counts'].rowActions['Enter count'];
  for (const [typed, n] of [['1,000', 1000], ['10.000', 10000], ['2 500', 2500]]) await sends({ wire: w, raw: { itemId: ID, kind: 'PLAN' }, values: V(`${ID}|L1|A1`, typed), to: `${O}/integrations/M22/stock-counts/${ID}`, body: { lot: 'L1', bin: 'A1', countedOnHand: n } });
  for (const typed of ['1.5', '0,500', '-2']) assert.equal(w.check(V(`${ID}|L1|A1`, typed)).length, 1, typed);
  await sends({ wire: SCREENS['w-controlled-register'].rowActions['Witnessed check'], raw: { itemId: ID, sku: 'MOR' }, values: V('1,000', ID2), to: `${O}/M22/stores/office/forms`, body: { kind: 'BALANCE_CHECK', page: 'controlled-register', subjectRef: 'MOR', subjectId: ID, witnessId: ID2, fields: { q: '1000' } } });
});
test('the older stores and maintenance screens never show a raw code, in either language', () => {
  for (const [lang, words] of [['en', /not accepted/], ['fr', /pas été accepté/]]) {
    const t = errorText(lang, new ApiError(409, 'Request failed (409)', { error: 'some_new_code' }));
    assert.match(t, words); assert.ok(!/some_new_code|409/.test(t), t);
  }
  assert.match(errorText('fr', new ApiError(0, 'Network request failed')), /Pas de réponse/);
  assert.match(errorText('fr', new TypeError('x is undefined')), /impossible/);
});
test('every refusal word is there in both languages', () => { for (const [k, w] of Object.entries(CODES)) assert.ok(w.en && w.fr, k); });
test('a tray stopped by the diet and allergy check says stop, never "already recorded"', async () => {
  const k = SCREENS['w-kitchen-trays'].rowActions, to = `nutrition/nutrition/trays/${ID}`;
  for (const [wire, path, v] of [[k['Mark ready'], 'dispatch', V('Yes', 'Yes')], [k['Give to the patient'], 'deliver', V('Yes')]]) {
    hospital({ [`POST ${to}/${path}`]: [409, { error: 'diet_safety_block', details: ['ALLERGEN_CONFLICT'] }] });
    await assert.rejects(() => wire.submit({ values: v, row: row({ tray: TRAY }), key: KEY, ctx: ctx('kitchen') }), (e) => e.status === 422 && /do not give this tray/.test(e.message));
  }
});
test('the shared item calls send text on one line, so the older screens are not refused either', async () => {
  const ops = await app('src/stores/ops.ts'), calls = hospital({ [`POST ${O}/M23/items`]: { id: ID }, [`POST ${O}/M23/items/${ID}/transitions`]: { id: ID } });
  await ops.createItem('M23', 'WORK_ORDER', { title: 'Pump', description: 'No power\nsmells burnt', quantity: 2 }, KEY);
  await ops.transitionItem('M23', { id: ID, version: 1 }, 'RESOLVE_REQUEST', { description: 'Fuse\r\nchanged' }, KEY);
  assert.deepEqual(calls.map((c) => c.body.fields), [{ title: 'Pump', description: 'No power smells burnt', quantity: 2 }, { description: 'Fuse changed' }]);
});
test('a refusal without words of its own never shows the raw code of the service', () => {
  for (const s of [403, 503]) for (const lang of ['en', 'fr']) assert.ok(!/raw_code/.test(errorText(lang, new ApiError(s, 'raw_code', { error: 'raw_code' }))), `${s} ${lang}`);
});

test('a new hospital sets up its store, bins and requesters from the phone', async () => {
  const a = SCREENS['w-stores-and-bins'].actions, to = `${O}/M22/stores/office/forms`;
  await sends({ wire: a['New store|Nouveau magasin'], values: V('Main store'), to, body: { kind: 'STORE', page: 'stores-and-bins', fields: { n: 'Main store' } } });
  const bins = { [`GET ${O}/M22/stores/office/stores-bins`]: [{ bin: 'A-01', store: 'Main store' }] };
  await sends({ wire: a['New bin|Nouvelle case'], values: V(ID, 'A-02'), to, routes: bins, body: { kind: 'BIN', page: 'stores-and-bins', subjectRef: ID, fields: { b: 'A-02' } } });
  const calls = hospital({ ...bins, [`POST ${to}`]: {} });
  await assert.rejects(() => a['New bin|Nouvelle case'].submit({ values: V(ID, 'a-01'), row: null, key: KEY, ctx: ctx('stock') }), /already exists/);
  assert.equal(sentBy(calls).length, 0);
  await sends({ wire: a['Allow requester|Autoriser demande'], values: V(ID2, 'MAT', 'Ask and approve'), to: `${O}/M22/stores/request-units/MAT/members`, body: { actorId: ID2, role: 'HEAD' } });
});
test('buying: a new supplier is approved, and a request names the department that pays', async () => {
  const st = SCREENS['w-buy-suppliers'].actions['Change supplier status'], F = `${O}/M21/procurement/forms/suppliers/${ID}`, list = (status) => ({ [`GET ${O}/M21/procurement/office/suppliers`]: [{ supplierId: ID, status }] });
  await sends({ desk: 'buyer', wire: st, values: V(ID, 'Approved', 'Papers seen'), routes: list('SUPPLIER_DRAFT'), to: `${F}/approve`, body: { checked: true, note: 'Papers seen' } });
  await sends({ desk: 'buyer', wire: st, values: V(ID, 'Approved', 'Papers seen'), routes: list('SUPPLIER_SUSPENDED'), to: `${F}/status-requests`, body: { to: 'SUPPLIER_QUALIFIED', reason: 'Papers seen' } });
  await sends({ desk: 'buyer', wire: SCREENS.suppliers.rowActions['Decide change|Décider changement'], raw: { supplierId: ID, statusRequested: 'SUPPLIER_SUSPENDED' }, values: V('Refuse', 'Still good'), to: `${F}/change-decision`, body: { accept: false, note: 'Still good' } });
  await sends({ desk: 'buyer', wire: SCREENS['w-purchase-requisitions'].rowActions['Send for approval|Envoyer pour accord'], raw: { status: 'DRAFT', item: { id: ID, version: 1 } }, values: V('PHARMACY'), to: `${O}/M21/items/${ID}/transitions`, body: { action: 'SUBMIT', expectedVersion: 1, fields: { costCentre: 'PHARMACY' } } });
  await sends({ desk: 'buyer', wire: SCREENS['w-budgets'].actions['New budget|Nouveau budget'], values: V('PHARMACY', '500000'), routes: { [`GET ${O}/M21/procurement/office/budgets`]: [] }, to: `${O}/M21/procurement/office/budgets`, body: { costCentre: 'PHARMACY', currency: 'XAF', limitMinor: 500000 } });
});
test('an order without a typed supplier goes to the one chosen from the quotations', async () => {
  await sends({ desk: 'buyer', wire: SCREENS['w-purchase-requisitions'].rowActions['Create purchase order'], raw: { itemId: ID, status: 'APPROVED', item: { id: ID, version: 3 } }, values: V('', 'PO-1'), to: `${O}/M21/items/${ID}/transitions`,
    routes: { [`GET ${O}/M21/procurement/forms`]: [{ fields: JSON.stringify({ supplierId: ID2 }) }] }, body: { action: 'ORDER', expectedVersion: 3, fields: { purchaseRef: 'PO-1', supplierRef: ID2 } } });
});
test('a fault of the building is reported, taken, repaired and closed on the page', async () => {
  const w = SCREENS['w-work-orders'], raw = (status) => ({ id: ID, version: 3, status, recordType: 'FACILITY_REQUEST', fields: { title: 'Leak', requestCategory: 'WATER', locationRef: 'WARD-2' } }), to = `${O}/M23/items/${ID}/transitions`;
  await sends({ desk: 'biomedical', wire: w.actions['Report a fault|Signaler une panne'], values: V('Room or building', '', 'WATER', 'WARD-2', 'Leak', 'High'), to: `${O}/M23/items`, body: { recordType: 'FACILITY_REQUEST', fields: { title: 'Leak', description: 'Leak', severity: 'HIGH', requestCategory: 'WATER', locationRef: 'WARD-2' } } });
  const calls = hospital({ [`POST ${to}`]: { ...raw('FACILITY_TRIAGED'), version: 4 } }), take = w.rowActions['Take this fault|Prendre cette panne'];
  await take.submit({ values: {}, row: row(raw('FACILITY_REQUESTED')), key: KEY, ctx: ctx('biomedical') });
  assert.deepEqual(sentBy(calls).map((c) => [c.body.action, c.body.expectedVersion]), [['TRIAGE_REQUEST', 3], ['ASSIGN_REQUEST', 4]]);
  assert.notEqual(calls[0].key, calls[1].key);
  await sends({ desk: 'biomedical', wire: w.rowActions['Fault is repaired|Panne réparée'], raw: raw('FACILITY_ASSIGNED'), values: V('New tap'), to, body: { action: 'RESOLVE_REQUEST', expectedVersion: 3, fields: { description: 'New tap' } } });
  await sends({ desk: 'biomedical', wire: w.rowActions['Close this fault|Clore cette panne'], raw: raw('FACILITY_RESOLVED'), values: {}, to, body: { action: 'CLOSE_REQUEST', expectedVersion: 3, fields: {} } });
  await sends({ desk: 'biomedical', wire: w.rowActions['Verify the repair|Vérifier la réparation'], raw: { id: ID, version: 3, status: 'WORK_COMPLETE_PENDING_VERIFICATION', recordType: 'WORK_ORDER', fields: {} }, values: V('yes'), to, body: { action: 'VERIFY_WORK', expectedVersion: 3, fields: { workOrderRef: ID } } });
});
test('every supply page and button says which right it needs, and every line of rights belongs to a button', async () => {
  const { SUPPLY_NEEDS } = await app('src/drawn/wire/supply/needs.ts');
  for (const [k, w] of Object.entries(SCREENS)) {
    assert.ok(w.needs?.length, k);
    const all = [...Object.entries(w.actions ?? {}), ...Object.entries(w.rowActions ?? {})];
    for (const [l, a] of all) if (a.kind !== 'missing') assert.ok(a.needs?.length, `${k}: ${l}`);
    for (const l of Object.keys(SUPPLY_NEEDS[k][1] ?? {})) assert.ok(all.some(([x]) => en(x) === l), `${k}: ${l}`);
  }
});
const says = async (f, words) => { const e = await f().then(() => null, (x) => x); assert.ok(e, 'refused'); assert.match(e.message, words); assert.equal(e.status, 422); };
test('an invoice: accepted only when the hospital says it agrees, and shown as decided afterwards', async () => {
  const d = 'buyer', O2 = `${O}/M21/procurement/office`, to = `POST ${O}/M21/procurement/forms/orders/${ID}/match`, m = SCREENS['w-invoice-matching'], t = SCREENS['w-three-way-match'];
  const go = async (outcome) => { hospital({ [to]: { fields: JSON.stringify({ outcome }) } }); return (await m.rowActions['Record decision'].submit({ values: V('Pay what was received', 'ok'), row: row({ itemId: ID }), key: KEY, ctx: ctx(d) })).message; };
  assert.match(await go('MATCHED'), /is accepted/);
  const no = await go('DIFFERENCE'); assert.doesNotMatch(no, /is accepted|can pay/); assert.match(no, /do not agree/); assert.ok(no.includes('|'));
  const read = async (matchstate, acceptedMinor = 300) => {
    const inv = { invoiceRef: 'I', itemId: ID, supplierTitle: 'S', amountMinor: 300, acceptedMinor: null, invoiceMinor: null, currency: 'XAF', matchstate };
    hospital({ [`GET ${O2}/invoices`]: [inv], [`GET ${O2}/orders`]: [{ itemId: ID, status: 'RECEIVED' }], [`GET ${O2}/three-way`]: [{ itemId: ID, title: 'x', status: 'RECEIVED', acceptedMinor, invoiceMinor: 300, differenceMinor: 300 - acceptedMinor, currency: 'XAF', matchstate: 'WAITING' }] });
    const [a] = await m.list.load(ctx(d)), [b] = await t.list.load(ctx(d));
    return [en(a.status.label), en(b.status.label), m.rowActions['Record decision'].when(a), t.rowActions['Record decision'].when(b)];
  };
  assert.deepEqual(await read('WAITING'), ['Same as received', 'Agrees', true, true]);
  assert.deepEqual(await read('WAITING', 200), ['Differs', 'Differs', true, true]);
  assert.deepEqual(await read('DIFFERENCE', 0), ['Differs', 'Differs', true, true]);
  assert.deepEqual(await read('MATCHED'), ['Accepted', 'Accepted', false, false]);
});
test('a purchase asked from the reorder list says when it is not sent yet', async () => {
  hospital({ [`POST ${O}/M21/procurement/forms/requisitions`]: { status: 'DRAFT' } });
  const r = await SCREENS['w-reorder'].rowActions['Create requisition'].submit({ values: V('1', '2', 'low'), row: row({ itemId: ID }), key: KEY, ctx: ctx('buyer') });
  assert.match(r.message, /not sent yet/);
});
test('a refusal of the store that is not about rights is never called a missing permission', async () => {
  setRequestLanguage?.('en');
  const loan = (code) => { hospital({ [`POST ${O}/M22/stores/office/loans/${ID}/return`]: [403, { error: code }] }); return () => SCREENS['w-loans-and-consignment'].rowActions['Record return'].submit({ values: V('yes'), row: row({ loanId: ID }), key: KEY, ctx: ctx('stock') }); };
  await says(loan('loan_not_open'), /already returned or cancelled/);
  await says(loan('something_new'), /did not accept this step/);
  await says(loan('capability_denied'), /role does not allow/);
  const e = await loan('grant_denied')().catch((x) => x); assert.equal(e.status, 403);
});
test('receiving: goods that were all refused wait for nobody, and a missing proof is said plainly', async () => {
  const w = SCREENS['w-receiving-queue'].rowActions; hospital({ [`POST ${O}/M21/procurement/${ID}/receipts`]: {} });
  const none = await w['Receive goods'].submit({ values: V('B', '1', 'L', '', '10', '0', 'Refused', 'A1'), row: row({ kind: 'ORDER', itemId: ID }), key: KEY, ctx: ctx('stock') });
  assert.doesNotMatch(none.message, /inspects/); assert.match(none.message, /No stock/);
  const good = async (line) => { hospital({ [`POST ${O}/M21/procurement/${ID}/receipts`]: { receipts: [{ receipt_ref: 'B', line_no: 1, ...line }] } }); return (await w['Receive goods'].submit({ values: V('B', '1', 'L', '', '10', '10', '', 'A1'), row: row({ kind: 'ORDER', itemId: ID }), key: KEY, ctx: ctx('stock') })).message; };
  assert.match(await good({ stock_item_id: ID2, quarantined: true }), /It is inspected before it can be used/);
  assert.match(await good({ stock_item_id: ID2, quarantined: false }), /stock is added/);
  assert.match(await good({ stock_item_id: null, quarantined: false }), /No stock was added/);
  const done = Object.entries(w).find(([l]) => en(l) === 'Delivery is complete')[1];
  hospital({ [`GET ${O}/M21/procurement/office/receipts`]: [{ itemId: ID, receiptRef: 'B', receivedAt: '2026-12-01' }], [`POST ${O}/M21/items/${ID}/transitions`]: [403, { error: 'trusted_evidence_required' }] });
  await says(() => done.submit({ values: {}, row: row({ itemId: ID, item: { id: ID, version: 4 } }), key: KEY, ctx: ctx('stock') }), /proof of this delivery/);
  const calls = hospital({ [`GET ${O}/M21/procurement/office/receipts`]: [{ itemId: ID, receiptRef: 'B', receivedAt: '2026-12-01' }], [`POST ${O}/M21/items/${ID}/transitions`]: { id: ID, version: 5, status: 'RECEIVED' } });
  assert.match((await done.submit({ values: {}, row: row({ itemId: ID, item: { id: ID, version: 4 } }), key: KEY, ctx: ctx('stock') })).message, /closed for deliveries/);
  assert.deepEqual([sentBy(calls)[0].body.action, sentBy(calls)[0].body.fields.receiptRef], ['RECEIVE', 'B']);
});
test('the store control page speaks of the reader’s own decisions; a temperature alarm sends nobody to a button they do not have', async () => {
  assert.match(SCREENS['w-stk-control'].list.empty, /your decision/);
  hospital({ [`POST ${O}/M22/stores/office/temperature`]: { result: 'ALARM' } });
  const r = await Object.entries(SCREENS['w-cold-chain'].actions).find(([l]) => en(l) === 'Record temperature')[1].submit({ values: V('19', 'X', ''), row: null, key: KEY, ctx: ctx('stock') });
  assert.match(r.message, /Tell the person in charge/);
});
test('kitchen: the portions are the total the kitchen service counts, and the problems are counted', async () => {
  const b = { id: ID, wardCode: 'MAT', mealDate: '2030-12-31', mealType: 'DINNER', status: 'DRAFT', cutoffAt: '2030-12-31T09:30:00Z', version: 1, portions: { 'DIABETIC/NORMAL': 2, 'DIET:DIABETIC': 2, TOTAL: 2 }, exceptions: [{ patientRef: 'p1', codes: ['ALLERGY_UNKNOWN'] }] };
  hospital({ 'GET nutrition/nutrition/batches': { items: [b], page: 0, size: 100, total: 1 } });
  const w = SCREENS['w-kit-production'], [r] = await w.list.load(ctx('kitchen')), fact = (k) => r.facts.find(([l]) => l.startsWith(k))[1];
  assert.match(r.sub, /2 portions/); assert.equal(fact('Portions'), 2); assert.equal(fact('Problems'), 1);
  const [o] = await w.actions['Close the list'].fields[0].options(ctx('kitchen')); assert.match(o.label, /2 portions/);
});
test('kitchen: a tray comes back only from the steps the service allows, and a tray with a problem stays in the list', async () => {
  const page = (items) => ({ items, page: 0, size: 100, total: items.length }), w = SCREENS['w-meal-delivery'], back = w.rowActions['Tray is back|Plateau de retour'];
  const calls = hospital({ 'GET nutrition/nutrition/trays': page([]), 'GET nutrition/nutrition/worklist': page([]) });
  await w.list.load(ctx('kitchen'));
  assert.ok(calls.some((c) => (c.path + JSON.stringify(c.query)).includes('EXCEPTION')));
  const at = (status) => row({ tray: { ...TRAY, status } });
  assert.deepEqual(['LOADED', 'IN_TRANSIT', 'EXCEPTION', 'DELIVERED', 'ACKNOWLEDGED', 'RETURNED'].filter((s) => back.when(at(s))), ['IN_TRANSIT', 'EXCEPTION', 'DELIVERED', 'ACKNOWLEDGED']);
});
test('maintenance: a second press after a lost answer is not told as a failure', async () => {
  const w = SCREENS['w-work-orders'].rowActions, to = `POST ${O}/M23/items/${ID}/transitions`, list = `GET ${O}/M23/items`, gone = [409, { error: 'idempotency_result_superseded' }];
  const raw = (status, version, fields = {}) => ({ id: ID, version, status, recordType: 'FACILITY_REQUEST', fields: { requestCategory: 'WATER', locationRef: 'W2', ...fields } });
  const press = (l, r) => w[l].submit({ values: V('x'), row: row(r), key: KEY, ctx: ctx('biomedical') }), take = 'Take this fault|Prendre cette panne';
  hospital({ [to]: gone, [list]: [raw('FACILITY_ASSIGNED', 3, { technicianRef: 'staff-1' })] });
  assert.equal((await press(take, raw('FACILITY_REQUESTED', 1))).kind, 'sent');
  const calls = hospital({ [to]: (c) => (c.body.action === 'TRIAGE_REQUEST' ? gone : raw('FACILITY_ASSIGNED', 3)), [list]: [raw('FACILITY_TRIAGED', 2)] });
  await press(take, raw('FACILITY_REQUESTED', 1));
  assert.equal(sentBy(calls).at(-1).body.expectedVersion, 2);
  hospital({ [to]: gone, [list]: [raw('FACILITY_ASSIGNED', 5, { technicianRef: 'other' })] });
  await assert.rejects(press(take, raw('FACILITY_REQUESTED', 1)), (e) => e.status === 409);
  hospital({ [to]: gone }); assert.equal((await press('Fault is repaired|Panne réparée', raw('FACILITY_ASSIGNED', 3))).kind, 'sent');
});
test('maintenance: a step without independent proof says so in plain words', async () => {
  const raw = { id: ID, version: 1, status: 'WORK_ASSIGNED', recordType: 'WORK_ORDER', fields: {} };
  hospital({ [`POST ${O}/M23/items/${ID}/transitions`]: [403, { error: 'trusted_evidence_required' }] });
  await assert.rejects(SCREENS['w-work-orders'].rowActions['Close work order'].submit({ values: V('a', 'none', 'Passed', 'R-1'), row: row(raw), key: KEY, ctx: ctx('biomedical') }), (e) => e.status === 422 && /Nothing was saved\. .*another person/.test(e.message));
});
/* 24 December: a budget and a purchase request showed the short code of the department instead of its name. */
test('a budget, its report and a purchase request name the department', async () => {
  const PO = `${O}/M21/procurement/office`, routes = {
    [`GET ${O}/M22/stores/office/forms/departments`]: [{ unitCode: 'PHARM', en: 'Pharmacy', fr: 'Pharmacie' }],
    [`GET ${PO}/budgets`]: [{ costCentre: 'PHARM', currency: 'XAF', limitMinor: 1000, spentMinor: 0, onOrderMinor: 0, remainingMinor: 1000 }],
    [`GET ${PO}/requisitions`]: [{ itemId: ID, title: 'Paper', estimateMinor: 500, currency: 'XAF', costCentre: 'PHARM', status: 'DRAFT', lines: 1 }],
    [`GET ${O}/M21/items`]: [], [`GET ${PO}/suppliers`]: [],
  };
  hospital(routes);
  const c = ctx('buyer', 'fr'), [b] = await SCREENS['w-budgets'].list.load(c), [p] = await SCREENS['w-purchase-requisitions'].list.load(c);
  assert.equal(b.title, 'Pharmacie');
  assert.equal((await SCREENS['w-budgets'].rowActions['Management report'].load(c, b)).facts[0][1], 'Pharmacie');
  assert.match(p.sub, /Pharmacie$/);
});
test('a recalled or blocked batch is never offered first, and only stock that is free can be moved', async () => {
  const batch = (lot, x) => ({ itemId: ID, title: 'Tape', lot, bin: 'A1', available: 5, onHand: 5, held: 0, expiryState: 'OK', ...x });
  hospital({ [`GET ${O}/M22/stores/office/batches`]: [batch('L1'), batch('L2', { lotState: 'RECALLED', available: 0, held: 5 }), batch('L3', { lotState: 'QUARANTINE', available: 0, held: 5 })] });
  const rows = await SCREENS['w-batches-and-expiry'].list.load(ctx('stock')), first = SCREENS['w-batches-and-expiry'].rowActions['Use first'];
  assert.deepEqual(rows.map((r) => first.when(r)), [true, false, false]);
  const from = await SCREENS['w-transfers'].actions['New transfer'].fields[0].options(ctx('stock'));
  assert.deepEqual(from.map((o) => /L\d/.exec(o.label)[0]), ['L1']);
});
/* The drawn supplier buttons opened an empty page: each now shows what the hospital keeps about the supplier of the line. */
test('every part of a supplier’s file opens with the lines of that supplier only', async () => {
  const PO = `${O}/M21/procurement/office`, mine = { supplierRef: ID, supplierTitle: 'Supplier A' }, other = { supplierRef: ID2, supplierTitle: 'Supplier B' }, at = '2026-12-20T09:00:00Z';
  const routes = {
    [`GET ${PO}/suppliers`]: [{ supplierId: ID, title: 'Supplier A', phone: '699', status: 'SUPPLIER_QUALIFIED', orders: 1, spendMinor: 500, contractState: 'UNDER_CONTRACT' }, { supplierId: ID2, title: 'Supplier B', status: 'SUPPLIER_DRAFT' }],
    [`GET ${PO}/orders`]: [{ ...mine, itemId: ID, purchaseRef: 'PO-A', title: 'Requisition: Paper', amountMinor: 500, currency: 'XAF', status: 'RECEIVED', orderedAt: at }, { ...other, itemId: ID2, purchaseRef: 'PO-B', status: 'ORDERED', orderedAt: at }],
    [`GET ${PO}/receipts`]: [{ ...mine, receiptRef: 'GR-A', purchaseRef: 'PO-A', receivedAt: '2026-12-21T09:00:00Z', accepted: 5, refused: 1 }, { ...other, receiptRef: 'GR-B', receivedAt: at }],
    [`GET ${PO}/invoices`]: [{ ...mine, invoiceRef: 'F-A', amountMinor: 500, currency: 'XAF', recordedAt: '2026-12-22T09:00:00Z' }, { ...other, invoiceRef: 'F-B', recordedAt: at }],
    [`GET ${PO}/supplier-returns-credit`]: [{ ...mine, returnRef: 'RT-A', quantity: 1, reasonCode: 'DAMAGED', returnedAt: '2026-12-23T09:00:00Z' }, { ...other, returnRef: 'RT-B', returnedAt: at }],
    [`GET ${PO}/contracts`]: [{ supplierId: ID, contractRef: 'C-A', state: 'RUNNING', ceilingMinor: 900, currency: 'XAF' }, { supplierId: ID2, contractRef: 'C-B' }],
    [`GET ${PO}/supplier-performance`]: [{ ...mine, orders: 1, received: 6, accepted: 5, returns: 1, qualityIssues: 1 }, { ...other, orders: 9 }],
    [`GET ${PO}/delivery-performance`]: { bySupplier: [{ ...mine, delivered: 1, onTime: 1 }] },
    [`GET ${PO}/supplier-documents`]: [{ supplierRef: ID, kind: 'TAX', documentRef: 'T-1', validUntil: '2027-01-31', state: 'VALID' }],
    [`GET ${O}/M21/procurement/${ID}/documents/purchase-order`]: { currency: 'XAF', orderedAt: at, lines: [{ description: 'Paper A4', quantity: 5, unitPriceMinor: 100 }] },
    [`GET ${O}/M22/stores/office/supplier-balance`]: { balances: [], payments: [] },
  };
  hospital(routes);
  const c = ctx('buyer'), w = SCREENS.suppliers, [a] = await w.list.load(c), open = (k) => w.rowActions[k].load(c, a);
  for (const b of SPEC.screens['buyer:suppliers'].rowButtons.filter((x) => x.screen === 'w-supplier360')) {
    const doc = await open(en(b.label));
    assert.doesNotMatch(JSON.stringify(doc), /Supplier B|PO-B|GR-B|F-B|RT-B|C-B/, b.label);
    for (const l of doc.lines ?? []) assert.equal(l.length, doc.head.length, b.label);
  }
  assert.match(JSON.stringify(await open('Orders')), /PO-A.*Paper/);
  assert.deepEqual((await open('Products and prices')).lines[0].slice(0, 2), ['Paper A4', '100 FCFA']);
  assert.deepEqual((await open('Timeline')).lines.map((l) => l[2]), ['RT-A', 'F-A', 'GR-A', 'PO-A']);
  for (const [k, raw] of [['w-supplier-returns', mine], ['w-supplier-statements', { supplierId: ID, title: 'Supplier A' }]]) assert.equal((await SCREENS[k].rowActions['Open supplier profile'].load(c, row(raw))).facts[0][1], 'Supplier A');
  assert.equal(SCREENS['w-supplier-categories'].rowActions['Open supplier profile'].kind, 'missing');
});
test('a purchase whose order was cancelled says so, and carries no English word of the service', async () => {
  const PO = `${O}/M21/procurement/office`, r = { itemId: ID, title: 'Requisition: Paper', status: 'ORDERED', purchaseRef: 'PO-A', currency: 'XAF', quotations: 1 };
  hospital({ [`GET ${PO}/requisitions`]: [r], [`GET ${PO}/three-way`]: [r], [`GET ${PO}/quotations-overview`]: [r], [`GET ${PO}/invoices`]: [], [`GET ${PO}/orders`]: [{ ...r, decision: 'ORDER_CANCEL' }], [`GET ${O}/M21/items`]: [], [`GET ${PO}/suppliers`]: [] });
  for (const k of ['w-purchase-requisitions', 'w-three-way-match', 'w-quotations']) {
    const [x] = await SCREENS[k].list.load(ctx('buyer', 'fr'));
    assert.equal(x.title, 'Paper', k);
    assert.match(x.status.label, /^Cancelled|^Order cancelled/, k);
    if (k === 'w-quotations') assert.equal(x.sub, '1 devis');
    if (k === 'w-quotations') assert.equal((await SCREENS[k].list.load(ctx('buyer')))[0].sub, '1 quotation');
  }
});

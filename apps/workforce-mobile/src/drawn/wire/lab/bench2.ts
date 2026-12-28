/** The laboratory's other pages: quality control, equipment, reagents, tasks, tests offered, settings. */
import { mx, seg } from '../../../medicuria/gateway';
import { createItem, fieldText, listItems, REF, settingCodes, type OpsItem } from '../../../stores/ops';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, Option, ScreenMap, Tone, WireField, WireRow } from '../types';
import { hospitalInstant, isoDate, join, num, showDate, showTime, stepKey } from '../util';
import { labGet, labPost } from './bench';
import {
  PRIORITY, TUBE, WHOLE, analyte, digits, instant, label, list, missing, n, NO_PHONE, notFuture, nowTyped, only, pack, rawOf, s, say, sent, staffNames, staffOptions, status, unpack, when, whole, words, type R,
} from './common';

// ---------------------------------------------------------------- quality control
const QC: Record<string, [Bi, Tone]> = { PASSED: ['Passed|Conforme', 'ok'], WARNING: ['Warning|Alerte', 'warn'], FAILED: ['Failed|Non conforme', 'bad'] };
const LEVEL: Record<string, Bi> = { LOW: 'Low|Bas', NORMAL: 'Normal|Normal', HIGH: 'High|Haut' };
const plan = async (): Promise<R[]> => { const p = (await labGet('qc-summary')).plan; return Array.isArray(p) ? (p as R[]) : []; };
const hasTarget = (x: R) => s(x.targetValue) !== '' && s(x.tolerance) !== '';
async function qcRows(ctx: Ctx): Promise<WireRow[]> {
  return (await plan()).map((x) => {
    const q = QC[s(x.todayOutcome)];
    return {
      id: `${s(x.analyzerCode)}:${s(x.controlLevel)}`, title: join(s(x.analyzerName) || words(x.analyzerCode), s(x.controlName) || say(label(LEVEL, x.controlLevel), ctx.lang)),
      sub: join(hasTarget(x) ? `${say('Target|Cible', ctx.lang)} ${s(x.targetValue)} ± ${s(x.tolerance)} ${s(x.unit)}`.trim() : '', q ? `${say('today|aujourd’hui', ctx.lang)} ${s(x.todayMeasuredValue)} ${showTime(s(x.todayObservedAt), ctx.lang)}`.trim() : ''),
      status: q ? { label: q[0], tone: q[1] } : x.due === true ? { label: 'To do today|À faire aujourd’hui', tone: 'warn' } : { label: 'Not due|Non dû', tone: 'plain' },
      facts: [
        ['Level|Niveau', say(label(LEVEL, x.controlLevel), ctx.lang)], ['Target|Cible', s(x.targetValue)], ['Accepted difference|Écart accepté', s(x.tolerance)], ['Unit|Unité', s(x.unit)],
        ['Value today|Valeur du jour', s(x.todayMeasuredValue)], ['Done|Fait', when(x.todayObservedAt, ctx.lang)], ['Every day|Chaque jour', say(x.daily === true ? 'Yes|Oui' : 'No|Non', ctx.lang)],
      ],
      raw: x,
    };
  });
}
const inside = (x: R, v: string) => Math.abs((num(v) ?? 0) - Number(x.targetValue)) <= Number(x.tolerance) + 1e-9; // 1.1 - 1 is a hair over 0.1 for the phone, not for the service
const recordQc: FormWire = { needs: ['lab:result_enter'],
  fields: [
    { l: 'Value|Valeur', ty: 'number', req: true }, { l: 'Lot', ty: 'text', req: true }, { l: 'Result|Résultat', ty: 'select', req: true, o: ['Pass|Conforme', 'Fail|Non conforme'] },
    { l: 'What was done about it|Ce qui a été fait', ty: 'textarea', req: true, when: (v) => v[2] === 'Fail' }, { l: 'Measured at|Mesuré à', ty: 'datetime', req: true },
  ],
  initial: () => ({ 4: nowTyped() }),
  check: (v, _, row) => {
    const x = rawOf(row);
    return [
      ...(hasTarget(x) && inside(x, v[0]) !== (v[2] === 'Pass') ? [inside(x, v[0]) ? 'This value is inside the accepted range: the result is “Pass”. Check the value.|Cette valeur est dans la plage acceptée : le résultat est « Conforme ». Vérifiez la valeur.' : 'This value is outside the accepted range: the result is “Fail”. Check the value.|Cette valeur est hors de la plage acceptée : le résultat est « Non conforme ». Vérifiez la valeur.'] : []),
      ...notFuture(v[4] ?? ''),
    ];
  },
  async submit({ values: v, row, key, ctx }) {
    const x = rawOf(row), pass = v[2] === 'Pass';
    await labPost('qc-runs', {
      analyzerCode: s(x.analyzerCode), controlLevel: s(x.controlLevel), observedAt: instant(v[4], ctx.lang), controlLot: v[1],
      // The value goes with its target, or in the note when the hospital set no target for this control.
      ...(hasTarget(x) ? { measuredValue: digits(v[0]), targetValue: s(x.targetValue), tolerance: s(x.tolerance), ...(s(x.unit) ? { unit: s(x.unit) } : {}) } : { note: `${say('Value|Valeur', ctx.lang)}: ${digits(v[0])}` }),
      qcOutcome: pass ? 'PASSED' : 'FAILED', ...(v[3] ? { actionTaken: v[3].slice(0, 300) } : {}),
    }, key);
    return sent(pass ? 'Control recorded.|Contrôle enregistré.' : 'Failed control recorded. Do not release results from this analyser until it passes.|Contrôle non conforme enregistré. Ne publiez pas les résultats de cet automate avant un contrôle conforme.');
  },
};
const qcSheet: DocWire = { needs: ['lab:read'],
  kind: 'doc',
  async load(ctx, row) {
    const x = rawOf(row), runs = ((await labGet<{ runs?: R[] }>('qc-runs')).runs ?? []).filter((r) => s(r.analyzerCode) === s(x.analyzerCode) && (!s(x.controlLevel) || s(r.controlLevel) === s(x.controlLevel)));
    return {
      facts: [['Analyser|Automate', s(x.analyzerName) || s(x.display) || words(x.analyzerCode)], ['Target|Cible', s(x.targetValue)], ['Accepted difference|Écart accepté', s(x.tolerance)]],
      head: ['Date', 'Level|Niveau', 'Lot', 'Value|Valeur', 'Result|Résultat', 'What was done|Ce qui a été fait'],
      lines: runs.map((r) => [when(r.observedAt, ctx.lang), say(label(LEVEL, r.controlLevel), ctx.lang), s(r.controlLot), `${s(r.measuredValue)} ${s(r.unit)}`.trim(), say(QC[s(r.outcome)]?.[0] ?? '', ctx.lang), join(s(r.actionTaken), s(r.note))]),
    };
  },
};

// ---------------------------------------------------------------- equipment
const EVENT: Record<string, Bi> = { FAULT_REPORTED: 'Fault reported|Panne signalée', MAINTENANCE_DONE: 'Maintenance done|Entretien fait', RETURNED_TO_SERVICE: 'Back in service|Remis en service' };
/**
 * Writes what happened to an analyser. The service lists an analyser but may refuse to change it ("not found"): what was written then goes to the
 * laboratory's manager as a task, so it is not lost, and the person is told that the analyser itself still shows its old state.
 */
async function onAnalyser(row: WireRow | null, step: string, body: R, what: string, done: Bi, key: string) {
  try { await labPost(`analyzers/${seg(s(row?.id))}/${step}`, body, key); return sent(done); } catch (e) { if (status(e) !== 404) throw e; }
  await labPost('tasks', { what: `${what}: ${row?.title ?? ''}`.slice(0, 200), taskKind: 'EQUIPMENT', priority: step === 'fault' ? 'URGENT' : 'ROUTINE', note: s(body.note).slice(0, 300) }, stepKey(key, 1));
  return sent('Written as a task for the manager. The state of the analyser did not change on the list: tell your colleagues.|Inscrit comme tâche pour le responsable. L’état de l’automate n’a pas changé dans la liste : prévenez vos collègues.');
}
const STILL_BLOCKED: Bi = 'Repair recorded. The analyser stays blocked until a control passes.|Réparation enregistrée. L’automate reste bloqué jusqu’à un contrôle conforme.';
const analysers: ScreenMap[string] = {
  needs: ['lab:read'],
  list: {
    async load(ctx) {
      return ((await labGet<{ analyzers?: R[] }>('analyzers')).analyzers ?? []).map((x): WireRow => {
        const off = s(x.status) !== 'ONLINE', ev = Array.isArray(x.events) ? (x.events as R[]) : [];
        return {
          id: s(x.analyzerId), title: s(x.display) || words(x.analyzerCode), sub: join(s(x.locationText), s(x.nextServiceOn) ? `${say('next service|prochain entretien', ctx.lang)} ${showDate(s(x.nextServiceOn), ctx.lang)}` : ''),
          status: off ? { label: 'Out of service|Hors service', tone: 'bad' } : x.qcFailed === true || s(x.lastQcOutcome) === 'FAILED' ? { label: 'Control failed|Contrôle non conforme', tone: 'bad' } : { label: 'In service|En service', tone: 'ok' },
          facts: [
            ['Place|Emplacement', s(x.locationText)], ['Next service|Prochain entretien', showDate(s(x.nextServiceOn), ctx.lang)], ['Last control|Dernier contrôle', join(say(QC[s(x.lastQcOutcome)]?.[0] ?? '', ctx.lang), when(x.lastQcAt, ctx.lang))],
            ...ev.slice(0, 5).map((e): [Bi, string] => [label(EVENT, e.eventKind), join(when(e.performedAt, ctx.lang), s(e.note))]),
          ],
          raw: x,
        };
      });
    },
    empty: 'No analyser is registered.|Aucun automate enregistré.',
  },
  rowActions: {
    'Log maintenance': {
      needs: ['lab:result_enter'],
      fields: [{ l: 'Date', ty: 'date', req: true }, { l: 'Work done|Travaux', ty: 'textarea', req: true }, { l: 'Next service|Prochain entretien', ty: 'date' }],
      initial: () => ({ 0: nowTyped().slice(0, 10) }), check: (v) => notFuture(v[0] ?? ''),
      // The service keeps the moment of recording; the day the work was done is kept with the note.
      async submit({ values: v, row, key }) { return onAnalyser(row, 'service', { note: `${v[0]}: ${v[1]}`.slice(0, 300), ...(v[2] ? { nextServiceOn: isoDate(v[2]) } : {}) }, 'Maintenance', 'Maintenance recorded.|Entretien enregistré.', key); },
    },
    'Report a fault': {
      needs: ['lab:result_enter'],
      fields: [{ l: 'Note', ty: 'textarea', req: true }, { l: 'Can it still be used|Encore utilisable', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }],
      async submit({ values: v, row, key }) { return onAnalyser(row, 'fault', { usable: v[1] === 'Yes', note: v[0].slice(0, 300) }, v[1] === 'Yes' ? 'Fault, still usable' : 'Fault, do not use', 'Fault reported.|Panne signalée.', key); },
    },
    'Back in service|Remettre en service': {
      needs: ['lab:result_enter'],
      title: 'Back in service|Remettre en service', submitLabel: 'Confirm|Confirmer', fields: [{ l: 'What was repaired|Réparation faite', ty: 'textarea', req: true }], when: (r) => s(rawOf(r).status) !== 'ONLINE',
      // After a failed control the service keeps the machine blocked until a control passes: never say it may be used.
      async submit({ values: v, row, key }) { return onAnalyser(row, 'return', { note: v[0].slice(0, 300) }, 'Back in service', rawOf(row).qcFailed === true ? STILL_BLOCKED : 'The analyser is back in service.|L’automate est remis en service.', key); },
    },
    'Quality control sheet': qcSheet,
  },
};
const dashed = (v: string) => v.trim().replace(/\s+/g, '-');
/** Biomedical engineers see the hospital's equipment register (M23), not the laboratory's analysers. */
const equipment: ScreenMap[string] = {
  needs: ['m23:read'],
  list: {
    async load(ctx) {
      return (await listItems('M23')).filter((x) => x.recordType === 'ASSET').map((x): WireRow => ({
        id: x.id, title: fieldText(x, 'title'), sub: join(fieldText(x, 'manufacturer'), fieldText(x, 'model'), fieldText(x, 'locationRef')),
        status: { label: ASSET[x.status]?.[0] ?? words(x.status), tone: ASSET[x.status]?.[1] ?? 'info' }, tags: x.status === 'ACTIVE' ? ['Working'] : [],
        facts: [['Serial number|Numéro de série', fieldText(x, 'serial')], ['Place|Emplacement', fieldText(x, 'locationRef')], ['Supplier|Fournisseur', fieldText(x, 'supplierName')], ['Warranty until|Garantie jusqu’au', showDate(fieldText(x, 'warrantyExpiresOn'), ctx.lang)]], raw: x,
      }));
    },
    empty: 'No equipment is registered.|Aucun équipement enregistré.',
  },
  actions: {
    'Add equipment': {
      needs: ['m23:create'],
      note: 'The next service date is set on the hospital computer.|La date du prochain entretien se note sur l’ordinateur de l’hôpital.',
      fields: [{ l: 'Name|Désignation', ty: 'text', req: true }, { l: 'Serial number|Numéro de série', ty: 'text', req: true }, { l: 'Where it is|Emplacement', ty: 'text', req: true }],
      check: (v) => ([v[1], v[2]].every((x) => REF.test(dashed(x ?? ''))) ? [] : ['Use only letters, digits and dashes for the serial number and the place.|Utilisez seulement des lettres, des chiffres et des tirets pour le numéro de série et l’emplacement.']),
      async submit({ values: v, key }) { await createItem('M23', 'ASSET', { title: v[0], serial: dashed(v[1]), locationRef: dashed(v[2]) }, key); return sent('Equipment added.|Équipement ajouté.'); },
    },
  },
  rowActions: {
    'Report a fault': {
      needs: ['m23:create'],
      async submit({ values: v, row, key }) { await createItem('M23', 'WORK_ORDER', { title: v[0].slice(0, 120), severity: v[1] === 'Yes' ? 'HIGH' : 'MEDIUM', description: v[0], assetRef: s(row?.id) }, key); return sent('Fault reported to maintenance.|Panne signalée à la maintenance.'); },
    },
    'Log maintenance': { needs: ['m23:maintenance'], kind: 'open', href: () => '/(staff)/maintenance' },
  },
};
const ASSET: Record<string, [Bi, Tone]> = {
  REGISTERED: ['To put in service|À mettre en service', 'warn'], COMMISSIONED: ['Ready to use|Prêt à l’emploi', 'info'], ACTIVE: ['In service|En service', 'ok'], MAINTENANCE: ['Being repaired|En réparation', 'bad'], RETIRED: ['Retired|Retiré', 'plain'], COMMISSION_REJECTED: ['Refused at the test|Refusé au test', 'bad'], DISPOSED: ['Disposed of|Éliminé', 'plain'],
};

// ---------------------------------------------------------------- reagents (the laboratory's part of the hospital stores, M22)
const O = 'operations', ST = 'operations/M22/stores';
const LAB_ITEM = /\bLAB\b|REAGEN|ANALYS|TEST[\s-]?KIT|STRIP|TUBE|CULTURE|GLUCOSE|HAEMO|HEMO/i;
const ours = (v: string, marks: string[]) => (marks.length ? marks.some((m) => (m === 'LAB' ? /\bLAB\b/i.test(v) : v.toUpperCase().includes(m))) : LAB_ITEM.test(v));
/** Which store items are the laboratory's: the hospital's own words from the laboratory settings, or the usual ones. */
const marks = async () => list((await labGet('lab-settings').catch(() => ({} as R))).reagentStoreCategories).map((x) => x.toUpperCase());
async function labItems(): Promise<OpsItem[]> { const [xs, m] = await Promise.all([listItems('M22'), marks()]); return xs.filter((x) => x.recordType === 'STOCK_ITEM' && ours(`${fieldText(x, 'sku')} ${fieldText(x, 'title')}`, m)); }
const lotsOf = async (): Promise<R[]> => { const [xs, m] = await Promise.all([mx.get<R[]>(O, `${ST}/reports/expiry`, { withinDays: 3650, limit: 100 }), marks()]); return xs.filter((x) => ours(`${s(x.sku)} ${s(x.title)}`, m)); };
async function reagentRows(ctx: Ctx): Promise<WireRow[]> {
  const [items, lots, low] = await Promise.all([labItems(), lotsOf(), mx.get<R[]>(O, `${ST}/reports/reorder`, { limit: 100 }).catch(() => [] as R[])]);
  const isLow = new Set(low.filter((x) => n(x.usableAvailable) <= n(x.reorderPoint)).map((x) => s(x.itemId)));
  const rows = lots.map((x): WireRow => {
    const gone = s(x.status) === 'EXPIRED' || (s(x.daysToExpiry) !== '' && n(x.daysToExpiry) < 0);
    return {
      id: `${s(x.itemId)}|${s(x.lot)}|${s(x.bin)}`, title: s(x.title), sub: join(`Lot ${s(x.lot)}`, `${n(x.onHand)} ${say('in stock|en stock', ctx.lang)}`, `${say('expires|périme', ctx.lang)} ${showDate(s(x.expiryDate), ctx.lang)}`),
      status: gone ? { label: 'Expired|Périmé', tone: 'bad' } : isLow.has(s(x.itemId)) ? { label: 'Low|Bas', tone: 'warn' } : n(x.daysToExpiry) <= 30 ? { label: 'Expires soon|Bientôt périmé', tone: 'warn' } : { label: 'In stock|En stock', tone: 'ok' },
      facts: [['Lot', s(x.lot)], ['Place|Emplacement', s(x.bin)], ['In stock|En stock', n(x.onHand)], ['Set aside|Réservé', n(x.reserved)], ['Expiry|Péremption', showDate(s(x.expiryDate), ctx.lang)]], raw: x,
    };
  });
  const seen = new Set(lots.map((x) => s(x.itemId)));
  return [...rows, ...items.filter((x) => !seen.has(x.id)).map((x): WireRow => ({
    id: x.id, title: fieldText(x, 'title'), sub: say('No dated lot in stock|Aucun lot daté en stock', ctx.lang), status: isLow.has(x.id) ? { label: 'Low|Bas', tone: 'warn' } : { label: 'No dated lot|Aucun lot daté', tone: 'plain' }, raw: { itemId: x.id, title: fieldText(x, 'title') },
  }))];
}
const lotPick = (l: Bi): WireField => ({ l, ty: 'select', req: true, options: async () => (await lotsOf()).map((x) => ({ value: pack(x.itemId, x.lot, x.bin), label: join(s(x.title), `Lot ${s(x.lot)}`, s(x.bin)) })) });
const itemPick = (l: Bi): WireField => ({ l, ty: 'select', req: true, options: (_, row) => only(row, () => ({ value: s(rawOf(row).itemId), label: row!.title }), async () => (await labItems()).map((x) => ({ value: x.id, label: fieldText(x, 'title') }))) });
const wholeCheck = (i: number) => (v: Record<string, string>): Bi[] => (whole(v[i] ?? '') ? [] : [WHOLE]);
const lotForm: FormWire = { needs: ['m22:receive'],
  note: 'This keeps the lot number and its expiry date. The store records the quantity received.|Ceci garde le numéro de lot et sa péremption. Le magasin enregistre la quantité reçue.',
  fields: [itemPick('Reagent|Réactif'), { l: 'Lot number|Numéro de lot', ty: 'text', req: true }, { l: 'Expiry|Péremption', ty: 'date', req: true }],
  initial: (_, row): Record<string, string> => (row ? { 0: s(rawOf(row).itemId) } : {}),
  check: (v) => (REF.test(v[1] ?? '') ? [] : ['Write the lot number without spaces.|Écrivez le numéro de lot sans espaces.']),
  async submit({ values: v, key }) { await mx.command(O, 'POST', `${ST}/items/${seg(v[0])}/lots`, { lot: v[1], expiryDate: isoDate(v[2]), supplierRef: null }, key); return sent('Lot recorded.|Lot enregistré.'); },
};
const unitOptions = async (ctx: Ctx): Promise<Option[]> => (await mx.get<R[]>(O, `${ST}/request-units`)).map((u) => ({ value: s(u.unitCode), label: (ctx.lang === 'fr' ? s(u.fr) : s(u.en)) || words(u.unitCode) }));

// ---------------------------------------------------------------- tasks
const TASK: Record<string, [Bi, Tone]> = { NOT_ASSIGNED: ['Not assigned|Non attribuée', 'warn'], ASSIGNED: ['Assigned|Attribuée', 'info'], IN_PROGRESS: ['Started|Commencée', 'info'], DONE: ['Done|Faite', 'ok'], CANCELLED: ['Cancelled|Annulée', 'plain'] };
const KIND: Record<string, string> = { 'Bench work': 'BENCH', Samples: 'SAMPLES', 'Quality control': 'QUALITY_CONTROL', Equipment: 'EQUIPMENT', Stock: 'STOCK', Other: 'OTHER' };
const progress = (to: string, done: Bi, title: Bi): FormWire => ({ needs: ['lab:read'], title, submitLabel: 'Confirm|Confirmer', fields: [], async submit({ row, key }) { await labPost(`tasks/${seg(s(row?.id))}/progress`, { progress: to, expectedVersion: n(rawOf(row).version) }, key); return sent(done); } });
const myTask = (...states: string[]) => (r: WireRow) => rawOf(r).mine === true && states.includes(s(rawOf(r).status));
/** A wish written as a task for whoever runs the laboratory: the one place the system keeps it. */
const ask = (what: (row: WireRow | null) => string): FormWire => ({
  needs: ['lab:config_propose'],
  note: 'This is written as a task for the laboratory’s manager.|Ceci est inscrit comme une tâche pour le responsable du laboratoire.',
  check: (v) => ((v[0] ?? '').trim().length > 300 ? ['Keep it under 300 letters.|Restez sous 300 lettres.'] : []),
  async submit({ values: v, row, key }) { await labPost('tasks', { what: what(row).slice(0, 200), taskKind: 'OTHER', priority: 'ROUTINE', note: v[0] }, key); return sent('Written in the team’s tasks for the manager.|Inscrit dans les tâches de l’équipe pour le responsable.'); },
});

/** Sections of a laboratory. A section the hospital named otherwise is read as it was written. */
const SECTION: Record<string, Bi> = {
  HAEMATOLOGY: 'Haematology|Hématologie', BIOCHEMISTRY: 'Biochemistry|Biochimie', CHEMISTRY: 'Chemistry|Chimie', MICROBIOLOGY: 'Microbiology|Microbiologie', PARASITOLOGY: 'Parasitology|Parasitologie',
  SEROLOGY: 'Serology|Sérologie', IMMUNOLOGY: 'Immunology|Immunologie', COAGULATION: 'Coagulation|Coagulation',
};
/** Keys of the pharmacy service's dispensing rules (ConfigService), in the words of the hospital's settings register. */
const PHARMACY: Record<string, Bi> = {
  MEDICINES_WAIT_FOR_PAYMENT: 'Outpatients pay before the medicine is handed over|Le patient externe paie avant la remise', SECOND_CHECK_SCOPE: 'Medicines that need a second person|Médicaments qui exigent une seconde personne',
  SUBSTITUTION_SECOND_PERSON: 'A change of medicine needs a second person|Un changement de médicament demande une seconde personne', TECHNICIAN_MAY_DISPENSE: 'Technicians may dispense ordinary medicines|Les préparateurs peuvent dispenser les médicaments ordinaires',
  PARTIAL_REASON_REQUIRED: 'Giving less than ordered needs a reason|Délivrer moins que prescrit exige un motif', PARTIAL_REASONS: 'Reasons for giving less|Motifs pour délivrer moins', NOT_SUPPLIED_REASONS: 'Reasons for not supplying|Motifs de non-remise',
  RECIPIENT_NAME_REQUIRED: 'Name of the person who collects|Nom de la personne qui retire', COUNSELLING_REQUIRED_FOR: 'Patients to counsel|Patients à conseiller', COUNSELLING_BLOCKS_HANDOVER: 'Counselling before the hand-over|Conseil avant la remise',
  MEDICINE_EXPIRY_WARNING_DAYS: 'Warn before a medicine expires, days|Alerte avant péremption, jours',
  PRESCRIPTION_GROUP_MINUTES: 'Medicines grouped in one prescription, minutes|Médicaments réunis en une ordonnance, minutes', RETURN_DEFAULT: 'A medicine brought back|Un médicament rapporté', QUARANTINE_PLACES: 'Places for expired or recalled stock|Emplacements du stock périmé ou rappelé',
};
const RULE: Record<string, Bi> = {
  CONTROLLED: 'Controlled medicines|Médicaments contrôlés', ALL: 'All medicines|Tous les médicaments', ALWAYS: 'Always|Toujours', NEVER: 'Never|Jamais', NONE: 'None|Aucun', NEW_MEDICINE: 'New medicine|Nouveau médicament', NOT_APPROVED_SUBSTITUTE: 'Unless the hospital approved the substitute|Sauf substitut approuvé par l’hôpital',
  DESTROY: 'Destroyed|Détruit', BACK_TO_STOCK: 'Back to stock|Remis en stock', LOW_STOCK: 'Low stock|Stock faible', PATIENT_ASKED_PART: 'Patient asked for part|Le patient en a demandé une partie', DOCTOR_CHANGED: 'Doctor changed it|Modifié par le médecin', ALLERGY_DOCTOR_ASKED: 'Allergy, doctor asked|Allergie, médecin consulté',
  BOUGHT_OUTSIDE: 'Bought outside|Acheté ailleurs', NO_MONEY: 'No money|Pas d’argent', PATIENT_REFUSED: 'Patient refused|Refus du patient', OUT_OF_STOCK: 'Out of stock|Rupture de stock', NOT_COLLECTED: 'Not collected|Non retiré',
};
/** What the hospital put in force. A rule it never changed follows the pharmacy service's standard, which the service does not send: that is said, no value is guessed. */
async function pharmacySettings(ctx: Ctx): Promise<WireRow[]> {
  const got = await mx.get<R[]>('pharmacy', 'pharmacy/config/DISPENSING');
  return Object.entries(PHARMACY).map(([k, l]): WireRow => {
    const row = got.find((x) => s(x.configKey) === k && s(x.status) === 'ACTIVE'), body = (typeof row?.body === 'string' ? JSON.parse(row.body) : row?.body) as R | undefined;
    const value = !body ? say('Standard rule, not changed by the hospital|Règle standard, non modifiée par l’hôpital', ctx.lang)
      : typeof body.required === 'boolean' ? say(body.required ? 'Yes|Oui' : 'No|Non', ctx.lang) : body.minutes !== undefined ? s(body.minutes) : body.days !== undefined ? s(body.days) : list(body.codes).map((c) => say(label(RULE, c), ctx.lang)).join(', ');
    return { id: k, title: say(l, ctx.lang), sub: value, raw: { key: k } };
  });
}
const SETTING: Record<string, Bi> = {
  statTurnaroundMinutes: 'Emergency results ready within, minutes|Résultats urgents prêts en, minutes', urgentTurnaroundMinutes: 'Urgent results ready within, minutes|Résultats rapides prêts en, minutes',
  criticalEscalationMinutes: 'Critical result passed on after, minutes|Résultat critique relancé après, minutes', qcStopOnFail: 'A failed control stops the results|Un contrôle non conforme bloque les résultats',
  analyserSecondPerson: 'A person accepts each analyser result|Une personne accepte chaque résultat d’automate', phoneAcknowledgement: 'The laboratory may close a critical result by telephone|Le laboratoire peut clore un résultat critique par téléphone',
  managerMayValidate: 'The manager may validate results|Le responsable peut valider les résultats', emptyLinesAllowed: 'A result may leave with empty lines|Un résultat peut partir avec des lignes vides',
  retireSecondPerson: 'A second person approves the retirement of a test|Une deuxième personne approuve le retrait d’une analyse', managerMayApproveOwnProposal: 'The manager may approve their own proposal|Le responsable peut approuver sa propre proposition',
  samePersonMayReceive: 'The person who collected may receive the sample|Le préleveur peut réceptionner l’échantillon', ownResultValidationAllowed: 'A person may validate their own result|Une personne peut valider son propre résultat',
};

export const BENCH2: ScreenMap = {
  'w-quality-control': { needs: ['lab:read'],
    list: { load: qcRows, empty: 'No control is planned.|Aucun contrôle prévu.' },
    async figures(ctx) {
      const f = await labGet('qc-summary'); void ctx;
      return [
        { label: 'Controls to do|Contrôles à faire', value: String(n(f.controlsDue)), tone: n(f.controlsDue) ? 'warn' : 'ok' }, { label: 'Done today|Faits aujourd’hui', value: String(n(f.runsToday)) },
        { label: 'Failed today|Non conformes aujourd’hui', value: String(n(f.failedToday)), tone: n(f.failedToday) ? 'bad' : 'plain' },
      ];
    },
    rowActions: { 'Record control': recordQc, 'Quality control sheet': qcSheet },
  },
  'w-equipment': analysers,
  'biomedical:w-equipment': equipment,
  'w-reagents-inventory': { needs: ['m22:read'],
    list: { load: reagentRows, empty: 'The stores hold no laboratory item.|Le magasin n’a aucun article de laboratoire.' },
    actions: {
      'Stock count': {
        needs: ['m22:count'],
        fields: [lotPick('Reagent and lot|Réactif et lot'), { l: 'Counted|Compté', ty: 'number', req: true }], check: wholeCheck(1),
        async submit({ values: v, key }) {
          const [item, lot, bin] = unpack(v[0]);
          await mx.command(O, 'POST', `operations/integrations/M22/stock-counts/${seg(item)}`, { lot, bin, countedOnHand: Number(digits(v[1])), commandId: key }, key);
          return sent('Count recorded. The store reviews any difference.|Inventaire enregistré. Le magasin vérifie tout écart.');
        },
      },
      'Receive delivery': lotForm,
      'Request from store': {
        needs: ['m22:request'],
        fields: [
          itemPick('Item|Article'), { l: 'Quantity|Quantité', ty: 'number', req: true }, { l: 'Needed by|Pour le', ty: 'date', req: true }, { l: 'For which unit|Pour quel service', ty: 'select', req: true, options: unitOptions, hint: 'No choice here: ask the storekeeper to add you to your unit.|Aucun choix ici : demandez au magasinier de vous ajouter à votre service.' },
          { l: 'Reason|Motif', ty: 'textarea', req: true },
        ],
        initial: async (ctx): Promise<Record<string, string>> => { const u = await unitOptions(ctx).catch(() => []); return u.length === 1 ? { 3: u[0].value } : {}; }, check: wholeCheck(1),
        async submit({ values: v, key }) {
          await mx.command(O, 'POST', `${ST}/requests`, { unitCode: v[3], neededBy: isoDate(v[2]), priority: 'ROUTINE', reason: v[4], lines: [{ stockItemId: v[0], quantity: Number(digits(v[1])) }], submit: true, commandId: key }, key);
          return sent('Request sent to the store.|Demande envoyée au magasin.');
        },
      },
      'Discard a lot': {
        needs: ['m22:count'],
        note: 'Another person approves this before the stock changes.|Une autre personne approuve avant que le stock change.',
        fields: [
          lotPick('Reagent and lot|Réactif et lot'),
          { l: 'Why|Motif', ty: 'select', req: true, options: async (ctx) => (await settingCodes('M22', 'adjustment_reasons')).filter((c) => c.code !== 'COUNT_VARIANCE').map((c) => ({ value: c.code, label: ctx.lang === 'fr' ? c.fr : c.en })) },
          { l: 'Quantity|Quantité', ty: 'number', req: true }, { l: 'What happened|Ce qui s’est passé', ty: 'textarea', req: true },
        ],
        check: (v) => [...wholeCheck(2)(v), ...((v[3] ?? '').trim().length < 5 ? ['Describe it in a few words.|Décrivez en quelques mots.'] : [])],
        async submit({ values: v, key }) {
          const [item, lot, bin] = unpack(v[0]);
          await mx.command(O, 'POST', `${ST}/items/${seg(item)}/adjustments`, { lot, bin, direction: 'DECREASE', quantity: Number(digits(v[2])), reasonCode: v[1], narrative: v[3].slice(0, 500), commandId: key }, key);
          return sent('Sent for approval. Keep the lot aside until then.|Envoyé pour approbation. Gardez le lot à part.');
        },
      },
    },
    rowActions: {
      'Receive a lot': lotForm,
      'Record use': missing('The store records what it hands out. To correct the quantity, use “Stock count” on this page.|Le magasin enregistre ce qu’il remet. Pour corriger la quantité, utilisez « Inventaire » sur cette page.'),
    },
  },
  'w-team-tasks': { needs: ['lab:read'],
    list: {
      async load(ctx) {
        const [{ tasks }, staff] = await Promise.all([labGet<{ tasks?: R[] }>('tasks'), staffNames()]);
        return (tasks ?? []).map((x): WireRow => {
          const t = TASK[s(x.status)] ?? TASK.ASSIGNED, who = s(x.assigneeName) || staff(x.assigneeId), by = s(x.createdByName) || staff(x.createdBy);
          return {
            id: s(x.taskId), title: s(x.what), sub: join(who, s(x.dueAt) ? `${say('due|échéance', ctx.lang)} ${when(x.dueAt, ctx.lang)}` : ''), status: x.overdue === true ? { label: 'Overdue|En retard', tone: 'bad' } : { label: t[0], tone: t[1] },
            facts: [['Priority|Priorité', say(label(PRIORITY, x.priority), ctx.lang)], ['Technician|Technicien', who], ['Due|Échéance', when(x.dueAt, ctx.lang)], ['Asked by|Demandé par', by], ['Note', s(x.note)], ['Done|Faite', when(x.doneAt, ctx.lang)]], raw: x,
          };
        });
      },
      empty: 'No task for the team.|Aucune tâche pour l’équipe.',
    },
    actions: {
      'Assign a task': {
        needs: ['lab:config_propose'],
        fields: [
          { l: 'Task|Tâche', ty: 'text', req: true }, { l: 'Kind|Type', ty: 'select', req: true, o: ['Bench work|Paillasse', 'Samples|Échantillons', 'Quality control|Contrôle qualité', 'Equipment|Équipements', 'Stock', 'Other|Autre'] },
          { l: 'Technician|Technicien', ty: 'select', options: staffOptions(false) }, { l: 'Due|Échéance', ty: 'date' }, { l: 'Urgent', ty: 'checkbox' }, { l: 'Note', ty: 'textarea' },
        ],
        check: (v) => ((v[0] ?? '').length > 200 ? ['Keep the task under 200 letters.|Restez sous 200 lettres.'] : []),
        async submit({ values: v, key }) {
          await labPost('tasks', { what: v[0], taskKind: KIND[v[1]], priority: v[4] === 'yes' ? 'URGENT' : 'ROUTINE', ...(v[5] ? { note: v[5].slice(0, 300) } : {}), ...(v[3] ? { dueAt: hospitalInstant(v[3], '23:59') } : {}), ...(v[2] ? { assigneeId: v[2] } : {}) }, key);
          return sent(v[2] ? 'Task given.|Tâche attribuée.' : 'Task written. Nobody has it yet.|Tâche inscrite. Personne ne l’a encore.');
        },
      },
    },
    rowActions: {
      'Start|Commencer': { ...progress('STARTED', 'Started.|Commencée.', 'Start this task|Commencer cette tâche'), when: myTask('ASSIGNED') },
      'Done|Terminer': { ...progress('DONE', 'Done.|Terminée.', 'Finish this task|Terminer cette tâche'), when: myTask('ASSIGNED', 'IN_PROGRESS') },
      'Give to somebody|Attribuer': {
        needs: ['lab:config_propose'],
        title: 'Give this task to somebody|Attribuer cette tâche', submitLabel: 'Assign|Attribuer', fields: [{ l: 'Technician|Technicien', ty: 'select', req: true, options: staffOptions(false) }, { l: 'Due|Échéance', ty: 'date' }], when: (r) => ['NOT_ASSIGNED', 'ASSIGNED'].includes(s(rawOf(r).status)),
        async submit({ values: v, row, key }) { await labPost(`tasks/${seg(s(row?.id))}/assign`, { expectedVersion: n(rawOf(row).version), assigneeId: v[0], ...(v[1] ? { dueAt: hospitalInstant(v[1], '23:59') } : {}) }, key); return sent('Task given.|Tâche attribuée.'); },
      },
      // A swap is asked from one's own shift, on the page "My shifts", which every job has.
      'Ask to swap a shift': { needs: ['staff:self_profile'], kind: 'open', href: () => '/(staff)/desk/w-my-shifts' },
    },
  },
  'w-test-catalog': { needs: ['lab:read'],
    list: {
      async load(ctx) {
        return ((await labGet<{ versions?: R[] }>('config/TEST')).versions ?? []).filter((x) => s(x.status) === 'ACTIVE').map((x): WireRow => ({
          id: s(x.configId) || s(x.testCode), title: s(x.display) || words(x.testCode), sub: join(s(x.containerText) || say(label(TUBE, x.specimenTypeCode), ctx.lang), say(label(SECTION, x.sectionCode), ctx.lang), s(x.readyInMinutes) ? `${s(x.readyInMinutes)} min` : ''),
          facts: [
            ['Sample|Échantillon', say(label(TUBE, x.specimenTypeCode), ctx.lang)], ['Tube', s(x.containerText)], ['Volume, mL', s(x.volumeMl)], ['Ready in, minutes|Prêt en, minutes', s(x.readyInMinutes)], ['Collection advice|Consigne de prélèvement', s(x.collectionNote)],
            ['Measured|Mesuré', list(x.requiredAnalytes).map(analyte).join(', ')],
          ], raw: x,
        })).sort((a, b) => a.title.localeCompare(b.title, ctx.lang));
      },
      empty: 'The hospital has not listed its tests yet.|L’hôpital n’a pas encore inscrit ses analyses.',
    },
    rowActions: { 'Propose a change': ask((row) => `Test list, ${row?.title ?? ''}`) },
  },
  'w-settings': { needs: ['lab:read'],
    list: {
      async load(ctx) {
        const x = await labGet('lab-settings');
        // lab.settingsVisibleTo: the service says whether this person sees the laboratory settings.
        if (x.settingsShown === false) return [];
        return Object.entries(SETTING).filter(([k]) => x[k] !== undefined && x[k] !== null).map(([k, l]): WireRow => ({ id: k, title: say(l, ctx.lang), sub: typeof x[k] === 'boolean' ? say(x[k] ? 'Yes|Oui' : 'No|Non', ctx.lang) : s(x[k]), raw: { key: k } }));
      },
      empty: 'No setting to show.|Aucun réglage à afficher.',
    },
    rowActions: { 'Ask to change a setting': ask((row) => `Setting, ${row?.title ?? ''}`) },
  },
  'pharmacist:w-settings': { needs: ['pharmacy.read'],
    list: { load: pharmacySettings, empty: 'No setting to show.|Aucun réglage à afficher.' },
    rowActions: { 'Ask to change a setting': NO_PHONE },
  },
};

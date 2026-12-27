/** Biomedical maintenance (M23): work orders, equipment safety and planned maintenance. The server checks the test evidence itself. */
import { listItems, type OpsItem } from '../../../stores/ops';
import type { Bi } from '../../spec';
import { refreshHospitalZone } from '../../../hospital/zone';
import type { Ctx, DocData, DocWire, FormWire, Lang, Option, ScreenMap, ScreenWire, WireRow } from '../types';
import { hospitalInstant, hospitalToday, isoDate, join, showDate, showDateTime, stepKey, typedDate, wireZone } from '../util';
import { explain, refusalCode } from '../money/kit';
import { SCREENS as LAB } from '../lab';
import { S, codeOptions, createItem, get, post, quantityAt, reasonAt, refAt, refFrom, say, seg, sent, state, text, tick, transitionItem, whole, ruleNumber, type Rec, type Words } from './common';

const M = 'operations/M23/maintenance';
const f = (i: OpsItem | undefined, k: string) => text(i?.fields as Rec | undefined, k);
const all = async (type: string): Promise<OpsItem[]> => (await listItems('M23', 100)).filter((i) => i.recordType === type);
const it = (row: WireRow | null) => row!.raw as OpsItem;
const at = (...st: string[]) => (row: WireRow) => st.includes(it(row).status);

const WORK: Words = {
  WORK_DRAFT: { label: 'Reported|Signalée', tone: 'warn' }, WORK_OPEN: { label: 'To start|À prendre en charge', tone: 'warn' }, WORK_ASSIGNED: { label: 'In progress|En cours', tone: 'info' }, WORK_HELD: { label: 'Waiting for parts|En attente de pièces', tone: 'warn' },
  WORK_ESCALATED: { label: 'Needs help|Aide demandée', tone: 'bad' }, WORK_COMPLETE_PENDING_VERIFICATION: { label: 'Done, to verify|Fait, à vérifier', tone: 'info' }, WORK_VERIFIED: { label: 'Verified|Vérifié', tone: 'ok' },
};
/** Faults of the building and its rooms. Equipment faults are work orders. */
const FAULT: Words = {
  FACILITY_REQUESTED: { label: 'Reported|Signalée', tone: 'warn' }, FACILITY_TRIAGED: { label: 'To take|À prendre en charge', tone: 'warn' }, FACILITY_ASSIGNED: { label: 'In progress|En cours', tone: 'info' }, FACILITY_RESOLVED: { label: 'Repaired, to close|Réparée, à clore', tone: 'info' },
  FACILITY_CLOSED: { label: 'Closed|Close', tone: 'ok' }, FACILITY_CANCELLED: { label: 'Cancelled|Annulée', tone: 'plain' },
};
const SEVERITY: Record<string, Bi> = { LOW: 'Low|Faible', MEDIUM: 'Medium|Moyenne', HIGH: 'High|Élevée', CRITICAL: 'Critical|Critique' };
const CLASS: Bi[] = Object.values(SEVERITY);
const codeOf = (english: string) => Object.keys(SEVERITY).find((k) => SEVERITY[k].split('|')[0] === english) ?? '';
const ASSET: Words = {
  REGISTERED: { label: 'New, to test|Nouveau, à tester', tone: 'warn' }, COMMISSIONED: { label: 'Tested, to put in use|Testé, à activer', tone: 'info' }, ACTIVE: { label: 'In use|En service', tone: 'ok' }, MAINTENANCE: { label: 'In maintenance|En maintenance', tone: 'warn' },
  RETIRED: { label: 'Out of use for good|Réformé', tone: 'plain' }, COMMISSION_REJECTED: { label: 'Refused at the test|Refusé au test', tone: 'bad' },
};
const report = { l: 'Test report number|Numéro du rapport d’essai' as Bi, ty: 'text' as const, req: true, hint: 'The report signed by the person who tested it.|Le rapport signé par la personne qui a testé.' as Bi };
const NO_PROOF: Record<string, string> = {
  trusted_evidence_required: 'Nothing was saved. The proof of this test must first be recorded by another person. Tell your supervisor.|Rien n’a été enregistré. La preuve de cet essai doit d’abord être enregistrée par une autre personne. Prévenez votre responsable.',
};
const move = (item: OpsItem, action: string, fields: Record<string, unknown>, key: string, lang: Lang) => transitionItem('M23', item, action, fields, key).catch((e: unknown): never => explain(e, lang, NO_PROOF));
/** The service already recorded this same press, and the record has moved on since: the first answer was lost, not the step. */
const already = (e: unknown) => refusalCode(e) === 'idempotency_result_superseded';
const step = (from: string, action: string, message: Bi, fields: FormWire['fields'] = [], values: (v: Record<string, string>, ctx: Ctx, row: WireRow) => Record<string, string> = () => ({}), more: Partial<FormWire> = {}): FormWire & { when: (row: WireRow) => boolean } => ({
  ...more, when: at(from), fields, submit: async ({ values: v, row, key, ctx }) => { await move(it(row), action, values(v, ctx, row!), key, ctx.lang).catch((e) => { if (!already(e)) throw e; }); return sent(message); },
});
const reason = [{ l: 'Reason|Motif' as Bi, ty: 'textarea' as const, req: true }];
/** Both tests passed (the form refuses a failed one): written on the equipment, after what is already there. */
const testsDone = (before: string, lang: Lang) => `${before ? `${before.slice(0, 1800)} ` : ''}${say('Electrical safety: passed. Function test: passed.|Sécurité électrique : conforme. Essai de fonctionnement : conforme.', lang)}`;
const PASS_FAIL: Bi[] = ['Pass|Conforme', 'Fail|Non conforme'];

const holds = () => get(`${M}/holds`, { activeOnly: true });
const assetOptions = (keep: (a: OpsItem) => boolean) => async (ctx: Ctx): Promise<Option[]> => (await all('ASSET')).filter(keep).map((a) => ({ value: a.id, label: join(f(a, 'title'), f(a, 'serial'), f(a, 'locationRef'), say(ASSET[a.status]?.label ?? '|', ctx.lang)) }));
const inUse = (a: OpsItem) => !['RETIRED', 'COMMISSION_REJECTED'].includes(a.status);
const verifiedWork = async (ctx: Ctx, row: WireRow | null): Promise<Option[]> => (await all('WORK_ORDER')).filter((w) => w.status === 'WORK_VERIFIED' && f(w, 'assetRef') === row?.id).map((w) => ({ value: w.id, label: join(f(w, 'title'), showDate(f(w, 'dueAt'), ctx.lang)) }));

const register: DocWire = {
  kind: 'doc', load: async (ctx) => ({ facts: [['Date|Date', showDate(hospitalToday(), ctx.lang)]], lines: (await all('ASSET')).map((a) => [f(a, 'title'), f(a, 'serial'), f(a, 'locationRef'), say(ASSET[a.status]?.label ?? '|', ctx.lang)]) }),
};

const KIND: Record<string, Bi> = { PREVENTIVE: 'Maintenance|Entretien', CALIBRATION: 'Calibration|Étalonnage', INSPECTION: 'Inspection|Contrôle', MAINTENANCE: 'Maintenance|Entretien' };
const days = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const calendar = (from: number, to: number) => { const t = hospitalToday(); return get(`${M}/calendar`, { from: hospitalInstant(typedDate(days(t, from)), '00:00')!, to: hospitalInstant(typedDate(days(t, to)), '00:00')!, limit: 200 }); };
/** As far ahead as the hospital plans its maintenance (planner_horizon_days); the usual window when that could not be read. */
const planAhead = (usual: number): Promise<number> => get<{ settings?: { key?: string; value?: unknown }[] }>('operations/M23/facility-settings').then((v) => ruleNumber((v.settings ?? null) as Parameters<typeof ruleNumber>[0], 'planner_horizon_days') ?? usual, () => usual);
const kind = (r: Rec, lang: Lang) => say(KIND[text(r, 'kind')] ?? 'Maintenance|Entretien', lang);
const done = (r: Rec) => text(r, 'state') === 'COMPLETED';
/** The plan is kept in the hospital's own time zone, a setting of the hospital. */
async function hospitalZone(): Promise<string> {
  await refreshHospitalZone();
  return wireZone();
}
const EVERY: Record<string, number> = { '1 month': 30, '3 months': 90, '6 months': 180, '12 months': 365 };
const myUnits = async (ctx: Ctx): Promise<Option[]> => (await get(`${S}/request-units`)).map((u) => ({ value: text(u, 'unitCode'), label: text(u, ctx.lang) || text(u, 'en') }));
const parts = async (ctx: Ctx): Promise<Option[]> => (await get(`${S}/request-catalogue`, { limit: 200 })).map((p) => ({ value: text(p, 'stockItemId'), label: join((ctx.lang === 'fr' && text(p, 'titleFr')) || text(p, 'title'), text(p, 'unit')) }));

const workPaper = (w: OpsItem, a: OpsItem | undefined, lang: Lang): DocData => ({
  facts: [['Work|Travail', f(w, 'title')], ['Equipment|Équipement', f(a, 'title')], ['Serial number|Numéro de série', f(a, 'serial')], ['Place|Lieu', f(a, 'locationRef') || f(w, 'locationRef')], ['Due|Échéance', showDateTime(f(w, 'dueAt'), lang)],
    ['Step|Étape', say(WORK[w.status]?.label ?? '|', lang)], ['Description|Description', f(w, 'description')], ['Test report|Rapport d’essai', f(w, 'inspectionRef')]],
});
const CALIBRATION_REFUSED: Record<string, string> = {
  trusted_evidence_required: 'Nothing was saved. The certificate must first be registered by the records office, under the same number.|Rien n’a été enregistré. Le certificat doit d’abord être enregistré par le bureau des documents, sous le même numéro.',
  calibration_interval_exceeds_policy: 'The next date is too far away for this equipment. Choose an earlier date.|La prochaine date est trop éloignée pour cet appareil. Choisissez une date plus proche.',
  evidence_already_used: 'This certificate was already used for a calibration.|Ce certificat a déjà servi pour un étalonnage.',
  asset_not_calibratable: 'New equipment is tested first, and retired equipment is not calibrated.|Un appareil neuf est d’abord testé ; un appareil réformé ne s’étalonne pas.',
  asset_safety_class_required: 'Nothing was saved: the risk class of this equipment is not set. Set it on the hospital computer.|Rien n’a été enregistré : la classe de risque de cet appareil n’est pas définie. Définissez-la sur l’ordinateur de l’hôpital.',
};
/** The three buttons of one piece of equipment that belong to maintenance; the register itself is the page the laboratory file already gives. */
const EQUIPMENT: ScreenWire['rowActions'] = {
  'Work order': {
    kind: 'doc', load: async (ctx, row) => {
      const mine = (await all('WORK_ORDER')).filter((w) => f(w, 'assetRef') === row?.id), w = mine.find((x) => x.status !== 'WORK_VERIFIED') ?? mine[0];
      if (!w) throw new Error(say('No recent work order for this equipment. Report a fault first.|Aucun ordre de travail récent pour cet appareil. Signalez d’abord une panne.', ctx.lang));
      return workPaper(w, it(row), ctx.lang);
    },
  },
  'Record calibration': {
    when: at('COMMISSIONED', 'ACTIVE', 'MAINTENANCE'),
    fields: [{ l: 'Result|Résultat', ty: 'select', req: true, o: ['Passed|Conforme', 'Failed|Non conforme'] }, { l: 'Certificate or reference|Certificat ou référence', ty: 'text', req: true, hint: 'The number registered by the records office.|Le numéro enregistré par le bureau des documents.' },
      { l: 'Next due date|Prochaine échéance', ty: 'date', req: true }, { l: 'Calibrated on|Étalonné le', ty: 'date', req: true }],
    check: (v) => {
      if (v[0] === 'Failed') return ['It must not be used: choose “Mark unsafe” under “Commissioning and safety”.|Il ne doit pas servir : choisissez « Déclarer dangereux » sous « Mise en service et sécurité ».'];
      const day = isoDate(v[3] ?? '') ?? '', next = isoDate(v[2] ?? '') ?? '';
      return [...refAt(1)(v), ...(day > hospitalToday() ? ['The calibration date is in the future.|La date d’étalonnage est dans le futur.' as Bi] : []), ...(next <= hospitalToday() ? ['The next date must still be ahead.|La prochaine échéance doit être à venir.' as Bi] : [])];
    },
    submit: async ({ values: v, row, key, ctx }) => {
      if (v[0] !== 'Passed') throw new Error('calibration failed');
      await post(`${M}/assets/${seg(it(row).id)}/calibrations`, { performedAt: hospitalInstant(v[3], '00:00'), nextDueAt: hospitalInstant(v[2], '00:00'), evidenceRef: v[1] }, key).catch((e: unknown): never => explain(e, ctx.lang, CALIBRATION_REFUSED));
      return sent('The calibration is recorded.|L’étalonnage est enregistré.');
    },
  },
  Retire: {
    when: at('ACTIVE', 'MAINTENANCE'),
    fields: [{ l: 'Why|Motif', ty: 'textarea', req: true }, { l: 'What becomes of it|Ce qu’il devient', ty: 'select', req: true, options: codeOptions('M23', 'disposal_methods') }, { l: 'Disposal paper number|Numéro du bon de réforme', ty: 'text', req: true },
      tick('I understand that it can never be put back in use|Je comprends qu’il ne pourra plus être remis en service')],
    note: 'Another person than the one who registered it.|Une autre personne que celle qui l’a enregistré.', check: (v) => [...reasonAt(0)(v), ...refAt(2)(v)],
    submit: async ({ values: v, row, key, ctx }) => {
      const x = it(row), before = f(x, 'description');
      await move(x, 'RETIRE', { disposalMethod: v[1], disposalRef: v[2], description: `${before ? `${before.slice(0, 1200)} ` : ''}${say('Retired|Réformé', ctx.lang)}: ${v[0].slice(0, 500)}` }, key, ctx.lang).catch((e) => { if (!already(e)) throw e; });
      return sent('It is out of use for good.|Il est réformé.');
    },
  },
};

export const MAINTENANCE: ScreenMap = {
  // The laboratory file holds the register, "Add equipment", "Report a fault" and "Log maintenance"; the maintenance steps are added to it here.
  'biomedical:w-equipment': { ...LAB['biomedical:w-equipment'], rowActions: { ...LAB['biomedical:w-equipment'].rowActions, ...EQUIPMENT } },
  'w-work-orders': {
    list: {
      load: async (ctx) => {
        const items = await listItems('M23', 100), assets = new Map(items.filter((i) => i.recordType === 'ASSET').map((a) => [a.id, a]));
        const faults = items.filter((i) => i.recordType === 'FACILITY_REQUEST'), names = new Map((faults.length ? await codeOptions('M23', 'facility_categories')(ctx).catch(() => [] as Option[]) : []).map((o) => [o.value, o.label]));
        return [...faults.map((x): WireRow => ({
          id: x.id, title: f(x, 'title'), sub: join(names.get(f(x, 'requestCategory')) ?? '', f(x, 'locationRef')), raw: x, status: state(FAULT, x.status),
          facts: [['Place|Lieu', f(x, 'locationRef')], ['How serious|Gravité', say(SEVERITY[f(x, 'severity')] ?? '|', ctx.lang)], ['Details|Détails', f(x, 'description')]],
        })), ...items.filter((i) => i.recordType === 'WORK_ORDER').map((w): WireRow => {
          const a = assets.get(f(w, 'assetRef')), late = !!f(w, 'dueAt') && Date.parse(f(w, 'dueAt')) < Date.now() && !['WORK_VERIFIED', 'WORK_COMPLETE_PENDING_VERIFICATION'].includes(w.status);
          return {
            id: w.id, title: f(w, 'title') || say('Work order|Ordre de travail', ctx.lang), sub: join(f(a, 'title'), f(a, 'locationRef') || f(w, 'locationRef')), raw: w, status: late ? { label: 'Late|En retard', tone: 'bad' as const } : state(WORK, w.status),
            facts: [['Step|Étape', say(WORK[w.status]?.label ?? '|', ctx.lang)], ['Serial number|Numéro de série', f(a, 'serial')], ['Due|Échéance', showDateTime(f(w, 'dueAt'), ctx.lang)], ['How serious|Gravité', say(SEVERITY[f(w, 'severity')] ?? '|', ctx.lang)], ['Problem|Problème', f(w, 'description')], ['Waiting because|En attente car', f(w, 'stepReason')]] as WireRow['facts'],
          };
        })];
      }, empty: 'No fault and no work order.|Aucune panne ni ordre de travail.',
    },
    actions: {
      'Report a fault|Signaler une panne': {
        fields: [{ l: 'What has failed|Ce qui est en panne', ty: 'select', req: true, o: ['Equipment|Un équipement', 'Room or building|Un local ou le bâtiment'] },
          { l: 'Equipment|Équipement', ty: 'select', req: true, options: assetOptions(inUse), when: (v) => v[0] === 'Equipment' }, { l: 'Kind of fault|Type de panne', ty: 'select', req: true, options: codeOptions('M23', 'facility_categories'), when: (v) => v[0] !== 'Equipment' && !!v[0] },
          { l: 'Place|Lieu', ty: 'text', req: true, hint: 'Without spaces, for example WARD-2.|Sans espace, par exemple SALLE-2.', when: (v) => v[0] !== 'Equipment' && !!v[0] }, { l: 'What is wrong|Panne constatée', ty: 'textarea', req: true }, { l: 'How serious|Gravité', ty: 'select', req: true, o: CLASS }],
        check: (v) => (v[0] === 'Equipment' ? [] : refAt(3)(v)),
        submit: async ({ values: v, key }) => {
          const said = { title: v[4].replace(/\s+/g, ' ').trim().slice(0, 120), description: v[4], severity: codeOf(v[5]) };
          if (v[0] === 'Equipment') await createItem('M23', 'WORK_ORDER', { ...said, assetRef: v[1] }, key);
          else await createItem('M23', 'FACILITY_REQUEST', { ...said, requestCategory: v[2], locationRef: v[3].trim() }, key);
          return sent('The fault is reported to maintenance.|La panne est signalée à la maintenance.');
        },
      },
    },
    rowActions: {
      'Take this fault|Prendre cette panne': {
        when: at('FACILITY_REQUESTED', 'FACILITY_TRIAGED'), fields: [], note: 'You are named as the technician for this fault.|Vous êtes le technicien de cette panne.',
        submit: async ({ row, key, ctx }) => {
          let x = it(row);
          try {
            if (x.status === 'FACILITY_REQUESTED') x = await move(x, 'TRIAGE_REQUEST', { requestCategory: f(x, 'requestCategory'), locationRef: f(x, 'locationRef') }, stepKey(key, 1), ctx.lang);
          } catch (e) {
            const now = already(e) ? (await all('FACILITY_REQUEST')).find((y) => y.id === x.id) : undefined;
            if (now?.status === 'FACILITY_ASSIGNED' && !!ctx.userId && f(now, 'technicianRef') === ctx.userId) return sent('This fault is yours.|Cette panne est à vous.');
            if (now?.status !== 'FACILITY_TRIAGED') throw e;
            x = now;
          }
          await move(x, 'ASSIGN_REQUEST', { technicianRef: ctx.userId ?? '' }, key, ctx.lang);
          return sent('This fault is yours.|Cette panne est à vous.');
        },
      },
      'Fault is repaired|Panne réparée': step('FACILITY_ASSIGNED', 'RESOLVE_REQUEST', 'Recorded as repaired. Another person closes it.|Notée comme réparée. Une autre personne la clôt.', [{ l: 'What was done|Travail effectué', ty: 'textarea', req: true }], (v) => ({ description: v[0] })),
      'Close this fault|Clore cette panne': step('FACILITY_RESOLVED', 'CLOSE_REQUEST', 'The fault is closed.|La panne est close.', [], undefined, { note: 'Look at the repair first. Another person than the one who repaired closes it.|Vérifiez d’abord la réparation. Une autre personne que le réparateur la clôt.' }),
      'Not repaired yet|Pas encore réparée': step('FACILITY_RESOLVED', 'REOPEN_REQUEST', 'The fault is open again.|La panne est rouverte.'),
      'Cancel this fault|Annuler cette panne': step('FACILITY_REQUESTED', 'CANCEL_REQUEST', 'The fault is cancelled.|La panne est annulée.'),
      'Verify the repair|Vérifier la réparation': step('WORK_COMPLETE_PENDING_VERIFICATION', 'VERIFY_WORK', 'The repair is verified. The equipment can be put back in use.|La réparation est vérifiée. L’appareil peut être remis en usage.', [tick('I have tested the equipment and it is safe|J’ai essayé l’appareil et il est sûr')],
        (_v, _ctx, row) => ({ workOrderRef: row.id }), { note: 'Another person than the one who did the work.|Une autre personne que celle qui a fait le travail.' }),
      'Work order': {
        when: (row) => it(row).recordType === 'WORK_ORDER', kind: 'doc', load: async (ctx, row) => workPaper(it(row), (await all('ASSET')).find((x) => x.id === f(it(row), 'assetRef')), ctx.lang),
      },
      'Start work': step('WORK_OPEN', 'ASSIGN_WORK', 'This work is yours.|Ce travail est à vous.', [], (_v, ctx) => ({ technicianRef: ctx.userId ?? '' }), { note: 'You are named as the technician for this work.|Vous êtes le technicien de ce travail.' }),
      'Close work order': {
        ...step('WORK_ASSIGNED', 'COMPLETE_WORK', 'Recorded as done. Another person verifies it.|Noté comme fait. Une autre personne vérifie.', [
          { l: 'What was done|Travail effectué', ty: 'textarea', req: true }, { l: 'Parts used, or none|Pièces utilisées, ou aucune', ty: 'text', req: true }, { l: 'Safety and function test|Test de sécurité et de fonctionnement', ty: 'select', req: true, o: ['Passed|Réussi', 'Failed|Échoué'] }, { ...report, when: (v) => v[2] !== 'Failed' },
        ], (v, ctx) => ({ inspectionRef: v[3], description: `${v[0].replace(/[\s.]+$/, '')}. ${say('Parts used|Pièces utilisées', ctx.lang)}: ${v[1]}` })),
        check: (v) => (v[2] === 'Failed' ? ['The equipment is not safe: keep the work open and write what is missing under “Wait for parts” or “Ask for help”.|L’appareil n’est pas sûr : gardez le travail ouvert et notez ce qui manque sous « Attendre des pièces » ou « Demander de l’aide ».'] : refAt(3)(v)),
      },
      'Open this work|Ouvrir ce travail': step('WORK_DRAFT', 'OPEN_WORK', 'The work is open.|Le travail est ouvert.', [{ l: 'Equipment|Équipement', ty: 'select', req: true, options: assetOptions((a) => a.status === 'MAINTENANCE') }, { l: 'To finish by|À finir pour le', ty: 'date', req: true }],
        (v) => ({ assetRef: v[0], dueAt: hospitalInstant(v[1], '17:00') ?? '' }), {
          note: 'Only equipment already in maintenance is listed. Put it in maintenance first under “Commissioning and safety”.|Seuls les appareils déjà en maintenance sont listés. Mettez-le d’abord en maintenance sous « Mise en service et sécurité ».',
          initial: async (_ctx, row) => ({ 0: f(it(row), 'assetRef') }), check: (v) => ((isoDate(v[1]) ?? '') < hospitalToday() ? ['This date is in the past.|Cette date est passée.'] : []),
        }),
      'Wait for parts|Attendre des pièces': step('WORK_ASSIGNED', 'HOLD_FOR_PARTS', 'Marked as waiting for parts.|Noté en attente de pièces.', reason, (v) => ({ stepReason: v[0] })),
      'Parts have arrived|Pièces arrivées': step('WORK_HELD', 'PARTS_ARRIVED', 'The work can go on.|Le travail peut reprendre.'),
      'Ask for help|Demander de l’aide': step('WORK_ASSIGNED', 'ESCALATE_WORK', 'It is recorded that you need help. Tell your supervisor yourself.|La demande d’aide est notée. Prévenez vous-même votre responsable.', reason, (v) => ({ stepReason: v[0] })),
      'Take this work back|Reprendre ce travail': step('WORK_ESCALATED', 'RESUME_WORK', 'This work is yours again.|Ce travail est de nouveau à vous.', [], (_v, ctx) => ({ technicianRef: ctx.userId ?? '' })),
    },
  },
  'w-bio-safety': {
    list: {
      load: async (ctx) => {
        const [assets, h] = await Promise.all([all('ASSET'), holds()]), held = new Map(h.map((x) => [text(x, 'assetRef'), x]));
        return assets.map((a) => {
          const x = held.get(a.id), tags = [...(['REGISTERED', 'COMMISSIONED'].includes(a.status) ? ['New'] : []), ...(x || a.status === 'COMMISSION_REJECTED' ? ['Unsafe'] : []), ...(x || ['REGISTERED', 'MAINTENANCE'].includes(a.status) ? ['To check'] : [])];
          return { id: a.id, title: f(a, 'title'), sub: join(f(a, 'serial'), f(a, 'locationRef')), raw: a, tags, status: x ? { label: 'Unsafe, do not use|Dangereux, ne pas utiliser', tone: 'bad' as const } : state(ASSET, a.status),
            facts: [['State|État', say(ASSET[a.status]?.label ?? '|', ctx.lang)], ['Risk class|Classe de risque', say(SEVERITY[f(a, 'safetyClass')] ?? '|', ctx.lang)], ['Stopped since|Arrêté depuis', showDateTime(text(x, 'placedAt'), ctx.lang)], ['Maker|Fabricant', f(a, 'manufacturer')], ['Model|Modèle', f(a, 'model')], ['Details|Détails', f(a, 'description')], ['Test report|Rapport d’essai', f(a, 'inspectionRef')]] };
        });
      }, empty: 'No equipment is registered yet.|Aucun équipement n’est encore enregistré.',
    },
    actions: {
      'Commission new equipment': {
        fields: [{ l: 'Equipment|Équipement', ty: 'text', req: true }, { l: 'Serial number|Numéro de série', ty: 'text', req: true }, { l: 'Department|Service', ty: 'text', req: true, hint: 'Where it stands, without spaces, for example ICU-2.|Où il se trouve, sans espace, par exemple REA-2.' }, { l: 'Risk if it fails|Risque en cas de panne', ty: 'select', req: true, o: CLASS }],
        note: 'This registers it. Then open it in the list to record its tests before it is used.|Ceci l’enregistre. Ouvrez-le ensuite dans la liste pour noter ses essais avant usage.',
        check: (v) => [...(/^[A-Za-z0-9][A-Za-z0-9._/-]{2,63}$/.test(v[1] ?? '') ? [] : ['Write the serial number without spaces, 3 characters or more.|Écrivez le numéro de série sans espace, 3 caractères ou plus.' as Bi]), ...refAt(2)(v)],
        submit: async ({ values: v, key }) => { await createItem('M23', 'ASSET', { title: v[0], serial: v[1], locationRef: v[2], safetyClass: codeOf(v[3]) }, key); return sent('Registered. Record its tests before it is used.|Enregistré. Notez ses essais avant usage.'); },
      },
      'Mark unsafe': {
        fields: [{ l: 'Equipment|Équipement', ty: 'select', req: true, options: assetOptions(inUse) }, { l: 'Why|Motif', ty: 'select', req: true, options: codeOptions('M23', 'hold_reasons') }],
        note: 'Put a “Do not use” label on it now.|Posez dès maintenant une étiquette « Ne pas utiliser ».',
        submit: async ({ values: v, key }) => { await post(`${M}/assets/${seg(v[0])}/holds`, { kind: 'OUT_OF_SERVICE_HOLD', noticeRef: refFrom('UNSAFE', key), reasonCode: v[1] }, key); return sent('Marked unsafe. Another person must release it.|Déclaré dangereux. Une autre personne doit le libérer.'); },
      },
      'Return to service': {
        fields: [
          { l: 'Equipment|Équipement', ty: 'select', req: true, options: async () => { const [h, a] = await Promise.all([holds(), all('ASSET')]), m = new Map(a.map((x) => [x.id, x])); return h.map((x) => ({ value: text(x, 'holdId'), label: join(f(m.get(text(x, 'assetRef')), 'title'), f(m.get(text(x, 'assetRef')), 'serial'), f(m.get(text(x, 'assetRef')), 'locationRef')) })); } },
          { l: 'Test result|Résultat des essais', ty: 'select', req: true, o: PASS_FAIL }, { ...report, when: (v) => v[1] !== 'Fail' },
        ],
        note: 'You must not be the person who marked it unsafe. Equipment in maintenance is returned from its line in the list.|Vous ne devez pas être la personne qui l’a déclaré dangereux. Un appareil en maintenance se remet en service depuis sa ligne.',
        check: (v) => (v[1] === 'Fail' ? ['It stays out of use.|Il reste hors service.'] : refAt(2)(v)),
        submit: async ({ values: v, key }) => { if (v[1] !== 'Pass') throw new Error('test failed'); await post(`${M}/holds/${seg(v[0])}/release`, { releaseRef: v[2] }, key); return sent('Released. It can be used again.|Libéré. Il peut de nouveau servir.'); },
      },
      'Print equipment register': register,
    },
    rowActions: {
      'Record the tests|Noter les essais': step('REGISTERED', 'COMMISSION', 'The tests are recorded. It can be put in use.|Les essais sont notés. Il peut être mis en service.',
        [{ l: 'Electrical safety|Sécurité électrique', ty: 'select', req: true, o: PASS_FAIL }, { l: 'Function test|Essai de fonctionnement', ty: 'select', req: true, o: PASS_FAIL }, report], (v, ctx, row) => ({ serial: f(it(row), 'serial'), locationRef: f(it(row), 'locationRef'), inspectionRef: v[2], description: testsDone(f(it(row), 'description'), ctx.lang) }),
        { note: 'Your name is kept with these tests. Another person puts the equipment in use.|Votre nom est gardé avec ces essais. Une autre personne met l’appareil en service.', check: (v) => (v[0] === 'Fail' || v[1] === 'Fail' ? ['It must not be used: choose “Refuse this equipment”.|Il ne doit pas servir : choisissez « Refuser cet appareil ».'] : refAt(2)(v)) }),
      'Refuse this equipment|Refuser cet appareil': step('REGISTERED', 'REJECT_COMMISSIONING', 'Refused. It is not used.|Refusé. Il ne sert pas.', reason, (v) => ({ stepReason: v[0] })),
      'Put in use|Mettre en usage': step('COMMISSIONED', 'ACTIVATE', 'It is in use.|Il est en service.'),
      'Put in maintenance|Mettre en maintenance': step('ACTIVE', 'TAKE_OFFLINE', 'It is in maintenance and not used.|Il est en maintenance et ne sert pas.'),
      'Back in use|Remettre en usage': step('MAINTENANCE', 'RETURN_TO_SERVICE', 'It is in use again.|Il est de nouveau en service.', [{ l: 'Verified work|Travail vérifié', ty: 'select', req: true, options: verifiedWork }, report], (v) => ({ workOrderRef: v[0], inspectionRef: v[1] }), { check: refAt(1) }),
    },
  },
  'w-bio-plan': {
    list: {
      load: async (ctx) => (await calendar(-30, await planAhead(180))).filter((r) => !done(r)).map((r) => {
        const late = Date.parse(text(r, 'dueAt')) < Date.now();
        return { id: text(r, 'occurrenceId') || `${text(r, 'planId')}-${text(r, 'dueAt')}`, title: text(r, 'assetTitle'), sub: join(kind(r, ctx.lang), showDate(text(r, 'dueAt'), ctx.lang)), raw: r, status: late ? { label: 'Late|En retard', tone: 'bad' as const } : r.state === 'WORK_LINKED' ? { label: 'Work started|Travail lancé', tone: 'info' as const } : { label: 'Planned|Prévu', tone: 'plain' as const },
          facts: [['Place|Lieu', text(r, 'locationRef')], ['Risk class|Classe de risque', say(SEVERITY[text(r, 'safetyClass')] ?? '|', ctx.lang)]] };
      }), empty: 'Nothing is due in the days ahead that your hospital plans.|Rien à faire dans les jours que votre hôpital planifie.',
    },
    actions: {
      'Plan maintenance': {
        fields: [{ l: 'Equipment|Équipement', ty: 'select', req: true, options: assetOptions(inUse) }, { l: 'Next date|Prochaine date', ty: 'date', req: true }, { l: 'Every|Tous les', ty: 'select', req: true, o: ['1 month|1 mois', '3 months|3 mois', '6 months|6 mois', '12 months|12 mois'] }],
        check: (v) => ((isoDate(v[1]) ?? '') < hospitalToday() ? ['This date is in the past.|Cette date est passée.'] : []), note: 'The plan starts once it is approved.|Le plan commence une fois approuvé.',
        submit: async ({ values: v, key }) => {
          await post(`${M}/plans`, { assetId: v[0], serviceType: 'PREVENTIVE', intervalDays: EVERY[v[2]], timezone: await hospitalZone(), anchorDate: isoDate(v[1]), localTime: '08:00', calendarRule: 'EXACT_DAY' }, key);
          return sent('The plan is sent for approval.|Le plan est envoyé pour accord.');
        },
      },
      'Ask for a spare part': {
        fields: [{ l: 'Equipment|Équipement', ty: 'select', req: true, options: async (ctx) => (await assetOptions(inUse)(ctx)).map((o) => ({ value: o.label, label: o.label })) }, { l: 'Part|Pièce', ty: 'select', req: true, options: parts }, { l: 'Quantity|Quantité', ty: 'number', req: true }, { l: 'Why|Motif', ty: 'textarea', req: true },
          { l: 'Needed by|Pour le', ty: 'date', req: true }, { l: 'For department|Pour le service', ty: 'select', req: true, options: myUnits }],
        check: (v) => [...quantityAt(2)(v), ...reasonAt(3)(v), ...((isoDate(v[4]) ?? '') < hospitalToday() ? ['This date is in the past.|Cette date est passée.' as Bi] : [])],
        submit: async ({ values: v, key }) => {
          await post(`${S}/requests`, { unitCode: v[5], neededBy: isoDate(v[4]), priority: 'ROUTINE', reason: `${v[0]}: ${v[3]}`.slice(0, 500), lines: [{ stockItemId: v[1], quantity: whole(v[2]) }], submit: true }, key);
          return sent('The request is sent to the store.|La demande est envoyée au magasin.');
        },
      },
      'Print what is due': { kind: 'doc', load: async (ctx) => ({ facts: [['Date|Date', showDate(hospitalToday(), ctx.lang)]], lines: (await calendar(-30, await planAhead(90))).filter((r) => !done(r)).map((r) => [join(text(r, 'assetTitle'), text(r, 'locationRef')), showDate(text(r, 'dueAt'), ctx.lang), kind(r, ctx.lang)]) }) },
      'Print maintenance record': { kind: 'doc', load: async (ctx) => ({ lines: (await calendar(-365, 1)).filter(done).map((r) => [showDate(text(r, 'dueAt'), ctx.lang), text(r, 'assetTitle'), kind(r, ctx.lang), '']) }) },
    },
  },
};

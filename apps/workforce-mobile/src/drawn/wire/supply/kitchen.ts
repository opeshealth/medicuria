/** Kitchen and diets (services/nutrition-core): trays, delivery and meal production. A tray leaves only after the diet and allergy check. */
import { currentRequestLanguage } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { codeWords, deliverTray, getTrays, getWorklist, type Page, type Tray, type WorkRow } from '../../../nutrition/api';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, Lang, Option, ScreenMap, Tone, WireRow } from '../types';
import { explain } from '../money/kit';
import { hospitalInstant, hospitalToday, isoDate, join, showDate, showTime } from '../util';
import { say, sent, state, type Words } from './common';

type Awaiting = Pick<Tray, 'id' | 'patientRef' | 'patientLabel' | 'wardCode' | 'bedCode' | 'mealType' | 'dietCategory' | 'texture'>;
type Batch = { id: string; wardCode: string; mealDate: string; mealType: string; status: string; cutoffAt: string; portions: Record<string, number> | null; exceptions: unknown[] | null; version: number };
type BatchLine = { id: string; patientLabel: string | null; bedCode: string | null; dietCategory: string | null; texture: string | null; status: string; holdReason: string | null };

const kget = <T>(path: string, params?: Record<string, string | number | boolean | undefined>) => mx.get<T>('nutrition', `nutrition/${path}`, params);
/** Refusals of the kitchen a person must understand at once, above all the diet and allergy check. */
const REFUSED: Record<string, string> = {
  diet_safety_block: 'STOP: do not give this tray. The diet, allergy or place check stopped it. Tell the dietitian and the nurse.|STOP : ne remettez pas ce plateau. Le contrôle du régime, des allergies ou du lieu l’a bloqué. Prévenez le diététicien et l’infirmier.',
  identity_mismatch: 'STOP: this tray is for another patient. Tell the nurse.|STOP : ce plateau est pour un autre patient. Prévenez l’infirmier.',
  dispatch_must_be_independent: 'Another person must allow the meals to leave.|Une autre personne doit autoriser le départ des repas.',
  meal_not_dispatch_approved: 'These meals may not leave the kitchen yet.|Ces repas ne peuvent pas encore quitter la cuisine.',
  tray_already_issued: 'This tray number or this meal is already used.|Ce numéro de plateau ou ce repas est déjà utilisé.',
  batch_already_planned: 'This meal is already planned for this ward.|Ce repas est déjà prévu pour ce service.',
  batch_empty: 'No meal can be cooked for this ward: a patient needs a diet in force for this meal, and allergies checked recently.|Aucun repas possible pour ce service : il faut un régime en vigueur pour ce repas et des allergies vérifiées récemment.',
  cutoff_passed: 'The closing time has passed.|L’heure de clôture est passée.',
  substitutions_pending: 'A replacement is still waiting for a decision.|Un remplacement attend encore une décision.',
  invalid_transition: 'This was already done. Refresh the list.|C’est déjà fait. Actualisez la liste.',
};
const refused = (e: unknown): never => explain(e, currentRequestLanguage(), REFUSED);
const kpost = (path: string, body: Record<string, unknown>, key: string) => mx.command<Record<string, unknown>>('nutrition', 'POST', `nutrition/${path}`, body, key).catch(refused);
const list = <T>(r: Page<T> | T[]): T[] => (Array.isArray(r) ? r : r.items);

const MEAL: Record<string, Bi> = { BREAKFAST: 'Breakfast|Petit-déjeuner', LUNCH: 'Lunch|Déjeuner', DINNER: 'Supper|Dîner', SNACK: 'Snack|Collation' };
const DIET: Record<string, Bi> = {
  REGULAR: 'Normal diet|Régime normal', DIABETIC: 'Diabetic|Diabétique', RENAL: 'Kidney diet|Régime rénal', CARDIAC: 'Heart diet|Régime cardiaque', LOW_SODIUM: 'Low salt|Peu salé', HIGH_PROTEIN: 'High protein|Riche en protéines', CLEAR_LIQUID: 'Clear liquids|Liquides clairs',
  FULL_LIQUID: 'Liquids|Liquides', PUREED: 'Pureed|Mixé', NIL_BY_MOUTH: 'Nothing by mouth|À jeun',
};
const TEXTURE: Record<string, Bi> = { SOFT_BITE_SIZED: 'soft, small pieces|tendre, petits morceaux', MINCED_MOIST: 'minced|haché', PUREED: 'pureed|mixé', LIQUIDISED: 'liquid|liquide' };
const word = (m: Record<string, Bi>, code: string | null | undefined, lang: Lang) => (code ? say(m[code] ?? 'Ask the ward|Demander au service', lang) : '');
const diet = (r: { dietCategory: string | null; texture: string | null }, lang: Lang) => join(word(DIET, r.dietCategory, lang), r.texture && TEXTURE[r.texture] && r.texture !== r.dietCategory ? say(TEXTURE[r.texture], lang) : '');
const place = (r: { wardCode: string | null; bedCode: string | null }, lang: Lang) => join(r.wardCode, r.bedCode && `${say('Bed|Lit', lang)} ${r.bedCode}`);
const patient = (r: { patientLabel: string | null }, lang: Lang) => r.patientLabel || say('Name not shown|Nom non affiché', lang);
/** Allergies are shown only as the ward recorded them; when unknown, that is said. */
const allergy = (w: WorkRow | undefined, lang: Lang) => {
  // An allergy without a code is read out in the words of the record, before the foods left out.
  const said = w?.allergyWords ?? [];
  const all = [...new Set([...(w?.allergenCodes ?? []), ...(w?.excludedAllergens ?? [])])];
  return said.length || all.length ? [...said, ...all.map((a) => codeWords(a, lang))].join(', ') : say(w?.noKnownAllergies ? 'None known|Aucune connue' : 'Not recorded: ask the ward|Non notée : demander au service', lang);
};
const allergyTone = (w: WorkRow | undefined): Tone => ((w?.allergyWords ?? []).length || (w?.allergenCodes ?? []).length || (w?.excludedAllergens ?? []).length ? 'bad' : w?.noKnownAllergies ? 'plain' : 'warn');
const TRAY: Words = {
  AWAITING: { label: 'To put on a tray|À mettre sur plateau', tone: 'warn' }, LOADED: { label: 'To check|À vérifier', tone: 'warn' }, IN_TRANSIT: { label: 'On its way|En route', tone: 'info' }, DELIVERED: { label: 'Given|Remis', tone: 'ok' }, ACKNOWLEDGED: { label: 'Given|Remis', tone: 'ok' },
  EXCEPTION: { label: 'Problem|Problème', tone: 'bad' }, RETURNED: { label: 'Returned|Retourné', tone: 'plain' },
};
/** The ward's own record of each patient's diet and allergies. Without it the tray is still shown, and the allergy says "ask the ward". */
const careCards = async (): Promise<Map<string, WorkRow>> => new Map((await getWorklist().then((p) => p.items).catch(() => [] as WorkRow[])).map((w) => [w.patientRef, w]));
type Raw = { tray?: Tray; meal?: Awaiting; card?: WorkRow };
const rowOf = (t: Tray, cards: Map<string, WorkRow>, lang: Lang): WireRow => ({
  id: t.id, title: patient(t, lang), sub: join(place(t, lang), word(MEAL, t.mealType, lang)), raw: { tray: t, card: cards.get(t.patientRef) } satisfies Raw, status: state(TRAY, t.status),
  facts: [['Diet|Régime', diet(t, lang)], ['Allergy|Allergie', allergy(cards.get(t.patientRef), lang), allergyTone(cards.get(t.patientRef))], ['Tray|Plateau', t.trayCode]],
});
const trays = async (statuses: string[], ctx: Ctx, waiting = false): Promise<WireRow[]> => {
  const [cards, meals, ...pages] = await Promise.all([careCards(), waiting ? kget<Page<Awaiting> | Awaiting[]>('trays/awaiting') : Promise.resolve([] as Awaiting[]), ...statuses.map((s) => getTrays(s))]);
  return [...list(meals).map((m): WireRow => ({
    id: `m-${m.id}`, title: patient(m, ctx.lang), sub: join(place(m, ctx.lang), word(MEAL, m.mealType, ctx.lang)), raw: { meal: m, card: cards.get(m.patientRef) } satisfies Raw, status: state(TRAY, 'AWAITING'),
    facts: [['Diet|Régime', diet(m, ctx.lang)], ['Allergy|Allergie', allergy(cards.get(m.patientRef), ctx.lang), allergyTone(cards.get(m.patientRef))]],
  })), ...pages.flatMap((p) => p.items).map((t) => rowOf(t, cards, ctx.lang))];
};
const raw = (row: WireRow | null) => (row?.raw ?? {}) as Raw;
const at = (...st: string[]) => (row: WireRow) => st.includes(raw(row).tray?.status ?? '');
const YES_NO: Bi[] = ['Yes|Oui', 'No|Non'];
const STOP_TRAY: Bi = 'Do not send this tray. Prepare it again, or report the problem.|N’envoyez pas ce plateau. Refaites-le ou signalez le problème.';
const send = async (t: Tray, key: string) => { await kpost(`trays/${seg(t.id)}/dispatch`, { expectedVersion: t.version }, key); return sent('The tray can go to the ward.|Le plateau peut partir vers le service.'); };

/** Given only when the person has compared name and bed; the server then holds the tray against its own patient. */
const give = (l: Bi): FormWire => ({
  fields: [{ l, ty: 'select', req: true, o: YES_NO }], note: 'Ask the patient’s name and look at the bed before you answer.|Demandez le nom du patient et regardez le lit avant de répondre.',
  check: (v) => (v[0] === 'No' ? ['Do not give this tray. Check with the nurse.|Ne remettez pas ce plateau. Vérifiez avec l’infirmier.'] : []),
  submit: async ({ values: v, row, key }) => {
    const t = raw(row).tray!;
    if (v[0] !== 'Yes') throw new Error('identity not confirmed');
    await deliverTray(t, t.patientRef, 'DUAL_VERBAL', key).catch(refused);
    return sent('Given to the patient.|Remis au patient.');
  },
});
const dietSheet: DocWire = {
  kind: 'doc', load: async (ctx, row) => {
    const r = raw(row), t = r.tray ?? r.meal!;
    return {
      number: r.tray?.trayCode, facts: [['Patient|Patient', patient(t, ctx.lang)], ['Place|Emplacement', place(t, ctx.lang)], ['Meal|Repas', word(MEAL, t.mealType, ctx.lang)], ['Diet|Régime', diet(t, ctx.lang)], ['Allergy|Allergie', allergy(r.card, ctx.lang)],
        ['Instructions|Consignes', r.card?.specialInstructions]],
    };
  },
};
const PROBLEM: Record<string, Bi> = { DIET_MISMATCH: 'Wrong diet|Mauvais régime', REFUSED: 'Not eaten|Non mangé', MISSING_TRAY: 'Tray missing|Plateau manquant', LATE: 'Late or cold|En retard ou froid', ALLERGEN_RISK: 'Allergy risk|Risque d’allergie', OTHER: 'Patient away or other|Patient absent ou autre' };
const SERIOUS: Record<string, Bi> = { LOW: 'Small|Mineur', MEDIUM: 'Medium|Moyen', HIGH: 'Serious|Grave', CRITICAL: 'Danger for the patient|Danger pour le patient' };
const code = (m: Record<string, Bi>, english: string) => Object.keys(m).find((k) => m[k].split('|')[0] === english) ?? '';
const problem = (withTray: boolean): FormWire => {
  const i = withTray ? 1 : 0;
  return {
    fields: [...(withTray ? [{ l: 'Ward and bed|Service et lit' as Bi, ty: 'select' as const, req: true, options: trayOptions(['LOADED', 'IN_TRANSIT', 'DELIVERED']) }] : []), { l: 'Problem|Problème', ty: 'select', req: true, o: Object.values(PROBLEM) },
      { l: 'How serious|Gravité', ty: 'select', req: true, o: Object.values(SERIOUS) }, { l: 'Note|Note', ty: 'textarea', req: true }],
    check: (v) => ((v[i + 2] ?? '').length > 500 ? ['The note is too long: 500 letters at most.|La note est trop longue : 500 lettres au plus.'] : []),
    submit: async ({ values: v, row, key }) => {
      const t = withTray ? trayFrom(v[0]) : { id: raw(row).tray!.id, version: raw(row).tray!.version };
      await kpost(`trays/${seg(t.id)}/exceptions`, { expectedVersion: t.version, incidentType: code(PROBLEM, v[i]), severity: code(SERIOUS, v[i + 1]), description: v[i + 2] }, key);
      return sent('Reported.|Signalé.');
    },
  };
};
/** The tray's version travels with the choice, so a retry sends the same command. */
const trayFrom = (v: string) => { const [id = '', version = '0'] = v.split('|'); return { id, version: Number(version) }; };
function trayOptions(statuses: string[]) {
  return async (ctx: Ctx): Promise<Option[]> => (await Promise.all(statuses.map((s) => getTrays(s)))).flatMap((p) => p.items).map((t) => ({ value: `${t.id}|${t.version}`, label: join(place(t, ctx.lang), patient(t, ctx.lang), diet(t, ctx.lang), t.trayCode) }));
}

const BATCH: Words = {
  DRAFT: { label: 'List open|Liste ouverte', tone: 'warn' }, RELEASED: { label: 'In the kitchen|En cuisine', tone: 'info' }, PREPARED: { label: 'Cooked|Prêt', tone: 'info' }, DISPATCH_APPROVED: { label: 'May leave|Peut partir', tone: 'ok' }, CANCELLED: { label: 'Cancelled|Annulé', tone: 'plain' },
};
const batches = async () => list(await kget<Page<Batch> | Batch[]>('batches', { size: 100 }));
/** The kitchen service counts per diet and texture, and keeps the whole under TOTAL (Domain.portions). */
const portions = (b: Batch) => b.portions?.TOTAL ?? 0;
const batchTitle = (b: Batch, lang: Lang) => join(word(MEAL, b.mealType, lang), b.wardCode);
const batchOf = (row: WireRow | null) => row!.raw as Batch;
const stage = (from: string[], path: string, message: Bi, note?: Bi): FormWire & { when: (row: WireRow) => boolean } => ({
  when: (row) => from.includes(batchOf(row).status), fields: [], note, submit: async ({ row, key }) => { const b = batchOf(row); await kpost(`batches/${seg(b.id)}/${path}`, { expectedVersion: b.version }, key); return sent(message); },
});
const todays = async () => { const today = hospitalToday(); return (await batches()).filter((b) => b.mealDate.slice(0, 10) === today && b.status !== 'CANCELLED'); };
const linesOf = async (b: Batch) => (await kget<{ lines: BatchLine[] }>(`batches/${seg(b.id)}`)).lines.filter((l) => l.status !== 'CANCELLED');
const production = async (some: Batch[], lang: Lang): Promise<string[][]> => {
  const n = new Map<string, number>();
  for (const l of (await Promise.all(some.map(linesOf))).flat()) if (!l.holdReason) { const d = diet(l, lang) || say('Not recorded|Non noté', lang); n.set(d, (n.get(d) ?? 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1]).map(([d, c]) => [d, String(c)]);
};
const labels = async (some: Batch[], lang: Lang): Promise<string[][]> => {
  const [lines, cards] = await Promise.all([Promise.all(some.map(async (b) => (await linesOf(b)).map((l) => ({ l, b })))), getWorklist().then((p) => p.items).catch(() => [] as WorkRow[])]);
  // A line names its patient and bed but not the patient's record: the allergy is printed only when exactly one card has both.
  return lines.flat().filter(({ l }) => !l.holdReason).map(({ l, b }) => { const c = cards.filter((x) => x.patientLabel && x.patientLabel === l.patientLabel && x.bedCode === l.bedCode && x.wardCode === b.wardCode); return [join(b.wardCode, l.bedCode), patient(l, lang), diet(l, lang), allergy(c.length === 1 ? c[0] : undefined, lang)]; });
};
const MEAL_CHOICE: Bi[] = [MEAL.BREAKFAST, MEAL.LUNCH, MEAL.DINNER, MEAL.SNACK];

export const KITCHEN: ScreenMap = {
  'w-kitchen-trays': {
    list: { load: (ctx) => trays(['LOADED', 'IN_TRANSIT'], ctx, true), empty: 'No tray is waiting in the kitchen.|Aucun plateau n’attend en cuisine.' },
    rowActions: {
      'Diet sheet and tray label': dietSheet,
      'Put on a tray|Mettre sur un plateau': {
        when: (row) => !!raw(row).meal, fields: [{ l: 'Tray number|Numéro de plateau', ty: 'text', req: true, hint: 'The number written on the tray.|Le numéro écrit sur le plateau.' }],
        check: (v) => (/^[A-Z0-9_-]{3,40}$/.test((v[0] ?? '').toUpperCase()) ? [] : ['Write 3 to 40 letters, figures or dashes.|Écrivez 3 à 40 lettres, chiffres ou tirets.']),
        submit: async ({ values: v, row, key }) => { await kpost('trays', { mealServiceId: raw(row).meal!.id, trayCode: v[0].toUpperCase() }, key); return sent('The meal is on its tray. Check it before it leaves.|Le repas est sur son plateau. Vérifiez-le avant le départ.'); },
      },
      'Mark ready': { when: at('LOADED'), check: (v) => (v[0] === 'No' || v[1] === 'No' ? [STOP_TRAY] : []), submit: async ({ values: v, row, key }) => { if (v[0] !== 'Yes' || v[1] !== 'Yes') throw new Error('not checked'); return send(raw(row).tray!, key); } },
      'Give to the patient': { ...give('Name and bed match the tray card|Nom et lit conformes à la fiche'), when: at('IN_TRANSIT') },
      'Scan the wristband|Scanner le bracelet': { kind: 'open', when: at('IN_TRANSIT'), href: () => '/(staff)/kitchen' },
      'Report a problem|Signaler un problème': { ...problem(false), when: at('LOADED', 'IN_TRANSIT') },
    },
  },
  'w-meal-delivery': {
    list: { load: (ctx) => trays(['IN_TRANSIT', 'DELIVERED', 'ACKNOWLEDGED', 'EXCEPTION'], ctx), empty: 'No tray is on its way.|Aucun plateau n’est en route.' },
    rowActions: {
      'Diet sheet and tray label': dietSheet, 'Mark delivered': { ...give('This tray is given to the patient named on it: name and bed match|Ce plateau est remis au patient indiqué : nom et lit conformes'), when: at('IN_TRANSIT') },
      'Report a problem|Signaler un problème': { ...problem(false), when: at('IN_TRANSIT', 'DELIVERED') },
      // The service takes a tray back when it was not given, has a problem, or after the meal, confirmed or not (Domain.TrayStatus).
      'Tray is back|Plateau de retour': { when: at('IN_TRANSIT', 'EXCEPTION', 'DELIVERED', 'ACKNOWLEDGED'), fields: [], submit: async ({ row, key }) => { const t = raw(row).tray!; await kpost(`trays/${seg(t.id)}/return`, { expectedVersion: t.version }, key); return sent('The tray is back in the kitchen.|Le plateau est de retour en cuisine.'); } },
    },
  },
  'w-kit-production': {
    list: {
      load: async (ctx) => (await batches()).map((b) => ({
        id: b.id, title: batchTitle(b, ctx.lang), sub: join(showDate(b.mealDate, ctx.lang), say(`${portions(b)} portions|${portions(b)} portions`, ctx.lang)), raw: b, status: state(BATCH, b.status),
        facts: [['List closes at|Liste close à', showTime(b.cutoffAt, ctx.lang)], ['Portions|Portions', portions(b)], ['Problems|Problèmes', b.exceptions?.length || null]],
      })), empty: 'No meal is planned.|Aucun repas n’est prévu.',
    },
    actions: {
      'Plan a meal': {
        // The closing time the hospital proposes: its number of hours from now (meal_cutoff_hours), as on the computer. Nothing when that is tomorrow.
        initial: async () => {
          const rules = await kget<{ settings?: { key: string; value: unknown }[] }>('facility-settings').then((r) => r.settings ?? [], () => []);
          const hours = rules.find((x) => x.key === 'meal_cutoff_hours')?.value, at = typeof hours === 'number' ? new Date(Date.now() + hours * 3600000).toISOString() : '';
          return at && hospitalToday(new Date(at)) === hospitalToday() ? { 2: showTime(at, 'en') } : {};
        },
        fields: [
          { l: 'Meal|Repas', ty: 'select', req: true, o: MEAL_CHOICE }, { l: 'Date|Date', ty: 'date', req: true }, { l: 'List closes at|Liste close à', ty: 'time', req: true },
          { l: 'Ward|Service', ty: 'select', req: true, options: async () => [...new Set((await getWorklist()).items.map((w) => w.wardCode).filter((w): w is string => !!w))].sort().map((w) => ({ value: w, label: w })) },
        ],
        note: 'The portions are counted from the diet orders of the ward.|Les portions sont comptées d’après les régimes prescrits du service.',
        check: (v) => { const t = hospitalInstant(v[1], v[2]); return !t || Date.parse(t) <= Date.now() ? ['The closing time must still be ahead.|L’heure de clôture doit être à venir.'] : []; },
        submit: async ({ values: v, key }) => {
          await kpost('batches', { wardCode: v[3], mealDate: isoDate(v[1]), mealType: code(MEAL, v[0]), cutoffAt: hospitalInstant(v[1], v[2]) }, key);
          return sent('The meal is planned.|Le repas est prévu.');
        },
      },
      'Check a tray': {
        fields: [{ l: 'Tray number|Numéro de plateau', ty: 'select', req: true, options: trayOptions(['LOADED']) }, { l: 'Matches the diet order|Conforme au régime', ty: 'select', req: true, o: YES_NO }, { l: 'No allergen on the tray|Aucun allergène', ty: 'select', req: true, o: YES_NO }],
        note: 'Compare the name on the tray with the one shown here.|Comparez le nom sur le plateau avec celui affiché ici.', check: (v) => (v[1] === 'No' || v[2] === 'No' ? [STOP_TRAY] : []),
        submit: async ({ values: v, key }) => { if (v[1] !== 'Yes' || v[2] !== 'Yes') throw new Error('not checked'); return send(trayFrom(v[0]) as Tray, key); },
      },
      'Close the list': {
        fields: [{ l: 'Meal|Repas', ty: 'select', req: true, options: async (ctx) => (await batches()).filter((b) => b.status === 'DRAFT').map((b) => ({ value: `${b.id}|${b.version}`, label: join(batchTitle(b, ctx.lang), showDate(b.mealDate, ctx.lang), say(`${portions(b)} portions|${portions(b)} portions`, ctx.lang)) })) }],
        note: 'The list then goes to the kitchen.|La liste part alors en cuisine.',
        submit: async ({ values: v, key }) => { const b = trayFrom(v[0]); await kpost(`batches/${seg(b.id)}/release`, { expectedVersion: b.version }, key); return sent('The list is closed and in the kitchen.|La liste est close et en cuisine.'); },
      },
      'Report a tray problem': problem(true),
      'Print production list': { kind: 'doc', load: async (ctx) => { const b = await todays(), lines = await production(b, ctx.lang); return { facts: [['Date|Date', showDate(hospitalToday(), ctx.lang)]], lines, totals: [['Portions|Portions', String(lines.reduce((n, l) => n + Number(l[1]), 0))]] }; } },
      'Print tray labels': { kind: 'doc', load: async (ctx) => ({ lines: await labels(await todays(), ctx.lang) }) },
    },
    rowActions: {
      'Close the list|Clore la liste': stage(['DRAFT'], 'release', 'The list is closed and in the kitchen.|La liste est close et en cuisine.'), 'Meals are cooked|Repas prêts': stage(['RELEASED'], 'prepared', 'Marked as cooked.|Noté comme prêt.'),
      'Allow to leave|Autoriser le départ': stage(['PREPARED'], 'dispatch-approval', 'The meals may leave the kitchen.|Les repas peuvent quitter la cuisine.', 'Another person than the one who cooked decides.|Une autre personne que celle qui a cuisiné décide.'),
      'Cancel this meal|Annuler ce repas': stage(['DRAFT', 'RELEASED'], 'cancel', 'Cancelled.|Annulé.'),
    },
  },
};

/** The records office: corrections, duplicates and merges (clinical-core patient registry), and the document archive (operations M31). */
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, ScreenWire, Tone, Values, WireField, WireRow } from '../types';
import { recentPatients, registrySearch, type Found } from '../shared/registry';
import { hospitalToday, isoDate, join, num, serviceCode, showDate, showDateTime, showSex } from '../util';
import { missing, nameOf, noOf, once, patientCard, patientPath, people, pick, plain, recordByNumber, recordNo, refuse, RIGHT, statusOf, words, type Person } from './common';
import { mergeRegister, printCopy } from './papers';

/* ---- corrections ---- */
type Patient = Person & { revision: number; birthInformation: string; language: string };
const REASON: Record<string, string> = { Name: 'NAME_CORRECTION', 'Date of birth': 'DOB_CORRECTION', Sex: 'SEX_CORRECTION' };
const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toLowerCase();
const correctForm = (verified: boolean): FormWire => ({
  needs: verified ? ['patient:correct+patient:search+patient:read'] : ['patient:update+patient:search+patient:read'],
  fields: [
    { l: 'Patient: record number|Patient : numéro de dossier', ty: 'text', req: true },
    { l: 'What is wrong|Champ erroné', ty: 'select', req: true, o: ['Name|Nom', 'Date of birth|Date de naissance', 'Sex|Sexe'] },
    { l: 'Wrong value, as written in the record|Valeur erronée, comme dans le dossier', ty: 'text', req: true, hint: 'It is compared with the record, so the wrong patient is never changed.|Elle est comparée au dossier, pour ne jamais modifier le mauvais patient.' },
    { l: 'Correct full name|Nom complet correct', ty: 'text', req: true, when: (v) => v[1] === 'Name' },
    { l: 'Correct date of birth|Date de naissance correcte', ty: 'date', req: true, when: (v) => v[1] === 'Date of birth' },
    { l: 'Correct sex|Sexe correct', ty: 'select', req: true, o: ['Female|Féminin', 'Male|Masculin'], when: (v) => v[1] === 'Sex' },
    { l: 'Proof seen|Justificatif vu', ty: 'select', req: true, o: ['Identity card|Carte d’identité', 'Birth certificate|Acte de naissance', 'Passport|Passeport'], hint: 'Look at the proof before you answer. The hospital’s system does not keep which one it was.|Regardez le justificatif avant de répondre. Le système de l’hôpital ne garde pas lequel.' },
  ],
  note: 'The correction changes the record as soon as it is sent. The old value stays in the record’s history.|La correction modifie le dossier dès l’envoi. L’ancienne valeur reste dans l’historique du dossier.',
  check: (v) => (v[1] === 'Date of birth' && (isoDate(v[4] ?? '') ?? '') > hospitalToday() ? ['The date of birth is in the future.|La date de naissance est dans le futur.'] : []),
  async submit({ values: v, key, ctx }) {
    const p = await once(`${key}:${v[0]}`, async () => mx.get<Patient>('clinical', patientPath(await recordByNumber(ctx, v[0]))));
    const wrong = v[2].trim(), now = v[1] === 'Name' ? p.legalName ?? '' : v[1] === 'Sex' ? p.administrativeSex ?? '' : p.dateOfBirth ?? (p.estimatedAgeYears != null ? String(p.estimatedAgeYears) : '');
    const matches = v[1] === 'Name' ? fold(now) === fold(wrong) : v[1] === 'Sex' ? [showSex(now, 'en'), showSex(now, 'fr')].some((x) => fold(x) === fold(wrong)) : p.dateOfBirth ? isoDate(wrong) === p.dateOfBirth : now === '' || num(wrong) === Number(now);
    if (!matches) throw refuse(ctx, 'The record does not hold this value. Check the record number and what is written in it.', 'Le dossier ne contient pas cette valeur. Vérifiez le numéro de dossier et ce qui y est écrit.');
    const dob = v[1] === 'Date of birth' ? isoDate(v[4]) : p.dateOfBirth, sex = v[1] === 'Sex' ? (v[5] === 'Male' ? 'male' : 'female') : p.administrativeSex;
    await mx.command('clinical', 'POST', patientPath(p.patientId, '/demographics'), {
      commandId: key, expectedRevision: p.revision, correction: verified, reasonCode: REASON[v[1]], legalName: v[1] === 'Name' ? v[3].replace(/\s+/g, ' ').trim() : p.legalName,
      ...(dob ? { dateOfBirth: dob } : p.estimatedAgeYears != null ? { estimatedAgeYears: p.estimatedAgeYears } : {}), birthInformation: dob ? 'KNOWN' : p.birthInformation, language: p.language, ...(sex ? { administrativeSex: sex } : {}),
    }, key).catch((e: unknown) => {
      if (!verified && serviceCode(e) === 'verified_requires_correction') throw refuse(ctx, 'The identity on this record is already verified, so only a person allowed to correct verified records can change it.', 'L’identité de ce dossier est déjà vérifiée : seule une personne autorisée à corriger les dossiers vérifiés peut la modifier.');
      return plain(ctx)(e);
    });
    const no = recordNo(p.patientId, p.patientNumber);
    return { kind: 'sent', message: `Record ${no} corrected.|Dossier ${no} corrigé.` };
  },
});
/** Reception corrects what was typed wrong until the identity is verified. */
export const correctDetails: FormWire = { ...correctForm(false), title: 'Correct details|Corriger les données', submitLabel: 'Correct details|Corriger les données' };
const noRequests = 'Corrections are made at once by the person allowed to correct, so there is no list of requests to approve.|Les corrections sont faites tout de suite par la personne autorisée : il n’y a donc pas de liste de demandes à approuver.' as const;
export const corrections: ScreenWire = {
  needs: ['patient:correct'], noList: noRequests, actions: { 'New correction request': correctForm(true) },
  rowActions: { Approve: missing(noRequests), Reject: missing(noRequests), 'Record correction notice': missing('Open the patient under “Patients”, then “Record correction notice”.|Ouvrez le patient dans « Patients », puis « Avis de correction du dossier ».') },
};

/* ---- duplicates and merges ---- */
type Pair = { firstPatientId: string; secondPatientId: string; basis: string };
type Merge = { requestId: string; sourcePatientId: string; targetPatientId: string; evidenceRef: string; requestedAt: string; openWork?: Record<string, number> | null };
type Raw = { kind: 'pair'; pair: Pair } | { kind: 'merge'; merge: Merge };
const raw = (r: WireRow | null) => r!.raw as Raw;
const PROOF: Record<string, [string, Bi]> = {
  'National identity card': ['NATIONAL_ID', 'National identity card|Carte nationale d’identité'], Passport: ['PASSPORT', 'Passport|Passeport'], 'Birth certificate': ['BIRTH_CERTIFICATE', 'Birth certificate|Acte de naissance'],
  'Driving licence': ['DRIVING_LICENCE', 'Driving licence|Permis de conduire'], 'Signed identity declaration': ['SIGNED_DECLARATION', 'Signed identity declaration|Déclaration d’identité signée'],
};
const proofWords = (ref: string, ctx: Ctx) => { const [kind, ...no] = ref.split(':'), hit = Object.values(PROOF).find(([c]) => c === kind); return hit ? `${pick(ctx, hit[1].split('|')[0], hit[1].split('|')[1])} ${no.join(':')}` : ref; };
const proofFields: WireField[] = [
  { l: 'Proof seen: why they are the same person|Justificatif vu : pourquoi c’est la même personne', ty: 'select', req: true, o: Object.values(PROOF).map(([, l]) => l) },
  { l: 'Number on the proof|Numéro du justificatif', ty: 'text', req: true },
];
const evidence = (ctx: Ctx, kind: string, number: string) => {
  const no = number.trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9._/-]/g, '').slice(0, 160), ref = `${PROOF[kind][0]}:${no}`;
  if (!no || ref.length < 8) throw refuse(ctx, 'Type the number written on the proof.', 'Saisissez le numéro écrit sur le justificatif.');
  return ref;
};
const askMerge = async (ctx: Ctx, keep: string, duplicate: string, evidenceRef: string, key: string) => {
  await mx.command('clinical', 'POST', 'clinical/patients/merge-requests', { commandId: key, sourcePatientId: duplicate, targetPatientId: keep, evidenceRef }, key).catch(plain(ctx));
  return { kind: 'sent' as const, message: 'Merge requested. The records office decides it.|Fusion demandée. Le bureau des dossiers décide.' as Bi };
};
/** Pairs and requests are two rights: the person sees the part they may see, and a refusal only when both are refused. */
async function readBoth() {
  const [a, b] = await Promise.allSettled([mx.get<{ pairs?: Pair[] }>('clinical', 'clinical/patients/duplicate-pairs'), mx.get<{ merges?: Merge[] }>('clinical', 'clinical/patients/merge-queue')]);
  for (const x of [a, b]) if (x.status === 'rejected' && statusOf(x.reason) !== 403) throw x.reason;
  if (a.status === 'rejected' && b.status === 'rejected') throw b.reason;
  return { pairs: (a.status === 'fulfilled' && a.value.pairs) || [], merges: (b.status === 'fulfilled' && b.value.merges) || [] };
}
/** Records that may belong to the same patient. */
async function loadDuplicates(ctx: Ctx): Promise<WireRow[]> {
  const { pairs, merges } = await readBoth(), shownPairs = pairs.slice(0, 60);
  const names = await people([...merges.slice(0, 30).flatMap((m) => [m.sourcePatientId, m.targetPatientId]), ...shownPairs.flatMap((p) => [p.firstPatientId, p.secondPatientId])]);
  const line = (id: string) => { const p = names.get(id); return join(nameOf(names, id, ctx), p && showDate(p.dateOfBirth, ctx.lang), p && showSex(p.administrativeSex, ctx.lang), noOf(names, id)); };
  return [
    ...merges.map((m): WireRow => ({
      id: m.requestId, title: nameOf(names, m.targetPatientId, ctx), sub: `${noOf(names, m.targetPatientId)} ← ${noOf(names, m.sourcePatientId)}`, status: { label: 'Merge to decide|Fusion à décider', tone: 'warn' },
      facts: [['Record kept|Dossier conservé', line(m.targetPatientId)], ['Record closed|Dossier fermé', line(m.sourcePatientId)], ['Proof|Justificatif', proofWords(m.evidenceRef, ctx)], ['Asked on|Demandé le', showDateTime(m.requestedAt, ctx.lang)],
        ['Work still open on the record to close|Travail encore ouvert sur le dossier à fermer', openCount(m) || null]],
      raw: { kind: 'merge', merge: m } satisfies Raw,
    })),
    ...shownPairs.map((p): WireRow => ({
      id: `${p.firstPatientId}:${p.secondPatientId}`, title: nameOf(names, p.firstPatientId, ctx), sub: `${noOf(names, p.firstPatientId)} · ${noOf(names, p.secondPatientId)}`, status: { label: 'Possible duplicate|Doublon possible', tone: 'info' },
      facts: [['First record|Premier dossier', line(p.firstPatientId)], ['Second record|Second dossier', line(p.secondPatientId)], ['Why it is shown|Pourquoi il apparaît', BASIS[p.basis] ? pick(ctx, BASIS[p.basis].split('|')[0], BASIS[p.basis].split('|')[1]) : words(p.basis)]],
      raw: { kind: 'pair', pair: p } satisfies Raw,
    })),
  ];
}
const BASIS: Record<string, Bi> = { KEYED_NAME_DOB_MATCH: 'Same name and date of birth|Même nom et même date de naissance' };
const openCount = (m: Merge) => Object.values(m.openWork ?? {}).reduce((a, b) => a + Number(b), 0);
const isMerge = (r: WireRow) => raw(r).kind === 'merge', isPair = (r: WireRow) => raw(r).kind === 'pair';
const decide = async (ctx: Ctx, row: WireRow | null, approve: boolean, reasonCode: string, seen: boolean, key: string) => {
  const { merge: m } = raw(row) as { merge: Merge };
  await mx.command('clinical', 'POST', `clinical/patients/merge-requests/${seg(m.requestId)}/decision`, { commandId: key, approve, reasonCode, ...(approve && seen && m.openWork ? { openWorkSeen: true } : {}) }, key).catch(plain(ctx)); // an older service lists no open work and refuses the word
};
const NOT: Record<string, string> = { 'Not the same person': 'NOT_SAME_PERSON', 'Proof not sufficient': 'INSUFFICIENT_EVIDENCE', 'Wrong record chosen': 'WRONG_RECORD_SELECTED' };
const PAIRS = ['patient:identity-review', 'patient:merge-decide'] as const, ASK = ['patient:merge-request'] as const, DECIDE = ['patient:merge-decide'] as const;
const notice: DocWire = {
  needs: PAIRS,
  kind: 'doc',
  load: async (ctx, row) => ({ facts: row!.facts, text: [pick(ctx, isMerge(row!) ? 'This merge is not decided yet.' : 'These two records may belong to the same person. Nothing is changed yet.', isMerge(row!) ? 'Cette fusion n’est pas encore décidée.' : 'Ces deux dossiers appartiennent peut-être à la même personne. Rien n’est encore modifié.')] }),
};
export const duplicates: ScreenWire = {
  needs: PAIRS,
  list: { load: loadDuplicates, empty: 'No possible duplicate and no merge to decide.|Aucun doublon possible et aucune fusion à décider.' },
  rowActions: {
    'Record correction notice': notice,
    'Send for merge': {
      needs: ASK, when: isPair,
      fields: [{ l: 'Record to keep|Dossier à conserver', ty: 'select', req: true, options: async (ctx, row) => {
        const { pair: p } = raw(row) as { pair: Pair }, ids = [p.firstPatientId, p.secondPatientId], names = await people(ids);
        return ids.map((id) => ({ value: id, label: join(noOf(names, id), names.get(id)?.legalName, showDate(names.get(id)?.dateOfBirth, ctx.lang)) }));
      } }, ...proofFields],
      submit: async ({ values: v, row, key, ctx }) => { const { pair: p } = raw(row) as { pair: Pair }; return askMerge(ctx, v[0], v[0] === p.firstPatientId ? p.secondPatientId : p.firstPatientId, evidence(ctx, v[1], v[2]), key); },
    },
    'Not the same person': {
      needs: DECIDE, when: isMerge, note: 'This refuses the merge. Both records stay as they are.|Ceci refuse la fusion. Les deux dossiers restent tels quels.',
      fields: [{ l: 'Why|Motif', ty: 'select', req: true, o: ['Not the same person|Pas la même personne', 'Proof not sufficient|Preuve insuffisante', 'Wrong record chosen|Mauvais dossier choisi'] }],
      async submit({ values: v, row, key, ctx }) { await decide(ctx, row, false, NOT[v[0]], false, key); return { kind: 'sent', message: 'Merge refused. Both records stay open.|Fusion refusée. Les deux dossiers restent ouverts.' }; },
    },
    'Approve the merge': {
      needs: DECIDE, when: isMerge,
      fields: [
        { l: 'I compared name, birth date, sex and history|J’ai comparé nom, naissance, sexe et historique', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] },
        { l: 'I have seen the work still open on the record to close|J’ai vu le travail encore ouvert sur le dossier à fermer', ty: 'checkbox', hint: 'Needed only when the record shows open work.|Nécessaire seulement si le dossier montre du travail ouvert.' },
      ],
      check: (v, _c, row) => [
        ...(v[0] === 'No' ? ['Compare both records before you approve.|Comparez les deux dossiers avant d’approuver.' as Bi] : []),
        ...(row && openCount((raw(row) as { merge: Merge }).merge) && v[1] !== 'yes' ? ['Look at the open work on the record to close, then tick the box.|Regardez le travail ouvert sur le dossier à fermer, puis cochez la case.' as Bi] : []),
      ],
      async submit({ values: v, row, key, ctx }) { await decide(ctx, row, true, 'SAME_PERSON_CONFIRMED', v[1] === 'yes', key); return { kind: 'sent', message: 'Merge approved. One record remains.|Fusion approuvée. Il reste un seul dossier.' }; },
    },
  },
};
const chosen = (ctx: Ctx, p: Found) => ({ value: p.patientId.toLowerCase(), label: join(recordNo(p.patientId, p.patientNumber), p.legalName, showDate(p.dateOfBirth, ctx.lang), p.administrativeSex && showSex(p.administrativeSex, ctx.lang)) });
/** Both records are looked up and chosen, so no code is typed (the administrator's page app/(staff)/admin-patients.tsx). The label begins with the record number: duplicates bear the same name. */
const pickRecord = (l: Bi): WireField => ({ l, ty: 'select', req: true, options: async (ctx) => (await recentPatients()).map((p) => chosen(ctx, p)), find: async (ctx, text) => (await registrySearch(ctx, text)).map((p) => chosen(ctx, p)) });
export const mergeByChoice: FormWire = {
  needs: ['patient:merge-request+patient:search'],
  note: 'One person registered twice? Choose both records. The records office decides; nothing is merged until then.|Une personne enregistrée deux fois ? Choisissez les deux dossiers. Le bureau des dossiers décide ; rien n’est fusionné avant.',
  fields: [pickRecord('Record to keep|Dossier à conserver'), pickRecord('Duplicate record|Dossier en double'), ...proofFields],
  check: (v) => (v[0] === v[1] ? ['Choose two different records.|Choisissez deux dossiers différents.'] : []),
  submit: ({ values: v, key, ctx }) => askMerge(ctx, v[0], v[1], evidence(ctx, v[2], v[3]), key),
};
export const requestMerge: ScreenWire = {
  needs: ASK,
  noList: 'Requests waiting for a decision are in Duplicate records.|Les demandes en attente de décision sont dans Doublons.',
  actions: {
    'Request merge': {
      needs: ['patient:merge-request+patient:search'],
      fields: [{ l: 'Record to keep: record number|Dossier à conserver : numéro de dossier', ty: 'text', req: true }, { l: 'Duplicate record: record number|Dossier en double : numéro de dossier', ty: 'text', req: true }, ...proofFields],
      note: 'Both record numbers must be right: the duplicate is closed when the merge is approved.|Les deux numéros doivent être exacts : le doublon est fermé quand la fusion est approuvée.',
      check: (v: Values) => (fold(v[0] ?? '').replace(/[\s-]/g, '') === fold(v[1] ?? '').replace(/[\s-]/g, '') ? ['Give two different records.|Donnez deux dossiers différents.'] : []),
      async submit({ values: v, key, ctx }) {
        const ref = evidence(ctx, v[2], v[3]);
        const [keep, dup] = await once(`${key}:${v[0]}:${v[1]}`, () => Promise.all([recordByNumber(ctx, v[0]), recordByNumber(ctx, v[1])]));
        if (keep === dup) throw refuse(ctx, 'Both numbers are the same record. Give two different records.', 'Les deux numéros sont le même dossier. Donnez deux dossiers différents.');
        const names = await people([keep, dup]), r = await askMerge(ctx, keep, dup, ref, key), line = (id: string) => join(names.get(id)?.legalName, noOf(names, id)).replace(' · ', ' '), who = `${line(dup)} → ${line(keep)}`;
        return { ...r, message: `Merge requested: ${who}. The records office decides it.|Fusion demandée : ${who}. Le bureau des dossiers décide.` };
      },
    },
  },
};

/* ---- documents ---- */
type Doc = { itemId: string; title: string | null; status: string; documentVersion: number | null; signedAt: string | null; printCount: number; lastPrintedAt: string | null; language: string | null; patientRef?: string | null };
const DOC: Record<string, { label: Bi; tone: Tone; tag: string }> = {
  DOCUMENT_DRAFT: { label: 'To sign|À signer', tone: 'warn', tag: 'To sign' }, DOCUMENT_SIGNED: { label: 'Signed|Signé', tone: 'ok', tag: 'Filed' }, DOCUMENT_AMENDED: { label: 'Amended|Modifié', tone: 'info', tag: 'Filed' },
};
export async function loadDocuments(ctx: Ctx, status?: string): Promise<WireRow[]> {
  const docs = await mx.get<Doc[]>('operations', 'operations/M31/documents', { limit: 100, status });
  const names = await people(docs.map((d) => d.patientRef));
  return docs.map((d) => ({
    id: d.itemId, title: d.title || pick(ctx, 'Document without a title', 'Document sans titre'), sub: join(nameOf(names, d.patientRef, ctx), showDate(d.signedAt, ctx.lang)), status: DOC[d.status] && { label: DOC[d.status].label, tone: DOC[d.status].tone }, tags: DOC[d.status] ? [DOC[d.status].tag] : [],
    facts: [['Patient|Patient', nameOf(names, d.patientRef, ctx)], ['Signed on|Signé le', showDateTime(d.signedAt, ctx.lang)], ['Version|Version', d.documentVersion], ['Copies printed|Copies imprimées', d.printCount || null], ['Last printed|Dernière impression', showDateTime(d.lastPrintedAt, ctx.lang)]],
    raw: { ...d, patientId: d.patientRef ?? null },
  }));
}
export const recordDocuments: ScreenWire = {
  needs: RIGHT.documents,
  list: { noTabs: ['To file'], load: (ctx) => loadDocuments(ctx), empty: 'No document in the archive.|Aucun document dans les archives.' },
  actions: {
    'File a document': missing('The hospital’s system cannot take a scanned document from a phone yet. Keep the paper in the patient’s paper file.|Le système de l’hôpital ne peut pas encore recevoir un document numérisé depuis un téléphone. Gardez le papier dans le dossier papier du patient.'),
    'Ask the author to sign': missing('The hospital’s system has no reminder to an author yet. Tell the author yourself.|Le système de l’hôpital n’a pas encore de rappel à l’auteur. Prévenez l’auteur vous-même.'),
  },
};
export const patientDocuments: ScreenWire = {
  needs: RIGHT.documents,
  list: { load: (ctx) => loadDocuments(ctx, 'DOCUMENT_SIGNED'), empty: 'No signed document yet.|Aucun document signé pour l’instant.' },
  rowActions: { 'Print or share': printCopy, 'Patient card': { needs: RIGHT.card, kind: 'doc', load: (ctx, row) => patientCard(ctx, (row!.raw as { patientId: string | null }).patientId) } },
};
export const recordsClinicalDocuments: ScreenWire = { needs: RIGHT.documents, list: { load: (ctx) => loadDocuments(ctx), empty: 'No document in the archive.|Aucun document dans les archives.' }, rowActions: { 'Print or share': printCopy } };

type Note = { patientId: string; noteId: string; status: string | null; documentNumber: number; writtenAt: string; signedAt: string | null };
const NOTE: Record<string, { label: Bi; tone: Tone }> = {
  DRAFT: { label: 'Draft|Brouillon', tone: 'warn' }, REVIEW: { label: 'To check|À relire', tone: 'warn' }, READY: { label: 'To sign|À signer', tone: 'warn' }, SIGNED: { label: 'Signed|Signé', tone: 'ok' },
  AMENDED: { label: 'Amended|Modifié', tone: 'info' }, ENTERED_IN_ERROR: { label: 'Cancelled, written by mistake|Annulé, écrit par erreur', tone: 'plain' },
};
/** The caller's own notes, newest first: the only list of clinical documents the notes service gives across patients. */
export const clinicalDocuments: ScreenWire = {
  needs: ['note.read'],
  list: {
    empty: 'You have not written a note yet.|Vous n’avez pas encore écrit de note.',
    async load(ctx) {
      const { items } = await mx.get<{ items: Note[] }>('clinical', 'clinical/notes/awaiting-signature', { scope: 'mine', size: 100 }), names = await people(items.map((n) => n.patientId));
      return items.map((n) => ({
        id: n.noteId, title: nameOf(names, n.patientId, ctx), sub: join(`DOC-${n.documentNumber}`, showDateTime(n.writtenAt, ctx.lang)), status: n.status ? NOTE[n.status] : undefined,
        facts: [['Document|Document', `DOC-${n.documentNumber}`], ['Written on|Écrit le', showDateTime(n.writtenAt, ctx.lang)], ['Signed on|Signé le', showDateTime(n.signedAt, ctx.lang)], ['Record number|Numéro de dossier', noOf(names, n.patientId)]], raw: n,
      }));
    },
  },
  rowActions: { 'Print or share': missing('Open the note in the patient’s record to read it; it is printed from the hospital computer.|Ouvrez la note dans le dossier du patient pour la lire ; elle s’imprime depuis l’ordinateur de l’hôpital.') },
};
export const noRegister = 'The hospital’s system does not keep this register yet. Use the paper register.|Le système de l’hôpital ne tient pas encore ce registre. Utilisez le registre papier.' as const;
export const release: ScreenWire = {
  needs: ['patient:read'],
  noList: 'Copies given out and paper files are written in the paper registers for now. The merge register is printed here.|Les copies remises et les dossiers papier s’écrivent dans les registres papier pour l’instant. Le registre des fusions s’imprime ici.',
  actions: { 'Release a copy': missing(noRegister), 'Move a paper file': missing(noRegister), 'Print copies register': missing(noRegister), 'Print file movements': missing(noRegister),
    'Print merge register': mergeRegister },
};
export const recordsHome = async () => {
  const { pairs, merges } = await readBoth();
  return [{ label: 'Merges to decide|Fusions à décider' as Bi, count: merges.length, screen: 'w-duplicate-records', tone: 'warn' as Tone }, { label: 'Possible duplicates|Doublons possibles' as Bi, count: pairs.length, screen: 'w-duplicate-records', tone: 'info' as Tone }].filter((x) => x.count > 0);
};

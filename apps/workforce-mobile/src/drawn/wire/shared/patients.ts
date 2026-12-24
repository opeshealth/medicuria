/** Finding a patient, the card and the blank registration form, a visit today, and the care consent. */
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, Lang, MissingWire, Needs, OpenWire, ScreenWire, Tone, WireRow } from '../types';
import { hospitalToday, join, showDate, showDateTime, showSex } from '../util';
import { ticketNo } from '../reception/queue';
import { noRoute, rawOf, refuse, recordNo, say, told, tooLong, words, type PatientName } from './common';
import { recentPatients, registrySearch } from './registry';
export { searchBody } from './registry';

/** PatientRegistryHttpHandler and PatientIdentityJdbc: every read of the registry. */
const READ: Needs = ['patient:read'];
type Patient = PatientName & { identityStatus?: string | null; revision?: number };
const STATE: Record<string, { label: Bi; tone: Tone; tag: string }> = {
  VERIFIED: { label: 'Active|Actif', tone: 'ok', tag: 'Active' }, PROVISIONAL: { label: 'Provisional|Provisoire', tone: 'warn', tag: 'Provisional' }, MERGED: { label: 'Merged|Fusionné', tone: 'plain', tag: 'Merged' },
};
function patientRow(p: Patient, lang: Lang): WireRow {
  const s = p.identityStatus ? STATE[p.identityStatus] : undefined;
  const age = p.estimatedAgeYears !== null && p.estimatedAgeYears !== undefined ? `${p.estimatedAgeYears} ${say('years (estimated)|ans (estimé)', lang)}` : '';
  return {
    id: p.patientId, title: p.legalName || `${say('Record|Dossier', lang)} ${recordNo(p.patientId)}`, sub: join(recordNo(p.patientId), showDate(p.dateOfBirth, lang) || age, showSex(p.administrativeSex, lang)),
    status: s ?? (p.identityStatus ? { label: words(p.identityStatus), tone: 'plain' } : undefined), tags: s ? [s.tag] : [],
    facts: [['Record number|N° de dossier', recordNo(p.patientId)], ['Date of birth|Date de naissance', showDate(p.dateOfBirth, lang) || age], ['Sex|Sexe', showSex(p.administrativeSex, lang)]], raw: p,
  };
}
const list: NonNullable<ScreenWire['list']> = {
  load: async (ctx) => (await recentPatients()).map((p) => patientRow(p, ctx.lang)),
  search: {
    label: 'Name, number, phone or birth date|Nom, n°, téléphone ou naissance', min: 2,
    async load(ctx, text) {
      return (await registrySearch(ctx, text)).map((p) => patientRow(p, ctx.lang));
    },
  },
  empty: 'No patient found.|Aucun patient trouvé.',
};

const card: DocWire = {
  kind: 'doc',
  async load(ctx, row) {
    const p = rawOf<Patient>(row);
    return { number: recordNo(p.patientId), facts: [['Name|Nom', row!.title], ...(row!.facts ?? []), ['Printed on|Imprimé le', showDate(hospitalToday(), ctx.lang)]] };
  },
};
/** A blank form to fill by hand. */
const regform: DocWire = {
  kind: 'doc',
  load: async (ctx) => {
    const line = '……………………………………………………';
    const f: Bi[] = ['Surname|Nom', 'First names|Prénoms', 'Date of birth|Date de naissance', 'Phone|Téléphone', 'Address or district|Adresse ou quartier', 'Person to contact|Personne à prévenir', 'Phone of this person|Téléphone de cette personne', 'Date and signature|Date et signature'];
    return { facts: [...f.slice(0, 3).map((l): [Bi, string] => [l, line]), ['Sex|Sexe', `☐ ${showSex('MALE', ctx.lang)}   ☐ ${showSex('FEMALE', ctx.lang)}`], ...f.slice(3).map((l): [Bi, string] => [l, line])] };
  },
};

type Point = { pointId: string; nameEn: string; nameFr: string; department?: string | null; active: boolean };
const VISIT_REFUSED: Record<string, Bi> = {
  patient_deceased: 'This patient is recorded as deceased. No visit can be started. If this is a mistake, tell the records office.|Ce patient est enregistré comme décédé. Aucune visite ne peut commencer. Si c’est une erreur, prévenez le bureau des dossiers.',
  point_inactive: 'This service is closed for now. Choose another one.|Ce service est fermé pour le moment. Choisissez-en un autre.',
};
/** Age in whole years on the hospital's day; undefined when neither a birth date nor an age is recorded. */
export const ageYears = (p: Pick<PatientName, 'dateOfBirth' | 'estimatedAgeYears'>, today = hospitalToday()): number | undefined => {
  if (!p.dateOfBirth) return p.estimatedAgeYears ?? undefined;
  const years = Number(today.slice(0, 4)) - Number(p.dateOfBirth.slice(0, 4)) - (today.slice(5) < p.dateOfBirth.slice(5, 10) ? 1 : 0);
  return years >= 0 && years <= 150 ? years : undefined;
};
const CONSENT_REFUSED: Record<string, Bi> = {
  'Not Found': 'Not recorded: the hospital’s privacy service must be updated first. Use the paper consent form for now.|Non enregistré : le service de confidentialité de l’hôpital doit d’abord être mis à jour. Utilisez le formulaire papier pour l’instant.',
  guardian_required: 'This patient is a child. A parent or guardian gives the consent: choose "A relative" and write the name and the relationship.|Ce patient est un enfant. Un parent ou un tuteur donne le consentement : choisissez « Un proche » et écrivez le nom et le lien.',
};
const notYet = (why: Bi): MissingWire => ({ kind: 'missing', why });
const CHART: OpenWire = { kind: 'open', href: (row) => `/(staff)/chart/${seg(rawOf<Patient>(row).patientId)}` };
const patients: ScreenWire = {
  needs: READ,
  list,
  actions: { 'Print registration form|Imprimer la fiche d’inscription': regform },
  rowActions: {
    'Patient card': card, 'Print patient card': card,
    'Start a visit today': {
      // A merged record is closed: the visit belongs to the record it was joined to.
      when: (r) => (r.raw as Patient).identityStatus !== 'MERGED',
      // Reading the services, then registering the arrival (ConsultationHttpHandler, ConsultationArrivalHttpHandler).
      needs: ['triage:intake+triage:read', 'triage:intake+consultation:manage', 'consultation:arrival+consultation:manage'],
      fields: [{
        l: 'Service|Service', ty: 'select', req: true,
        options: async (ctx) => ((await mx.get<{ points?: Point[] }>('clinical', 'triage/consultation-points')).points ?? []).filter((p) => p.active).map((p) => ({ value: p.pointId, label: join(ctx.lang === 'fr' ? p.nameFr : p.nameEn, p.department) })),
      }],
      async submit({ values, row, key, ctx }) {
        const r = await told(mx.command<{ queueNumber?: string | number | null }>('clinical', 'POST', 'triage/consultation-arrivals', { commandId: key, pointId: values[0], patientId: rawOf<Patient>(row).patientId }, key), VISIT_REFUSED, ctx.lang);
        return { kind: 'sent', message: r?.queueNumber ? `The visit is started. Ticket ${ticketNo(Number(r.queueNumber))}.|La visite est commencée. Ticket ${ticketNo(Number(r.queueNumber))}.` : undefined };
      },
    },
    'Book an appointment': { needs: ['m02:book+service:scheduling'], kind: 'open', href: () => '/(staff)/reception-book' },
    'Open the record': notYet('The full record is for the care team. Choose “Open full profile” for what your job may see.|Le dossier complet est réservé à l’équipe de soins. Choisissez « Ouvrir le profil complet » pour voir ce que votre poste permet.'),
    'Release a copy': notYet('The hospital’s system cannot take this from a phone yet. Record the copy on the hospital computer.|Le système de l’hôpital ne peut pas encore recevoir ceci d’un téléphone. Enregistrez la copie sur l’ordinateur de l’hôpital.'),
    'Vaccination card': notYet('The vaccination card is printed on the hospital computer for now.|La carte de vaccination s’imprime sur l’ordinateur de l’hôpital pour l’instant.'),
  },
};
const clinical: ScreenWire = { ...patients, rowActions: { ...patients.rowActions, 'Open the record': CHART } };

// ---------------------------------------------------------------- consent to care

type Consent = { state: string; givenBy?: string | null; recordedAt?: string | null; expiresAt?: string | null };
const CONSENT: Record<string, Bi> = {
  RECORDED: 'Consent given|Consentement donné', REFUSED: 'Refused|Refusé', WAITING_APPROVAL: 'Recorded, waiting for approval|Enregistré, en attente d’approbation', EMERGENCY: 'Emergency care|Soins d’urgence',
  EMERGENCY_ENDED: 'Emergency care ended|Soins d’urgence terminés', NOT_RECORDED: 'Nothing recorded|Rien d’enregistré',
};
const BY: Record<string, Bi> = { PATIENT: 'The patient|Le patient', RELATIVE: 'A relative|Un proche' };
const byRelative = (v: Record<string, string>) => v[1] === 'A relative';
/** privacy-core CareConsents.RECORDERS and READERS. */
const CONSENT_RECORD: Needs = ['m32:care_consent_record+service:privacy', 'm32:directive_create+service:privacy'];
const CONSENT_READ: Needs = [...CONSENT_RECORD, 'm32:read+service:privacy'];
const consent: ScreenWire = {
  needs: CONSENT_READ.map((n) => `${n}+patient:read`),
  list,
  rowActions: {
    'Patient consent': {
      needs: CONSENT_RECORD,
      title: 'Patient consent|Consentement du patient',
      note: 'Record what the patient or the relative told you. Care in an emergency never waits for this.|Enregistrez ce que le patient ou le proche vous a dit. Les soins d’urgence n’attendent jamais ceci.',
      fields: [
        { l: 'Decision|Décision', ty: 'select', req: true, o: ['Agrees to care|Accepte les soins', 'Refuses care|Refuse les soins'] }, { l: 'Who decides|Qui décide', ty: 'select', req: true, o: Object.values(BY) },
        { l: 'Name of the relative|Nom du proche', ty: 'text', req: true, when: byRelative }, { l: 'Relationship to the patient|Lien avec le patient', ty: 'text', req: true, when: byRelative },
      ],
      check: (v) => [...tooLong(v[2] ?? '', 160, 'Name of the relative|Nom du proche'), ...tooLong(v[3] ?? '', 80, 'Relationship to the patient|Lien avec le patient')],
      async submit({ values: v, row, key, ctx }) {
        const p = rawOf<Patient>(row), age = ageYears(p);
        await told(mx.command('privacy', 'POST', 'privacy/care-consents', {
          subjectRef: p.patientId, decision: v[0] === 'Agrees to care' ? 'GIVEN' : 'REFUSED', givenBy: byRelative(v) ? 'RELATIVE' : 'PATIENT',
          ...(byRelative(v) ? { giverName: v[2].trim(), giverRelationship: v[3].trim() } : {}), language: ctx.lang, ...(age === undefined ? {} : { subjectAgeYears: age }),
        }, key), CONSENT_REFUSED, ctx.lang);
        return { kind: 'sent' };
      },
    },
    'See the consent on record|Voir le consentement enregistré': {
      needs: CONSENT_READ,
      kind: 'doc',
      async load(ctx: Ctx, row) {
        const p = rawOf<Patient>(row), c = await mx.get<Consent>('privacy', 'privacy/care-consents', { subjectRef: p.patientId }).catch((e: unknown) => {
          if (!noRoute(e)) throw e;
          return refuse('Consents cannot be read yet: the hospital’s privacy service must be updated first.|Les consentements ne peuvent pas encore être lus : le service de confidentialité de l’hôpital doit d’abord être mis à jour.', ctx.lang);
        });
        return { number: recordNo(p.patientId), facts: [['Name|Nom', row!.title], ['Consent to care|Consentement aux soins', say(CONSENT[c.state] ?? words(c.state), ctx.lang)], ['Given by|Donné par', c.givenBy && say(BY[c.givenBy] ?? words(c.givenBy), ctx.lang)], ['Recorded|Enregistré', showDateTime(c.recordedAt, ctx.lang)], ['Valid until|Valable jusqu’au', showDateTime(c.expiresAt, ctx.lang)]] };
      },
    },
  },
};

const CLINICAL = ['nurse', 'doctor', 'ward_nurse', 'pediatrician', 'obstetrician', 'maternity'];
export const PATIENT_SCREENS = {
  'w-patients': patients, ...Object.fromEntries(CLINICAL.map((d) => [`${d}:w-patients`, clinical])), 'px-consent': consent,
  'w-patient360': { needs: READ, list } as ScreenWire,
};

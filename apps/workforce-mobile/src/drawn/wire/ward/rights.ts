/**
 * Which rights open the pages and buttons of the nurse, ward, emergency and theatre desks, as the services check them:
 * clinical-core (triage, nursing, medication, beds, laboratory) and operations-core (M14 theatre and sterilisation, M29 emergency status).
 * Any one of a list is enough; "a+b" asks for both. `page` opens the page; a button without a line of its own needs what its page needs.
 */
import type { Needs, ScreenMap, ScreenWire } from '../types';

type Rights = { page: Needs } & Record<string, Needs>;
const SEE: Needs = ['triage:read'], ASSESS: Needs = ['triage:assess'], RANK: Needs = ['triage:prioritize'], SEND: Needs = ['triage:queue', 'triage:handover'];
/** Opening a case for somebody reception registered, then assessing them. */
const OPEN_CASE: Needs = ['triage:intake+triage:assess'];
const REPORT: Needs = ['nursing_task:perform'], READ_IN: Needs = ['observation.write'], CHECK: Needs = ['observation.write', 'bed:manage'], GIVE: Needs = ['medication:administer', 'medication:check'], TASK: Needs = ['nursing_task:perform'], TUBE: Needs = ['lab:specimen'];
const CASE: Needs = ['m14:read'], SETS: Needs = ['m14:readiness', 'm14:intraop'], CHART: Needs = ['m14:anaesthesia'];
/** The page of one operation holds the checks, the start, the recovery and the handover: whoever does one of them opens it. */
const STEPS: Needs = ['m14:checklist', 'm14:readiness', 'm14:perform', 'm14:intraop', 'm14:anaesthesia', 'm14:recovery', 'm14:receive'];
const MASS: Needs = ['m29:casualty_read', 'm29:casualty_record', 'm29:emergency_declare', 'm29:emergency_start'];

const BEDS: Rights = { page: ['bed:read'], 'Admit or transfer': ['encounter.write', 'bed:assign'], 'Admit to this ward': ['bed:assign'] };
const DOCTORS_BEDS: Rights = { ...BEDS, 'Theatre list': CASE };
const TABLE: Record<string, Rights> = {
  'nurse:search': { page: ['patient:search', 'patient:read'] },
  'nurse:walkin': { page: ['triage:intake', 'triage:queue'], 'Send to cashier': ['triage:intake'] },
  vitals: { page: SEE, 'Start triage': OPEN_CASE, 'Save readings': ['triage:assess+triage:queue'], 'Send to doctor': SEND },
  'nurse:flags': { page: SEE, 'Tell the doctor': [...REPORT, ...ASSESS], Acknowledge: RANK },
  'nurse:w-room-balance': { page: SEE, 'Move a patient here': SEND },

  'ward_nurse:px-nr': { page: ['bed:read'], 'Shift handover': ['nursing_handover:read', 'nursing_handover:submit'], 'Tell the doctor': REPORT, 'Nursing round': READ_IN, 'Give medicines': GIVE, 'Drip line': CHECK, Wound: CHECK, 'Falls and skin': CHECK, 'Something happened': CHECK },
  'w-vitals-due': { page: ['bed:read'], 'Record readings': READ_IN, 'Tell the doctor': REPORT },
  'w-medication-round': { page: ['medication:read'], 'Tell the doctor': REPORT, 'Give dose': GIVE, 'Give with witness': GIVE, 'Not given': GIVE },
  'w-doctor-s-orders': { page: ['nursing_task:read'], 'Medication chart': ['medication:read'], 'Acknowledge order': TASK, 'Mark carried out': TASK, 'Cannot do': TASK, 'Give dose': GIVE },
  'w-samples': { page: ['lab:read'], 'Collect sample': TUBE, 'Collect again': TUBE, 'Collect sample again': TUBE, 'Prepare the tubes': TUBE },
  'w-awaiting-my-witness': { page: ['medication:witness'] },
  'w-ward-beds': BEDS, 'doctor:w-ward-beds': DOCTORS_BEDS, 'obstetrician:w-ward-beds': DOCTORS_BEDS, 'pediatrician:w-ward-beds': DOCTORS_BEDS,

  'w-waiting-casualties': { page: SEE, 'New casualty': ['triage:emergency-intake+triage:intake'], 'Assess now': ['triage:assess+triage:sign'] },
  'w-resuscitation': { page: SEE, 'Start a resuscitation': ASSESS, 'Record intervention': ASSESS, 'Decide where the patient goes': ASSESS },
  'w-triage-queue': { page: SEE, 'Start triage': OPEN_CASE, 'Set priority': RANK, 'Triage again': ['triage:prioritize+triage:assess'], 'Vital signs and triage': ASSESS, 'Send to doctor': SEND },
  'w-er-patients': { page: SEE, 'Register arrival': ['triage:emergency-intake+triage:intake'], 'Record a pre-alert': ['triage:intake'], 'Leaving the department': ASSESS },
  'w-er-observation': { page: SEE, 'Repeat observations': ASSESS },
  'w-er-mass': { page: MASS, 'Declare incident alert': ['m29:emergency_declare', 'm29:emergency_start'], 'Declare mass casualty': ['m29:emergency_declare', 'm29:emergency_start'] },

  'w-theatre-list': { page: CASE, 'Sign in': STEPS },
  'w-sterilisation': { page: CASE, 'Record result': SETS },
  'w-anaesthesia-records': { page: CASE, 'Add a chart note': CHART, 'Record observation': CHART, 'Recovery score': ['m14:recovery'], 'Send to the ward': ['m14:handover'] },
  'w-th-booking': { page: CASE, 'Book a procedure': ['m14:book'], 'Readiness check': STEPS },
  'w-th-sets': { page: CASE, 'Move a set': SETS, 'New set': SETS, 'Start a cycle': SETS, 'Record a test': SETS, 'Take out of service': SETS },
};

const withRights = <M extends NonNullable<ScreenWire['actions']>>(map: M | undefined, r: Rights): M | undefined => map && (Object.fromEntries(Object.entries(map).map(([label, w]) => [
  label, w.kind === 'missing' ? w : { ...w, needs: r[label.split('|')[0]] ?? r.page },
])) as M);
export const guarded = (screens: ScreenMap): ScreenMap => Object.fromEntries(Object.entries(screens).map(([id, s]) => {
  const r = TABLE[id];
  return [id, r ? { ...s, needs: r.page, ...(s.actions ? { actions: withRights(s.actions, r) } : {}), ...(s.rowActions ? { rowActions: withRights(s.rowActions, r) } : {}) } : s];
}));

/** The rights each page and button of the doctors, the midwives and the health programmes asks for, as the services check them. */
import type { Needs } from '../types';
import type { NeedsMap } from '../supply/needs';

const QUEUE: Needs = ['triage:read'], CALL: Needs = ['triage:receive', 'triage:queue'], VISITS: Needs = ['encounter.worklist'], RECORD: Needs = ['encounter.read'], NOTE: Needs = ['note.write'];
const LAB: Needs = ['lab:order'], IMAGING: Needs = ['imaging:request'], RX: Needs = ['medication:prescribe'], ASSIGN: Needs = ['bed:assign'], GIVE: Needs = ['medication:administer'], TASK: Needs = ['nursing_task:perform'];
const ORDERS: Needs = ['medication:read', 'lab:read', 'lab:order', 'imaging:read', 'imaging:request'], RESULTS: Needs = ['lab:read', 'lab:order', 'imaging:read', 'imaging:request'];
const ADMIT: Needs = ['encounter.write+encounter.worklist'], THEATRE: Needs = ['m14:read'], DIET: Needs = ['service:nutrition'], BLOOD: Needs = ['m15:read'];
const MOTHERS: Needs = ['maternity:read', 'maternity:write'], BIRTHS: Needs = ['maternity:write'], IN_VISIT: Needs = ['note.write+encounter.worklist'];
const FOLLOW: Needs = ['m02:read', 'm02:waitlist'], PLAN: Needs = ['m02:waitlist'], EPISODES: Needs = ['m17:read'];
const SURVEY: Needs = ['programmes:surveillance:read'], ENTER: Needs = ['programmes:surveillance:command'];
/** A programme line about one patient: the patient is chosen from the register. */
const ENTER_PATIENT: Needs = ['programmes:surveillance:command+patient:read', 'programmes:surveillance:command+encounter.worklist'];

const profile = { 'Open full profile': RECORD };
const inpatients: NeedsMap[string] = [['bed:read'], {
  ...profile, 'Admit or transfer': ADMIT, 'Theatre list': THEATRE, 'Ward round note': ['encounter.write+note.write+medication:prescribe'], Discharge: ['encounter.write+encounter.discharge.authorize+adt:outcome:propose'],
  'Confirm death': ['encounter.discharge.authorize'], 'Move to another bed': ASSIGN,
  'Death record': ['triage:read', 'encounter.discharge.authorize'],
}];
const nurseInpatients: NeedsMap[string] = [['bed:read'], { ...profile, 'Tell the doctor': TASK, 'Give a bed': ASSIGN, 'Ward round note': NOTE, 'Report a death to the doctor': TASK, 'Move to another bed': ASSIGN }];

export const DOCTOR_NEEDS: NeedsMap = {
  'w-patient-queue': [QUEUE, { ...profile, 'Call patient': CALL, 'Start consultation': CALL, 'No answer': CALL, Resume: CALL }],
  consult: [QUEUE, { ...profile, 'Write note and diagnosis': NOTE, 'Order laboratory test': LAB, Prescribe: RX, 'Order imaging': IMAGING, 'Finish consultation': ['encounter.write'], Pause: CALL, Resume: CALL }],
  chart: [VISITS, { ...profile, 'Correct intake answers': ['observation.write'] }],
  'w-results-inbox': [RESULTS, { ...profile, 'Laboratory report': ['lab:read'], 'Print result': ['lab:read'], 'Imaging report': ['imaging:read'], 'Mark read and act': ['lab:order', 'lab:critical_ack', 'imaging:request'] }],
  'w-follow-ups': [FOLLOW, { ...profile, 'Book follow-up': PLAN, 'Record follow-up': ['m02:waitlist+note.write'], 'Done, no note': PLAN, 'Move to another day': PLAN }],
  'programmes:w-follow-ups': [EPISODES, { 'Enrol a patient': ['m17:enrol'], 'Record the visit': ['m17:followup'], 'Finish the programme': ['m17:close'], 'Trace a missed patient': CALL }],
  'w-orders-prescriptions': [ORDERS, {
    ...profile, 'New laboratory order': LAB, 'New imaging order': IMAGING, 'Transfusion request': ['m15:request'], 'Medicines reconciliation': ['medication:reconcile'], 'Prescribe a medicine': RX, 'Answer pharmacy': ['pharmacy.question.reply'],
    'Stop this order': ['medication:lifecycle', 'lab:order', 'imaging:cancel', 'm15:request'],
  }],
  'w-referrals': [['m16:read'], { ...profile, 'New referral': ['m16:create'], 'Send referral': ['m16:create+m16:send'] }],
  'w-inpatients': inpatients, 'ward_nurse:w-inpatients': nurseInpatients,
  'w-ward-round': [['bed:read'], { ...profile, 'Record the round': ['encounter.write+note.write+medication:prescribe'], 'Write care plan': ['nursing_plan:write'], 'Discharge letter': ['diagnosis:read+nursing_task:read', 'diagnosis:read+nursing_task:perform', 'diagnosis:read+medication:prescribe'] }],
  'w-ward-beds': [['bed:read'], { 'Admit or transfer': ADMIT, 'Theatre list': THEATRE, 'Admit to this ward': ASSIGN }],
  'w-mat-admissions': [['encounter.worklist', 'bed:read'], { 'Admit or give a bed': ASSIGN, Transfer: ASSIGN, 'Move to another bed': ASSIGN, 'Print daily census': ['bed:read'] }],
  'w-theatre-today': [THEATRE, profile], 'w-in-theatre-now': [THEATRE, { ...profile, 'Send to the ward': ['m14:handover'] }],
  'w-blood-transfusion': [BLOOD, { ...profile, 'Report a reaction': ['m15:monitor', 'm15:administer'], 'Bedside check': ['m15:bedside_verify'], 'Start transfusion': ['m15:administer'], 'Record observations': ['m15:monitor'], Complete: ['m15:monitor', 'm15:administer'] }],
  'w-diet-orders': [DIET, { ...profile, 'New diet order': ['m26:order_prescribe'], Approve: ['m26:order_approve'], 'Stop the order': ['m26:order_cancel'] }], 'w-medication-round': [['medication:read'], { ...profile, 'Tell the doctor': TASK, 'Give dose': GIVE, 'Give with witness': GIVE, 'Not given': GIVE }],
  'w-antenatal-anc-': [MOTHERS, { ...profile, 'Register a pregnancy': BIRTHS, 'Record visit': BIRTHS, 'Admit to labour': BIRTHS, 'Ultrasound report': ['imaging:read'] }],
  'w-labour-ward': [MOTHERS, { ...profile, 'Record partograph': BIRTHS, 'Call the doctor': TASK, 'Decide delivery': BIRTHS, 'Record the birth': BIRTHS }],
  'w-births': [MOTHERS, { ...profile, 'Register birth': BIRTHS, 'Postnatal check': BIRTHS }],
  'w-mat-newborns': [MOTHERS, { 'Newborn check': BIRTHS, 'Check mother and tags': BIRTHS, 'Open the mother’s profile': RECORD }],
  'w-obs-risk': [MOTHERS, { ...profile, 'Pregnancy risk review': BIRTHS, 'Labour decision': BIRTHS, 'Record visit': BIRTHS }],
  'w-obs-after': [MOTHERS, { ...profile, 'Postnatal review': BIRTHS, 'Family planning': IN_VISIT, 'Postnatal check': BIRTHS }],
  'w-ped-growth': [MOTHERS, { ...profile, 'Record a vaccine': BIRTHS, 'Growth and nutrition': BIRTHS, 'Growth record': MOTHERS, 'Vaccination card': MOTHERS, 'Print growth record': MOTHERS, 'Print vaccination card': MOTHERS }], 'w-ped-sick': [IN_VISIT],
  'w-programme-reports': [SURVEY, { 'Submit report': ENTER }],
  'w-vaccination-sessions': [SURVEY, { ...profile, 'Record a malaria vaccine dose': ENTER_PATIENT }],
  'w-prg-malaria': [SURVEY, { ...profile, 'Fever screening and test': ENTER_PATIENT, 'Classify and treat': ENTER_PATIENT, 'Record the outcome': ENTER }],
  'w-prg-surveillance': [SURVEY, { ...profile, 'Report a notifiable case': ENTER_PATIENT, 'Investigate and contacts': ENTER, 'Weekly report': ENTER }],
  'w-prg-community': [SURVEY, { 'Record a community visit': ENTER }],
};

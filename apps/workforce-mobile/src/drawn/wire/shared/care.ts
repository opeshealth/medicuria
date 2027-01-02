/** Tasks, handover, incidents and faults: the nursing and incident services of clinical-core. */
import { mx, seg } from '../../../medicuria/gateway';
import { NURSING_REASONS } from '../../../ward/api';
import type { Bi } from '../../spec';
import type { Ctx, DocData, FormWire, Lang, Needs, Option, ScreenWire, Tone, Values, WireRow } from '../types';
import { hospitalInstant, join, num, showDateTime, stepKey } from '../util';
import { can, ifAllowed, oneLine, patientLabel, patientNames, rawOf, readAll, refuse, say, signedColleagues, staffNames, told, tooLong, words, type Json } from './common';
import { staffDirectory } from '../../../self/api';

const N = 'clinical/nursing';
const get = <T>(path: string, params?: Record<string, string | number>) => mx.get<T>('clinical', path, params);
const post = (path: string, body: Json, key: string) => mx.command('clinical', 'POST', path, { commandId: key, ...body }, key);

// ---------------------------------------------------------------- tasks

type Task = {
  taskId: string; departmentId?: string | null; patientId?: string | null; description: string; categoryDisplay?: string | null; instructions?: string | null; priority: string;
  status: string; dueAt: string; overdue?: boolean; version: number; repeatInterval?: string | null; repeatStopped?: boolean; assignedTo?: string | null;
};
/** Where the task was read: only my own work (or the desk's) can be ended by me. */
type TaskRow = Task & { from: 'mine' | 'desk' | 'dept' | 'given'; /** Held by the signed-in person. */ me?: boolean };
/** Rights of clinical-core NursingTaskJdbc. Department tasks (DepartmentTaskJdbc) need only an account there: human resources says who leads and who belongs. */
const DESK = 'nursing_task:desk_perform', TASKS: Needs = ['service:clinical'], PERFORM: Needs = ['nursing_task:perform', DESK];
const TASK_STATUS: Record<string, { label: Bi; tone: Tone }> = {
  PLANNED: { label: 'To do|À faire', tone: 'info' }, ASSIGNED: { label: 'To do|À faire', tone: 'info' }, IN_PROGRESS: { label: 'Started|Commencée', tone: 'info' },
  PERFORMED: { label: 'Done|Faite', tone: 'ok' }, VERIFIED: { label: 'Done|Faite', tone: 'ok' }, NOT_DONE: { label: 'Not done|Non faite', tone: 'bad' }, CANCELLED: { label: 'Cancelled|Annulée', tone: 'plain' },
};
export const PRIORITY: Record<string, Bi> = { ROUTINE: 'Routine|Courant', URGENT: 'Urgent|Urgent', ASAP: 'As soon as possible|Dès que possible', STAT: 'Now|Immédiat' };
const REPEAT: Record<string, Bi> = { EVERY_8H: 'Every 8 hours|Toutes les 8 h', DAILY: 'Daily|Chaque jour', WEEKLY: 'Every week|Chaque semaine' };
const repeatCode = (v: string) => Object.keys(REPEAT).find((k) => REPEAT[k].split('|')[0] === v);
const open = (t: Task) => !['PERFORMED', 'VERIFIED', 'NOT_DONE', 'CANCELLED'].includes(t.status);

async function tasks(ctx: Ctx): Promise<TaskRow[]> {
  const read = (path: string, from: TaskRow['from'], params?: Record<string, string>) => get<{ tasks?: Task[] }>(`${N}/${path}`, { limit: 100, ...params }).then((r) => (r.tasks ?? []).map((t): TaskRow => ({ ...t, from: t.departmentId ? 'dept' : from })));
  const ward = can('nursing_task:read', DESK);
  const got = await readAll([
    ...(ward ? [get<{ tasks?: Task[] }>(`${N}/my-tasks`).then((r) => (r.tasks ?? []).map((t): TaskRow => ({ ...t, from: t.departmentId ? 'dept' : 'mine' })))] : []),
    read('my-department-tasks', 'dept', { scope: 'open' }),
    ...(ward && ctx.desk === 'reception' ? [read('desk-tasks', 'desk')] : []),
    ...(ward ? [read('tasks-created-by-me', 'given')] : []),
  ]);
  // Whoever leads a department also sees what they gave to others; when that cannot be read, their own list still opens.
  const led = await mx.get<{ items?: Dept[] }>('hr', 'hr/me/departments').then((d) => Promise.all((d.items ?? []).filter(leads).map((x) => read(`departments/${seg(x.id)}/tasks`, 'dept', { scope: 'open' })))).catch(() => []);
  const seen = new Set<string>();
  return [...got, ...led].flat().filter((t) => !seen.has(t.taskId) && !!seen.add(t.taskId)).map((t) => ({ ...t, me: t.assignedTo === ctx.userId })).sort((a, b) => Number(open(b)) - Number(open(a)) || a.dueAt.localeCompare(b.dueAt));
}

type Dept = { id: string; name: string; role: string };
const leads = (d: Dept) => d.role === 'HEAD' || d.role === 'ASSISTANT';
/** A ward task also needs the ward list and the kinds of task. */
const WARD_TASK: Needs = ['nursing_task:create', 'nursing_task:ward_assign', DESK].flatMap((x) => [`${x}+bed:read+nursing_policy:read`, `${x}+bed:read+${DESK}`]);
type Policy = { status: string; critical?: boolean; requiresVerification?: boolean; categorySystem: string; categoryCode: string };
const forWard = (v: Values) => (v[4] ?? '').startsWith('ward:');
const repeats = (v: Values) => !!v[2] && v[2] !== 'Once';
/** Where I may give work: the departments I lead, and the wards when I may read them. */
async function places(ctx: Ctx): Promise<Option[]> {
  const [d, w] = await Promise.all([
    ifAllowed(mx.get<{ items?: Dept[] }>('hr', 'hr/me/departments')),
    can(...WARD_TASK) ? ifAllowed(get<{ wards?: { wardId: string; ward: string; name: string | null }[] }>('clinical/wards/occupancy')) : null,
  ]);
  const out = [
    ...(d?.items ?? []).filter(leads).map((x) => ({ value: `dept:${x.id}`, label: x.name })),
    ...(w?.wards ?? []).map((x) => ({ value: `ward:${x.wardId}`, label: /\b(ward|unit|unité|service)\b/i.test(x.name ?? x.ward) ? x.name ?? x.ward : `${say('Ward|Unité', ctx.lang)} ${x.name ?? x.ward}` })),
  ];
  return out.length ? out : refuse('You can give tasks when you lead a department or work with a ward. No department or ward is open to you for this.|Vous pouvez donner des tâches si vous dirigez un service ou travaillez avec une unité. Aucun service ni aucune unité ne vous est ouvert pour cela.', ctx.lang);
}
/** Refusals of a new task that are not about the person's rights. */
const TASK_REFUSED: Record<string, Bi> = {
  assignee_not_on_shift: 'This person has no shift at that time. Choose someone else, or leave the name empty for the team.|Cette personne n’est pas de service à cette heure. Choisissez quelqu’un d’autre, ou laissez le nom vide pour l’équipe.',
  not_on_shift: 'You have no shift now, so this cannot be given.|Vous n’êtes pas de service en ce moment : ceci ne peut pas être confié.',
  encounter_not_in_bed: 'The patient is no longer in a bed.|Le patient n’est plus dans un lit.',
  withheld_by_hr: 'Human resources has stopped this person’s work for now. Choose someone else.|Les ressources humaines ont suspendu le travail de cette personne pour le moment. Choisissez quelqu’un d’autre.',
  shift_authority_unavailable: 'The roster cannot be read now. Try again in a few minutes, or leave the name empty for the team.|Le planning ne peut pas être lu pour le moment. Réessayez dans quelques minutes, ou laissez le nom vide pour l’équipe.',
};
/** The same refusals when the person records their own task. */
const TASK_END_REFUSED: Record<string, Bi> = {
  not_on_shift: 'This hospital asks for a published shift to record a task. Ask the roster manager to publish yours.|Cet hôpital exige une garde publiée pour enregistrer une tâche. Demandez au responsable du planning de publier la vôtre.',
  withheld_by_hr: 'Your work is on hold in the staff file. See human resources.|Votre activité est suspendue dans le dossier du personnel. Voyez les ressources humaines.',
  shift_authority_unavailable: 'The roster cannot be read now. Try again in a few minutes.|Le planning ne peut pas être lu pour le moment. Réessayez dans quelques minutes.',
};
const newTask: FormWire = {
  needs: TASKS,
  fields: [
    { l: 'Task|Tâche', ty: 'text', req: true }, { l: 'Due|Échéance', ty: 'date', req: true },
    { l: 'Repeat|Répétition', ty: 'select', req: true, o: ['Once|Une fois', 'Every 8 hours|Toutes les 8 h', 'Daily|Chaque jour'] },
    { l: 'Time|Heure', ty: 'time', req: true },
    { l: 'For|Pour', ty: 'select', req: true, options: places },
    { l: 'Kind of task|Type de tâche', ty: 'select', req: true, when: forWard, options: async () => ((can('nursing_policy:read', DESK) ? await ifAllowed(get<{ policies?: Policy[] }>(`${N}/policies`)) : null)?.policies ?? []).filter((p) => p.status === 'ACTIVE' && !p.critical && !p.requiresVerification).map((p) => ({ value: `${p.categorySystem}|${p.categoryCode}`, label: words(p.categoryCode) })) },
    { l: 'Who does it|Qui la fait', ty: 'select', hint: 'Leave empty to let the team take it.|Laissez vide pour que l’équipe la prenne.', options: async (ctx) => (await staffDirectory()).filter((r) => r.userRef && r.displayName).map((r) => ({ value: `${r.id}|${r.userRef}`, label: join(r.displayName, r.department) + (r.userRef === ctx.userId ? say(' (me)| (moi)', ctx.lang) : '') })) },
    { l: 'How urgent|Urgence', ty: 'select', req: true, o: Object.values(PRIORITY) },
    { l: 'How many times|Combien de fois', ty: 'number', req: true, when: repeats, hint: '2 to 366|2 à 366' },
  ],
  initial: () => ({ 2: 'Once', 7: 'Routine' }),
  check: (v) => {
    const times = num(v[8] ?? '');
    return [
      ...tooLong(v[0], 160, 'Task|Tâche'),
      ...(repeats(v) && (times === null || !Number.isInteger(times) || times < 2 || times > 366) ? ['How many times: a whole number from 2 to 366.|Combien de fois : un nombre entier de 2 à 366.'] : []),
      ...(!forWard(v) && v[2] === 'Every 8 hours' ? ['A department task repeats daily, not every 8 hours.|Une tâche de service se répète chaque jour, pas toutes les 8 h.'] : []),
    ];
  },
  async submit({ values: v, key, ctx }) {
    const [kind, id] = v[4].split(':'), [staffId, userRef] = (v[6] || '|').split('|');
    const priority = Object.keys(PRIORITY).find((k) => PRIORITY[k].split('|')[0] === v[7]) ?? 'ROUTINE';
    const base: Json = { description: oneLine(v[0]), priority, dueAt: hospitalInstant(v[1], v[3]), ...(repeats(v) ? { repeatInterval: repeatCode(v[2]), repeatTotal: num(v[8]) } : {}) };
    const worded = (sending: Promise<unknown>) => told(sending, TASK_REFUSED, ctx.lang);
    if (kind === 'dept') await worded(post(`${N}/departments/${seg(id)}/tasks`, { ...base, ...(staffId ? { assigneeStaffId: staffId } : {}) }, key));
    else {
      const [categorySystem, categoryCode] = v[5].split('|');
      await worded(post(`${N}/wards/${seg(id)}/tasks`, { ...base, categorySystem, categoryCode, categoryDisplay: oneLine(v[0]), ...(userRef ? { assigneeId: userRef } : {}) }, key));
    }
    return { kind: 'sent' };
  },
};
const taskOf = (r: WireRow) => r.raw as TaskRow;
/** A department task is ended by the person who holds it, a ward task by whoever may do ward work. */
const mayEnd = (r: WireRow) => { const t = taskOf(r); return open(t) && (t.from === 'dept' ? !!t.me : t.from !== 'given' && can(...PERFORM)); };

const tasksScreen: ScreenWire = {
  needs: TASKS,
  list: {
    async load(ctx) {
      const l = ctx.lang, all = await tasks(ctx);
      const [names, staff] = await Promise.all([patientNames(all.map((t) => t.patientId)), staffNames()]);
      return all.map((t): WireRow => ({
        id: t.taskId, title: t.description || t.categoryDisplay || say('Task|Tâche', l), sub: join(showDateTime(t.dueAt, l), patientLabel(names, t.patientId, l), !t.me && staff(t.assignedTo)),
        status: t.overdue && open(t) ? { label: 'Overdue|En retard', tone: 'bad' } : TASK_STATUS[t.status] ?? { label: words(t.status), tone: 'plain' },
        facts: [['Due|Échéance', showDateTime(t.dueAt, l)], ['How urgent|Urgence', say(PRIORITY[t.priority] ?? words(t.priority), l)], ['Patient|Patient', patientLabel(names, t.patientId, l)], ['Given to|Confiée à', staff(t.assignedTo)], ['Instructions|Consignes', t.instructions], ['Repeat|Répétition', t.repeatInterval ? (t.repeatStopped ? say('Stopped|Arrêtée', l) : say(REPEAT[t.repeatInterval] ?? words(t.repeatInterval), l)) : null]],
        raw: t,
      }));
    },
    empty: 'No task for you now.|Aucune tâche pour vous en ce moment.',
  },
  actions: { 'New task': newTask },
  rowActions: {
    'Mark done': {
      when: mayEnd,
      check: (v) => tooLong(v[0], 500, 'Outcome|Résultat'),
      async submit({ values, row, key, ctx }) {
        const t = rawOf<TaskRow>(row);
        await told(post(t.from === 'dept' ? `${N}/department-tasks/${seg(t.taskId)}/complete` : `${N}/tasks/${seg(t.taskId)}/perform`, { expectedVersion: t.version, note: oneLine(values[0]) }, key), TASK_END_REFUSED, ctx.lang);
        return { kind: 'sent' };
      },
    },
    'Not done|Non faite': {
      needs: ['nursing_task:perform'],
      when: (r) => mayEnd(r) && taskOf(r).from !== 'dept',
      fields: [{ l: 'Reason|Motif', ty: 'select', req: true, o: NURSING_REASONS.task.map((x): Bi => `${x.en}|${x.fr}`) }, { l: 'Comment|Commentaire', ty: 'textarea' }],
      check: (v) => tooLong(v[1], 500, 'Comment|Commentaire'),
      async submit({ values, row, key, ctx }) {
        const t = rawOf<TaskRow>(row), note = oneLine(values[1]);
        await told(post(`${N}/tasks/${seg(t.taskId)}/not-done`, { expectedVersion: t.version, reasonCode: NURSING_REASONS.task.find((x) => x.en === values[0])!.code, ...(note ? { note } : {}) }, key), TASK_END_REFUSED, ctx.lang);
        return { kind: 'sent' };
      },
    },
    'Add a comment': {
      when: (r) => taskOf(r).from !== 'dept',
      check: (v) => tooLong(v[0], 1000, 'Comment|Commentaire'),
      async submit({ values, row, key }) {
        await post(`${N}/tasks/${seg(rawOf<TaskRow>(row).taskId)}/comments`, { body: oneLine(values[0]) }, key);
        return { kind: 'sent' };
      },
    },
    'Stop repeating': {
      when: (r) => !!taskOf(r).repeatInterval && !taskOf(r).repeatStopped && (taskOf(r).from === 'dept' ? !taskOf(r).me : can('nursing_task:cancel')),
      note: 'The reason is kept as a comment on the task. A department task keeps no reason yet.|Le motif est gardé en commentaire de la tâche. Une tâche de service ne garde pas encore de motif.',
      check: (v) => tooLong(v[0], 1000, 'Reason|Motif'),
      async submit({ values, row, key }) {
        const t = rawOf<TaskRow>(row), dept = t.from === 'dept';
        await post(`${N}/${dept ? 'department-tasks' : 'tasks'}/${seg(t.taskId)}/stop-repeating`, { expectedVersion: t.version }, key);
        if (!dept) await post(`${N}/tasks/${seg(t.taskId)}/comments`, { body: oneLine(values[0]) }, stepKey(key, 1));
        return { kind: 'sent' };
      },
    },
    'Nursing care plan': { kind: 'missing', why: 'The care plan is printed from the patient’s record, not from a task.|Le plan de soins s’imprime depuis le dossier du patient, pas depuis une tâche.' },
  },
};

// ---------------------------------------------------------------- handover

const HANDOVER_REFUSED: Record<string, Bi> = {
  withheld_by_hr: 'Human resources has stopped your work or your colleague’s for now. Speak to the person in charge of the ward.|Les ressources humaines ont suspendu votre travail ou celui de votre collègue pour le moment. Parlez au responsable du service.',
  handover_needs_shift: 'This hospital asks for a published shift before a handover. Ask the roster manager to publish yours.|Cet hôpital exige une garde publiée avant une transmission. Demandez au responsable du planning de publier la vôtre.',
  not_on_shift: 'You or your colleague has no published shift now. Ask the roster manager.|Vous ou votre collègue n’avez pas de garde publiée en ce moment. Demandez au responsable du planning.',
  shift_authority_unavailable: 'The roster cannot be read now. Try again in a few minutes.|Le planning ne peut pas être lu pour le moment. Réessayez dans quelques minutes.',
  already_decided: 'This handover is already accepted or sent back.|Cette transmission est déjà acceptée ou renvoyée.',
};

/** Rights of clinical-core NursingHandoverJdbc: patient handovers and notes are read apart; a job may write without reading. */
const HO_PATIENT: Needs = ['nursing_handover:read'], HO_NOTES: Needs = [...HO_PATIENT, 'nursing_handover_note:read', 'nursing_handover_note:reception:read'];
const HO_WRITE: Needs = ['nursing_handover:submit', 'nursing_handover_note:write'];
type Handover = { handoverId: string; patientId: string; situation?: string; background?: string; assessment?: string; recommendation?: string; status: string; submittedAt: string | null; senderId?: string | null };
type HoNote = { noteId: string; toRole: string; toUserId: string | null; senderId: string; body: string; status: string; createdAt: string; acknowledgedAt: string | null };
type HoRow = { kind: 'patient'; h: Handover } | { kind: 'note'; n: HoNote; mine: boolean };
const hoOf = (r: WireRow) => r.raw as HoRow;
const waiting = (r: WireRow) => { const x = hoOf(r); return x.kind === 'patient' ? x.h.status === 'SUBMITTED' : x.n.status === 'OPEN' && !x.mine; };

/** Handovers given to me and written by me. */
async function handovers(ctx: Ctx): Promise<WireRow[]> {
  const l = ctx.lang;
  const notes = (scope: 'inbox' | 'mine') => get<{ notes?: HoNote[] }>(`${N}/handover-notes`, { scope, limit: 50 }).then((r) => (r.notes ?? []).map((n): HoRow => ({ kind: 'note', n, mine: scope === 'mine' })));
  if (!can(...HO_NOTES)) refuse('Your job may write a handover but not read them yet. Ask the administrator for the right to read them.|Votre poste peut rédiger une transmission mais pas encore les lire. Demandez ce droit à l’administrateur.', l);
  const got = (await readAll<HoRow[]>([...(can(...HO_PATIENT) ? [get<{ handovers?: Handover[] }>(`${N}/my-handovers`).then((r) => (r.handovers ?? []).map((h): HoRow => ({ kind: 'patient', h })))] : []), notes('inbox'), notes('mine')])).flat();
  const [names, staff] = await Promise.all([patientNames(got.map((x) => (x.kind === 'patient' ? x.h.patientId : null))), staffNames()]);
  const seen = new Set<string>();
  return got.map((x): WireRow => {
    if (x.kind === 'patient') return {
      id: x.h.handoverId, title: patientLabel(names, x.h.patientId, l), sub: join(showDateTime(x.h.submittedAt, l), staff(x.h.senderId)), status: x.h.status === 'SUBMITTED' ? { label: 'Waiting for you|Vous attend', tone: 'warn' } : { label: 'Accepted|Acceptée', tone: 'ok' },
      facts: [['Situation|Situation', x.h.situation], ['Background|Contexte', x.h.background], ['Assessment|Évaluation', x.h.assessment], ['Recommendation|Recommandation', x.h.recommendation]], raw: x,
    };
    const other = staff(x.mine ? x.n.toUserId : x.n.senderId), who = other || (x.mine && x.n.toRole !== TO_COLLEAGUE ? words(x.n.toRole) : '');
    return {
      id: x.n.noteId, title: x.n.body.length > 90 ? `${x.n.body.slice(0, 90)}…` : x.n.body, sub: join(who && `${x.mine ? say('Sent to|Remise à', l) : say('From|De', l)} ${who}`, showDateTime(x.n.createdAt, l)),
      status: x.n.status !== 'OPEN' ? { label: 'Accepted|Acceptée', tone: 'ok' } : x.mine ? { label: 'Not accepted yet|Pas encore acceptée', tone: 'info' } : { label: 'Waiting for you|Vous attend', tone: 'warn' },
      facts: [['Situation and what is pending|Situation et points en attente', x.n.body], [x.mine ? 'Handed over to|Remise à' : 'From|De', other], ['Written|Rédigée', showDateTime(x.n.createdAt, l)], ['Accepted|Acceptée', showDateTime(x.n.acknowledgedAt, l)]], raw: x,
    };
  }).filter((r) => !seen.has(r.id) && !!seen.add(r.id));
}
/** With a named person the service uses the person; the job word is only a label. */
const TO_COLLEAGUE = 'COLLEAGUE';
const sheet = {
  kind: 'doc' as const,
  async load(ctx: Ctx, row: WireRow | null): Promise<DocData> {
    const x = rawOf<HoRow>(row);
    return { facts: [[x.kind === 'patient' ? 'Patient|Patient' : 'Handover|Transmission', x.kind === 'patient' ? row!.title : row!.sub], ...(row!.facts ?? []), ['State|État', say(row!.status!.label, ctx.lang)]] };
  },
};
const wards = async (ctx: Ctx): Promise<Option[]> => ((await get<{ wards?: { wardId: string; ward: string; name: string | null }[] }>('clinical/wards/occupancy')).wards ?? []).map((w) => ({ value: w.wardId, label: w.name ?? w.ward })).sort((a, b) => a.label.localeCompare(b.label, ctx.lang));

const handover: ScreenWire = {
  needs: [...HO_NOTES, ...HO_WRITE],
  list: { load: handovers, empty: 'No handover for you or from you.|Aucune transmission pour vous ou de vous.' },
  actions: {
    'Write handover': {
      needs: HO_WRITE,
      fields: [{ l: 'Situation and what is pending|Situation et points en attente', ty: 'textarea', req: true }, { l: 'Hand over to|Remettre à', ty: 'select', req: true, options: signedColleagues }],
      check: (v) => tooLong(v[0], 1000, 'Situation and what is pending|Situation et points en attente'),
      async submit({ values, key }) {
        await post(`${N}/handover-notes`, { toRole: TO_COLLEAGUE, toUserId: values[1], body: oneLine(values[0]) }, key);
        return { kind: 'sent' };
      },
    },
  },
  rowActions: {
    'Accept handover': {
      needs: HO_NOTES,
      when: (r) => waiting(r) && (hoOf(r).kind === 'note' || can('nursing_handover:acknowledge')),
      check: (v) => (v[0] === 'Yes' ? [] : ['Read the handover first. It is accepted only with "Yes".|Lisez d’abord la transmission. Elle n’est acceptée qu’avec « Oui ».']),
      async submit({ row, key, ctx }) {
        const x = rawOf<HoRow>(row);
        await told(post(x.kind === 'patient' ? `${N}/handovers/${seg(x.h.handoverId)}/acknowledge` : `${N}/handover-notes/${seg(x.n.noteId)}/acknowledge`, {}, key), HANDOVER_REFUSED, ctx.lang);
        return { kind: 'sent' };
      },
    },
    'Send back|Renvoyer': {
      needs: ['nursing_handover:acknowledge'],
      when: (r) => waiting(r) && hoOf(r).kind === 'patient',
      fields: [{ l: 'Reason|Motif', ty: 'select', req: true, o: NURSING_REASONS.handover.map((x): Bi => `${x.en}|${x.fr}`) }],
      async submit({ values, row, key, ctx }) {
        const x = rawOf<HoRow>(row);
        if (x.kind !== 'patient') throw new Error('not a patient handover');
        await told(post(`${N}/handovers/${seg(x.h.handoverId)}/reject`, { reasonCode: NURSING_REASONS.handover.find((r) => r.en === values[0])!.code }, key), HANDOVER_REFUSED, ctx.lang);
        return { kind: 'sent' };
      },
    },
    'Handover sheet': sheet,
    'Shift nursing report': { kind: 'missing', why: 'The hospital’s system does not make a shift report for the phone yet.|Le système de l’hôpital ne produit pas encore de rapport de service pour le téléphone.' },
    // The whole ward is handed over from the page, not from one patient's handover.
    'Hand over the whole ward': { kind: 'missing', why: 'Use the button at the top of the page.|Utilisez le bouton en haut de la page.', when: () => false },
  },
};
const wardHandover: ScreenWire = {
  ...handover,
  actions: {
    ...handover.actions,
    'Hand over the whole ward|Transmettre tout le service': {
      needs: ['nursing_handover:submit+bed:read'],
      note: 'Every patient in a bed of this ward is handed over with this text. Your colleague accepts it.|Chaque patient hospitalisé dans cette unité est transmis avec ce texte. Votre collègue l’accepte.',
      fields: [
        { l: 'Ward|Unité', ty: 'select', req: true, options: wards }, { l: 'Ward summary|Synthèse du service', ty: 'textarea', req: true },
        { l: 'What must be done next|Ce qui reste à faire', ty: 'textarea', req: true }, { l: 'Hand over to|Remettre à', ty: 'select', req: true, options: signedColleagues },
      ],
      check: (v) => [...tooLong(v[1], 1000, 'Ward summary|Synthèse du service'), ...tooLong(v[2], 1000, 'What must be done next|Ce qui reste à faire')],
      async submit({ values, key, ctx }) {
        const text = oneLine(values[1]);
        const r = (await told(post(`${N}/handovers/ward`, { wardId: values[0], receiverId: values[3], generalMessage: text, situation: text, recommendation: oneLine(values[2]) }, key), HANDOVER_REFUSED, ctx.lang)) as { leftOut?: unknown[] } | null;
        const n = r?.leftOut?.length ?? 0;
        return n ? { kind: 'sent', message: `Sent. Patients not in this handover: ${n}. An earlier handover still waits for its receiver, or they are no longer in a bed of this ward.|Envoyé. Patients hors de cette transmission : ${n}. Une transmission précédente attend encore son destinataire, ou ils n’occupent plus de lit dans ce service.` } : { kind: 'sent' };
      },
    },
  },
};

// ---------------------------------------------------------------- incidents and faults

type Incident = {
  incidentId: string; number: string | number; category: string; severity: string; description: string; immediateAction?: string | null; place?: string | null; occurredAt?: string | null; reportedAt: string;
  reportedByMe: boolean; status: string; whyItHappened?: string | null; version: number;
};
const KINDS: Record<string, Bi> = {
  PATIENT_FALL: 'Patient fall|Chute d’un patient', MEDICATION_ERROR: 'Medication error|Erreur de médicament', WRONG_PATIENT_OR_RECORD: 'Wrong patient or record|Mauvais patient ou dossier',
  NEEDLESTICK_INJURY: 'Needlestick injury|Blessure par piqûre d’aiguille', EQUIPMENT_FAILURE: 'Equipment failure|Panne de matériel', MISSED_OR_DELAYED_CARE: 'Missed or delayed care|Soin manqué ou retardé',
  VIOLENCE_OR_ABUSE: 'Violence or abuse|Violence ou mauvais traitements', NEAR_MISS: 'Near miss|Presque-accident', PRIVACY_BREACH: 'Privacy breach|Atteinte à la confidentialité', OTHER: 'Other|Autre',
};
const HARM: Record<string, Bi> = { NO_HARM: 'No harm|Sans dommage', MINOR: 'Minor|Léger', MODERATE: 'Moderate|Modéré', SEVERE: 'Severe|Grave', DEATH: 'Death|Décès' };
const codeFor = (map: Record<string, Bi>, english: string) => Object.keys(map).find((k) => map[k].split('|')[0] === english)!;
const INCIDENT_STATUS: Record<string, { label: Bi; tone: Tone }> = { REPORTED: { label: 'Reported|Signalé', tone: 'warn' }, ASSIGNED: { label: 'Under review|En cours d’examen', tone: 'info' }, CLOSED: { label: 'Closed|Clos', tone: 'ok' } };
const I = 'clinical/incidents';
/** clinical-core IncidentJdbc and IncidentDraftsAndAdditions. */
const REPORT: Needs = ['incident:report'], OWN: Needs = ['incident:read', 'incident:report'], WHOLE = 'incident:read_unit';
/** The reports of the whole hospital for a job that may read them, else the person's own. */
const readable = async () => (can(WHOLE) ? await ifAllowed(incidents('unit')) : null) ?? (await incidents('mine'));
const incidentRow = (x: Incident, l: Lang): WireRow => ({
  id: x.incidentId, title: `${say(KINDS[x.category] ?? words(x.category), l)} · ${x.number}`, sub: join(showDateTime(x.occurredAt ?? x.reportedAt, l), x.place), status: INCIDENT_STATUS[x.status] ?? { label: words(x.status), tone: 'plain' },
  facts: [['What happened|Ce qui s’est passé', x.description], ['Harm|Dommage', say(HARM[x.severity] ?? words(x.severity), l)], ['Done at once|Fait aussitôt', x.immediateAction], ['Why it happened|Cause probable', x.whyItHappened], ['Reported|Signalé', showDateTime(x.reportedAt, l)]], raw: x,
});
const incidents = async (scope: 'unit' | 'mine') => (await get<{ incidents?: Incident[] }>(I, { scope, limit: 100 })).incidents ?? [];
const incidentOf = (r: WireRow) => r.raw as Incident;
const followUp: FormWire & { when: (r: WireRow) => boolean } = {
  needs: REPORT,
  when: (r) => incidentOf(r).status !== 'CLOSED',
  check: (v) => tooLong(v[0], 1000, 'Action taken|Action menée'),
  async submit({ values, row, key }) { await post(`${I}/${seg(rawOf<Incident>(row).incidentId)}/additions`, { text: oneLine(values[0]) }, key); return { kind: 'sent' }; },
};
const harmField = { l: 'Harm done|Dommage causé' as Bi, ty: 'select', req: true, o: Object.values(HARM) };

const incidentScreen: ScreenWire = {
  needs: [...OWN, WHOLE],
  list: {
    load: async (ctx) => (await readable()).map((x) => incidentRow(x, ctx.lang)),
    empty: 'No incident reported.|Aucun incident signalé.',
  },
  actions: {
    'Report an incident': {
      needs: REPORT,
      fields: [
        { l: 'Kind|Nature', ty: 'select', req: true, o: Object.values(KINDS) }, { l: 'What happened|Ce qui s’est passé', ty: 'textarea', req: true },
        { l: 'Why it happened|Cause probable', ty: 'textarea', req: true }, harmField,
      ],
      check: (v) => [...tooLong(v[1], 1000, 'What happened|Ce qui s’est passé'), ...tooLong(v[2], 1000, 'Why it happened|Cause probable')],
      async submit({ values, key }) {
        await post(I, { category: codeFor(KINDS, values[0]), severity: codeFor(HARM, values[3]), description: oneLine(values[1]), whyItHappened: oneLine(values[2]) }, key);
        return { kind: 'sent' };
      },
    },
  },
  rowActions: {
    'Add follow-up': followUp,
    'Close after review': {
      needs: ['incident:manage'],
      when: (r) => incidentOf(r).status !== 'CLOSED' && !incidentOf(r).reportedByMe,
      check: (v) => (oneLine(`${v[0]} ${v[1]}`).length > 960 ? ['Both answers together: at most 960 characters.|Les deux réponses ensemble : 960 caractères au plus.'] : []),
      async submit({ values, row, key, ctx }) {
        const x = rawOf<Incident>(row);
        await post(`${I}/${seg(x.incidentId)}/close`, { expectedVersion: x.version, note: `${say('Cause|Cause', ctx.lang)}: ${oneLine(values[0])} ${say('Changes|Mesures', ctx.lang)}: ${oneLine(values[1])}` }, key);
        return { kind: 'sent' };
      },
    },
    'Incident report': {
      kind: 'doc',
      async load(ctx, row) {
        const x = rawOf<Incident>(row);
        return { number: String(x.number), facts: [['Kind|Nature', say(KINDS[x.category] ?? words(x.category), ctx.lang)], ['When|Quand', showDateTime(x.occurredAt ?? x.reportedAt, ctx.lang)], ['Place|Lieu', x.place], ...(row!.facts ?? []), ['State|État', say(row!.status!.label, ctx.lang)]] };
      },
    },
  },
};

const FAULT: ScreenWire = {
  needs: OWN,
  list: {
    load: async (ctx) => (await incidents('mine')).filter((x) => x.category === 'EQUIPMENT_FAILURE').map((x) => incidentRow(x, ctx.lang)),
    empty: 'You have not reported a fault.|Vous n’avez signalé aucune panne.',
  },
  actions: {
    'Report a fault|Signaler une panne': {
      needs: REPORT,
      note: 'This goes to the hospital’s incident list. It does not call the maintenance team yet: if a patient is at risk, tell them yourself now.|Ceci va dans la liste des incidents de l’hôpital. L’équipe de maintenance n’est pas encore prévenue : si un patient est en danger, prévenez-la vous-même tout de suite.',
      fields: [{ l: 'What is wrong|Panne constatée', ty: 'textarea', req: true }, { l: 'Can it harm a patient|Risque pour un patient', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }, harmField],
      check: (v) => tooLong(v[0], 940, 'What is wrong|Panne constatée'),
      async submit({ values, key, ctx }) {
        const risk = values[1] === 'Yes' ? 'Can harm a patient: yes|Risque pour un patient : oui' : 'Can harm a patient: no|Risque pour un patient : non';
        await post(I, { category: 'EQUIPMENT_FAILURE', severity: codeFor(HARM, values[2]), description: `${oneLine(values[0])} (${say(risk, ctx.lang)})` }, key);
        return { kind: 'sent' };
      },
    },
  },
  rowActions: {
    'Add follow-up|Ajouter un suivi': { ...followUp, fields: [{ l: 'Action taken|Action menée', ty: 'textarea', req: true }] },
    // Drawn on a record, but a new fault belongs to the page.
    'Report a fault': { kind: 'missing', why: 'Use the button at the top of the page.|Utilisez le bouton en haut de la page.', when: () => false },
    'Shift nursing report': { kind: 'missing', why: 'This document is not made from a fault.|Ce document ne se fait pas à partir d’une panne.' },
    'Imaging report': { kind: 'missing', why: 'This document is not made from a fault.|Ce document ne se fait pas à partir d’une panne.' },
  },
};

const NO_WARD = ['reception', 'records', 'insurance', 'bloodbank', 'biomedical', 'kitchen'];
export const CARE_SCREENS = {
  'w-tasks': tasksScreen, 'w-handover': wardHandover, ...Object.fromEntries(NO_WARD.map((d) => [`${d}:w-handover`, handover])),
  'w-incidents': incidentScreen, 'w-report-a-fault': FAULT,
};

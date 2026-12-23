/**
 * Drawing 20, staff phone registers: the real lists and actions behind register20.tsx. Every call reuses an API the app's native screens
 * already use (src/ward/api, src/g9/api, src/round/api, src/self/api, src/consult/results), through the same gateway client, sign-in and
 * Idempotency-Key. A write that cannot reach the server (no network) is kept in the phone's queue (src/api/offline.ts) with the SAME key,
 * so a replay after the network comes back can never make a duplicate; 409/422 are never replayed, they wait for a person.
 * What has no route on the server yet is answered by `unavailable`, with the reason; nothing is ever faked as sent.
 */
import { ApiError } from '../api/client';
import { enqueue, currentAuthor, countWaiting, listQueued, discardQueued, triggerFlush, type QueuedWrite } from '../api/offline';
import { mx, seg, type Service } from '../medicuria/gateway';
import { hospitalToday, setWireZone, showTime } from './wire/util';
import { getMyTasks, getStaffDirectory, type NursingTask } from '../ward/api';
import { getAlerts, markRead, type StaffAlert } from '../g9/api';
import { myRound, type RoundRow } from '../round/api';
import { myLeave, requestMyLeave, staffDirectory, type MyLeave } from '../self/api';
import { acknowledgeCritical, acknowledgeImagingReport, criticalValue, imagingResults, openCritical } from '../consult/results';

export type Row = { key: string; cells: string[]; raw: unknown };
export type Outcome = { kind: 'sent' } | { kind: 'queued' } | { kind: 'unavailable'; why: string } | { kind: 'open'; route: string };
type Lang = 'en' | 'fr';

const short = (id?: string | null) => (id ? String(id).slice(0, 8) : '—');
/** An instant on the hospital's clock. The services answer in UTC, one hour behind Douala: cutting the text showed the wrong hour. */
const known = (iso?: string | null): iso is string => !!iso && !Number.isNaN(Date.parse(iso));
const hospitalDay = (iso?: string | null) => (known(iso) ? hospitalToday(new Date(iso)) : undefined);
const hospitalTime = (iso?: string | null) => (known(iso) ? showTime(iso, 'en') : undefined);
const hm = (iso?: string | null) => (known(iso) ? `${hospitalDay(iso)} ${hospitalTime(iso)}` : '—');
const day = (iso?: string | null) => (iso ? String(iso).slice(0, 10) : '—');

/** Offline-safe write: same Idempotency-Key now and at replay. Network failure (status 0) queues; any other error is thrown to the screen. */
export async function write(service: Service, method: QueuedWrite['method'], path: string, body: unknown, key: string): Promise<Outcome> {
  // Whoever presses the button is the author, even if somebody else has signed in by the time the send gives up.
  const author = await currentAuthor();
  try {
    await mx.command(service, method, path, body, key);
    return { kind: 'sent' };
  } catch (e) {
    if (e instanceof ApiError && e.status === 0) {
      await enqueue({ cid: key, method, path: `${service}/${path.replace(/^\/+/, '')}`, body,
        headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'Idempotency-Key': key }, born_at: Date.now(), ...author });
      return { kind: 'queued' };
    }
    throw e;
  }
}

type HrProfile = { linked: boolean; employment?: { givenName?: string | null; familyName?: string | null; staffNumber?: string | null; positionTitle?: string | null } | null;
  profile?: { workPhone?: string | null; languages?: string[] | null } | null;
  credentials?: { id: string; kind?: string; title?: string | null; number?: string | null; expiresOn?: string | null; status?: string | null; version?: number }[] };
type Card = { status: string; revision?: number; issuedAt?: string | null };
type Workday = { date: string; timeZone?: string; attendance: { startsAt: string | null; endsAt: string | null; status: string | null }[]; lastGate: { enteredAt: string; exitedAt: string | null } | null };

/** The list of one register, from its service. */
export async function loadRows(id: string, lang: Lang): Promise<Row[]> {
  switch (id) {
    case 'r20-tasks':
      return (await getMyTasks()).map((t) => ({ key: t.taskId, cells: [t.description, short(t.patientId), hm(t.dueAt)], raw: t }));
    case 'r20-alerts':
      return (await getAlerts()).map((a) => ({ key: a.id, cells: [a.title ?? a.kind ?? '—', a.body ?? '—', hm(a.created_at)], raw: a }));
    case 'r20-rounds':
      return (await myRound()).rows.map((r) => ({ key: r.encounterId, cells: [short(r.patientId), r.stage, hm(r.updatedAt)], raw: r }));
    case 'r20-card': {
      const [c, p] = await Promise.all([mx.get<Card>('hr', 'hr/me/card'), mx.get<HrProfile>('hr', 'hr/me/profile')]);
      const e = p.employment ?? {};
      return [{ key: 'card', cells: [[e.givenName, e.familyName].filter(Boolean).join(' ') || '—', e.staffNumber ?? '—', e.positionTitle ?? '—', c.status], raw: c }];
    }
    case 'r20-gate': {
      const w = await mx.get<Workday>('hr', 'hr/me/workday');
      if (w.timeZone) setWireZone(w.timeZone); // the hospital's own setting, as the attendance service uses it
      const rows: Row[] = w.attendance.map((a, i) => ({ key: `a${i}`, cells: [w.date, hm(a.startsAt), hm(a.endsAt), a.status ?? '—'], raw: a }));
      if (w.lastGate) rows.push({ key: 'gate', cells: [hospitalDay(w.lastGate.enteredAt) ?? w.date, hm(w.lastGate.enteredAt), hm(w.lastGate.exitedAt), lang === 'fr' ? 'Entrée' : 'Gate'], raw: w.lastGate });
      return rows;
    }
    case 'r20-leave': {
      const l: MyLeave = await myLeave();
      if (!l.linked) throw new ApiError(422, lang === 'fr' ? 'Votre connexion n’est pas encore liée à un dossier du personnel.' : 'Your sign-in is not yet linked to a staff record.');
      return (l.requests ?? []).map((r) => ({ key: r.id, cells: [r.leaveType, day(r.fromDate), day(r.toDate), r.status], raw: r }));
    }
    case 'r20-myresults': {
      const [crit, img] = await Promise.all([openCritical(), imagingResults()]);
      return [
        ...crit.filter((c) => c.canAcknowledge !== false).map((c) => ({ key: `c:${c.notificationId}`, cells: [short(c.patientId), c.testCode ?? c.analyteCode ?? '—', criticalValue(c, lang)], raw: c })),
        ...img.map((r) => ({ key: `i:${r.versionId}`, cells: [short(r.patientId), r.procedureDisplay ?? r.modalityCode ?? '—', r.criticalFinding ? (lang === 'fr' ? 'Critique' : 'Critical') : (lang === 'fr' ? 'Validé' : 'Verified')], raw: r })),
      ];
    }
    case 'r20-certs':
      return ((await mx.get<HrProfile>('hr', 'hr/me/profile')).credentials ?? []).map((c) => ({ key: c.id, cells: [c.title ?? c.kind ?? '—', c.number ?? '—', day(c.expiresOn)], raw: c }));
    case 'r20-directory':
      return (await staffDirectory()).map((d) => ({ key: d.id, cells: [d.displayName ?? '—', d.role ?? '—', d.department ?? '—', '—'], raw: d }));
    case 'r20-profile': {
      const p = await mx.get<HrProfile>('hr', 'hr/me/profile');
      return [{ key: 'me', cells: [p.profile?.workPhone ?? '—', lang === 'fr' ? 'Français' : 'English', '—'], raw: p }];
    }
    case 'r20-proxies': {
      // Family access (portal service through the phone gateway): open requests, then active grants that can be removed.
      type Req = { id: string; person_name?: string; relationship_code?: string; evidence_text?: string; scopes?: string[]; until_date?: string; status?: string; version?: number; requested_by?: string };
      type Grant = { id: string; relationship_code?: string; evidence_ref?: string; scopes?: string[]; expires_at?: string; status?: string; version?: number };
      const [reqs, grants] = await Promise.all([mx.get<Req[]>('portal', 'portal/proxy-requests', { limit: 100 }), mx.get<Grant[]>('portal', 'portal/proxy-grants', { limit: 100 })]);
      return [
        ...reqs.filter((r) => r.status === 'PENDING').map((r) => ({ key: `r:${r.id}`, cells: [r.person_name ?? '—', r.relationship_code ?? '—', r.evidence_text ?? '—', (r.scopes ?? []).join(', '), day(r.until_date)], raw: r })),
        ...grants.filter((g) => g.status === 'ACTIVE').map((g) => ({ key: `g:${g.id}`, cells: [lang === 'fr' ? 'Accès actif' : 'Active access', g.relationship_code ?? '—', g.evidence_ref ?? '—', (g.scopes ?? []).join(', '), day(g.expires_at)], raw: g })),
      ];
    }
    case 'r20-queuedisplay': {
      // Numbers and doors only (clinical-core queue-calls display, never a name): every consultation point of the facility.
      type Point = { pointId: string; nameEn?: string; nameFr?: string; door?: string | null };
      type Display = { point: Point; called: { callId: string; queueNumber: string; door?: string | null; outcome?: string | null; stage?: string | null }[]; waiting: number };
      const pts = await mx.get<{ points?: Point[] }>('clinical', 'triage/queue-calls/points');
      const points = pts.points ?? [];
      const boards = await Promise.all(points.map((p) => mx.get<Display>('clinical', `triage/queue-calls/display/${seg(p.pointId)}`)));
      return boards.flatMap((b) => [
        ...b.called.map((c) => ({ key: c.callId, cells: [c.queueNumber, c.door ?? b.point.door ?? (lang === 'fr' ? b.point.nameFr : b.point.nameEn) ?? '—', c.outcome ?? c.stage ?? (lang === 'fr' ? 'Appelé' : 'Called')], raw: c })),
        { key: `w:${b.point.pointId}`, cells: [`${b.waiting}`, (lang === 'fr' ? b.point.nameFr : b.point.nameEn) ?? '—', lang === 'fr' ? 'En attente' : 'Waiting'], raw: b.point },
      ]);
    }
    case 'r20-devsync':
      return (await listQueued()).map((q) => ({ key: q.cid, cells: [q.path, hm(new Date(q.born_at).toISOString()), q.blocked_reason ? `${lang === 'fr' ? 'Bloquée' : 'Blocked'}: ${q.blocked_reason}` : (lang === 'fr' ? 'En attente' : 'Waiting')], raw: q }));
    default:
      throw new ApiError(0, 'unavailable');
  }
}

/** Colleagues for "Hand to colleague": the same directory the native handover screen uses (rows with a sign-in reference). */
export const colleagues = () => getStaffDirectory();

export type ActCtx = { reason: string; key: string; colleague?: string | null; lang: Lang };

/** One drawn action on a chosen row. */
export async function runAction(id: string, action: string, row: Row | null, c: ActCtx): Promise<Outcome> {
  const fr = c.lang === 'fr';
  const need = (): never => { throw new ApiError(422, fr ? 'Choisissez une ligne.' : 'Choose a row.'); };
  const a = action.split('|')[0];
  switch (`${id}:${a}`) {
    case 'r20-tasks:Done': {
      const t = (row ?? need()).raw as NursingTask;
      return write('clinical', 'POST', `clinical/nursing/tasks/${seg(t.taskId)}/perform`, { commandId: c.key, expectedVersion: t.version, ...(c.reason.trim() ? { note: c.reason.trim() } : {}) }, c.key);
    }
    case 'r20-tasks:Start': {
      const t = (row ?? need()).raw as NursingTask;
      return write('clinical', 'POST', `clinical/nursing/tasks/${seg(t.taskId)}/accept`, { commandId: c.key, expectedVersion: t.version }, c.key);
    }
    case 'r20-tasks:Hand to colleague': {
      const t = (row ?? need()).raw as NursingTask;
      if (!c.colleague) throw new ApiError(422, fr ? 'Choisissez le collègue.' : 'Choose the colleague.');
      // The reason is kept as a task comment (its own command id, derived from the action key), then the task is assigned.
      const commentKey = `${c.key.slice(0, 24)}c${c.key.slice(25)}`;
      const first = await write('clinical', 'POST', `clinical/nursing/tasks/${seg(t.taskId)}/comments`, { commandId: commentKey, body: c.reason.trim() }, commentKey);
      const second = await write('clinical', 'POST', `clinical/nursing/tasks/${seg(t.taskId)}/assign`, { commandId: c.key, expectedVersion: t.version, assigneeId: c.colleague }, c.key);
      return first.kind === 'queued' || second.kind === 'queued' ? { kind: 'queued' } : second;
    }
    case 'r20-alerts:I have read it and will act': {
      const al = (row ?? need()).raw as StaffAlert;
      await markRead([al.id]);
      return { kind: 'sent' };
    }
    case 'r20-myresults:Mark reviewed': {
      const r = row ?? need();
      if (r.key.startsWith('c:')) await acknowledgeCritical(r.key.slice(2), c.reason);
      else await acknowledgeImagingReport(r.key.slice(2));
      return { kind: 'sent' };
    }
    case 'r20-leave:Withdraw': {
      const l = (row ?? need()).raw as { id: string; version?: number };
      return write('hr', 'POST', `hr/me/leave-requests/${seg(l.id)}/withdraw`, { expectedVersion: l.version ?? 1, reason: c.reason.trim() }, c.key);
    }
    case 'r20-certs:Send the renewal':
      // A renewal is a new credential entry (PENDING) that HR verifies; open the form below with this row's details.
      return { kind: 'unavailable', why: fr ? 'Saisissez la nouvelle attestation avec « Ajouter » : elle part en vérification aux RH.' : 'Enter the renewed certificate with “Add”: it goes to HR for checking.' };
    case 'r20-devsync:Send now':
      await triggerFlush(true);
      return (await countWaiting()).pending === 0 ? { kind: 'sent' } : { kind: 'queued' };
    case 'r20-devsync:Discard': {
      const q = (row ?? need()).raw as QueuedWrite;
      await discardQueued(q.cid);
      return { kind: 'sent' };
    }
    case 'r20-alerts:Not my patient: forward': {
      const al = (row ?? need()).raw as StaffAlert;
      if (!c.colleague) throw new ApiError(422, fr ? 'Choisissez le collègue.' : 'Choose the colleague.');
      return write('operations', 'POST', `operations/connectors/M37/${seg(al.id)}/forward`, { commandId: c.key, toStaffId: c.colleague, reason: c.reason.trim() }, c.key);
    }
    case 'r20-card:Report the card lost':
      return write('hr', 'POST', 'hr/me/requests', { kind: 'CARD_LOST', reason: c.reason.trim() }, c.key);
    case 'r20-gate:Ask a correction': {
      const r = row ?? need();
      const at = r.raw as { startsAt?: string | null; endsAt?: string | null; enteredAt?: string | null; exitedAt?: string | null };
      // The service takes a day and times on the hospital's clock (LocalDate, LocalTime), never UTC times.
      return write('hr', 'POST', 'hr/me/requests', { kind: 'ATTENDANCE_CORRECTION', reason: c.reason.trim(), workDate: r.cells[0], clockIn: hospitalTime(at.startsAt ?? at.enteredAt), clockOut: hospitalTime(at.endsAt ?? at.exitedAt) }, c.key);
    }
    case 'r20-proxies:Approve after checking':
    case 'r20-proxies:Refuse': {
      const r = row ?? need();
      if (!r.key.startsWith('r:')) throw new ApiError(422, fr ? 'Choisissez une demande en attente.' : 'Choose a waiting request.');
      const q = r.raw as { id: string; version?: number };
      const accept = a.startsWith('Approve');
      return write('portal', 'POST', `portal/proxy-requests/${seg(q.id)}/decide`, { expectedVersion: q.version ?? 1, accept, reason: accept ? null : c.reason.trim() }, c.key);
    }
    case 'r20-proxies:Remove access': {
      const r = row ?? need();
      if (!r.key.startsWith('g:')) throw new ApiError(422, fr ? 'Choisissez un accès actif.' : 'Choose an active access.');
      const g = r.raw as { id: string; version?: number };
      // The portal keeps a reason code on a revoked grant; the words typed are the staff member's own justification on screen.
      return write('portal', 'POST', `portal/proxy-grants/${seg(g.id)}/revoke`, { expectedVersion: g.version ?? 1, reason: 'STAFF_REMOVED' }, c.key);
    }
    case 'r20-rounds:Sign':
    case 'r20-rounds:Discard draft':
      return { kind: 'open', route: '/ward-round' };
    default:
      return { kind: 'unavailable', why: UNAVAILABLE[`${id}:${a}`]?.[c.lang] ?? (fr ? 'Ce service n’a pas encore cette action.' : 'This service does not offer this action yet.') };
  }
}

/** Drawn actions whose server route does not exist; the reason is shown, nothing is sent. */
const UNAVAILABLE: Record<string, Record<Lang, string>> = {
  'r20-gate:Clock out': { en: 'This hospital records attendance at the gate reader, not from the phone.', fr: 'Cet hôpital enregistre la présence au lecteur de l’entrée, pas depuis le téléphone.' },
  'r20-profile:Change': { en: 'Use “Open the connected screen”: the profile screen saves your telephone.', fr: 'Utilisez « Ouvrir l’écran connecté » : l’écran du profil enregistre votre téléphone.' },
};

/** One drawn "create" form. Values are in the drawn field order. */
export async function runCreate(id: string, v: string[], pick: number[], key: string, lang: Lang, extra?: { leaveTypes?: { id: string; code: string }[] }): Promise<Outcome> {
  const fr = lang === 'fr';
  switch (id) {
    case 'r20-leave': {
      const kinds = ['ANNUAL', 'SICK', 'FAMILY'];
      // Family leave is kept as FAMILY… or as COMPASSIONATE, as the hospital set it up.
      const want = pick[0] === 2 ? ['FAMILY', 'COMPASSIONATE'] : [kinds[pick[0]]];
      const lt = (extra?.leaveTypes ?? (await myLeave()).leaveTypes ?? []).find((t) => want.some((w) => t.code.toUpperCase().startsWith(w)));
      if (!lt) throw new ApiError(422, fr ? 'Ce type de congé n’existe pas dans cet hôpital.' : 'This kind of leave is not set up at this hospital.');
      try {
        await requestMyLeave({ leaveTypeId: lt.id, fromDate: v[1].trim(), toDate: v[2].trim() }, key);
        return { kind: 'sent' };
      } catch (e) {
        if (e instanceof ApiError && e.status === 0) return write('hr', 'POST', 'hr/me/leave-requests', { leaveTypeId: lt.id, fromDate: v[1].trim(), toDate: v[2].trim() }, key);
        throw e;
      }
    }
    case 'r20-certs':
      return write('hr', 'POST', 'hr/me/credentials', { kind: 'CERTIFICATE', title: v[0].trim(), number: v[1].trim() || undefined, issuer: v[3].trim(), expiresOn: v[2].trim() || undefined, documentRef: v[4].trim() || undefined }, key);
    case 'r20-tasks':
    case 'r20-rounds':
      // A task or a note belongs to a visit; the native screen picks the visit first.
      return { kind: 'open', route: id === 'r20-tasks' ? '/my-tasks' : '/ward-round' };
    case 'r20-gate':
      return { kind: 'unavailable', why: UNAVAILABLE['r20-gate:Clock out'][lang] };
    default:
      return { kind: 'unavailable', why: fr ? 'Ce service n’a pas encore ce formulaire.' : 'This service does not take this form yet.' };
  }
}

export type { RoundRow };

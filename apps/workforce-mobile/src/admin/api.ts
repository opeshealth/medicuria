/**
 * IT administrator (job "IT administrator", app role admin) calls through the mobile gateway: mx(service, rest) -> <service>/api/v1/<rest>.
 * Every call is checked by the service; a refusal (403/409/422/503) is shown on the screen, never hidden or retried silently.
 * Commands send the commandId as the Idempotency-Key (gateway mx.command); reuse it only to retry the same command.
 *
 * Sources (Java):
 *  hr-payroll-core     org/medicuria/hr/Api.java                      GET /hr/staff (m24:staff_read), GET /hr/staff/{id}, GET /hr/staff-directory,
 *                                                                     POST /hr/staff/{id}/badge, /badge/revoke (m24:staff_manage; the server says canManageBadge)
 *  reliability-core    org/medicuria/reliability/Api.java             /reliability/incidents (list/get m40:health_read; commands m40:incident_manage),
 *                                                                     /reliability/backups (m40:backup_read), /reliability/backup-schedule, POST /reliability/backup-runs (m40:backup_create)
 *  analytics-core      org/medicuria/analytics/Api.java               GET /analytics/reports, /analytics/runs, /analytics/runs/{id} (m28:report_read)
 *  audit-core          org/medicuria/auditcore/AuditApi.java          GET /audit/events (m34:search), /audit/streams/{id}/timeline and /verify (m34:timeline)
 *  privacy-core        org/medicuria/privacy/PrivacyApi.java          GET /privacy/cases (m32:read)
 */
import { idempotencyKey, mx, seg } from '../medicuria/gateway';
import { ApiError } from '../api/client';
import { afterSend } from '../drawn/wire/util';

/**
 * Sends one entry at a time. The same entry keeps its key after a lost answer, so a repeat is never recorded twice; a changed entry,
 * a success or a clear refusal takes a new key. False: a second tap while the first is still on its way, nothing was sent.
 */
export function oneSend() {
  let last: { entry: string; key: string } | null = null, busy = false;
  return async (entry: string, work: (key: string) => Promise<unknown>): Promise<boolean> => {
    if (busy) return false;
    busy = true;
    if (last?.entry !== entry) last = { entry, key: idempotencyKey() };
    try { await work(last.key); last = null; return true; } catch (e) {
      if (e instanceof ApiError && afterSend(e.status) === 'refused') last = null;
      throw e;
    } finally { busy = false; }
  };
}

/** States and kinds the services send as codes, in words. */
const CODE_WORDS: Record<string, [string, string]> = {
  OPEN: ['Open', 'Ouvert'], CLOSED: ['Closed', 'Clos'], ACKNOWLEDGED: ['Taken in charge', 'Pris en charge'], MITIGATING: ['Being repaired', 'En réparation'], MITIGATED: ['Repaired, to confirm', 'Réparé, à confirmer'], RESOLVED: ['Solved', 'Résolu'],
  DECLARED: ['Declared', 'Déclaré'], STATUS: ['New state', 'Nouvel état'], NOTE: ['Note', 'Note'], ACTION: ['Action', 'Action'], ESCALATION: ['Escalated', 'Escalade'], ACK: ['Taken in charge', 'Pris en charge'], ASSIGN: ['Given to someone', 'Attribution'],
  RECORDED: ['Made, to check', 'Faite, à vérifier'], VERIFIED: ['Checked', 'Vérifié'], VERIFICATION_FAILED: ['Check failed', 'Vérification échouée'], FULL: ['Full backup', 'Sauvegarde complète'], INCREMENTAL: ['Changes only', 'Changements seulement'], WAL_ARCHIVE: ['Continuous copy', 'Copie continue'],
  ONBOARDING: ['Not started yet', 'Pas encore en service'], ACTIVE: ['Active', 'Actif'], SUSPENDED: ['Suspended', 'Suspendu'], TERMINATED: ['Left', 'Parti'],
  REQUESTED: ['Waiting for approval', 'En attente d’approbation'], APPROVED: ['Approved', 'Approuvé'], REJECTED: ['Refused', 'Refusé'], APPLIED: ['In effect', 'En vigueur'], CANCELLED: ['Cancelled', 'Annulé'],
  ACTIVATE: ['Start work', 'Prise de service'], SUSPEND: ['Suspension', 'Suspension'], REINSTATE: ['Return to work', 'Réintégration'], TRANSFER: ['Move to another department', 'Mutation'], TERMINATE: ['End of employment', 'Fin d’emploi'], REHIRE: ['Hired again', 'Réembauche'],
  QUEUED: ['Waiting', 'En attente'], RUNNING: ['Under way', 'En cours'], COMPLETED: ['Done', 'Terminé'], SUCCEEDED: ['Done', 'Terminé'], FAILED: ['Failed', 'Échec'], READY: ['Ready', 'Prêt'], EXPIRED: ['Expired', 'Expiré'], DRAFT: ['Being prepared', 'En préparation'], RETIRED: ['No longer used', 'Plus utilisé'],
  SUCCESS: ['Done', 'Fait'], DENIED: ['Refused', 'Refusé'], ERROR: ['Failed', 'Échec'],
  SEV1: ['The hospital is stopped', 'L’hôpital est à l’arrêt'], SEV2: ['A department is stopped', 'Un service est à l’arrêt'], SEV3: ['Work is slowed', 'Le travail est ralenti'], SEV4: ['Small problem', 'Petit problème'],
};
/** A code not listed above is read as plain words ("BADGE_ISSUED" is "Badge issued"). */
export const codeWord = (code: string | null | undefined, lang: 'en' | 'fr'): string => (!code ? '—' : CODE_WORDS[code]?.[lang === 'fr' ? 1 : 0]
  ?? code.replace(/[_.:-]+/g, ' ').trim().toLowerCase().replace(/^./, (c) => c.toUpperCase()));

export interface Page<T> { items: T[]; page: number; size: number; total: number }

// ---------------------------------------------------------------- HR staff (M24)

export interface StaffRow {
  id: string; staffId?: string | null; staffNumber?: string | null; givenName: string; familyName: string;
  status: string; classification?: string | null; departmentCode?: string | null; positionTitle?: string | null; hireDate?: string | null; /** False: the date is a placeholder, never shown. */ hireDateKnown?: boolean; version?: number;
}
export interface StaffDetail extends StaffRow {
  terminationDate?: string | null; lastEffectiveDate?: string | null; updatedAt?: string | null; canManageBadge?: boolean; badgeActive?: boolean;
  changes?: { id: string; kind: string; effectiveDate: string; status: string; reason?: string | null }[];
  history?: { eventId: string; action: string; fromStatus?: string | null; toStatus?: string | null; occurredAt: string }[];
}

export const staffList = (q?: string, page = 0, size = 25) => mx.get<Page<StaffRow>>('hr', 'hr/staff', { q: q?.trim() || undefined, page, size });
export const staffGet = (id: string) => mx.get<StaffDetail>('hr', `hr/staff/${seg(id)}`);

/** Only offered when GET /hr/staff/{id} answered canManageBadge (m24:staff_manage). */
export const issueBadge = (id: string, commandId = idempotencyKey()) =>
  mx.command<{ staffNumber?: string; scan?: string | null; revision?: number }>('hr', 'POST', `hr/staff/${seg(id)}/badge`, undefined, commandId);
export const revokeBadge = (id: string, commandId = idempotencyKey()) =>
  mx.command<{ status?: string; revision?: number }>('hr', 'POST', `hr/staff/${seg(id)}/badge/revoke`, undefined, commandId);

// ---------------------------------------------------------------- IT incidents (M40)

export const SEVERITIES = ['SEV1', 'SEV2', 'SEV3', 'SEV4'] as const;
export interface ItIncident {
  id: string; number?: string | number; title: string; severity: string; status: string; serviceKey?: string | null; impact: string;
  ownerId?: string | null; escalationLevel?: number; declaredAt: string; acknowledgedAt?: string | null; mitigatedAt?: string | null; resolvedAt?: string | null;
  version: number; ackOverdue?: boolean; ackSlaMinutes?: number; timeline?: { kind: string; text: string; actorId?: string; at: string }[];
}
export const incidentList = (status?: string, page = 0, size = 25) => mx.get<Page<ItIncident>>('reliability', 'reliability/incidents', { status, page, size });
export const incidentGet = (id: string) => mx.get<ItIncident>('reliability', `reliability/incidents/${seg(id)}`);
/** IncidentService.Declare {title<=200, severity SEV1..4, serviceKey?, impact<=500}. */
export const incidentDeclare = (b: { title: string; severity: string; impact: string }, commandId = idempotencyKey()) =>
  mx.command<ItIncident>('reliability', 'POST', 'reliability/incidents', b, commandId);
export const incidentAcknowledge = (id: string, expectedVersion: number, commandId = idempotencyKey()) =>
  mx.command<ItIncident>('reliability', 'POST', `reliability/incidents/${seg(id)}/acknowledgement`, { expectedVersion }, commandId);
/** to: MITIGATING | MITIGATED, text >= 5 characters. */
export const incidentStatus = (id: string, expectedVersion: number, to: 'MITIGATING' | 'MITIGATED', text: string, commandId = idempotencyKey()) =>
  mx.command<ItIncident>('reliability', 'POST', `reliability/incidents/${seg(id)}/status`, { expectedVersion, to, text }, commandId);
export const incidentNote = (id: string, text: string, kind: 'NOTE' | 'ACTION' = 'NOTE', commandId = idempotencyKey()) =>
  mx.command<ItIncident>('reliability', 'POST', `reliability/incidents/${seg(id)}/notes`, { kind, text }, commandId);
export const incidentEscalate = (id: string, expectedVersion: number, reason: string, commandId = idempotencyKey()) =>
  mx.command<ItIncident>('reliability', 'POST', `reliability/incidents/${seg(id)}/escalation`, { expectedVersion, reason }, commandId);

// ---------------------------------------------------------------- backups (M40)

export interface BackupRow {
  id: string; kind: string; snapshotId?: string; startedAt?: string; finishedAt: string; sizeBytes?: number; status: string;
  retentionUntil?: string; expired?: boolean; keyRef?: string;
}
export interface BackupSchedule { intervalHours: number; retentionDays: number; lastFullAt: string | null; nextDueAt: string; due: boolean; targets: string[] }
export const backupList = (page = 0, size = 25) => mx.get<Page<BackupRow>>('reliability', 'reliability/backups', { page, size });
export const backupSchedule = () => mx.get<BackupSchedule>('reliability', 'reliability/backup-schedule');
/** Same key-reference rule as apps/web/components/reliability/BackupRuns.tsx. */
export const KEY_REF = /^[a-z0-9][a-z0-9._-]{1,80}$/;
/** LogicalBackupService.CreateRequest {target, keyRef}: one encrypted full backup of one configured target. */
export const backupCreate = (target: string, keyRef: string, commandId = idempotencyKey()) =>
  mx.command<BackupRow>('reliability', 'POST', 'reliability/backup-runs', { target, keyRef }, commandId);

// ---------------------------------------------------------------- reports (M28)

export interface ReportDef { id: string; reportKey: string; versionNo: number; nameEn: string; nameFr?: string | null; metricKeys?: string[]; maxPeriodDays?: number; /** The right a person needs to run and read it. */ requiredPermission?: string; status: string; version?: number }
export interface RunSection { metricKey?: string; state?: string; title?: string; titleEn?: string; titleFr?: string; rows?: Record<string, unknown>[] }
export interface ReportRun {
  id: string; reportId?: string; reportKey?: string; nameEn?: string; nameFr?: string | null; status: string; periodStart?: string; periodEnd?: string;
  trigger?: string; createdAt?: string; finishedAt?: string | null; errorCode?: string | null; result?: { sections?: RunSection[] } | null;
}
export const reportList = (page = 0, size = 50) => mx.get<Page<ReportDef>>('analytics', 'analytics/reports', { page, size });
export const runList = (page = 0, size = 50) => mx.get<Page<ReportRun>>('analytics', 'analytics/runs', { page, size });
/** Fills in the reports that were asked for. The service has no clock of its own for this: like the web page, the person's phone asks for it. */
export const runsProcess = (key: string) => mx.command('analytics', 'POST', 'analytics/runs/process', {}, key);
export const runGet = (id: string) => mx.get<ReportRun>('analytics', `analytics/runs/${seg(id)}`);

// ---------------------------------------------------------------- audit (M34) and privacy (M32): raw rows, snake_case

export interface AuditEvent { id: string; stream_id: string; sequence: number; action: string; outcome: string; subject_ref?: string | null; source_actor?: string; occurred_at: string; recorded_at?: string; event_sha256?: string }
export const auditEvents = (limit = 25, offset = 0) => mx.get<AuditEvent[]>('audit', 'audit/events', { limit, offset });
export interface ChainCheck { verified: boolean; reason?: string; count?: number; headHash?: string }
export const auditVerify = (streamId: string) => mx.get<ChainCheck>('audit', `audit/streams/${seg(streamId)}/verify`);

export interface PrivacyCase { id: string; category: string; reason: string; status: string; created_at: string; closed_at?: string | null; close_reason?: string | null }
export const privacyCases = (status?: 'OPEN' | 'CLOSED', limit = 50, offset = 0) => mx.get<PrivacyCase[]>('privacy', 'privacy/cases', { status, limit, offset });

/** The seven kinds of privacy case (privacy-core Rules.java), in plain words. */
const PRIVACY_KINDS: Record<string, [string, string]> = {
  ACCESS: ['Access request', 'Demande d’accès'], CORRECTION: ['Correction request', 'Demande de rectification'], COMPLAINT: ['Complaint', 'Plainte'], INCIDENT: ['Privacy incident', 'Incident de confidentialité'],
  OBJECTION: ['Objection to a use', 'Opposition à un usage'], RESTRICTION: ['Request to limit use', 'Demande de limitation'], PORTABILITY: ['Request for a copy to take away', 'Demande de copie à emporter'],
};
export const privacyKind = (code: string, lang: 'en' | 'fr'): string => PRIVACY_KINDS[code]?.[lang === 'fr' ? 1 : 0] ?? codeWord(code, lang);

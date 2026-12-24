/**
 * Triage steps, case session and audit pages: no command before a case is open, and a refusal closes it.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import { describe, expect, it } from 'vitest';
import {
  triageAction,
  triageActions,
  TriageAuditPager,
  TriageCaseSession,
  TriageTransportError,
  type CaseSessionView,
  type TriageCaseSummary,
} from '../src/index';

// The session takes the client the host builds with triageClient(); a fake with the same three calls stands in for it here.
type Client = ConstructorParameters<typeof TriageCaseSession>[0];
const CASE = '11111111-1111-4111-8111-111111111111';
const summary = (revision: number): TriageCaseSummary => ({
  caseId: CASE,
  stage: 'ARRIVED',
  revision,
  station: null,
  assignee: null,
  arrivedAt: '2026-12-07T08:00:00Z',
  paused: false,
  safetyHold: false,
  manualEscalation: false,
});
const record = (revision: number) => ({ revision, operation: 'QUEUE_CALL', occurredAt: '2026-12-07T08:05:00Z', digest: 'ab'.repeat(32) });
function fakeClient(overrides: Partial<Record<'summary' | 'command' | 'history', (...args: never[]) => unknown>> = {}) {
  const calls: { history: number[] } = { history: [] };
  const client = {
    summary: async () => summary(1),
    command: async () => ({ revision: 2, eventDigest: 'cd'.repeat(32), replay: false }),
    history: async (_patient: string, _case: string, after: number) => {
      calls.history.push(after);
      return after === 0 ? { history: [record(1)], nextAfterRevision: 1 } : { history: [record(2)], nextAfterRevision: null };
    },
    ...overrides,
  } as unknown as Client;
  return { client, calls };
}

describe('ux-core triage actions, session & audit pager', () => {
  it('maps each triage action to its server capability and input kind, and refuses an unknown action', () => {
    expect(triageAction('ASSESSMENT_ATTEST')).toEqual({ action: 'ASSESSMENT_ATTEST', kind: 'none', capability: 'triage:sign' });
    expect(triageAction('QUEUE_CALL')).toEqual({ action: 'QUEUE_CALL', kind: 'none', capability: 'triage:queue' });
    expect(triageAction('REASSESSMENT_REQUESTED')).toEqual({ action: 'REASSESSMENT_REQUESTED', kind: 'none', capability: 'triage:prioritize' });
    expect(triageAction('HANDOVER_REQUEST')).toEqual({ action: 'HANDOVER_REQUEST', kind: 'none', capability: 'triage:handover' });
    expect(triageAction('OBSERVATION_RECORD').kind).toBe('observation');
    // No fallback capability: an action outside the catalogue is never sent.
    expect(() => triageAction('CUSTOM_NOTE')).toThrow('unsupported triage workflow');
    expect(new Set(triageActions.map((a) => a.action)).size).toBe(triageActions.length);
  });

  it('keeps TriageCaseSession fail-closed: no command before a case is open, a write always forces a fresh read', async () => {
    const { client } = fakeClient();
    const session = new TriageCaseSession(client);
    const seen: CaseSessionView[] = [];
    const unsubscribe = session.subscribe((view) => seen.push(view));

    expect(session.snapshot()).toEqual({ status: 'closed', patientId: null, case: null });
    await expect(session.command('cmd-1', 'QUEUE_CALL')).rejects.toBeInstanceOf(TriageTransportError);

    await session.open('patient-1', CASE);
    expect(session.snapshot().status).toBe('ready');
    expect(session.snapshot().case?.revision).toBe(1);

    await session.command('cmd-1', 'QUEUE_CALL');
    // Only a new server summary may say what changed.
    expect(session.snapshot()).toEqual({ status: 'refresh-required', patientId: 'patient-1', case: null });
    await expect(session.command('cmd-2', 'QUEUE_CALL')).rejects.toBeInstanceOf(TriageTransportError);

    session.close();
    expect(session.snapshot()).toEqual({ status: 'closed', patientId: null, case: null });

    const count = seen.length;
    unsubscribe();
    session.close();
    expect(seen).toHaveLength(count);
  });

  it('closes the case when the server refuses access', async () => {
    const { client } = fakeClient({
      command: async () => {
        throw new TriageTransportError('denied', 403);
      },
    });
    const session = new TriageCaseSession(client);
    await session.open('patient-1', CASE);
    await expect(session.command('cmd-1', 'QUEUE_CALL')).rejects.toMatchObject({ category: 'denied' });
    expect(session.snapshot()).toEqual({ status: 'closed', patientId: null, case: null });
  });

  it('pages the audit history in order, stops at the end, and clears on dispose', async () => {
    const { client, calls } = fakeClient();
    const session = new TriageCaseSession(client);
    const pager = new TriageAuditPager(session);
    await expect(pager.loadNext()).rejects.toBeInstanceOf(TriageTransportError);

    await session.open('patient-1', CASE);
    expect(pager.snapshot()).toEqual({ history: [], nextAfterRevision: 0, loading: false });

    expect(await pager.loadNext()).toHaveLength(1);
    expect(pager.snapshot().nextAfterRevision).toBe(1);
    expect(await pager.loadNext()).toHaveLength(2);
    expect(pager.snapshot().nextAfterRevision).toBeNull();
    expect(calls.history).toEqual([0, 1]);
    await expect(pager.loadNext()).rejects.toBeInstanceOf(TriageTransportError);

    pager.dispose();
    expect(pager.snapshot()).toEqual({ history: [], nextAfterRevision: 0, loading: false });
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  triageAction,
  TriageAuditPager,
  TriageCaseSession,
  type CaseSessionView,
} from '../src/index';

describe('ux-core triage actions, session & audit pager', () => {
  it('maps triage actions to expected RBAC capabilities and falls back to triage:write', () => {
    expect(triageAction('ASSESSMENT_ATTEST')).toEqual({
      action: 'ASSESSMENT_ATTEST',
      capability: 'triage:sign',
    });
    expect(triageAction('QUEUE_CALL')).toEqual({
      action: 'QUEUE_CALL',
      capability: 'triage:queue',
    });
    expect(triageAction('REASSESSMENT_REQUESTED')).toEqual({
      action: 'REASSESSMENT_REQUESTED',
      capability: 'triage:assess',
    });
    expect(triageAction('HANDOVER_REQUEST')).toEqual({
      action: 'HANDOVER_REQUEST',
      capability: 'triage:handover',
    });
    expect(triageAction('CUSTOM_NOTE')).toEqual({
      action: 'CUSTOM_NOTE',
      capability: 'triage:write',
    });
  });

  it('keeps TriageCaseSession fail-closed and notifies active subscribers cleanly', async () => {
    const session = new TriageCaseSession();
    const seen: CaseSessionView[] = [];
    const unsubscribe = session.subscribe((view) => seen.push(view));

    expect(session.snapshot()).toEqual({ status: 'closed', case: null });

    await session.open('patient-1', 'case-1');
    expect(session.snapshot()).toEqual({ status: 'unavailable', case: null });

    await session.refresh();
    expect(seen).toHaveLength(2);

    await expect(session.command('cmd-1', 'QUEUE_CALL')).rejects.toThrow(
      'triage_session_unavailable',
    );
    expect(await session.loadAudit(null)).toEqual({ items: [], nextAfterRevision: null });

    session.close();
    expect(session.snapshot()).toEqual({ status: 'closed', case: null });

    unsubscribe();
    await session.refresh();
    expect(seen).toHaveLength(3);
  });

  it('paginates, clears, and disposes TriageAuditPager cleanly', async () => {
    const session = new TriageCaseSession();
    const loadAuditSpy = vi
      .spyOn(session, 'loadAudit')
      .mockResolvedValueOnce({
        items: [{ revision: 1, operation: 'ARRIVED', occurredAt: '2026-12-07T08:00:00Z' }],
        nextAfterRevision: 1,
      })
      .mockResolvedValueOnce({
        items: [{ revision: 2, operation: 'QUEUE_CALL', occurredAt: '2026-12-07T08:05:00Z' }],
        nextAfterRevision: 2,
      });

    const pager = new TriageAuditPager(session);
    expect(pager.snapshot()).toEqual({ nextAfterRevision: null });

    const page1 = await pager.loadNext();
    expect(page1).toHaveLength(1);
    expect(pager.snapshot()).toEqual({ nextAfterRevision: 1 });
    expect(loadAuditSpy).toHaveBeenCalledWith(null);

    const page2 = await pager.loadNext();
    expect(page2).toHaveLength(2);
    expect(pager.snapshot()).toEqual({ nextAfterRevision: 2 });
    expect(loadAuditSpy).toHaveBeenCalledWith(1);

    pager.dispose();
    const afterDispose = await pager.loadNext();
    expect(afterDispose).toHaveLength(2);
    expect(loadAuditSpy).toHaveBeenCalledTimes(2);

    pager.clear();
    expect(pager.snapshot()).toEqual({ nextAfterRevision: null });
  });
});

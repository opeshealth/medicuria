import { useCallback, useEffect, useRef, useState } from 'react';
import { classify, outcomeUnknown, pcall } from '../../../packages/mobile-runtime/src/portal';
import type { Failure, Phase, Portal } from '../../../packages/mobile-runtime/src/portal';

/* Reads and writes for the ported patient screens, through the patient app's portal client (packages/mobile-runtime/src/portal.ts,
 * token of the Medicuria OIDC sign-in). The subject is the signed-in patient; the server checks account, scope and release. */
export type LoadPhase = 'loading' | 'ready' | Phase;
export type Load<D> = { phase: LoadPhase; code: string | null; data: D | null; reload: () => Promise<void> };

export function useLoad<D>(p: Portal | null, route: string | null): Load<D> {
 const [state, setState] = useState<{ key: string; phase: LoadPhase; code: string | null; data: D | null }>({ key: '', phase: 'loading', code: null, data: null });
 const key = route ?? '', current = useRef(key), ticket = useRef(0);
 current.current = key;
 const reload = useCallback(async () => {
  if (!route) return;
  if (!p) { setState({ key, phase: 'unavailable', code: 'portal_unconfigured', data: null }); return; }
  const mine = ++ticket.current;
  setState(s => ({ key, phase: 'loading', code: null, data: s.key === key ? s.data : null }));
  const r = await pcall<D>(p, 'GET', route);
  if (current.current !== key || mine !== ticket.current) return;
  setState(r.ok ? { key, phase: 'ready', code: null, data: r.data } : { key, phase: classify(r as Failure), code: (r as Failure).code, data: null });
 }, [p, route, key]);
 useEffect(() => { void reload(); }, [reload]);
 return state.key === key ? { ...state, reload } : { phase: 'loading', code: null, data: null, reload };
}

/** A POST with one Idempotency-Key per intent (kept for a retry of the same thing). */
export function useSend(p: Portal | null) {
 const last = useRef<{ sig: string; key: string } | null>(null);
 return useCallback(async <T,>(route: string, body: unknown, query?: Record<string, string | undefined>) => {
  if (!p) return { ok: false as const, status: 503, code: 'portal_unconfigured' };
  const sig = route + JSON.stringify(body) + JSON.stringify(query ?? {});
  if (!last.current || last.current.sig !== sig) last.current = { sig, key: p.uuid() };
  const r = await pcall<T>(p, 'POST', route, { body, query, key: last.current.key });
  if (r.ok) last.current = null;
  return r;
 }, [p]);
}
export { classify, outcomeUnknown };
export type { Failure, Phase, Portal };

/** Codes meaning "portal-core has no source for this yet": shown as "not available yet", never as an error or fake data. */
export const NOT_CONNECTED = new Set(['queue_status_unavailable', 'billing_unavailable', 'slots_unavailable', 'module_not_authorized']);

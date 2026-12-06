import { apiCall } from './enrollment';
import type { ApiClient } from './enrollment';

export type Direction = 'IN' | 'OUT';
export type ScanKind = 'GATE' | 'BADGE';

export interface Crossing {
  scan: string;
  direction: Direction;
  key: string;
  witnessToken?: string;
}

export type Witness = (origin: string, body: string, badge: boolean) => Promise<string>;

export type CrossingResult =
  | { ok: true; receipt: { direction: Direction; at: string; staffNumber: string } }
  | { ok: false; retry: boolean; reason: 'retry' | 'witness' | 'conflict' | 'denied' };

export function isCrossing(value: unknown): value is Crossing {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Crossing>;
  return (
    typeof candidate.scan === 'string' &&
    candidate.scan.length > 0 &&
    (candidate.direction === 'IN' || candidate.direction === 'OUT') &&
    typeof candidate.key === 'string' &&
    candidate.key.length > 0
  );
}

export function scanKind(data: string): ScanKind | null {
  const trimmed = data.trim();
  if (/^GATE:[A-Z0-9._:-]{4,}$/i.test(trimmed)) return 'GATE';
  if (/^BADGE:[A-Z0-9._:-]{4,}$/i.test(trimmed)) return 'BADGE';
  return null;
}

export async function recordCrossing(
  api: ApiClient,
  crossing: Crossing,
  witness: Witness,
  save: (item: Crossing) => Promise<void>,
  isActive: () => boolean
): Promise<CrossingResult> {
  if (!isActive()) return { ok: false, retry: true, reason: 'retry' };
  const kind = scanKind(crossing.scan);
  if (!kind) return { ok: false, retry: false, reason: 'denied' };

  let current = crossing;
  if (!current.witnessToken) {
    const challengeRes = await apiCall<{ origin?: string; challenge?: string }>(
      api,
      'POST',
      '/gate/challenge',
      { scan: current.scan, direction: current.direction, idempotencyKey: current.key }
    );
    if (!challengeRes.ok) {
      if (challengeRes.status === 409) return { ok: false, retry: false, reason: 'conflict' };
      if (challengeRes.status === 403 || challengeRes.status === 400) return { ok: false, retry: false, reason: 'denied' };
      return { ok: false, retry: true, reason: 'retry' };
    }
    if (challengeRes.value.origin && challengeRes.value.challenge) {
      try {
        const witnessToken = await witness(challengeRes.value.origin, challengeRes.value.challenge, kind === 'BADGE');
        current = { ...current, witnessToken };
        await save(current);
      } catch {
        return { ok: false, retry: true, reason: 'witness' };
      }
    }
  }

  if (!isActive()) return { ok: false, retry: true, reason: 'retry' };
  const submitRes = await apiCall<{ direction: Direction; at: string; staffNumber: string }>(
    api,
    'POST',
    '/gate/crossings',
    {
      scan: current.scan,
      direction: current.direction,
      idempotencyKey: current.key,
      witnessToken: current.witnessToken
    }
  );
  if (submitRes.ok) {
    return { ok: true, receipt: submitRes.value };
  }
  if (submitRes.status === 409) return { ok: false, retry: false, reason: 'conflict' };
  if (submitRes.status === 403 || submitRes.status === 400) return { ok: false, retry: false, reason: 'denied' };
  return { ok: false, retry: true, reason: 'retry' };
}

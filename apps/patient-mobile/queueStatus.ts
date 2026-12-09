// M03 calling, patient app data hook only (owner 2026-12-09: no visual change to the patient app without approval; nothing here renders).
// Reads the portal's GET /api/v1/portal/me/queue-status with the patient's own portal token and returns the number held today and the call to act
// on now, or null when the answer is missing, refused or malformed (never "not called"). The text helper gives the exact words to show or speak.
export type QueueCall = { queueNumber: number | null; door: string | null; outcome: 'CALLED' | 'RECALLED'; stage: 'TRIAGE' | 'CONSULTATION'; calledAt: string };
export type QueueStatus = { queueNumber: number | null; call: QueueCall | null };
type HttpGet = (url: string, init: { method: 'GET'; headers: Record<string, string> }) => Promise<{ status: number; json: () => Promise<unknown> }>;

const number = (n: unknown): number | null => (typeof n === 'number' && Number.isSafeInteger(n) && n >= 1 && n <= 99999 ? n : null);
const door = (d: unknown): string | null => (typeof d === 'string' && /^[^\u0000-\u001f\u007f<>]{1,24}$/u.test(d) ? d : null);

export function readQueueStatus(body: unknown): QueueStatus | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { queueNumber?: unknown; call?: unknown };
  const held = number(b.queueNumber);
  if (b.call === null || b.call === undefined) return { queueNumber: held, call: null };
  const c = b.call as Record<string, unknown>;
  if (typeof c !== 'object' || (c.outcome !== 'CALLED' && c.outcome !== 'RECALLED') || typeof c.calledAt !== 'string' || Number.isNaN(Date.parse(c.calledAt))) return null;
  return { queueNumber: held, call: { queueNumber: number(c.queueNumber) ?? held, door: door(c.door), outcome: c.outcome, stage: c.stage === 'TRIAGE' ? 'TRIAGE' : 'CONSULTATION', calledAt: c.calledAt } };
}

/** portalApi: EXPO_PUBLIC_MEDICURIA_PORTAL_API (https origin). bearer: the patient's portal access token from the signed-in controller. */
export async function fetchQueueStatus(portalApi: string, bearer: string, http: HttpGet, subject?: string): Promise<QueueStatus | null> {
  try {
    const origin = new URL(portalApi);
    if (origin.protocol !== 'https:' || !bearer) return null;
    const url = new URL('/api/v1/portal/me/queue-status', origin.origin);
    if (subject) url.searchParams.set('subject', subject);
    const r = await http(url.toString(), { method: 'GET', headers: { Accept: 'application/json', Authorization: 'Bearer ' + bearer } });
    return r.status === 200 ? readQueueStatus(await r.json()) : null;
  } catch {
    return null;
  }
}

/** "Queue number 12, please go to door 3B." / "Numéro 12, veuillez vous rendre à la porte 3B." Without a door no door is assumed. */
export function queueCallText(locale: 'en' | 'fr', call: { queueNumber: number | null; door: string | null }): string {
  const n = number(call.queueNumber), d = door(call.door);
  if (locale === 'fr') return (n ? 'Numéro ' + n + ', v' : 'V') + (d ? 'euillez vous rendre à la porte ' + d + '.' : 'euillez vous présenter.');
  return (n ? 'Queue number ' + n + ', p' : 'P') + (d ? 'lease go to door ' + d + '.' : 'lease come forward.');
}

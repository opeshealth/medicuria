/**
 * Helpers for calling Medicuria services through the mobile gateway. A path is /<service>/<rest>, sent to <service>/api/v1/<rest>.
 * Services: clinical, operations, pharmacy, insurance, hr, content, analytics, audit, privacy, reliability, scheduling, nutrition, programmes, referrals, specialty.
 */
import * as Crypto from 'expo-crypto';
import { api, ApiError, currentRequestLanguage } from '../api/client';

export type Service = 'clinical' | 'operations' | 'pharmacy' | 'insurance' | 'hr' | 'content' | 'analytics' | 'audit' | 'privacy' | 'reliability' | 'scheduling' | 'nutrition' | 'programmes' | 'referrals' | 'specialty' | 'portal';

/** Thrown where Medicuria has no server function for a feature yet. Screens show their normal error state with this message. */
export class NotInMedicuria extends Error {
  constructor(public feature: string) { super(`Not available in Medicuria yet: ${feature}`); this.name = 'NotInMedicuria'; }
}
export const notYet = (feature: string): never => { throw new NotInMedicuria(feature); };

/** A fresh Idempotency-Key for one command; reuse it only when retrying the same command. */
export const idempotencyKey = () => Crypto.randomUUID();

const q = (params?: Record<string, string | number | boolean | null | undefined>) => {
  if (!params) return '';
  const parts = Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return parts.length ? `?${parts.join('&')}` : '';
};
export const seg = (v: string | number) => encodeURIComponent(String(v));

const REFUSED = {
  en: { 403: 'You do not have permission to do this.', 503: 'This module is not enabled yet at this hospital.' },
  fr: { 403: 'Vous n’avez pas l’autorisation de faire ceci.', 503: 'Ce module n’est pas encore activé dans cet établissement.' },
} as const;

/** 403 and 503 from a service become one clear message (status and server data kept), so every screen that shows e.message says the same. */
function clarify(e: unknown): never {
  if (e instanceof ApiError && (e.status === 403 || e.status === 503)) {
    throw new ApiError(e.status, REFUSED[currentRequestLanguage()][e.status], e.data);
  }
  throw e;
}

export const mx = {
  get<T>(service: Service, path: string, params?: Record<string, string | number | boolean | null | undefined>): Promise<T> {
    return api.get<T>(`/${service}/${path.replace(/^\/+/, '')}${q(params)}`).catch(clarify);
  },
  /** Commands carry an Idempotency-Key; pass expectedRevision in the body where the service asks for it. */
  command<T>(service: Service, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, key: string = idempotencyKey()): Promise<T> {
    return api.send<T>(method, `/${service}/${path.replace(/^\/+/, '')}`, body, { 'Idempotency-Key': key }).catch(clarify);
  },
};

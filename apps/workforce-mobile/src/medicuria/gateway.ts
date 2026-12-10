/**
 * Helpers for calling Medicuria services through the mobile gateway. A path is /<service>/<rest>, sent to <service>/api/v1/<rest>.
 * Services: clinical, operations, pharmacy, insurance, hr, content, analytics, audit, privacy, reliability, scheduling, nutrition, programmes, referrals, specialty.
 */
import * as Crypto from 'expo-crypto';
import { api } from '../api/client';

export type Service = 'clinical' | 'operations' | 'pharmacy' | 'insurance' | 'hr' | 'content' | 'analytics' | 'audit' | 'privacy' | 'reliability' | 'scheduling' | 'nutrition' | 'programmes' | 'referrals' | 'specialty';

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

export const mx = {
  get<T>(service: Service, path: string, params?: Record<string, string | number | boolean | null | undefined>): Promise<T> {
    return api.get<T>(`/${service}/${path.replace(/^\/+/, '')}${q(params)}`);
  },
  /** Commands carry an Idempotency-Key; pass expectedRevision in the body where the service asks for it. */
  command<T>(service: Service, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, key: string = idempotencyKey()): Promise<T> {
    return api.send<T>(method, `/${service}/${path.replace(/^\/+/, '')}`, body, { 'Idempotency-Key': key });
  },
};

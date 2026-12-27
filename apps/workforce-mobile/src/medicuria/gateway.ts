/**
 * Helpers for calling Medicuria services through the mobile gateway. A path is /<service>/<rest>, sent to <service>/api/v1/<rest>.
 * Services: clinical, operations, pharmacy, insurance, hr, content, analytics, audit, privacy, reliability, scheduling, nutrition, programmes, referrals, specialty.
 */
import * as Crypto from 'expo-crypto';
import { api, ApiError, currentRequestLanguage } from '../api/client';
import { HR_OFF, moduleIsOff } from './modulesOff';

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

/** A service that is switched on and does not answer: a moment's fault, not a module the hospital does without. */
const NO_ANSWER = {
  en: 'The hospital’s system did not answer. Wait a moment, then try again.',
  fr: 'Le système de l’hôpital n’a pas répondu. Patientez un instant, puis réessayez.',
} as const;

/** 403 and 503 from a service become one clear message (status and server data kept), so every screen that shows e.message says the same. */
function clarify(e: unknown, service?: Service): never {
  // With human resources switched off the person's right is gone, not refused. The status stays, so that lists made of several parts still leave this one out.
  if (service === 'hr' && e instanceof ApiError && e.status === 403 && moduleIsOff('M24') && /permission_denied/.test(JSON.stringify(e.data ?? ''))) {
    throw new ApiError(403, HR_OFF[currentRequestLanguage()], { error: 'module_not_authorized' });
  }
  if (e instanceof ApiError && ([502, 504].includes(e.status) || (e.status === 503 && !/not_authori[sz]ed|not_enabled|disabled/.test(JSON.stringify(e.data ?? ''))))) {
    throw new ApiError(e.status, NO_ANSWER[currentRequestLanguage()], e.data);
  }
  if (e instanceof ApiError && (e.status === 403 || e.status === 503)) {
    throw new ApiError(e.status, REFUSED[currentRequestLanguage()][e.status], e.data);
  }
  throw e;
}

const NAMES = /^\/*clinical\/patients\/names\?ids=(.+,.+)$/;
/** Set once the hospital has refused a list of names; until the app is opened again names are asked one person at a time. */
let oneByOne = false;
/**
 * Patient names of a list. Some hospital versions refuse more than one person in a request (the comma arrives there as %2C, SERVICE-NEEDS.md);
 * the names are then asked one by one, six at a time, so a list shows people and not references. A person who may not be seen is left out.
 */
async function names<T>(path: string, ids: string[]): Promise<T> {
  if (!oneByOne) {
    try { return await api.get<T>(`/clinical/${path}`); }
    catch (e) { if (!(e instanceof ApiError && e.status === 400)) throw e; }
  }
  const items: unknown[] = [];
  const left = [...ids];
  let refused: unknown = null;
  await Promise.all(Array.from({ length: Math.min(6, left.length) }, async () => {
    for (let id = left.shift(); id; id = left.shift()) {
      try { items.push(...((await api.get<{ items?: unknown[] }>(`/clinical/clinical/patients/names?ids=${id}`)).items ?? [])); }
      catch (e) { refused = e; }
    }
  }));
  if (refused && !items.length) throw refused;
  oneByOne = true;
  return { items } as T;
}

export const mx = {
  get<T>(service: Service, path: string, params?: Record<string, string | number | boolean | null | undefined>): Promise<T> {
    const list = service === 'clinical' ? NAMES.exec(path) : null;
    if (list) return names<T>(path.replace(/^\/+/, ''), list[1].split(',')).catch(clarify);
    return api.get<T>(`/${service}/${path.replace(/^\/+/, '')}${q(params)}`).catch((e: unknown) => clarify(e, service));
  },
  /** Commands carry an Idempotency-Key; pass expectedRevision in the body where the service asks for it. */
  command<T>(service: Service, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, key: string = idempotencyKey()): Promise<T> {
    return api.send<T>(method, `/${service}/${path.replace(/^\/+/, '')}`, body, { 'Idempotency-Key': key }).catch((e: unknown) => clarify(e, service));
  },
};

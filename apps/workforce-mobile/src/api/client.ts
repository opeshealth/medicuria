/** The one way the app calls the hospital: address, sign-in token, time limit and errors. */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { reportNetwork } from '../release/network';
import { releaseStrings, deviceLanguage } from '../i18n/release';

import { configError, MEDICURIA } from '../medicuria/config';
import { modulesOffSaid } from '../medicuria/modulesOff';
// Every call goes through the Medicuria mobile gateway (/api/mobile/v1/<service>/...).
export const API_URL = MEDICURIA.gatewayUrl;
export const TOKEN_KEY = 'medicuria.gateway.token';
export const REQUEST_TIMEOUT_MS = 20_000;


/**
 * Null when the API URL is acceptable; otherwise a reason. Release builds require
 * the Medicuria settings in src/medicuria/config.ts (https only).
 */
export const API_CONFIG_ERROR: string | null = configError();

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(status: number, message: string, data?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

const webStore = (): Storage | undefined => (globalThis as { localStorage?: Storage }).localStorage;

export async function getToken(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return webStore()?.getItem(TOKEN_KEY) ?? null;
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setToken(token: string | null): Promise<void> {
  if (Platform.OS === 'web') {
    if (token) webStore()?.setItem(TOKEN_KEY, token);
    else webStore()?.removeItem(TOKEN_KEY);
    return;
  }
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
}

/** Interface language sent as Accept-Language; A11yProvider keeps it in sync with the user's choice. */
let requestLanguage: 'en' | 'fr' | null = null;
export function setRequestLanguage(lang: 'en' | 'fr' | null): void {
  requestLanguage = lang;
}
export function currentRequestLanguage(): 'en' | 'fr' {
  return requestLanguage ?? deviceLanguage();
}

/** Called (once per burst) after a 401 on an authenticated request; the root layout registers this. */
let unauthorizedHandler: (() => void | Promise<void>) | null = null;
let handlingUnauthorized = false;
export function onUnauthorized(handler: (() => void | Promise<void>) | null): void {
  unauthorizedHandler = handler;
}

async function handleUnauthorized(): Promise<void> {
  if (handlingUnauthorized) return;
  handlingUnauthorized = true;
  try {
    await setToken(null).catch(() => undefined);
    await unauthorizedHandler?.();
  } catch {
    // ignore
  } finally {
    handlingUnauthorized = false;
  }
}

/** Sends one call to the hospital, and turns every failure into an ApiError the pages can say in words. */
async function request<T>(method: string, path: string, body?: unknown, extra?: Record<string, string>): Promise<T> {
  const cleanPath = path.replace(/^\/+/, '');
  if (API_CONFIG_ERROR) throw new ApiError(0, API_CONFIG_ERROR);
  const token = await getToken();
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': currentRequestLanguage() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (extra) Object.assign(headers, extra);
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, REQUEST_TIMEOUT_MS);

  let res: Response;
  let text: string;
  try {
    res = await fetch(`${API_URL}/${cleanPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    text = await res.text();
  } catch (e) {
    reportNetwork(false);
    const t = releaseStrings();
    throw new ApiError(0, timedOut ? t.timeout : t.networkError, e);
  } finally {
    clearTimeout(timer);
  }
  reportNetwork(true);
  modulesOffSaid(res.headers?.get('x-medicuria-modules-off'));

  let data: unknown = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (!res.ok) {
    // 401 on an authenticated call = token expired/revoked. Not for logout itself (avoids loops).
    // A late refusal of an earlier session never ends the new one of somebody who has just given their PIN.
    if (res.status === 401 && token && !/^auth\/logout/.test(cleanPath) && (await getToken()) === token) void handleUnauthorized();
    // API errors are {"error":{"code","message"}}; validation errors are {"message", "errors"}.
    const b = data && typeof data === 'object' ? (data as { message?: unknown; error?: { message?: unknown } }) : undefined;
    // The services answer {"code"} or {"error":"code"} without a sentence. The payment hold is passed on, so that no page calls it a clash of records.
    const code = (b as { code?: unknown } | undefined)?.code ?? b?.error;
    const m = b?.error?.message ?? b?.message ?? (code === 'payment_required' || code === 'payment_price_missing' ? code : undefined);
    throw new ApiError(res.status, typeof m === 'string' ? m : `Request failed (${res.status})`, data);
  }
  return data as T;
}

/** A command as it goes out, kept by api/intents.ts so that one without an answer can be sent again exactly as it was. */
export type SentCommand = { method: 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; body: unknown };
/** Told of every command with an Idempotency-Key; answers with the headers that bind it to the person who made it. */
let commandWatch: ((key: string, sent: SentCommand) => Record<string, string>) | null = null;
export function onCommand(watch: typeof commandWatch): void { commandWatch = watch; }

/** Commands that must never be made twice, whatever closes before the answer (api/oneRecord.ts): payments, laboratory and imaging. */
const ONE_RECORD = new RegExp('^(operations/operations/M19/billing/payments'
  + '|clinical/clinical/lab/(orders(/[^/]+/accept)?|specimens/[^/]+/(collect|receive|reject|results)|results/[^/]+/(supersede|amendments)|reports/[^/]+/amendments|critical/[^/]+/attempts)'
  + '|clinical/imaging/(requests(/[^/]+/(book|acquire|screening-review|reports))?|reports/[^/]+/(edit|submit|verify|return)))$');
const sendTo = (path: string) => (body: Record<string, unknown>, key: string, headers: Record<string, string>) => request<unknown>('POST', path, body, { 'Idempotency-Key': key, ...headers });
/** Asks what became of the person's commands without an answer; the words to show them, or null. */
export async function whatBecameOfThem(): Promise<string | null> { return (await import('./oneRecord')).askUnanswered(sendTo); }

export const api = {
  get<T>(path: string): Promise<T> {
    return request<T>('GET', path);
  },
  post<T>(path: string, body?: unknown): Promise<T> {
    return request<T>('POST', path, body);
  },
  put<T>(path: string, body?: unknown): Promise<T> {
    return request<T>('PUT', path, body);
  },
  patch<T>(path: string, body?: unknown): Promise<T> {
    return request<T>('PATCH', path, body);
  },
  delete<T>(path: string): Promise<T> {
    return request<T>('DELETE', path);
  },
  /** Any method with extra headers (Idempotency-Key, If-Match) for Medicuria commands. */
  send<T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', path: string, body?: unknown, headers?: Record<string, string>): Promise<T> {
    const key = headers?.['Idempotency-Key'];
    const clean = path.replace(/^\/+/, '');
    if (key && method === 'POST' && ONE_RECORD.test(clean)) return import('./oneRecord').then((m) => m.sendOnce(clean, (body ?? {}) as Record<string, unknown>, key, sendTo(clean))) as Promise<T>;
    const bound = key && method !== 'GET' ? commandWatch?.(key, { method, path: clean, body }) : undefined;
    return request<T>(method, path, body, { ...headers, ...bound });
  },
};

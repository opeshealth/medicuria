import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { reportNetwork } from '../release/network';
import { releaseStrings, deviceLanguage } from '../i18n/release';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://triage.test/api/v1').replace(/\/+$/, '');
export const TOKEN_KEY = 'opes.token';
export const REQUEST_TIMEOUT_MS = 20_000;

const allowHttp = (Constants.expoConfig?.extra as { allowHttp?: boolean } | undefined)?.allowHttp === true;

/**
 * Null when the API URL is acceptable; otherwise a reason. Release builds require
 * EXPO_PUBLIC_API_URL to be set and https unless extra.allowHttp is true.
 */
export const API_CONFIG_ERROR: string | null = (() => {
  if (__DEV__) return null;
  if (!process.env.EXPO_PUBLIC_API_URL) return 'EXPO_PUBLIC_API_URL is not set.';
  if (/^http:\/\//i.test(API_URL) && !allowHttp) return 'Plain http:// API URL in a release build.';
  if (!/^https?:\/\//i.test(API_URL)) return 'API URL is not a valid http(s) address.';
  return null;
})();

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

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const cleanPath = path.replace(/^\/+/, '');
  if (API_CONFIG_ERROR) throw new ApiError(0, API_CONFIG_ERROR);
  const token = await getToken();
  const headers: Record<string, string> = { Accept: 'application/json', 'Accept-Language': currentRequestLanguage() };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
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
    if (res.status === 401 && token && !/^auth\/logout/.test(cleanPath)) void handleUnauthorized();
    // API errors are {"error":{"code","message"}}; validation errors are {"message", "errors"}.
    const b = data && typeof data === 'object' ? (data as { message?: unknown; error?: { message?: unknown } }) : undefined;
    const m = b?.error?.message ?? b?.message;
    throw new ApiError(res.status, typeof m === 'string' ? m : `Request failed (${res.status})`, data);
  }
  return data as T;
}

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
};

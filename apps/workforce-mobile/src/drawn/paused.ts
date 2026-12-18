/**
 * Paused forms (drawing 22, HANDOVER "Paused form"): a form left with Pause keeps its typed values so the person can
 * resume it from Home. Rules from the drawing's handover:
 *  - encrypted at rest (AES-256-GCM, key in the device secure store), one key per signed-in user;
 *  - expires on its own (setting mobile.pausedForm.ttlHours);
 *  - cleared at sign-out (clearPausedForms is called by shell/session.signOut);
 *  - never submitted by itself: resuming only reopens the form with the values filled in.
 * On the web build nothing is written to browser storage: a paused form lives in memory until the tab closes.
 */
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import * as ExpoCrypto from 'expo-crypto';
import { gcm } from '@noble/ciphers/aes';
import { createFileKv } from '../offline/fileKv';

/** Facility setting `mobile.pausedForm.ttlHours` (registers/facility-settings.d/mobile.json). The phone app has no general
 *  facility-settings read yet, so this default (12 hours, one shift) is the fallback until it exists. */
export const PAUSED_FORM_TTL_HOURS_DEFAULT = 12;
let ttlHours = PAUSED_FORM_TTL_HOURS_DEFAULT;
/** Applies the hospital's value once a settings read supplies it; anything not a whole number from 1 to 72 keeps the default. */
export function setPausedFormTtlHours(hours: unknown) {
  ttlHours = Number.isInteger(hours) && (hours as number) >= 1 && (hours as number) <= 72 ? (hours as number) : PAUSED_FORM_TTL_HOURS_DEFAULT;
}
const ttlMs = () => ttlHours * 60 * 60 * 1000;

export type PausedForm = {
  /** Route that reopens the form (path and params). */
  href: string;
  /** Form title as shown ("Register|Enregistrer"). */
  title: string;
  /** Typed values by field index. */
  values: Record<string, string>;
  pausedAt: number;
};

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const kv = native ? createFileKv('medicuria-paused-forms') : null;
const KEY_PREFIX = 'medicuria.pausedForm.key.';
const DATA_KEY = 'paused';

let owner: string | null = null;
let current: PausedForm | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const toB64 = (u: Uint8Array) => { let s = ''; u.forEach((b) => { s += String.fromCharCode(b); }); return globalThis.btoa(s); };
const fromB64 = (s: string) => Uint8Array.from(globalThis.atob(s), (c) => c.charCodeAt(0));

async function userKey(user: string, create: boolean): Promise<Uint8Array | null> {
  const name = KEY_PREFIX + user.replace(/[^A-Za-z0-9._-]/g, '_');
  const have = await SecureStore.getItemAsync(name).catch(() => null);
  if (have) return fromB64(have);
  if (!create) return null;
  const key = ExpoCrypto.getRandomBytes(32);
  await SecureStore.setItemAsync(name, toB64(key));
  return key;
}

const slot = (user: string) => `${DATA_KEY}.${user}`;

async function persist(user: string, form: PausedForm | null) {
  if (!kv) return;
  if (!form) { await kv.removeItem(slot(user)).catch(() => undefined); return; }
  const key = await userKey(user, true);
  if (!key) return;
  const nonce = ExpoCrypto.getRandomBytes(12);
  const sealed = gcm(key, nonce).encrypt(new TextEncoder().encode(JSON.stringify(form)));
  await kv.setItem(slot(user), JSON.stringify({ v: 1, n: toB64(nonce), c: toB64(sealed) }));
}

async function load(user: string): Promise<PausedForm | null> {
  if (!kv) return null;
  try {
    const raw = await kv.getItem(slot(user));
    if (!raw) return null;
    const box = JSON.parse(raw) as { v: number; n: string; c: string };
    const key = await userKey(user, false);
    if (!key) return null;
    const form = JSON.parse(new TextDecoder().decode(gcm(key, fromB64(box.n)).decrypt(fromB64(box.c)))) as PausedForm;
    if (Date.now() - form.pausedAt > ttlMs()) { await persist(user, null); return null; }
    return form;
  } catch {
    return null;
  }
}

/** Load the signed-in person's paused form (call when the desk home opens). */
export async function hydratePausedForm(user: string | number | null) {
  const u = user == null ? null : String(user);
  if (u === owner) return;
  owner = u;
  current = u ? await load(u) : null;
  emit();
}

export async function pauseForm(user: string | number | null, form: Omit<PausedForm, 'pausedAt'>) {
  if (user == null) return;
  owner = String(user);
  current = { ...form, pausedAt: Date.now() };
  emit();
  await persist(owner, current);
}

export async function discardPausedForm() {
  const u = owner;
  current = null;
  emit();
  if (u) await persist(u, null);
}

/** Sign-out: forget every paused form on this device, and the keys that sealed them. */
export async function clearPausedForms() {
  const u = owner;
  current = null; owner = null;
  emit();
  if (!kv) return;
  const keys = await kv.getAllKeys().catch(() => [] as string[]);
  await Promise.all(keys.map((k) => kv.removeItem(k).catch(() => undefined)));
  if (u) await SecureStore.deleteItemAsync(KEY_PREFIX + u.replace(/[^A-Za-z0-9._-]/g, '_')).catch(() => undefined);
}

const get = () => (current && Date.now() - current.pausedAt > ttlMs() ? null : current);
export function usePausedForm(): PausedForm | null {
  return useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, get, get);
}

/** Values to put back into a resumed form, once; the paused copy is then dropped (resume never submits). */
export function takeResumeValues(href: string): Record<string, string> | null {
  const f = get();
  if (!f || f.href !== href) return null;
  const v = f.values;
  void discardPausedForm();
  return v;
}

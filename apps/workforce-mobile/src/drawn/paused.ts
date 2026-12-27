/**
 * Paused forms (drawing 22, HANDOVER "Paused form"): a form left with Pause keeps its typed values so the person can
 * resume it from Home. Rules from the drawing's handover:
 *  - encrypted at rest (AES-256-GCM, key in the device secure store), one key per signed-in user;
 *  - expires on its own (setting mobile.pausedForm.ttlHours);
 *  - cleared at sign-out (clearPausedForms is called by shell/session.signOut);
 *  - never submitted by itself: resuming only reopens the form with the values filled in.
 * Forms also keep themselves here while someone types, so a call, a flat battery or a lost network never loses an entry.
 * Each keeps its Idempotency-Key: sending again after a lost answer cannot record the same entry twice.
 * On the web build nothing is written to browser storage: a paused form lives in memory until the tab closes.
 */
import { Platform } from 'react-native';
import { useSyncExternalStore } from 'react';
import * as SecureStore from 'expo-secure-store';
import * as ExpoCrypto from 'expo-crypto';
import { gcm } from '@noble/ciphers/aes';
import { createFileKv } from '../offline/fileKv';
import type { WireRow } from './wire/types';

/** Facility setting `mobile.pausedForm.ttlHours`, read with the hospital profile (hospital/display.ts). The last number read is kept on the phone, so a
 *  form is neither lost nor kept too long when the app opens without a network. 12 hours, one shift, until a first answer. */
export const PAUSED_FORM_TTL_HOURS_DEFAULT = 12;
let ttlHours = PAUSED_FORM_TTL_HOURS_DEFAULT;

const HOURS_KEY = 'medicuria.pausedForm.hours';
let hoursKnown = false;
const wholeHours = (n: number) => Number.isInteger(n) && n >= 1 && n <= 72;
/** The hospital's number of hours; anything outside 1 to 72 is not taken. */
export async function setPausedFormHours(hours: number): Promise<void> {
  if (!wholeHours(hours)) return;
  const changed = hours !== ttlHours;
  ttlHours = hours; hoursKnown = true;
  if (changed) emit();
  await SecureStore.setItemAsync(HOURS_KEY, String(hours)).catch(() => undefined);
}
/** The number kept from the last time, before any form is judged too old. */
async function knowHours(): Promise<void> {
  if (hoursKnown) return;
  const kept = Number(await SecureStore.getItemAsync(HOURS_KEY).catch(() => null));
  if (!hoursKnown && wholeHours(kept)) ttlHours = kept;
  hoursKnown = true;
}
const ttlMs = () => ttlHours * 60 * 60 * 1000;

export type PausedForm = {
  /** Route that reopens the form (path and params). */
  href: string;
  /** Form title as shown ("Register|Enregistrer"). */
  title: string;
  /** Typed values by field index. */
  values: Record<string, string>;
  /** The key this entry is sent with, now and on every retry. */
  key?: string;
  /** Sent, but no answer came back: it may already be recorded. */
  unknown?: boolean;
  /** The record the form is about. */
  row?: WireRow | null;
  pausedAt: number;
};

const native = Platform.OS === 'ios' || Platform.OS === 'android';
const kv = native ? createFileKv('medicuria-paused-forms') : null;
const KEY_PREFIX = 'medicuria.pausedForm.key.';
const DATA_KEY = 'paused';

let owner: string | null = null;
let current: readonly PausedForm[] = [];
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

/** Newest wins: writes run one after another, so a slow early write never replaces a later one. */
let writing: Promise<void> = Promise.resolve();
function persist(user: string, forms: readonly PausedForm[]): Promise<void> {
  writing = writing.catch(() => undefined).then(async () => {
    if (!kv) return;
    if (!forms.length) { await kv.removeItem(slot(user)).catch(() => undefined); return; }
    const key = await userKey(user, true);
    if (!key) return;
    const nonce = ExpoCrypto.getRandomBytes(12);
    const sealed = gcm(key, nonce).encrypt(new TextEncoder().encode(JSON.stringify(forms)));
    await kv.setItem(slot(user), JSON.stringify({ v: 2, n: toB64(nonce), c: toB64(sealed) }));
  });
  return writing;
}

const live = (f: PausedForm) => Date.now() - f.pausedAt <= ttlMs();

async function load(user: string): Promise<PausedForm[]> {
  if (!kv) return [];
  await knowHours();
  try {
    const raw = await kv.getItem(slot(user));
    if (!raw) return [];
    const box = JSON.parse(raw) as { v: number; n: string; c: string };
    const key = await userKey(user, false);
    if (!key) return [];
    const saved = JSON.parse(new TextDecoder().decode(gcm(key, fromB64(box.n)).decrypt(fromB64(box.c)))) as PausedForm | PausedForm[];
    const all = Array.isArray(saved) ? saved : [saved];
    const kept = all.filter(live);
    if (kept.length !== all.length) await persist(user, kept);
    return kept;
  } catch {
    return [];
  }
}

/** Load the signed-in person's paused forms (call when the desk home or a form opens). */
export async function hydratePausedForm(user: string | number | null) {
  const u = user == null ? null : String(user);
  if (u === owner) return;
  owner = u;
  current = [];
  const found = u ? await load(u) : [];
  if (owner !== u) return;
  // Anything typed while the file was being read is newer than the file.
  current = [...current, ...found.filter((f) => !current.some((c) => c.href === f.href))];
  emit();
}

/** Keeps a form (one entry for each form and record). */
export async function pauseForm(user: string | number | null, form: Omit<PausedForm, 'pausedAt'>) {
  if (user == null) return;
  await hydratePausedForm(user);
  current = [{ ...form, pausedAt: Date.now() }, ...current.filter((f) => f.href !== form.href)];
  emit();
  await persist(String(user), current);
}

export async function discardPausedForm(href: string) {
  const u = owner;
  current = current.filter((f) => f.href !== href);
  emit();
  if (u) await persist(u, current);
}

/** How many forms this person started and has not sent: signing out deletes them. */
export async function countPausedForms(user: string | number | null): Promise<number> {
  if (user == null) return 0;
  await hydratePausedForm(user);
  return current.filter(live).length;
}
/** What is said about them at sign-out: the number only, never a name or what was typed. */
export function pausedWords(n: number, fr: boolean): { ask: string; gone: string } {
  return fr ? {
    ask: (n === 1 ? 'Un formulaire commencé n’a pas été envoyé.' : `${n} formulaires commencés n’ont pas été envoyés.`) + (n === 1 ? ' La déconnexion l’efface de ce téléphone.' : ' La déconnexion les efface de ce téléphone.'),
    gone: (n === 1 ? 'Un formulaire commencé et non envoyé a été effacé' : `${n} formulaires commencés et non envoyés ont été effacés`) + ' quand votre session a été fermée sur ce téléphone. Vérifiez vos dossiers et ressaisissez ce qui manque.',
  } : {
    ask: (n === 1 ? 'One form you started was not sent. Signing out deletes it from this phone.' : `${n} forms you started were not sent. Signing out deletes them from this phone.`),
    gone: (n === 1 ? 'One form you started and did not send was deleted' : `${n} forms you started and did not send were deleted`) + ' when you were signed out on this phone. Check your records and enter what is missing.',
  };
}

/** Sign-out: forget every paused form on this device, and the keys that sealed them. */
export async function clearPausedForms() {
  const u = owner;
  current = []; owner = null;
  emit();
  await writing.catch(() => undefined);
  if (!kv) return;
  const keys = await kv.getAllKeys().catch(() => [] as string[]);
  await Promise.all(keys.map((k) => kv.removeItem(k).catch(() => undefined)));
  if (u) await SecureStore.deleteItemAsync(KEY_PREFIX + u.replace(/[^A-Za-z0-9._-]/g, '_')).catch(() => undefined);
}

const get = () => current;
export function usePausedForms(): readonly PausedForm[] {
  const all = useSyncExternalStore((l) => { listeners.add(l); return () => { listeners.delete(l); }; }, get, get);
  return all.filter(live);
}

/** What was typed in this form earlier. It stays kept until the entry is sent or thrown away. */
export const keptForm = (href: string): PausedForm | null => current.find((f) => f.href === href && live(f)) ?? null;

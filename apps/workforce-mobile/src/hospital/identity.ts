/**
 * The hospital's own name, address and seal, from its settings (GET <hospital address>/api/public/hospital-identity: public, no sign-in).
 * The last good answer is kept on the phone so the sign-in page and letterheads still show it without a network.
 * When the hospital has not entered them, the app says only "Medicuria": a name or a seal is never invented.
 */
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { createFileKv } from '../offline/fileKv';
import { MEDICURIA } from '../medicuria/config';
import { followHospitalDisplay } from './display';
import { followHospitalZone } from './zone';
import { NO_IDENTITY, parseIdentity, type HospitalIdentity } from './parse';

const KEY = 'hospital-identity';
const FRESH_MS = 5 * 60_000;
const kv = Platform.OS === 'web' ? null : createFileKv('medicuria-hospital');
let current: HospitalIdentity = NO_IDENTITY;
let readAt = 0;
let reading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const set = (v: HospitalIdentity) => { current = v; listeners.forEach((l) => l()); };

/** Shows the kept copy first, then asks the hospital for its name and seal. */
async function read(): Promise<void> {
  if (!current.configured) {
    const saved = await kv?.getItem(KEY).catch(() => null);
    if (saved) try { const v = parseIdentity(JSON.parse(saved)); if (v.configured && !current.configured) set(v); } catch { /* unreadable copy: read again below */ }
  }
  if (!MEDICURIA.server) return;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 15_000);
  try {
    const r = await fetch(`${MEDICURIA.server}/api/public/hospital-identity`, { headers: { Accept: 'application/json' }, signal: stop.signal });
    if (!r.ok) return;
    const v = parseIdentity(await r.json());
    readAt = Date.now();
    if (!v.configured) return;
    set(v);
    await kv?.setItem(KEY, JSON.stringify(v)).catch(() => undefined);
  } catch { /* no network: the kept copy stays */ } finally { clearTimeout(timer); }
}

export function refreshHospitalIdentity(): Promise<void> {
  if (Date.now() - readAt < FRESH_MS) return Promise.resolve();
  reading ??= read().finally(() => { reading = null; });
  return reading;
}
export const getHospitalIdentity = () => current;
export function useHospitalIdentity(): HospitalIdentity {
  return useSyncExternalStore((l) => { listeners.add(l); void refreshHospitalIdentity(); void followHospitalZone(); void followHospitalDisplay(); return () => { listeners.delete(l); }; }, getHospitalIdentity, getHospitalIdentity);
}

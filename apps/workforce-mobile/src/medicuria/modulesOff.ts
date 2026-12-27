/**
 * The modules this hospital has switched off, as the gateway says them with its answers (header X-Medicuria-Modules-Off, "none" when all are on).
 * The rights of such a module leave the person's list here, so its pages and buttons are not offered; the services refuse them in any case.
 */
import { useSyncExternalStore } from 'react';
import table from './moduleRights.json';

let off: readonly string[] = [];
const listeners = new Set<() => void>();

/** Null: this answer says nothing about it, so the last known list stays. */
export function modulesOffSaid(header: string | null | undefined): void {
  if (typeof header !== 'string' || !header.trim()) return;
  const now = header.split(',').map((x) => x.trim()).filter((x) => /^(M\d\d|PROGRAMMES)$/.test(x)).sort();
  if (now.join() === off.join()) return;
  off = now;
  listeners.forEach((l) => l());
}
export const moduleIsOff = (id: string): boolean => off.includes(id);
/** Emergency care is always offered: the services decide. */
const EMERGENCY = new Set(['triage:emergency-intake', 'm29:emergency_declare', 'm29:casualty_read', 'm29:casualty_record', 'clinical:emergency-patient-access']);
const RULES = table as unknown as { modules: [string, string, string[]][]; stays: Record<string, string[]> };
/**
 * Does this right belong to switched-off modules only? The same rule as the sign-in service (ModuleCatalog.java): in each service the longest
 * beginning owns a right, and some rights stay whatever is switched. A right two services know (medication:) goes when both owners are off.
 */
export function rightIsOff(right: string): boolean {
  const r = right.trim();
  if (!off.length || EMERGENCY.has(r) || Object.values(RULES.stays).some((l) => l.some((p) => r.startsWith(p)))) return false;
  const owners = new Map<string, [string, number]>();
  for (const [id, service, starts] of RULES.modules) for (const p of starts) if (r.startsWith(p) && p.length > (owners.get(service)?.[1] ?? 0)) owners.set(service, [id, p.length]);
  return owners.size > 0 && [...owners.values()].every(([id]) => moduleIsOff(id));
}
export const withoutOff = (rights: readonly string[]): readonly string[] => (off.length ? rights.filter((r) => !rightIsOff(r)) : rights);
/** Does a page or a button need a right of a switched-off module? Then "not switched on" is the honest answer, not "not your job". */
export const needsOff = (needs: readonly string[] | undefined): boolean => !!needs?.some((n) => n.split('+').some(rightIsOff));

const known = () => off;
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useModulesOff = (): readonly string[] => useSyncExternalStore(subscribe, known, known);

export const HR_OFF = {
  en: 'Human resources is not switched on at this hospital. Your own profile and leave stay open.',
  fr: 'Les ressources humaines ne sont pas activées dans cet établissement. Votre profil et vos congés restent ouverts.',
} as const;

/** What each drawn button does (which of them a person sees: access.ts): a form, a document, another page, a filter of the list, or nothing on the phone yet (with the reason). */
import { screenOf, SPEC, type DrawnButton, type DrawnScreen } from './spec';
import { tabName } from './words';
import { placesOf, type Place } from './printedOn';
import { isDoc, isForm, isMissing, isOpen, wireOf } from './wire';
import { profileWire } from './wire/shared/open';
import type { DocWire, FormWire, OpenWire, Wire, WireRow } from './wire/types';

export type Target =
  | { kind: 'form'; wire: FormWire } | { kind: 'open'; wire: OpenWire } | { kind: 'doc'; wire: DocWire | null } | { kind: 'page'; screen: string }
  | { kind: 'filter' } | { kind: 'missing'; why: string };
export type Button = { label: string; key: string; drawn: DrawnButton | null; target: Target; /** A paper made on other pages of the desk: the pages it leads to, best first (access.ts takes the first this person may open). */ places?: Place[] };

export const NOT_ON_PHONE = 'This is done on the hospital computer for now.|Ceci se fait sur l’ordinateur de l’hôpital pour l’instant.';
export const en = (s: string) => s.split('|')[0];
/** "Preview and print this list" and "… this record" are the same on every page and print what is on the screen. */
export const isPrintList = (b: DrawnButton | null) => !!b && b.doc === 'gp' && /list/i.test(en(b.label));
export const isPrintRecord = (b: DrawnButton | null) => !!b && b.doc === 'gp' && !isPrintList(b);

function target(desk: string, b: DrawnButton | null, w: Wire | undefined): Target {
  if (isForm(w)) return { kind: 'form', wire: w };
  if (isOpen(w)) return { kind: 'open', wire: w };
  if (isDoc(w)) return { kind: 'doc', wire: w };
  if (isMissing(w)) return { kind: 'missing', why: w.why };
  if (isPrintList(b) || isPrintRecord(b)) return { kind: 'doc', wire: null };
  if (b?.form || b?.doc || b?.docTitle) return { kind: 'missing', why: NOT_ON_PHONE };
  if (b?.screen) return screenOf(desk, b.screen) ? { kind: 'page', screen: b.screen } : { kind: 'missing', why: NOT_ON_PHONE };
  return { kind: 'filter' };
}

/** The two-language name of a button this desk's drawing lacks but another desk's has: a wire is keyed by the English words alone. */
let named: Map<string, string> | null = null;
function bothLanguages(k: string): string {
  if (k.includes('|')) return k;
  named ??= new Map(Object.values(SPEC.screens).flatMap((s) => [...s.buttons, ...s.rowButtons]).filter((b) => b.label.includes('|')).map((b) => [en(b.label), b.label]));
  return named.get(k) ?? k;
}

/** Where a paper button leads that makes nothing itself: to the page that prints the paper. */
export const leadTo = (p: Place): Target => ({ kind: 'open', wire: { kind: 'open', needs: p.needs, href: () => `/(staff)/desk/${p.screen}` } });

/** The buttons of a drawn page or record, each with what it does; a button that does not fit this record is left out. */
export function buttonsOf(desk: string, screen: string, s: DrawnScreen, of: 'page' | 'record', row?: WireRow | null): Button[] {
  const wire = wireOf(desk, screen);
  const map: Record<string, Wire & { when?: (r: WireRow) => boolean; offered?: () => boolean }> = (of === 'record' ? wire?.rowActions : wire?.actions) ?? {};
  const byEn = new Map(Object.entries(map).map(([k, w]) => [en(k), [k, w] as const]));
  const fits = (w?: { when?: (r: WireRow) => boolean; offered?: () => boolean }) => w?.offered?.() !== false && (!w?.when || !row || w.when(row));
  const out: Button[] = [];
  const seen = new Set<string>();
  for (const b of of === 'record' ? s.rowButtons : s.buttons) {
    const key = en(b.label);
    if (seen.has(key)) continue;
    seen.add(key);
    const given = byEn.get(key)?.[1];
    // A desk without a patient page of its own opens the short profile, with the parts its rights allow; where a page says why it has none, that stands.
    const w = key === 'Open full profile' && !given ? profileWire(desk) ?? undefined : given;
    if (!fits(w)) continue;
    const does = target(desk, b, w);
    const places = does.kind === 'missing' && b.doc && (!w || screen === 'w-print-documents') ? placesOf(desk, screen, b) : [];
    out.push({ label: b.label, key, drawn: b, target: places.length ? leadTo(places[0]) : does, ...(places.length ? { places } : {}) });
  }
  // Steps the service needs that the drawing has no button for.
  for (const [key, [k, w]] of byEn) if (!seen.has(key) && !isMissing(w) && fits(w)) out.push({ label: bothLanguages(k), key, drawn: null, target: target(desk, null, w) });
  return out;
}
/** A sample line of the drawing ("Alice NgoMedical ward A · 1 late"), read there as a button: a name run into the next words. */
const isSample = (label: string) => /\p{Ll}\p{Lu}/u.test(en(label));
/** The tabs of a page: the drawn ones and the drawn buttons that only sort the list, by name, never with a figure of the drawing. */
export const tabsOf = (desk: string, screen: string, s: DrawnScreen): string[] =>
  [...s.tabs, ...buttonsOf(desk, screen, s, 'page').filter((b) => b.target.kind === 'filter' && !isSample(b.label)).map((b) => b.label)].map(tabName);

/** A paper: made here, printed on the page it leads to, or drawn as one. It stands under "Documents" and is never a line's next step. */
export const isPaper = (b: Button) => b.target.kind === 'doc' || !!b.drawn?.doc;

/** The main (solid navy) button: the first page action, unless it is a danger or the report of an incident, which the drawing keeps white. */
export function mainButton(list: Button[]): Button | null {
  const first = list.find((b) => b.drawn?.act != null);
  return first && !first.drawn?.danger && first.key !== 'Report an incident' ? first : null;
}
export const buttonOf = (desk: string, screen: string, s: DrawnScreen, of: 'page' | 'record', key: string) => buttonsOf(desk, screen, s, of).find((b) => b.key === key) ?? null;

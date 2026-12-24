/**
 * Where a paper is really printed: the pages of the same desk whose own button makes that paper from the hospital's records. The page "Print documents"
 * and the paper buttons that make nothing themselves lead there; the paper is then printed from its patient, its record or its list.
 */
import { screenOf, SPEC, type DrawnButton } from './spec';
import { isDoc, isForm, wireOf } from './wire';
import type { Needs } from './wire/types';

export type Place = { screen: string; needs?: Needs };
const en = (s: string) => s.split('|')[0];
/** "Payment receiptP11 · 80 mm" and "Print payment receipt" name the same paper. */
const nameOf = (label: string) => en(label).split(' · ')[0].replace(/(DOC-M\d+-\d+|P\d{2})$/, '').replace(/^(Preview and print|Print|Preview) /i, '').trim().toLowerCase();
/** When several pages print a paper: the one that holds them all. */
const BEST: Record<string, string> = { 'imaging report': 'w-studies-and-images' };
const known = new Map<string, Map<string, Place[]>>();

/** The pages of a desk on which each paper can be printed. */
function papersOf(desk: string): Map<string, Place[]> {
  const had = known.get(desk);
  if (had) return had;
  const map = new Map<string, Place[]>(), at = (key: string, p: Place) => { const l = map.get(key) ?? []; if (!l.some((x) => x.screen === p.screen)) l.push(p); map.set(key, l); };
  for (const id of Object.keys(SPEC.screens).filter((k) => k.startsWith(`${desk}:`)).map((k) => k.slice(desk.length + 1))) {
    const s = screenOf(desk, id)!, w = wireOf(desk, id);
    for (const [wires, drawn] of [[w?.actions, s.buttons], [w?.rowActions, s.rowButtons]] as const) {
      for (const [label, x] of Object.entries(wires ?? {})) {
        const code = drawn.find((b) => en(b.label) === en(label))?.doc;
        // Some papers ask a question first (which day, which patient): a form drawn as a paper, or called "Print …".
        if (!isDoc(x) && !(isForm(x) && (code || /^print /i.test(label)))) continue;
        const place = { screen: id, needs: x.needs };
        if (code && code !== 'gp') at(`#${code}`, place);
        at(nameOf(label), place);
      }
    }
  }
  known.set(desk, map);
  return map;
}
/** The pages of this desk that print the paper of a drawn button, the exact paper first; none when no page does. */
export function placesOf(desk: string, screen: string, b: DrawnButton): Place[] {
  const name = nameOf(b.label), papers = papersOf(desk), found = [...(b.doc && b.doc !== 'gp' ? papers.get(`#${b.doc}`) ?? [] : []), ...(papers.get(name) ?? [])];
  // "Accounts · A4" is the print of the page called Accounts.
  const page = b.doc === 'gp' ? Object.keys(SPEC.screens).filter((k) => k.startsWith(`${desk}:`) && nameOf(SPEC.screens[k].title) === name).map((k): Place => ({ screen: k.slice(desk.length + 1) })) : [];
  const first = BEST[name];
  return [...found, ...page].sort((a, b) => Number(b.screen === first) - Number(a.screen === first)).filter((p, i, all) => p.screen !== screen && all.findIndex((q) => q.screen === p.screen) === i);
}

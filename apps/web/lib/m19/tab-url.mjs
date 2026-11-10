/**
 * Which M19 billing workbench a URL selects, and the URL a tab choice should produce.
 * Pure functions: no window, no router, so they can be tested without a browser.
 *
 * The shell catalog links the seven billing screens as /workforce/revenue/billing#S01 ... #S07 (the legacy form), so a #hash must keep working.
 * Direct links may also use ?screen=S03 (or ?tab=S03). A hash wins over a query because it is the most recent in-page choice.
 * Anything unknown selects nothing: the caller falls back to its default and never renders an unknown workbench.
 */
export const TABS = Object.freeze(["S01", "S02", "S03", "S04", "S05", "S06", "S07", "setup"]);

const byLower = new Map(TABS.map((t) => [t.toLowerCase(), t]));
const clean = (v) => (typeof v === "string" ? byLower.get(v.trim().toLowerCase()) ?? null : null);

export function tabFromLocation(search = "", hash = "") {
  const fromHash = clean(String(hash).replace(/^#/, ""));
  if (fromHash) return fromHash;
  const q = new URLSearchParams(String(search));
  return clean(q.get("screen")) ?? clean(q.get("tab"));
}

/** Same path and unrelated query parameters, the screen/tab query removed, the hash set to the tab. */
export function tabUrl(pathname, search, tab) {
  if (!TABS.includes(tab)) throw new Error("unknown_tab");
  const q = new URLSearchParams(String(search));
  q.delete("screen");
  q.delete("tab");
  const rest = q.toString();
  return String(pathname) + (rest ? "?" + rest : "") + "#" + tab;
}

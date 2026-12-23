"use strict";
// SYNTHETIC stacks only. What the browser tests that photograph and judge whole pages have in common: listening to the reads of a page, waiting until
// they are done, measuring the page as the browser drew it, and the summary file. Used by e2e_director_pages_browser, e2e_plain_addresses_browser and
// e2e_every_dashboard_pictures_browser. Layout evidence only.
const fs = require("node:fs"), path = require("node:path");
const { WEB_PORT } = require("./e2e-env.cjs");
const OIDC = process.env.MEDICURIA_SYNTHETIC_OIDC_PORT || "13444";

/** The internal number of a record, and its first eight characters shown in place of a name. */
const LONG = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const PIECE = /(?<![\w-])(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{8}(?![\w-])/;
/** The sentences a page writes when a service is missing or refused to answer. */
const WRONG = /not connected|non relié|could not be read|(?:n’a|n’ont) pas pu être lu|did not answer|n’a pas répondu|cannot read the|ne peut pas lire|not read(?: just now)?:|non lus? (?:pour l’instant )?:|something went wrong|une erreur/i;
const pause = ms => new Promise(r => setTimeout(r, ms));

/** Chrome with the two host names of the synthetic stack led to this machine. */
const launch = chromium => chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
  args: [`--host-resolver-rules=MAP web-synthetic.test 127.0.0.1:${WEB_PORT}, MAP oidc-synthetic.test 127.0.0.1:${OIDC}`, "--no-sandbox"] });

/**
 * The one answer of the test system that says nothing about a page. The two screen lock settings are read from the sign-in service, and on the
 * test system that read answers 503 on every page (seen in the runs of 23 December 2026).
 * The web server gives this answer whenever the sign-in service (staff-signin) is not running or cannot be reached. up-e2e.sh prepares that service but
 * does not start it, so a test system brought up with that script alone answers 503 here. A workflow that starts staff-signin as well should not see it. Exactly this address with exactly this status is left out, by the tests that name it; any other answer of it, and every other read, counts.
 */
const TEST_SYSTEM_ONLY = "503 /api/operations/auth/screen-lock";

/** Every /api/ read of the page: how many still run, and which failed. ignore: failures ("503 /api/...") that do not count. */
function listen(page, { ignore = [] } = {}) {
  const s = { open: new Set(), failed: [], last: Date.now() };
  const api = r => new URL(r.url()).pathname.startsWith("/api/"), end = r => { if (s.open.delete(r)) s.last = Date.now(); };
  page.on("request", r => { if (api(r)) { s.open.add(r); s.last = Date.now(); } });
  page.on("requestfinished", end);
  // A read cancelled because the page was left is no failure; the browser names it ERR_ABORTED.
  page.on("requestfailed", r => { end(r); if (api(r) && !/ERR_ABORTED/.test(r.failure()?.errorText || "")) s.failed.push("lost " + new URL(r.url()).pathname); });
  page.on("response", r => { if (!api(r.request()) || r.status() < 400) return; const said = r.status() + " " + new URL(r.url()).pathname; if (!ignore.includes(said)) s.failed.push(said); });
  return s;
}
/** Until no read has been running for half a second; at most `most` milliseconds, since the shell also polls. */
async function settle(s, most = 15000) {
  const stop = Date.now() + most;
  while (Date.now() < stop && (s.open.size || Date.now() - s.last < 500)) await pause(100);
  await pause(200);
}

/**
 * Everything that can be judged from the page as drawn by the browser. Runs in the page, so it uses nothing from outside itself.
 * root: the part of the page to judge. iconed: what must always have an icon. mark: a page title must have its mark.
 * neighbours: a heading or button without icon is named where the ones beside it have one.
 */
function measure({ root: where, iconed = "", mark = false, neighbours = false }) {
  const root = document.querySelector(where), bad = { border: [], wide: [], icon: [] };
  if (!root) return { bad, text: "" };
  const seen = e => { const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 1 && r.height > 1 && c.visibility !== "hidden" && c.display !== "none"; };
  const say = e => (e.textContent || e.getAttribute("aria-label") || e.tagName).trim().replace(/\s+/g, " ").slice(0, 50);
  const scrolls = e => /(auto|scroll|hidden|clip)/.test(getComputedStyle(e).overflowX);
  const held = (e, top) => { for (let p = e.parentElement; p && p !== top; p = p.parentElement) if (scrolls(p)) return true; return false; };
  // 1. Cards: every written word and every control keeps a distance from a visible border.
  for (const card of root.querySelectorAll(".cx-card,.cx-kpi,section,[class*=card]")) {
    if (!seen(card)) continue;
    const c = getComputedStyle(card), b = card.getBoundingClientRect(), has = s => parseFloat(c["border" + s + "Width"]) > 0 && c["border" + s + "Style"] !== "none";
    if (!(has("Left") && has("Top"))) continue;
    const hit = (r, e) => {
      if (r.width < 2 || r.height < 2 || e.closest(".visually-hidden") || (e.closest("[class*=card],.cx-kpi,section") !== card)) return;
      const side = r.left - b.left < 4 ? "left" : r.top - b.top < 4 ? "top" : !held(e, card) && b.right - r.right < 4 ? "right" : b.bottom - r.bottom < 4 && !held(e, card) ? "bottom" : "";
      if (side) bad.border.push(side + ": " + say(e));
    };
    const words = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    while (words.nextNode()) { const n = words.currentNode, e = n.parentElement; if (!n.data.trim() || !seen(e) || getComputedStyle(e).position === "absolute") continue; const g = document.createRange(); g.selectNodeContents(n); hit(g.getBoundingClientRect(), e); }
    for (const e of card.querySelectorAll("button,input,select,a[class]")) if (seen(e)) hit(e.getBoundingClientRect(), e);
  }
  // 2. Nothing wider than the page, unless it lies in a box that scrolls by itself.
  const width = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth > width + 1) bad.wide.push("the page scrolls sideways: " + document.documentElement.scrollWidth + " of " + width);
  for (const e of root.querySelectorAll("*")) if (seen(e) && e.getBoundingClientRect().right > width + 1 && !held(e, document.body) && !e.closest(".visually-hidden")) bad.wide.push(say(e));
  // 3. Icons where the drawing has them. Filter chips and links inside a sentence have none there.
  const ICON = "svg,i[class*=ti-]";
  if (iconed) for (const e of root.querySelectorAll(iconed)) if (seen(e) && !e.querySelector(ICON)) bad.icon.push(say(e));
  if (mark && !root.querySelector(".cx-mark svg") && root.dataset.view !== "home") bad.icon.push("no mark beside the page title");
  if (neighbours) {
    // The icon of a heading may stand inside it or just before it.
    const has = e => !!e.querySelector(ICON) || !!e.previousElementSibling?.matches("svg,.cx-mark");
    const near = (e, kind) => { let p = e.parentElement; for (let i = 0; p && p !== root && i < 2; i++, p = p.parentElement) { const others = [...p.querySelectorAll(kind)].filter(x => x !== e && seen(x)); if (others.length) return others; } return []; };
    for (const kind of ["button", "h1", "h2", "h3"]) for (const e of root.querySelectorAll(kind))
      if (seen(e) && e.textContent.trim() && !has(e) && near(e, kind).some(has)) bad.icon.push(kind + " " + say(e));
  }
  for (const k of Object.keys(bad)) bad[k] = [...new Set(bad[k])].slice(0, 6);
  return { bad, text: root.innerText };
}

/** What is wrong with the open page, in words, and its text. */
async function reasons(page, s, options) {
  const why = [], { bad, text } = await page.evaluate(measure, options);
  if (!text) why.push("nothing is written in this part of the page");
  if (bad.border.length) why.push("touches the border of its card: " + bad.border.join(" | "));
  if (bad.wide.length) why.push("wider than the page: " + bad.wide.join(" | "));
  if (bad.icon.length) why.push("no icon: " + bad.icon.join(" | "));
  if (LONG.test(decodeURIComponent(page.url()))) why.push("long number in the address");
  if (LONG.test(text)) why.push("long number in the text: " + text.match(LONG)[0].slice(0, 13) + "...");
  const piece = text.match(PIECE);
  if (piece) why.push("piece of an internal number in the text: " + piece[0]);
  const wrong = text.split("\n").find(l => WRONG.test(l));
  if (wrong) why.push("the page says: " + wrong.trim().slice(0, 140));
  if (s.failed.length) why.push("failed read: " + [...new Set(s.failed)].slice(0, 8).join(", "));
  return { why, text };
}

/** The list of results, said as they come and written to summary.txt and summary.json. kinds: the words a result can be. */
function report(out, kinds) {
  fs.mkdirSync(out, { recursive: true });
  const results = [], count = k => results.filter(r => r.result === k).length;
  return {
    results, count,
    note(what, result, why = "") { results.push({ what, result, why }); console.log(result.padEnd(10), what, why); },
    write() {
      const text = results.map(r => [r.result.padEnd(10), r.what, r.why].join(" ").trimEnd()).join("\n") + `\n\nSUMMARY ${kinds.map(k => k + " " + count(k)).join(" ")} of ${results.length}\n`;
      fs.writeFileSync(path.join(out, "summary.txt"), text);
      fs.writeFileSync(path.join(out, "summary.json"), JSON.stringify(results, null, 1));
      return text;
    }
  };
}
module.exports = { LONG, PIECE, WRONG, TEST_SYSTEM_ONLY, pause, launch, listen, settle, measure, reasons, report };

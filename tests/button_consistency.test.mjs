// Owner, 2026-12-10: actions inside a list or table row are compact on desktop (32px) and stay 48px on a phone; buttons use one set of
// colours everywhere. Outlined buttons: surface fill, navy label, control border. Filled: the action fill. Danger: the danger fill.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";

const web = new URL("../apps/web/", import.meta.url);
const css = readFileSync(new URL("app/globals.css", web), "utf8");
function cssFiles(dir, out = []) {
  for (const e of readdirSync(dir, {withFileTypes: true})) {
    if (e.name === "node_modules" || e.name === ".next") continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) cssFiles(p, out); else if (e.name.endsWith(".css")) out.push(p);
  }
  return out;
}
const files = ["components", "app"].flatMap(d => cssFiles(new URL(d, web).pathname.replace(/^\/([A-Za-z]:)/, "$1")));
const rules = files.flatMap(f => [...readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m => ({f, sel: m[1].trim(), body: m[2]})));
const isButton = r => /(^|[.,\s])\.?(btn|button|primary|secondary|danger|quiet|iconBtn)[A-Za-z]*(?=[,\s:{]|$)/.test(r.sel) && !/svg|:hover|:focus|:disabled|\[aria-disabled/.test(r.sel);

test("one compact row-action height: 32px on desktop, the 48px touch height on a phone", () => {
  assert.match(css, /--control-height-row:32px/);
  assert.match(css, /@media\(max-width:767px\)\{:root\{[^}]*--control-height-row:var\(--control-height-bedside\)/);
});
test("table rows and row-action groups take the compact height from the one token", () => {
  assert.match(css, /tbody td:not\(\[data-roomy\]\),\[data-row-actions\],\[class\*="rowActions"\]\{--control-height:var\(--control-height-row\)/);
});
test("outlined buttons have a navy label everywhere, never the action colour", () => {
  const off = rules.filter(r => /cursor:pointer/.test(r.body) && /background:var\(--surface\)/.test(r.body) && /(^|;)\s*color:var\(--action\)/.test(r.body));
  assert.deepEqual(off.map(r => r.f.split(/[\/]/).pop() + " " + r.sel), []);
});
test("button rules use the shared colour tokens: no raw colours, no stray border or danger tokens", () => {
  const off = rules.filter(isButton).filter(r => /(background|color|border(-color)?):[^;]*#[0-9a-fA-F]{3,8}\b/.test(r.body) || /var\(--danger-fg\)/.test(r.body) || /border(-color)?:[^;]*var\(--border\)/.test(r.body) || (/background:var\(--danger\)/.test(r.body) && /color:var\(--on-action\)/.test(r.body)));
  assert.deepEqual(off.map(r => r.f.split(/[\/]/).pop() + " " + r.sel), []);
});

test("one font: screen style sheets only inherit the font or use the one --font-ui token", () => {
  assert.match(css, /:root\{--font-ui:Inter,/);
  const off = files.filter(f => !/print/.test(f.split(/[\/]/).pop())).flatMap(f => [...readFileSync(f, "utf8").replace(/@font-face\{[^}]*\}/g, "").matchAll(/font-family:([^;}]*)/g)].filter(m => !["inherit", "var(--font-ui)"].includes(m[1].trim())).map(m => f.split(/[\/]/).pop() + " " + m[1]));
  assert.deepEqual(off, []);
});
test("clean cards: a card or panel focused by the page draws no edge", () => {
  assert.match(css, /\[tabindex="-1"\]:not\(\[role\]\):is\(:focus,:focus-visible\)\{outline:none;box-shadow:none\}/);
});

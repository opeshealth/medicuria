// Owner, 28 December 2026: one list look everywhere; the model is the notifications list (`table.list-rows`, docs/spec/styling.md section 7).
// The shared kits render `table.list-rows` themselves. The older workbench tables are styled by CSS modules (`.table`, `.opsTable`); their class
// composes the global `list-look`, which the ONE LIST block of globals.css gives the same look on a screen of 768px and wider, so every screen
// that uses such a module follows the model without a change to the screen. Source-text checks: they read the sources, not a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = p => readFileSync(join(root, p), "utf8").replaceAll("\r\n", "\n");
const noComments = s => s.replace(/\/\*[\s\S]*?\*\//g, "");
const globals = noComments(read("apps/web/app/globals.css"));

const MODULES = [
  ["apps/web/app/workforce/operations/operations.module.css", "opsTable"],
  ["apps/web/app/workforce/referrals/referrals.module.css", "table"],
  ["apps/web/app/workforce/mortuary/mortuary.module.css", "table"],
  ["apps/web/app/workforce/specialties/specialties.module.css", "table"],
  ["apps/web/app/workforce/scheduling/scheduling.module.css", "table"],
  ["apps/web/components/analytics/analytics.module.css", "table"],
  ["apps/web/components/fleet/fleet.module.css", "table"],
  ["apps/web/components/offline/offline.module.css", "table"],
  ["apps/web/components/reliability/reliability.module.css", "table"],
  ["apps/web/components/nutrition/nutrition.module.css", "table"],
  ["apps/web/components/facility-configuration/facility-configuration.module.css", "table"],
  ["apps/web/components/pharmacy/pharmacy.module.css", "table"],
  ["apps/web/components/triage/acuity-policy.module.css", "table"],
  ["apps/web/components/nursing/nursing-workspace.module.css", "table"],
  ["apps/web/components/dashboards/kit/kit.module.css", "table"],
  ["apps/web/components/hr/hr.module.css", "table"],
];

test("the shared kits render the model list themselves", () => {
  for (const [file, pattern] of [
    ["apps/web/components/billing-and-cashier/cx/Kit.tsx", /<table className="list-rows cx-tb">/],
    ["apps/web/components/patient-portal/portal-kit.tsx", /<table className="list-rows"/],
    ["apps/web/components/programmes/drawn/Register.tsx", /<table className="list-rows">/],
    ["apps/web/components/drawn-support/register/RegisterApp.tsx", /<table className="list-rows">/],
    ["apps/web/components/identity-and-access/admin-it/Register.tsx", /list-rows/],
    ["apps/web/components/support-clinics/register/Workspace.tsx", /list-rows/],
    ["apps/web/components/nursing/NurseKit.tsx", /listClass="list-rows cx-tb"/],
  ]) assert.match(read(file), pattern, file);
});

test("the table class of every workbench module composes the global list look, once, in a plain class rule", () => {
  for (const [file, cls] of MODULES) {
    const css = noComments(read(file));
    const at = css.search(new RegExp("(^|[}\\s])\\." + cls + "\\{composes:list-look from global;"));
    assert.ok(at >= 0, file + ": ." + cls + " composes list-look");
    assert.equal(css.split("composes:list-look from global").length - 1, 1, file + ": once");
    // composes is only valid at the top level (not inside a media query)
    const before = css.slice(0, at + 1);
    assert.equal((before.match(/\{/g) || []).length, (before.match(/\}/g) || []).length, file + ": at the top level");
  }
});

test("globals.css gives table.list-look the look of the model, on a screen only and not on a phone or on paper", () => {
  const start = globals.indexOf("@media screen and (min-width:768px){\n table.list-look{");
  assert.ok(start > globals.indexOf("table.list-rows.list-rows.list-rows{inline-size:100%"), "inside the ONE LIST block, after the model");
  assert.ok(start < globals.indexOf(":root{--page-gutter:"), "before the DESKTOP WIDTHS block");
  const block = globals.slice(start, globals.indexOf(":root{--page-gutter:"));
  assert.equal(globals.split("table.list-look").length - 1, block.split("table.list-look").length - 1, "no list-look rule outside this screen-only block");
  assert.match(block, /table\.list-look\{inline-size:100%;border-collapse:separate;border-spacing:0 var\(--space-2\)/);
  assert.match(block, /table\.list-look thead th\{[^}]*background:none;border:0;color:var\(--navy\);[^}]*font-weight:700;[^}]*white-space:nowrap\}/);
  assert.match(block, /table\.list-look tbody :is\(td,th\)\{[^}]*block-size:var\(--list-row-height\);background:var\(--surface\);border:0;border-block:1px solid var\(--navy\)/);
  assert.match(block, /table\.list-look tbody :is\(td,th\):first-child\{border-inline-start:1px solid var\(--navy\);[^}]*var\(--radius-card\)[^}]*font-weight:600\}/);
  assert.match(block, /table\.list-look tbody :is\(td,th\):last-child\{border-inline-end:1px solid var\(--navy\)/);
  assert.match(block, /table\.list-look tbody tr:hover>:is\(td,th\)\{background:var\(--surface-hover\)\}/);
  // the frame of the older table gives up its own edge: the rows are the frame
  assert.match(block, /div:has\(>table\.list-look\)\{border:0;border-radius:0;background:none;[^}]*overflow-x:auto\}/);
  // one class of weight, so a row state of the module (selected, urgent, a tone) keeps its colours; flat
  assert.doesNotMatch(block, /list-look\.list-look/);
  assert.doesNotMatch(block, /shadow|gradient|z-index/);
});

test("the filled row button of the ONE LOOK block reaches every table body, so the older tables get it too", () => {
  assert.match(globals, /:is\(tbody td:not\(\[data-roomy\]\),\[data-row-actions\]/);
});

test("the document names the route", () => {
  const doc = read("docs/spec/styling.md");
  assert.match(doc, /composes:list-look from global/);
  assert.match(doc, /Below 768px and on paper such a table keeps the rules of its module/);
});

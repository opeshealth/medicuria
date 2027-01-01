// Owner, 28 December 2026: "the platform must never look clean on one screen and dirty on another". One layout from 1280 to 2560px wide: the page
// takes the room the sidebar leaves, lists take the full width, fields stand in readable columns, cards fill the row and a row of buttons breaks
// between buttons, never inside one. And one list look: the notifications list is the model of every `table.list-rows`.
// Source-text checks (docs/spec/styling.md, sections 7, 8 and 8a): they read the style sheets and the document, not a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = p => readFileSync(join(root, p), "utf8").replaceAll("\r\n", "\n");
const noComments = s => s.replace(/\/\*[\s\S]*?\*\//g, "");
const globals = noComments(read("apps/web/app/globals.css"));
const shell = noComments(read("apps/web/components/app-shell/app-shell.module.css"));
const doc = read("docs/spec/styling.md");
/** The declarations of the first rule whose selector is exactly `selector`. */
const rule = (css, selector) => {
  const at = css.indexOf("\n" + selector + "{") >= 0 ? css.indexOf("\n" + selector + "{") + 1 : css.indexOf(selector + "{");
  assert.ok(at >= 0, "rule not found: " + selector);
  return css.slice(at + selector.length + 1, css.indexOf("}", at));
};
const desktop = globals.slice(globals.lastIndexOf("@media(min-width:1024px){"));
const lists = globals.slice(globals.indexOf("table.list-rows.list-rows.list-rows{inline-size:100%"));

test("the content column of the shell has no maximum width and one gutter", () => {
  const main = rule(shell, ".main");
  assert.doesNotMatch(main, /max-(width|inline-size)/);
  assert.match(main, /inline-size:100%/);
  assert.match(main, /padding:var\(--space-2\) var\(--frame-inset\) var\(--space-5\)/);
  assert.match(shell, /--frame-inset:var\(--page-gutter,var\(--space-5\)\)/);
  assert.match(globals, /--page-gutter:var\(--space-5\)/);
  assert.doesNotMatch(rule(shell, ".content"), /max-(width|inline-size)/);
  // the page column is the window less the sidebar
  assert.match(shell, /grid-template-columns:var\(--side-width\) minmax\(0,1fr\)/);
});

test("a dashboard or work page has no pixel limit on a desktop", () => {
  assert.match(desktop, /:root\{--content-dashboard-max:none\}/);
  for (const [file, selector] of [
    ["apps/web/app/workforce/mortuary/mortuary.module.css", ".root"],
    ["apps/web/app/workforce/referrals/referrals.module.css", ".root"],
    ["apps/web/app/workforce/operations/operations.module.css", ".root"],
    ["apps/web/app/workforce/operations/operations.module.css", ".opsWorkbench"],
    ["apps/web/components/content/content.module.css", ".shell"],
    ["apps/web/components/nutrition/nutrition.module.css", ".shell"],
    ["apps/web/components/nursing/nursing-workspace.module.css", ".root"],
    ["apps/web/components/facility-configuration/facility-configuration.module.css", ".area>.section"],
    ["apps/web/components/app-shell/workspace-home.module.css", ".workspace"],
  ]) {
    const r = rule(noComments(read(file)), selector);
    assert.match(r, /max-width:var\(--content-dashboard-max\)/, file + " " + selector);
    assert.doesNotMatch(r, /max-width:\d+px/, file + " " + selector);
  }
});

test("the drawn pages take the room, and a settings panel never stands in the column of its menu", () => {
  assert.match(desktop, /\[class\*="dw-"\]\[class\]\[class\] #ds-root \.ds-page,\[class\*="dw-"\]\[class\]\[class\] :is\(\.nt-page,\.mp,\.su-one\)\{max-width:none\}/);
  assert.match(desktop, /\[class\*="dw-"\]\[class\]\[class\] \.su:not\(:has\(>\.su-nav\)\)\{grid-template-columns:minmax\(0,1fr\)\}/);
  assert.match(desktop, /\[class\*="dw-"\]\[class\]\[class\] \.su-row\{grid-template-columns:minmax\(0,1fr\) minmax\(200px,320px\)\}/);
});

test("forms stand in readable columns that fill the row", () => {
  assert.match(globals, /--field-min:300px/);
  assert.match(desktop, /\.form-stack,\.content-form,\.form-section\{max-width:none\}/);
  assert.match(desktop, /\.form-section,\.form-section\[data-columns="2"\],\.form-section\[data-columns="3"\]\{grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,var\(--field-min\)\),1fr\)\)\}/);
  // what is not one field takes the whole row; a long text keeps a readable width
  assert.match(desktop, /\.form-section>\.field:has\(>textarea\)\{grid-column:1\/-1\}/);
  assert.match(desktop, /textarea\{max-inline-size:var\(--content-form-max\)\}/);
  assert.match(globals, /\.field-grid\{display:grid;grid-template-columns:repeat\(auto-fill,minmax\(min\(100%,var\(--field-min\)\),1fr\)\)/);
});

test("cards fill the row", () => {
  assert.match(globals, /--card-min:280px/);
  assert.match(globals, /\.auto-grid\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(min\(100%,var\(--card-min\)\),1fr\)\)/);
});

test("a row of actions breaks between buttons, never inside one", () => {
  assert.match(globals, /\.actions\{display:flex;flex-wrap:wrap;align-items:center;gap:var\(--space-2\)\}/);
  assert.match(globals, /\.button-row\{display:flex;flex-wrap:wrap;align-items:center;gap:var\(--space-2\)\}/);
  const rows = /:is\(\.actions,\.button-row,\.form-actions,\.cx-acts,\.cx-row,\.listtools,[^{]*>:is\(button,a\[class\]\)[^{]*\{([^}]*)\}/.exec(desktop);
  assert.ok(rows, "the rule for a button in a row of actions");
  assert.match(rows[1], /flex-shrink:0/);
  assert.match(rows[1], /white-space:nowrap/);
  assert.match(rows[1], /max-inline-size:100%/);
  // a group of row buttons and a grid of large tiles are not such a row
  assert.match(rows[0], /\[data-row-actions\]/);
  assert.match(rows[0], /\[class\*="bigActions"\]/);
});

test("one list: the notifications list is the model of every table.list-rows", () => {
  assert.match(globals, /--list-row-height:44px/);
  assert.match(lists, /^table\.list-rows\.list-rows\.list-rows\{inline-size:100%;border-collapse:separate;border-spacing:0 var\(--space-2\)\}/);
  // header: small bold navy words in one line, with their icon
  assert.match(lists, /table\.list-rows\.list-rows\.list-rows th\{[^}]*color:var\(--navy\)[^}]*font-weight:700[^}]*white-space:nowrap\}/);
  assert.match(lists, /table\.list-rows\.list-rows\.list-rows th svg\{inline-size:var\(--icon-sm\)/);
  // row: a 1px navy edge with the card radius; a row that tells a state keeps its own colour
  assert.match(lists, /tbody tr:not\(\[data-handed="true"\],[^{]*\)>td\{border-block:1px solid var\(--navy\)/);
  assert.match(lists, /\)>td:first-child\{border-inline-start:1px solid var\(--navy\)\}/);
  assert.match(lists, /\)>td:last-child\{border-inline-end:1px solid var\(--navy\)\}/);
  assert.match(lists, /tbody td\{block-size:var\(--list-row-height\)/);
  assert.match(lists, /tbody td:first-child\{border-start-start-radius:var\(--radius-card\)/);
  // the second line under the title, and the cell of the row's buttons
  assert.match(lists, /td>:is\(b,strong,a\):first-child\+small[^{]*\{display:block;color:var\(--muted\)/);
  assert.match(lists, /td:is\(\[data-action\],:has\(>\[data-row-actions\]\)\)\{inline-size:1%;white-space:nowrap\}/);
  // the base look (a phone, and before the heavier rules) has the same colours
  assert.match(globals, /table\.list-rows th\{[^}]*color:var\(--navy\)[^}]*font-weight:700/);
  assert.match(globals, /table\.list-rows td\{[^}]*border-block:1px solid var\(--navy\)/);
  // the phone card is not touched
  assert.match(globals, /@media\(max-width:767px\)\{\n table\.list-rows,table\.list-rows tbody,table\.list-rows tr,table\.list-rows td\{display:block\}/);
});

test("no gradient, shadow or !important came with these rules", () => {
  assert.doesNotMatch(lists, /gradient|box-shadow|text-shadow|!important/);
});

test("the master styling document states the model list and the desktop widths", () => {
  for (const words of [
    "## 7. Lists: one list look", "The model is the notifications list", "1px edge in `--navy`", "--list-row-height",
    "## 8a. Desktop widths", "must never look clean on one screen and dirty on another", "1280px", "2560px",
    "--page-gutter", "--content-dashboard-max", "--field-min", "--card-min", ".auto-grid", ".field-grid", ".button-row",
    "repeat(auto-fill, minmax(min(100%, var(--field-min)), 1fr))", "tests/desktop_widths_one_layout.test.mjs",
  ]) assert.ok(doc.includes(words), "styling.md must state: " + words);
});

test("one sidebar: one width, one row height, one gap, one line of words, on every desk", () => {
  for (const token of ["--sidebar-width:254px", "--sidebar-width-laptop:204px", "--sidebar-item-height:36px", "--sidebar-item-gap:1px", "--sidebar-icon:21px", "--sidebar-icon-gap:13px", "--sidebar-section-gap:12px"])
    assert.ok(globals.includes(token), "token " + token);
  assert.match(shell, /--side-width:var\(--sidebar-width\)/);
  assert.match(shell, /\.sidebar ul\{[^}]*gap:var\(--sidebar-item-gap\)\}/);
  // one line of words in a row of one height; a long name ends in an ellipsis
  const row = rule(shell, ".sidebar a");
  assert.match(row, /gap:var\(--sidebar-icon-gap\)/);
  assert.match(row, /min-height:var\(--sidebar-item-height\)/);
  assert.match(row, /white-space:nowrap/);
  assert.match(rule(shell, ".sidebar a>span"), /min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap/);
  assert.match(read("apps/web/components/app-shell/AppShell.tsx"), /title=\{item\.label\}/);
  // the gaps a drawing gave to one job are not read any more
  assert.equal(rule(shell, ".sidebar li"), "margin:0");
  assert.equal(rule(shell, ".sidebar [data-menu-section]"), "margin-top:var(--sidebar-section-gap)");
  assert.doesNotMatch(shell, /var\(--item-gap|var\(--section-gap/);
  // no variant of the menu for a job, a drawing set or a language
  assert.doesNotMatch(shell, /\[data-drawn-(?:set|role)[^\]]*\][^{},]*\.sidebar (?:a|li|ul)\b/);
  assert.doesNotMatch(shell, /\[lang="fr"\][^{},]*\.sidebar/);
  // the pharmacy bar of its own (logo on a full-height sidebar) is gone with its data
  assert.doesNotMatch(shell, /(?:^|[\n},\s])\.shell\[data-drawn-bar\]/);
  assert.doesNotMatch(shell, /(?:^|[\n}])\.navBadge\{[^}]*position:absolute/);
  // no other style sheet styles the sidebar of the shell
  const others = ["apps/web/app/globals.css", "apps/web/components/dashboards/dw/dw.module.css", "apps/web/components/drawn-work/drawn-work.module.css"];
  for (const p of others) assert.doesNotMatch(noComments(read(p)), /#app-sidebar|\[data-shell-sidebar\][^{,]*\{(?![^}]*display:none)/, p);
  for (const words of ["Sidebar: one on every desk", "--sidebar-item-gap", "--sidebar-section-gap", "--sidebar-icon-gap", "one line of words", "is not a second sidebar"])
    assert.ok(doc.includes(words), "styling.md must state: " + words);
});

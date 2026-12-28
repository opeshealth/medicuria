// Owner, 28 December 2026: one palette, one button look, one list look, one sidebar, one master styling document (docs/spec/styling.md).
// The cashier's "Take payment" is the reference: every main action and every action in a list row is filled #073656 with white words and a white
// icon; second actions share one outlined look; red is for destructive actions only. Two heights (44px, 32px in a row), radius 6px for buttons and
// cards, words at weight 600, icons 18px (14px in a row) with one stroke, page title 28px / 600, one link colour, flat (no gradient, no shadow).
// Source-text checks: they read the style sheets and the document, not a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = p => readFileSync(join(root, p), "utf8");
const noComments = s => s.replace(/\/\*[\s\S]*?\*\//g, "");
const globals = noComments(read("apps/web/app/globals.css"));
const actionColours = noComments(read("packages/ux-core/src/action-colors.css"));
const shell = noComments(read("apps/web/components/app-shell/app-shell.module.css"));
const doc = read("docs/spec/styling.md");
const token = name => new RegExp("(?:^|[;{\\s])--" + name + ":([^;}]+)").exec(globals)?.[1]?.trim();
const look = globals.slice(globals.indexOf(":is(a,button):is(.button,.button-primary,.button-secondary,.button-danger,.button-open,.b,.sm,.btn"));

function sheets(dir, out = []) {
  for (const e of readdirSync(join(root, dir), {withFileTypes: true})) {
    if (e.name === "node_modules" || e.name === ".next") continue;
    const p = dir + "/" + e.name;
    if (e.isDirectory()) sheets(p, out); else if (e.name.endsWith(".css")) out.push(p);
  }
  return out;
}
const appSheets = ["apps/web/app", "apps/web/components", "apps/web/styles"].flatMap(d => sheets(d));

test("the tokens of the master styling document exist, with the owner's values", () => {
  assert.match(actionColours, /--action:\s*#073656;/);
  assert.match(actionColours, /--on-action:\s*#FFFFFF;/);
  for (const [name, value] of [
    ["control-height", "44px"], ["control-height-row", "32px"],
    ["radius-control", "6px"], ["radius-card", "6px"], ["radius-chip", "999px"],
    ["weight-button", "600"], ["weight-title", "600"], ["type-page-title", "1.75rem"],
    ["icon-button", "18px"], ["icon-button-row", "14px"], ["icon-stroke", "2"],
    ["light-navy", "#073656"], ["link", "var(--light-navy)"], ["selected-fg", "var(--light-navy)"],
    ["nav-active", "#14667F"], ["nav-selected-bg", "var(--nav-active)"], ["nav-selected", "var(--nav-active)"],
    ["sidebar-bg", "var(--light-navy)"], ["sidebar-width", "254px"], ["sidebar-item-height", "36px"], ["sidebar-item-gap", "1px"], ["sidebar-icon", "21px"],
  ]) assert.equal(token(name), value, "--" + name);
});

test("the shared primary button is filled with the action colour and white words", () => {
  assert.match(globals, /\.button-primary,\.button\[type="submit"\][^{]*\{background:var\(--action\);color:var\(--on-action\);border-color:var\(--action\)\}/);
  assert.match(globals, /\.button,\.button-primary,\.button-secondary,\.button-quiet,\.button-danger\{[^}]*border-radius:var\(--radius-control\)[^}]*font-weight:600/);
  assert.match(globals, /button svg\{width:var\(--icon-button\);height:var\(--icon-button\);flex:none\}/);
});

test("ONE LOOK: every button family of the platform takes the tokens", () => {
  assert.ok(look.length > 0, "the ONE LOOK block stands in globals.css");
  // radius and weight for .button-*, the drawn .b, .sm, .btn
  assert.match(look, /^:is\(a,button\):is\(\.button,\.button-primary,\.button-secondary,\.button-danger,\.button-open,\.b,\.sm,\.btn[^{]*\{border-radius:var\(--radius-control\);font-weight:var\(--weight-button\)/);
  // filled: the primary classes of every family
  assert.match(look, /:is\(a,button\):is\(\.button-primary,\.button-open,\.b\.p,\.sm\.p,\.btn\.p,[^{]*\{background:var\(--action\);border:1px solid var\(--action\);color:var\(--on-action\)\}/);
  // outlined: one look for the second actions
  assert.match(look, /:is\(a,button\):is\(\.button,\.button-secondary,\.b,\.sm,\.btn\)[^{]*\{background:var\(--surface\);border:1px solid var\(--control-border\);color:var\(--navy\)\}/);
  // ...and never inside a list row: there the filled rule must win (the outlined rule weighed more and "Open" stayed white)
  assert.match(look, /:is\(a,button\):is\(\.button,\.button-secondary,\.b,\.sm,\.btn\)[^{]*:not\(:where\(:is\(tbody td:not\(\[data-roomy\]\),\[data-row-actions\],\[class\*="rowActions"\],\.alerts li\) \*\)\)[^{]*\{background:var\(--surface\)/);
  // the icon has the colour of the words and the size of the token, with one stroke
  assert.match(look, / svg\{inline-size:var\(--icon-button\);block-size:var\(--icon-button\)\}/);
  assert.match(look, / :is\(svg,i\)\{color:inherit\}/);
  assert.match(look, /stroke-width:var\(--icon-stroke\)/);
  // 44px on a desktop
  assert.match(look, /@media\(min-width:768px\)\{[\s\S]*\{min-block-size:var\(--control-height\);block-size:auto\}/);
  // tokens only: no literal colour and no !important in the block
  assert.doesNotMatch(look, /#[0-9a-fA-F]{3,8}\b(?![^{}]*\{)/, "no literal colour in a declaration");
  assert.doesNotMatch(look, /!important/);
});

test("ONE LOOK: a row action is filled, 32px, and never wraps or shrinks", () => {
  const row = String.raw`:is\(tbody td:not\(\[data-roomy\]\),\[data-row-actions\],\[class\*="rowActions"\],\.alerts li\)`;
  // every action class in a row is filled, the destructive ones (.button-danger, .r) left red
  assert.match(look, new RegExp(row + String.raw` :is\(a,button\):is\(\.button,\.button-primary,\.button-secondary,\.button-danger,\.button-open,\.b,\.sm,\.btn\)[^{]*:not\(\.button-danger,\.r\)[^{]*\{background:var\(--action\);border:1px solid var\(--action\);color:var\(--on-action\)\}`));
  assert.match(look, new RegExp(row + String.raw`\{--icon-button:var\(--icon-button-row\)\}`));
  const size = new RegExp(row + String.raw` :is\(a,button\)[^{]*\{([^}]*)\}`, "g");
  const bodies = [...look.matchAll(size)].map(m => m[1]);
  const sized = bodies.find(b => /block-size:var\(--control-height-row\)/.test(b));
  assert.ok(sized, "the row rule sets the row height");
  for (const part of ["min-block-size:var(--control-height-row)", "white-space:nowrap", "flex:none", "min-inline-size:max-content", "max-inline-size:none", "overflow-wrap:normal", "overflow:visible"])
    assert.ok(sized.includes(part), part);
  // the list's own action cell keeps its width
  assert.match(globals, /table\.list-rows td\[data-action\]\{inline-size:1%;white-space:nowrap\}/);
});

test("one page title (28px, 600), one card radius and words that break between words in a table", () => {
  assert.match(look, /html:has\(\[data-shell-header\]\) h1[^{]*\{font-size:var\(--type-page-title\);line-height:var\(--lh-page-title\);font-weight:var\(--weight-title\)\}/);
  assert.match(look, /\[class\*="dw-"\]\[class\]\[class\] :is\(\.card,\.cx-card,[^{]*\{border-radius:var\(--radius-card\)\}/);
  assert.match(look, /\.cx-chips:not\(\.tabs\)>button\{border-radius:var\(--radius-chip\)\}/);
  assert.match(look, /:is\(table\.list-rows,table\.rows,\.cx-tb table,table\.tb\) :is\(td,th\)\{overflow-wrap:break-word;word-break:normal\}/);
  // the laboratory's record rows: a cell is never narrower than its longest word (a test name stood one letter per line)
  const lab = noComments(read("apps/web/components/lab/lab-drawn-overrides.module.css"));
  assert.match(lab, /\.host :global\(\.row\)>div\{min-width:min-content;overflow-wrap:break-word\}/);
  assert.doesNotMatch(lab, /:global\(\.row\)>div\{[^}]*overflow-wrap:anywhere/);
});

test("one sidebar: the shell reads the shared tokens and no desk has its own", () => {
  assert.match(shell, /\.shell\{\s*--side-width:var\(--sidebar-width\);/);
  assert.match(shell, /\.shell\{--side-width:var\(--sidebar-width-laptop\);/);
  assert.match(shell, /\.sidebar\{[^}]*background:var\(--side-bg\)/);
  assert.match(shell, /--side-bg:var\(--sidebar-bg,var\(--navy\)\)/);
  assert.match(shell, /\.sidebar ul\{[^}]*gap:var\(--sidebar-item-gap\)\}/);
  assert.match(shell, /\.sidebar a\{[^}]*min-height:var\(--sidebar-item-height\);padding:4px 0 4px 14px;border-radius:var\(--radius-control\)/);
  assert.match(shell, /\.sidebar svg\{width:var\(--sidebar-icon\);height:var\(--sidebar-icon\);[^}]*stroke-width:var\(--icon-stroke\)/);
  assert.match(shell, /\.sidebar a:hover\{background:var\(--nav-active\)\}/);
  assert.match(shell, /\.sidebar a\[aria-current="page"\]\{background:var\(--nav-active\);font-weight:700\}/);
  // the pharmacy's, the laboratory's and the drawings 9 to 21 sidebars are gone
  assert.doesNotMatch(shell, /\.shell\[data-drawn-(?:set="b"|role="(?:pharmacy|laboratory)")\] \.sidebar(?: (?:a|ul|svg)[^{]*)?\{/);
  assert.doesNotMatch(shell, /\.shell\[data-drawn-role="(?:pharmacy|laboratory)"\]\{--side-width/);
  assert.doesNotMatch(shell, /\.shell\[data-drawn-(?:set="b"|role="(?:pharmacy|laboratory)")\] \.sideLabel\{/);
});

test("flat: no gradient and no shadow in any style sheet of the web app", () => {
  const gradients = [], shadows = [];
  for (const f of appSheets) {
    const css = noComments(read(f));
    if (/gradient\(/i.test(css)) gradients.push(f);
    // A ring (0 0 0 Npx) is an outline, not a shadow; --shadow-floating is the one permitted shadow of a floating menu.
    for (const m of css.matchAll(/(?:box|text)-shadow:([^;}]*)/g))
      if (!/^\s*(none|(inset )?0 0 0 |var\(--shadow-floating\))/.test(m[1])) shadows.push(f + ": " + m[1].trim());
  }
  assert.deepEqual(gradients, []);
  assert.deepEqual(shadows, []);
});

test("docs/spec/styling.md states the rules", () => {
  for (const words of [
    "#073656", "--action", "--on-action", "Take payment",
    "44px (`--control-height`)", "32px (`--control-height-row`)",
    "Radius 6px for buttons and cards", "`--radius-control`", "`--radius-card`", "A filter chip is the only round shape",
    "weight 600", "`--weight-button`", "28px / 36px / 600", "`--type-page-title`",
    "18px inside a 44px button (`--icon-button`)", "14px inside a row button (`--icon-button-row`)", "one stroke width",
    "DD/MM/YYYY HH:mm", "`--link`", "`--nav-active`", "#14667F", "`--sidebar-width`",
    "table.list-rows", "never wraps and never shrinks", "white-space:nowrap",
    "No gradients, no shadows", "Delete, cancel a record, and other destructive actions **only**",
  ]) assert.ok(doc.includes(words), "styling.md says: " + words);
});

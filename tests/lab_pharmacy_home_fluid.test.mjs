// Owner, 28 December 2026: every screen fits any desktop width. The laboratory and pharmacy homes were fixed canvases (1242 and 1378 px) zoomed
// to the window; from 1200 px their cards now stand in a grid that takes the width of the home (docs/spec/styling.md, Desktop widths).
// Source-text checks: they read the style sheets, not a browser.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = p => readFileSync(join(root, p), "utf8").replaceAll("\r\n", "\n");
const noComments = s => s.replace(/\/\*[\s\S]*?\*\//g, "");
const dir = "apps/web/components/dashboards/diagnostics/";
const lab = noComments(read(dir + "lab-home.module.css"));
const ph = noComments(read(dir + "pharmacy-home.module.css"));
const home = read(dir + "DiagnosticsDashboard.tsx");
/** The desktop block of a sheet: from its `@media(min-width:1200px){` to the next block that starts at the left edge. */
const desktop = css => {
  const a = css.indexOf("@media(min-width:1200px){");
  assert.ok(a >= 0, "desktop block");
  return css.slice(a, css.indexOf("\n@media", a + 1));
};

for (const [name, css, canvas, cols] of [["laboratory", lab, "lhCanvas", 16], ["pharmacy", ph, "phCanvas", 24]]) {
  test(name + " home: no fixed canvas, no zoom to the window, no card at a pixel place", () => {
    const d = desktop(css);
    assert.doesNotMatch(css, /[;{\s]width:1[0-9]{3}px/, "no four-figure pixel width");
    assert.doesNotMatch(css, /zoom:clamp|zoom:\.\d/, "not scaled to the window");
    assert.match(d, new RegExp("\\." + canvas + "\\{grid-template-columns:repeat\\(" + cols + ",minmax\\(0,1fr\\)\\);width:auto;height:auto;zoom:1!important\\}"));
    assert.doesNotMatch(d, /position:absolute;left:\d+px;top:\d+px;width:\d+px/, "no card placed in drawing pixels");
    assert.doesNotMatch(d, /\bleft:\d{3,}px/, "nothing is placed hundreds of pixels from the left");
    assert.doesNotMatch(d, new RegExp("\\." + canvas + "[^{]*\\{[^}]*height:\\d+px"), "the cards take the height of their content");
    assert.doesNotMatch(css, /shadow|gradient|z-index:\s*\d/i, "flat, no raw layer");
  });
  test(name + " home: a container query on the home, not the window, chooses the rows", () => {
    const d = desktop(css);
    assert.match(css, /container-type:inline-size/);
    assert.match(d, /@container \(min-width:1(18|28)0px\)\{/);
    // every span fits the grid
    for (const m of d.matchAll(/grid-column:span (\d+)/g)) assert.ok(Number(m[1]) <= cols, "span " + m[1]);
  });
}

test("laboratory home: the drawn rows when wide, whole rows and pairs when narrow; each row fills the sixteen columns", () => {
  const d = desktop(lab);
  const narrow = d.slice(0, d.indexOf("@container")), wide = d.slice(d.indexOf("@container"));
  assert.match(narrow, /\.lhCanvas>section\.lhKpi\{grid-column:span 4\}/);
  assert.match(narrow, /\.lhCanvas>section:is\(\.lhWorkload,\.lhEquipment,\.lhStock,\.lhAlerts\)\{grid-column:span 8\}/);
  assert.match(wide, /\.lhCanvas>section\.lhWelcome\{grid-column:span 4\}/);
  assert.match(wide, /\.lhCanvas>section\.lhKpi\{grid-column:span 3\}/); // 4 + 4 x 3 = 16
  assert.match(wide, /\.lhCanvas>section:is\(\.lhQueue,\.lhRecent\)\{grid-column:span 8\}/);
  assert.match(wide, /\.lhCanvas>section:is\(\.lhWorkload,\.lhEquipment,\.lhStock,\.lhAlerts\)\{grid-column:span 4\}/); // 8 + 4 + 4 = 16
  // a long queue scrolls inside its card and a count label wraps instead of being cut
  assert.match(narrow, /\.lhQueue \.lhScroll,\.lhRecent \.lhScroll,\.lhAlerts>div\{max-height:clamp\(192px,34vh,420px\);overflow:auto\}/);
  assert.match(narrow, /\.lhKpiText>span\{white-space:normal/);
  assert.match(narrow, /\.lhQuick>div\{grid-template-columns:repeat\(8,minmax\(0,1fr\)\)\}/);
});

test("pharmacy home: the drawn rows when wide, whole rows when narrow; each row fills the twenty-four columns", () => {
  const d = desktop(ph);
  const narrow = d.slice(0, d.indexOf("@container")), wide = d.slice(d.indexOf("@container"));
  assert.match(narrow, /\.phKpis>\*\{grid-column:span 6\}/); // 4 x 6 = 24
  assert.match(narrow, /\.phCanvas \.phQuick,\.phCanvas \.phCommon\{grid-column:span 12\}/);
  assert.match(wide, /\.phCanvas \.phWelcome\{grid-column:span 5\}/);
  assert.match(wide, /\.phKpis\{display:grid;grid-column:span 19;grid-template-columns:repeat\(4,minmax\(0,1fr\)\);gap:13px\}/); // 5 + 19
  assert.match(wide, /\.phCanvas \.phQueue\{grid-column:span 14\}/);
  assert.match(wide, /\.phCanvas \.phDetail\{grid-column:span 10\}/); // 14 + 10
  assert.match(wide, /\.phCanvas \.phQuick\{grid-column:span 8\}/);
  assert.match(wide, /\.phCanvas \.phCommon\{grid-column:span 10\}/);
  assert.match(wide, /\.phCanvas \.phStock\{grid-column:span 6\}/); // 8 + 10 + 6
  // tiles share their row instead of keeping drawn pixel widths
  assert.match(narrow, /\.phHome \.phQuick>div\{display:grid;grid-template-columns:repeat\(auto-fit,minmax\(90px,1fr\)\)/);
  assert.match(narrow, /\.phTiles>li\{flex:1 1 96px;min-width:0\}/);
  assert.match(narrow, /\.phStock li a\{grid-template-columns:35px minmax\(0,1fr\) auto auto/);
});

test("every hook of the two homes is still in the page", () => {
  for (const hook of ["lab.lhHome", "lab.lhCanvas", "ph.phFit", "ph.phCanvas", "ph.phKpis", "ph.pharmacyWork", 'id="diag-detail"', "data-kpi-row", 'data-diagnostics-home="laboratory"'])
    assert.ok(home.includes(hook), hook);
  for (const cls of ["lhWelcome", "lhKpi", "lhQuick", "lhQueue", "lhWorkload", "lhEquipment", "lhRecent", "lhStock", "lhAlerts"]) assert.match(lab, new RegExp("\\." + cls + "\\b"), cls);
  for (const cls of ["phWelcome", "phStat", "phQueue", "phDetail", "phQuick", "phCommon", "phStock"]) assert.match(ph, new RegExp("\\." + cls + "\\b"), cls);
});

test("the document says so", () => {
  assert.match(read("docs/spec/styling.md"), /A home drawn on a fixed page is not zoomed to the window/);
});

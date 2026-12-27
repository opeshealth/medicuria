// Copies each drawing's <n>-<name>.theme.css verbatim into apps/web/styles/drawn/<n>-<name>.css with every selector
// prefixed by the wrapper class `.dw-<n>`, so two drawings that define the same class differently cannot overwrite
// each other. Nothing is redesigned: values, class names and ids are the drawing's own.
//   node tools/scope-drawing-css.mjs            (writes the files)
//   node tools/scope-drawing-css.mjs --check    (fails if the committed files differ from a fresh run)
import fs from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {SIGN_IN_SHEET, keepSignInLines, readTheList} from "./drawn-colour-list.mjs";
const require = createRequire(import.meta.url);
const postcss = require("postcss");

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const src = path.join(root, "docs", "drawings");
const out = path.join(root, "apps", "web", "styles", "drawn");
const check = process.argv.includes("--check");

const DRAWN_RESET = "@drawn-reset";
const PAGE = /^(:root|html|body)$/;
// A leading page prefix (html, :root, body, html:root, html:root body, html:root :is(#app,body), :is(#app,body)) names the drawing's
// page, which is the .dw-<n> wrapper here. Without this, `html:root X` became `.dw-<n>:root X`, which never matches.
const PAGE_PREFIX = /^(?:(?:html|body)?(?::root)?(?:\s+(?:body|(?::is|:where)\(\s*#app\s*,\s*body\s*\)))?|(?::is|:where)\(\s*#app\s*,\s*body\s*\))(?=$|[\s>+~])/;

function scopeSelector(sel, wrap) {
  let s = sel.trim();
  if (!s) return s;
  const pm = PAGE_PREFIX.exec(s);
  if (pm && /(?:html|body):root|#app|\s/.test(pm[0])) {
    const rest = s.slice(pm[0].length);
    return rest.trim() ? `${wrap}${/^\s*[>+~]/.test(rest) ? rest : " " + rest.trim()}` : wrap;
  }
  // The drawing's own reset. For the doctor it has no weight. For the other accounts it stands once in app/globals.css (DRAWN_RESET), which every
  // page loads first: kept in the drawing's own file it had the same weight as a component's own class, so it removed the padding of every card
  // whenever that file happened to load after the component's (triage page, 23 December 2026).
  if (s === "*") return wrap === ".dw-2" ? `:where(${wrap}, ${wrap} *)` : DRAWN_RESET;
  if (PAGE.test(s)) return wrap;
  const m = /^(:root|html|body)(?=[\s>+~.:#\[])(.*)$/.exec(s);
  if (m) return m[2].startsWith(" ") || m[2].startsWith(">") || m[2].startsWith("+") || m[2].startsWith("~")
    ? `${wrap}${m[2]}` : `${wrap}${m[2]}`;
  return `${wrap} ${s}`;
}

function scopeContainer(node, wrap, id, names) {
  node.each((child) => {
    if (child.type === "rule") {
      if (child.parent.type === "atrule" && /keyframes$/i.test(child.parent.name)) return;
      const scoped = child.selectors.map((s) => scopeSelector(s, wrap));
      if (scoped.includes(DRAWN_RESET)) {
        // Only the spacing reset moves; a drawing's other `*` rules (box-shadow:none) stay in its own file.
        const text = child.nodes.filter((d) => d.type === "decl").map((d) => `${d.prop}:${d.value}`).sort().join(";");
        if (text === "box-sizing:border-box;margin:0;padding:0" && scoped.length === 1) { child.remove(); return; }
        if (/(^|;)(margin|padding)/.test(text)) throw new Error(`${wrap}: this reset differs from the one in app/globals.css: ${child}`);
        child.selectors = scoped.flatMap((s) => (s === DRAWN_RESET ? [`${wrap}, ${wrap} *`] : [s]));
        return;
      }
      child.selectors = scoped;
    } else if (child.type === "atrule") {
      if (/keyframes$/i.test(child.name)) {
        names.set(child.params, `dw${id}-${child.params}`);
        child.params = names.get(child.params);
      } else if (child.nodes) scopeContainer(child, wrap, id, names);
    }
  });
}

// A drawing's script builds one print rule from JavaScript (@page{size:${...}}); it is sample behaviour, not CSS, so it is dropped.
function dropTemplatePlaceholders(rootNode) {
  const bad = [];
  rootNode.walk((n) => {
    const text = n.type === "decl" ? n.prop + ":" + n.value : n.type === "rule" ? n.selector : n.type === "atrule" ? n.name + " " + n.params : "";
    if (text.includes("${")) bad.push(n);
  });
  for (const n of bad) if (n.parent) n.remove();
}

// AGENTS section 6: no gradients. A drawing's gradient (only its sign-in gate preview uses one) becomes the last solid colour in it.
function flattenGradients(rootNode) {
  rootNode.walkDecls((d) => {
    if (!/gradient\(/i.test(d.value)) return;
    const colours = d.value.match(/#[0-9a-fA-F]{3,8}\b/g);
    const important = d.important;
    if (colours && /^background/i.test(d.prop)) { d.prop = "background"; d.value = colours[colours.length - 1]; d.important = important; }
    else d.remove();
  });
}

// A drawing hides its whole page in print and shows only its own paper (.rsheet, or #cx-preview directly under the page). On the platform those
// papers exist only while one is open, so without a condition every ordinary page printed as a blank sheet (Ctrl+P, training note T42).
// The hiding rules therefore apply only while the paper they make room for is on the page (:where keeps their weight as drawn). (.dw-5 keeps its own preview inside #cx-preview.)
function printOnlyWithPaper(rootNode, wrap) {
  rootNode.walkAtRules("media", (at) => {
    if (!/\bprint\b/.test(at.params)) return;
    const paper = at.toString().includes(".rsheet") ? ".rsheet" : '#cx-preview,[role="dialog"][aria-modal="true"]';
    at.walkRules((r) => {
      const hides = r.nodes.some((d) => (d.prop === "visibility" && d.value === "hidden") || (d.prop === "display" && d.value === "none"));
      if (!hides) return;
      r.selectors = r.selectors.map((sel) => sel === `${wrap} *` ? `${wrap}:has(:where(${paper})) *`
        : sel === `${wrap}>*:not(#cx-preview)` ? `${wrap}:has(>:where(#cx-preview))>*:not(#cx-preview)` : sel);
    });
  });
}

// The drawing paints its sample seal (a Medicuria picture of 110 KB) behind the home page. On the platform that is the hospital's own seal, which the
// page gives as --hospital-seal; without one nothing is painted. The sample picture won over the hospital's on the homes that use .mc-glass.
function hospitalSeal(rootNode) {
  rootNode.walkRules(/\.mc-glass::before/, (r) => r.walkDecls(/^background(-image)?$/i, (d) => {
    d.value = d.value.replace(/url\(\s*(["']?)data:image\/[^)]*\1\s*\)/i, "var(--hospital-seal,none)");
  }));
}

// The words under two small charts are drawn below 12px (reception 11.5px, imaging 11px); the platform's smallest text is 12px.
function smallestText(rootNode, wrap) {
  const at = {".dw-4": [".dw-4 .cx-cols em", ".dw-4 .cx-cols span"], ".dw-8": [".dw-8 .cols div"]}[wrap];
  if (at) rootNode.walkRules((r) => { if (r.selectors.some((x) => at.includes(x))) r.walkDecls("font-size", (d) => { if (parseFloat(d.value) < 12) d.value = "12px"; }); });
}

function renameAnimations(rootNode, names) {
  if (!names.size) return;
  rootNode.walkDecls(/^(-webkit-)?animation(-name)?$/i, (d) => {
    d.value = d.value.replace(/[A-Za-z_][\w-]*/g, (w) => names.get(w) ?? w);
  });
}


// The .theme.css holds the drawing's main <style> only. Later <style> elements (platform, mc-colors, mc-inapp-css, ...)
// and CSS that the drawing's script injects (el.textContent=`...`) carry rules too, among them @media(max-width:640px),
// auto-fit grids and clamp(). Every top-level rule of those sources that the theme does not already hold is appended,
// in document order, so the theme's own rules keep their place and output stays deterministic.
const stripPlaceholders = (t) => t.replace(/@page\s*\{(?:[^{}]|\$\{[^{}]*\})*\}/g, (m) => (m.includes("${") ? "" : m));
const norm = (n) => n.toString().replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s+/g, "");
// Reads a JS template literal starting just after its opening backtick. Each ${...} is replaced by the text of any
// template literals nested in it (a drawing switches optional CSS in this way: ${isKit?'':`...`}); other expression
// text is dropped. Returns [text, index after the closing backtick].
function readTemplate(src, i) {
  let text = "";
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") { text += src[i + 1]; i += 2; continue; }
    if (ch === "`") return [text, i + 1];
    if (ch === "$" && src[i + 1] === "{") {
      i += 2;
      let depth = 1, inner = "", expr = "";
      while (i < src.length && depth) {
        const c = src[i];
        if (depth === 1 && c !== "}") expr += c;
        if (c === "`") { const [t, j] = readTemplate(src, i + 1); inner += t; i = j; continue; }
        if (c === "'" || c === '"') { i++; while (i < src.length && src[i] !== c) i += src[i] === "\\" ? 2 : 1; i++; continue; }
        if (c === "{") depth++;
        else if (c === "}") depth--;
        i++;
      }
      // A bare name of a string constant the drawing defines (const R=':is(#mp-root,#mp-veil)') is that string.
      const name = inner === "" ? expr.trim() : "";
      text += inner || (TEMPLATE_CONSTS.get(name) ?? "");
      continue;
    }
    text += ch; i++;
  }
  return [text, i];
}
let TEMPLATE_CONSTS = new Map();
function htmlCssSources(html) {
  const out = [];
  TEMPLATE_CONSTS = new Map();
  for (const c of html.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(['"])([^'"\\\n]*)\2\s*[;,\n]/g)) {
    if (!TEMPLATE_CONSTS.has(c[1])) TEMPLATE_CONSTS.set(c[1], c[3]);
  }
  const re = /<style\b[^>]*>([\s\S]*?)<\/style>|textContent\s*=\s*`/gi;
  let m;
  while ((m = re.exec(html))) {
    if (m[1] !== undefined) { out.push(m[1]); continue; }
    const [css, end] = readTemplate(html, re.lastIndex);
    re.lastIndex = end;
    // Script string: keep it only if it reads as CSS rules (not a status sentence).
    if (/[^{}]+\{[^{}]*:[^{}]*\}/.test(css)) out.push(css);
  }
  return out;
}
function appendMissingHtmlCss(tree, htmlPath) {
  if (!fs.existsSync(htmlPath)) return;
  const seen = new Set();
  tree.walk((n) => { if (n.type === "rule" || n.type === "atrule") seen.add(norm(n)); });
  for (const css of htmlCssSources(fs.readFileSync(htmlPath, "utf8"))) {
    let part;
    try { part = postcss.parse(stripPlaceholders(css)); } catch (e) {
      throw new Error(`${path.basename(htmlPath)}: cannot parse a <style>/script CSS block: ${e.message}`);
    }
    part.each((n) => {
      if (n.type === "comment") return;
      if (n.type === "atrule" && /^(import|charset)$/i.test(n.name)) return;
      const k = norm(n);
      if (seen.has(k)) return;
      n.walkDecls?.((d) => { if (!d.value.replace(/!important/i, "").trim()) d.remove(); }); // a ${} value built by script
      n.walk?.((c) => { if (c.type === "atrule" && c.nodes && !c.nodes.length) c.remove(); });
      if (n.type === "atrule" && n.nodes && !n.nodes.length) return;
      seen.add(k);
      n.raws.before = "\n";
      tree.append(n.clone());
    });
  }
}

// Rules the platform needs after a drawing's own (they were written into the sheet by hand and a rerun would have lost them).
const PLATFORM_RULES = {"7": `
/* The app's windows (DrawnKit DrawnDialog, #veil > #box) as the drawing has them: a white sheet on the right, full height, that scrolls.
   The drawing's own rule above asks for the classes .page.cx, which the shared window does not carry: without this one the window filled
   the width, lay under the top bar and could not scroll, so the Save button of a long form was out of reach. */
.dw-7 #veil{z-index:var(--layer-modal)}
.dw-7 #box:not(.page){position:absolute;right:0;left:auto;top:0;bottom:0;width:560px;max-width:100%;height:auto;margin:0;padding:22px 24px;background:var(--white);overflow:auto}
.dw-7 #box:not(.page)[style*="max-width"]{width:980px}
/* Each tick box on its own line, box and words together. */
.dw-7 #box .cx-form label.chk{display:flex;flex-direction:row;align-items:center;gap:8px;min-height:32px;margin:0}
.dw-7 #box .cx-form label.chk input{flex:none;margin:0}
`};

const files = fs.readdirSync(src).filter((f) => f.endsWith(".theme.css")).sort();
let changed = 0;
const unix = (t) => t.replace(/\r\n/g, "\n");
const compOut = path.join(root, "apps", "web", "components", "drawn");
fs.mkdirSync(out, {recursive: true});
fs.mkdirSync(compOut, {recursive: true});
for (const f of files) {
  const id = f.split("-")[0];
  const wrap = `.dw-${id}`;
  // Raw pass: a drawing's script builds an @page rule from JavaScript (@page{size:${PV.paper...}}); the braces of ${} break CSS parsing and it is sample behaviour, so it is dropped.
  const rawCss = fs.readFileSync(path.join(src, f), "utf8").replace(/@page\s*\{(?:[^{}]|\$\{[^{}]*\})*\}/g, (m) => (m.includes("${") ? "" : m));
  const tree = postcss.parse(rawCss);
  appendMissingHtmlCss(tree, path.join(src, f.replace(".theme.css", ".html")));
  const names = new Map();
  scopeContainer(tree, wrap, id, names);
  renameAnimations(tree, names);
  dropTemplatePlaceholders(tree);
  flattenGradients(tree);
  printOnlyWithPaper(tree, wrap);
  hospitalSeal(tree);
  smallestText(tree, wrap);
  // The drawings' body keeps the browser's line-height:normal; the app body sets 24px, which inherits into every
  // drawn tile. Unless the drawing sets its own page line-height, the wrapper restores normal (first rule, so the
  // drawing's own rules still win).
  let pageLh = false;
  tree.each((n) => { if (n.type === "rule" && n.selectors.includes(wrap)) n.walkDecls(/^(line-height|font)$/i, () => { pageLh = true; }); });
  if (!pageLh) tree.prepend(postcss.rule({selector: wrap, raws: {before: "", after: ""}, nodes: [postcss.decl({prop: "line-height", value: "normal"})]}));
  const header = `/* Generated by tools/scope-drawing-css.mjs from docs/drawings/${f}. Do not edit: change the drawing, then rerun. Wrap the screen in <div class="dw-${id}">. */\n`;
  // Meanings and the navy read the platform's colour list (tools/drawn-colour-list.mjs).
  const plain = tree.toString();
  if (id !== SIGN_IN_SHEET) readTheList(tree);
  const css = id === "2" ? keepSignInLines(plain, tree.toString()) : tree.toString();
  const text = header + css + (PLATFORM_RULES[id] ?? "");
  const target = path.join(out, f.replace(".theme.css", ".css"));
  const had = fs.existsSync(target) ? fs.readFileSync(target, "utf8") : null;
  // Git may write either line ending, so only the text is compared; a sheet checked out with CRLF stays so.
  if (had === null || unix(had) !== unix(text)) {
    changed++;
    if (!check) fs.writeFileSync(target, had?.split("\n", 1)[0].endsWith("\r") ? unix(text).replace(/\n/g, "\r\n") : text);
  }
  const base = f.replace(".theme.css", "");
  const comp = `// Generated by tools/scope-drawing-css.mjs. Wrap a drawn screen: <Dw${id}>...</Dw${id}>. It loads ${base}.css and emits the drawing's wrapper class plus the inner .cx page class the drawings' rules expect.\nimport type {ReactNode} from "react";\nimport "../../styles/drawn/${base}.css";\n\nexport function Dw${id}({children,className}:{children:ReactNode;className?:string}){\n  return <div className={"dw-${id}"+(className?" "+className:"")}><div className="cx">{children}</div></div>;\n}\n`;
  const compTarget = path.join(compOut, `Dw${id}.tsx`);
  const hadComp = fs.existsSync(compTarget) ? fs.readFileSync(compTarget, "utf8") : null;
  if (hadComp === null || unix(hadComp) !== comp) {
    changed++;
    if (!check) fs.writeFileSync(compTarget, comp);
  }
}
if (check && changed) {
  console.error(`${changed} scoped drawing stylesheet(s) are out of date: run node tools/scope-drawing-css.mjs`);
  process.exit(1);
}
console.log(`${files.length} drawings, ${check ? "all current" : changed + " written"}`);

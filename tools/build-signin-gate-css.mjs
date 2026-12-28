// Writes services/staff-signin/src/main/resources/drawn-gate.css: the sign-in gate of the drawings for the staff sign-in pages, which are
// served by the Java service (a strict content policy: no external files, inline style only).
// Source: apps/web/styles/drawn/2-doctor.css (itself generated from the drawing by tools/scope-drawing-css.mjs) and apps/web/styles/gate.css.
// The scope class .dw-2 is removed. DrawnSheetTest checks every line between the "from the drawing" markers against the web sheet.
// Run: node tools/build-signin-gate-css.mjs
import {readFileSync,writeFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const web=readFileSync(join(root,"apps/web/styles/drawn/2-doctor.css"),"utf8").split(/\r?\n/);
const gate=readFileSync(join(root,"apps/web/styles/gate.css"),"utf8");
const strip=s=>s.replaceAll(".dw-2 ","");

// Base rules of the drawing that the gate relies on (button, input, label, the .sm button), then every #gate rule except the
// ECG line, the anatomy figure and the status strip, which the sign-in pages do not carry.
// Found by how each rule begins, not by line number: the drawing's sheet grows, and a wrong line would leave the pages without their controls.
const starts=["button,","button:hover{",".sm{",".sm.p{","small{","label{",".in{"];
const base=starts.map(start=>{
 const found=web.filter(l=>strip(l).startsWith(start));
 if(found.length!==1)throw new Error(found.length+" rules of the drawing begin with "+start);
 return found[0];
});
const skip=/\.(gecg|ganat|gbody|gvit|gtop)\b/;
const gateRules=web.filter(l=>l.includes("#gate")&&!l.includes(".dw-2, ")&&!skip.test(l));

const tokens=":root{--window-h:100dvh;--sidebar-fg:#FFFFFF;--sidebar-bg:#073656;--sidebar-muted:#C3D2E0;--nav-hover:#104766;--icon-md:20px;--space-1:4px;--space-2:8px;--space-3:12px;--space-4:16px;--space-5:24px;"
 +"--type-body:1rem;--type-helper:.875rem;--lh-helper:1.25rem;--radius-control:6px;--control-height:44px;--control-height-bedside:48px}";

const pages=`/* sign-in pages: form parts the lock screen does not need */
#gate .gform .gx-field{margin-bottom:var(--space-4)}
#gate .gform .gx-field label{margin-bottom:0!important}
#gate .gform .req{color:#B7D0E6;font-weight:400}
#gate .gform .hint{display:block;margin-top:var(--space-1);color:#B7D0E6;font-size:var(--type-helper);line-height:var(--lh-helper)}
#gate .gform .error{display:flex;gap:var(--space-1);align-items:center;margin-top:var(--space-1);color:#FFC2C2;font-size:var(--type-helper);line-height:var(--lh-helper);font-weight:600}
#gate .gform .alert{display:flex;gap:var(--space-2);align-items:flex-start;margin-bottom:var(--space-4);padding:var(--space-3);border:1px solid var(--sidebar-muted);border-radius:var(--radius-control);color:#fff;font-weight:600;overflow-wrap:anywhere}
#gate .gform .alert ul{margin:var(--space-1) 0 0;padding-left:var(--space-5)}
#gate .gform .alert a{color:#fff}
#gate .gform .in[aria-invalid=true]{border:2px solid #FFC2C2}
#gate .gform fieldset{border:0;margin:0 0 var(--space-4)}
#gate .gform legend{display:block;font-size:13px;font-weight:700;color:#D6E6F4}
#gate .gform .choices{display:flex;gap:var(--space-2);margin-top:6px}
#gate .gform .choices label.choice{position:relative;flex:1;display:block;margin:0!important}
#gate .gform .choice input{position:absolute;opacity:0;width:1px;height:1px}
#gate .gform .choice span{display:flex;align-items:center;justify-content:center;gap:var(--space-2);min-height:var(--control-height);padding:0 var(--space-3);border:1px solid var(--sidebar-muted);border-radius:var(--radius-control);cursor:pointer;color:#fff;font-size:15px;font-weight:600}
#gate .gform .choice input:checked+span{background:#fff;color:#073656;border-color:#fff}
#gate .gform .choice input:focus-visible+span{outline:3px solid #fff;outline-offset:2px}
#gate .gseal{display:grid;place-items:center}
#gate.gx .gseal svg{width:54%;height:54%}
/* the hospital's panel and the form's title centred under a large seal, as on /login */
#gate.gx .gbrand{gap:var(--space-5);text-align:center}
#gate.gx .gbrand>div:not(.ganat){max-width:none}
#gate.gx .gseal{width:168px;height:168px;margin:0}
#gate.gx .gx-top{justify-content:center;margin-top:auto}
#gate.gx .gx-top+div{margin-bottom:auto}
#gate.gx .gbrand h1{max-width:none;text-wrap:balance}
#gate.gx .gbrand p{max-width:46ch;margin-inline:auto}
#gate.gx .gfoot2{flex-direction:column;align-items:center;gap:var(--space-1);overflow-wrap:anywhere}
#gate.gx .gform h2{text-align:center!important}
#gate.gx .gform .gsub,#gate.gx .gform .gnote{display:block;text-align:center}
#gate.gx .gform .glang{justify-content:center!important}
@media(min-width:901px){#gate.gx .gbrand{align-self:start;min-height:calc(100dvh - 96px)}}
/* one column: the form first, the hospital's panel after it, as on /login */
@media(max-width:900px){#gate.gx .gform{order:-1}#gate.gx .gbrand{gap:var(--space-4)}#gate.gx .gseal{width:128px;height:128px}}
@media(max-width:600px){#gate.gx .gseal{width:104px;height:104px}}
#gate .gform .help{margin-top:var(--space-3)}
#gate .gform .hint a{color:#fff}
#gate .gform .gx-msg{display:flex;gap:var(--space-2);align-items:flex-start}
#gate .gform svg{stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
@media(max-width:600px){#gate .gform .choice span{min-height:var(--control-height-bedside)}}`;

const out=[
 "/* Generated by tools/build-signin-gate-css.mjs. Do not edit by hand.",
 "   Between the \"from the drawing\" markers: the drawing's sheet (apps/web/styles/drawn/2-doctor.css) with the .dw-2 scope removed, line by line;",
 "   DrawnSheetTest compares each of those lines with that sheet. After them: the drawing's final flat state, then apps/web/styles/gate.css with the",
 "   scope removed, then the parts only these pages need. */",
 tokens,
 "*{box-sizing:border-box;margin:0;padding:0}",
 "html,body{min-height:100%;background:#073656;font-family:system-ui,-apple-system,\"Segoe UI\",Roboto,sans-serif}",
 "/* from the drawing: begin */",
 ...base.map(strip),
 ...gateRules.map(strip),
 "/* from the drawing: end */",
 "/* The drawing's final flat state: one navy page, one flat panel, no motion. */",
 "#gate{background:#073656!important}#gate .gform{background:#0B4468!important;border-radius:8px!important;animation:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}",
 "/* gate additions (apps/web/styles/gate.css) */",
 ...strip(gate).replace(/\/\*[\s\S]*?\*\//,"").trim().split(/\r?\n/),
 pages,
];
writeFileSync(join(root,"services/staff-signin/src/main/resources/drawn-gate.css"),out.join("\n")+"\n");
console.log("drawn-gate.css: "+out.length+" lines");

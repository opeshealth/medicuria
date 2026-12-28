// Launch test, 28 December 2026: flat ring charts (no gradient drawn in a component), one top bar for every desk,
// no empty "QR" box on a paper that is not recorded yet (R19), and a patient list that is not called "matching" before a search (R7).
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {test} from "node:test";

const root=new URL("../",import.meta.url),web="apps/web/";
// CI runs on Linux and the sources are CRLF on Windows: every read is brought to plain line ends.
const read=path=>readFileSync(new URL(path,root),"utf8").replace(/\r\n?/g,"\n");
function sources(dir,out=[]){
 for(const entry of readdirSync(new URL(dir,root),{withFileTypes:true})){
  if(entry.name==="node_modules"||entry.name.startsWith("."))continue;
  if(entry.isDirectory())sources(dir+entry.name+"/",out);else if(/\.tsx$/.test(entry.name))out.push(dir+entry.name);
 }
 return out;
}

test("no component draws a gradient or a shadow in its own markup",()=>{
 const files=[...sources(web+"components/"),...sources(web+"app/")];
 assert.ok(files.length>100,"the components are read");
 for(const file of files)assert.doesNotMatch(read(file),/conic-gradient|linear-gradient|radial-gradient|boxShadow\s*:|box-shadow\s*:/,file);
});

test("the ring chart is one shared flat SVG component, used by the reception, cashier and finance pages",()=>{
 const chart=read(web+"components/ui/DonutChart.tsx"),css=read(web+"components/ui/donut-chart.module.css");
 assert.match(chart,/<svg viewBox="0 0 170 170" role="img" aria-labelledby=\{titleId\+" "\+descId\}/);
 assert.match(chart,/<title id=\{titleId\}>\{label\}<\/title>/);assert.match(chart,/<desc id=\{descId\}>/);
 assert.match(chart,/strokeDasharray=\{`\$\{share\} \$\{100-share\}`\}/);
 assert.match(chart,/className=\{"cx-donut "\+styles\.donut\}/,"the drawn class names stay: the drawn sheets size the ring");
 assert.match(chart,/className=\{"ring "\+styles\.ring\}/);
 // Same size as the drawn ring: 170px outside, a 108px hole (radius 69.5, stroke 31).
 assert.match(css,/\.ring\{[^}]*width:170px;height:170px/);assert.match(css,/\.arc,\.track\{fill:none;stroke-width:31\}/);
 assert.match(css,/font-variant-numeric:tabular-nums/);
 assert.doesNotMatch(css,/gradient|box-shadow/);
 for(const file of ["components/dashboards/office/reception-kit.tsx","components/billing-and-cashier/cx/Kit.tsx","components/dashboards/cashier/FinanceHomeParts.tsx"]){
  const text=read(web+file);
  assert.match(text,/import \{DonutChart\} from "\.\.\/\.\.\/ui\/DonutChart";/,file);
  assert.match(text,/<DonutChart rows=\{[^\n]*palette=\{PALETTE\} label=\{label\}/,file);
 }
});

test("no desk asks for a top bar or a sidebar of its own",()=>{
 const nav=JSON.parse(read(web+"lib/app-shell/role-nav.json"));
 for(const [key,menu] of Object.entries(nav.drawn)){
  assert.equal(menu.bar?.sideLogo,undefined,key);assert.equal(menu.bar?.hospitalPicker,undefined,key);assert.equal(menu.brand,undefined,key);
 }
 // The pharmacy keeps what its bar offered: its search words and the barcode button, in the bar everybody has.
 for(const key of ["R11","R12","JOB-PHARMACIST","JOB-PHARMACYTECHNICIAN"])assert.ok(nav.drawn[key].bar.search.fr&&nav.drawn[key].bar.scan.fr,key);
});

test("R19: a paper that is not recorded yet shows no code box and no \"Scan to verify\"; the stamp of the record shows them",()=>{
 const engine=read(web+"components/print/print-engine.ts");
 assert.doesNotMatch(engine,/:"QR"\}/,"no placeholder letters in the box");
 assert.match(engine,/data-scan="\$\{esc\(own\("scan",lang\)\)\}"\$\{doc\.checkCode\?"":" data-unstamped"\}><span class="mc-lh-qr-box">\$\{doc\.checkCode\?esc\(doc\.checkCode\):""\}<\/span>/);
 assert.match(engine,/<b class="mp-scan"\$\{qr\|\|doc\.checkCode\?"":" data-unstamped"\}>/);
 // Out of sight, but its room is kept: the sheet was measured with the box, and the stamp must not move the footer.
 assert.ok(engine.includes(".mp-foot [data-unstamped]{visibility:hidden}"));
 const stamp=engine.slice(engine.indexOf("export function stampSheets"),engine.indexOf("export function withCopies"));
 assert.match(stamp,/if\(!rel\)return;[\s\S]*querySelectorAll\("\[data-unstamped\]"\)\.forEach\(x=>x\.removeAttribute\("data-unstamped"\)\)/,"shown only once the print is recorded");
 assert.ok(engine.includes(".mp-off .mc-lh-qr,.mp-off .mp-scan,.mp-off [data-release-slot]{display:none!important}"),"an unrecorded print still leaves them off the paper");
});

test("R7: the patient list of the picker is not called \"matching\" before anything was searched",()=>{
 const pickers=read(web+"components/shared-pickers/pickers.tsx");
 assert.doesNotMatch(pickers,/Matching patients|Patients correspondants/);
 assert.equal(pickers.match(/list:"Patients"/g)?.length,2,"English and French");
});

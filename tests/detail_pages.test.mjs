// One-record pages: readable addresses, linked from their lists, English/French parity, references checked before any read,
// and nothing about a record kept in browser storage. Run from the repository root: node --test tests/detail_pages.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readdirSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {RECORD_PAGES,recordPath,validRecordId} from "../apps/web/components/record-detail/detail-routes.mjs";
import {canonicalRedirect,screenPath} from "../apps/web/lib/app-shell/workforce-routes.mjs";

const WEB="apps/web";
const KIT=join(WEB,"components/record-detail");
const read=p=>readFileSync(p,"utf8");
const ID="0f8fad5b-d9cb-469f-a165-70867728950e";
// The list component each record page is opened from.
const LISTS={
 labOrder:"components/lab/drawn/LabFlow.tsx",imagingRequest:"components/imaging/ImagingWorkbench.tsx",prescription:"components/medication/MedicationWorkbench.tsx",
 referral:"components/referrals/ReferralWorkbench.tsx",invoice:"components/billing-and-cashier/cx/Accounts.tsx",payment:"components/billing-and-cashier/cx/ReceiptsRefunds.tsx",
 mortuaryCase:"components/MortuaryWorkbench.tsx",workOrder:"components/OperationsWorkbench.tsx",stockItem:"components/OperationsWorkbench.tsx",
 medicine:"components/content/Formulary.tsx",
};
const COMPONENTS={labOrder:"LabOrderDetail",imagingRequest:"ImagingRequestDetail",prescription:"PrescriptionDetail",referral:"ReferralDetail",
 invoice:"BillingDetail",payment:"BillingDetail",mortuaryCase:"MortuaryCaseDetail",workOrder:"OperationsItemDetail",stockItem:"OperationsItemDetail",medicine:"MedicineDetail"};
// A work order page is drawn on purpose as drawing 18's work order record (SupportClinicsScreen with recordId); every other record page imports its record-detail component.
const PAGE_IMPORT={workOrder:"components/support-clinics/SupportClinicsScreen"};
const pageFile=kind=>{
 const dir=join(WEB,"app",RECORD_PAGES[kind].base);
 const param=readdirSync(dir).find(name=>/^\[[a-zA-Z]+\]$/.test(name));
 return param?join(dir,param,"page.tsx"):null;
};

test("every record page has a readable word address under /workforce, with no module or screen code",()=>{
 assert.equal(Object.keys(RECORD_PAGES).length,10);
 for(const [kind,page] of Object.entries(RECORD_PAGES)){
  assert.match(page.base,/^\/workforce(\/[a-z]+(-[a-z]+)*)+$/,kind);
  assert.doesNotMatch(page.base,/\b(M\d{2}|S\d{2}|G-S\d{2}|fin|hr|mal|sur|uhc)\b/i,kind);
  const path=recordPath(kind,ID.toUpperCase());
  assert.equal(path,page.base+"/"+ID,kind);
  // The address is served as it is: no canonical redirect rewrites it to a coded or other path.
  assert.equal(canonicalRedirect(path,new URLSearchParams()),null,kind);
  // The way back goes to a registered list screen of the owning module.
  assert.ok(page.list.startsWith(page.module+"-S"),kind);
  assert.ok(screenPath(page.list).startsWith("/workforce/"),kind);
 }
});

test("each address has a page file that checks the reference on the server before rendering",()=>{
 for(const kind of Object.keys(RECORD_PAGES)){
  const file=pageFile(kind);
  assert.ok(file&&existsSync(file),kind+" page exists");
  const src=read(file);
  assert.match(src,new RegExp(`guardRecordPage\\("${kind}",`),kind);
  assert.ok(src.indexOf("guardRecordPage(")<src.indexOf("return <"),kind+": guard before render");
  assert.match(src,new RegExp(`${PAGE_IMPORT[kind]??"components/record-detail/"+COMPONENTS[kind]}"`),kind);
 }
 const guard=read(join(KIT,"guard.ts"));
 assert.ok(guard.indexOf("validRecordId(id)")<guard.indexOf("loadShellState()"),"reference checked before the session is consulted");
 assert.match(guard,/notFound\(\)/);
});

test("every new page is linked from its list",()=>{
 for(const [kind,file] of Object.entries(LISTS)){
  const src=read(join(WEB,file));
  assert.match(src,new RegExp(`recordPath\\("${kind}",`),`${file} links to the ${kind} page`);
  assert.match(src,/<RecordLink /,file);
 }
});

test("references are validated before any read",()=>{
 for(const bad of ["","x","../orders","0f8fad5b-d9cb-469f-a165-70867728950e/../x","0f8fad5b-d9cb-069f-a165-70867728950e",ID+"?a=1",null,undefined,42]){
  assert.equal(validRecordId(bad),false,String(bad));
  assert.equal(recordPath("labOrder",bad),null,String(bad));
 }
 assert.equal(recordPath("unknown",ID),null);
 const kit=read(join(KIT,"RecordDetail.tsx"));
 const hook=kit.slice(kit.indexOf("export function useRecord"),kit.indexOf("export function usePart"));
 assert.ok(hook.indexOf("validRecordId(id)")>-1&&hook.indexOf("validRecordId(id)")<hook.indexOf("await load("),"useRecord checks before loading");
 // Every record component reads its main record through useRecord, and only through the same-origin proxies.
 for(const name of new Set(Object.values(COMPONENTS))){
  const src=read(join(KIT,name+".tsx"));
  assert.match(src,/useRecord\(/,name);
  for(const m of src.matchAll(/readJson<[^>]*>\(([^)]*)\)/g))assert.doesNotMatch(m[1],/https?:/,name);
  const paths=[...src.matchAll(/"\/api\/([a-z0-9-]+)\/proxy\//g)].map(m=>m[1]);
  assert.ok(paths.length>0,name);
  assert.ok(paths.every(p=>["lab","imaging","medication","referrals","billing-and-cashier","operations","content","pharmacy"].includes(p)),name+": "+paths.join(","));
 }
 assert.match(kit,/credentials:"same-origin"/);
 assert.match(kit,/redirect:"error"/);
});

test("no record identifier is put in browser storage, cookies, logs or analytics",()=>{
 for(const name of readdirSync(KIT).filter(f=>/\.(tsx?|mjs)$/.test(f))){
  const src=read(join(KIT,name));
  assert.doesNotMatch(src,/localStorage|sessionStorage|indexedDB|document\.cookie\s*=|console\.(log|info|warn|error)|sendBeacon|gtag|analytics/,name);
  assert.doesNotMatch(src,/history\.(pushState|replaceState)/,name);
 }
 // The patient chart is opened with the in-memory hand-off, not with the patient in the address.
 const kit=read(join(KIT,"RecordDetail.tsx"));
 assert.match(kit,/setPatientHandoff\(id\)/);
 assert.doesNotMatch(kit,/patientId=/);
});

/** Keys of one language block `en:{...}` inside a TEXT constant. */
function blockKeys(src,lang,from){
 const start=src.indexOf(lang+":{",from);
 assert.ok(start>-1,lang);
 let depth=0,i=start+lang.length+1;
 for(;i<src.length;i++){if(src[i]==="{")depth++;else if(src[i]==="}"&&--depth===0)break;}
 const body=src.slice(start+lang.length+2,i);
 return {keys:[...body.matchAll(/(?:^|[,{\s])([a-zA-Z][a-zA-Z0-9]*):"/g)].map(m=>m[1]).sort(),end:i};
}
test("English and French wording match key for key",()=>{
 const shared=read(join(KIT,"record-detail-text.ts"));
 const en=blockKeys(shared,"en",0),fr=blockKeys(shared,"fr",en.end);
 assert.ok(en.keys.length>20);
 assert.deepEqual(fr.keys,en.keys,"shared text");
 for(const name of new Set(Object.values(COMPONENTS))){
  const src=read(join(KIT,name+".tsx"));
  const at=src.indexOf("const TEXT=");
  assert.ok(at>-1,name);
  const a=blockKeys(src,"en",at),b=blockKeys(src,"fr",a.end);
  assert.ok(a.keys.length>0,name);
  assert.deepEqual(b.keys,a.keys,name);
 }
 // Page titles are given in both languages.
 for(const kind of Object.keys(RECORD_PAGES))assert.match(read(pageFile(kind)),/recordTitle\(\{en:"[^"]+",fr:"[^"]+"\}\)/,kind);
});

test("record pages use the shared kit, one h1 and tokens only",()=>{
 const kit=read(join(KIT,"RecordDetail.tsx"));
 assert.equal((kit.match(/<h1>/g)??[]).length,1);
 for(const name of new Set(Object.values(COMPONENTS)))assert.doesNotMatch(read(join(KIT,name+".tsx")),/<h1|style=\{\{/,name);
 // Hairline borders and focus outlines aside (1px, 2px) and the phone breakpoint, sizes come from tokens.
 const css=read(join(KIT,"record-detail.module.css")).replace(/@media\([^)]*\)/g,"").replace(/\b[12]px\b/g,"");
 assert.doesNotMatch(css,/#[0-9a-f]{3,8}\b|rgba?\(|box-shadow|gradient|\d+px/i);
});

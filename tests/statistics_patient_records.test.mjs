// Hospital statistician: the patient records behind a figure. Proxy allow-list, the required reason, refusals, and where identifiers may never go.
// Run: node --test tests/statistics_patient_records.test.mjs   (Node 22.18+ strips TypeScript types natively)
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname,join} from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";

const root=join(dirname(fileURLToPath(import.meta.url)),"..");
const web=join(root,"apps/web");
const read=p=>readFileSync(join(web,p),"utf8");
const imp=p=>import(pathToFileURL(join(web,p)).href);
const records=await imp("lib/statistics/records.mjs");
const areas=await imp("lib/statistics/areas.mjs");
const routes=await imp("lib/app-shell/workforce-routes.mjs");
const words=await imp("components/statistics/i18n-records.ts");
const route=read("app/api/statistics/[area]/records/route.ts");
const screen=read("components/statistics/StatRecords.tsx");
const page=read("app/workforce/clinical/[screenId]/page.tsx")+read("app/workforce/clinical/[screenId]/screens.tsx"); // the page chooses a screen; screens.tsx loads it
const shared=read("app/workforce/clinical/[screenId]/page.tsx");
const table=read("components/statistics/FigureTable.tsx");
const helper=read("lib/statistics/records.mjs");
const css=read("components/statistics/statistics.module.css");

const REASON="Checking the figure against the ward register";
const good=(extra={})=>new URLSearchParams({indicator:"inpatient.admissions",from:"2026-11-01",to:"2026-11-30",reason:REASON,...extra});
const CLINICAL=["outpatient","triage","inpatient","mortality","maternity","laboratory","imaging","quality"];
/** One row as the clinical service sends it. The values are invented. */
const sent={recordType:"ADMISSION",recordId:"3f2a1b4c-5d6e-4f70-8a9b-0c1d2e3f4a5b",occurredAt:"2026-11-03T08:15:00Z",patientId:"9c1d2e3f-4a5b-4f70-8a9b-3f2a1b4c5d6e",
 healthId:"HID-0000-1111",patientName:"Test Person",sex:"female",ageYears:0,place:"Medical ward",status:"DISCHARGED"};
const body=(extra={})=>({area:"inpatient",indicator:"inpatient.admissions",breakdown:{},from:"2026-11-01",to:"2026-11-30",zone:"UTC",total:1,rows:[sent],nextCursor:null,...extra});
const request={area:"inpatient",indicator:"inpatient.admissions",breakdown:{ward:"MED"},from:"2026-11-01",to:"2026-11-30"};
/** A stand-in for fetch that answers once and remembers what it was asked. */
function fake(status,json){
 const calls=[];
 const f=async(url,init)=>{calls.push({url:String(url),init});return {ok:status>=200&&status<300,status,json:async()=>{if(json===undefined)throw new Error("no body");return json;}};};
 return {f,calls};
}

// ---------- the proxy allow-list ----------
test("only the eight clinical areas have patient records, and each has one upstream path",()=>{
 for(const a of CLINICAL)assert.equal(records.isRecordsArea(a),true,a);
 for(const a of Object.keys(areas.ENDPOINT_AREAS).filter(a=>!CLINICAL.includes(a)))assert.equal(records.isRecordsArea(a),false,a);
 for(const a of ["","records","../inpatient","inpatient/records","__proto__","constructor",null,undefined,7])assert.equal(records.isRecordsArea(a),false,String(a));
 const q=records.recordsQuery(good());
 assert.equal(q.ok,true);
 assert.equal(records.recordsUpstream("pharmacy",q.query,"https://clinical.internal"),null);
 assert.equal(records.recordsUpstream("nowhere",q.query,"https://clinical.internal"),null);
 const url=new URL(records.recordsUpstream("inpatient",q.query,"https://clinical.internal"));
 assert.equal(url.origin+url.pathname,"https://clinical.internal/api/v1/clinical/statistics/inpatient/records");
 assert.deepEqual([...url.searchParams.keys()].sort(),["from","indicator","limit","reason","to"]);
 assert.equal(url.searchParams.get("reason"),REASON);
});

test("the proxy forwards only the listed parameters, each at most once and each checked",()=>{
 assert.deepEqual(records.recordsQuery(good({patient:"x"})),{ok:false,error:"unsupported_filter"});
 assert.deepEqual(records.recordsQuery(good({healthId:"HID-1"})),{ok:false,error:"unsupported_filter"});
 const twice=good();twice.append("indicator","inpatient.deaths");
 assert.deepEqual(records.recordsQuery(twice),{ok:false,error:"invalid_indicator"});
 for(const bad of ["","admissions","inpatient.","Inpatient.Admissions","inpatient.admissions;drop","inpatient/admissions","a.".padEnd(140,"b")])
  assert.deepEqual(records.recordsQuery(good({indicator:bad})),{ok:false,error:"invalid_indicator"},bad);
 const none=good();none.delete("indicator");
 assert.deepEqual(records.recordsQuery(none),{ok:false,error:"invalid_indicator"});
 assert.deepEqual(records.recordsQuery(good({to:"2026-10-01"})),{ok:false,error:"invalid_period"});
 assert.deepEqual(records.recordsQuery(good({from:"2025-01-01"})),{ok:false,error:"invalid_period"});
 assert.deepEqual(records.recordsQuery(good({zone:"Africa/Douala; x"})),{ok:false,error:"invalid_zone"});
 for(const bad of ["[]","null","\"ward\"","{\"ward\":7}","{\"ward\":\"\"}","{\"name\":\"x\"}","{\"__proto__\":\"x\"}","{\"ward\":\"a\\u0000b\"}","{ward:MED}","{\"ward\":\""+"w".repeat(121)+"\"}"])
  assert.deepEqual(records.recordsQuery(good({breakdown:bad})),{ok:false,error:"invalid_breakdown"},bad);
 for(const bad of ["0","101","-1","1.5","ten","1e1",""])assert.deepEqual(records.recordsQuery(good({limit:bad})),{ok:false,error:"invalid_limit"},bad);
 for(const bad of ["","a b","<x>","c".repeat(513),"a\nb"])assert.deepEqual(records.recordsQuery(good({cursor:bad})),{ok:false,error:"invalid_cursor"},bad);
 const full=records.recordsQuery(good({breakdown:"{\"sex\":\"female\",\"ward\":\"MED\"}",zone:"Africa/Douala",cursor:"eyJvIjo1MH0=",limit:"25"}));
 assert.equal(full.ok,true);
 assert.deepEqual(Object.fromEntries(full.query),{indicator:"inpatient.admissions",breakdown:"{\"ward\":\"MED\",\"sex\":\"female\"}",from:"2026-11-01",to:"2026-11-30",
  zone:"Africa/Douala",reason:REASON,cursor:"eyJvIjo1MH0=",limit:"25"});
 // No breakdown asked means none sent; no limit asked means the page size of the screen.
 const plain=Object.fromEntries(records.recordsQuery(good()).query);
 assert.equal("breakdown" in plain,false);
 assert.equal(plain.limit,String(records.PAGE_SIZE));
 assert.ok(records.PAGE_SIZE>=1&&records.PAGE_SIZE<=records.MAX_LIMIT);
});

// ---------- the reason ----------
test("a reason of 10 to 200 characters is required before anything is read",()=>{
 const without=good();without.delete("reason");
 assert.deepEqual(records.recordsQuery(without),{ok:false,error:"reason_required"});
 for(const bad of ["","too short","         x         ","r".repeat(201),"a reason with a\u0000control character"])
  assert.deepEqual(records.recordsQuery(good({reason:bad})),{ok:false,error:"reason_required"},JSON.stringify(bad));
 const twice=good();twice.append("reason",REASON);
 assert.deepEqual(records.recordsQuery(twice),{ok:false,error:"reason_required"});
 assert.equal(records.cleanReason("  Audit   of the\nNovember return "),"Audit of the November return");
 assert.equal(records.cleanReason("r".repeat(200)),"r".repeat(200));
 assert.equal(records.cleanReason("123456789"),null);
 assert.equal(records.cleanReason(undefined),null);
 assert.equal(records.REASON_MIN,10);assert.equal(records.REASON_MAX,200);
 // The route checks the reason before it exchanges the session or calls the service.
 assert.ok(route.indexOf("recordsQuery(")>0&&route.indexOf("recordsQuery(")<route.indexOf("serviceBearer("));
 assert.ok(route.indexOf("serviceBearer(")<route.indexOf("await fetch("));
});

test("the browser client asks nothing without a valid reason",async()=>{
 const {f,calls}=fake(200,body());
 for(const reason of ["","short",undefined,"r".repeat(201)]){
  const r=await records.loadRecords(request,{reason,fetch:f});
  assert.deepEqual({ok:r.ok,kind:r.kind},{ok:false,kind:"reason"});
 }
 assert.equal(calls.length,0);
 const r=await records.loadRecords({...request,area:"finance"},{reason:REASON,fetch:f});
 assert.deepEqual({ok:r.ok,kind:r.kind},{ok:false,kind:"unavailable"});
 assert.equal(calls.length,0);
 // The screen shows the reason form first and reads only after it is given.
 assert.match(screen,/useState<string\|null>\(null\)/);
 assert.match(screen,/if\(!reason\)return/);
 assert.match(screen,/cleanReason\(/);
 assert.match(screen,/<select id="rec-reason"[^>]*required/);
 assert.match(screen,/<textarea id="rec-detail"/);
 assert.match(screen,/htmlFor="rec-reason"/);assert.match(screen,/htmlFor="rec-detail"/);
 assert.match(screen,/role="alert"/);
});

// ---------- reading, refusal and failure ----------
test("a page of records is read through the same-origin proxy and holds what the screen shows",async()=>{
 const {f,calls}=fake(200,body({total:120,nextCursor:"next-1"}));
 const r=await records.loadRecords(request,{reason:"  "+REASON+" ",zone:"Africa/Douala",cursor:"cur-0",fetch:f});
 assert.equal(r.ok,true);
 assert.equal(r.total,120);assert.equal(r.nextCursor,"next-1");
 assert.deepEqual(r.rows,[{type:"ADMISSION",when:"2026-11-03T08:15:00Z",healthId:"HID-0000-1111",name:"Test Person",sex:"female",age:0,place:"Medical ward",status:"DISCHARGED"}]);
 assert.equal(calls.length,1);
 const url=new URL(calls[0].url,"https://web.test");
 assert.equal(url.pathname,"/api/statistics/inpatient/records");
 assert.deepEqual(Object.fromEntries(url.searchParams),{indicator:"inpatient.admissions",breakdown:"{\"ward\":\"MED\"}",from:"2026-11-01",to:"2026-11-30",zone:"Africa/Douala",
  reason:REASON,cursor:"cur-0",limit:String(records.PAGE_SIZE)});
 assert.equal(calls[0].init.method,"GET");assert.equal(calls[0].init.cache,"no-store");assert.equal(calls[0].init.credentials,"same-origin");
 // An age that is not known stays unknown; a newborn's age of 0 stays 0.
 const unknown=await records.loadRecords(request,{reason:REASON,fetch:fake(200,body({rows:[{...sent,ageYears:null,healthId:null}]})).f});
 assert.equal(unknown.rows[0].age,null);assert.equal(unknown.rows[0].healthId,"");
 const empty=await records.loadRecords(request,{reason:REASON,fetch:fake(200,body({total:0,rows:[]})).f});
 assert.deepEqual({ok:empty.ok,total:empty.total,rows:empty.rows,nextCursor:empty.nextCursor},{ok:true,total:0,rows:[],nextCursor:null});
});

test("a refusal, a figure without records and a failure are three different answers, never an empty list",async()=>{
 const kind=async(status,json)=>{const r=await records.loadRecords(request,{reason:REASON,fetch:fake(status,json).f});assert.equal(r.ok,false);assert.equal("rows" in r,false);return r.kind;};
 assert.equal(await kind(403,{error:"forbidden",details:[]}),"refused");
 assert.equal(await kind(404,{error:"no_row_level_source",details:[]}),"unavailable");
 assert.equal(await kind(401,{error:"identity_denied",details:[]}),"signin");
 assert.equal(await kind(400,{error:"reason_required",details:[]}),"reason");
 assert.equal(await kind(400,{error:"invalid_period",details:[]}),"failed");
 assert.equal(await kind(503,{error:"statistics_unavailable",details:[]}),"failed");
 assert.equal(await kind(500,undefined),"failed");
 // A 200 that is not the agreed shape is a failure too: it is never shown as "no records".
 assert.equal(await kind(200,undefined),"failed");
 assert.equal(await kind(200,{rows:[]}),"failed");
 assert.equal(await kind(200,body({total:"12"})),"failed");
 assert.equal(await kind(200,body({total:-1})),"failed");
 assert.equal(await kind(200,body({rows:null})),"failed");
 assert.equal(await kind(200,body({rows:[null]})),"failed");
 const thrown=await records.loadRecords(request,{reason:REASON,fetch:async()=>{throw new TypeError("network");}});
 assert.deepEqual({ok:thrown.ok,kind:thrown.kind},{ok:false,kind:"failed"});
 // The screen has its own words for each state, a retry on failure only, and the plain refusal the hospital asked for.
 assert.equal(words.dictionariesRec.en["rec.refused"],"You do not have permission to view patient details.");
 assert.match(words.dictionariesRec.fr["rec.refused"],/^Vous n'avez pas l'autorisation de consulter les données des patients\.$/);
 for(const k of ["rec.loading","rec.empty","rec.refused","rec.unavailable","rec.failed","rec.signIn","rec.recorded"])assert.match(screen,new RegExp(`"${k.replace(".","\\.")}"`),k);
 assert.match(screen,/kind="denied"/);
 assert.match(screen,/kind="error"[^>]*onRetry=\{retry\}/);
 assert.doesNotMatch(screen,/kind="denied"[^>]*onRetry/);
 assert.match(route,/statPassThrough\(upstream\.status\)/);
});

// ---------- identifiers stay out of logs and addresses ----------
test("no row and no identifier is written to a log, to storage or to an address",()=>{
 for(const [name,src] of Object.entries({route,screen,page,helper,table})){
  assert.doesNotMatch(src,/console\.|\blogger\b|\.log\(/,`${name}: writes a log`);
  assert.doesNotMatch(src,/localStorage|sessionStorage|indexedDB|document\.cookie|caches\./,`${name}: keeps data in the browser`);
  assert.doesNotMatch(src,/sendBeacon|postMessage|BroadcastChannel/,`${name}: sends data elsewhere`);
 }
 // The proxy answers are never cached, and the upstream read is not either.
 assert.equal((route.match(/"Cache-Control":"no-store"/g)??[]).length,2);
 assert.match(route,/cache:"no-store",redirect:"error"/);
 assert.doesNotMatch(route,/revalidate|unstable_cache|"use cache"/);
 assert.doesNotMatch(route,/export async function (POST|PUT|PATCH|DELETE)/);
 // The screen never changes the address: the reason and the rows live in memory only.
 assert.doesNotMatch(screen,/useRouter|router\.|history\.|location\.(assign|replace|href|search|hash)|window\.open/);
 // The address of the screen says which figure, never who.
 const href=records.recordsHref({area:"inpatient",indicatorKey:"inpatient.admissions",dims:{ward:"MED",sex:"female"},periodStart:"2026-11-01",periodEnd:"2026-11-30"});
 const url=new URL(href,"https://web.test");
 assert.equal(url.pathname,"/workforce/statistics/patient-records");
 assert.deepEqual(Object.fromEntries(url.searchParams),{reportingArea:"inpatient",indicator:"inpatient.admissions",ward:"MED",sex:"female",from:"2026-11-01",to:"2026-11-30"});
 assert.doesNotMatch(url.pathname+url.search,/M\d{2}|S\d{2}|reason|cursor/);
 // What the page reads from its address is the same figure, and nothing else.
 assert.deepEqual(records.pageRequest(Object.fromEntries(url.searchParams)),{ok:true,request:{area:"inpatient",indicator:"inpatient.admissions",breakdown:{ward:"MED",sex:"female"},from:"2026-11-01",to:"2026-11-30"}});
 assert.deepEqual(records.pageRequest({reportingArea:"inpatient",indicator:"inpatient.admissions",from:"2026-11-01",to:"2026-11-30",reason:REASON,healthId:"HID-1",name:"x"}),
  {ok:true,request:{area:"inpatient",indicator:"inpatient.admissions",breakdown:{},from:"2026-11-01",to:"2026-11-30"}});
 assert.deepEqual(records.pageRequest({reportingArea:"finance",indicator:"finance.revenue_collected",from:"2026-11-01",to:"2026-11-30"}),{ok:false,why:"unavailable"});
 for(const bad of [{},{reportingArea:"inpatient"},{reportingArea:"inpatient",indicator:"inpatient.admissions",from:"2026-11-30",to:"2026-11-01"},{reportingArea:"nowhere",indicator:"a.b",from:"2026-11-01",to:"2026-11-30"},
  {reportingArea:["inpatient","triage"],indicator:"inpatient.admissions",from:"2026-11-01",to:"2026-11-30"}])assert.deepEqual(records.pageRequest(bad),{ok:false,why:"invalid"});
 // Every registered address loses an "area" selector on the way in, so the figure's area travels under its own name and survives that step.
 assert.equal(routes.canonicalRedirect(url.pathname,url.search),null);
 assert.equal(routes.screenIdForHref(url.pathname),"M28-S26");
 // The registered address is served by the shared screen page, which must render the records screen, not the switched-off notice.
 assert.match(shared,/screenId==="M28-S26"[\s\S]{0,200}<StatRecords query=/);
 assert.match(shared,/"M28-S27":\{module:"M28",Component:StatTemplates\}/);
 // The service's own identifiers of a person and of a record are not handed to the screen.
 const row=records.toRecord(sent);
 assert.deepEqual(Object.keys(row).sort(),["age","healthId","name","place","sex","status","type","when"]);
 assert.doesNotMatch(JSON.stringify(row),/9c1d2e3f|3f2a1b4c/);
});

test("the list is not exported, printed or copied out, and says that the access is recorded",()=>{
 assert.doesNotMatch(screen,/window\.print|createObjectURL|\.download=|DocActions|recordedDownload|clipboard|statCsv|xlsxBytes/);
 assert.doesNotMatch(screen,/from "\.\/(download|StatPrint|documents)"/);
 assert.match(css,/\/\* patient records \*\/[\s\S]*@media print\{[^}]*\.recList\{display:none\}/);
 assert.match(screen,/styles\.recList/);assert.match(screen,/styles\.recPrintNote/);
 assert.match(words.dictionariesRec.en["rec.recorded"],/recorded/);assert.match(words.dictionariesRec.fr["rec.recorded"],/enregistr/);
 assert.match(words.dictionariesRec.en["rec.notPrinted"],/not printed/);
 // The statement is on screen both before the reason is given and above the list.
 assert.equal((screen.match(/<Recorded\/>/g)??[]).length,2);
 // The rules of the new block: appended at the end, tokens only.
 const block=css.slice(css.indexOf("/* patient records */"));
 assert.ok(css.indexOf("/* patient records */")>css.indexOf("@page stat-document"));
 assert.doesNotMatch(block.replace(/\b1px\b|min-width:768px/g,""),/\d(px|pt|mm|rem|em)\b/);
 assert.doesNotMatch(block,/#[0-9a-fA-F]{3,8}\b|box-shadow|gradient|transition|animation/);
});

// ---------- the link from a figure ----------
test("a figure row links to its records only in a clinical area",()=>{
 assert.match(table,/isRecordsArea\(r\.area\)/);
 assert.match(table,/recordsHref\(r\)/);
 assert.match(table,/icon=\{ListChecks\}/);
 assert.match(table,/"rec\.view"/);
 // The column is there only when at least one row of the table can have records.
 assert.match(table,/const linked=shown\.some\(r=>isRecordsArea\(r\.area\)\)/);
 assert.match(table,/\{linked&&<t[hd]/);
 // The printed document and the files are built elsewhere and carry no such link.
 assert.doesNotMatch(read("components/statistics/StatPrint.tsx"),/recordsHref|patient-records/);
 const hrefOf=area=>records.isRecordsArea(area)?records.recordsHref({area,indicatorKey:area+".x",dims:{},periodStart:"2026-11-01",periodEnd:"2026-11-30"}):null;
 for(const a of CLINICAL)assert.match(hrefOf(a),/^\/workforce\/statistics\/patient-records\?reportingArea=/,a);
 for(const a of ["surgery","blood","finance","pharmacy","appointments","referrals","programmes","specialty"])assert.equal(hrefOf(a),null,a);
});

// ---------- words and the page ----------
test("English and French hold the same keys, every key is used, and the page has a readable address",()=>{
 const en=Object.keys(words.dictionariesRec.en).sort(),fr=Object.keys(words.dictionariesRec.fr).sort();
 assert.deepEqual(fr,en);
 const holes=s=>(s.match(/\{\w+\}/g)??[]).sort().join();
 const all=screen+table;
 for(const k of en){
  assert.ok(words.dictionariesRec.en[k].trim()&&words.dictionariesRec.fr[k].trim(),`empty ${k}`);
  assert.equal(holes(words.dictionariesRec.fr[k]),holes(words.dictionariesRec.en[k]),`placeholders of ${k}`);
  assert.match(k,/^rec\./,k);
  if(!k.startsWith("rec.reason."))assert.ok(all.includes(`"${k}"`),`key ${k} is not used`);
 }
 for(const m of all.matchAll(/"(rec\.[A-Za-z0-9_.]*[A-Za-z0-9_])"/g))if(m[1]!=="rec.reason")assert.ok(en.includes(m[1]),`unknown key ${m[1]}`);
 // Every standard reason has words in both languages and is itself long enough to be a reason.
 assert.ok(words.STANDARD_REASONS.length>=3&&words.STANDARD_REASONS.length<=6);
 for(const id of words.STANDARD_REASONS)for(const lang of ["en","fr"])assert.ok(records.cleanReason(words.trRec(lang,"rec.reason."+id)),`${id} ${lang}`);
 assert.ok(en.includes("rec.reason.other"));
 assert.equal(words.trRec("fr","rec.range",{from:1,to:50,total:120}).includes("120"),true);
 assert.match(page,/import \{StatRecords\} from "..\/..\/..\/..\/components\/statistics\/StatRecords";|const StatRecords=nextDynamic\(\(\)=>import\("\.\.\/\.\.\/\.\.\/\.\.\/components\/statistics\/StatRecords"\)\.then\(m=>m\.StatRecords\)\);/); // static or lazy import of the same export
 assert.match(screen,/^"use client";/);
 assert.match(screen,/<h1>\{t\("rec\.title"\)\}<\/h1>/);
 assert.equal(records.RECORDS_PAGE,"/workforce/statistics/patient-records");
});

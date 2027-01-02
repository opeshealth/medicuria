/**
 * Closing a batch recall and receiving goods that wait for inspection. Both steps failed for everybody: the service read two settings it did not
 * know, and wrote a column the table does not have. These checks compare the Java code with the settings and with the migrations, for the whole
 * operations service, so that the same kind of fault cannot come back unseen. The behaviour itself is tested on PostgreSQL (StockOfficeFormsPgTest,
 * ProcurementPgTest).
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
const root=new URL("../",import.meta.url);
const read=p=>readFileSync(new URL(p,root),"utf8");
const OPS="services/operations-core/src/main/java/org/medicuria/operations/";
const java=readdirSync(new URL(OPS,root),{recursive:true}).map(f=>String(f).replaceAll("\\","/")).filter(f=>f.endsWith(".java")).map(f=>[f,read(OPS+f)]);
const office=read(OPS+"StockOfficeService.java"),api=read(OPS+"StockOfficeApi.java");

test("every setting the operations service reads by name is one it knows",()=>{
 const src=read(OPS+"FacilitySettings.java"),known=new Map();
 // m.put("M22",List.of( SettingSpec.number("key", ...
 for(const part of src.split(/\bm\.put\("/).slice(1))
  known.set(part.slice(0,3),new Set([...part.matchAll(/SettingSpec\.\w+\(\s*"(\w+)"/g)].map(m=>m[1])));
 let seen=0;const unknown=[];
 for(const [file,text] of java)for(const m of text.matchAll(/FacilitySettings\.(?:number|stored)\([^;"]*"(M\d\d)",\s*"(\w+)"/g)){
  seen++;if(!known.get(m[1])?.has(m[2]))unknown.push(`${file}: ${m[1]} ${m[2]}`);
 }
 assert.ok(seen>30,"the settings are found in the code");
 assert.deepEqual(unknown,[]);
});

test("every column the operations service inserts exists in its migrations",()=>{
 const dir="services/operations-core/db/migration/",columns=new Map();
 const add=(t,c)=>{if(!columns.has(t))columns.set(t,new Set());columns.get(t).add(c);};
 for(const f of readdirSync(new URL(dir,root)).filter(n=>n.endsWith(".sql"))){
  const sql=read(dir+f).replace(/--[^\n]*/g,"");
  for(const m of sql.matchAll(/CREATE TABLE(?: IF NOT EXISTS)?\s+medicuria_operations\.(\w+)\s*\(/g)){
   let depth=1,start=m.index+m[0].length,i=start;
   for(;depth>0&&i<sql.length;i++){
    if(sql[i]==="(")depth++;else if(sql[i]===")")depth--;
    if((sql[i]===","&&depth===1)||depth===0){const word=sql.slice(start,i).trim().split(/\s+/)[0];if(word)add(m[1],word);start=i+1;}
   }
  }
  for(const m of sql.matchAll(/ALTER TABLE(?: IF EXISTS)?(?: ONLY)?\s+medicuria_operations\.(\w+)([^;]*);/g))
   for(const c of m[2].matchAll(/ADD COLUMN\s+(?:IF NOT EXISTS\s+)?(\w+)/g))add(m[1],c[1]);
 }
 let seen=0;const missing=[];
 for(const [file,text] of java){
  const joined=text.replace(/"\s*\+\s*(?:\/\/[^\n]*\n\s*)?"/g,"");
  for(const m of joined.matchAll(/INSERT INTO medicuria_operations\.(\w+)(?: AS \w+)?\s*\(([^)"]*)\)/g)){
   seen++;for(const c of m[2].split(",").map(x=>x.trim()))if(!columns.get(m[1])?.has(c))missing.push(`${file}: ${m[1]}.${c}`);
  }
 }
 assert.ok(seen>100,"the inserts are found in the code");
 assert.deepEqual(missing,[]);
});

test("a department can answer a recall, so that a recall that waits for the answers can be closed",()=>{
 assert.match(api,/@GetMapping\("\/recalls\/department"\)[\s\S]{0,220}service\.departmentRecalls\(/);
 assert.match(api,/@PostMapping\("\/recalls\/\{recallId\}\/answers"\)[\s\S]{0,260}service\.answerRecall\(/);
 const contract=JSON.parse(read("contracts/openapi/medicuria-operations-m22-stores-v1.json")).paths,base="/api/v1/operations/M22/stores/office/recalls/";
 assert.ok(contract[base+"department"]?.get);assert.ok(contract[base+"{recallId}/answers"]?.post);
 const proxy=read("apps/web/app/api/operations/proxy/[...segments]/route.ts");
 assert.match(proxy,/recalls\/"\+uuid\+"\/\(\?:close\|answers\|excursion-decision\)/);
 assert.match(proxy,/recalls\\\/department/);
 const page=read("apps/web/components/stock-office/StockDrawnPages.tsx");
 assert.match(page,/"\/answers", \{unitCode/);assert.match(page,/OFFICE \+ "recalls\/department"/);
});

test("the person who closed a recall gets the closed recall again after a lost answer, and nothing is written twice",()=>{
 const body=office.slice(office.indexOf("public Map<String, Object> closeRecall("),office.indexOf("// ---------------------------------------------------------------- period close"));
 const again=body.indexOf("return recallView(id)"),first=body.indexOf("jdbc.update(");
 assert.ok(again>0&&again<first,"the retry returns before anything is written");
 assert.match(body,/a\.actor\(\)\.equals\(rows\.getFirst\(\)\.get\("closed_by"\)\)/);
});

test("the reasons why a recall cannot be closed are said in English and French",()=>{
 const labels=read("apps/web/lib/stock-requests/labels.ts"),errors=read(OPS+"OperationsErrors.java");
 for(const code of ["recall_answers_waiting","recall_stock_still_held","disposal_already_open","pharmacist_decision_required","recall_already_answered","recall_answer_above_received"]){
  const m=new RegExp(`\\b${code}:\\["([^"]+)","([^"]+)"\\]`).exec(labels);
  assert.ok(m,code);assert.notEqual(m[1],m[2],code);
  assert.ok(errors.includes(`"${code}"`),code+" has its own status");
 }
});

/** The body of one Java method, from its name to the next member at the same indent. */
const body=(text,start)=>{const i=text.indexOf(start);assert.ok(i>0,start+" exists");const end=text.slice(i).search(/\r?\n }\r?\n/);return text.slice(i,i+end);};

test("every step that can make stock usable gives a recalled batch to the recall hold",()=>{
 const control=read(OPS+"StockControlService.java"),requests=read(OPS+"StockRequestService.java");
 for(const [text,name] of [[office,"Map<String,Object> decideIntake("],[office,"void applyCountDifference("],[control,"Map<String,Object> decideAdjustment("],
  [control,"Map<String,Object> transfer("],[control,"void arrives("],[control,"Map<String,Object> disposeReturn("],
  [requests,"Map<String, Object> undoPick("],[read(OPS+"ProcurementService.java"),"void createReceiptStock("],[read(OPS+"OperationsStore.java"),"StockBalanceView moveStock("]])
  assert.match(body(text,name),/keepHeldByRecall\(/,name);
 assert.match(body(requests,"Map<String, Object> issueRequest("),/batchRecalled\(/);
 // A transfer that is received and one that is sent back both enter stock through that one step, and through nothing else.
 for(const name of ["Map<String,Object> receiveTransfer(","Map<String,Object> returnTransfer("])assert.match(control.slice(control.indexOf(name),control.indexOf(name)+400),/endTransfer\(/,name);
 const end=body(control,"Map<String,Object> endTransfer(");
 assert.equal(end.match(/\barrives\(/g)?.length,2);assert.doesNotMatch(end,/stock_balances SET on_hand/);
});

test("the database refuses to free or issue a recalled batch, and the person reads why",()=>{
 const sql=read("services/operations-core/db/migration/V1398__m22_a_recalled_batch_stays_held.sql");
 assert.match(sql,/CONSTRAINT TRIGGER m22_recalled_batch_held AFTER INSERT OR UPDATE OF on_hand,reserved,held ON medicuria_operations\.stock_balances/);
 assert.match(sql,/WHEN \(NEW\.movement='ISSUE'\)/);
 assert.match(read(OPS+"OperationsErrors.java"),/"m22_recalled_batch_held","batch_recalled"/);
 assert.equal(read("apps/web/lib/stock-requests/labels.ts").match(/^ *batch_recalled:/gm)?.length,2,"English and French");
 assert.match(office,/openRecallKind/);
 assert.match(read("apps/web/components/stock-office/StockDrawnPages.tsx"),/L\.recalled\(str\(r\.openRecallKind\)\)/);
 // Pharmacy: a recalled batch has no way back to use.
 assert.match(body(read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/StockService.java"),"Reply releaseQuarantine(Actor a,UUID key,UUID batch,ReleaseQuarantine b)"),/"batch_recalled"/);
});

test("the blood list says which reserved units are not paid and never an urgent one",()=>{
 const store=read(OPS+"blood/BloodStore.java"),list=body(store,"List<UnitView> withPayment(");
 assert.match(list,/"RESERVED"\.equals\(u\.state\(\)\)/);assert.match(list,/!u\.urgent\(\)/);
 assert.match(store,/return withPayment\(a,scoped\(/);
 assert.match(body(read(OPS+"billing/ServicePayments.java"),"Map<UUID,String> waiting("),/if\(later==null\)return Map\.of\(\)/);
 assert.match(read("contracts/openapi/medicuria-operations-m15-blood-units-v1.yaml"),/paymentHolds: \{type: boolean/);
 for(const f of ["blood-bank/BloodBankWorkbench.tsx","drawn-support/register/connect-blood.ts"])assert.match(read("apps/web/components/"+f),/paymentHolds===true/,f);
});

test("the job that may close a recall has the page in its menu",()=>{
 // Closing needs m22:adjust. Of the jobs, only the finance manager holds it (through the stores approver).
 const jobs=read("deploy/synthetic/init/job-accounts.catalog").split(/\r?\n/).filter(l=>/^job/.test(l)&&/\bstoresapprover\b/.test(l)).map(l=>l.split("|")[0]);
 assert.deepEqual(jobs,["jobfinancemanager"]);
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 const item=nav.drawn["JOB-FINANCEMANAGER"].after.find(i=>i.href==="/workforce/stores/recall-and-quarantine");
 assert.deepEqual([item?.en,item?.fr,item?.area],["Recall and quarantine","Rappel et quarantaine","M22"]);
});

// The last open findings of 23 December 2026: the insurer's share comes from the agreement, an exemption says which account it covers, stock that does
// not match its movements is said on the first page, the timeline has births and operations, the director reads reasons, quotations and closing notes.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8").replaceAll("\r\n","\n");
const ts=createRequire(path.join(root,"apps/web/package.json"))("typescript");
const js=code=>ts.transpileModule(code,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
/** The text of a file from one marker up to another, so a helper that is not exported can be run. */
const cut=(text,from,to)=>{const a=text.indexOf(from),b=text.indexOf(to,a);assert.ok(a>=0&&b>a,from);return text.slice(a,b);};

test("the insurer's share is filled in from the agreement and another figure is pointed out",()=>{
 const accounts=read("apps/web/components/billing-and-cashier/cx/Accounts.tsx");
 const line=accounts.split("\n").find(l=>l.includes("const agreed=(ref:unknown)"));
 const agreed=new Function("payers","str",js(line)+";return agreed;")([{id:"a",patient_share_percent:"20.00"},{id:"b",patient_share_percent:null},{id:"c",patient_share_percent:0}],v=>v==null?"":String(v));
 assert.equal(agreed("a"),80);
 assert.equal(agreed("c"),100,"the insurer pays everything is an agreement too");
 assert.equal(agreed("b"),null,"no agreement is never read as 0 or 100");
 assert.equal(agreed("unknown"),null);
 assert.match(accounts,/k:"pct",label:w\("Insurer pays \(%\)"\),type:"text",def:agreedPct===null\?"":String\(agreedPct\)/);
 assert.match(accounts,/Number\(v\.pct\)!==agreedPct\?<Note tone="warn">/);
});

test("both forms for credit or exemption say that one account is covered, in both languages",()=>{
 const said="It covers this account only. A patient with another open account needs a request for each.";
 for(const f of ["Accounts.tsx","CashierDesk.tsx"])assert.ok(read("apps/web/components/billing-and-cashier/cx/"+f).includes('w("'+said+'")'),f);
 assert.match(read("apps/web/components/billing-and-cashier/cx/words.ts"),/needs a request for each\.":"Elle ne couvre que ce compte/);
});

test("stock that does not match its movements is said on the first page of the people who answer for it",()=>{
 const queues=read("apps/web/components/stock-office/StockHomeQueues.tsx"),home=read("apps/web/components/stock-office/StockOfficePages.tsx");
 assert.match(queues,/reconciliations\/batch-trace\?state=DIFFERENCE&limit=1/);
 assert.match(queues,/if\(n==="failed"\)return <Line>/,"a read that failed is never silence");
 assert.match(home,/\(role==="storekeeper"\|\|role==="manager"\|\|role==="auditor"\)&&<StockAgainstMovements lang=\{lang\}\/>/);
});

test("the timeline has the births of this mother only, and the operations with their state",()=>{
 const code=cut(read("apps/web/components/encounters/RecordTimeline.tsx"),"const OPERATION:","/** What was done and decided in the emergency").replaceAll("TimelineEntry[]","any[]");
 const {theatreEntries,birthEntries}=new Function(js(code)+";return {theatreEntries,birthEntries};")();
 const births=birthEntries({items:[{birthId:"1",motherPatientId:"AA",bornAt:"2026-12-20T03:00:00Z",mode:"CAESAREAN",outcome:"LIVE_BIRTH",weightGrams:3100,recordedBy:"m"},{birthId:"2",motherPatientId:"bb",bornAt:"2026-12-20T04:00:00Z"}]},"aa","Birth",false);
 assert.deepEqual(births,[{key:"1",at:"2026-12-20T03:00:00Z",what:"Birth · caesarean · live birth · 3100 g",by:"m"}]);
 const cases=theatreEntries({items:[{caseId:"c",procedureCode:"APP",procedureEn:"Appendectomy",procedureFr:"Appendicectomie",state:"COMPLETED",scheduledStart:null,postOp:{recordedAt:"2026-12-21T10:00:00Z",recordedBy:"s"}}]},true);
 assert.deepEqual(cases,[{key:"c",at:"2026-12-21T10:00:00Z",what:"Appendicectomie",state:"terminée",by:"s"}]);
 assert.deepEqual(theatreEntries(undefined,false),[]);
});

test("births are asked by mother or by period, never both",async()=>{
 const {scopedQuery}=await import(pathToFileURL(path.join(root,"apps/web/lib/maternity/proxy-policy.ts")));
 const query=(parts,search)=>scopedQuery("GET",parts,search);
 const id="00000000-0000-4000-8000-000000000001";
 assert.equal(String(query(["births"],new URLSearchParams("patientId="+id))),"patientId="+id);
 assert.equal(query(["births"],new URLSearchParams("patientId="+id+"&from=2026-12-01")),null);
 assert.equal(query(["births"],new URLSearchParams("patientId=x")),null);
 const handler=read("services/clinical-core/src/main/java/org/medicuria/nursing/MaternityHttpHandler.java"),jdbc=read("services/clinical-core/src/main/java/org/medicuria/nursing/MaternityJdbc.java");
 assert.match(handler,/patientFilter==null\?svc\.births\(a,period\):svc\.birthsOf\(a,patientFilter\)/);
 assert.match(jdbc,/birthsOf\(TrustedAccessContext a,UUID mother\)\{\n  read\(a\);NursingDb\.ownPatient\(a,mother\);/);
});

test("the director reads why, who pays and the quotations; a closing note goes only to those who read the whole facility",()=>{
 const inbox=read("services/operations-core/src/main/java/org/medicuria/operations/ApprovalsInbox.java");
 assert.match(inbox,/m\.put\("reason",r\.get\("reason"\)\);m\.put\("costCentre",r\.get\("cost_centre"\)\);m\.put\("quotes",quotes\(a,\(UUID\)r\.get\("id"\)\)\)/);
 const page=read("apps/web/components/analytics/director/Approvals.tsx")+read("apps/web/components/analytics/director/Quality.tsx");
 for(const w of ["apItem.reason","apItem.costCentre","apQuotes.map","one.closingNote"])assert.ok(page.includes(w),w);
 const incidents=read("services/clinical-core/src/main/java/org/medicuria/incidents/IncidentJdbc.java");
 assert.match(incidents,/boolean outcome=a\.capabilities\(\)\.contains\("incident:read_unit"\);\n  m\.put\("closingNote",outcome\?r\.getString\(f\+4\):null\)/);
 const contract=read("contracts/openapi/medicuria-director-governance-v1.yaml");
 assert.match(contract,/quotes:\n\s+type: array/);
});

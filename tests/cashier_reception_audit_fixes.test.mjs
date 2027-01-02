// Cashier and reception audit, 28 December 2026: a held deposit is used on a bill that has no invoice yet, the shift report is offered only once the
// shift is closed and opens by itself, the paper names mobile money and card, a drawer handed over is not called counted, the hospital's daily report
// is named truthfully, the note and coin sheet stands beside the count, Help says what the system does; at reception next of kin, town and identity
// document can be corrected, and the daily report counts the new patients of the day.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8");
const cx="apps/web/components/billing-and-cashier/cx/",office="apps/web/components/dashboards/office/";
const desk=read(cx+"CashierDesk.tsx"),deposits=read(cx+"Deposits.tsx"),shift=read(cx+"MyShift.tsx"),help=read(cx+"Help.tsx"),words=read(cx+"words.ts"),refusals=read(cx+"refusal-words.ts");
const print=read("services/operations-core/src/main/java/org/medicuria/operations/billing/BillingPrintService.java");
const forms=read(office+"ReceptionWorkflows.tsx"),pages=read(office+"ReceptionPages.tsx");
const french=s=>assert.ok(words.includes(JSON.stringify(s)+":")||refusals.includes(s),"French for: "+s);

test("C1: a deposit is used on a bill without an invoice: the invoice is issued by the same press",()=>{
 assert.match(desk,/issue:billOf/);
 assert.match(desk,/bills:toIssue\?\(due>0&&accountId\?\[\{toIssue:true,invoiceId:rowOf\(r\)/);
 assert.match(deposits,/if\(i\.toIssue===true\)\{[^}]*const made=await issue\(\);if\(made\.error\)return made\.error;invoiceId=made\.id;\}/);
 assert.match(deposits,/body:\{invoiceId,amountMinor:m\.minor\}/);
 // A refusal after the invoice was issued says that nothing is lost.
 assert.match(deposits,/The bill is issued and still owed, and the deposit is untouched\. Press again, or take the payment\./);
 french("The bill is issued and still owed, and the deposit is untouched. Press again, or take the payment.");french("This bill");
});
test("C2 and C8: the shift report is not offered before the shift is closed, has words when refused, and opens by itself after Close shift",()=>{
 assert.doesNotMatch(shift,/w\("Print shift report"\)/);
 assert.match(shift,/const closedId=str\(current\?\.shiftId\);done\(w\("Saved"\)\);/);
 assert.match(shift,/if\(!noPrint&&closedId\)void print\("print\/shifts\/"\+closedId/);
 assert.match(refusals,/shift_not_closed:\["[^"]+","[^"]+"\]/);
 assert.match(print,/if\(!"CLOSED"\.equals\(sh\.get\("status"\)\)\)throw BillingException\.conflict\("shift_not_closed"\)/);
});
test("C3: the paper of the shift names mobile money and card of that cashier in the shift's time, apart from the drawer",()=>{
 const q=print.slice(print.indexOf('s.put("nonCashByTender"'),print.indexOf('return store(c,a,"DOC-M19-03"'));
 assert.match(q,/p\.shift_id IS NULL AND p\.created_by=s\.cashier_id AND p\.created_at>=s\.opened_at AND p\.created_at<COALESCE\(s\.submitted_at,s\.closed_at\)/);
 assert.match(q,/d\.shift_id IS NULL AND d\.received_by=s\.cashier_id/);
 assert.match(q,/WHERE s\.cell_id=\? AND s\.facility_id=\? AND s\.shift_id=\?/);
 assert.doesNotMatch(q,/UPDATE|INSERT|DELETE/);
 assert.match(print,/put\("nonCashNotInDrawer","Mobile money and card, not in the drawer","[^"]+"\)/);
 assert.match(print,/l\.apply\("nonCashNotInDrawer"\)/);
 // The drawer is what it was: the cash table still reads the payments of the shift itself.
 assert.match(print,/WHERE cell_id=\? AND facility_id=\? AND shift_id=\? AND status='CONFIRMED' GROUP BY tender_code/);
});
test("C5 and C6: a drawer handed over is badged so, and the hospital's daily report says whose it is",()=>{
 assert.match(shift,/Badge s=\{str\(current\.status\)==="SUBMITTED"\?"Handed over":"Open"\}/);
 assert.match(shift,/label:w\("Print daily cash report of the hospital"\)/);
 assert.doesNotMatch(shift,/Print daily cashier report/);
 french("Print daily cash report of the hospital");french("Daily cash report of the hospital");french("Handed over");
});
test("C4: the note and coin sheet is printed beside Count and close",()=>{
 assert.match(shift,/const sheet:Act=\{id:"countsheet",label:w\("Print note and coin sheet"\)[^\n]*print\("print\/billetage\/"\+str\(current\?\.shiftId\)/);
 assert.equal((shift.match(/items=\{\[close,sheet\]\}/g)??[]).length,2);
 assert.match(shift,/alone&&close,alone&&sheet/);
 french("Print note and coin sheet");
});
test("C9: a direct payment opens with the consultation as its category",()=>{
 assert.match(desk,/const DIRECT_CAT_USUAL="CONSULTATION";/);
 assert.match(desk,/\{k:"cat",label:w\("Category"\)[^}]*\}\)\),def:DIRECT_CAT_USUAL\}/);
 assert.match(desk,/DIRECT_CATS:\[string,string\]\[\]=\[\["CONSULTATION","Consultation"\]/);
});
test("C7: Help says what happens to a paper receipt today",()=>{
 const line="Cash only, on numbered paper receipts. When the connection returns, take each payment again here and keep the paper receipt with the shift papers.";
 assert.ok(help.includes(line));assert.doesNotMatch(help,/entered when the connection returns/);french(line);
});
test("R2: Correct details changes the next of kin, the town and the identity document through the registry's attribute routes",()=>{
 const form=forms.slice(forms.indexOf("export function CorrectForm("),forms.indexOf("const EVIDENCE_CODES="));
 for(const id of ["correct-kin","correct-kin-relation","correct-kin-phone","correct-town","correct-id-type","correct-id-number"])assert.ok(form.includes('id="'+id+'"'),id);
 assert.match(form,/<PhoneInput id="correct-kin-phone"/);
 assert.match(form,/bff\("registry","POST","attributes\/"\+patientId/);
 assert.match(form,/bff\("registry","POST","attribute-retire\/"\+old\.attributeId/);
 // The new value first, the old one ended after: nothing is lost when the second step fails.
 assert.ok(form.indexOf('"attributes/"+patientId,{body:{...body')<form.indexOf('"attribute-retire/"+old.attributeId'));
 // Errors stand under their fields.
 assert.match(form,/<Field label=\{t\.kinPhone\} error=\{at\?\.k==="kp"\?at\.text:undefined\}>/);
 assert.match(form,/setError\(t\.need\+t\.idNumber\)/);
 // Not shown until read: an empty box is never taken for "remove".
 assert.match(form,/rest===null\?<Note>\{t\.restReading\}<\/Note>:rest==="failed"\?<Note>\{t\.restUnread\}<\/Note>/);
 for(const k of ["kinRelation","kinPhone","town","idType","idNumber","idIssuer","restUnread","restReading","oldValueKept","noKinType"])
  assert.equal((forms.match(new RegExp("\\b"+k+":\"","g"))??[]).length,2,k+" in English and French");
});
test("R2: the next of kin is read back in its three parts",async()=>{
 const src=/export function kinParts[\s\S]*?\n\}/.exec(forms)[0].replace("export function kinParts(value:string):{name:string;relation:string;phone:string}","function kinParts(value)");
 const kinParts=new Function(src+";return kinParts;")();
 assert.deepEqual(kinParts("Marie N. (mother) · +237 600 000 001"),{name:"Marie N.",relation:"mother",phone:"+237 600 000 001"});
 assert.deepEqual(kinParts("Marie N."),{name:"Marie N.",relation:"",phone:""});
 assert.deepEqual(kinParts("+237600000001"),{name:"",relation:"",phone:"+237600000001"});
 assert.deepEqual(kinParts(""),{name:"",relation:"",phone:""});
});
test("R4: the daily report counts the new patients of the day from the patient list the clerk reads",()=>{
 assert.match(pages,/useRead<[^>]+>\(canRecords\?"\/api\/registry\/proxy\/page\?order=recent&limit=100":null/);
 assert.match(pages,/NEW_TODAY:Record<Lang,string>=\{en:"New patients registered today",fr:"Nouveaux patients enregistrés aujourd’hui"\}/);
 assert.match(pages,/\.\.\.\(canRecords\?\[\[NEW_TODAY\[l\],newToday===null\?"—":String\(newToday\)\]\]:\[\]\)/);
 assert.match(pages,/return n>0&&n===page\.items\.length&&page\.nextCursor\?n\+"\+":n;/);
});

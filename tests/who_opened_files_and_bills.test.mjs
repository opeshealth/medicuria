// REC-6: opening a stored file and opening a bill leave a line that says who read what, and the line reaches the activity log with its words in
// English and French. The rows themselves are tested on PostgreSQL (DocumentStorePgTest, BillingPgTest); this file keeps the pieces connected.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const OPS="services/operations-core/",JAVA=OPS+"src/main/java/org/medicuria/operations/";
const sources=JSON.parse(read("services/audit-relay/config/sources.json"));
const all=Array.isArray(sources)?sources:Object.values(sources).find(Array.isArray);

test("the relay carries both tables, with the patient as the subject",()=>{
 const sql=read(OPS+"db/migration/V1392__who_opened_a_stored_file_or_a_bill.sql"),words=read("apps/web/lib/audit/activity-words.ts"),names=read("apps/web/lib/audit/activity.ts");
 for(const [table,action,id] of [["stored_document_reads","DOCUMENT_READ","m31.document-reads"],["m19_bill_reads","BILL_READ","m19.bill-reads"]]){
  const s=all.filter(x=>JSON.stringify(x).includes(table));
  assert.equal(s.length,1,table);
  const text=JSON.stringify(s[0]);
  for(const part of [id,action,"patient_ref","read_at","actor_id"])assert.ok(text.includes(part),table+" "+part);
  assert.ok(sql.includes("CREATE TABLE medicuria_operations."+table+"("));
  assert.ok(words.includes(action),action+" has words");
  assert.ok(names.includes(id),"the page knows the source "+id);
 }
 assert.doesNotMatch(sql,/GRANT[^;]*SELECT/,"the service adds rows and cannot read them back");
});
test("every page that opens one bill goes through the call that writes the line",()=>{
 const api=read(JAVA+"billing/BillingApi.java");
 for(const call of ["openedAccount(","openedFolio(","openedInvoice(","openedLedgerInvoice("])assert.ok(api.includes(call),call);
 // The unrecorded reads are for the service itself, never for an address.
 assert.doesNotMatch(api,/\.(?:accountDetail|invoiceDetail)\(/);
 assert.match(read(JAVA+"billing/BillingPrintService.java"),/opened\([^;]*"PRINTED_COPY"/);
});
test("the line of a file is written before its content is read, in the same transaction",()=>{
 const store=read(JAVA+"DocumentStore.java"),body=store.slice(store.indexOf("public FileContent file(")).split("\n }")[0];
 const at=s=>{const i=body.indexOf(s);assert.ok(i>0,s);return i;};
 assert.ok(at("return scoped(")<at("INSERT INTO medicuria_operations.stored_document_reads")&&at("INSERT INTO medicuria_operations.stored_document_reads")<at("files.read("));
});

/**
 * How long documents are kept is set on a form in both languages and passes the ordinary approval steps.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(p,"utf8");
test("M31-S06 carries the bilingual retention period form through the existing item lifecycle",async()=>{
 const ui=read("apps/web/components/forms-and-documents/RetentionCatalogueForm.tsx");
 assert.ok(read("apps/web/components/forms-and-documents/DocumentArchive.tsx").includes("<RetentionCatalogueForm lang="));
 for(const s of ["Retention periods","Durées de conservation",'recordType:"RETENTION_CODE"',"/transitions","expectedVersion:i.version","APPROVE","PUBLISH","RETIRE"])assert.ok(ui.includes(s),s);
 assert.ok(!/localStorage|dangerouslySetInnerHTML/.test(ui));
 const {retentionFields}=await import("../apps/web/lib/forms-and-documents/retention.ts");
 assert.deepEqual(retentionFields({code:"MED-REC",months:"240",basis:"Records policy 4.2"}),{title:"MED-REC",retentionCode:"MED-REC",retentionPeriodMonths:240,reviewBasisRef:"Records policy 4.2"});
 for(const bad of [{code:"bad code",months:"12",basis:"x"},{code:"A",months:"0",basis:"x"},{code:"A",months:"1201",basis:"x"},{code:"A",months:"12",basis:""}])assert.equal(retentionFields(bad),null);
});

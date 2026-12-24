/**
 * Approving templates, keeping periods and signing documents: each command keeps one number for a retry, so it is done once.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");

// SY-13: M31 approval, retention catalogue and signing-review commands keep one command id per user intent.
test("M31 template approval, retention catalogue and signing reviews send through the per-intent call",()=>{
 const frame=read("apps/web/components/forms-and-documents/TemplateFrame.tsx");
 assert.match(frame,/export const callOnce:typeof call=intentCall\(call,new Map<string,string>\(\)\);/);
 assert.match(read("apps/web/components/forms-and-documents/TemplatePreview.tsx"),/await callOnce\("M31\/items\/"\+selected\.id\+"\/transitions"/);
 const retention=read("apps/web/components/forms-and-documents/RetentionCatalogueForm.tsx");
 assert.match(retention,/callOnce\("M31\/items",\{method:"POST"/);
 assert.match(retention,/callOnce\("M31\/items\/"\+i\.id\+"\/transitions"/);
 const signing=read("apps/web/components/forms-and-documents/DocumentSigningPanel.tsx");
 assert.match(signing,/callOnce<Stored>\("M31\/documents\/"\+detail\.itemId\+"\/signing-reviews"/);
 assert.match(signing,/callOnce<Stored>\("M31\/documents\/"\+detail\.itemId\+"\/countersigning-reviews"/);
 // A print release keeps its own attempt (a retry after an uncertain answer resends the stored body); each confirmed copy is a new record.
 const print=read("apps/web/components/forms-and-documents/DocumentPrintPanel.tsx");
 assert.match(print,/attempts\.set\(itemId,body\)/);
});

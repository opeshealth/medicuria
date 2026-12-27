// Buttons the pharmacy missed (27 December 2026): claims to a supplier, a supply of an earlier day, every medicine of one patient, and no step
// offered to a job that the service refuses.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const pages=read("components/pharmacy/drawn/PharmacyDrawnPages.tsx"),batch=read("components/pharmacy/PharmacyStockPages.tsx"),part=(from,to)=>pages.slice(pages.indexOf(from),pages.indexOf(to));

test("a return or a claim says where it stands, in both languages",async()=>{
 const {followUpWords:w,followUpDay}=await import(new URL("../apps/web/lib/pharmacy/supplier-claim.ts",import.meta.url).href);
 assert.equal(w({status:"PROPOSED"},true,"en"),"Waiting for approval");
 assert.equal(w({status:"REJECTED"},true,"fr"),"Non approuvé");
 assert.equal(w({status:"APPROVED"},true,"en"),"Approved, waiting for the supplier");
 assert.equal(w({status:"APPROVED"},false,"en"),"Returned, waiting for the supplier");
 assert.equal(w({status:"APPROVED",outcome:"RECEIVED",creditNoteRef:"CN-4"},true,"en"),"Credit note received CN-4");
 assert.equal(w({status:"APPROVED",outcome:"WAIVED"},false,"fr"),"Abandonné");
 assert.equal(followUpDay({proposedAt:"a",decidedAt:"b"}),"b");
});

test("a claim is written on the supplier and the batch, and decided under Returns and waste, with one command id per intent",async()=>{
 const form=read("components/pharmacy/drawn/SupplierClaims.tsx"),profile=read("components/pharmacy/drawn/Pharmacy360.tsx");
 assert.match(form,/const \{post,busy\}=useIo\(\)/);assert.match(form,/"\/supplier-claims"/);assert.match(form,/"supplier-claims\/"\+/);
 assert.match(profile,/records&&ok&&<div[\s\S]{0,400}<ClaimForm/);assert.match(batch,/records&&<Btn[^\n]*kind:"claim"/);
 assert.match(part("function ReturnsPage","function CounsellingDoneForm"),/!rights\.approve\?say\("The pharmacist approves"[\s\S]{0,250}DecideClaimForm/);
 const {policy}=await import(new URL("../apps/web/lib/pharmacy/proxy-policy.ts",import.meta.url).href),id="6f1c2a3b-1d2e-4f50-8a1b-1234567890ab";
 assert.ok(policy("GET","supplier-follow-up")&&policy("POST","batches/"+id+"/supplier-claims")&&policy("POST","supplier-claims/"+id+"/decision"));
});

test("a supply of an earlier day opens from the patient's history and from the prescription",()=>{
 assert.match(part("function PatientHistory","function NoteForm"),/<GivenDetail/);
 assert.match(read("components/pharmacy/PharmacyDetailPages.tsx"),/kind:"given"/);assert.match(read("components/pharmacy/drawn/RxDrawers.tsx"),/<GivenDetail/);
});

test("every prescription of a patient can be opened, and a decided movement shows its facts",()=>{
 assert.match(part("function PatientsPage","function AllergyCell"),/g\.length===1\?location\.assign[\s\S]{0,300}g\.map\(r=>/);
 assert.match(part("function InventoryPage","function StockPage"),/!rights\.approve\|\|two\.stock&&ownMove\(m,me\)\)return drawer\.open\([\s\S]{0,120}<MoveDetail/);
 assert.match(batch,/\?view=stock&tab=movements/);
});

test("a job is not offered a step the service refuses",()=>{
 assert.match(part("function ExceptionBody","function ProposeOutcome"),/if\(technician\)return/);
 assert.match(part("function CounsellingDoneForm","function CounsellingPage"),/if\(technician\)return/);
 assert.match(part("function GivenDetail","// ---------------- Patient Medications"),/closed\|\|technician\?null/);
 assert.match(batch,/records&&<Btn[^\n]*y\.startCount/);assert.match(batch,/!approve\?<p/);
});

test("every drawer a pharmacy page opens is also drawn",()=>{
 const profile=read("components/pharmacy/drawn/Pharmacy360.tsx");assert.match(profile,/drawer\.open\(/);assert.match(profile,/\{drawer\.node\}\n <\/div>;/);
});

test("the prescription, medicine and batch pages know the technician and who records stock",()=>{
 const bench=read("components/pharmacy/PharmacyWorkbench.tsx"),route=read("app/workforce/clinical/[screenId]/page.tsx");
 assert.match(bench,/<StockRights\.Provider value=\{\{\.\.\.stockRights,record:records,approve:approves\}\}><PharmacyTechnician\.Provider value=\{technician\}><DrawnHost>[\s\S]*<PrescriptionDetailPage[\s\S]*<\/DrawnHost>/);
 assert.match(route,/focus\?\.order[^\n]*<PharmacyWorkbench[^\n]*technician=\{pharmacyTechnician\}/);
});

// Audit AC-01: every bound clinical printable is reachable from its source screen, with the readable address and the reference its loader reads.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const links=await import("../apps/web/lib/print-bound/source-links.ts");
const {BOUND_CODES,load}=await import("../apps/web/lib/print-bound/bindings.ts");
const {publicPageRoutes}=await import("../apps/web/lib/app-shell/public-page-routes.mjs");
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const ID="0F6B2C3E-1A2B-4C3D-8E4F-5A6B7C8D9E01",id=ID.toLowerCase();

const CASES=[
 {code:"P01",address:"/workforce/printables/reception/patient-identity-card",source:"components/registry/RegistryWorkbench.tsx",
  call:"identityCardPrintPath(sel.patientId,sel.identityStatus,sel.mergedInto,sel.legalName)",label:"printCard",
  yes:()=>links.identityCardPrintPath(ID,"VERIFIED",null,"Synthetic Person"),
  no:[()=>links.identityCardPrintPath(ID,"MERGED",null,"A"),()=>links.identityCardPrintPath(ID,"VERIFIED",id,"A"),()=>links.identityCardPrintPath(ID,"VERIFIED",null,"  "),()=>links.identityCardPrintPath(ID,"VERIFIED",null,null)],
  main:"/api/registry/proxy/read/"+id},
 {code:"P02",address:"/workforce/printables/scheduler/appointment-and-preparation-slip",source:"components/scheduling/SchedulingWorkbench.tsx",
  call:"appointmentSlipPrintPath(selected.id,selected.status)",label:"printSlip",
  yes:()=>links.appointmentSlipPrintPath(ID,"CONFIRMED"),
  no:["CANCELLED","NO_SHOW","FULFILLED","WAITING",""].map(s=>()=>links.appointmentSlipPrintPath(ID,s)),
  main:"/api/scheduling/proxy/appointments/"+id},
 {code:"P08",address:"/workforce/printables/ward-manager/discharge-summary",source:"components/beds/AdtPanel.tsx",
  call:"dischargeSummaryPrintPath(f.encounter,current.status,current.outcome)",label:"printDischarge",
  yes:()=>links.dischargeSummaryPrintPath(ID,"CONFIRMED","DISCHARGED"),
  no:[()=>links.dischargeSummaryPrintPath(ID,"PROPOSED","DISCHARGED"),()=>links.dischargeSummaryPrintPath(ID,"CONFIRMED","ADMISSION_CANCELLED"),()=>links.dischargeSummaryPrintPath(ID,"WITHDRAWN","DISCHARGED")],
  main:"/api/beds/proxy/outcome/"+id},
 {code:"P09",address:"/workforce/printables/referral-team/referral-letter",source:"components/referrals/ReferralWorkbench.tsx",
  call:"referralLetterPrintPath(selected.id,selected.status)",label:"printLetter",
  yes:()=>links.referralLetterPrintPath(ID,"SENT"),
  no:["DRAFT","AUTHORIZED","CANCELLED","WITHDRAWN",""].map(s=>()=>links.referralLetterPrintPath(ID,s)),
  main:"/api/referrals/proxy/detail/"+id},
 {code:"P14",address:"/workforce/printables/blood-bank-team/transfusion-monitoring-record",source:"components/blood-bank/BloodBankWorkbench.tsx",
  call:"transfusionRecordPrintPath(sel.unitId,sel.state)",label:"printRecord",
  yes:()=>links.transfusionRecordPrintPath(ID,"ADMINISTERED"),
  no:["RECEIVED","AVAILABLE","RESERVED","ISSUED","DISCARDED"].map(s=>()=>links.transfusionRecordPrintPath(ID,s)),
  main:"/api/blood-bank/proxy/unit/"+id},
];

test("each of the five bound printables is bound and has the registered readable address",()=>{
 for(const c of CASES){
  assert.ok(BOUND_CODES.includes(c.code),c.code+" is bound");
  assert.equal(publicPageRoutes.boundPrintables[c.code],c.address,c.code);
 }
});

test("each helper gives the address with the lower-case reference only in a printable state, and nothing for a bad reference",()=>{
 for(const c of CASES){
  assert.equal(c.yes(),c.address+"?ref="+id,c.code);
  for(const no of c.no)assert.equal(no(),"",c.code+" refused state");
 }
 assert.equal(links.identityCardPrintPath("not-an-id","VERIFIED",null,"A"),"");
 assert.equal(links.appointmentSlipPrintPath("../x","CONFIRMED"),"");
 assert.equal(links.dischargeSummaryPrintPath("","CONFIRMED","DISCHARGED"),"");
 assert.equal(links.referralLetterPrintPath("x","SENT"),"");
 assert.equal(links.transfusionRecordPrintPath("x","ADMINISTERED"),"");
});

test("the reference in each link is the one the bound loader reads first",async()=>{
 for(const c of CASES){
  const seen=[];
  await load(c.code,new URL(c.yes(),"http://x").searchParams.get("ref"),async url=>{seen.push(url);return {status:404,body:{}};});
  assert.equal(seen[0],c.main,c.code);
 }
});

test("each source screen draws the link with the helper, a Printer icon and an EN/FR label",()=>{
 for(const c of CASES){
  const ui=read(c.source);
  assert.ok(ui.includes(c.call),c.source+" calls "+c.call);
  assert.ok(/import \{[^}]*\bPrinter\b[^}]*\} from "lucide-react"/.test(ui),c.source+" imports Printer");
  const at=ui.indexOf(c.call),near=ui.slice(at,at+400);
  assert.ok(/<Printer\b/.test(near)&&near.includes("href={href}")&&near.includes("t."+c.label),c.source+" link");
  assert.equal(ui.split(c.label+":").length-1,2,c.source+" has EN and FR "+c.label);
 }
});

/**
 * The steps drawn on the health programme pages are real commands, offered only in the state where they apply.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {CONNECTORS} from "./connectors.ts";
const it=(screen:string,raw:Record<string,unknown>)=>CONNECTORS[screen].read.row({id:"x1",version:3,...raw});
test("parity 12-19: existing programme commands take the drawn steps, in the drawn state only",()=>{
 const t=it("tariffs",{status:"DRAFT"});const a0=CONNECTORS.tariffs.steps!.a0;
 assert.equal(a0.when!(t),true);assert.equal(a0.path(t),"uhc/tariffs/x1/decision");assert.deepEqual(a0.body({},t),{expectedVersion:3,approve:true,reason:"APPROVED_ON_TARIFF_REGISTER"});
 const l=it("linkage",{status:"PROPOSED"});
 assert.equal(CONNECTORS.linkage.steps!.a0.path(l),"identity-links/x1/decision");
 assert.equal(CONNECTORS.linkage.steps!.a1.body({},l),null,"Different people needs a reason");
 assert.equal((CONNECTORS.linkage.steps!.a1.body({why:"twins"},l) as {decision:string}).decision,"REJECT");
 assert.equal(CONNECTORS.linkage.steps!.a0.when!(it("linkage",{status:"LINKED"})),false);
 const d=it("connect",{status:"DRAFT",handshakeStatus:"PASSED"});
 assert.equal(CONNECTORS.connect.steps!.a0.when!(d),false);assert.equal(CONNECTORS.connect.steps!.a1.when!(d),true);
 assert.equal(CONNECTORS.connect.steps!.a2.path(it("connect",{status:"ACTIVE"})),"connection/x1/stop");
 assert.equal(CONNECTORS.policy.steps!.a0.path(it("policy",{status:"ACTIVE"})),"policies/x1/stop");
});
test("parity V102: drawn steps on lookup, UHC, exchange and outside reports; a verified report is ready, not sent",()=>{
 for(const s of ["lookup","enrol","support","recon","decisions","idsr","mreport","notify","expend"])assert.match(CONNECTORS[s].read.path,new RegExp("^drawn/"+s+"\\?"));
 const n=CONNECTORS.idsr.read.row({id:"r1",drawnStatus:"PENDING",drawnVersion:1,revisions:[]});
 assert.equal(CONNECTORS.idsr.steps!.a1.when!(n),true);assert.equal(CONNECTORS.idsr.steps!.a1.path(n),"drawn/idsr/r1/a1");
 const h=CONNECTORS.idsr.read.row({id:"r1",drawnStatus:"PENDING_OWNER_APPROVAL",drawnVersion:2,revisions:[]});
 assert.equal(h.st,"READY");assert.equal(CONNECTORS.idsr.steps!.a2.when!(h),false);
 assert.equal(CONNECTORS.support.read.row({id:"s1"}).st,"PENDING");assert.equal(CONNECTORS.recon.read.row({id:"c1"}).st,"OPEN");
});

test("parity V103: keyed steps name the row by its key; policy Resume and mapping Change are real commands",async()=>{
 const {allowed}=await import("../proxy-policy.ts");
 for(const s of ["mover","commodity","receivables","sdash","reserve","access","remit","costs","outbox"]){
  assert.equal(CONNECTORS[s].read.path,"keyed/"+s);assert.ok(allowed("GET","keyed/"+s),s);
 }
 const c=CONNECTORS.commodity.read.row({code:"ACT",status:"LOW",drawnKey:"ACT",drawnStatus:"ALERT",drawnVersion:0});
 const a0=CONNECTORS.commodity.steps!.a0;
 assert.equal(a0.when!(c),true);assert.equal(a0.path(c),"keyed/commodity/a0");assert.ok(allowed("POST","keyed/commodity/a0"));
 assert.deepEqual(a0.body({why:"stock low"},c),{key:"ACT",expectedVersion:0,reason:"stock low"});
 const held=CONNECTORS.access.read.row({period:"2026-11",drawnKey:"2026-11",drawnStatus:"PENDING_OWNER_APPROVAL",drawnVersion:2});
 assert.equal(held.st,"READY");assert.equal(CONNECTORS.access.steps!.a2.when!(held),false);
 const p=it("policy",{status:"RETIRED"});
 assert.equal(CONNECTORS.policy.steps!.a1.path(p),"policies/x1/resume");assert.equal(CONNECTORS.policy.steps!.a1.body({},p),null);assert.ok(allowed("POST","policies/0b0c8a5e-1111-4222-8333-944455556666/resume"));
 const m=it("maps",{status:"ACTIVE"});assert.equal(CONNECTORS.maps.steps!.a0.path(m),"mappings/x1/revision");
});

test("parity: claims Invoice is the insurance module's validation; enrolment, contribution and cost-centre forms post to existing commands",()=>{
 const cl=CONNECTORS.claims2.read.row({id:"c9",status:"DRAFT",version:4,totalMinor:100,currency:"XAF"});
 const a0=CONNECTORS.claims2.steps!.a0;
 assert.equal(typeof a0.via==="function"?a0.via(cl):a0.via,"insurance");assert.equal(a0.when!(cl),true);assert.equal(a0.path(cl),"claim-validate/c9");assert.deepEqual(a0.body({},cl),{expectedVersion:4});
 assert.equal(a0.when!(CONNECTORS.claims2.read.row({id:"c9",status:"SUBMITTED",version:5})),false);
 const e=CONNECTORS.enrol.create!;assert.equal(e.path,"uhc/applications");
 assert.equal(e.body({f0:"p",f1:"CNPS"}),null,"evidence is required");
 assert.deepEqual((e.body({f0:"p",f1:"CNPS",f2:"DOC-1\nDOC-2"}) as {evidenceRefs:string[]}).evidenceRefs,["DOC-1","DOC-2"]);
 assert.equal(CONNECTORS.costs.create!.path,"fin/cost-centres");
 assert.equal((CONNECTORS.costs.create!.body({f0:"Maternity ward"}) as {code:string}).code,"MATERNITY_WARD");
 assert.equal(CONNECTORS.renew.create!.body({f0:"p",f1:"S",f2:"-5",f3:"2027-01-01"}),null,"a positive amount is required");
});

test("merged pages: the existing source and the form register are read together; each row takes its own source's step",async()=>{
 const {FORM_REGISTERS}=await import("./forms.generated.ts");
 const {allowed}=await import("../proxy-policy.ts");
 assert.equal(Object.keys(FORM_REGISTERS).length,28);
 for(const s of Object.keys(FORM_REGISTERS)){
  const c=CONNECTORS[s];assert.ok(c.create,s+" has its drawn create form");
  const reg=(c.also??[]).find(a=>a.tag==="register")??null;
  const path=reg?reg.read.path:c.read.path;assert.match(path,new RegExp("^registers/"+s+"\\?"));
  assert.ok(allowed("GET","registers/"+s),s);assert.ok(allowed("POST","registers/"+s),s);
 }
 // mtest: a care link row keeps its drawn sign-off step; a register row takes the register step.
 const own=CONNECTORS.mtest.read.row({id:"l1",kind:"LAB_ORDER",status:"ACTIVE",drawnVersion:0});
 const regSrc=CONNECTORS.mtest.also!.find(a=>a.tag==="register")!;
 const mine=regSrc.read.row({id:"r1",status:"NEW",version:1,patientRef:"p",test:"MICROSCOPY",result:"AWAITED"});
 assert.equal(mine.v.f1,"Microscopy|Microscopie");
 assert.equal(CONNECTORS.mtest.steps!.a0.path(own),"drawn/mtest/l1/a0");
 assert.equal(CONNECTORS.mtest.steps!.a0.path(mine),"registers/mtest/r1/a0");
 // the create form sends the service's option code, never the label
 const body=CONNECTORS.mtest.create!.body({f0:"p",f1:"Rapid test|TDR",f2:"Awaited|Attendu"}) as {values:Record<string,string>};
 assert.equal(body.values.test,"RAPID_TEST");
 // credit: billing refunds are decided by billing (maker-checker there); notes are register rows.
 const refund=CONNECTORS.credit.also!.find(a=>a.tag==="refund")!;
 const rr=refund.read.row({refundId:"f1",status:"REQUESTED",version:2,amountMinor:500,currency:"XAF"});
 const a0=CONNECTORS.credit.steps!.a0;assert.equal(a0.when!(rr),true);assert.equal(a0.path(rr),"refunds/f1/decision");
 assert.equal(typeof a0.via==="function"?a0.via(rr):a0.via,"billing");
 assert.equal(CONNECTORS.credit.steps!.a1.body({},rr),null,"Refuse needs a reason");
 // claims2 Correct invoice opens a revision through the register step
 const cr=CONNECTORS.claims2.also!.find(a=>a.tag==="register")!.read.row({id:"c2",status:"DONE",version:2});
 assert.equal(CONNECTORS.claims2.steps!.a1.path(cr),"registers/claims2/c2/a1");
});
/** "Check the fields marked. schemeRef": a scheme written as people write it was refused, because the service keeps it as one code. */
test("a scheme and its evidence written in words are saved",()=>{
 const code=/^[A-Za-z0-9][A-Za-z0-9_.:\/-]{0,119}$/,p="d1237351-09fd-4aaa-a872-6db73928672f";
 const e=CONNECTORS.enrol.create!.body({f0:p,f1:" Régime général (CNPS)",f2:"Carte d’identité\nActe de naissance"}) as {schemeRef:string;evidenceRefs:string[]};
 assert.equal(e.schemeRef,"Regime_general_CNPS");assert.deepEqual(e.evidenceRefs,["Carte_d_identite","Acte_de_naissance"]);
 for(const x of [e.schemeRef,...e.evidenceRefs])assert.match(x,code);
});

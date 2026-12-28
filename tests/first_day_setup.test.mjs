/**
 * First set-up of clinical rules in a new hospital: the proposals pass the server's checks, dose limits stay empty until the hospital
 * fills them in, and each item names who proposes and who approves.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as s from "../apps/web/lib/clinical/first-day-setup.mjs";
import {administrationPolicyRoute,safetyConfigRoute,parseConfigBody} from "../apps/web/lib/clinical/governed-config-bff.mjs";
const ctx={units:"urn:x:units",routes:"urn:x:routes",rulesKey:"RULES"};
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const item=id=>s.ITEMS.find(i=>i.id===id);
const FULL={ttl:"60",report:"60",escalate:"120",early:"30",late:"60",lateReason:"60",checkValid:"10",privilege:"MEDICINE_GIVING"};
test("no starting content carries a demonstration marker, and every item names both people in English and French",()=>{
 for(const i of s.ITEMS.filter(x=>!x.comesWith)){const p=s.proposal(i,FULL,ctx);assert.ok(p.path&&p.body,i.id);assert.doesNotMatch(JSON.stringify(p),/synthetic|demo/i,i.id);
  for(const w of [i.title,i.stops,i.proposer,i.approver])assert.ok(w.en&&w.fr);assert.notEqual(i.propose,i.approve);}
});
test("the dose rules stay unsent until the hospital fills in every number and the privilege",()=>{
 const i=item("dose-policy");assert.deepEqual(s.proposal(i,{},ctx).missing,["early","late","lateReason","checkValid","privilege"]);
 assert.ok(i.fields.every(f=>f.value===undefined));
 const p=s.proposal(i,FULL,ctx).body.payload;assert.deepEqual([p.earlyToleranceSeconds,p.lateToleranceSeconds,p.checkValidSeconds],[1800,3600,600]);
 assert.equal(p.correctionWitnessRequired,true);assert.deepEqual(p.witnessRequiredFlags,["HIGH_ALERT"]);assert.deepEqual(p.requiredPrivilegeCodes,["MEDICINE_GIVING"]);
 const codes=[...p.identityMethods,...Object.values(p.reasonCodes).flat()];assert.deepEqual(codes.filter(c=>!p.labels[c]),[]);
});
test("rules that need published content wait for it instead of naming content that does not exist",()=>{
 const none={units:null,routes:null,rulesKey:null};
 assert.equal(s.proposal(item("rule-package"),{},none).waitsFor,"rules-content");assert.equal(s.proposal(item("dose-policy"),FULL,none).waitsFor,"rules-content");
});
test("safety and dose proposals pass the check of the web proxy",()=>{
 for(const id of ["safety-inputs","dose-policy"])assert.ok(parseConfigBody("propose",{commandId:"6f1c2a52-6f0e-4c39-9a3e-0f3c5f0a7b11",...s.proposal(item(id),FULL,ctx).body}),id);
});
test("the accepted allergy names come with Medicuria: in force without a proposal, and no narrower list can be sent from here",()=>{
 const i=item("allergy-terms"),p=s.proposal(i,FULL,ctx);
 assert.equal(p.path,undefined);assert.equal(p.body,undefined);assert.ok(i.comesWith.en&&i.comesWith.fr&&i.narrows.en&&i.narrows.fr);
 assert.equal(s.settled(i,s.stateOf([])),true);assert.equal(s.settled(i,null),false,"a state that was not read is not called in force");
 assert.equal(s.settled(item("safety-inputs"),s.stateOf([])),false);
 // It counts only because the service has such a list for this kind, wider than any list a hospital could name.
 assert.match(read("services/clinical-core/db/migration/V1402__m07_shipped_safety_lists.sql"),/M07_TERMINOLOGY_BINDINGS[\s\S]*urn:medicuria:\*/);
 const page=read("apps/web/components/facility-configuration/FirstDaySetup.tsx");
 assert.match(page,/s\.state==="missing"&&!item\.comesWith&&may\(item,"propose"\)&&<button/);assert.match(page,/settled\(item,s\)&&<Badge tone="good"/);assert.match(page,/open\.item\.narrows&&/);
});
test("the state follows the service: missing, waiting, in force; an unreadable answer is not called missing",()=>{
 const i=item("safety-inputs"),row=(status,version)=>({kind:"SAFETY_INPUT_REGISTRY",version,status,payload:{a:1},proposedBy:"x",proposedByMe:true});
 assert.equal(s.stateOf(s.versionsOf(i,{items:[]})).state,"missing");
 assert.equal(s.stateOf(s.versionsOf(i,{items:[row("DRAFT",1)]})).state,"waiting");
 const both=s.stateOf(s.versionsOf(i,{items:[row("DRAFT",2),row("ACTIVE",1)]}));assert.equal(both.state,"inForce");assert.equal(both.waiting[0].mine,true);
 assert.equal(s.versionsOf(i,{error:"x"}),null);
 const p=s.versionsOf(item("reasons-return"),[{configId:"c",configKey:"RETURN",status:"PROPOSED",body:"{\"codes\":[\"RETURN\"]}"},{configId:"d",configKey:"RECEIPT",status:"ACTIVE",body:"{}"}]);
 assert.deepEqual(p.map(v=>[v.id,v.state,v.content]),[["c","waiting",{codes:["RETURN"]}]]);
});
test("a refusal is offered only where the service has one",()=>{
 assert.equal(s.canRefuse(item("safety-inputs")),false);assert.equal(s.canRefuse(item("release-policy")),false);
 assert.equal(s.decision(item("screening-dx"),"9",false,"no").path,"/api/imaging/proxy/config/9/retire");
 assert.deepEqual(s.decision(item("recipient-checks"),"9",false,"wrong").body,{approve:false,note:"wrong"});
 assert.equal(s.decision(item("rule-package"),"3",true,"").path,"/api/medication/proxy/configApprove/rules-3");
});
test("a medicine rule needs the hospital's quantity, and a controlled medicine always has a witness",()=>{
 const e={id:"0a1b2c3d-0000-4000-8000-000000000001",productCode:"PARA",status:"APPROVED",formulation:"Tablet",route:"Oral",version:1};
 assert.equal(s.controlProposal(e,{controlled:false,maxQty:""}),null);assert.equal(s.controlProposal(e,{controlled:false,maxQty:"0"}),null);
 const c=s.controlProposal(e,{controlled:true,maxQty:"30"});assert.equal(c.body.key,e.id.toUpperCase());assert.deepEqual(c.body.body,{controlled:true,witnessRequired:true,maxDispenseQuantity:"30",unit:"UNIT"});
 assert.deepEqual(s.withoutControl([e],[{configKey:e.id.toUpperCase(),status:"PROPOSED"}]),[]);assert.equal(s.withoutControl([e],[{configKey:"PARA",status:"REJECTED"}]).length,1);
 assert.deepEqual(s.withoutControl([{...e,status:"DRAFT"}],[]),[]);
});
test("the state of the safety and dose rules is read through its own route, contract and handler",()=>{
 assert.deepEqual(safetyConfigRoute(["versions"]),{action:"read",path:"/api/v1/clinical/safety-config",capability:"facility:view"});
 assert.deepEqual(administrationPolicyRoute(["policies","versions"]),{action:"read",path:"/api/v1/clinical/medication-administration-policies",capability:"facility:view"});
 assert.ok(JSON.parse(read("contracts/openapi/medicuria-m07-allergies-v1.json")).paths["/api/v1/clinical/safety-config"].get);
 assert.ok(JSON.parse(read("contracts/openapi/medicuria-m09-medication-administration-v1.json")).paths["/api/v1/clinical/medication-administration-policies"].get);
 const J="services/clinical-core/src/main/java/org/medicuria/";
 assert.match(read(J+"allergy/AllergyHttpHandler.java"),/case "config-versions"->send/);assert.match(read(J+"doseadministration/DoseAdministrationHttpHandler.java"),/case "policy-versions"->send/);
});
test("the page has a plain address; the drawn menus stay as drawn and each job's settings page leads to it",()=>{
 assert.match(read("apps/web/app/workforce/clinical/[screenId]/page.tsx"),/screenId==="first-day-setup"/);
 assert.ok(!read("apps/web/lib/app-shell/role-nav.json").includes("first-day-setup"),"never a menu line");
 const link=read("apps/web/components/facility-configuration/FirstDayLink.tsx");assert.ok(link.includes('href="/workforce/clinical/first-day-setup"'));
 // Pharmacist: Drug Information; head pharmacist: pharmacy settings; radiologist: Help; head radiologist and settings approver: imaging settings;
 // hospital settings: facility administrator, IT administrator, approver, director; maternity and ward manager: ward settings; director: the control panel (hospital settings).
 for(const f of ["pharmacy/drawn/PharmacyDrawnPages","imaging-drawn/ImagingDrawnPages","facility-configuration/SettingsArea","wards-maternity/InpatientRecord","content/Packages","content/Approvals"])assert.match(read(`apps/web/components/${f}.tsx`),/<FirstDayLink lang=/,f);
 for(const f of ["pharmacy/PharmacySettings","pharmacy/drawn/PharmacyDrawnPages"])assert.ok(read(`apps/web/components/${f}.tsx`).includes("/workforce/clinical/first-day-setup"),f);
 // Since 27 December 2026 the director opens the one control panel, whose settings area has the link.
 assert.match(read("apps/web/components/analytics/director/shared.tsx"),/CONTROL_PANEL=screenPath\("M29-S01"\)\+"\?view=settings"/);assert.match(read("apps/web/components/analytics/director/HospitalSettings.tsx"),/router\.replace\(to\)/);
});
test("the triage priority list is proposed and approved here, by the pharmacists who hold those rights and cannot open triage",()=>{
 const page=read("apps/web/components/facility-configuration/FirstDaySetup.tsx");
 assert.match(page,/import \{AcuityPolicyGovernance\} from "\.\.\/triage\/AcuityPolicyGovernance"/);assert.match(page,/<AcuityPolicyGovernance lang=\{lang\}\/>/);
 const roles=read("deploy/synthetic/init/pilot-roles.catalog"),job=read("deploy/synthetic/init/job-accounts.catalog").split(/\r?\n/).find(l=>l.startsWith("jobpharmacist|")).split("|")[2].split(";");
 assert.match(roles,/^medconfigmaker\|clinical\|\|[^\n]*triage:policy_propose/m);assert.match(roles,/^medconfigchecker\|clinical\|\|[^\n]*triage:policy_review/m);
 assert.ok(job[0].split(",").includes("medconfigmaker"),"every pharmacist proposes");assert.ok(job[1].split(",").includes("medconfigchecker"),"the head pharmacist approves");
});
test("the triage priority list is proposed and approved here, by the pharmacists who hold those rights and cannot open triage",()=>{
 const page=read("apps/web/components/facility-configuration/FirstDaySetup.tsx");
 assert.match(page,/import \{AcuityPolicyGovernance\} from "\.\.\/triage\/AcuityPolicyGovernance"/);assert.match(page,/<AcuityPolicyGovernance lang=\{lang\}\/>/);
 const roles=read("deploy/synthetic/init/pilot-roles.catalog"),job=read("deploy/synthetic/init/job-accounts.catalog").split(/\r?\n/).find(l=>l.startsWith("jobpharmacist|")).split("|")[2].split(";");
 assert.match(roles,/^medconfigmaker\|clinical\|\|[^\n]*triage:policy_propose/m);assert.match(roles,/^medconfigchecker\|clinical\|\|[^\n]*triage:policy_review/m);
 assert.ok(job[0].split(",").includes("medconfigmaker"),"every pharmacist proposes");assert.ok(job[1].split(",").includes("medconfigchecker"),"the head pharmacist approves");
});
test("a second job as medical director finds the set-up on the doctor's home; nobody else sees the link",async()=>{
 const {featureStatuses}=await import("../apps/web/lib/app-shell/module-status.mjs");
 const of=permissions=>featureStatuses({content:{ok:true,permissions}})["read.rulesInForce"];
 assert.equal(of(["m30:terminology_read","m30:activation_manage"]),"available");assert.equal(of(["m30:terminology_read","m30:activation_read"]),"role");assert.notEqual(featureStatuses({})["read.rulesInForce"],"available","unknown shows nothing");
 assert.match(read("apps/web/components/facility-configuration/FirstDayLink.tsx"),/\["read\.rulesInForce"\]==="available"\?<FirstDayLink/);
 assert.match(read("apps/web/components/dashboards/doctor/DoctorDashboard.tsx"),/<RulesInForceLink lang=\{lang\}\/>/);
});
test("the page does not say that allergies wait for an approval: their lists come with Medicuria (V1402)",()=>{
 const leads=[...read("apps/web/components/facility-configuration/FirstDaySetup.tsx").matchAll(/lead:"([^"]*)"/g)].map(m=>m[1]);
 assert.equal(leads.length,2);
 assert.doesNotMatch(leads[0],/before staff can record allergies/);assert.match(leads[0],/Allergies can be recorded from the first day/);
 assert.doesNotMatch(leads[1],/puisse enregistrer les allergies/);assert.match(leads[1],/allergies peuvent être enregistrées dès le premier jour/);
});
test("the installation page lists what to fill in before opening, and every address in it is a page",()=>{
 const doc=readFileSync(new URL("../docs/deployment-manager/operations/INSTALL-HOSPITAL.md",import.meta.url),"utf8"),part=doc.split("## 5.")[1].split("## 6.")[0];
 const routes=new Set(JSON.parse(readFileSync(new URL("../registers/screen-routes.json",import.meta.url),"utf8")).screens.map(s=>s.route));
 const asked=[...part.matchAll(/`(\/workforce[^`]*)`/g)].map(m=>m[1].split("?")[0]);assert.ok(asked.length>=9);
 for(const path of asked)assert.ok(routes.has(path)||["/workforce","/workforce/clinical/first-day-setup"].includes(path),path);
 for(const word of ["PATIENT_RECEIVABLE","Consultation points","Currency","Ways to pay","Consultation price","Hospital name","Triage priority list","prescribing rules","72 hours"])assert.ok(part.includes(word),word);
});

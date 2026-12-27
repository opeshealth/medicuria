/**
 * The doctor's patient summary: an answer about another patient is refused, and a read that failed is never shown as "none recorded".
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {upstream} from "../apps/web/lib/consultation-patient-bff.mjs";
import {summaryUrl,allergyUrl,failedPhase,parseSummary,parseAllergies,parseCoverages,contactLabel} from "../apps/web/lib/consultation/patient-summary.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const E="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",P="1b2c3d4e-5f60-4b7c-8d9e-0f1a2b3c4d5e";

test("the doctor's patient summary has one fixed read route per shape, identifiers only, no query",()=>{
 assert.equal(upstream("GET",["entry",E],""),"/api/v1/triage/consultation-patients/"+E);
 assert.equal(upstream("GET",["encounter",E],""),"/api/v1/triage/consultation-patients/encounter/"+E);
 for(const [m,s,q] of [["POST",["entry",E],""],["GET",["entry",E],"name=x"],["GET",["entry",E.toUpperCase()],""],["GET",["entry","x"],""],["GET",["patient",E],""],["GET",["entry",E,"x"],""],["GET",[],""]])
  assert.equal(upstream(m,s,q),null,JSON.stringify([m,s,q]));
 const route=read("apps/web/app/api/clinical/triage/consultation-patient/[...segments]/route.ts");
 assert.ok(route.includes("export async function GET")&&!route.includes("POST"));
});

test("browser URLs carry only identifiers",()=>{
 assert.equal(summaryUrl({entryId:E.toUpperCase()}),"/api/clinical/triage/consultation-patient/entry/"+E);
 assert.equal(summaryUrl({encounterId:E}),"/api/clinical/triage/consultation-patient/encounter/"+E);
 assert.equal(summaryUrl({entryId:"Jane Doe"}),null);
 assert.equal(allergyUrl(P),"/api/allergies/proxy/summary/"+P);
 assert.equal(allergyUrl("x"),null);
 assert.equal(failedPhase(403),"denied");assert.equal(failedPhase(404),"none");assert.equal(failedPhase(500),"unavailable");
});

test("summary parsing keeps every registered detail and refuses another patient's answer",()=>{
 const body={patientId:P,entryId:E,demographics:{legalName:"Synthetic Patient",dateOfBirth:"1990-01-02",ageYears:36,ageEstimated:false,administrativeSex:"female",language:"fr",identityStatus:"VERIFIED"},
  attributesStatus:"available",occupations:[{value:"Teacher"}],addresses:[{line1:"1 Synthetic Road",locality:"Town"}],
  contacts:[{use:"syn.emergency",labelEn:"Emergency contact",labelFr:"Personne à prévenir",value:"+000 000"}],identifiers:[{type:"SYN.ID",labelEn:"ID card",labelFr:"Carte",value:"X1",issuer:"Office"}],aliases:[{value:"Alias"}]};
 const s=parseSummary(body,P.toUpperCase());
 assert.equal(s.demographics.ageYears,36);assert.equal(s.demographics.administrativeSex,"female");
 assert.deepEqual(s.occupations,["Teacher"]);assert.deepEqual(s.addresses,["1 Synthetic Road, Town"]);
 assert.equal(contactLabel(s.contacts[0],"fr"),"Personne à prévenir");assert.equal(contactLabel({use:"c",labelEn:null,labelFr:null},"en"),"c");
 assert.equal(s.identifiers[0].issuer,"Office");assert.deepEqual(s.aliases,["Alias"]);
 assert.equal(parseSummary(body,E),null,"wrong patient is never shown");
 const off=parseSummary({...body,attributesStatus:"not_configured",occupations:null,addresses:null,contacts:null,identifiers:null,aliases:null},P);
 assert.equal(off.attributesStatus,"not_configured");assert.equal(off.addresses,null,"not configured is not an empty list");
 assert.equal(parseSummary({patientId:P},P),null);
});

test("allergy and insurance parsing never turns a failure into 'none'",()=>{
 assert.equal(parseAllergies({}),null);
 assert.deepEqual(parseAllergies({assessmentState:"HAS_ALLERGIES",entries:[{substance:{text:"Synthetic substance"},criticality:"high"}]}).items[0],{substance:"Synthetic substance",criticality:"high",verification:null});
 assert.equal(parseCoverages(null,[]),null);
 assert.deepEqual(parseCoverages([{id:"c1",payer_id:"p1",policy_ref:"POL",member_ref:"M",coverage_from:"2026-01-01",coverage_to:null,status:"ACTIVE"}],[{id:"p1",name:"Synthetic payer"}]),
  [{id:"c1",payer:"Synthetic payer",policyRef:"POL",memberRef:"M",from:"2026-01-01",to:null,status:"ACTIVE"}]);
});

test("the card is bilingual, flat and reads through the audited routes only",()=>{
 const ui=read("apps/web/components/encounters/PatientDemographicsCard.tsx"),css=read("apps/web/components/encounters/patient-demographics-card.module.css");
 assert.ok(ui.includes('en:{title:"Patient details"')&&ui.includes('fr:{title:"Informations du patient"'));
 assert.ok(!/box-shadow|backdrop-filter/.test(css));
 assert.ok(!/\/api\/registry\/proxy/.test(ui),"identity comes from the consultation summary, not a facility-wide registry read");
});

test("a queue row shows number, age and sex only when the server sent them",async()=>{
 const {queueRowFacts}=await import("../apps/web/lib/consultation/patient-summary.mjs");
 assert.equal(queueRowFacts({queueNumber:"A-012",ageYears:34,ageEstimated:false,administrativeSex:"female"},"en"),"No. A-012 · 34 yrs · Female","the age is worded as everywhere else in the app (yrs)");
 assert.equal(queueRowFacts({queueNumber:"A-012",ageYears:2,ageEstimated:true,administrativeSex:"MALE"},"fr"),"N°\u00a0A-012 · 2 ans (estimé) · Masculin","the number never separates from its sign");
 assert.equal(queueRowFacts({ageYears:null,administrativeSex:"x"},"en"),"");
 for(const notASex of ["other","unknown","intersex",null])assert.equal(queueRowFacts({ageYears:null,administrativeSex:notASex},"en"),"","only male or female is shown: "+notASex);
 assert.equal(queueRowFacts(null,"en"),"");
 // The live queue read sends the arrival number as a JSON number.
 assert.equal(queueRowFacts({queueNumber:7,ageYears:61,administrativeSex:"male"},"en"),"No. 7 · 61 yrs · Male");
 assert.equal(queueRowFacts({queueNumber:0},"en"),"");
});

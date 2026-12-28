/**
 * "Edit details" and "Delete staff record" of a staff file: only what changed is sent, each part with the version that was read, and the
 * words of a refused deletion. Needs no database, browser or running service. Every person here is invented.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {anythingToSave,changedKeys,credentialBody,detailsBody,emptied,exitInstead,hireDateBody,initialValues,profileBody,reasonProblem,workWords,CONTACT_KEYS,WORK_GROUPS} from "./staff-edit.ts";

const staff={givenName:"Synthetic",familyName:"Person",hireDate:"2024-03-01",hireDateKnown:true,version:7,identity:{sex:"FEMALE",birthDate:"1990-05-04",nationality:"Cameroonian",idDocumentType:"NATIONAL_ID_CARD",idCard:"••••••123",maritalStatus:"SINGLE"}};
const card={version:3,preferredName:"Syn",workPhone:"+237600000001",personalPhone:null,workEmail:"s.person@example.test",addressLine:"1 Test Street",city:"Douala",languages:["fr"],consultationPoints:[]};
const base=initialValues(staff,card);

test("the form opens with what is recorded, and nothing is sent while nothing changed",()=>{
 assert.equal(base.given,"Synthetic");assert.equal(base.born,"1990-05-04");assert.equal(base.workPhone,"+237600000001");assert.equal(base.personalPhone,"");assert.equal(base.hire,"2024-03-01");
 assert.equal(anythingToSave(base,{...base}),false);
 assert.equal(detailsBody(base,{...base},7),null);assert.equal(profileBody(base,{...base},card),null);assert.equal(hireDateBody(base,{...base},7),null);assert.equal(credentialBody({...base}),null);
});
test("identity: only the changed fields are sent, with the version that was read",()=>{
 const b=detailsBody(base,{...base,family:" Renamed ",marital:"MARRIED"},7);
 assert.deepEqual(b,{expectedVersion:7,givenName:null,familyName:"Renamed",sex:null,birthDate:null,nationality:null,idCard:null,maritalStatus:"MARRIED",idDocumentType:null});
});
test("identity: a masked document number is never sent back, a typed one is",()=>{
 assert.equal(detailsBody(base,{...base,idcard:"••••••124"},7),null);
 assert.equal(detailsBody(base,{...base,idcard:"112233445"},7).idCard,"112233445");
});
test("identity: an emptied field is not sent and is named, because the service keeps its value",()=>{
 const now={...base,nationality:""};
 assert.equal(detailsBody(base,now,7),null);assert.deepEqual(emptied(base,now),["nationality"]);
});
test("contact: the whole card goes with the card's own version, and what the form does not show is kept",()=>{
 const b=profileBody(base,{...base,personalPhone:"+237600000002",city:""},card);
 assert.equal(b.expectedVersion,3);assert.equal(b.personalPhone,"+237600000002");assert.equal(b.city,null);assert.equal(b.workPhone,"+237600000001");
 assert.equal(b.preferredName,"Syn");assert.deepEqual(b.languages,["fr"]);
 for(const k of CONTACT_KEYS)assert.ok(k in b,k);
 assert.equal(profileBody(base,{...base,emergencyName:"Kin Person"},null).expectedVersion,0,"a first card starts at version 0");
});
test("hire date: a new date is a known date; not known sends no date; a known date left empty sends nothing",()=>{
 assert.deepEqual(hireDateBody(base,{...base,hire:"2023-01-15"},7),{expectedVersion:7,hireDate:"2023-01-15",known:true});
 assert.deepEqual(hireDateBody(base,{...base,hireKnown:"0"},7),{expectedVersion:7,known:false});
 assert.equal(hireDateBody(base,{...base,hire:""},7),null);
 const unknown=initialValues({...staff,hireDateKnown:false},card);
 assert.equal(unknown.hire,"","the loading day is never shown as the hire date");
 assert.deepEqual(hireDateBody(unknown,{...unknown,hireKnown:"1",hire:"2022-09-01"},7),{expectedVersion:7,hireDate:"2022-09-01",known:true});
});
test("professional: a licence needs its kind, title, number and issuer; dates in order",()=>{
 assert.deepEqual(credentialBody({...base,cTitle:"Nursing licence"}),{missing:["cKind","cIssuer"]});
 assert.deepEqual(credentialBody({...base,cKind:"LICENCE",cTitle:"Nursing licence",cIssuer:"Test Council"}),{missing:["cNumber"]});
 assert.deepEqual(credentialBody({...base,cKind:"LICENCE",cTitle:"Nursing licence",cNumber:"L-1",cIssuer:"Test Council",cIssued:"2025-01-01",cExpires:"2024-01-01"}),{missing:["cExpires"]});
 assert.deepEqual(credentialBody({...base,cKind:"LICENCE",cTitle:"Nursing licence",cNumber:"L-1",cIssuer:"Test Council",cExpires:"2027-01-01"}).body,
  {kind:"LICENCE",title:"Nursing licence",number:"L-1",issuer:"Test Council",issuedOn:null,expiresOn:"2027-01-01",documentRef:null});
 assert.ok("body" in credentialBody({...base,cKind:"SPECIALITY",cTitle:"Paediatrics"}),"a speciality needs no issuer");
});
test("changed keys ignore spaces around a value",()=>{assert.deepEqual(changedKeys(base,{...base,given:" Synthetic "},["given","family"]),[]);});
test("deletion: every group has words in both languages, and an unknown group is shown as it is",()=>{
 for(const [k,w] of Object.entries(WORK_GROUPS)){assert.ok(w[0].length>5&&w[1].length>5,k);assert.notEqual(w[0],w[1],k);}
 assert.deepEqual(workWords(["ROSTER","NEW_GROUP"],true),["des gardes dans un planning","NEW_GROUP"]);
});
test("deletion: Exit is offered for recorded work, not for what is only to be put right first",()=>{
 assert.equal(exitInstead(["ATTENDANCE"]),true);assert.equal(exitInstead(["STAFF_CARD","SIGN_IN_UNKNOWN"]),false);assert.equal(exitInstead(["OPEN_REQUEST","PAY"]),true);
});
test("deletion: the reason has 5 to 500 letters",()=>{assert.equal(reasonProblem("dup"),true);assert.equal(reasonProblem("  duplicate  "),false);assert.equal(reasonProblem("x".repeat(501)),true);});

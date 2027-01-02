/** Printable lists of imaging, the blood bank and the theatre: service answers as the contracts give them, turned into sheets. */
import assert from "node:assert/strict";
import test from "node:test";
import * as L from "../apps/web/lib/print-lists/imaging.ts";

const f={dateFormat:"DD/MM/YYYY",timeFormat:"24H",zone:"Africa/Douala",now:Date.parse("2026-12-23T23:30:00Z")}; // 24 December, 00:30 in Douala
const txt=c=>c&&typeof c==="object"?c.text:c??null;
const rows=s=>s.sections.flatMap(x=>x.rows.map(r=>r.map(txt)));
const heads=(s,i=0)=>s.cols.map(c=>c.label[i]);
const fact=(s,k)=>s.facts.find(x=>x[0]===k)?.[1];
const every=s=>{for(const r of s.sections.flatMap(x=>x.rows))assert.equal(r.length,s.cols.length);assert.doesNotMatch(JSON.stringify(s),/undefined|null\)|NaN|[a-f0-9]{8}-[a-f0-9]{4}-/);return s;};
const XAF=[{code:"XAF",minor_digits:0,status:"ACTIVE"}];
const exams=[{refCode:"IMG-1",examEn:"Skull",examFr:"Crâne",modality:"Radiography",modalityCode:"DX"},{refCode:"IMG-2",examEn:"Abdomen",examFr:"Écho abdominale",modality:"Ultrasound",modalityCode:"US"},
 {refCode:"IMG-3",examEn:"Ankle",examFr:null,modality:"Radiography",modalityCode:"DX"},{refCode:"IMG-4",examEn:"Special",examFr:"Spécial",modality:"Thermography",modalityCode:"OT"}];
const price={priceId:"p",chargeCode:"IMG-101",description:"Skull X-ray",descriptionFr:"Radiographie du crâne",unit:"EACH",taxRateBp:null,currency:"XAF",unitPriceMinor:15000,effectiveFrom:"2026-12-01T00:00:00Z",sourceCodes:["IMG-1"]};

test("examinations: by type, both names, price in the currency of the heading",()=>{
 const s=every(L.examSheet("en",f,exams,[price],XAF));
 assert.deepEqual(s.sections.map(x=>x.title),["X-ray","Ultrasound","Other examinations"]);
 assert.deepEqual(heads(s),["Code","Examination","Name in French","Price (XAF)"]);
 assert.deepEqual(rows(s),[["IMG-3","Ankle",null,"No price"],["IMG-1","Skull","Crâne","15\u202f000"],["IMG-2","Abdomen","Écho abdominale","No price"],["IMG-4","Special","Spécial","No price"]]);
 assert.equal(fact(s,"Number of examinations"),"4");assert.equal(fact(s,"State on"),"24/12/2026");
});
test("examinations in French; prices refused leaves the column out and says so",()=>{
 const s=every(L.examSheet("fr",f,exams,null,null));
 assert.deepEqual(s.sections.map(x=>x.title),["Radiographie","Échographie","Autres examens"]);
 assert.deepEqual(rows(s)[0],["IMG-3","Ankle",null]);assert.equal(s.cols.length,3);assert.match(s.notes[0],/prix/);
});
test("an amount is never printed when the currency's decimals are not known",()=>{
 assert.equal(L.amount("en",15000,"XAF",[]),null);assert.equal(L.amount("en",15000,"XAF",XAF),"15\u202f000");
 assert.equal(L.amount("fr",15000,"XAF",XAF),"15\u202f000");assert.equal(L.amount("en",1250,"USD",[{code:"USD",minor_digits:2,status:"ACTIVE"}]),"12.50");
});
test("price list: alphabetical, tax only when there is one, two currencies are written out",()=>{
 const second={...price,chargeCode:"IMG-102",description:"Abdomen",descriptionFr:"Abdomen",unitPriceMinor:9000};
 const s=every(L.imagingPriceSheet("fr",f,[price,second],XAF));
 assert.deepEqual(rows(s),[["IMG-102","Abdomen","9\u202f000","01/12/2026"],["IMG-101","Radiographie du crâne","15\u202f000","01/12/2026"]]);
 const t=every(L.imagingPriceSheet("en",f,[{...price,taxRateBp:1925},{...second,currency:"USD"}],[...XAF,{code:"USD",minor_digits:2,status:"ACTIVE"}]));
 assert.deepEqual(heads(t),["Code","Examination","Price","Tax","In force since"]);assert.deepEqual(rows(t)[1].slice(2,4),["15\u202f000 XAF","19.25 %"]);
});
test("machines: by room, state in words, late service named, the 200 limit is said",()=>{
 const m={machineId:"x",code:"X1",name:"DR 1",room:"Room 1",modalityCode:"DX",model:null,serialNumber:"S9",aeTitle:null,stateCode:"IN_SERVICE",nextServiceDate:"2026-12-23",version:1};
 const s=every(L.machineSheet("en",f,[{...m,name:"Echo",room:"Room 2",modalityCode:"US",stateCode:"OUT_OF_SERVICE",nextServiceDate:null},m]));
 assert.deepEqual(s.sections.map(x=>x.title),["Room 1","Room 2"]);
 assert.deepEqual(rows(s)[0],["DR 1","X-ray",null,"S9","23/12/2026 (overdue)","In service"]);assert.deepEqual(rows(s)[1].slice(4),[null,"Out of service"]);assert.deepEqual(s.alerts,[]);
 assert.equal(L.machineSheet("fr",f,Array(200).fill(m)).alerts.length,1);assert.equal(rows(L.machineSheet("fr",f,[m]))[0][5],"En service");
});
test("safety questions: only the version in force",()=>{
 const q=(status,content,configKey="DX")=>({configId:"c",configKind:"SCREENING_PROTOCOL",configKey,version:1,status,content});
 const items=[q("RETIRED",{questions:["OLD"]}),q("ACTIVE",{title:"X-ray screening",source:"s",questions:[{code:"PREGNANCY",en:"Could the patient be pregnant?",fr:"La patiente pourrait-elle être enceinte ?"},"METAL_IMPLANT"]}),q("ACTIVE",{title:"t",source:"s",KIDNEY:"Kidney disease?"},"CT")];
 const s=every(L.safetySheet("fr",f,items));
 assert.deepEqual(s.sections,[{title:"Radiographie",rows:[["La patiente pourrait-elle être enceinte ?"],["METAL IMPLANT"]]},{title:"Scanner",rows:[["Kidney disease?"]]}]);
});
test("contrast and consumables: expired, low and empty are named",()=>{
 const i=(o)=>({itemId:"i",name:"Iohexol",kind:"CONTRAST",lot:"L1",expiryDate:"2027-01-31",onHand:9,minimum:2,...o});
 const s=every(L.imagingStockSheet("en",f,[i({}),i({lot:"L0",expiryDate:"2026-12-23"}),i({kind:"CONSUMABLE",name:"Gel",expiryDate:null,onHand:2}),i({kind:"CONSUMABLE",name:"Cannula",onHand:0})]));
 assert.deepEqual(rows(s).map(r=>[r[0],r[2],r[5]]),[["Iohexol","23/12/2026","Expired"],["Iohexol","31/01/2027","Enough"],["Cannula","31/01/2027","None left"],["Gel",null,"Low"]]);
});

const unit=(o)=>({unitId:o.unitRef,unitRef:"U1",productCode:"PACKED_RED_CELLS",groupCode:"O+",state:"AVAILABLE",version:1,storageCode:"MAIN_FRIDGE",receivedAt:"2026-12-01T08:00:00Z",expiresAt:"2027-01-10T08:00:00Z",expired:false,expiringSoon:false,originRef:"DONOR-77",intakeStorageCode:null,collectedAt:null,screeningResults:4,
 reservation:o.state==="RESERVED"?{patientRef:"secret-patient"}:null,...o});
const bank=[unit({unitRef:"U1",groupCode:"A+"}),unit({unitRef:"U2"}),unit({unitRef:"U2"}),unit({unitRef:"U3",state:"RESERVED",expiringSoon:true}),unit({unitRef:"U4",expired:true,expiresAt:"2026-12-20T08:00:00Z"}),unit({unitRef:"U5",state:"ISSUED"}),unit({unitRef:"U6",productCode:"WHOLE_BLOOD",state:"RECEIVED",storageCode:null,intakeStorageCode:"QUARANTINE_FRIDGE"})];
test("blood stock: product, group, expiry; no donor, no patient; issued bags left out and counted",()=>{
 const s=every(L.bloodStockSheet("en",f,bank));
 assert.deepEqual(s.sections.map(x=>x.title),["Whole blood","Packed red cells"]);
 assert.deepEqual(rows(s).map(r=>[r[0],r[1],r[4],r[5]]),[["U6","O+","QUARANTINE FRIDGE","Being tested"],["U4","O+","MAIN FRIDGE","Expired: do not use"],["U2","O+","MAIN FRIDGE","Available"],["U3","O+","MAIN FRIDGE","Reserved"],["U1","A+","MAIN FRIDGE","Available"]]);
 assert.equal(rows(s)[3][3],"10/01/2027 (soon)");assert.match(s.notes[0],/: 1\.$/);assert.doesNotMatch(JSON.stringify(s),/DONOR|secret/);assert.equal(fact(s,"Available"),"2");
});
test("blood products: available units by group, keeping time only when it could be read",()=>{
 const s=every(L.bloodProductSheet("fr",f,bank,[{key:"blood_shelf_life_days_red_cells",value:42}]));
 assert.deepEqual(rows(s)[1],["Culot globulaire","42 jours",1,0,1,0,0,0,0,0,"2",1,0]);assert.deepEqual(rows(s)[0].slice(-3),["0",0,1]);assert.equal(rows(s).length,4);
 const t=every(L.bloodProductSheet("en",f,bank,null));assert.equal(t.cols.length,s.cols.length-1);assert.equal(t.notes.length,2);
});

const entry=(o)=>({kind:"PROCEDURE",code:"CS",phase:null,labelEn:"Caesarean section",labelFr:"Césarienne",requiresLaterality:false,usualMinutes:60,status:"ACTIVE",createdBy:"a",approvedBy:"b",...o});
const list=[entry({code:"HERNIA",labelEn:"Hernia repair",labelFr:"Cure de hernie",requiresLaterality:true,usualMinutes:null}),entry({}),entry({code:"NEW",status:"DRAFT"}),entry({kind:"ROOM",code:"OT1",labelEn:"Theatre 1",labelFr:"Bloc 1"}),entry({kind:"ROOM",code:"OT2",labelEn:"Theatre 2",labelFr:"Bloc 2",status:"RETIRED"})];
test("procedures and rooms",()=>{
 const p=every(L.procedureSheet("fr",f,list));
 assert.deepEqual(rows(p),[["Césarienne","Caesarean section","Non","60 min"],["Cure de hernie","Hernia repair","Oui",null]]);assert.equal(p.facts.at(-1)[1],"1");
 assert.deepEqual(rows(every(L.theatreRoomSheet("en",f,list))),[["Theatre 1","Bloc 1","In use"],["Theatre 2","Bloc 2","No longer used"]]);
});
const A="0f8fad5b-d9cb-469f-a165-70867728950e",B="1f8fad5b-d9cb-469f-a165-70867728950e",S="2f8fad5b-d9cb-469f-a165-70867728950e";
const op=(o)=>({caseId:o.caseId??"c",patientRef:A,procedureCode:"CS",laterality:"NOT_APPLICABLE",surgeonId:S,priority:"ELECTIVE",roomCode:"OT1",scheduledStart:"2026-12-24T08:00:00Z",scheduledEnd:"2026-12-24T09:00:00Z",state:"BOOKED",version:1,signIn:"NONE",readinessConfirmed:false,...o});
test("theatre programme: by room and hospital time, cancelled left out, missing names said",()=>{
 const cases=[op({caseId:"1"}),op({caseId:"2",patientRef:B,scheduledStart:"2026-12-24T06:00:00Z",scheduledEnd:null,priority:"EMERGENCY",state:"PRE_OP_VERIFIED"}),op({caseId:"3",state:"CANCELLED"}),op({caseId:"4",roomCode:null,laterality:"LEFT",procedureCode:"HERNIA"})];
 const s=every(L.programmeSheet("en",f,"2026-12-24",cases,list,[{patientId:A,legalName:"Amina Test",dateOfBirth:"1990-02-01",patientNumber:"SPH-0000123"}],[{practitionerId:S,displayName:"Dr Test"}]));
 assert.deepEqual(s.sections.map(x=>x.title),["No room yet","Theatre 1"]);
 assert.deepEqual(s.sections[1].rows.map(r=>r.map(txt)),[["07:00","","—",null,"Caesarean section","No side","Emergency","Dr Test","Ready for theatre"],["09:00 – 10:00","Amina Test","SPH-0000123","01/02/1990","Caesarean section","No side","Planned","Dr Test","Booked, not ready yet"]]);
 assert.equal(s.notes.length,2);assert.equal(fact(s,"Operations"),"3");
 const none=every(L.programmeSheet("fr",f,"2026-12-24",cases,list,null,null));assert.equal(none.notes.length,3);assert.equal(fact(none,"Jour"),"24/12/2026");
});
test("instrument sets and sterilisers",()=>{
 const t=(o)=>({setId:o.code,code:"SET-1",name:"Basic set",pieces:20,state:"STERILE",lastCycleId:null,sterileUntil:"2026-12-24",reservedCaseId:null,version:1,...o});
 const s=every(L.traySheet("en",f,[t({code:"SET-2",sterileUntil:"2026-12-23"}),t({code:"SET-1"}),t({code:"SET-3",name:"Appendix set",state:"QUARANTINE",sterileUntil:null})],"2026-12-24",true));
 assert.deepEqual(rows(s).map(r=>[r[1],r[3],r[4]]),[["SET-3",null,"Held: do not use"],["SET-1","24/12/2026","Sterile: ready"],["SET-2","23/12/2026","Sterility expired"]]);assert.equal(s.notes.length,1);
 const m=every(L.steriliserSheet("fr",f,[{sterilizerId:"x",name:"Autoclave 1",state:"IN_SERVICE",dailyTestOn:"2026-12-24",dailyTestResult:"PASS",maintenanceDue:"2026-12-01",version:1}],"2026-12-24"));
 assert.deepEqual(rows(m),[["Autoclave 1","En service","24/12/2026","Réussi","01/12/2026 (en retard)"]]);assert.equal(fact(m,"Testés aujourd’hui"),"1");
});
test("implants of a month of the hospital's calendar, corrected lines left out",()=>{
 const i=(o)=>({implantId:o.implantId,description:"Hip plate",lotOrSerial:null,recordedAt:"2026-12-10T10:00:00Z",corrected:false,patientRef:A,procedureCode:"CS",roomCode:"OT1",...o});
 const kept=L.implantsOf([i({implantId:"1"}),i({implantId:"2",corrected:true}),i({implantId:"3",recordedAt:"2026-11-30T23:30:00Z"}),i({implantId:"4",recordedAt:"2026-12-31T23:30:00Z"})],"2026-12",f);
 assert.deepEqual(kept.map(x=>x.implantId),["1","3"]);
 const s=every(L.implantSheet("fr",f,"2026-12",kept,list,null));assert.equal(rows(s)[0][0],"01/12/2026");assert.equal(fact(s,"Mois"),"décembre 2026");assert.equal(s.notes.length,1);
});
test("a price that cannot be written is not called missing",()=>{
 const s=JSON.stringify(L.imagingPriceSheet("en",f,[price],[]));assert.match(s,/Price not read/);assert.doesNotMatch(s,/No price/);
});

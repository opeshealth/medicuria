/** The printable lists of the administration: sample answers shaped as the services give them, and the sheets made from them. */
import test from "node:test";
import assert from "node:assert/strict";
import * as a from "../apps/web/lib/print-lists/administration.ts";

const c={zone:"Africa/Douala",dateFormat:"DD/MM/YYYY",timeFormat:"24H",now:"2026-12-23T10:00:00Z"};
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const word=x=>x&&typeof x==="object"?x.text:x;
const words=s=>s.sections.map(x=>x.rows.map(r=>r.map(word)));
const clean=s=>{assert.doesNotMatch(JSON.stringify(s),/[0-9a-f]{8}-[0-9a-f]{4}-/);for(const x of s.sections)for(const r of x.rows)assert.equal(r.length,s.cols.length);};

test("departments with their posts",()=>{
 const s=a.departmentsSheet({departments:[{id:id(1),code:"D1",name:"Urgences"},{id:id(2),code:"D2",name:"Écho"}],positions:[{id:id(3),code:"P",title:"Nurse",departmentId:id(1)},{id:id(4),code:"P2",title:"Clerk",departmentId:id(1)}]},"fr",c);clean(s);
 assert.deepEqual(words(s),[[["Écho","Écho",0,null],["Urgences","Urgences",2,"Clerk, Infirmier ou infirmière"]]]);assert.equal(s.alerts.length,1);
 const h=a.departmentsSheet({departments:[{id:id(1),code:"D1",name:"Emergency"},{id:id(2),code:"D2",name:"Eye care",nameFr:"Soins des yeux"},{id:id(3),code:"D3",name:"Annex"}],positions:[]},"en",c,[{id:id(1),headStaffId:id(8),headName:"Paul Zang",headCurrent:true},{id:id(2),headStaffId:null,headName:null,headCurrent:false}]);clean(h);
 assert.deepEqual(words(h)[0].map(r=>r.slice(0,3)),[["Emergency","Urgences","Paul Zang"],["Eye care","Soins des yeux","No head named"],["Annex","Annex","Closed"]]);assert.equal(h.sections[0].rows[1][2].tone,"danger");
});
test("areas: grouped by kind, a refused link is left out and said",()=>{
 const area={code:"A1",kind:"OPD",nameEn:"Clinic",nameFr:"Consultations",active:true,wardIds:[id(1)],pointIds:[],departmentIds:[]};
 const s=a.areasSheet([area],{wards:new Map([[id(1),"Ward A"]]),points:null,departments:new Map()},"fr",c);clean(s);
 assert.deepEqual(words(s),[[["Consultations","Ward A",null]]]);assert.match(s.alerts[0],/Salles de consultation/);
});
test("rooms and places: state in words, the parent by name",()=>{
 const n=(key,x)=>({id:id(1),key,recordType:"CONFIGURATION",status:"PUBLISHED",title:"Block A",parentKey:null,...x});
 const s=a.placesSheet([n("a",{}),n("b",{title:"Room 1|Salle 1",areaKind:"Counter",parentKey:"a",status:"DRAFT"}),n("s",{recordType:"SERVICE",title:"Laundry",status:"SERVICE_PUBLISHED"})],true,"en",c);clean(s);
 assert.deepEqual(words(s),[[["Block A",null,null,"In use"],["Room 1","Counter","Block A","In preparation"]],[["Laundry",null,null,"In use"]]]);assert.match(s.alerts[0],/not complete/);
});
test("service points: every place the services know, what was not read is said in red",()=>{
 const all={stations:{configured:true,stations:[{id:id(1),nameEn:"Triage 1",nameFr:"Triage 1"}]},points:[{pointId:id(2),nameEn:"Room 2",nameFr:"Salle 2",department:"",active:true}],doors:[{pointId:id(2),door:"4",floor:"1"}],
  bookable:[{id:id(3),resource_code:"CL_EYE",resource_type:"CLINIC",status:"ACTIVE",name_en:"Eye clinic",name_fr:"Ophtalmologie"},{id:id(4),resource_code:"DR",resource_type:"PROVIDER",name_en:"Dr X"}],
  plan:{truncated:false,nodes:[{key:"D",recordType:"CONFIGURATION",status:"PUBLISHED",title:"Finance",areaKind:"Department"},{key:"C",recordType:"CONFIGURATION",status:"PUBLISHED",title:"Cash desk 1|Caisse 1",areaKind:"Counter|Guichet",parentKey:"D"}]}};
 const s=a.servicePointsSheet(all,"fr",c);clean(s);
 assert.deepEqual(words(s),[[["Triage 1","Poste de triage",null,null,"En service"]],[["Salle 2","Consultation","Sans département","Porte 4, étage 1","En service"]],[["Ophtalmologie","Consultation sur rendez-vous",null,null,"En service"]],[["Caisse 1","Guichet",null,"Finance","En service"]]]);
 assert.equal(s.alerts,undefined);assert.doesNotMatch(JSON.stringify(s),/CL_EYE|Dr X|CLINIC/);
 const r=a.servicePointsSheet({...all,plan:null,bookable:null},"en",c);assert.match(r.alerts[0],/clinics with appointments, plan of the hospital/);
});
test("staff accounts: no secret, no reference, only jobs that still count",()=>{
 const job=(x)=>({code:"NURSE",name_en:"Nurse",name_fr:"Infirmier",department_id:id(1),department_head:false,status:"ACTIVE",...x});
 const list=[{account_id:id(9),user_ref:"REF",staff_id:"PPH-002",given_name:"Paul",family_name:"Zang",account_status:"ACTIVE",state:"active",sign_in_locked:true,one_time_password:"OTPX",jobs:[job(),job({name_fr:"Caissier",status:"ENDED"})]},
  {account_id:id(8),staff_id:"PPH-001",given_name:"Eve",family_name:"Éboa",state:"waiting_for_approval",sign_in_locked:false,jobs:[job({status:"PENDING",department_head:true,department_id:null})]}];
 const s=a.accountsSheet(list,500,new Map([[id(1),"Urgences"]]),"fr",c);clean(s);
 assert.deepEqual(words(s)[0],[["PPH-001","Éboa Eve","Infirmier (responsable) (en attente d’approbation)",null,"En attente d’approbation"],["PPH-002","Zang Paul","Infirmier","Urgences","Verrouillé"]]);
 assert.doesNotMatch(JSON.stringify(s),/OTPX|"REF"|Caissier/);
 const r=a.accountsSheet(list,2,null,"en",c);clean(r);assert.equal(r.cols.length,4);assert.equal(r.alerts.length,2);
});
test("jobs: rights in plain words by the furthest step, unknown ones counted",()=>{
 assert.deepEqual(a.rightsByPart(["lab:read","lab:result_verify","patient:read","m19:cashier_write","encounter.read","zzz:read"],"en"),{levels:[["Clinical records","Patients"],["Billing and cash desk"],["Laboratory"]],other:1});
 const s=a.jobsSheet([{code:"X",name_en:"Lab",name_fr:"Labo",has_head_rights:false,password_only:true,permissions:["lab:read","zzz:a"]}],"fr",c);clean(s);
 assert.deepEqual(words(s)[0][0],["Labo","Laboratoire",null,null,"Non","Mot de passe seul"]);assert.equal(s.notes.length,2);
 assert.doesNotMatch(JSON.stringify(s),/lab:read|zzz/);
});
test("equipment: two reads joined, late maintenance in red, a cut list says so",()=>{
 const items=[{id:id(1),recordType:"ASSET",status:"ACTIVE",version:1,fields:{title:"Monitor",serial:"SN1",manufacturer:"Philips",model:"MX",locationRef:"Theatre 1",safetyClass:"HIGH"}},{id:id(5),recordType:"WORK_ORDER",status:"OPEN",version:1,fields:{title:"Repair"}},
  {id:id(3),recordType:"ASSET",status:"MAINTENANCE",version:1,fields:{title:"Bed lift",locationRef:id(7),safetyClass:"LOW"}}];
 const assets=[{asset_id:id(1),current_status:"ACTIVE",title:"Monitor",safety_class:"HIGH"},{asset_id:id(2),current_status:"RETIRED",title:"Pump",safety_class:"CRITICAL"}];
 const due=[{assetRef:id(1),dueAt:"2026-12-30T09:00:00Z",projection:"SCHEDULED"},{assetRef:id(1),dueAt:"2026-12-01T09:00:00Z",projection:"OVERDUE"},{assetRef:id(1),dueAt:"2026-11-01T09:00:00Z",projection:"DONE"}];
 const s=a.equipmentSheet(items,assets,[{status:"ACTIVE",safety_class:"HIGH",assets:5}],due,"fr",c);clean(s);
 assert.deepEqual(s.sections.map(x=>x.title),["Theatre 1","Emplacement non enregistré"]);
 assert.deepEqual(words(s)[0],[["Monitor","Philips MX","SN1","Élevé","En service","01/12/2026 – en retard"]]);
 assert.deepEqual(words(s)[1].map(r=>r[0]),["Bed lift","Pump"]);
 assert.match(s.alerts[0],/pas complète/);assert.match(s.alerts[1],/: 1\.$/);
 const r=a.equipmentSheet(items,null,null,null,"en",c);clean(r);assert.equal(r.cols.length,5);assert.ok(r.alerts.some(n=>/could not be read/.test(n)));assert.ok(!r.alerts.some(n=>/not complete/.test(n)));
});
test("vehicles: a passed date is said in words",()=>{
 const v=x=>({vehicleId:id(1),registration:"LT 2",kind:"AMBULANCE",insuranceUntil:"2026-12-01",nextServiceOn:null,status:"IN_SERVICE",statusNote:null,version:1,...x});
 const s=a.vehiclesSheet([v({}),v({registration:"LT 1",kind:"UTILITY",insuranceUntil:"2027-01-01",status:"OUT_OF_SERVICE"})],"2026-12-23","en",c);clean(s);
 assert.deepEqual(words(s),[[["LT 2","In service","01/12/2026 – past",null,null]],[["LT 1","Out of service","01/01/2027",null,null]]]);
});
test("settings: words, no secret, no raw code, a refused part is named",()=>{
 const set=x=>({key:"k",type:"INTEGER",labelEn:"Limit",labelFr:"Limite",value:4,default:4,min:1,max:9,...x});
 const hospital={hospitalName:"Hôpital",address:null,phone:null,email:null,defaultCurrency:"XAF",defaultLanguage:"fr",dateFormat:"DD/MM/YYYY",timeFormat:"24H"};
 const s=a.settingsSheet(hospital,"Africa/Douala",[{title:["Stores","Magasins"],settings:[set({}),set({labelFr:"Actif",value:1,default:0,min:0,max:1}),set({key:"api_key",value:"SECRETX"}),set({labelFr:"Mode",type:"CHOICE",value:"ODD_CODE",default:"ODD_CODE"}),set({labelFr:"Choix",type:"CHOICE",value:"HIDDEN",default:"HIDDEN"})]},{title:["Transport","Transport"],settings:null}],"fr",c);clean(s);
 assert.deepEqual(words(s)[1],[["Actif","Oui","Modifié par l’hôpital"],["Choix","Masqué","Comme à l’installation"],["Limite","4","Comme à l’installation"],["Mode","Défini, voir la page des paramètres","Comme à l’installation"]]);
 assert.ok(words(s)[0].some(r=>r[1]==="JJ/MM/AAAA"));
 assert.doesNotMatch(JSON.stringify(s),/SECRETX|ODD_CODE/);assert.ok(s.notes.some(n=>/Transport/.test(n)));assert.ok(s.notes.some(n=>/secrètes.*: 1\.|Omises : 1\./.test(n)));
 assert.equal(a.settingValue(set({value:null}),"en"),null);
 // Letters of the staff ID: the hospital's own name of the department, never its code.
 const pairs=set({type:"TEXT",value:"EMERGENCY=EMG,BLOOD_BANK=BLB"});
 assert.equal(a.settingValue(pairs,"fr",new Map([["BLOOD_BANK","Banque de sang"],["EMERGENCY","Urgences"]])),"Urgences: EMG, Banque de sang: BLB");assert.equal(a.settingValue(pairs,"en"),"Emergency: EMG, Blood bank: BLB");
});
test("diets: an unchecked allergy is never shown as none, an unknown food stays readable",()=>{
 const d=x=>({patientLabel:"NGO M.",wardCode:"W",bedCode:"B2",orderStatus:"APPROVED",dietCategory:"DIABETIC",texture:"NORMAL",restrictions:[],allergenCodes:[],noKnownAllergies:true,fastingReason:null,fastingUntil:null,...x});
 const s=a.dietsSheet([d({}),d({bedCode:"B1",orderStatus:null,dietCategory:null,texture:null,noKnownAllergies:null,allergenCodes:null}),d({bedCode:"B3",orderStatus:"PRESCRIBED",allergenCodes:["PEANUT","CASSAVA_LEAF"],fastingReason:"THEATRE",fastingUntil:"2026-12-23T12:00:00Z"})],new Map([["W","Médecine"]]),"fr",c);clean(s);
 assert.equal(s.sections[0].title,"Médecine");
 assert.deepEqual(words(s)[0].map(r=>[r[0],r[5]]),[["B1","Non vérifiées"],["B2","Aucune connue"],["B3","Arachide, cassava leaf"]]);
 assert.equal(words(s)[0][2][6],"23/12/2026 13:00");assert.match(words(s)[0][2][2],/non approuvé/);assert.equal(words(s)[0][0][2],"Aucun régime prescrit");
});
test("diagnoses: only the pages of the chapter are read, and a hospital without the list is told",async()=>{
 const all=[];for(const L of "ABCDEFGHIJ")for(let i=0;i<100;i++)for(const t of ["",".0",".1"])all.push({code:L+String(i).padStart(2,"0")+t,displayEn:L+i,displayFr:null});
 let reads=0;const page=async n=>{reads++;return {items:all.slice(n*100,n*100+100),total:all.length};};
 const e=a.CHAPTERS.find(x=>x.from==="E00"),got=await a.readChapter(e,page);
 assert.deepEqual(got.map(x=>x.code),all.map(x=>x.code).filter(x=>x>="E00"&&x.slice(0,3)<="E90"));assert.ok(reads<18,"read "+reads);
 assert.equal((await a.readChapter(a.CHAPTERS.find(x=>x.from==="Z00"),page)).length,0);
 assert.equal((await a.readChapter(a.CHAPTERS[0],async()=>({items:[],total:0}))).length,0);
 const sys={id:id(1),name:"CIM-10",systemUri:null,effectiveVersion:{versionLabel:"2019",conceptCount:9}};
 assert.equal(a.icd10Of([{id:id(2),name:"ICD-10-AM"},sys]),sys);assert.equal(a.icd10Of([]),null);
 const s=a.diagnosesSheet(sys,e,[{code:"E10",displayEn:"Diabetes",displayFr:"Diabète"},{code:"E10.1",displayEn:"With coma",displayFr:null}],"fr",c);clean(s);
 assert.deepEqual(words(s)[0],[["E10","Diabète"],["E10.1","With coma"]]);assert.match(s.notes[0],/: 1\.$/);
 const none=a.diagnosesSheet(null,e,[],"en",c);assert.match(none.notes[0],/No ICD-10/);assert.equal(none.facts[2][1],"");
 assert.equal(a.CHAPTERS.length,22);
});
test("service points: doors that were not read are said in red",()=>{
 const r=a.servicePointsSheet({stations:null,points:[],doors:null,bookable:[],plan:null},"en",c);assert.match(r.alerts[0],/doors and floors/);
});

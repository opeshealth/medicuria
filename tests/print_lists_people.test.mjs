// The printable lists of Human Resources: answers as the HR service gives them (medicuria-m24-hr-v1), turned into paper.
import test from "node:test";
import assert from "node:assert/strict";
import {attendanceSheet,departmentSheet,employeeRecordSheet,employeeSheet,jobsSheet,leaveSheet,licenceSheet,monthDays,noEmployeeSheet,onDutySheet,phoneSheet,presentMinutes,rosterSheet,shiftTimesSheet,shiftWords,trainingSheet,weekOf} from "../apps/web/lib/print-lists/people.ts";

const en={lang:"en",zone:"Africa/Douala",today:"2026-12-23"},fr={...en,lang:"fr"};
const text=x=>x===null||x===undefined||x===""?"–":typeof x==="object"?x.text:String(x);
const lines=s=>s.sections.flatMap(x=>x.rows.map(r=>r.map(text)));
const heads=(s,l)=>s.cols.map(x=>x.label[l==="fr"?1:0]);
const factOf=(s,k)=>s.facts.find(([a])=>a===k)?.[1];
const UUID=/[0-9a-f]{8}-[0-9a-f]{4}-/;
/** No internal reference or untranslated code on paper, and as many cells as headings on every line. */
function clean(s){
 for(const x of s.sections)for(const r of x.rows)assert.equal(r.length,s.cols.length);
 const all=JSON.stringify(s);assert.doesNotMatch(all,UUID);assert.doesNotMatch(all,/undefined|NaN|\[object/);
 assert.doesNotMatch(all,/ACTIVE|TERMINATED|APPROVED|SUBMITTED|PUBLISHED|CAPTURED|VERIFIED|PENDING|CLOCKED_IN|MANUAL/);
}
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const departments=[{id:id(901),code:"NUR",name:"Nursing"},{id:id(902),code:"LAB",name:"Laboratory department"}];
const person=(n,familyName,givenName,more={})=>({id:id(n),staffId:"MED-"+n,staffNumber:"N"+n,givenName,familyName,status:"ACTIVE",classification:"STANDARD",departmentCode:"NUR",positionTitle:"Nurse|Infirmier",hireDate:"2020-03-01",hireDateKnown:true,version:1,...more});
const staff=[person(1,"Zang","Paul"),person(2,"Éwané","Marie",{hireDate:"2026-12-01",hireDateKnown:false}),person(3,"Fon","Grace",{staffId:null}),person(4,"Abena","Luc",{departmentCode:"LAB",positionTitle:"Technician"}),person(5,"Biya","Old",{status:"TERMINATED"})];
const contracts=[{id:id(11),staffId:id(1),effectiveFrom:"2020-03-01",effectiveTo:null,status:"ACTIVE",baseAmount:"250000.0000",currency:"XXX",payBasis:"MONTHLY",employerCode:"PPH"},{id:id(12),staffId:id(3),effectiveFrom:"2026-01-01",effectiveTo:"2027-06-30",status:"ACTIVE"}];
const directory={workPhoneShown:true,items:staff.map(x=>({id:x.id,userRef:null,displayName:x.givenName+" "+x.familyName,role:x.positionTitle,department:x.departmentCode==="LAB"?"Laboratory department":"Nursing",workPhone:x.id===id(1)?"650 00 00 01":null}))};

test("employee list: by department, accents in order, an unconfirmed hire date is never printed as a date",()=>{
 const s=employeeSheet(fr,{staff,departments,contracts,directory,activeOnly:true});clean(s);
 assert.deepEqual(heads(s,"fr"),["Matricule","Nom","Poste","Téléphone professionnel","Contrat","Embauché le","État"]);
 assert.deepEqual(s.sections.map(x=>x.title),["Laboratoire","Soins infirmiers"]);
 assert.deepEqual(lines(s),[["MED-4","Abena Luc","Technician","–","–","01/03/2020","Actif"],["MED-2","Éwané Marie","Infirmier","–","–","À confirmer","Actif"],["N3","Fon Grace","Infirmier","–","Jusqu’au 30/06/2027","01/03/2020","Actif"],["MED-1","Zang Paul","Infirmier","650 00 00 01","Sans date de fin","01/03/2020","Actif"]]);
 assert.doesNotMatch(JSON.stringify(s),/250000/);
 const all=employeeSheet(en,{staff,departments,contracts,directory:null,activeOnly:false});clean(all);
 assert.equal(lines(all).length,5);assert.equal(factOf(all,"By state"),"Active: 4 · Left: 1");assert.equal(factOf(all,"Hire dates to be confirmed"),"1");
 assert.ok(lines(all).some(r=>r[5]==="To be confirmed"));assert.ok(all.alerts.some(n=>/telephones could not be read/.test(n)));
});
test("a suspended or joining employee is on the staff list, with the state in words",()=>{
 const s=employeeSheet(en,{staff:[person(6,"Ndi","Ann",{status:"SUSPENDED"}),person(7,"Oka","Ben",{status:"ONBOARDING"}),staff[4]],departments,contracts,directory,activeOnly:true});
 assert.deepEqual(lines(s).map(r=>r.at(-1)),["Suspended","Joining"]);assert.equal(factOf(s,"By state"),"Joining: 1 · Suspended: 1");
});
test("staff list from A to Z: sex, department, and what is wrong in red or amber with a word",()=>{
 const people=[{...staff[0],sex:"MALE"},{...staff[2],sex:null},{...staff[3],sex:"FEMALE",departmentCode:"GONE"}];
 const due=[{...contracts[1],staffId:id(1),effectiveTo:"2026-11-30"},{...contracts[1],staffId:id(3),effectiveTo:"2027-01-10"}];
 const s=employeeSheet(en,{staff:people,departments,contracts:due,directory,activeOnly:true,alphabetical:true,sexShown:true,warnDays:30});clean(s);
 assert.deepEqual(heads(s,"en"),["Staff ID","Name","Sex","Job","Department","Work telephone","Contract","Hired","State"]);assert.equal(s.sections.length,1);assert.equal(s.sections[0].title,undefined);
 const [abena,fon,zang]=s.sections[0].rows;
 assert.deepEqual(abena[4],{text:"Department not known",tone:"danger"});assert.equal(abena[2],"Female");assert.ok(s.alerts.some(x=>/known department: 1/.test(x)));
 assert.deepEqual(fon[2],{text:"Not recorded",tone:"high"});assert.deepEqual(fon[6],{text:"Ends soon: 10/01/2027",tone:"high"});
 assert.deepEqual(zang[6],{text:"Ended 30/11/2026",tone:"danger"});assert.equal(factOf(s,"Without a contract in force"),"1");assert.equal(factOf(s,"With a contract past its end"),"1");
 assert.doesNotMatch(JSON.stringify(s),/250000/);
});
const credentials=[
 {id:id(21),staffId:id(1),staffNumber:"N1",givenName:"Paul",familyName:"Zang",kind:"LICENCE",title:"Nurse",number:"L-9",issuer:"ONIC",issuedOn:"2020-01-01",expiresOn:"2026-11-30",documentRef:"secret/path",status:"VERIFIED"},
 {id:id(22),staffId:id(2),staffNumber:"N2",givenName:"Marie",familyName:"Éwané",kind:"REGISTRATION",title:"Council",number:null,issuer:null,issuedOn:null,expiresOn:"2027-01-15",status:"VERIFIED"},
 {id:id(23),staffId:id(3),staffNumber:"N3",givenName:"Grace",familyName:"Fon",kind:"LICENCE",title:"Nurse",number:"L-3",issuer:"ONIC",issuedOn:null,expiresOn:"2029-01-15",status:"VERIFIED"},
 {id:id(24),staffId:id(4),staffNumber:"N4",givenName:"Luc",familyName:"Abena",kind:"LICENCE",title:"Lab",number:"L-4",issuer:null,issuedOn:null,expiresOn:null,status:"PENDING"},
 {id:id(25),staffId:id(4),staffNumber:"N4",givenName:"Luc",familyName:"Abena",kind:"LICENCE",title:"Lab",number:"L-5",issuer:null,issuedOn:null,expiresOn:null,status:"REJECTED"}];
const leave=(n,staffId,leaveType,fromDate,toDate,status="APPROVED",departmentId=id(901))=>({id:id(n),staffId,staffNumber:"N"+Number(staffId.slice(-3)),givenName:"G",familyName:"F"+n,departmentId,leaveType,paid:true,fromDate,toDate,days:"5.00",status});
test("employee record: two columns, never pay, identity number, reasons or health",()=>{
 const d={staff:{...staff[0],privateShown:true,identity:{sex:"MALE",birthDate:"1990-05-02",nationality:"Cameroon",idCard:"123456789",maritalStatus:"MARRIED"},changes:[{kind:"TRANSFER",effectiveDate:"2024-02-01",status:"APPLIED",reason:"private reason"},{kind:"SUSPEND",effectiveDate:"2027-01-01",status:"REQUESTED"}]},
  departments,heads:[{id:id(901),code:"NUR",name:"Nursing",headStaffId:id(3),headName:"Grace Fon",headCurrent:true}],contracts,credentials:credentials.slice(0,1),profile:{profile:{workPhone:"650 00 00 01",workEmail:null,personalPhone:"699999999",addressLine:"Home"}},
  balances:[{leaveType:"AL",balance:"12.50",takenOrApproved:"5"},{leaveType:"SICK",balance:"30",takenOrApproved:"0"}],leave:[leave(31,id(1),"SICK","2026-05-01","2026-05-05"),leave(32,id(1),"AL","2026-06-01","2026-06-05")],training:[]};
 const s=employeeRecordSheet(fr,d);clean(s);assert.deepEqual(heads(s,"fr"),["Rubrique","Renseignement"]);
 const all=JSON.stringify(s);for(const x of ["250000","123456789","private reason","699999999","Home","secret/path","maladie","SICK"])assert.ok(!all.includes(x),x);
 const m=new Map(lines(s));assert.equal(m.get("Sexe"),"Masculin");assert.equal(m.get("Chef de service"),"Grace Fon");assert.equal(m.get("Service"),"Soins infirmiers");assert.equal(m.get("Mutation"),"01/02/2024");
 assert.ok(lines(employeeRecordSheet(fr,{...d,staff:{...d.staff,positionTitle:"Laboratory technician"}})).some(r=>r[0]==="Poste"&&r[1]==="Technicien de laboratoire"),"a job stored in English only is printed in French");
 assert.ok(!m.has("Suspension"));assert.ok(lines(s).some(r=>r[0]==="Congé annuel"&&r[1]==="Jours restants : 12.5"));assert.ok(m.get("Congé").startsWith("01/05/2026"));
 assert.ok(s.notes.some(n=>n.startsWith("Rien n’est enregistré pour : Formations")));
 const plain=employeeRecordSheet(en,{...d,staff:{...staff[1],privateShown:false,identity:null,changes:[]},heads:null,profile:null,balances:null,leave:null});clean(plain);
 assert.ok(!lines(plain).some(r=>r[0]==="Sex"));assert.ok(plain.notes.some(n=>/Not readable.*leave balance/.test(n)));assert.ok(lines(plain).some(r=>r[0]==="Hired"&&r[1]==="To be confirmed"));
 assert.equal(noEmployeeSheet(en).sections.length,0);
});
const templates=[{id:id(41),code:"DAY",startTime:"07:00:00",durationMinutes:720},{id:id(42),code:"NIGHT",startTime:"19:00:00",durationMinutes:720},{id:id(43),code:"P8",startTime:"08:00:00",durationMinutes:450}];
const shift=(n,code,staffId,day,more={})=>({id:id(n),templateId:id(41),templateCode:code,staffId,staffNumber:staffId?"N1":null,familyName:staffId?"Zang":null,startsAt:day+(code==="NIGHT"?"T18:00:00Z":"T06:00:00Z"),endsAt:code==="NIGHT"?new Date(Date.parse(day+"T06:00:00Z")+864e5).toISOString().replace(".000",""):day+"T18:00:00Z",overtime:false,...more});
const roster=(n,status,periodStart,periodEnd,shifts,revision=1)=>({id:id(n),departmentId:id(901),departmentCode:"NUR",departmentName:"Nursing",periodStart,periodEnd,revision,status,shifts});
test("duty roster of a month: one letter a day, legend with the times, leave, vacant shifts, people without a shift",()=>{
 const days=monthDays("2026-12-23");assert.equal(days.length,31);
 const s=rosterSheet(fr,{days,view:"month",templates,staff,leave:[leave(51,id(1),"AL","2026-12-10","2026-12-11")],departmentChosen:"Soins infirmiers",
  rosters:[roster(61,"PUBLISHED","2026-11-30","2026-12-06",[shift(71,"DAY",id(1),"2026-12-01"),shift(72,"NIGHT",id(1),"2026-12-02"),shift(73,"NIGHT",null,"2026-12-03"),shift(74,"NIGHT",null,"2026-12-03"),shift(75,"DAY",id(1),"2026-11-30")]),
   roster(62,"DRAFT","2026-11-30","2026-12-13",[shift(76,"NIGHT",id(1),"2026-12-01"),shift(77,"DAY",id(1),"2026-12-08")],2),roster(63,"SUPERSEDED","2026-12-07","2026-12-13",[shift(78,"DAY",id(1),"2026-12-09")])]});
 clean(s);assert.equal(s.cols.length,33);assert.equal(s.cols[1].label[1],"1 M");assert.equal(s.cols[1].width,"2.4%");
 const by=new Map(lines(s).map(r=>[r[0],r]));assert.deepEqual([...by.keys()],["Éwané Marie","Fon Grace","Zang Paul","À pourvoir"]);
 const zang=by.get("Zang Paul");assert.equal(zang[1],"J");assert.equal(zang[2],"N");assert.equal(zang[8],"J","draft fills a day without a published roster");assert.equal(zang[9],"–","a replaced roster is not used");
 assert.equal(zang[10],"C");assert.equal(zang[32],"3");assert.equal(by.get("À pourvoir")[3],"2N");assert.equal(by.get("Éwané Marie")[1],"–");
 const legend=s.legend.map(x=>x.text);assert.ok(legend.includes("J = Jour 07:00–19:00"));assert.ok(legend.includes("N = Nuit 19:00–07:00"));assert.ok(legend.includes("C = Congé approuvé"));
 assert.equal(factOf(s,"Services à pourvoir"),"2");assert.equal(factOf(s,"État du planning"),"Publié, Brouillon");assert.ok(s.alerts.some(n=>/pas publié/.test(n)));
});
test("duty roster of a week: words and hours, also without the staff list",()=>{
 const days=weekOf("2026-12-03");assert.deepEqual([days[0],days[6]],["2026-11-30","2026-12-06"]);
 const s=rosterSheet(en,{days,view:"week",templates,staff:null,leave:null,departmentChosen:"Nursing",rosters:[roster(61,"PUBLISHED","2026-11-30","2026-12-06",[shift(72,"NIGHT",id(1),"2026-12-02",{overtime:true}),shift(73,"DAY",null,"2026-12-03")])]});
 clean(s);assert.equal(s.cols.length,9);const [zang,open]=lines(s);assert.deepEqual(zang.slice(0,2),["Zang","N1"]);assert.equal(zang[4],"NIGHT (overtime)");assert.equal(zang[5],"–","leave was not read, so nobody is called off");assert.equal(open[0],"Nobody yet");assert.equal(open[5],"Day");assert.equal(open[4],"–");
 const key=s.legend.map(x=>x.text);assert.ok(key.includes("NIGHT 19:00–07:00"));
 assert.equal(s.alerts.length,2);
 const odd=rosterSheet(en,{days,view:"week",templates,staff,leave:[],departmentChosen:"Nursing",rosters:[roster(61,"PUBLISHED","2026-11-30","2026-12-06",[shift(72,"DAY",id(1),"2026-12-02",{endsAt:"2026-12-02T12:00:00Z"})])]});
 assert.equal(lines(odd).find(r=>r[0]==="Zang Paul")[4],"Day 07:00–13:00","other times than usual stand in the box");assert.equal(lines(odd).find(r=>r[0]==="Fon Grace")[4],"–","nobody is called off who has no shift on the roster");
 const none=rosterSheet(en,{days,view:"week",templates,staff,leave:[],departmentChosen:"Nursing",rosters:[]});assert.equal(none.sections.length,0);assert.equal(factOf(none,"State of the roster"),"No roster for this period");
});
test("shift letters are never used twice and never the letter of leave",()=>{
 const w=shiftWords(en,["NIGHT","ICU-NIGHT","LONG","SYNDEMODAY"]);assert.equal(new Set([...w.values()].map(x=>x.mark)).size,4);
 assert.ok(![...w.values()].some(x=>x.mark==="L"));assert.equal(w.get("ICU-NIGHT").word,"Night (ICU-NIGHT)");assert.equal(w.get("SYNDEMODAY").word,"Day");
});
test("shift times",()=>{
 const s=shiftTimesSheet(en,[{...templates[0],id:id(49),code:"OLD",retired:true},...templates]);clean(s);assert.deepEqual(lines(s),[["Day","D","07:00","19:00","12 h 00","In use"],["P8","P","08:00","15:30","7 h 30","In use"],["Night","N","19:00","07:00 the next day","12 h 00","In use"],["OLD","O","07:00","19:00","12 h 00","No longer used"]]);
});
test("who is on duty: a night that began the day before says so",()=>{
 const unit=(code,name,items)=>({date:"2026-12-23",timeZone:"Africa/Douala",unit:{code,name},items});
 const item={staffId:id(1),staffNumber:"N1",displayName:"Paul Zang",role:"Nurse|Infirmier",shiftId:id(81),shiftCode:"NIGHT",startsAt:"2026-12-22T18:00:00Z",endsAt:"2026-12-23T06:00:00Z",state:"FINISHED"};
 const s=onDutySheet(fr,{day:"2026-12-23",units:[unit("NUR","Nursing",[item]),unit("LAB","Laboratory department",[])],directory,staff,chosen:"Tous les services"});clean(s);
 assert.deepEqual(lines(s),[["Paul Zang","MED-1","Infirmier","Nuit","19:00 (22/12/2026) – 07:00","650 00 00 01","Terminé"]]);assert.equal(factOf(s,"Personnes de service"),"1");assert.ok(s.notes[1].includes("Laboratoire"));
 const bare=onDutySheet(en,{day:"2026-12-23",units:[unit("NUR","Nursing",[{...item,state:"DUE"}])],directory:null,staff:null,chosen:"Nursing"});assert.deepEqual(lines(bare)[0].slice(5),["–","Not clocked in"]);
});
test("leave of the month: only leave that touches the month, waiting ones by choice",()=>{
 const all=[leave(51,id(1),"AL","2026-11-28","2026-12-02"),leave(52,id(2),"SICK","2026-12-30","2027-01-04","SUBMITTED"),leave(53,id(3),"AL","2026-11-01","2026-11-30"),leave(54,id(4),"PILGRIMAGE","2026-12-05","2026-12-06","APPROVED",id(999))];
 const s=leaveSheet(fr,{month:"2026-12",leave:all,departments,staff:null,withWaiting:true});clean(s);
 assert.deepEqual(s.sections.map(x=>x.title),["Soins infirmiers","Service non connu"]);assert.deepEqual(lines(s)[0],["F51 G","N1","Congé annuel","28/11/2026","02/12/2026","5","Approuvé"]);
 assert.equal(lines(s)[1][6],"En attente");assert.equal(lines(s)[2][2],"Pilgrimage");
 assert.equal(lines(leaveSheet(en,{month:"2026-12",leave:all,departments,staff,withWaiting:false})).length,2);
});
test("attendance: a corrected record counts once, shared time once, an open record has no hours",()=>{
 const r=(n,staffId,day,a,b,status="CAPTURED",correctsId=null)=>({id:id(n),staffId,staffNumber:"N",familyName:"Zang",workDate:day,clockIn:day+"T"+a+":00Z",clockOut:b&&day+"T"+b+":00Z",source:"MANUAL",status,correctsId});
 const records=[r(1,id(1),"2026-12-01","06:00","10:00","CORRECTED"),r(2,id(1),"2026-12-01","06:00","14:00","APPROVED",id(1)),r(3,id(1),"2026-12-02","06:00",null),r(4,id(4),"2026-12-02","07:00","15:30","DISPUTED")];
 assert.equal(presentMinutes([records[0],records[1]]),480);
 const s=attendanceSheet(en,{month:"2026-12",records,staff,departments,view:"summary",department:"",chosen:"All departments"});clean(s);
 assert.deepEqual(lines(s),[["Abena Luc","MED-4","1","8 h 30","0","1"],["Zang Paul","MED-1","2","8 h 00","1","1"]]);
 const one=attendanceSheet(fr,{month:"2026-12",records,staff,departments,view:"records",department:"NUR",chosen:"Soins infirmiers"});clean(one);
 assert.deepEqual(lines(one).map(x=>x.slice(3)),[["07:00","15:00","8 h 00","À la main","Approuvé"],["07:00","–","–","À la main","À approuver"]]);
 assert.equal(attendanceSheet(en,{month:"2026-12",records,staff:null,departments:[],view:"summary",department:"",chosen:"All"}).sections[0].title,"Department not known");
});
test("licences: ended first, then ending soon, valid, to verify; refused ones left out",()=>{
 const s=licenceSheet(en,{credentials,staff,departments,warnDays:90,chosen:"Licences"});clean(s);
 assert.deepEqual(s.sections.map(x=>x.title),["Ended","Ending within 90 days","Valid","To be verified by Human Resources"]);assert.equal(lines(s).length,4);
 assert.deepEqual(lines(s)[0],["Zang Paul","MED-1","Nursing","Licence to practise – Nurse","L-9","ONIC","01/01/2020","30/11/2026","Ended"]);assert.equal(lines(s)[1][4],"–");
 const none=licenceSheet(fr,{credentials,staff,departments,warnDays:null,chosen:"x"});clean(none);assert.deepEqual(none.sections.map(x=>x.title),["Expirées","Valables","À vérifier par les Ressources humaines"]);assert.ok(!none.facts.some(f=>/null/.test(f[0])));
});
test("departments, jobs and telephones",()=>{
 const heads=[{id:id(901),code:"NUR",name:"Nursing",headStaffId:id(1),headName:"Paul Zang",headCurrent:true,assistantStaffId:id(5),assistantName:"Old Biya",assistantCurrent:false},{id:id(902),code:"LAB",name:"Laboratory department",headStaffId:null,headName:null,headCurrent:false,assistantStaffId:null,assistantName:null,assistantCurrent:false}];
 const d=departmentSheet(fr,{heads,staff,directory});clean(d);assert.deepEqual(lines(d),[["Laboratoire","Aucun chef nommé","–","–","1"],["Soins infirmiers","Paul Zang","650 00 00 01","À nommer de nouveau","3"]]);
 assert.equal(lines(departmentSheet(en,{heads,staff:null,directory:null}))[0][4],"–");
 const j=jobsSheet(en,{positions:[{positionId:id(1),code:"N1",title:"Nurse|Infirmier",department:"Nursing",planned:5,active:3,vacant:2},{positionId:id(2),code:"T1",title:"Technician",department:"Nursing",planned:null,active:1,vacant:null}],vacantTotal:2,proposals:[]});clean(j);
 assert.deepEqual(lines(j),[["Nurse","5","3","2"],["Technician","–","1","–"]]);assert.equal(factOf(j,"Posts filled"),"4");
 const p=phoneSheet(en,{directory,staff});clean(p);assert.equal(lines(p).length,4);assert.ok(!JSON.stringify(p).includes("Biya"));assert.deepEqual(lines(p).at(-1),["Zang Paul","Nurse","650 00 00 01"]);
 assert.equal(phoneSheet(fr,{directory:{...directory,workPhoneShown:false},staff:null}).notes.length,2);assert.equal(phoneSheet(fr,{directory,staff:null}).alerts.length,1);
});
test("training: sessions and mandatory courses, never the cost",()=>{
 const t=(n,kind,status,fields)=>({id:id(n),kind,staffId:id(1),status,fields,staffNumber:"N1",givenName:"Paul",familyName:"Zang",departmentCode:"NUR"});
 const s=trainingSheet(fr,{training:[t(91,"training","DONE",{course:"Wound care",kind:"CPD",date:"2026-05-01",cost:"75000"}),t(92,"mandatory","DUE",{course:"FIRE",due:"2027-01-01"})],staff,departments});clean(s);
 assert.deepEqual(lines(s),[["Zang Paul","MED-1","Soins infirmiers","Wound care","Continue","01/05/2026","–","–","Effectuée"],["Zang Paul","MED-1","Soins infirmiers","Sécurité incendie","Obligatoire","01/01/2027","–","–","À faire"]]);assert.doesNotMatch(JSON.stringify(s),/75000/);
});
test("roster: nobody is called off when leave could not be read or when they work in another department",()=>{
 const days=weekOf("2026-12-02"),ward=roster(61,"PUBLISHED","2026-11-30","2026-12-06",[shift(72,"DAY",id(1),"2026-12-02")]);
 const other={...roster(64,"PUBLISHED","2026-11-30","2026-12-06",[shift(79,"DAY",id(1),"2026-12-03")]),departmentCode:"LAB",departmentName:"Laboratory"};
 const sheet=(leave,rosters)=>rosterSheet(en,{days,view:"week",templates,staff:null,leave,departmentChosen:"",rosters}),row=(leave,rosters)=>lines(sheet(leave,rosters))[0];
 assert.ok(sheet([],[ward]).legend.some(x=>x.text==="Off = no shift planned that day"));
 assert.equal(row([],[ward])[5],"Off");assert.notEqual(row(null,[ward])[5],"Off","leave was not read");assert.notEqual(row([],[ward,other])[5],"Off","works in the laboratory that day");
});

/** The printable lists of the wards: sample answers shaped as the services give them, and the sheets made from them. */
import test from "node:test";
import assert from "node:assert/strict";
import * as w from "../apps/web/lib/print-lists/wards.ts";

const c={zone:"Africa/Douala",dateFormat:"DD/MM/YYYY",timeFormat:"24H",now:"2026-12-23T10:00:00Z"};
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const word=x=>x&&typeof x==="object"?x.text:x;
const words=s=>s.sections.map(x=>x.rows.map(r=>r.map(word)));
const heads=(s,l)=>s.cols.map(x=>x.label[l==="fr"?1:0]);
const even=s=>{for(const x of s.sections)for(const r of x.rows)assert.equal(r.length,s.cols.length);};
const clean=s=>{assert.doesNotMatch(JSON.stringify(s),/[0-9a-f]{8}-[0-9a-f]{4}-/);even(s);};
const wards=[
 {wardId:id(2),ward:"WARD_B",name:"Pédiatrie",bedsInService:2,bedsOutOfService:0,occupied:2,free:0,revision:1,wardNumber:null,floor:null,wing:null,roundingHours:null},
 {wardId:id(1),ward:"WARD_A",name:"Éveil",bedsInService:5,bedsOutOfService:1,occupied:1,free:4,revision:1,wardNumber:"W1",floor:"2",wing:"East",roundingHours:4}];
const meta=(x={})=>({evs:"CLEAN",iso:"NONE",cohort:"ANY",acuity:"STANDARD",expectedDischarge:"",...x});
const bed=(n,x={})=>({bedId:id(100+n),bed:"A"+n,status:"IN_SERVICE",revision:1,assignmentId:null,encounterId:null,patientId:null,assignedAt:null,metaRevision:0,meta:meta(),lastRoundAt:null,reservation:null,nextRoundDueAt:null,...x});
const boards=[{ward:wards[1],beds:[bed(10),bed(2,{patientId:id(50),encounterId:id(60),assignedAt:"2026-12-20T23:30:00Z",meta:meta({iso:"DROPLET",cohort:"F",expectedDischarge:"2026-12-24"})}),bed(3,{meta:meta({evs:"DIRTY"})}),bed(4,{status:"OUT_OF_SERVICE",meta:null}),bed(5,{reservation:{encounterId:id(61),patientId:id(51)}}),bed(6,{meta:meta({evs:"IN_PROGRESS"})})]},
 {ward:wards[0],beds:[bed(1,{patientId:id(52),encounterId:id(62),assignedAt:"2026-12-23T08:15:00Z"})]}];
const people=new Map([[id(50),{patientId:id(50),legalName:"Ngo Bassa Marie",dateOfBirth:"1990-12-24",estimatedAgeYears:null,administrativeSex:"FEMALE"}]]);

test("wards: French order, every bed counted, a missing number stays empty",()=>{
 const s=w.wardsSheet(wards,"fr",c);clean(s);
 assert.deepEqual(heads(s,"fr"),["Service","Numéro","Étage et aile","Lits","Occupés","Libres","Hors service"]);
 assert.deepEqual(words(s),[[["Éveil","W1","Étage 2, Aile East",6,1,"4",1],["Pédiatrie",null,null,2,2,"0",0]]]);
 assert.equal(s.sections[0].rows[1][5].tone,"danger");
 assert.deepEqual(s.facts[0],["Situation au","23/12/2026 11:00"]);assert.equal(s.facts[2][1],"8");
});
test("beds: grouped by ward, natural order, each state in words with its colour",()=>{
 const s=w.bedsSheet(boards,"en",c);clean(s);
 assert.deepEqual(s.sections.map(x=>x.title),["Éveil · Floor 2, Wing East","Pédiatrie"]);
 assert.deepEqual(words(s)[0].map(r=>r.slice(0,2)),[["A2","Occupied"],["A3","Free, to clean"],["A4","Out of use"],["A5","Free, held for a patient"],["A6","Free, being cleaned"],["A10","Free"]]);
 assert.equal(s.sections[0].rows[2][1].tone,"danger");
 assert.deepEqual(words(s)[0][2].slice(2),[null,null],"a bed without details claims nothing");
 assert.equal(words(w.bedsSheet(boards,"fr",c))[0][0][3],"Gouttelettes");
 assert.doesNotMatch(JSON.stringify(s),/IN_SERVICE|DIRTY|DROPLET/);
});
test("free beds: occupied and closed beds are left out, a full ward is named",()=>{
 const s=w.freeBedsSheet(boards,"fr",c);clean(s);
 assert.deepEqual(words(s)[0].map(r=>r[0]),["A3","A5","A6","A10"]);
 assert.equal(s.facts[1][1],"1");assert.match(s.notes[0],/Pédiatrie/);
});
test("census: names from the registry, age on the hospital's day, a refused name is counted",()=>{
 const s=w.censusSheet(boards[0],people,"en",c);clean(s);
 assert.deepEqual(words(s),[[["A2","Ngo Bassa Marie","Female","35 years","21/12/2026 00:30",2,"Droplet","24/12/2026"]]]);
 const r=w.censusSheet(boards[0],new Map(),"fr",c);clean(r);
 assert.equal(words(r)[0][0][1],null);assert.match(r.notes[0],/: 1\.$/);
 assert.deepEqual(w.censusSheet(null,new Map(),"en",c).sections[0].rows,[]);
});
test("movements of a day: hospital's day, words for each outcome, what is missing is said",()=>{
 const o=x=>({outcomeId:id(9),encounterId:id(8),patientId:id(50),outcome:"DISCHARGED",confirmedAt:"2026-12-23T07:00:00Z",...x});
 const s=w.movementsSheet("2026-12-23",boards,{items:[o({}),o({outcome:"LEFT_AGAINST_ADVICE",confirmedAt:"2026-12-22T23:10:00Z"}),o({confirmedAt:"2026-12-22T22:50:00Z"})],truncated:false},people,"en",c);clean(s);
 assert.deepEqual(words(s)[0],[["09:15",null,null,null,"Pédiatrie, A1","In the bed"]]);
 assert.deepEqual(words(s)[1].map(r=>[r[0],r[5]]),[["00:10","Left against advice"],["08:00","Discharged"]]);
 assert.ok(!s.notes.some(n=>/not complete/.test(n)));
 assert.ok(w.movementsSheet("2026-12-23",boards,{items:[o({})],truncated:true},people,"en",c).notes.some(n=>/not complete/.test(n)));
 const old=w.movementsSheet("2026-01-02",boards,null,people,"fr",c);
 assert.equal(old.facts[2][1],"","an unread count is never printed as 0");assert.ok(old.notes.some(n=>/90 derniers jours/.test(n)));
 assert.equal(w.daysBack("2026-12-23",c,new Date("2026-12-22T23:00:00Z")),1);
 assert.equal(w.daysBack("2026-12-21",c,new Date("2026-12-20T23:00:00Z")),3);
 assert.equal(w.daysBack("2026-01-02",c,new Date("2026-01-01T23:00:00Z")),null);
});
test("ward activity: names instead of codes",()=>{
 const n={admissions:3,discharged:2,deceased:0,transfersOut:1,releasedInError:0};
 const s=w.activitySheet({days:7,from:"2026-12-16T10:00:00Z",to:c.now,wards:[{ward:"WARD_B",...n},{ward:"WARD_A",...n}],facility:n},wards,"fr",c);clean(s);
 assert.deepEqual(words(s)[0],[["Éveil",3,2,1,0],["Pédiatrie",3,2,1,0]]);
});
test("consultation rooms: staff in words, no code of the poster, doors only when they may be read",()=>{
 const points=[{pointId:id(5),code:"C1",nameEn:"Room 2",nameFr:"Salle 2",department:"Outpatients",active:true,revision:1,mine:false,qrToken:"SECRETQR",staff:[{staffId:"S1",role:"DOCTOR",displayName:"Dr Eyenga"},{staffId:"S2",role:"NURSE",displayName:null}]},
  {pointId:id(6),code:"C2",nameEn:"Room 1",nameFr:"Salle 1",department:null,active:false,revision:1,staff:[]}];
 const s=w.pointsSheet(points,[{pointId:id(5),door:"3B",block:"B",floor:"2"}],"fr",c);clean(s);
 assert.deepEqual(words(s),[[["Salle 2","Outpatients","3B","B, 2","Dr Eyenga (médecin)","En service"],["Salle 1",null,null,null,null,"Fermé"]]]);
 assert.doesNotMatch(JSON.stringify(s),/SECRETQR|DOCTOR/);
 const r=w.pointsSheet(points,null,"en",c);clean(r);assert.equal(r.cols.length,4);assert.equal(r.notes.length,1);
});
test("appointments: by clinic and time, no reason, a job without names is told so",()=>{
 const a=(n,x)=>({appointmentId:id(n),status:"CONFIRMED",version:1,patientRef:id(50),startsAt:"2026-12-23T08:00:00Z",endsAt:"2026-12-23T08:30:00Z",resourceCode:"CL1",resourceNameEn:"Eye clinic",resourceNameFr:"Ophtalmologie",reason:"PRIVATE",visitType:"FOLLOW_UP",...x});
 const list=[a(1,{startsAt:"2026-12-23T09:00:00Z",endsAt:null,status:"NO_SHOW"}),a(2,{}),a(2,{})];
 const s=w.appointmentsSheet("2026-12-23",list,true,people,"fr",c);clean(s);
 assert.equal(s.sections[0].title,"Ophtalmologie");
 assert.deepEqual(words(s)[0],[["09:00 – 09:30","Ngo Bassa Marie","Féminin","Suivi","Confirmé"],["10:00","Ngo Bassa Marie","Féminin","Suivi","Absent(e)"]]);
 assert.doesNotMatch(JSON.stringify(s),/PRIVATE|NO_SHOW/);
 const r=w.appointmentsSheet("2026-12-23",list.map(({patientRef,...x})=>x),false,new Map(),"en",c);
 assert.equal(words(r)[0][0][1],null);assert.equal(r.notes.length,2);
});
test("birth register: the chosen month in the hospital's days, unknown figures stay empty, a cut register says so",()=>{
 const b=(n,x)=>({birthId:id(n),labourId:id(n),motherPatientId:id(50),bornAt:"2026-12-05T10:00:00Z",mode:"CAESAREAN",outcome:"LIVE_BIRTH",babySex:"M",weightGrams:3200,apgar1:8,apgar5:9,bloodLossMl:null,babyRecordNo:"NB-1",notified:false,...x});
 const s=w.birthsSheet("2026-12",[b(1,{}),b(2,{bornAt:"2026-11-30T23:30:00Z",outcome:"STILLBIRTH",apgar1:null,apgar5:null}),b(3,{bornAt:"2026-11-30T22:30:00Z"})],people,"fr",c);clean(s);
 assert.deepEqual(words(s)[0][1],["05/12/2026 11:00","Ngo Bassa Marie","Césarienne","Né vivant","Masculin",3200,"8 / 9",null,"NB-1","Pas encore"]);
 assert.equal(words(s)[0].length,2);assert.equal(words(s)[0][0][6],null);assert.equal(s.notes.length,0);
 const many=Array.from({length:200},(_,i)=>b(i+1,{}));
 assert.match(w.birthsSheet("2026-12",many,people,"en",c).notes[0],/not complete/);
 assert.equal(w.birthsSheet("2027-01",many,people,"en",c).notes.length,0,"the read reaches back past that month");
});
test("12-hour clock and other date orders follow the hospital's profile",()=>{
 assert.equal(w.momentOf("2026-12-23T13:05:00Z",{...c,timeFormat:"12H",dateFormat:"YYYY-MM-DD"}),"2026-12-23 2:05 PM");
 assert.equal(w.momentOf(null,c),null);assert.equal(w.dayText("",c),null);
});

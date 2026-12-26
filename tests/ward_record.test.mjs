// The inpatient record and the ward handover: every reading is shown, a transfer names its ward, and Accept accepts what is on screen.
// Needs no database, browser or running service.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {bedToMoveTo,dayOfTime,handoverShown,mayAcceptHandover,readVitals,stayTime,vitalRows} from "../apps/web/lib/beds/ward-record.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const record=read("apps/web/components/wards-maternity/InpatientRecord.tsx"),screens=read("apps/web/components/wards-maternity/WardScreens.tsx");
const P="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",E="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",Z="Africa/Douala";
/** A service like the real one: exact codes, oldest first, a page of `limit`, and a cursor while there is more. */
const service=stored=>async url=>{
 const q=new URL(url,"http://x").searchParams,all=stored[q.get("code")]??[],from=q.get("afterId")?all.findIndex(x=>x.id===q.get("afterId"))+1:0,limit=Number(q.get("limit"));
 const rows=all.slice(from,from+limit);
 return {status:200,body:{patientId:P,encounterId:E,data:{observations:rows,nextCursor:from+limit<all.length?rows.at(-1).id:null}}};
};
const many=(n,first=Date.UTC(2026,11,1))=>Array.from({length:n},(_,i)=>({id:"r"+i,value:String(60+i),measuredAt:new Date(first+i*3600e3).toISOString(),status:"VERIFIED",author:null}));

test("the newest of 230 readings is on the chart",async()=>{
 const rows=vitalRows(await readVitals(P,E,service({HEART_RATE:many(230)})),Z);
 assert.equal(rows.length,230);assert.equal(rows[0][2],"289");
});
test("readings saved by the staff screens are read, both kinds of oxygen reading included",async()=>{
 const at="2026-12-24T10:00:00Z",one=(value,status="VERIFIED")=>[{id:value,value,measuredAt:at,status,author:"n1"}];
 const rows=vitalRows(await readVitals(P,E,service({BP_SYSTOLIC:one("120"),BP_DIASTOLIC:one("80"),HEART_RATE:one("72"),RESPIRATORY_RATE:one("16"),BODY_TEMPERATURE:one("36.8"),SPO2_ON_OXYGEN:one("94")})),Z);
 assert.deepEqual(rows,[["2026-12-24 11:00","120/80","72","16","36.8","94","n1"]]);
});
test("a reading that was corrected or refused is not shown as a value",async()=>{
 const at="2026-12-24T10:00:00Z";
 const rows=vitalRows(await readVitals(P,E,service({HEART_RATE:["CORRECTED","REJECTED","INVALIDATED","ENTERED_IN_ERROR"].map((status,i)=>({id:"x"+i,value:"999",measuredAt:at,status})).concat({id:"ok",value:"72",measuredAt:at,status:"VERIFIED"})})),Z);
 assert.equal(rows.length,1);assert.equal(rows[0][2],"72");
});
test("a refused or failed page never leaves part of a chart",async()=>{
 const good=service({HEART_RATE:many(150)});
 assert.deepEqual(await readVitals(P,E,async u=>u.includes("afterId")?{status:403,body:null}:good(u)),{failed:403});
 assert.deepEqual(await readVitals(P,E,async()=>({status:200,body:{patientId:E,encounterId:E,data:{observations:[]}}})),{failed:503});
 assert.deepEqual(await readVitals(P,E,async()=>({status:200,body:{patientId:P,encounterId:E,data:{observations:[],nextCursor:"same"}}})),{failed:503});
});
test("times are the hospital's, midnight included",()=>{
 assert.equal(stayTime("2026-12-23T23:20:00Z",Z),"2026-12-24 00:20");
 assert.equal(stayTime(null,Z),"—");assert.equal(stayTime("nothing",Z),"—");
 assert.doesNotMatch(record,/iso\.slice\(/);
});
test("the record uses the full read",()=>{
 assert.match(record,/readVitals\(p,e,/);assert.doesNotMatch(record,/observations\?code=/);
});

test("a transfer goes to the bed of the ward that was chosen",()=>{
 const beds=[{bedId:"1",bed:"B1",status:"IN_SERVICE"},{bedId:"2",bed:"B2",status:"IN_SERVICE",assignmentId:"a"},{bedId:"3",bed:"B3",status:"OUT_OF_SERVICE"}];
 assert.equal(bedToMoveTo(beds," b1 ").bedId,"1");assert.equal(bedToMoveTo(beds,"B2"),"taken");assert.equal(bedToMoveTo(beds,"B3"),"taken");
 assert.equal(bedToMoveTo(beds,"B9"),"unknown");assert.equal(bedToMoveTo(beds," "),"unknown");
 const form=record.slice(record.indexOf('if(k==="transfer")'),record.indexOf('if(k==="care")'));
 assert.match(form,/"board\/"\+to\.wardId/);assert.doesNotMatch(form,/for\(const w of/,"no search over every ward");
 assert.match(read("apps/web/components/wards-maternity/ward-record-spec.ts"),/transfer:\{[^]*?name:"ward",label:\["To ward","Vers le service"\],type:"select",required:true/);
});

test("Accept accepts the handover on screen",()=>{
 const list=[{handoverId:"new",status:"ACKNOWLEDGED"},{handoverId:"w1",status:"SUBMITTED"},{handoverId:"w2",status:"SUBMITTED"}];
 assert.equal(handoverShown(list,null).handoverId,"w1");assert.equal(handoverShown(list,"w2").handoverId,"w2");
 assert.equal(handoverShown(list,"gone").handoverId,"w1");assert.equal(handoverShown([list[0]],null).handoverId,"new");assert.equal(handoverShown([],null),undefined);
 const page=screens.slice(screens.indexOf("function HandoverDetail"),screens.indexOf("type WardPatient"));
 assert.match(page,/const shown=handoverShown\(items,open,me\);/);assert.match(page,/const toAccept=mayAcceptHandover\(shown,me\)\?shown:undefined;/);
 // Given to somebody else: no Accept, and the name of the person it waits for.
 const given=[{handoverId:"a",status:"SUBMITTED",receiverId:E},{handoverId:"b",status:"SUBMITTED",receiverId:P},{handoverId:"c",status:"ACKNOWLEDGED",receiverId:P}];
 assert.equal(handoverShown(given,null,P).handoverId,"b","the one that waits for me comes first");assert.equal(handoverShown(given,"a",P).handoverId,"a");
 assert.deepEqual(given.map(h=>mayAcceptHandover(h,P.toUpperCase())),[false,true,false]);assert.equal(mayAcceptHandover(undefined,P),false);
 assert.match(page,/\{!waitsFor&&<button/);assert.match(page,/"Waits for "/);
 assert.match(page,/shown\?\.situation/);assert.doesNotMatch(page,/items\[0\]/);
});

test("a time that names only the hour gets the right day around midnight, and a slip of the hand gets none",()=>{
 // Douala is one hour ahead of UTC all year
 const at=x=>new Date(Date.parse(x+":00Z")-3600e3).toISOString(),now=(d,t)=>Date.parse(at(d+"T"+t));
 assert.equal(dayOfTime("past","2026-12-24","23:50",at,now("2026-12-24","00:10")),"2026-12-23");
 assert.equal(dayOfTime("past","2026-12-24","00:05",at,now("2026-12-24","00:10")),"2026-12-24");
 assert.equal(dayOfTime("past","2026-12-24","15:00",at,now("2026-12-24","14:00")),"","an hour ahead is a slip, not 23 hours ago");
 assert.equal(dayOfTime("next","2026-12-31","02:00",at,now("2026-12-31","22:00")),"2027-01-01");
 assert.equal(dayOfTime("next","2026-12-24","23:00",at,now("2026-12-24","22:00")),"2026-12-24");
 assert.equal(dayOfTime("next","2026-12-24","09:00",at,now("2026-12-24","10:00")),"");
 assert.equal(dayOfTime("past","2026-12-24","",()=>"",now("2026-12-24","10:00")),"");
});
test("the browser may read the entries of a ward round and the notes of one stay, and nothing around them",async()=>{
 const id="11111111-1111-4111-8111-111111111111",n=await import("../apps/web/lib/nursing/proxy-policy.ts"),b=await import("../apps/web/lib/beds/proxy-policy.ts");
 assert.equal(n.policy("GET","encounters/"+id+"/ward-check-entries"),true);
 assert.equal(b.policy("GET","stay-rounds/"+id),true);assert.equal(b.policy("POST","stay-rounds/"+id),false);assert.equal(b.policy("GET","stay-rounds/all"),false);
 assert.equal(b.upstreamRoute("stay-rounds/"+id),"/api/v1/clinical/adt/encounters/"+id+"/rounds");
});
test("the reason of an admission is the ward's own words, else what the doctor wrote when asking",async()=>{
 const {stayReason}=await import("../apps/web/lib/beds/stay-reason.ts");
 assert.equal(stayReason({details:{admissionReason:"Pneumonia"},requestedReason:"Fever"}),"Pneumonia");
 assert.equal(stayReason({details:null,requestedReason:"Fever"}),"Fever");
 assert.equal(stayReason({details:{admissionReason:" "},requestedReason:"Fever"}),"Fever","a saved diet without a reason hides nothing");
 assert.equal(stayReason({details:null,requestedReason:null}),null);assert.equal(stayReason(null),null);
 const {readFileSync}=await import("node:fs");
 for(const f of ["wards-maternity/InpatientRecord","wards-maternity/WardLists","wards-maternity/WardsHome","nursing/NurseWriteHandover"])
  assert.match(readFileSync(new URL("../apps/web/components/"+f+".tsx",import.meta.url),"utf8"),/stayReason\(/,f);
});

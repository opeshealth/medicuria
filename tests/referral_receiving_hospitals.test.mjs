/**
 * The list of hospitals patients are referred to: chosen by name in both forms and printed on the letter.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {hospitalBody,hospitalName,hospitalNameOf,parseHospitals} from "../apps/web/lib/referrals/hospitals.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ID="11111111-1111-4111-8111-111111111111";

test("a referral shows the hospital's name and town; an unknown one stays as recorded",()=>{
 const list=parseHospitals([{hospitalId:ID.toUpperCase(),name:"Laquintinie",town:"Douala",phone:"+237 233",active:false,version:2},{hospitalId:"x",name:"bad"}]);
 assert.equal(list.length,1);assert.equal(list[0].active,false);
 assert.equal(hospitalNameOf(list,ID),"Laquintinie, Douala");
 assert.equal(hospitalNameOf(list,"Regional hospital"),"Regional hospital");
 assert.equal(hospitalNameOf(null,ID),ID);
 assert.equal(hospitalName({name:"A",town:""}),"A");
 assert.equal(parseHospitals({error:"x"}),null);
});
test("a new hospital needs a name; the telephone number holds no letters",()=>{
 assert.deepEqual(hospitalBody({name:"  General   Hospital ",town:" Douala ",phone:"+237 6 11"}),{name:"General Hospital",town:"Douala",phone:"+237 6 11"});
 assert.equal(hospitalBody({name:"",town:"Douala",phone:""}),null);
 assert.equal(hospitalBody({name:"General",town:"",phone:"call"}),null);
});
test("both referral forms choose a hospital by name, and the letter prints it",()=>{
 assert.match(read("apps/web/components/dashboards/doctor/pages/ReferralsPage.tsx"),/<HospitalField id="rp-to"/);
 assert.match(read("apps/web/components/referrals/ReferralWorkbench.tsx"),/<HospitalField id="rf-hospital"/);
 assert.match(read("apps/web/lib/print-bound/bindings.ts"),/cell\(r\.recipientName\|\|r\.recipient_facility\)/);
 assert.match(read("apps/web/lib/referrals/proxy-policy.ts"),/hospital-change\/"\+uuid/);
});
test("the drawn referral lists name the hospital instead of its number",()=>{
 const register=read("apps/web/components/drawn-support/register/connect-referrals.ts");
 assert.match(register,/hospitalNameOf\(list,x\.recipient_facility\)/);
 assert.match(register,/r\.data\.items\.map\(x=>rowOf\(name\(x\)\)\)/);
 assert.match(register,/api<Detail>\("GET","detail\/"\+key\),named\(\)/);
});
test("a hospital counts as on Medicuria only when the service says so clearly; the administrator can set it",()=>{
 const one={hospitalId:ID,name:"A",town:"",phone:"",active:true,version:1},said=onMedicuria=>parseHospitals([{...one,...onMedicuria}])[0].onMedicuria;
 assert.deepEqual([said({}),said({onMedicuria:null}),said({onMedicuria:"true"}),said({onMedicuria:false}),said({onMedicuria:true})],[false,false,false,false,true]);
 assert.match(read("apps/web/components/referrals/ReceivingHospitals.tsx"),/onMedicuria:onMed,expectedVersion:open\.version/);
});
test("the reply of an outside hospital: only for such a hospital, only on a sent referral, and the reply is named by the closing",()=>{
 const sql=read("services/referrals-core/db/migration/V569__m16_reply_of_an_outside_hospital.sql"),store=read("services/referrals-core/src/main/java/org/medicuria/referrals/ReferralStore.java");
 assert.match(sql,/OLD\.status='SENT' AND NEW\.status='CLOSED' AND NEW\.closed_on_reply IS NOT NULL/);
 assert.match(sql,/n\.referral_version=OLD\.version AND n\.kind='OUTSIDE_REPLY'/);
 assert.match(sql,/OR NOT medicuria_referral\.hospital_is_outside\(NEW\.cell_id,NEW\.facility_id,NEW\.recipient_facility\)/);
 assert.match(sql,/CHECK\(closed_on_reply IS NULL OR status='CLOSED'\)/);
 assert.match(store,/onReply\?"SENT"\.equals\(previous\)/);assert.match(store,/case "close","close-outside"->"m16:close"/);
 const words=read("apps/web/lib/clinical/server-message.ts");
 for(const code of ["hospital_on_medicuria","outside_reply_required"]){assert.ok(store.includes('"'+code+'"'));assert.ok(words.includes(" "+code+":p("));}
 assert.match(read("contracts/openapi/medicuria-m16-referrals-v1.yaml"),/close-outside/);
});
test("the proxy lets the closing on a reply through, and no other new action",async()=>{
 const policy=read("apps/web/lib/referrals/proxy-policy.ts");
 assert.match(policy,/attend\|close\|close-outside\|cancel/);assert.match(policy,/\(\[a-z-\]\+\)\$/);
});

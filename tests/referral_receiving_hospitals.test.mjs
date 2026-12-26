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

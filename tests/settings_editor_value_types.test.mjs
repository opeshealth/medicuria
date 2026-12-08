// The shared module settings editor (ModuleSettingsPanel) shows every value type a service's facility-settings API sends:
// whole numbers, pick lists with the service's own code rule, free text with a length and character rule, and a choice of options.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {checkedValue,codeRule,parseCodes,showCodes} from "../apps/web/lib/settings/client.ts";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");
const setting=extra=>({key:"k",labelEn:"K",labelFr:"K",value:null,default:null,min:0,max:0,locked:[],version:0,...extra});

test("a pick list without its own rule keeps capital-letter codes; a hospital's own list follows the rule the service sends",()=>{
 assert.equal(codeRule(setting({type:"CODES"})).test("WARD_A"),true);
 assert.equal(codeRule(setting({type:"CODES"})).test("ward-a"),false);
 const own=setting({type:"CODES",pattern:"[A-Za-z0-9._-]+",min:1,max:40,minEntries:0});
 assert.equal(codeRule(own).test("Med-2.b"),true);assert.equal(codeRule(own).test("Med 2"),false);
 assert.equal(codeRule(setting({type:"CODES",pattern:"[A-Z]+"})).test("AB\nCD"),false,"the rule covers the whole code");
 const list=[{code:"Med-2",en:"Medicine 2",fr:"Médecine 2"}];
 assert.deepEqual(parseCodes(showCodes(list),codeRule(own)),list);
 assert.equal(parseCodes(showCodes(list)),null,"the capital-letter rule still applies by default");
 assert.deepEqual(parseCodes("",codeRule(own),true),[],"a list that may be empty can be emptied");
 assert.equal(parseCodes(""),null);
});
test("each value type is checked before it is sent",()=>{
 assert.equal(checkedValue(setting({type:"INTEGER",min:1,max:28}),"5"),5);
 assert.equal(checkedValue(setting({type:"INTEGER",min:1,max:28}),"29"),null);
 assert.equal(checkedValue(setting({type:"INTEGER",min:1,max:28}),"5.5"),null);
 const code=setting({type:"TEXT",max:40,pattern:"[A-Za-z0-9 ._/-]+"});
 assert.equal(checkedValue(code,"  HF-0042 "),"HF-0042","spaces around are removed");
 assert.equal(checkedValue(code,""),"","a text ships empty and may be emptied again");
 assert.equal(checkedValue(code,"HF#1"),null);
 assert.equal(checkedValue(code,"A".repeat(41)),null);
 const uid=setting({type:"TEXT",max:11,pattern:"^[A-Za-z][A-Za-z0-9]{10}$"});
 assert.equal(checkedValue(uid,"ImspTQPwCqd"),"ImspTQPwCqd");assert.equal(checkedValue(uid,"1mspTQPwCqd"),null);
 const name=setting({type:"TEXT",max:120,pattern:"^[\\p{L}\\p{M}0-9 .,'’()/&-]+$"});
 assert.equal(checkedValue(name,"Hôpital Saint-Jean (Nord), 2"),"Hôpital Saint-Jean (Nord), 2","letters of any language, as the service accepts them");
 assert.equal(checkedValue(name,"Name <b>"),null);
 assert.equal(checkedValue(setting({type:"TEXT",max:20,pattern:"[a-z"}),"anything"),"anything","a rule the browser cannot read is left to the service");
 const choice=setting({type:"CHOICE",options:["EXACT_TIME","MIDNIGHT"]});
 assert.equal(checkedValue(choice,"MIDNIGHT"),"MIDNIGHT");assert.equal(checkedValue(choice,"NOON"),null);
});
test("the editor renders text and choice settings and honours the service's code rule",()=>{
 const panel=read("components/settings/ModuleSettingsPanel.tsx");
 assert.match(panel,/s\.type==="CHOICE"/);assert.match(panel,/s\.type==="TEXT"/);assert.match(panel,/codeRule\(s\)/);
 assert.doesNotMatch(panel,/\/\^\[A-Z\]\[A-Z0-9_\]\+\$\/\.test/,"the code rule is no longer fixed in the screen");
 for(const lang of ["en","fr"])for(const key of ["badText","badChoice","empty","ownCodes"])assert.match(panel,new RegExp(key+":"),lang+" "+key);
});
test("the settings area reads one setting of a module's settings list by its key, and lists every statistics setting with help in both languages",async()=>{
 const {valueAt}=await import("../apps/web/lib/m29/facility-settings.ts");
 const answer={canEdit:false,settings:[{key:"export_ttl_hours",value:24},{key:"stat_census_method",value:"MIDNIGHT"},{key:"stat_district",value:""}]};
 assert.equal(valueAt(answer,"settings.key=stat_census_method.value"),"MIDNIGHT");
 assert.equal(valueAt(answer,"settings.key=stat_district.value"),"");
 assert.equal(valueAt(answer,"settings.key=stat_region.value"),undefined,"a setting the service does not send is not invented");
 assert.equal(valueAt({a:{b:3}},"a.b"),3);
 const all=JSON.parse(readFileSync(new URL("../apps/web/lib/m29/facility-settings.json",import.meta.url),"utf8"));
 const keys=["stat_rma_due_day","stat_mape_due_weekday","stat_daily_due_hour","stat_paper_register_wards","stat_facility_code","stat_facility_name_on_reports","stat_district",
  "stat_region","stat_dhis2_org_unit","stat_dhis2_dataset_rma","stat_preparer_title","stat_approver_title","stat_submitter_title","stat_surveillance_focal_person","stat_census_method"];
 for(const key of keys){
  const s=all.find(x=>x.key===key);assert.ok(s,key);
  assert.equal(s.ownerService,"analytics-core");assert.equal(s.permission,"m28:source_manage");assert.equal(s.web.read,"/api/analytics/proxy/facility-settings");
  assert.equal(s.web.valuePath,"settings.key="+key+".value");
  for(const f of ["labelEn","labelFr","helpEn","helpFr"])assert.ok(s[f]?.trim(),key+" "+f);
  assert.ok(["INTEGER","CODES","TEXT","CHOICE"].includes(s.type),key);
 }
 assert.match(read("components/m29/SettingsRegister.tsx"),/s\.helpFr:s\.helpEn/);
});

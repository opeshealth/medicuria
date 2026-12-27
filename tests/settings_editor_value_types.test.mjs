// The shared module settings editor (ModuleSettingsPanel) shows every value type a service's facility-settings API sends:
// whole numbers, pick lists with the service's own code rule, free text with a length and character rule, and a choice of options.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {checkedPayers,checkedValue,codeRule,parseCodes,parseWholeNumbers,payerProblem,showCodes,showPayers,showWholeNumbers} from "../apps/web/lib/settings/client.ts";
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
 const prefix=setting({type:"TEXT",min:2,max:6,pattern:"^[A-Z]{2,6}$"});
 assert.equal(checkedValue(prefix," PPH "),"PPH","the staff ID prefix is trimmed");
 for(const bad of ["","P","pph","PPHTOOLONG"])assert.equal(checkedValue(prefix,bad),null,"a required text with a minimum refuses "+JSON.stringify(bad));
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
 const {valueAt}=await import("../apps/web/lib/facility-configuration/facility-settings.ts");
 const answer={canEdit:false,settings:[{key:"export_ttl_hours",value:24},{key:"stat_census_method",value:"MIDNIGHT"},{key:"stat_district",value:""}]};
 assert.equal(valueAt(answer,"settings.key=stat_census_method.value"),"MIDNIGHT");
 assert.equal(valueAt(answer,"settings.key=stat_district.value"),"");
 assert.equal(valueAt(answer,"settings.key=stat_region.value"),undefined,"a setting the service does not send is not invented");
 assert.equal(valueAt({a:{b:3}},"a.b"),3);
 const all=JSON.parse(readFileSync(new URL("../apps/web/lib/facility-configuration/facility-settings.json",import.meta.url),"utf8"));
 const keys=["stat_rma_due_day","stat_mape_due_weekday","stat_daily_due_hour","stat_paper_register_wards","stat_facility_code","stat_facility_name_on_reports","stat_district",
  "stat_region","stat_dhis2_org_unit","stat_dhis2_dataset_rma","stat_preparer_title","stat_approver_title","stat_submitter_title","stat_surveillance_focal_person","stat_census_method"];
 for(const key of keys){
  const s=all.find(x=>x.key===key);assert.ok(s,key);
  assert.equal(s.ownerService,"analytics-core");assert.equal(s.permission,"m28:source_manage");assert.equal(s.web.read,"/api/analytics/proxy/facility-settings");
  assert.equal(s.web.valuePath,"settings.key="+key+".value");
  for(const f of ["labelEn","labelFr","helpEn","helpFr"])assert.ok(s[f]?.trim(),key+" "+f);
  assert.ok(["INTEGER","CODES","TEXT","CHOICE"].includes(s.type),key);
 }
 assert.match(read("components/facility-configuration/SettingsRegister.tsx"),/s\.helpFr:s\.helpEn/);
});
// 25 December 2026: a rule that applies at once was announced as "Sent for approval", and a choice was shown and typed as its code.
test("a setting saved at once is never announced as waiting for a second person",()=>{
 const all=JSON.parse(readFileSync(new URL("../apps/web/lib/facility-configuration/facility-settings.json",import.meta.url),"utf8"));
 const rules=all.filter(s=>s.web.write?.path==="/api/hospital-settings/proxy/workflow-rules"&&s.clinical);
 assert.ok(rules.length>20);for(const s of rules){assert.equal(s.web.write.secondPerson,false,s.key);
  // A rule that asks for a second person is switched off by two people (V1590): the service says for each one whether the change would wait.
  const key=s.web.write.fixed.key;assert.equal(s.web.write.secondPersonFrom,/(second_person|second_check|second_reader|second_review_required)$/.test(key)?key.replaceAll(".","_")+"_waits":undefined,s.key);}
 // The ward settings wait for another person while the rule ward.limits_second_person is on: the bed service says so in its answer.
 const forms=readFileSync(new URL("../registers/facility-settings-forms.json",import.meta.url),"utf8").replace(/\r\n/g,"\n");
 assert.match(forms,/"path": "\/api\/beds\/proxy\/ward-observation-settings",\n    "command": true,\n    "secondPersonFrom": "secondPerson",/);
 const page=read("components/facility-configuration/SettingsRegister.tsx");
 assert.match(page,/stated\?how\?\.secondPerson===true/);assert.match(page,/s\.clinical&&secondPerson&&<Badge/);
});
test("a choice is shown and chosen in plain words, also when the service sends the list as the rule of a text",()=>{
 const panel=read("components/settings/ModuleSettingsPanel.tsx");
 const from=panel.indexOf("export function choicesOf"),body=panel.slice(from,panel.indexOf("\n}",from)+2).replace("export function choicesOf(s:Setting):string[]","function choicesOf(s)");
 const choicesOf=new Function(body+";return choicesOf;")();
 assert.deepEqual(choicesOf(setting({type:"TEXT",min:2,max:24,pattern:"^MEDICAL_DIRECTOR|HR|EITHER$"})),["MEDICAL_DIRECTOR","HR","EITHER"]);
 assert.deepEqual(choicesOf(setting({type:"CHOICE",options:["ALL","OWN"]})),["ALL","OWN"]);
 for(const pattern of ["^[0-9]{2,10}$","^[A-Z]{2,6}$","^ANY|(JPEG|PNG)(,(JPEG|PNG)){0,7}$",undefined])assert.deepEqual(choicesOf(setting({type:"TEXT",min:2,pattern})),[],String(pattern));
 for(const code of ["MEDICAL_DIRECTOR","HR","EITHER","DIRECTOR","REVIEWER","EN","FR","BOTH","ALL_STAFF","ED","WRD","THR","EMERGENCY_TEAM","EXACT_TIME","MIDNIGHT"])assert.match(panel,new RegExp("[ ,{]"+code+":\\{en:\"[^\"]+\",fr:\"[^\"]+\"\\}"),code);
});
test("a list of whole numbers (the billing age bands) is 1 to maxEntries increasing numbers within the range",()=>{
 const days=setting({type:"WHOLE_NUMBERS",min:1,max:3650,maxEntries:6});
 assert.deepEqual(parseWholeNumbers(days,"30, 60, 90"),[30,60,90]);
 assert.deepEqual(parseWholeNumbers(days," 7 "),[7]);
 assert.deepEqual(parseWholeNumbers(days,"1,2,3,4,5,3650"),[1,2,3,4,5,3650]);
 for(const bad of ["","60, 30","30, 30","0, 30","30, 3651","1,2,3,4,5,6,7","30.5","-30","thirty"])assert.equal(parseWholeNumbers(days,bad),null,bad);
 assert.equal(parseWholeNumbers(setting({type:"WHOLE_NUMBERS",min:1,max:10}),"1,2,3,4,5,6,7"),null,"six at most when the service does not say");
 assert.equal(showWholeNumbers([30,60,90]),"30, 60, 90");
 assert.deepEqual(parseWholeNumbers(days,showWholeNumbers([30,60,90])),[30,60,90],"what is shown reads back the same");
});
test("a payer to category mapping refuses repeated payers, bad or reserved category codes, and may be emptied",()=>{
 const map=setting({type:"PAYER_CATEGORIES",min:0,max:80,reserved:["CREDIT","EXEMPTION","SELF_PAY","THIRD_PARTY_UNMAPPED","UNPAID"]});
 assert.deepEqual(checkedPayers(map,[{payer:" SYN-PAYER-A ",category:"INSURANCE"},{payer:"SYN-PAYER-B",category:"STAFF_SCHEME"}]),
  [{payer:"SYN-PAYER-A",category:"INSURANCE"},{payer:"SYN-PAYER-B",category:"STAFF_SCHEME"}]);
 assert.deepEqual(checkedPayers(map,[]),[],"no entry: every payer is shown as not mapped");
 assert.equal(payerProblem([{payer:"A",category:"I"}],0),"category","two characters at least");
 for(const [list,i,why] of [[[{payer:"",category:"INSURANCE"}],0,"payer"],[[{payer:"A|B",category:"INSURANCE"}],0,"payer"],[[{payer:"x".repeat(121),category:"INSURANCE"}],0,"payer"],
   [[{payer:"A",category:"INSURANCE"},{payer:" A",category:"PUBLIC"}],1,"payer"],[[{payer:"A",category:"not a code"}],0,"category"],[[{payer:"A",category:"UNPAID"}],0,"category"]]){
  assert.equal(payerProblem(list,i,map.reserved),why,JSON.stringify(list));
  assert.equal(checkedPayers(map,list),null,JSON.stringify(list));
 }
 assert.equal(checkedPayers({...map,max:1},[{payer:"A",category:"AB"},{payer:"B",category:"AB"}]),null,"no more lines than the service allows");
 assert.equal(showPayers([{payer:"SYN-PAYER-A",category:"INSURANCE"}]),"SYN-PAYER-A → INSURANCE");
});
test("the editor renders the whole-number list and the payer mapping in both languages",()=>{
 const panel=read("components/settings/ModuleSettingsPanel.tsx");
 assert.match(panel,/s\.type==="WHOLE_NUMBERS"/);assert.match(panel,/s\.type==="PAYER_CATEGORIES"/);
 assert.match(panel,/parseWholeNumbers\(s,number\)/);assert.match(panel,/checkedPayers\(s,pairs\)/);assert.match(panel,/payerProblem\(pairs,i,reserved\)/);
 for(const lang of ["en","fr"])for(const key of ["numbersRule","badNumbers","payersRule","payer","category","badPayer","badCategory"])assert.match(panel,new RegExp(key+":"),lang+" "+key);
});

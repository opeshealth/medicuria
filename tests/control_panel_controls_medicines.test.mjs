// The rules of the pharmacy, of giving medicines, of prescribing, of the image archive, of the blood bank and of the specialties have a real control on the
// settings page. Each body is compared with what its service accepts; the Java validator is named beside each check, which repeats its rules.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as m from "../apps/web/lib/facility-configuration/medicine-settings.ts";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json")),forms="apps/web/components/facility-configuration/control-panel/forms/";
const index=read(forms+"index.ts"),JAVA="services/clinical-core/src/main/java/org/medicuria/";
const EVIDENCE="Medicines committee 12 December 2026";

test("every setting of these modules that is not chosen at installation has a control here",()=>{
 const mine=all.filter(s=>["M08","M09","M10","M11","M12","M13","M15","M17"].includes(s.module)&&s.state!=="installation");
 assert.ok(mine.length>24);
 for(const s of mine)assert.ok(s.web.write||s.web.module||index.includes(`"${s.key}":`),s.key);
 for(const key of Object.keys(m.PHARMACY_RULES)){assert.ok(all.some(s=>s.key===key),key);assert.match(index,new RegExp(`"${key.replaceAll(".","\\.")}":PharmacyRule`));}
});
test("no form asks a person to type raw JSON",()=>{
 for(const f of ["PharmacyRule","PharmacyLists","ImageArchive","DoseRules","PrescribingRules","BloodRules","SpecialtyProgrammes","governed"])assert.doesNotMatch(read(forms+f+".tsx"),/JSON\.parse|GovernedConfigPanel|MedicationSettings/,f);
});

// ConfigService.validate (pharmacy-core), kind DISPENSING.
const pharmacyAccepts=({key,body,sourceCitation})=>{
 const only=k=>Object.keys(body).length===1&&k in body,codes=body.codes??[];
 const choice={SECOND_CHECK_SCOPE:["CONTROLLED","ALL"],SUBSTITUTION_SECOND_PERSON:["NOT_APPROVED_SUBSTITUTE","ALWAYS","NEVER"],RECIPIENT_NAME_REQUIRED:["CONTROLLED","ALWAYS","NEVER"],RETURN_DEFAULT:["DESTROY","BACK_TO_STOCK"]}[key];
 if(sourceCitation.length<3||sourceCitation.length>400)return false;
 if(["COUNSELLING_BLOCKS_HANDOVER","PARTIAL_REASON_REQUIRED","MEDICINES_WAIT_FOR_PAYMENT","TECHNICIAN_MAY_DISPENSE","COUNTER_SALE_ON","COUNTER_SALE_MARK_SECOND_PERSON","COUNTER_SALE_PAY_FIRST","COUNTER_SALE_NAME_REQUIRED","COUNTER_SALE_RETURNS_ON","OPENING_STOCK_SAME_LINE_ONCE"].includes(key))return only("required")&&typeof body.required==="boolean";
 if(key==="MEDICINE_EXPIRY_WARNING_DAYS")return only("days")&&Number.isInteger(body.days)&&body.days>=1&&body.days<=730;
 if(key==="OPENING_STOCK_EXPIRED_ALLOWED")return only("required")&&typeof body.required==="boolean";
 // CounterSaleService.settingFits and Jobs.pick: jobs of the catalogue, each once; none only where ConfigService.emptyFits says so.
 if(key==="COUNTER_SALE_RETURN_DAYS")return only("count")&&Number.isInteger(body.count)&&body.count>=1&&body.count<=365;
 if(key==="COUNTER_SALE_MAX_QUANTITY")return only("count")&&Number.isInteger(body.count)&&body.count>=1&&body.count<=1000;
 if(key==="COUNTER_SALE_EXPIRY_HOURS")return only("count")&&Number.isInteger(body.count)&&body.count>=1&&body.count<=720;
 if(["COUNTER_SALE_SELLERS","COUNTER_SALE_MARKERS","COUNTER_SALE_RETURNERS"].includes(key)||key.startsWith("SECOND_PERSON_JOBS_"))return only("codes")&&(codes.length>=1||key==="COUNTER_SALE_RETURNERS"||key.startsWith("SECOND_PERSON_JOBS_"))&&codes.length<=64&&new Set(codes).size===codes.length&&codes.every(c=>/^JOB_[A-Z0-9_]{1,36}$/.test(c));
 // MedicineOpeningService.settingFits.
 if(key==="OPENING_STOCK_MAX_ROWS")return only("count")&&Number.isInteger(body.count)&&body.count>=1&&body.count<=20000;
 if(key==="OPENING_STOCK_MAX_KB")return only("count")&&Number.isInteger(body.count)&&body.count>=64&&body.count<=8192;
 if(key==="OPENING_STOCK_APPROVERS")return only("codes")&&codes.length>=1&&new Set(codes).size===codes.length&&codes.every(c=>["HEAD_PHARMACIST","PHARMACIST","HOSPITAL_DIRECTOR","ADMINISTRATOR"].includes(c));
 if(key==="PRESCRIPTION_GROUP_MINUTES")return only("minutes")&&Number.isInteger(body.minutes)&&body.minutes>=0&&body.minutes<=1440;
 if(!only("codes")||codes.length<1||codes.length>64||!codes.every(c=>/^[A-Z0-9_.-]{1,40}$/.test(c)))return false;
 if(choice)return codes.length===1&&choice.includes(codes[0]);
 if(key==="COUNSELLING_REQUIRED_FOR")return codes.every(c=>["NEW_MEDICINE","CONTROLLED"].includes(c))||codes.length===1&&codes[0]==="NONE";
 return ["PARTIAL_REASONS","NOT_SUPPLIED_REASONS","QUARANTINE_PLACES"].includes(key);
};
test("each pharmacy rule sends the one value its service takes, under a key the service knows",()=>{
 const dir="services/pharmacy-core/src/main/java/org/medicuria/pharmacy/",java=["ConfigService","CounterSaleService","MedicineOpeningService"].map(f=>read(dir+f+".java")).join("\n"),second=read(dir+"SecondPersonService.java");
 for(const [setting,rule] of Object.entries(m.PHARMACY_RULES)){
  // The five picks are the prefix and the name of the rule (SecondPersonService).
  const step=rule.key.startsWith("SECOND_PERSON_JOBS_")?rule.key.slice(19):"";
  if(step){assert.ok(second.includes('"SECOND_PERSON_JOBS_"')&&new RegExp("\\b"+step+"\\b").test(second),rule.key);assert.deepEqual(rule.standard,[]);assert.ok(rule.empty,"no pick is said in words: "+setting);assert.deepEqual(m.pharmacyProposal(rule,[],EVIDENCE).body.body,{codes:[]},"back to everyone who holds the right");}
  else assert.ok(new RegExp("\\b"+rule.key+"\\b").test(java),rule.key);
  const value=rule.kind==="places"?["SHELF-A.1"]:step||rule.key==="COUNTER_SALE_RETURNERS"?["JOB_PHARMACIST"]:rule.standard,made=m.pharmacyProposal(rule,value,EVIDENCE);
  assert.ok(made.body&&pharmacyAccepts(made.body),setting);
  assert.deepEqual(m.ruleValue(rule,made.body.body),value,setting);
 }
 const rule=k=>m.PHARMACY_RULES["m13."+k];
 assert.deepEqual(m.pharmacyProposal(rule("counselling.requiredFor"),[],EVIDENCE).body.body,{codes:["NONE"]});
 assert.deepEqual(m.ruleValue(rule("counselling.requiredFor"),{codes:["NONE"]}),[]);
 assert.deepEqual(m.pharmacyProposal(rule("queue.prescriptionGroupMinutes"),"90",EVIDENCE).body.body,{minutes:90});
 for(const bad of ["","1441","1.5","-1"])assert.deepEqual(m.pharmacyProposal(rule("queue.prescriptionGroupMinutes"),bad,EVIDENCE),{bad:"value"});
 assert.deepEqual(m.pharmacyProposal(rule("dispensing.partialReasons"),[],EVIDENCE),{bad:"value"});
 // Somebody always sells; who takes a sale back may be left to the jobs that sell.
 assert.deepEqual(m.pharmacyProposal(rule("counterSale.sellers"),[],EVIDENCE),{bad:"value"});
 assert.deepEqual(m.pharmacyProposal(rule("counterSale.returnJobs"),[],EVIDENCE).body.body,{codes:[]});
 assert.deepEqual(m.pharmacyProposal(rule("counterSale.returnDays"),"366",EVIDENCE),{bad:"value"});
 assert.deepEqual(m.pharmacyProposal(rule("dispensing.returnDefault"),"DESTROY"," "),{bad:"source"});
 assert.ok(rule("dispensing.substitutionSecondPerson").weaker.when("NEVER"));
 // Opening stock from Excel: a count inside its own bounds, and at least one leader.
 assert.deepEqual(m.pharmacyProposal(rule("openingStock.maxRows"),"800",EVIDENCE).body.body,{count:800});
 for(const bad of ["","0","20001","1.5"])assert.deepEqual(m.pharmacyProposal(rule("openingStock.maxRows"),bad,EVIDENCE),{bad:"value"});
 assert.deepEqual(m.pharmacyProposal(rule("openingStock.maxFileKb"),"63",EVIDENCE),{bad:"value"});
 assert.deepEqual(m.pharmacyProposal(rule("openingStock.approvers"),[],EVIDENCE),{bad:"value"});
 assert.deepEqual(m.pharmacyProposal(rule("openingStock.approvers"),["HEAD_PHARMACIST","HOSPITAL_DIRECTOR"],EVIDENCE).body.body,{codes:["HEAD_PHARMACIST","HOSPITAL_DIRECTOR"]});
 assert.match(read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/MedicineOpeningService.java"),/LEADER_JOBS=List\.of\("HEAD_PHARMACIST","PHARMACIST","HOSPITAL_DIRECTOR","ADMINISTRATOR"\)/);
});
test("the standard shown while nothing is approved is the one in the register",()=>{
 for(const [key,rule] of Object.entries(m.PHARMACY_RULES))assert.deepEqual([rule.standard].flat(),[all.find(s=>s.key===key).default].flat(),key);
 assert.match(read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/StockService.java"),/settingCodes\(QUARANTINE_PLACES,List\.of\("QUARANTINE"\)\)/);
});
test("words become the short names and references the services keep",()=>{
 assert.equal(m.codeOf("Rupture de stock"),"RUPTURE_DE_STOCK");assert.equal(m.codeOf("Médecin prévenu !"),"MEDECIN_PREVENU");assert.equal(m.codeOf("2 tubes"),"N_2_TUBES");
 assert.equal(m.evidenceOf("Comité du médicament, 12 décembre"),"Comite-du-medicament-12-decembre");assert.equal(m.evidenceFits("abc"),false);
});

// ImagingFacilityConnections.valid and DicomModalityWorklist.stations.
test("the image archive is sent whole, with the scanner names that were read",()=>{
 const content={viewerUrl:"https://viewer.example.org/v",dicomwebUrl:"https://pacs.example.org/dicom-web",patientIdIssuer:"HOSPITAL",launchSeconds:60,sessionSeconds:300,worklistUrl:"https://pacs.example.org/mwl",worklistZone:"Africa/Douala",worklistStationAeTitles:"ROOM1=CT_ONE,ROOM2=US_TWO"};
 const values=Object.fromEntries(Object.entries(content).map(([k,v])=>[k,String(v)])),stations=m.stationsOf(content.worklistStationAeTitles);
 assert.deepEqual(m.archiveProposal({...values,launchSeconds:"90"},stations).body,{kind:"PACS_CONNECTION",key:"default",content:{...content,launchSeconds:90}});
 const java=read(JAVA+"imaging/ImagingFacilityConnections.java");
 for(const k of Object.keys(content))assert.ok(java.includes(`"${k}"`),k);
 for(const [change,bad] of [[{dicomwebUrl:""},"dicomwebUrl"],[{worklistZone:""},"worklistZone"],[{viewerUrl:"http://viewer.example.org"},"viewerUrl"],[{viewerUrl:"https://viewer.example.org/?a=1"},"viewerUrl"],[{launchSeconds:"29"},"launchSeconds"],[{sessionSeconds:"901"},"sessionSeconds"],[{worklistZone:"Douala"},"worklistZone"],[{worklistUrl:"",worklistZone:""},"worklistUrl"]])
  assert.deepEqual(m.archiveProposal({...values,...change},stations),{bad},JSON.stringify(change));
 assert.deepEqual(m.archiveProposal(values,[...stations,{station:"ROOM1",title:"X"}]),{bad:"stations"});
 assert.deepEqual(m.archiveProposal({},[]),{bad:"viewerUrl"});
});

// DoseAdministrationModel.parsePolicy: exactly these keys, and three optional ones.
const POLICY={requiredSafetyInputIds:["m07.allergy_status","medication.active_orders"],identityMethods:["WRISTBAND_SCAN","ASK_NAME"],manualIdentityMethods:["ASK_NAME"],doseUnitSystems:["urn:test:units"],routeSystems:["urn:test:routes"],siteSystems:[],
 checkValidSeconds:300,earlyToleranceSeconds:3600,lateToleranceSeconds:3600,lateEntryAfterSeconds:7200,witnessRequiredFlags:["HIGH_ALERT"],correctionWitnessRequired:true,requiredPrivilegeCodes:["GIVE_MEDICINES"],
 reasonCodes:{OMITTED:["NOT_AVAILABLE"],REFUSED:["PATIENT_REFUSED"],HELD:["DOCTOR_ASKED"],CORRECTION:["WRONG_ENTRY"],LATE:["WARD_BUSY"]},escalationRequiredOutcomes:["REFUSED"],downtimeProcedureRef:null,
 labels:{ASK_NAME:{en:"Ask the name",fr:"Demander le nom"}},administrationSites:[{code:"LEFT_ARM",en:"Left arm",fr:"Bras gauche",uses:["VEIN","INJECTION"]}],bedsideWitnessPin:true};
test("one value of the medicine-giving policy changes alone and everything else goes back as read",()=>{
 const before=structuredClone(POLICY);
 const pin=m.policyProposal(m.policyWith(POLICY,{bedsideWitnessPin:false}),EVIDENCE);
 assert.deepEqual(pin.body,{evidenceRef:"Medicines-committee-12-December-2026",payload:{...before,bedsideWitnessPin:false}});
 const sites=m.sitesBody([...m.doseForm(POLICY).sites,{code:"",en:"Left thigh",fr:"Cuisse gauche",vein:false,injection:true}]);
 assert.deepEqual(m.policyWith(POLICY,{administrationSites:sites}).administrationSites,[...before.administrationSites,{code:"LEFT_THIGH",en:"Left thigh",fr:"Cuisse gauche",uses:["INJECTION"]}]);
 assert.deepEqual(POLICY,before);
 assert.equal(m.sitesBody([{code:"",en:"Hip",fr:"Hanche",vein:false,injection:false}]),null);assert.equal(m.sitesBody([]),null);
 assert.deepEqual(m.policyProposal(POLICY,"no"),{bad:"source"});
});
test("the whole policy opened and sent unchanged is the same policy, with every key the service asks for",()=>{
 assert.deepEqual(m.policyBody(m.doseForm(POLICY)),{body:POLICY});
 const java=read(JAVA+"doseadministration/DoseAdministrationModel.java");
 for(const k of Object.keys(POLICY))assert.ok(java.includes(`"${k}"`),k);
 const f=()=>m.doseForm(POLICY);
 assert.deepEqual(m.policyBody({...f(),minutes:{...f().minutes,checkValidSeconds:"0"}}),{bad:"checkValidSeconds"});
 assert.deepEqual(m.policyBody({...f(),reasons:{...f().reasons,HELD:[]}}),{bad:"reasons.HELD"});
 assert.deepEqual(m.policyBody({...f(),privileges:[]}),{bad:"privileges"});
 assert.deepEqual(m.policyBody({...f(),units:[]}),{bad:"units"});
 assert.ok(m.policyBody(m.doseForm(null)).bad,"an empty form is never sent, and no clinical value is suggested");
});
test("a policy that drops a check says so before it is sent",()=>{
 assert.equal(m.weakerPolicy(POLICY,POLICY).length,0);
 assert.equal(m.weakerPolicy(POLICY,{...POLICY,requiredSafetyInputIds:["m07.allergy_status"],witnessRequiredFlags:[],correctionWitnessRequired:false}).length,3);
});

// MedicationConfig.validate, M30MedicationContent (one package key) and MedicationInteractions.parse.
test("release time, rule package and interactions are sent as the prescribing service takes them",()=>{
 const evidenceRef="Medicines-committee-12-December-2026",a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222";
 assert.deepEqual(m.medicationProposal("M08_RELEASE_POLICY",{minutes:"15"},EVIDENCE).body,{kind:"M08_RELEASE_POLICY",payload:{ticketTtlSeconds:900},evidenceRef});
 for(const minutes of ["0","1441",""])assert.deepEqual(m.medicationProposal("M08_RELEASE_POLICY",{minutes},EVIDENCE),{bad:"minutes"});
 assert.deepEqual(m.medicationProposal("M08_RULE_PACKAGE",{inputs:["m07.allergy_status"],packageKey:"hospital-rules",reasons:["BENEFIT_OUTWEIGHS_RISK"]},EVIDENCE).body.payload,{requiredInputIds:["m07.allergy_status"],rules:[{m30PackageKey:"hospital-rules"}],overrideReasonCodes:["BENEFIT_OUTWEIGHS_RISK"]});
 assert.deepEqual(m.medicationProposal("M08_RULE_PACKAGE",{inputs:[],packageKey:"x"},EVIDENCE),{bad:"inputs"});
 const pairs=[{a:[a],b:[b],severity:"MAJOR",code:"BLEEDING_RISK",action:"OVERRIDE_REQUIRED"}];
 assert.deepEqual(m.medicationProposal("M08_INTERACTION_CONTENT",{pairs,reasons:[]},EVIDENCE).body.payload,{pairs,overrideReasonCodes:[]});
 assert.deepEqual(m.medicationProposal("M08_INTERACTION_CONTENT",{pairs:[],reasons:[]},EVIDENCE),{bad:"pairs"});
 assert.deepEqual(m.medicationProposal("M08_INTERACTION_CONTENT",{pairs:[{...pairs[0],action:"IGNORE"}],reasons:[]},EVIDENCE),{bad:"pairs"});
});

// SpecialtyStore.proposeActivation, proposePathway and addClosureReason (specialty-core).
test("a specialty, a pathway and a reason are sent with the fields their service names",()=>{
 const packs=["CARDIOLOGY"];
 assert.deepEqual(m.specialtyProposal("package",{pack:"CARDIOLOGY",protocol:"Heart protocol 2026"},packs).body,{packageCode:"CARDIOLOGY",protocolRef:"Heart protocol 2026"});
 assert.deepEqual(m.specialtyProposal("pathway",{pathPack:"CARDIOLOGY",pathProtocol:"Heart protocol 2026",pathVersion:"2",pathEn:"Heart failure",pathFr:"Insuffisance cardiaque"},packs).body,
  {packageCode:"CARDIOLOGY",pathwayCode:"HEART_FAILURE",pathwayVersion:2,labelEn:"Heart failure",labelFr:"Insuffisance cardiaque",protocolRef:"Heart protocol 2026"});
 assert.deepEqual(m.specialtyProposal("reason",{reasonEn:"Care completed",reasonFr:"Soins terminés"},packs).body,{code:"CARE_COMPLETED",labelEn:"Care completed",labelFr:"Soins terminés"});
 assert.deepEqual(m.specialtyProposal("package",{pack:"UNKNOWN",protocol:"Heart protocol"},packs),{bad:"pack"});
});

test("the imaging page keeps the scanner names when it saves the connection",()=>{
 const page=read("apps/web/components/imaging/ImagingCommissioning.tsx");
 assert.match(page,/archiveProposal\(values,\(values\.worklistUrl\?\?""\)\.trim\(\)\?stationsOf\(values\.worklistStationAeTitles\):\[\]\)/);
 const values={viewerUrl:"",dicomwebUrl:"",worklistUrl:"https://pacs.example.org/mwl",worklistZone:"Africa/Douala",worklistStationAeTitles:"ROOM1=CT_ONE"};
 assert.equal(m.archiveProposal(values,m.stationsOf(values.worklistStationAeTitles)).body.content.worklistStationAeTitles,"ROOM1=CT_ONE");
});
test("the approver of an interaction list sees every pair, and what would no longer be checked",()=>{
 const pair=(a,b,action)=>({a:[a],b:[b],severity:"MAJOR",code:"BLEEDING_RISK",action});
 const list=m.pairChanges([pair("a1","b1","BLOCK"),pair("a2","b2","BLOCK"),pair("a3","b3","INFORM")],[pair("a4","b4","BLOCK"),pair("a3","b3","INFORM"),pair("a1","b1","INFORM")]);
 assert.deepEqual(list.map(c=>[c.change,c.pair.a[0]]),[["removed","a2"],["changed","a1"],["new","a4"],["same","a3"]]);
 assert.equal(list[1].before.action,"BLOCK");
 for(const x of [undefined,null,{},{pairs:[]}])assert.equal(m.waitingPairs(x),null);
 assert.match(read(JAVA+"medication/MedicationConfig.java"),/CASE WHEN status='DRAFT' OR \(status='ACTIVE' AND config_kind<>'M08_INTERACTION_CONTENT'\)/);
 assert.match(read("apps/web/components/pharmacy/drawn/PharmacyDrawnPages.tsx"),/off=\{cannotApprove\(v\)\}/);assert.match(read("apps/web/components/pharmacy/PharmacyStockPages.tsx"),/off=\{confirm\.approve&&!canRead\(confirm\.v\)\}/);
});
test("a pharmacy rule says whether it is the reader's own proposal, and then no approval is offered",()=>{
 assert.match(read("services/pharmacy-core/src/main/java/org/medicuria/pharmacy/ConfigService.java"),/proposed_by=\? AS proposed_by_me/);
 assert.match(read(forms+"PharmacyRule.tsx"),/mine:r\.proposedByMe===true/);assert.match(read("apps/web/components/pharmacy/PharmacySettings.tsx"),/r\.status==="PROPOSED"&&\(r\.proposedByMe!==true\|\|r\.ownProposalAllowed===true\)&&<div/);
});
test("the proposer and the approver both open these settings; a job with neither right does not",async()=>{
 const {SETTING_RIGHTS,settingRight,whoChanges}=await import("../apps/web/lib/facility-configuration/setting-rights.mjs"),{featureStatuses}=await import("../apps/web/lib/app-shell/module-status.mjs");
 for(const s of all.filter(s=>index.includes(`"${s.key}":`)&&/^M(08|09|12|13|15|17)$/.test(s.module))){
  const right=settingRight(s.permission);assert.ok(right,s.permission);assert.ok(whoChanges(right,"en")&&whoChanges(right,"fr"));
  const [service,,,anyOf]=SETTING_RIGHTS[right],of=permissions=>featureStatuses({[service]:{ok:true,permissions}})["set."+right];
  // Imaging: each of the two rights has a second one for the settings alone.
  assert.equal(anyOf.length,s.permission.startsWith("imaging:")&&s.permission!=="imaging:config-approve"?4:2);for(const one of anyOf)assert.equal(of([one]),"available",one);
  assert.equal(of(["patient:read"]),"role");
 }
});

const longList=n=>Array.from({length:n},(_,i)=>{const id=k=>`${String(i).padStart(8,"0")}-1111-4111-8111-${k.repeat(12)}`;return {a:[id("a")],b:[id("b")],severity:"CONTRAINDICATED",code:("PAIR_"+i).padEnd(64,"X"),action:"OVERRIDE_REQUIRED"};});
test("a list of 5,000 interactions fits everywhere, and its comparison stays quick",()=>{
 const pairs=longList(5000),made=m.medicationProposal("M08_INTERACTION_CONTENT",{pairs,reasons:[]},EVIDENCE),text=JSON.stringify(made.body);
 assert.ok(text.length<m.INTERACTION_LIST_LIMIT,String(text.length));
 // PostgreSQL writes jsonb with a space after each colon and comma: the reader must take that too, and one answer of the web door (2 MiB) must hold it.
 const java=read(JAVA+"medication/MedicationInteractions.java"),[,body,stored]=java.match(/MAX_LIST_BODY=([\d_]+),MAX_LIST_STORED=([\d_]+)/).map(x=>Number(x.replaceAll("_","")));
 assert.equal(body,m.INTERACTION_LIST_LIMIT);assert.ok(JSON.stringify(made.body.payload).replaceAll(/([:,])/g,"$1 ").length<stored);assert.ok(stored<2097152-300000);
 const started=Date.now();
 assert.equal(m.weakerPairs(pairs,pairs.slice(1)),1);assert.equal(m.weakerPairs(pairs,pairs.map((p,i)=>i?p:{...p,action:"INFORM"})),1);assert.equal(m.weakerPairs(pairs,pairs.map(p=>({...p,action:"BLOCK"}))),0);
 assert.deepEqual(m.pairChanges(pairs,pairs.slice(1)).slice(0,2).map(c=>c.change),["removed","same"]);
 assert.ok(Date.now()-started<3000);
 assert.deepEqual(m.medicationProposal("M08_INTERACTION_CONTENT",{pairs:[...pairs,pairs[0]],reasons:[]},EVIDENCE),{bad:"pairs"});
});
test("a list that cannot be read back is refused, and a list in force that cannot be read is said, never passed over",async()=>{
 const config=read(JAVA+"medication/MedicationConfig.java"),handler=read(JAVA+"medication/MedicationHttpHandler.java");
 assert.equal(config.split("requireReadable(c,a,kind,").length,3,"at the proposal and at the approval");
 assert.match(handler,/"config_not_readable"[^;]*->422/);
 assert.match(read(JAVA+"medication/MedicationInteractions.java"),/catch\(SafetyRefused\|ClassCastException\|IllegalArgumentException e\)\{throw new SafetyRefused\("interaction_content_unavailable"\)/);
 const {serverMessage}=await import("../apps/web/lib/clinical/server-message.ts"),{notSentText,sendToPharmacy}=await import("../apps/web/lib/medication/send-to-pharmacy.mjs");
 assert.match(serverMessage("config_not_readable","en"),/cannot read this version back/);assert.match(serverMessage("config_not_readable","fr"),/ne peut pas relire/);
 assert.match(serverMessage("interaction_content_unavailable","en"),/not checked/);assert.match(notSentText("interaction_content_unavailable",false),/not checked/);assert.match(notSentText("interaction_content_unavailable",true),/pas été contrôlées/);
 const asked=[],call=async(method,route)=>{asked.push(route);return route.startsWith("detail/")?{ok:true,data:{status:"DRAFT",version:1,currentRevision:1}}:{ok:false,status:503,error:"interaction_content_unavailable"};};
 assert.deepEqual(await sendToPharmacy(call,"o","c"),{sent:false,reason:"interaction_content_unavailable"});
 assert.ok(!asked.some(r=>r.startsWith("authorize/")),"nothing is signed");
});
test("the author of the rules for giving medicines approves them where the service says so",async()=>{
 const {versionsOf}=await import("../apps/web/lib/clinical/first-day-setup.mjs"),row={policyVersion:2,status:"DRAFT",proposedByMe:true,payload:{}};
 assert.equal(versionsOf({service:"policy"},{items:[row]})[0].mine,true);
 assert.equal(versionsOf({service:"policy"},{items:[{...row,ownProposalAllowed:true}]})[0].mine,false);
 assert.match(read(forms+"DoseRules.tsx"),/mine:x\.proposedByMe&&x\.ownProposalAllowed!==true/);
 assert.match(read(JAVA+"doseadministration/DoseAdministrationJdbc.java"),/o\.put\("ownProposalAllowed",r\.getBoolean\(7\)\)/);
});
test("the form offers no rule that never applies, and an earlier one is not sent again",()=>{
 assert.deepEqual(m.doseForm({...POLICY,escalationRequiredOutcomes:["OMITTED","REFUSED"]}).report,["REFUSED"]);
 assert.doesNotMatch(read(forms+"DoseRules.tsx"),/REPORT[^\n]*OMITTED/);
});
test("the limit for late recording is named after what the service compares: the time given, not the time due",()=>{
 assert.match(read(JAVA+"doseadministration/DoseAdministrationJdbc.java"),/Duration\.between\(in\.occurredAt\(\),now\)\.getSeconds\(\)>p\.lateEntryAfterSeconds\(\)/);
 for(const f of [forms+"DoseRules.tsx","apps/web/lib/clinical/first-day-setup.mjs"]){assert.match(read(f),/Minutes after the dose was given when a reason for recording late is asked/);assert.doesNotMatch(read(f),/after the due time/);}
});
test("a correction its reader may not countersign has no button and says who can do it",()=>{
 const src=read("apps/web/components/records/connections-21.ts");
 assert.match(src,/k\.mayCountersign===false\?\{stepsOf:"OTHER_PERSON",waits:b\("[^"]+","[^"]+"\)\}/);
 assert.match(read("apps/web/components/support-clinics/register/Workspace.tsx"),/a\.from\.includes\(row\.stepsOf\?\?row\.state\)/);
});

// Every setting of patients, appointments, triage, wards, measurements and allergies has a real control on the settings page, and what it sends is what
// its service accepts. The Java validator is named beside each check and, where it can be, read here, so that a change on one side fails.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {presentInput,proposal} from "../apps/web/lib/facility-configuration/facility-settings.ts";
import {SETTING_RIGHTS,settingRight} from "../apps/web/lib/facility-configuration/setting-rights.mjs";
import {choicesIn} from "../apps/web/lib/facility-configuration/setting-choices.ts";
import {fieldControl,ownField} from "../apps/web/lib/facility-configuration/setting-view.ts";
import {RECEPTION,STANDARD_INPUTS,codeOf,evidenceOf,fieldOf,linesOf,proofBody,receptionBody,receptionOk,rowsFrom,safetyForm,safetyPayload} from "../apps/web/lib/facility-configuration/patient-forms.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const J="services/clinical-core/src/main/java/org/medicuria/";
const FORMS="apps/web/components/facility-configuration/control-panel/forms/";
const all=JSON.parse(read("apps/web/lib/facility-configuration/facility-settings.json"));
const settings=(Array.isArray(all)?all:all.settings).filter(s=>["M01","M02","M03","M04","M06","M07"].includes(s.module)&&s.state!=="installation");
const index=read(FORMS+"index.ts"),formOf=key=>new RegExp('"'+key.replaceAll(".","\\.")+'":(\\w+)').exec(index)?.[1];
const handler=read(J+"registration/PatientRegistryHttpHandler.java");
const COMMAND="11111111-1111-4111-8111-111111111111";

test("every setting has a control on the page or its own dialog, and never typed JSON",()=>{
 assert.ok(settings.length>46);
 for(const s of settings){
  assert.ok(s.web?.write||s.web?.module||formOf(s.key),s.key+" has no control");
  for(const f of s.web?.write?.fields??[])assert.ok(f.type!=="json"||f.rows,s.key+": "+f.name);
 }
});
test("a form named in the index exists",()=>{
 for(const s of settings){const name=formOf(s.key);if(!name)continue;
  const from=new RegExp("import \\{[^}]*\\b"+name+"\\b[^}]*\\} from \"\\./(\\w+)\"").exec(index)?.[1];
  assert.ok(from&&existsSync(new URL("../"+FORMS+from+".tsx",import.meta.url)),name);
  assert.match(read(FORMS+from+".tsx"),new RegExp("export (?:function|const) "+name+"\\b"));}
});

// IdentityProofSettings.checked and the body list of PatientRegistryHttpHandler ("identity-proof-settings").
const PROOF={version:4,changedAt:"2026-12-20T08:00:00Z",verifiedDays:90,provisionalDays:7,presentMinutes:10,intakeMinutes:30,verifiedPurposes:"BOOK,ARRIVAL",evidenceKinds:"DEMOGRAPHICS,DOCUMENT",documentTypes:"NATIONAL_ID|National ID card|Carte nationale d’identité",registrarMayProve:true};
const WHOLE=["verifiedDays","provisionalDays","presentMinutes","intakeMinutes","verifiedPurposes","evidenceKinds","documentTypes","registrarMayProve"];
const whole=change=>({commandId:COMMAND,expectedVersion:4,...Object.fromEntries(WHOLE.map(k=>[k,PROOF[k]])),...change,reasonCode:"CORRECTION"});
test("one identity proof value is saved with the seven others as they were read",()=>{
 const changes={verifiedDays:["60",60],provisionalDays:["5",5],presentMinutes:["15",15],intakeMinutes:["45",45],verifiedPurposes:["","" ],evidenceKinds:["MRN","MRN"],registrarMayProve:[false,false]};
 for(const [name,[typed,sent]] of Object.entries(changes)){
  const s=settings.find(x=>x.key==="m01.identityProof."+name);
  assert.deepEqual(proposal(s.web.write,{[name]:typed,reasonCode:"CORRECTION"},COMMAND,PROOF),{body:whole({[name]:sent})},name);
  assert.equal(ownField(s).name,name);
  assert.equal(s.web.write.secondPerson,false);
  for(const field of Object.keys(whole({})))assert.ok(handler.includes('"'+field+'"'),field);
 }
 const kind=name=>fieldControl(ownField(settings.find(x=>x.key==="m01.identityProof."+name)),{},(f,c)=>c).kind;
 assert.deepEqual([kind("verifiedDays"),kind("registrarMayProve"),kind("evidenceKinds"),kind("verifiedPurposes")],["number","switch","checks","checks"]);
 const days=settings.find(x=>x.key==="m01.identityProof.verifiedDays").web.write;
 assert.deepEqual(proposal(days,{verifiedDays:"366",reasonCode:"CORRECTION"},COMMAND,PROOF),{bad:"verifiedDays"});
 assert.deepEqual(proposal(settings.find(x=>x.key==="m01.identityProof.evidenceKinds").web.write,{evidenceKinds:"",reasonCode:"CORRECTION"},COMMAND,PROOF),{bad:"evidenceKinds"});
});
test("the list of documents is saved the same way, and never when a value in force is missing",()=>{
 const made=linesOf([...rowsFrom(PROOF.documentTypes),{code:"",en:"Voter’s card",fr:"Carte d’électeur",fresh:true}],"code");
 assert.deepEqual(made,{lines:PROOF.documentTypes+"\nVOTER_S_CARD|Voter’s card|Carte d’électeur"});
 assert.deepEqual(proofBody(PROOF,"documentTypes",made.lines,"CORRECTION",COMMAND),whole({documentTypes:made.lines}));
 assert.equal(proofBody({...PROOF,intakeMinutes:undefined},"documentTypes",made.lines,"CORRECTION",COMMAND),null);
});

// ReceptionSettings.withDefaults, checked, checkedList, checkedPlan and ScreenOption: a value left out keeps the one in force.
const DIALOGS=["pointBlocks","pointFloors","pointDepartments","dayPlan"];
const reception=settings.filter(s=>s.writeApi==="POST /api/v1/clinical/patients/reception-settings"),of=name=>reception.find(s=>fieldOf(s.key)===name);
const RECEPTION_READ={version:7,settings:reception.map(s=>({key:s.key,value:Array.isArray(s.default)?rowsFrom(s.default.join("\n")):String(s.default??"")}))};
const java=read(J+"registration/ReceptionSettings.java");
test("a simple reception value is a control in its row, with words; only the lists keep a dialog",()=>{
 assert.equal(reception.length,28);
 assert.deepEqual(reception.filter(s=>formOf(s.key)).map(s=>fieldOf(s.key)).sort(),[...DIALOGS].sort());
 assert.deepEqual(Object.keys(RECEPTION).sort(),[...DIALOGS].sort());
 for(const s of reception){
  const name=fieldOf(s.key);
  assert.ok(handler.includes('"'+name+'"'),s.key);assert.equal(s.permission,"patient:identity-settings",s.key);
  if(DIALOGS.includes(name)){assert.equal(s.web.write,undefined);assert.ok(receptionOk(name,Array.isArray(s.default)?s.default.join("\n"):String(s.default??"")),s.key);continue;}
  const f=ownField(s),kind=fieldControl(f,{},(x,c)=>c).kind;
  assert.equal(f.name,name);assert.ok(["switch","select","number","text"].includes(kind),s.key+": "+kind);assert.equal(s.web.write.secondPerson,false,s.key);
  for(const o of f.options??[]){const w=f.optionLabels[o];assert.ok(w?.[0]&&w[1],s.key+": "+o+" has no words");assert.ok(java.includes('"'+o+'"')||java.includes(o)||name==="patientNumberDigits",s.key+": "+o);}
  assert.equal(presentInput(s.web,RECEPTION_READ)[name],String(s.default),s.key+" is read");
 }
 assert.deepEqual(["unsavedChangesWarning","noAnswerButton","patientSearchesPerMinute","patientNumberPrefix"].map(n=>fieldControl(ownField(of(n)),{},(x,c)=>c).kind),["switch","select","number","text"]);
});
test("a reception change carries the version, the reason and only its own value",()=>{
 const send=(name,value)=>proposal(of(name).web.write,{[name]:value,reasonCode:"CORRECTION"},COMMAND,RECEPTION_READ),body=(name,value)=>({commandId:COMMAND,expectedVersion:7,[name]:value,reasonCode:"CORRECTION"});
 for(const [name,value] of Object.entries({panelVisitType:"SHOWN",unsavedChangesWarning:"ON",patientNumberDigits:"8",patientNumberPrefix:"PPH",patientSearchesPerMinute:"200",displayLocaleFr:"fr-FR",appointmentPreparationEn:"Come early."}))assert.deepEqual(send(name,value),{body:body(name,value)},name);
 for(const [name,value] of Object.entries({panelVisitType:"MAYBE",patientSearchesPerMinute:"29",patientNumberPrefix:"TOOLONG",appointmentPreparationEn:""}))assert.deepEqual(send(name,value),{bad:name},name);
 assert.deepEqual(receptionBody(RECEPTION_READ,"m01.reception.pointBlocks","B|Block B|Bloc B","CORRECTION",COMMAND),body("pointBlocks","B|Block B|Bloc B"));
 for(const [name,value] of [["defaultTaskWard",""],["defaultTaskWard",COMMAND],["defaultTaskKind","WARD_ROUND"],["recordsOfficeRole",""]])assert.deepEqual(send(name,value),{body:body(name,value)},name+": "+value);
 assert.equal(receptionBody(RECEPTION_READ,"m01.reception.pointBlocks","B|Block B","CORRECTION",COMMAND),null);
 assert.equal(receptionBody({settings:RECEPTION_READ.settings},"m01.reception.pointBlocks","B|Block B|Bloc B","CORRECTION",COMMAND),null);
 for(const name of ["pointBlocks","pointFloors","pointDepartments","defaultRegistrationLanguage"])assert.ok(java.includes(name+"!=null?"+name+":base."+name+"()"),name+" left out keeps the value in force");
});
test("a ward, a kind of task and a message role are chosen from the list of their own service",()=>{
 const from=name=>{const f=ownField(of(name));assert.equal(fieldControl(f,{},(x,c)=>c).kind,"select");assert.ok(f.choicesFrom.emptyEn&&f.choicesFrom.emptyFr,name);return f.choicesFrom;},word=c=>"<"+c+">";
 assert.deepEqual(choicesIn({wards:[{wardId:"w1",ward:"Surgery",name:"Surgery"},{wardId:"w2",ward:"A2",name:"Maternity"},{wardId:"w1",ward:"Again"},{ward:"No id"},null]},from("defaultTaskWard"),"fr",word),[{value:"w1",label:"Surgery"},{value:"w2",label:"A2 · Maternity"}]);
 const kind={status:"ACTIVE",critical:false,requiresVerification:false};
 assert.deepEqual(choicesIn({policies:[{...kind,categoryCode:"A"},{categoryCode:"B",status:"ACTIVE"},{...kind,categoryCode:"C",critical:true},{...kind,categoryCode:"D",requiresVerification:true},{...kind,categoryCode:"E",status:"DRAFT"}]},from("defaultTaskKind"),"en",word),[{value:"A",label:"<A>"},{value:"B",label:"<B>"}]);
 assert.deepEqual(choicesIn([{roleKey:"RECORDS_OFFICE"}],from("recordsOfficeRole"),"en",word),[{value:"RECORDS_OFFICE",label:"<RECORDS_OFFICE>"}]);
 for(const answer of [null,{},"x",{wards:"x"}])assert.equal(choicesIn(answer,from("defaultTaskWard"),"en",word),null);
 // Read, refused, failed, offline and empty are told apart, in both languages.
 const hook=read("apps/web/components/facility-configuration/row-choices.tsx");
 for(const state of ["loading","denied","failed","offline","empty"])assert.equal(hook.match(new RegExp("\\b"+state+":\"","g"))?.length,2,state);
});
test("the prefix is typed in capitals and refused in words",()=>{
 const f=ownField(of("patientNumberPrefix")),write=of("patientNumberPrefix").web.write;
 assert.ok(f.upper&&f.shapeEn&&f.shapeFr);assert.ok(java.includes('"'+f.shape+'"'));
 for(const typed of ["S-H","ÉTÉ","S H","sph"])assert.deepEqual(proposal(write,{patientNumberPrefix:typed,reasonCode:"CORRECTION"},COMMAND,RECEPTION_READ),{bad:"patientNumberPrefix"},typed);
 assert.match(read("apps/web/components/facility-configuration/SettingControl.tsx"),/inline\.need\?\?t\.valueNeed/);
});
test("the rights of these settings are known, and an approver opens the dialog too",()=>{
 for(const s of settings.filter(x=>x.web.write||formOf(x.key))){if(s.web.module)continue;assert.ok(settingRight(s.permission),s.key+": "+s.permission);}
 for(const [right,decide] of Object.entries({"triage:policy_propose":"triage:policy_review","observation:policy_propose":"observation:policy_review","safety:config:propose":"safety:config:approve","patient:attribute-code-propose":"patient:attribute-code-decide"}))assert.deepEqual(SETTING_RIGHTS[right][3],[right,decide]);
});
test("the reason for a patient document code is chosen in words",()=>{
 const page=read("apps/web/components/registry/PatientAttributes.tsx");
 assert.match(page,/<select id="gv-reason"/);assert.doesNotMatch(page,/<Text id="gv-reason"/);
});
test("a list says which entry is not right",()=>{
 assert.deepEqual(linesOf([{code:"A",en:"Block A",fr:""}],"name"),{bad:1});
 assert.deepEqual(linesOf([{code:"A",en:"A",fr:"A"},{code:"",en:"A",fr:"A",fresh:true}],"name"),{bad:2});
 assert.deepEqual(linesOf([{code:"A",en:"A|B",fr:"A"}],"name"),{bad:1});
 assert.deepEqual(linesOf([],"name"),{bad:0});
 assert.deepEqual(linesOf([{code:"25:00",en:"Open",fr:"Ouvrir",fresh:true}],"time"),{bad:1});
 assert.deepEqual(linesOf([{code:"07:00",en:"Open",fr:"Ouvrir",fresh:true}],"time"),{lines:"07:00|Open|Ouvrir"});
});

// SafetyGovernedConfig.validate.
test("each allergy safety rule is built from ordinary fields as its service takes it",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/safety/SafetyGovernedConfig.java"),f=safetyForm({});
 assert.deepEqual(safetyPayload("SAFETY_INPUT_REGISTRY",f),{inputs:STANDARD_INPUTS});
 assert.equal(safetyPayload("SAFETY_INPUT_REGISTRY",{...f,inputs:[{...STANDARD_INPUTS[0],affectsDecisions:[]}]}),null);
 assert.deepEqual(safetyPayload("SAFETY_FRESHNESS_RULES",{...f,rules:[{ruleRef:"",name:"Allergy check",minutes:"90"}]}),{rules:[{ruleRef:"ALLERGY_CHECK",maxAgeSeconds:5400}]});
 assert.equal(safetyPayload("SAFETY_FRESHNESS_RULES",{...f,rules:[{ruleRef:"",name:"Allergy check",minutes:""}]}),null);
 assert.deepEqual(safetyPayload("M07_TERMINOLOGY_BINDINGS",{...f,substance:"http://snomed.info/sct\n",manifestation:"",uncoded:false}),{substanceSystems:["http://snomed.info/sct"],manifestationSystems:[],allowUncodedSubstance:false});
 assert.equal(safetyPayload("M07_TERMINOLOGY_BINDINGS",{...f,substance:"*"}),null);
 const feed={includeTypes:["allergy"],includeClinicalStatuses:["active"],includeVerificationStatuses:["confirmed"]};
 assert.deepEqual(safetyPayload("M07_FEED_POLICY",{...f,...feed}),{consumer:"M26",...feed});
 assert.equal(safetyPayload("M07_FEED_POLICY",f),null);
 const map={system:"http://snomed.info/sct",code:"91935009",feedCode:"peanut"};
 assert.deepEqual(safetyPayload("M07_FEED_CODE_MAP",{...f,mappings:[map]}),{consumer:"M26",mappings:[{...map,feedCode:"PEANUT"}]});
 assert.equal(safetyPayload("M07_FEED_CODE_MAP",{...f,mappings:[map,map]}),null);
 for(const word of ["SAFETY_INPUT_REGISTRY","SAFETY_FRESHNESS_RULES","M07_TERMINOLOGY_BINDINGS","M07_FEED_POLICY","M07_FEED_CODE_MAP","freshnessRuleRef","maxAgeSeconds","allowUncodedSubstance","includeVerificationStatuses","feedCode"])assert.ok(java.includes(word),word);
 assert.equal(evidenceOf("Procédure pharmacie 12-2026"),"Procedure-pharmacie-12-2026");
 assert.equal(evidenceOf("abc"),null);
});
test("a rule in force opens in the form and is sent back unchanged",()=>{
 const rules={SAFETY_FRESHNESS_RULES:{rules:[{ruleRef:"allergy.check",maxAgeSeconds:100}]},M07_FEED_CODE_MAP:{consumer:"M26",mappings:[{system:"urn:x",code:"a",feedCode:"MILK"}]}};
 for(const [kind,payload] of Object.entries(rules))assert.deepEqual(safetyPayload(kind,safetyForm(rules)),payload);
});
test("a rule waiting for a second person is not offered to its author, and a code is never typed for a new name",()=>{
 assert.match(read(FORMS+"AllergySafety.tsx"),/v\.proposedByMe\?<p>/);
 assert.equal(codeOf("Carte d’électeur"),"CARTE_D_ELECTEUR");
});
// SchedulingStore.setStaffResource and WardTaskRules: the names in the request.
test("the staff link carries the names its service reads, and the panel has one set of task rules",()=>{
 assert.match(read(FORMS+"StaffResources.tsx"),/\{staffRef,resourceId,active,expectedVersion:/);
 // The nursing task rules are the only ones a task reads: the ward rules (V661) are no setting any more.
 assert.doesNotMatch(read(FORMS+"index.ts"),/m04\.wards\.taskRules/);
});

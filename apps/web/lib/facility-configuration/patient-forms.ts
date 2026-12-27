// Forms of the control panel for patients, reception and clinical rules (M01, M07): what each value may be, and the exact body its service takes.
// Pure, so that tests/control_panel_controls_patients.test.mjs checks it without a browser. The services check everything again.
import {valueAt} from "./facility-settings.ts";
type Locale="en"|"fr";
type Pair=[string,string];
export const say=(pair:Pair|readonly string[],locale:Locale)=>pair[locale==="fr"?1:0];

/** One entry of a list kept as "code|English|French": the code never changes once it is stored. fresh: added here, so its code is made from its name. */
export type CodeRow={code:string;en:string;fr:string;fresh?:boolean};
/** How the code of an entry looks: the name itself (reception lists), capital letters (documents), or a time of day (day plan). */
export type RowKind="name"|"code"|"time";
const words=(v:unknown)=>typeof v==="string"?v.trim():"";
/** The entries of a stored list, whether the service answers with lines or with {code,en,fr}. */
export function rowsFrom(value:unknown):CodeRow[]{
 if(Array.isArray(value))return value.map(x=>({code:words((x as CodeRow)?.code),en:words((x as CodeRow)?.en),fr:words((x as CodeRow)?.fr)}));
 return words(value).split("\n").map(l=>l.trim()).filter(Boolean).map(l=>l.split("|")).map(([code="",en="",fr=""])=>({code:words(code),en:words(en),fr:words(fr)}));
}
/** Words as a code of capital letters: "Voter’s card" → VOTER_S_CARD. */
export const codeOf=(name:string)=>name.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"").slice(0,40).replace(/_+$/,"");
const RULES:Record<RowKind,{code:RegExp;most:number}>={name:{code:/^.{1,60}$/u,most:50},code:{code:/^[A-Z][A-Z0-9_]{1,39}$/,most:30},time:{code:/^([01][0-9]|2[0-3]):[0-5][0-9]$/,most:50}};
/** The list as the lines the service stores, or the number of the first entry that is not right (0: the list itself is empty or too long). */
export function linesOf(rows:CodeRow[],kind:RowKind):{lines:string}|{bad:number}{
 const {code:shape,most}=RULES[kind],seen=new Set<string>(),out:string[]=[];
 for(const [i,row] of rows.entries()){
  const en=row.en.trim(),fr=row.fr.trim(),code=row.fresh&&kind!=="time"?kind==="code"?codeOf(en):en.slice(0,60).trim():row.code.trim(),all=code+en+fr;
  if(!shape.test(code)||!en||!fr||en.length>80||fr.length>80||/[|\u0000-\u001f\u007f-\u009f]/.test(all)||seen.has(code))return {bad:i+1};
  seen.add(code);out.push(code+"|"+en+"|"+fr);
 }
 const lines=out.join("\n");
 return !out.length||out.length>most||lines.length>4000?{bad:0}:{lines};
}

/** The reasons offered for a change of the patient settings; the service keeps the code. */
export const REASONS:{code:string;name:Pair}[]=[{code:"HOSPITAL_POLICY",name:["Decision of the hospital","Décision de l’hôpital"]},
 {code:"HOSPITAL_LAYOUT_CHANGE",name:["The buildings or services changed","Les bâtiments ou les services ont changé"]},{code:"CORRECTION",name:["Correction of a mistake","Correction d’une erreur"]}];

/** The reception settings that need a dialog: lists edited row by row, by the kind of row. The others are controls on the page (web.write). */
/** By the name of the value in the change request (PatientRegistryHttpHandler, reception-settings). */
export const RECEPTION:Record<string,RowKind>={pointBlocks:"name",pointFloors:"name",pointDepartments:"name",dayPlan:"time"};
export const fieldOf=(key:string)=>key.split(".").pop()!;
export const receptionValue=(read:unknown,key:string)=>valueAt(read,"settings.key="+key.replaceAll(".","\\.")+".value");
/** Is this value one the service takes? */
export function receptionOk(name:string,value:string):boolean{
 const kind=RECEPTION[name];
 return !!kind&&"lines" in linesOf(rowsFrom(value),kind);
}
/** The change of one reception value; the service keeps every value left out. null when the version in force is not known: nothing is then sent. */
export function receptionBody(read:unknown,key:string,value:string,reasonCode:string,commandId:string):Record<string,unknown>|null{
 const version=valueAt(read,"version"),name=fieldOf(key);
 return typeof version==="number"&&receptionOk(name,value)?{commandId,expectedVersion:version,[name]:value,reasonCode}:null;
}

const PROOF=["verifiedDays","provisionalDays","presentMinutes","intakeMinutes","verifiedPurposes","evidenceKinds","documentTypes","registrarMayProve"];
/** The change of one identity proof value: the service takes the whole document, so the others go back as read. null when one is not known. */
export function proofBody(read:unknown,name:string,value:string,reasonCode:string,commandId:string):Record<string,unknown>|null{
 const now=read as Record<string,unknown>|null;
 if(!now||typeof now.version!=="number"||!PROOF.includes(name)||PROOF.some(k=>now[k]===undefined||now[k]===null))return null;
 return {commandId,expectedVersion:now.version,...Object.fromEntries(PROOF.map(k=>[k,now[k]])),[name]:value,reasonCode};
}

/* ---- M07: the five allergy safety rules (SafetyGovernedConfig.validate) ---- */
export type SafetyKind="SAFETY_INPUT_REGISTRY"|"SAFETY_FRESHNESS_RULES"|"M07_TERMINOLOGY_BINDINGS"|"M07_FEED_POLICY"|"M07_FEED_CODE_MAP";
export type SafetyInput={inputId:string;sourceModule:string;sourceField:string;affectsDecisions:string[];freshnessRuleRef:string|null;asyncAllowed:boolean;unassessedStates?:string[]};
export const CHECKS:[string,Pair][]=[["prescribing_check",["When a medicine is prescribed","À la prescription d’un médicament"]],["dose_administration_check",["When a dose is given","À l’administration d’une dose"]]];
const input=(inputId:string,sourceModule:string,sourceField:string,affectsDecisions:string[]):SafetyInput=>({inputId,sourceModule,sourceField,affectsDecisions,freshnessRuleRef:null,asyncAllowed:false});
/** The list that comes with Medicuria (migration V1402): the safety information the services themselves write. */
export const STANDARD_INPUTS:SafetyInput[]=[
 input("m07.allergy_status","M07","allergy_list.state",["prescribing_check","dose_administration_check"]),
 input("medication.active_orders","M08","medication_order.status",["prescribing_check","dose_administration_check"]),
 input("medication.reconciled_history","M08","medication_reconciliation.status",["prescribing_check"]),
 input("m09.dose_event","M09","medication_dose.outcome",["dose_administration_check"])];
export const INPUT_NAMES:Record<string,Pair>={"m07.allergy_status":["Allergies of the patient","Allergies du patient"],"medication.active_orders":["Medicines now prescribed","Médicaments prescrits en cours"],
 "medication.reconciled_history":["Medicines taken before, checked","Médicaments pris auparavant, vérifiés"],"m09.dose_event":["Doses already given","Doses déjà données"]};
export const FEED_TICKS:Record<"includeTypes"|"includeClinicalStatuses"|"includeVerificationStatuses",{name:Pair;options:[string,Pair][]}>={
 includeTypes:{name:["Kinds sent","Types transmis"],options:[["allergy",["Allergy","Allergie"]],["intolerance",["Intolerance","Intolérance"]]]},
 includeClinicalStatuses:{name:["States sent","États transmis"],options:[["active",["Active","Active"]],["inactive",["Inactive","Inactive"]],["resolved",["Resolved","Résolue"]]]},
 includeVerificationStatuses:{name:["Certainty sent","Certitude transmise"],options:[["unconfirmed",["Not confirmed","Non confirmée"]],["presumed",["Presumed","Présumée"]],["confirmed",["Confirmed","Confirmée"]],["refuted",["Refuted","Écartée"]],["entered-in-error",["Entered in error","Saisie par erreur"]]]}};
/** What the form holds for each rule; only the part of the chosen rule is used. */
export type SafetyForm={inputs:SafetyInput[];rules:{ruleRef:string;name:string;minutes:string}[];substance:string;manifestation:string;uncoded:boolean;
 includeTypes:string[];includeClinicalStatuses:string[];includeVerificationStatuses:string[];mappings:{system:string;code:string;feedCode:string}[]};
/** The form filled with the rule in force; the lists that come with Medicuria stand where the hospital has none of its own. */
export function safetyForm(payloads:Partial<Record<SafetyKind,Record<string,unknown>>>):SafetyForm{
 const inputs=payloads.SAFETY_INPUT_REGISTRY?.inputs as SafetyInput[]|undefined,rules=payloads.SAFETY_FRESHNESS_RULES?.rules as {ruleRef:string;maxAgeSeconds:number}[]|undefined;
 const names=payloads.M07_TERMINOLOGY_BINDINGS as {substanceSystems?:string[];manifestationSystems?:string[];allowUncodedSubstance?:boolean}|undefined;
 const feed=payloads.M07_FEED_POLICY as Record<string,string[]>|undefined,map=payloads.M07_FEED_CODE_MAP?.mappings as SafetyForm["mappings"]|undefined;
 return {inputs:inputs??STANDARD_INPUTS,rules:(rules??[]).map(r=>({ruleRef:r.ruleRef,name:r.ruleRef,minutes:String(r.maxAgeSeconds/60)})),
  substance:(names?.substanceSystems??[]).join("\n"),manifestation:(names?.manifestationSystems??[]).join("\n"),uncoded:names?.allowUncodedSubstance??true,
  includeTypes:feed?.includeTypes??[],includeClinicalStatuses:feed?.includeClinicalStatuses??[],includeVerificationStatuses:feed?.includeVerificationStatuses??[],mappings:map??[]};
}
const SYSTEM=/^[A-Za-z0-9][A-Za-z0-9:/_.-]{0,199}$/,CODE=/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/,FEED=/^[A-Z0-9_]{2,40}$/;
const unique=(list:string[])=>new Set(list).size===list.length;
const lines=(text:string)=>text.split("\n").map(x=>x.trim()).filter(Boolean);
/** The rule as its service takes it, or null when something is missing or not right. */
export function safetyPayload(kind:SafetyKind,f:SafetyForm):Record<string,unknown>|null{
 if(kind==="SAFETY_INPUT_REGISTRY")return f.inputs.length>0&&f.inputs.length<=64&&f.inputs.every(i=>i.affectsDecisions.length>0)?{inputs:f.inputs}:null;
 if(kind==="SAFETY_FRESHNESS_RULES"){
  const rules=f.rules.map(r=>({ruleRef:r.ruleRef||codeOf(r.name),maxAgeSeconds:Math.round(Number(r.minutes.trim()||"x")*60)}));
  return rules.length>0&&rules.length<=64&&unique(rules.map(r=>r.ruleRef))&&rules.every(r=>/^[A-Za-z0-9_.:-]{2,64}$/.test(r.ruleRef)&&r.maxAgeSeconds>=1&&r.maxAgeSeconds<=31536000)?{rules}:null;
 }
 if(kind==="M07_TERMINOLOGY_BINDINGS"){
  const substanceSystems=lines(f.substance),manifestationSystems=lines(f.manifestation);
  return substanceSystems.length>0&&[substanceSystems,manifestationSystems].every(l=>l.length<=16&&unique(l)&&l.every(x=>SYSTEM.test(x)))?{substanceSystems,manifestationSystems,allowUncodedSubstance:f.uncoded}:null;
 }
 // Nutrition (M26) is the only part that receives allergies this way.
 if(kind==="M07_FEED_POLICY")return f.includeTypes.length&&f.includeClinicalStatuses.length&&f.includeVerificationStatuses.length
  ?{consumer:"M26",includeTypes:f.includeTypes,includeClinicalStatuses:f.includeClinicalStatuses,includeVerificationStatuses:f.includeVerificationStatuses}:null;
 const mappings=f.mappings.map(m=>({system:m.system.trim(),code:m.code.trim(),feedCode:m.feedCode.trim().toUpperCase()}));
 return mappings.length>0&&mappings.length<=250&&unique(mappings.map(m=>m.system+"|"+m.code))&&mappings.every(m=>SYSTEM.test(m.system)&&CODE.test(m.code)&&FEED.test(m.feedCode))?{consumer:"M26",mappings}:null;
}
/** The document that approves a rule, as the reference the service keeps (6 to 128 letters without spaces): "Procedure 12 / 2026" → Procedure-12-/-2026. */
export function evidenceOf(typed:string):string|null{
 const ref=typed.normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().replace(/\s+/g,"-");
 return /^[A-Za-z0-9][A-Za-z0-9:/_.-]{5,127}$/.test(ref)?ref:null;
}

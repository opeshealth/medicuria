// Ward round at the bedside (drawings ward.js / ward2.js): one screen shared by the nurse and the doctor.
// Pure functions only (no React, no fetch of its own except the clearly named client functions at the end), tested in tests/ward_round.test.mjs.
//
// What is recorded where:
//  - Vital signs, pain score, oxygen, blood sugar and fluid amounts are observations: they go through the existing M06 observation commands
//    (POST /api/clinical/longitudinal/{patient}/{encounter}/observation-commands). The record service decides admission, quarantine and alerts.
//  - Alert limits are NOT in this file. A reading is "worrying" only when the hospital's reviewed CRITICAL observation policy raised an alert
//    (observation-alerts), or when the platform's NEWS2 response (lib/triage-news.mjs, owner decision 12-12) is urgent or emergency.
//  - Wound, drip line, falls and bedsores, incident notes, the per-patient check list and "Add a check" have no backend yet: their client
//    functions below answer "not_available_yet" and the screen keeps them disabled, saying so. See MISSING_API for the exact contract asked for.
import {triageNews} from "../../lib/triage-news.mjs";

/** Every check the round can offer. record: observation (existing M06 commands), missing (no API yet), notes (the doctor's progress note screen). */
export const CHECKS=Object.freeze([
 {id:"vitals",record:"observation",fields:[
  {id:"temp",type:"number",unit:"°C",code:"BODY_TEMPERATURE",required:true,step:"0.1",min:0},
  {id:"sbp",type:"number",unit:"mmHg",code:"BP_SYSTOLIC",required:true,min:0},
  {id:"dbp",type:"number",unit:"mmHg",code:"BP_DIASTOLIC",required:true,min:0},
  {id:"hr",type:"number",unit:"/min",code:"HEART_RATE",required:true,min:0},
  {id:"rr",type:"number",unit:"/min",code:"RESPIRATORY_RATE",required:true,min:0},
  {id:"spo2",type:"number",unit:"%",code:"SPO2",required:true,min:0,max:100},
  {id:"onO2",type:"check"},
  {id:"avpu",type:"select",options:["A","C","V","P","U"],code:"CONSCIOUSNESS_AVPU",unit:"{AVPU}",required:true}]},
 {id:"pain",record:"observation",fields:[
  {id:"score",type:"number",unit:"/10",code:"PAIN_SCORE",required:true,min:0,max:10},
  {id:"site",type:"text",required:true,maxLength:80},
  {id:"quality",type:"select",options:["SHARP","DULL","BURNING","CRAMPING","PRESSING"],required:true},
  {id:"action",type:"select",options:["MEDICINE_GIVEN","POSITION_CHANGED","ICE_OR_HEAT","DOCTOR_ASKED","NOTHING_NEEDED"],required:true}]},
 {id:"oxygen",record:"observation",fields:[
  {id:"device",type:"select",options:["ROOM_AIR","NASAL_PRONGS","FACE_MASK"],required:true},
  {id:"flow",type:"number",unit:"L/min",code:"OXYGEN_FLOW_RATE",min:0,step:"0.5"},
  {id:"spo2",type:"number",unit:"%",code:"SPO2",required:true,min:0,max:100}]},
 {id:"glucose",record:"observation",fields:[
  {id:"value",type:"number",unit:"mmol/L",code:"BLOOD_GLUCOSE",required:true,min:0,step:"0.1"},
  {id:"timing",type:"select",options:["BEFORE_MEAL","AFTER_MEAL","FASTING","RANDOM"],required:true},
  {id:"action",type:"select",options:["NONE","SUGAR_GIVEN","INSULIN_PER_ORDER","DOCTOR_ASKED"],required:true}]},
 {id:"fluids",record:"observation",fields:[
  {id:"oral",type:"number",unit:"mL",code:"FLUID_INTAKE_ORAL",min:0},
  {id:"iv",type:"number",unit:"mL",code:"FLUID_INTAKE_IV",min:0},
  {id:"urine",type:"number",unit:"mL",code:"URINE_OUTPUT",min:0},
  {id:"other",type:"number",unit:"mL",code:"FLUID_OUTPUT_OTHER",min:0}]},
 {id:"wound",record:"missing",fields:[
  {id:"site",type:"text",required:true,maxLength:80},
  {id:"kind",type:"select",options:["SURGICAL","CUT_OR_INJURY","BURN","PRESSURE_SORE","ULCER"],required:true},
  {id:"length",type:"number",unit:"cm",required:true,min:0,step:"0.1"},
  {id:"width",type:"number",unit:"cm",required:true,min:0,step:"0.1"},
  {id:"depth",type:"number",unit:"cm",min:0,step:"0.1"},
  {id:"look",type:"select",options:["CLEAN_HEALING","RED_SWOLLEN","YELLOW_GREEN","BLACK_TISSUE","OPENED_UP"],required:true},
  {id:"exudate",type:"select",options:["NONE","CLEAR","BLOODY","PUS"],required:true},
  {id:"smell",type:"select",options:["NO","YES"],required:true},
  {id:"pain",type:"number",unit:"/10",required:true,min:0,max:10},
  {id:"dressing",type:"text",required:true,maxLength:80},
  {id:"nextChange",type:"select",options:["IN_12_HOURS","TOMORROW","IN_2_DAYS","IN_3_DAYS"],required:true}]},
 {id:"drip",record:"missing",fields:[
  {id:"site",type:"select",options:["LEFT_HAND","RIGHT_HAND","LEFT_ARM","RIGHT_ARM"],required:true},
  {id:"look",type:"select",options:["HEALTHY","RED","SWOLLEN","PAINFUL","LEAKING"],required:true},
  {id:"running",type:"select",options:["YES","NO"],required:true},
  {id:"action",type:"select",options:["NONE","FLUSHED","REPLACED","REMOVED"],required:true}]},
 {id:"falls",record:"missing",fields:[
  {id:"fallRisk",type:"select",options:["LOW","MEDIUM","HIGH"],required:true},
  {id:"skin",type:"select",options:["HEALTHY","RED","BROKEN"],required:true},
  {id:"mobility",type:"select",options:["WALKS_ALONE","WALKS_WITH_HELP","STAYS_IN_BED"],required:true},
  {id:"protection",type:"select",options:["BED_RAILS_UP","TURNED_REGULARLY","CALL_BELL_IN_REACH","NONE_NEEDED"],required:true}]},
 {id:"incident",record:"missing",fields:[
  {id:"what",type:"select",options:["FALL","BLEEDING","CONVULSION","BREATHING_DIFFICULTY","LINE_PULLED_OUT","FAMILY_CONCERN","OTHER"],required:true},
  {id:"note",type:"area",required:true,maxLength:1000}]},
 {id:"review",record:"notes",roles:["doctor"],fields:[]},
]);
export const checkOf=id=>CHECKS.find(c=>c.id===id)??null;
/** Checks that can be added to a patient with a reason (everything a plan could hold; not the incident note or the doctor's review). */
export const ADDABLE=Object.freeze(CHECKS.filter(c=>c.id!=="incident"&&c.id!=="review").map(c=>c.id));

const U=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const validId=v=>typeof v==="string"&&U.test(v);

/** A typed number: comma or dot decimal, nothing else. null when empty or not a number. */
export function readNumber(v){
 const s=String(v??"").trim().replace(",",".");
 return /^-?\d+(?:\.\d+)?$/.test(s)?Number(s):null;
}
const filled=v=>typeof v==="boolean"?true:String(v??"").trim()!=="";

/**
 * Checks the form before anything is sent. Bounds here are only what a field means (a percentage, a 0-10 scale, no negative amount);
 * plausibility and alert limits belong to the hospital's reviewed observation policies on the server.
 * Returns {ok, errors:{field:"required"|"number"|"range"|"dbpBelowSbp"|"oneAmount"|"flowNeeded"}}.
 */
export function validateCheck(kindId,values={}){
 const check=checkOf(kindId),errors={};
 if(!check)return {ok:false,errors:{_:"unknown"}};
 for(const f of check.fields){
  const v=values[f.id];
  if(f.type==="check")continue;
  if(!filled(v)){if(f.required)errors[f.id]="required";continue;}
  if(f.type==="number"){
   const n=readNumber(v);
   if(n===null){errors[f.id]="number";continue;}
   if((f.min!==undefined&&n<f.min)||(f.max!==undefined&&n>f.max))errors[f.id]="range";
  }
  if(f.type==="select"&&!f.options.includes(v))errors[f.id]="required";
  if((f.type==="text"||f.type==="area")&&String(v).trim().length>(f.maxLength??256))errors[f.id]="range";
 }
 if(kindId==="vitals"&&!errors.sbp&&!errors.dbp&&readNumber(values.dbp)>=readNumber(values.sbp))errors.dbp="dbpBelowSbp";
 if(kindId==="fluids"&&!["oral","iv","urine","other"].some(k=>filled(values[k])))errors.oral="oneAmount";
 if(kindId==="oxygen"&&values.device&&values.device!=="ROOM_AIR"&&!filled(values.flow)&&!errors.flow)errors.flow="flowNeeded";
 return {ok:Object.keys(errors).length===0,errors};
}

const clip=(s,n)=>String(s??"").trim().replace(/\s+/g," ").slice(0,n);
const num=v=>String(readNumber(v));

/**
 * The observations one saved check makes, with the context sentence kept with each of them (observation.record_context, at most 256 characters).
 * Codes and units are the ones the observation capture screen already uses (ObservationCapture PRESETS); fluid amounts use FLUID_INTAKE_ORAL,
 * FLUID_INTAKE_IV, URINE_OUTPUT and FLUID_OUTPUT_OTHER in mL. Returns null for a check that is not recorded as observations.
 */
export function observationEntries(kindId,values={}){
 const check=checkOf(kindId);
 if(!check||check.record!=="observation")return null;
 const spo2Code=on=>on?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR";
 const e=(code,value,unit,categorical=false)=>({code,value,unit,categorical});
 if(kindId==="vitals")return {context:null,entries:[
  e("BODY_TEMPERATURE",num(values.temp),"°C"),e("BP_SYSTOLIC",num(values.sbp),"mmHg"),e("BP_DIASTOLIC",num(values.dbp),"mmHg"),
  e("HEART_RATE",num(values.hr),"/min"),e("RESPIRATORY_RATE",num(values.rr),"/min"),e(spo2Code(values.onO2===true),num(values.spo2),"%"),
  e("CONSCIOUSNESS_AVPU",String(values.avpu),"{AVPU}",true)]};
 if(kindId==="pain")return {context:clip(`WARD_ROUND PAIN site=${clip(values.site,80)}; quality=${values.quality}; action=${values.action}`,256),entries:[e("PAIN_SCORE",num(values.score),"/10")]};
 if(kindId==="oxygen"){
  const air=values.device==="ROOM_AIR";
  return {context:`WARD_ROUND OXYGEN device=${values.device}`,entries:[...(!air&&filled(values.flow)?[e("OXYGEN_FLOW_RATE",num(values.flow),"L/min")]:[]),e(spo2Code(!air),num(values.spo2),"%")]};
 }
 if(kindId==="glucose")return {context:`WARD_ROUND GLUCOSE timing=${values.timing}; action=${values.action}`,entries:[e("BLOOD_GLUCOSE",num(values.value),"mmol/L")]};
 if(kindId==="fluids")return {context:"WARD_ROUND FLUIDS",entries:check.fields.filter(f=>filled(values[f.id])).map(f=>e(f.code,num(values[f.id]),"mL"))};
 return null;
}

/** Fluid totals of one entry, in mL, for the line shown after saving. */
export function fluidTotals(values={}){
 const n=k=>readNumber(values[k])??0;
 const inMl=n("oral")+n("iv"),outMl=n("urine")+n("other");
 return {inMl,outMl,balance:inMl-outMl};
}

/** The NEWS2 of a complete vital-signs entry, through the platform's one NEWS2 helper. null until every scored sign is typed. */
export function newsFor(values={}){
 if(!validateCheck("vitals",values).ok)return null;
 return triageNews([
  {code:"RESPIRATORY_RATE",value:values.rr},{code:values.onO2===true?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR",value:values.spo2},
  {code:"BP_SYSTOLIC",value:values.sbp},{code:"HEART_RATE",value:values.hr},{code:"BODY_TEMPERATURE",value:values.temp},{code:"AVPU",value:values.avpu},
 ]);
}

/**
 * The M06 commands for one saved check, in the order the record service expects, each with the next expected revision.
 * newId makes the command and observation ids (uuidV4 in the browser). One draft is kept per intent so a retry after a lost reply resends
 * exactly the same commands (sendBedsideCapture continues from draft.next).
 */
export function buildCaptureDraft({entries,context,revision,source,boundary,measuredAt,newId}){
 const commands=[],observations=[];
 const add=(operation,inputs)=>commands.push({operation,inputs,commandId:newId(),expectedRevision:revision+commands.length});
 for(const x of entries){
  const observationId=newId();
  observations.push({observationId,code:x.code});
  add(x.categorical?"observation.capture_categorical":"observation.capture_numeric",{observationId,code:x.code,value:x.value,unit:x.unit,measuredAt});
  add("observation.attach_source",{observationId,source});
  if(context)add("observation.record_context",{observationId,context:clip(context,256)});
  add("observation.request_verification",{observationId});
 }
 return {commands,next:0,boundary,observations};
}

/**
 * Whether what was just recorded should worry the person at the bed. alerts: one row per saved observation,
 * {observationId, read:"ok"|"failed", alert:null|{alertId,kind,version,resolved,escalatedAt}}. news: newsFor() or null.
 * worrying when the hospital's reviewed limits raised a CRITICAL alert or NEWS2 asks for an urgent or emergency response.
 * unread: an alert read failed, so "no alert" is never claimed for that value.
 */
export function worryOf({alerts=[],news=null}={}){
 const critical=alerts.filter(a=>a.read==="ok"&&a.alert&&a.alert.kind==="CRITICAL"&&!a.alert.resolved).map(a=>a.alert);
 const response=news?.response??null;
 const newsWorry=response==="emergency"||response==="urgent";
 return {worrying:critical.length>0||newsWorry,critical,newsResponse:response,newsTotal:news?.total??null,
  unread:alerts.some(a=>a.read!=="ok"),notEscalated:critical.filter(a=>!a.escalatedAt)};
}

/** Occupied beds with a stay, in bed order (numbers sorted as numbers). */
export function roundBeds(beds){
 return (beds??[]).filter(b=>validId(b?.patientId)&&validId(b?.encounterId))
  .sort((a,b)=>String(a.bed??"").localeCompare(String(b.bed??""),"en",{numeric:true}));
}
export function nextBed(beds,patientId){
 const list=roundBeds(beds),i=list.findIndex(b=>b.patientId===patientId);
 return i>=0&&i<list.length-1?list[i+1]:null;
}

/**
 * The checks shown for one patient. plan: readWardChecks() answer. With a plan, only its checks (with their due times) plus the incident note,
 * and the doctor's review for a doctor. Without one (the API does not exist yet, or the read failed), every check the role may record is offered
 * and planKnown is false, so the screen says the list is not filtered.
 */
export function checksFor(role,plan){
 const forRole=c=>!c.roles||c.roles.includes(role);
 if(plan?.phase==="ready"&&Array.isArray(plan.checks)){
  const listed=new Map(plan.checks.filter(c=>checkOf(c.kind)).map(c=>[c.kind,c]));
  const ids=CHECKS.filter(c=>forRole(c)&&(listed.has(c.id)||c.id==="incident"||c.id==="review")).map(c=>c.id);
  return {ids,planKnown:true,due:Object.fromEntries([...listed].map(([k,c])=>[k,c.dueAt??null]))};
 }
 return {ids:CHECKS.filter(forRole).map(c=>c.id),planKnown:false,due:{}};
}

/**
 * Which ward round a signed-in person gets, from the role menu the server confirmed (ShellState.roleProfile, a job resolved to the menu it
 * behaves as). The menus of physicians who see inpatients (general, specialist, inpatient, emergency physician, surgeon) get the doctor's
 * round with the doctor's review; everyone else, and an unknown role, the nurse's. Chooses a view only: every read and write re-authorises.
 */
export const WARD_ROUND_DOCTOR_MENUS=Object.freeze(["R01","R02","R03","R04","R20"]);
export function wardRoundRole(menu){return typeof menu==="string"&&WARD_ROUND_DOCTOR_MENUS.includes(menu)?"doctor":"nurse";}

/** "Add a check" needs a reason that is kept with it: 3 to 300 characters after trimming. */
export function reasonError(reason){
 const r=String(reason??"").trim();
 return r.length<3?"reasonShort":r.length>300?"reasonLong":null;
}

// ---------------------------------------------------------------- client functions for the APIs that do not exist yet
/**
 * The exact contract asked of the main session (clinical-core, M10 nursing, OpenAPI medicuria-m10-nursing-v1.json first).
 * Until these routes exist the functions below answer not_available_yet and the screen keeps those parts disabled.
 */
export const MISSING_API=Object.freeze({
 readChecks:{method:"GET",path:"/api/v1/clinical/nursing/encounters/{encounterId}/ward-checks",permission:"nursing_task:read",
  response:"{encounterId,version,admissionReason|null,checks:[{kind,source:CARE_PLAN|ORDER|DIAGNOSIS_DEFAULT|ADDED,dueAt|null,reason|null,addedBy|null,addedAt|null}]}"},
 addCheck:{method:"POST",path:"/api/v1/clinical/nursing/encounters/{encounterId}/ward-checks",permission:"nursing_task:write",
  request:"{commandId,expectedVersion,kind,reason(3-300)}",response:"same as readChecks"},
 recordEntry:{method:"POST",path:"/api/v1/clinical/nursing/encounters/{encounterId}/ward-check-entries",permission:"nursing_task:write",
  request:"{commandId,kind:WOUND|DRIP_LINE|FALLS_SKIN|INCIDENT,recordedAt,answers:{...fixed keys of the kind}}",response:"{entryId,recordedAt,recordedBy,worrying,reasons[],alertId|null}"},
 doctorCall:{method:"POST",path:"/api/v1/clinical/nursing/encounters/{encounterId}/doctor-calls",permission:"nursing_task:write",
  request:"{commandId,reason:NEWS2_URGENT|NEWS2_EMERGENCY|WARD_CHECK,observationIds[],entryId|null}",response:"{callId,route:RESPONSIBLE_CLINICIAN|ON_DUTY_TEAM,handoff:NOT_SENT|PENDING|ACCEPTED}"},
});
export const NOT_AVAILABLE=Object.freeze({ok:false,error:"not_available_yet"});
/** The checks a patient needs today (care plan, doctor's orders, per-diagnosis defaults from the hospital settings, added checks). */
export async function readWardChecks(_encounterId){return {phase:"not_available"};}
/** Add a check to one patient, with the reason kept and audited. */
export async function addWardCheck(_encounterId,_body){return NOT_AVAILABLE;}
/** Record a wound, drip line, falls and bedsores or incident entry; the server says whether it is worrying from the hospital's settings. */
export async function recordWardCheckEntry(_encounterId,_body){return NOT_AVAILABLE;}
/** Tell the doctor when the worry has no observation alert to escalate (a NEWS2 response, or a ward-check entry). */
export async function requestDoctorCall(_encounterId,_body){return NOT_AVAILABLE;}

// ---------------------------------------------------------------- words (English and French; French awaits a native clinical reviewer)
export const WARD_ROUND_TEXT=Object.freeze({
 en:{
  title:"Ward round",intro:"Bed by bed. What you record goes on the patient's chart under your name.",
  bed:"Bed",patient:"Patient",inFor:"In for",toCheck:"To check today",lastRound:"Last round",action:"Action",allergies:"Allergies",
  seePatient:"See patient",back:"Ward round",nextBed:"Next bed",noBeds:"No occupied beds with a stay on this ward.",
  notAvailable:"Not available yet",nothingYet:"Nothing yet",
  allergyHas:"Allergies",allergyNone:"No known allergies",allergyUnknown:"Not checked",
  checking:"What are you checking?",planUnknown:"The list of checks for each patient (care plan, doctor's orders and the hospital's checks per diagnosis) is not available yet, so every check is offered.",
  planFor:"Only the checks for this admission.",due:"due",addCheck:"Add a check",addTitle:"Add a check for this patient",addKind:"Check to add",addReason:"Why it is needed",addSave:"Add to this patient",
  addUnavailable:"Adding a check with its reason is not available yet. Record the check below; the reason cannot be stored yet.",
  medicines:"Medicines",review:"Doctor's review",reviewOpen:"Write the review note",
  save:"Save to chart",saving:"Saving…",cancel:"Cancel",
  missingForm:"Recording this check is not available yet. Write it in the nursing notes until it is.",
  saved:"Saved to the chart and sent for verification.",refused:"Not recorded: the chart refused this entry. Check the values and the patient's chart before trying again.",
  uncertain:"The save could not be confirmed. Press Save again: the same entry is sent, never a second one.",
  verifyFailed:"Could not check the patient's stay. Nothing was recorded.",offline:"No connection. Nothing was recorded.",
  worrying:"Worrying reading",worryCritical:"Outside the hospital's alert limits",worryNews:"Warning score {n}",
  tellDoctor:"Tell the doctor",telling:"Sending…",told:"Sent to the doctor or the on-duty team. This is not yet an acknowledgement by a person.",
  tellRefused:"Your role cannot send this alert. Call the doctor directly.",tellFailed:"Not sent. Call the doctor directly, then try again.",
  tellUnavailable:"Calling the doctor from here is not available yet for a warning score with no alert. Call the doctor directly.",
  seeReadings:"See readings",alertUnread:"The alert check could not be read. Do not assume the value is normal.",
  noLimit:"No alert was raised. Alert limits are set by the hospital; a value without a set limit is not checked against one.",
  news:"NEWS2",newsIncomplete:"NEWS2: type every reading",
  thisVisit:"Recorded on this screen",fullChart:"All readings",nothingSaved:"Nothing recorded on this screen yet.",
  fluidsLine:"In {i} mL · out {o} mL · balance {b} mL",
  required:"Required",errNumber:"Type a number",errRange:"Outside what this field can hold",errDbp:"Must be lower than the top number",errOneAmount:"Enter at least one amount",errFlow:"Enter the flow for prongs or a mask",
  reasonShort:"Say why in at least 3 characters",reasonLong:"At most 300 characters",choose:"Choose",optional:"(optional)",
  check_vitals:"Vital signs",check_pain:"Pain",check_oxygen:"Oxygen",check_glucose:"Blood sugar",check_fluids:"Fluids",check_wound:"Wound care",check_drip:"Drip line",check_falls:"Falls and bedsores",check_incident:"Something else",check_review:"Doctor's review",
  vitals_temp:"Temperature (°C)",vitals_sbp:"Blood pressure, top (mmHg)",vitals_dbp:"Blood pressure, bottom (mmHg)",vitals_hr:"Pulse (/min)",vitals_rr:"Breathing (/min)",vitals_spo2:"SpO₂ (%)",vitals_onO2:"On oxygen",vitals_avpu:"Awake and aware",
  pain_score:"Pain score (0 to 10)",pain_site:"Where",pain_quality:"Feels",pain_action:"What was done",
  oxygen_device:"Given by",oxygen_flow:"Litres per minute",oxygen_spo2:"SpO₂ now (%)",
  glucose_value:"Glucose (mmol/L)",glucose_timing:"Taken",glucose_action:"Action",
  fluids_oral:"Drunk (mL)",fluids_iv:"Given by drip (mL)",fluids_urine:"Urine (mL)",fluids_other:"Vomit, drain or other loss (mL)",
  wound_site:"Where on the body",wound_kind:"Kind",wound_length:"Length (cm)",wound_width:"Width (cm)",wound_depth:"Depth (cm)",wound_look:"Looks",wound_exudate:"Fluid",wound_smell:"Bad smell",wound_pain:"Pain (0 to 10)",wound_dressing:"Dressing used",wound_nextChange:"Next change",
  drip_site:"Line is in",drip_look:"Site looks",drip_running:"Drip is running",drip_action:"Action",
  falls_fallRisk:"Risk of falling",falls_skin:"Skin over bones",falls_mobility:"Moves",falls_protection:"Protection",
  incident_what:"What happened",incident_note:"What you saw and did",
  opt_A:"Alert",opt_C:"New confusion",opt_V:"Responds to voice",opt_P:"Responds to pain",opt_U:"Unresponsive",
  opt_SHARP:"Sharp",opt_DULL:"Dull",opt_BURNING:"Burning",opt_CRAMPING:"Cramping",opt_PRESSING:"Pressing",
  opt_MEDICINE_GIVEN:"Medicine given (see the round)",opt_POSITION_CHANGED:"Position changed",opt_ICE_OR_HEAT:"Ice or heat",opt_DOCTOR_ASKED:"Doctor asked",opt_NOTHING_NEEDED:"Nothing needed",
  opt_ROOM_AIR:"Room air",opt_NASAL_PRONGS:"Nasal prongs",opt_FACE_MASK:"Face mask",
  opt_BEFORE_MEAL:"Before a meal",opt_AFTER_MEAL:"After a meal",opt_FASTING:"Fasting",opt_RANDOM:"Random",
  opt_NONE:"None",opt_SUGAR_GIVEN:"Sugar given",opt_INSULIN_PER_ORDER:"Insulin as ordered",
  opt_SURGICAL:"Surgical",opt_CUT_OR_INJURY:"Cut or injury",opt_BURN:"Burn",opt_PRESSURE_SORE:"Pressure sore",opt_ULCER:"Ulcer",
  opt_CLEAN_HEALING:"Clean and healing",opt_RED_SWOLLEN:"Red and swollen",opt_YELLOW_GREEN:"Yellow or green",opt_BLACK_TISSUE:"Black tissue",opt_OPENED_UP:"Opened up",
  opt_CLEAR:"Clear",opt_BLOODY:"Bloody",opt_PUS:"Pus",opt_NO:"No",opt_YES:"Yes",
  opt_IN_12_HOURS:"In 12 hours",opt_TOMORROW:"Tomorrow",opt_IN_2_DAYS:"In 2 days",opt_IN_3_DAYS:"In 3 days",
  opt_LEFT_HAND:"Left hand",opt_RIGHT_HAND:"Right hand",opt_LEFT_ARM:"Left arm",opt_RIGHT_ARM:"Right arm",
  opt_HEALTHY:"Healthy",opt_RED:"Red",opt_SWOLLEN:"Swollen",opt_PAINFUL:"Painful",opt_LEAKING:"Leaking",
  opt_FLUSHED:"Flushed",opt_REPLACED:"Replaced",opt_REMOVED:"Removed",
  opt_LOW:"Low",opt_MEDIUM:"Medium",opt_HIGH:"High",opt_BROKEN:"Broken",
  opt_WALKS_ALONE:"Walks alone",opt_WALKS_WITH_HELP:"Walks with help",opt_STAYS_IN_BED:"Stays in bed",
  opt_BED_RAILS_UP:"Bed rails up",opt_TURNED_REGULARLY:"Turned as the care plan says",opt_CALL_BELL_IN_REACH:"Call bell in reach",opt_NONE_NEEDED:"None needed",
  opt_FALL:"Fall",opt_BLEEDING:"Bleeding",opt_CONVULSION:"Convulsion",opt_BREATHING_DIFFICULTY:"Breathing difficulty",opt_LINE_PULLED_OUT:"Line or tube pulled out",opt_FAMILY_CONCERN:"Family concern",opt_OTHER:"Other",
  ward:"Ward",loading:"Loading…",denied:"Your role cannot view this ward.",unavailable:"Could not be read. This does not mean there is nothing to do.",login:"Sign in again to see this ward.",noWards:"No wards are set up yet.",
 },
 fr:{
  title:"Tournée du service",intro:"Lit par lit. Ce que vous enregistrez va dans le dossier du patient, sous votre nom.",
  bed:"Lit",patient:"Patient",inFor:"Motif d’hospitalisation",toCheck:"À surveiller aujourd’hui",lastRound:"Dernière tournée",action:"Action",allergies:"Allergies",
  seePatient:"Voir le patient",back:"Tournée du service",nextBed:"Lit suivant",noBeds:"Aucun lit occupé avec un séjour dans ce service.",
  notAvailable:"Pas encore disponible",nothingYet:"Rien pour l’instant",
  allergyHas:"Allergies",allergyNone:"Aucune allergie connue",allergyUnknown:"Non vérifiées",
  checking:"Que surveillez-vous ?",planUnknown:"La liste des surveillances de chaque patient (plan de soins, prescriptions du médecin et surveillances de l’hôpital par diagnostic) n’est pas encore disponible : toutes les surveillances sont proposées.",
  planFor:"Seulement les surveillances de cette hospitalisation.",due:"à faire",addCheck:"Ajouter une surveillance",addTitle:"Ajouter une surveillance pour ce patient",addKind:"Surveillance à ajouter",addReason:"Pourquoi elle est nécessaire",addSave:"Ajouter à ce patient",
  addUnavailable:"L’ajout d’une surveillance avec son motif n’est pas encore disponible. Enregistrez la surveillance ci-dessous ; le motif ne peut pas encore être conservé.",
  medicines:"Médicaments",review:"Visite du médecin",reviewOpen:"Rédiger la note de visite",
  save:"Enregistrer au dossier",saving:"Enregistrement…",cancel:"Annuler",
  missingForm:"L’enregistrement de cette surveillance n’est pas encore disponible. Notez-la dans les notes infirmières en attendant.",
  saved:"Enregistré au dossier et envoyé en vérification.",refused:"Non enregistré : le dossier a refusé cette saisie. Vérifiez les valeurs et le dossier du patient avant de réessayer.",
  uncertain:"L’enregistrement n’a pas pu être confirmé. Appuyez de nouveau sur Enregistrer : la même saisie est renvoyée, jamais une seconde.",
  verifyFailed:"Impossible de vérifier le séjour du patient. Rien n’a été enregistré.",offline:"Pas de connexion. Rien n’a été enregistré.",
  worrying:"Valeur inquiétante",worryCritical:"En dehors des limites d’alerte de l’hôpital",worryNews:"Score d’alerte {n}",
  tellDoctor:"Prévenir le médecin",telling:"Envoi…",told:"Envoyé au médecin ou à l’équipe de garde. Ce n’est pas encore une prise en compte par une personne.",
  tellRefused:"Votre rôle ne permet pas d’envoyer cette alerte. Appelez directement le médecin.",tellFailed:"Non envoyé. Appelez directement le médecin, puis réessayez.",
  tellUnavailable:"Prévenir le médecin d’ici n’est pas encore disponible pour un score d’alerte sans alerte. Appelez directement le médecin.",
  seeReadings:"Voir les mesures",alertUnread:"La vérification d’alerte n’a pas pu être lue. Ne supposez pas que la valeur est normale.",
  noLimit:"Aucune alerte n’a été émise. Les limites d’alerte sont fixées par l’hôpital ; une valeur sans limite fixée n’est pas comparée.",
  news:"NEWS2",newsIncomplete:"NEWS2 : saisissez toutes les mesures",
  thisVisit:"Enregistré sur cet écran",fullChart:"Toutes les mesures",nothingSaved:"Rien n’a encore été enregistré sur cet écran.",
  fluidsLine:"Entrées {i} mL · sorties {o} mL · bilan {b} mL",
  required:"Obligatoire",errNumber:"Saisissez un nombre",errRange:"Hors de ce que ce champ peut contenir",errDbp:"Doit être inférieure au chiffre du haut",errOneAmount:"Saisissez au moins une quantité",errFlow:"Saisissez le débit pour lunettes ou masque",
  reasonShort:"Indiquez le motif en 3 caractères au moins",reasonLong:"300 caractères au plus",choose:"Choisir",optional:"(facultatif)",
  check_vitals:"Signes vitaux",check_pain:"Douleur",check_oxygen:"Oxygène",check_glucose:"Glycémie",check_fluids:"Liquides",check_wound:"Soin de plaie",check_drip:"Voie veineuse",check_falls:"Chutes et escarres",check_incident:"Autre chose",check_review:"Visite du médecin",
  vitals_temp:"Température (°C)",vitals_sbp:"Pression artérielle, haut (mmHg)",vitals_dbp:"Pression artérielle, bas (mmHg)",vitals_hr:"Pouls (/min)",vitals_rr:"Respiration (/min)",vitals_spo2:"SpO₂ (%)",vitals_onO2:"Sous oxygène",vitals_avpu:"Éveil et conscience",
  pain_score:"Score de douleur (0 à 10)",pain_site:"Où",pain_quality:"Type",pain_action:"Ce qui a été fait",
  oxygen_device:"Administré par",oxygen_flow:"Litres par minute",oxygen_spo2:"SpO₂ actuelle (%)",
  glucose_value:"Glycémie (mmol/L)",glucose_timing:"Prise",glucose_action:"Action",
  fluids_oral:"Bu (mL)",fluids_iv:"Perfusé (mL)",fluids_urine:"Urines (mL)",fluids_other:"Vomissements, drain ou autre perte (mL)",
  wound_site:"Localisation",wound_kind:"Type",wound_length:"Longueur (cm)",wound_width:"Largeur (cm)",wound_depth:"Profondeur (cm)",wound_look:"Aspect",wound_exudate:"Écoulement",wound_smell:"Mauvaise odeur",wound_pain:"Douleur (0 à 10)",wound_dressing:"Pansement utilisé",wound_nextChange:"Prochain changement",
  drip_site:"Voie posée au",drip_look:"Aspect du point de ponction",drip_running:"La perfusion coule",drip_action:"Action",
  falls_fallRisk:"Risque de chute",falls_skin:"Peau sur les points d’appui",falls_mobility:"Se déplace",falls_protection:"Protection",
  incident_what:"Ce qui s’est passé",incident_note:"Ce que vous avez vu et fait",
  opt_A:"Alerte",opt_C:"Confusion nouvelle",opt_V:"Réagit à la voix",opt_P:"Réagit à la douleur",opt_U:"Aucune réaction",
  opt_SHARP:"Aiguë",opt_DULL:"Sourde",opt_BURNING:"Brûlure",opt_CRAMPING:"Crampe",opt_PRESSING:"Pression",
  opt_MEDICINE_GIVEN:"Médicament donné (voir le tour)",opt_POSITION_CHANGED:"Position changée",opt_ICE_OR_HEAT:"Froid ou chaud",opt_DOCTOR_ASKED:"Médecin appelé",opt_NOTHING_NEEDED:"Rien de nécessaire",
  opt_ROOM_AIR:"Air ambiant",opt_NASAL_PRONGS:"Lunettes nasales",opt_FACE_MASK:"Masque facial",
  opt_BEFORE_MEAL:"Avant un repas",opt_AFTER_MEAL:"Après un repas",opt_FASTING:"À jeun",opt_RANDOM:"Au hasard",
  opt_NONE:"Aucune",opt_SUGAR_GIVEN:"Sucre donné",opt_INSULIN_PER_ORDER:"Insuline selon la prescription",
  opt_SURGICAL:"Chirurgicale",opt_CUT_OR_INJURY:"Coupure ou blessure",opt_BURN:"Brûlure",opt_PRESSURE_SORE:"Escarre",opt_ULCER:"Ulcère",
  opt_CLEAN_HEALING:"Propre, en cicatrisation",opt_RED_SWOLLEN:"Rouge et gonflée",opt_YELLOW_GREEN:"Jaune ou verte",opt_BLACK_TISSUE:"Tissu noir",opt_OPENED_UP:"Désunie",
  opt_CLEAR:"Clair",opt_BLOODY:"Sanglant",opt_PUS:"Pus",opt_NO:"Non",opt_YES:"Oui",
  opt_IN_12_HOURS:"Dans 12 heures",opt_TOMORROW:"Demain",opt_IN_2_DAYS:"Dans 2 jours",opt_IN_3_DAYS:"Dans 3 jours",
  opt_LEFT_HAND:"Main gauche",opt_RIGHT_HAND:"Main droite",opt_LEFT_ARM:"Bras gauche",opt_RIGHT_ARM:"Bras droit",
  opt_HEALTHY:"Saine",opt_RED:"Rouge",opt_SWOLLEN:"Gonflée",opt_PAINFUL:"Douloureuse",opt_LEAKING:"Fuit",
  opt_FLUSHED:"Rincée",opt_REPLACED:"Remplacée",opt_REMOVED:"Retirée",
  opt_LOW:"Faible",opt_MEDIUM:"Moyen",opt_HIGH:"Élevé",opt_BROKEN:"Lésée",
  opt_WALKS_ALONE:"Marche seul",opt_WALKS_WITH_HELP:"Marche avec aide",opt_STAYS_IN_BED:"Reste au lit",
  opt_BED_RAILS_UP:"Barrières relevées",opt_TURNED_REGULARLY:"Retourné selon le plan de soins",opt_CALL_BELL_IN_REACH:"Sonnette à portée",opt_NONE_NEEDED:"Aucune nécessaire",
  opt_FALL:"Chute",opt_BLEEDING:"Saignement",opt_CONVULSION:"Convulsion",opt_BREATHING_DIFFICULTY:"Difficulté à respirer",opt_LINE_PULLED_OUT:"Voie ou sonde arrachée",opt_FAMILY_CONCERN:"Inquiétude de la famille",opt_OTHER:"Autre",
  ward:"Service",loading:"Chargement…",denied:"Votre rôle ne permet pas de consulter ce service.",unavailable:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien à faire.",login:"Reconnectez-vous pour voir ce service.",noWards:"Aucun service n’est encore configuré.",
 },
});

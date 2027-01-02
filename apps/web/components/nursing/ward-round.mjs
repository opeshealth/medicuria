// Ward round at the bedside (drawings ward.js / ward2.js): one screen shared by the nurse and the doctor.
// Pure functions and the M10 client functions (they take the caller's nursing call, so they are tested without a browser);
// tested in tests/ward_round.test.mjs.
//
// What is recorded where:
//  - Vital signs, pain score, oxygen, blood sugar and fluid amounts are observations: they go through the existing M06 observation commands
//    (POST /api/clinical/longitudinal/{patient}/{encounter}/observation-commands). The record service decides admission, quarantine and alerts.
//  - Wound, drip line, falls and bedsores and "Something else" (incident) are ward-check entries (M10, V507):
//    POST /api/v1/clinical/nursing/encounters/{encounterId}/ward-check-entries. The server says whether the answers are worrying, from the
//    hospital's ward-round settings; the web never decides it.
//  - The checks each patient needs today and "Add a check" (with its reason) are the stay's ward-check list (M10, V507):
//    GET/POST /api/v1/clinical/nursing/encounters/{encounterId}/ward-checks, reached through the nursing proxy (/api/nursing/proxy/...).
//  - Alert limits are NOT in this file. A reading is "worrying" only when the hospital's reviewed CRITICAL observation policy raised an alert
//    (observation-alerts), when the platform's NEWS2 response (lib/triage-news.mjs, owner decision 12-12) is urgent or emergency, or when the
//    ward-check entry answer came back worrying from the server.
import {triageNews} from "../../lib/triage-news.mjs";
import {vitalSetDraft} from "../../lib/observations/vital-set.mjs";
import {glucoseToMmol} from "../../lib/triage/vital-range.mjs";
import {VITAL_FIELDS,canConfirm,impossible} from "../../lib/triage-vitals.mjs";

/**
 * Every check the round can offer, in the drawing's order of fields and choices. record: observation (existing M06 commands), entry (M10
 * ward-check entries; server = its kind there), notes (the doctor's progress note screen). initial: the choice the drawing shows first;
 * a field without one starts on "Choose". server: the kind in the M10 ward-check list.
 */
export const CHECKS=Object.freeze([
 {id:"vitals",record:"observation",server:"VITALS",fields:[
  {id:"temp",type:"number",unit:"°C",code:"BODY_TEMPERATURE",required:true,step:"0.1",min:0},
  {id:"sbp",type:"number",unit:"mmHg",code:"BP_SYSTOLIC",required:true,min:0},
  {id:"dbp",type:"number",unit:"mmHg",code:"BP_DIASTOLIC",required:true,min:0},
  {id:"hr",type:"number",unit:"/min",code:"HEART_RATE",required:true,min:0},
  {id:"rr",type:"number",unit:"/min",code:"RESPIRATORY_RATE",required:true,min:0},
  {id:"spo2",type:"number",unit:"%",code:"SPO2",required:true,min:0,max:100},
  {id:"avpu",type:"select",options:["A","V","P","U","C"],initial:"A",code:"CONSCIOUSNESS_AVPU",unit:"{AVPU}",required:true},
  {id:"onO2",type:"check"}]},
 {id:"wound",record:"entry",server:"WOUND",fields:[
  {id:"site",type:"text",required:true,maxLength:80},
  {id:"kind",type:"select",options:["SURGICAL","CUT_OR_INJURY","BURN","PRESSURE_SORE","ULCER"],required:true},
  {id:"length",type:"number",unit:"cm",required:true,min:0,max:100,step:"0.1"},
  {id:"width",type:"number",unit:"cm",required:true,min:0,max:100,step:"0.1"},
  {id:"depth",type:"number",unit:"cm",min:0,max:100,step:"0.1"},
  {id:"look",type:"select",options:["CLEAN_HEALING","RED_SWOLLEN","YELLOW_GREEN","BLACK_TISSUE","OPENED_UP"],required:true},
  {id:"exudate",type:"select",options:["NONE","CLEAR","BLOODY","PUS"],initial:"NONE",required:true},
  {id:"smell",type:"select",options:["NO","YES"],initial:"NO",required:true},
  {id:"pain",type:"number",unit:"/10",required:true,min:0,max:10,integer:true},
  {id:"dressing",type:"text",required:true,maxLength:80},
  {id:"nextChange",type:"select",options:["IN_12_HOURS","TOMORROW","IN_2_DAYS","IN_3_DAYS"],required:true}]},
 {id:"pain",record:"observation",server:"PAIN",fields:[
  {id:"score",type:"number",unit:"/10",code:"PAIN_SCORE",required:true,min:0,max:10},
  {id:"site",type:"text",required:true,maxLength:80},
  {id:"quality",type:"select",options:["SHARP","DULL","BURNING","CRAMPING","PRESSING"],initial:"SHARP",required:true},
  {id:"action",type:"select",options:["MEDICINE_GIVEN","POSITION_CHANGED","ICE_OR_HEAT","DOCTOR_ASKED","NOTHING_NEEDED"],initial:"MEDICINE_GIVEN",required:true}]},
 {id:"fluids",record:"observation",server:"FLUIDS",fields:[
  {id:"oral",type:"number",unit:"mL",code:"FLUID_INTAKE_ORAL",min:0},
  {id:"iv",type:"number",unit:"mL",code:"FLUID_INTAKE_IV",min:0},
  {id:"urine",type:"number",unit:"mL",code:"URINE_OUTPUT",min:0},
  {id:"other",type:"number",unit:"mL",code:"FLUID_OUTPUT_OTHER",min:0}]},
 {id:"drip",record:"entry",server:"DRIP_LINE",fields:[
  {id:"site",type:"select",options:["LEFT_HAND","RIGHT_HAND","LEFT_ARM","RIGHT_ARM"],initial:"LEFT_HAND",required:true},
  {id:"look",type:"select",options:["HEALTHY","RED","SWOLLEN","PAINFUL","LEAKING"],initial:"HEALTHY",required:true},
  {id:"running",type:"select",options:["YES","NO"],initial:"YES",required:true},
  {id:"action",type:"select",options:["NONE","FLUSHED","REPLACED","REMOVED"],initial:"NONE",required:true}]},
 {id:"oxygen",record:"observation",server:"OXYGEN",fields:[
  {id:"device",type:"select",options:["ROOM_AIR","NASAL_PRONGS","FACE_MASK"],initial:"ROOM_AIR",required:true},
  {id:"flow",type:"number",unit:"L/min",code:"OXYGEN_FLOW_RATE",required:true,min:0,step:"0.5"},
  {id:"spo2",type:"number",unit:"%",code:"SPO2",required:true,min:0,max:100}]},
 {id:"glucose",record:"observation",server:"BLOOD_SUGAR",fields:[
  {id:"value",type:"number",unit:"mmol/L",code:"BLOOD_GLUCOSE",required:true,min:0.5,max:50,step:"0.1"},
  {id:"timing",type:"select",options:["BEFORE_MEAL","AFTER_MEAL","FASTING","RANDOM"],initial:"BEFORE_MEAL",required:true},
  {id:"action",type:"select",options:["NONE","SUGAR_GIVEN","INSULIN_PER_ORDER","DOCTOR_ASKED"],initial:"NONE",required:true}]},
 {id:"falls",record:"entry",server:"FALLS_SKIN",fields:[
  {id:"fallRisk",type:"select",options:["LOW","MEDIUM","HIGH"],required:true},
  {id:"skin",type:"select",options:["HEALTHY","RED","BROKEN"],required:true},
  {id:"mobility",type:"select",options:["WALKS_ALONE","WALKS_WITH_HELP","STAYS_IN_BED"],initial:"WALKS_ALONE",required:true},
  {id:"protection",type:"select",options:["BED_RAILS_UP","TURNED_REGULARLY","CALL_BELL_IN_REACH","NONE_NEEDED"],initial:"BED_RAILS_UP",required:true}]},
 {id:"incident",record:"entry",server:"INCIDENT",fields:[
  {id:"what",type:"select",options:["FALL","BLEEDING","CONVULSION","BREATHING_DIFFICULTY","LINE_PULLED_OUT","FAMILY_CONCERN","OTHER"],required:true},
  {id:"note",type:"area",required:true,maxLength:1000}]},
 {id:"review",record:"notes",server:"DOCTOR_REVIEW",roles:["doctor"],fields:[]},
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
/** The key of a field in the one list of vital signs (lib/triage-vitals.mjs); undefined for a field that is no vital sign of it. */
const signOf=f=>f.code?VITAL_FIELDS.find(x=>x.code===f.code):undefined;
/** The fields whose value is unusual but possible: the person says once more that it is right, as at triage. */
export function unusualFields(kindId,values={}){
 return (checkOf(kindId)?.fields??[]).filter(f=>{const sign=signOf(f);return sign&&canConfirm(sign.key,values[f.id]);}).map(f=>f.id);
}
const filled=v=>typeof v==="boolean"?true:String(v??"").trim()!=="";

/**
 * Checks the form before anything is sent. Bounds here are only what a field means (a percentage, a 0-10 scale, no negative amount) and, for a
 * vital sign, what a living person can have: the one rule of every vital-sign form (lib/triage-vitals.mjs), which the service asks too. Alert limits
 * belong to the hospital's reviewed observation policies on the server.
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
   if((f.min!==undefined&&n<f.min)||(f.max!==undefined&&n>f.max)||(f.integer&&!Number.isInteger(n)))errors[f.id]="range";
   const sign=signOf(f);
   if(sign&&(impossible(sign.key,v)||sign.key==="oxygenFlow"&&n>sign.max))errors[f.id]="range";
  }
  if(f.type==="select"&&!f.options.includes(v))errors[f.id]="required";
  if((f.type==="text"||f.type==="area")&&String(v).trim().length>(f.maxLength??256))errors[f.id]="range";
 }
 if(kindId==="vitals"&&!errors.sbp&&!errors.dbp&&readNumber(values.dbp)>=readNumber(values.sbp))errors.dbp="dbpBelowSbp";
 if(kindId==="fluids"&&!["oral","iv","urine","other"].some(k=>filled(values[k])))errors.oral="oneAmount";
 if(kindId==="oxygen"&&values.device&&values.device!=="ROOM_AIR"&&!filled(values.flow)&&!errors.flow)errors.flow="flowNeeded";
 return {ok:Object.keys(errors).length===0,errors};
}

/** The values a form starts with: the choice the drawing shows first for each select that has one; everything else empty. */
export function initialValues(kindId){
 const check=checkOf(kindId);
 return Object.fromEntries((check?.fields??[]).filter(f=>f.initial!==undefined).map(f=>[f.id,f.initial]));
}

/**
 * The answers of a ward-check entry, in the closed form the server accepts (WardCheckAnswers): numbers as numbers, text trimmed, an empty
 * optional field left out. null for a check that is not a ward-check entry.
 */
export function entryAnswers(kindId,values={}){
 const check=checkOf(kindId);
 if(!check||check.record!=="entry")return null;
 const out={};
 for(const f of check.fields){
  const v=values[f.id];
  if(!filled(v))continue;
  out[f.id]=f.type==="number"?readNumber(v):String(v).trim();
 }
 return out;
}

const clip=(s,n)=>String(s??"").trim().replace(/\s+/g," ").slice(0,n);
const num=v=>String(readNumber(v));

/**
 * The typed answers in the units of the chart. Blood sugar is typed in the unit of the hospital's meters (setting glucoseUnit) and kept in mmol/L:
 * 1.1 g/L is a normal patient, 1.1 mmol/L a dangerous one. Every check of the form and every saved value uses these, never the typed ones.
 */
export function inChartUnits(kindId,values={},glucoseUnit="MMOL_L"){
 return kindId==="glucose"?{...values,value:glucoseToMmol(values.value,glucoseUnit)}:values;
}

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

/** The values that are in the record: a reading held for a second person (its code in held) is taken out, so no line calls it saved. */
export function withoutHeld(kindId,values={},held=[]){
 if(!held.length)return values;
 const out={...values};
 for(const f of checkOf(kindId)?.fields??[])if(f.code&&held.some(c=>c===f.code||f.code==="SPO2"&&c.startsWith("SPO2_")))out[f.id]="";
 return out;
}

/** The NEWS2 of a complete vital-signs entry, through the platform's one NEWS2 helper. null until every scored sign is typed. */
export function newsFor(values={},who){
 if(!validateCheck("vitals",values).ok)return null;
 return triageNews([
  {code:"RESPIRATORY_RATE",value:values.rr},{code:values.onO2===true?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR",value:values.spo2},
  {code:"BP_SYSTOLIC",value:values.sbp},{code:"HEART_RATE",value:values.hr},{code:"BODY_TEMPERATURE",value:values.temp},{code:"AVPU",value:values.avpu},
 ],who);
}

/**
 * The M06 command for one saved check: all its values together (lib/observations/vital-set.mjs).
 * newId makes the command and observation ids (uuidV4 in the browser). One draft is kept per intent so a retry after a lost reply resends
 * exactly the same command.
 */
export function buildCaptureDraft({entries,context,revision,source,boundary,measuredAt,newId}){
 return vitalSetDraft({entries:entries.map(x=>({...x,context:context?clip(context,256):null})),measuredAt,source,revision,boundary,newId});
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
/**
 * The bed of the open patient. was: the bed shown until now. When the patient (or that stay) is no longer among the beds of the ward, the page
 * keeps what it showed, so nothing typed is lost, and left says so; the bed's next patient is never taken in its place.
 */
export function bedInHand(list,open,was){
 if(!open)return {bed:null,left:false};
 const now=list.find(b=>b.patientId===open)??null,same=was?.patientId===open?was:null;
 if(!same)return {bed:now,left:false};
 return now?.encounterId===same.encounterId?{bed:now,left:false}:{bed:same,left:true};
}
export function nextBed(beds,patientId){
 const list=roundBeds(beds),i=list.findIndex(b=>b.patientId===patientId);
 return i>=0&&i<list.length-1?list[i+1]:null;
}

/**
 * The checks shown for one patient. plan: readWardChecks() answer. With a plan, its checks (once each, in the server's order) plus "Something
 * else" (the incident note), and the doctor's review for a doctor; due: the earliest due time of each listed check (null when none is set).
 * Without one (the read was refused or failed), every check the role may record is offered and planKnown is false, so the screen says why.
 */
export function checksFor(role,plan){
 const forRole=c=>!c.roles||c.roles.includes(role);
 if(plan?.phase==="ready"&&Array.isArray(plan.checks)){
  const listed=listedChecks(plan);
  const ids=[...listed.keys()].filter(k=>forRole(checkOf(k))&&k!=="incident"&&k!=="review");
  for(const k of ["incident","review"])if(forRole(checkOf(k)))ids.push(k);
  return {ids,planKnown:true,due:Object.fromEntries([...listed].filter(([k])=>k!=="incident"&&k!=="review").map(([k,c])=>[k,c.dueAt]))};
 }
 return {ids:CHECKS.filter(forRole).map(c=>c.id),planKnown:false,due:{}};
}
/** The plan's checks once per kind (first source in the server's order keeps its reason), with the earliest due time across sources. */
export function listedChecks(plan){
 const out=new Map();
 for(const c of plan?.phase==="ready"?plan.checks:[]){
  if(!checkOf(c.kind))continue;
  const old=out.get(c.kind);
  if(!old){out.set(c.kind,{...c,dueAt:c.dueAt??null});continue;}
  if(c.dueAt&&(!old.dueAt||Date.parse(c.dueAt)<Date.parse(old.dueAt)))out.set(c.kind,{...old,dueAt:c.dueAt});
 }
 return out;
}
/** "To check today" on the bed list: the listed checks a nurse records (not the incident note or the doctor's review), with their due time. */
export function toCheckToday(plan){
 return [...listedChecks(plan).values()].filter(c=>c.kind!=="incident"&&c.kind!=="review").map(c=>({kind:c.kind,dueAt:c.dueAt}));
}
/**
 * When a bed's vital signs are next due: the earlier of the time on its ward-check list (the ward round's own list) and the ward's round time.
 * undefined: the list was read and asks for no vital signs, and no round time is set. null: vital signs are asked for, but no time is set.
 */
export function vitalsTime(nextRoundDueAt,plan){
 const check=plan?.phase==="ready"?toCheckToday(plan).find(c=>c.kind==="vitals"):undefined;
 const times=[check?.dueAt,nextRoundDueAt].filter(x=>Number.isFinite(Date.parse(x??""))).sort((a,b)=>Date.parse(a)-Date.parse(b));
 return times[0]??(plan?.phase==="ready"&&!check?undefined:null);
}
/**
 * The set of vital signs that makes a bed "Done": the newest of the one saved on this page (here, with its readings) and the one kept on the bed board
 * (lastNews2At), so a reload or a colleague sees it too. null when a later round is past its time; without a set time a kept set counts for the hospital's
 * day it was taken on (dayOf). A set without a NEWS2 score (child, pregnancy) is not told apart from another round on the board.
 */
export function vitalsDone(row,here,now=Date.now(),dayOf=iso=>iso.slice(0,10)){
 const at=Date.parse(row.lastNews2At??""),due=Date.parse(row.nextRoundDueAt??"");
 const kept=Number.isFinite(at)&&dayOf(row.lastNews2At)===dayOf(new Date(now).toISOString())?{at,readings:Number.isFinite(row.lastNews2)?"NEWS2 "+row.lastNews2:""}:null;
 const last=here&&!(kept&&kept.at>here.at+60000)?here:kept; // the board notes the round moments after the page: the same set keeps its readings
 return last&&!(due<now&&due>last.at)?last:null;
}
/** Beds whose vital signs are past their time. null when none is past its time but a bed has no time set: that is never shown as 0. */
export function vitalsDueCount(times,now=Date.now()){
 const late=times.filter(x=>overdue(x,now)).length;
 return late||(times.includes(null)?null:0);
}
/** Doctor's orders on the bedside summary: the checks that come from an order, with the order's words. */
export function ordersOf(plan){
 return (plan?.phase==="ready"?plan.checks:[]).filter(c=>c.source==="ORDER"&&checkOf(c.kind)).map(c=>({kind:c.kind,reason:c.reason??null,dueAt:c.dueAt??null}));
}
/** Whether a due time has passed (a time on the clock, not a clinical rule). */
export function overdue(dueAt,now=Date.now()){const t=Date.parse(dueAt??"");return Number.isFinite(t)&&t<=now;}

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

// ---------------------------------------------------------------- M10 ward-check client functions
/**
 * Each takes call(method, route, body?) -> {ok:true,status,data} | {ok:false,status,error}: lib/nursing/client.ts nursingCall in the browser,
 * which goes through the same-origin nursing proxy (/api/nursing/proxy/<route>), sends the CSRF header on POST and never sends scope.
 * Routes are the ones of contracts/openapi/medicuria-m10-nursing-v1.json (V507) and of lib/nursing/proxy-policy.ts.
 */
export const WARD_CHECK_ROUTES=Object.freeze({
 checks:id=>"encounters/"+String(id).toLowerCase()+"/ward-checks",
 entries:id=>"encounters/"+String(id).toLowerCase()+"/ward-check-entries",
 settings:()=>"ward-round-settings",
});
/** The doctor call that still has no API: a worry with no observation alert to escalate (a NEWS2 response, or a ward-check entry). */
export const MISSING_API=Object.freeze({
 doctorCall:{method:"POST",path:"/api/v1/clinical/nursing/encounters/{encounterId}/doctor-calls",permission:"nursing_task:write",
  request:"{commandId,reason:NEWS2_URGENT|NEWS2_EMERGENCY|WARD_CHECK,observationIds[],entryId|null}",response:"{callId,route:RESPONSIBLE_CLINICIAN|ON_DUTY_TEAM,handoff:NOT_SENT|PENDING|ACCEPTED}"},
});

const SERVER_TO_ID=Object.freeze(Object.fromEntries(CHECKS.map(c=>[c.server,c.id])));
export const serverKind=id=>checkOf(id)?.server??null;
export const kindOfServer=k=>SERVER_TO_ID[k]??null;

/**
 * What a refused or failed answer means for the person at the bed. Never "nothing to do": every failure is named.
 * off: the nursing module is switched off for this hospital (503 module_not_authorized / cell_not_integrated).
 */
export function failureOf(result){
 const s=result?.status,e=String(result?.error??"");
 if(e==="offline")return "offline";
 if(s===401)return "login";
 if(s===403)return "denied";
 if(s===503&&(e==="module_not_authorized"||e==="cell_not_integrated"))return "off";
 if(s===409){
  if(e==="version_conflict")return "conflict";
  if(e==="already_listed")return "already";
  if(e==="encounter_not_in_bed")return "notInBed";
  if(e==="command_id_reused")return "reused";
  return "conflict";
 }
 if(s===404)return "notFound";
 if(s===400||s===422)return "invalid";
 return "unavailable";
}
/** A definite answer (the server took or refused the command); anything else may have been applied, so the same command is sent again. */
export const definite=result=>!!result&&(result.ok||[400,401,403,404,409,422].includes(result.status));

/** The stay's checks as the screen uses them, or a failure. Unknown kinds and malformed rows are left out, never guessed. */
export function planOf(result){
 if(!result?.ok)return {phase:failureOf(result)};
 const d=result.data??{};
 if(!Number.isSafeInteger(d.version)||!Array.isArray(d.checks))return {phase:"unavailable"};
 const checks=d.checks.map(c=>({kind:kindOfServer(c?.kind),source:String(c?.source??""),dueAt:typeof c?.dueAt==="string"?c.dueAt:null,reason:typeof c?.reason==="string"?c.reason:null}))
  .filter(c=>c.kind);
 return {phase:"ready",version:d.version,admissionReason:typeof d.admissionReason==="string"&&d.admissionReason.trim()?d.admissionReason.trim():null,checks};
}
/** GET the checks a patient needs today (care plan, doctor's orders, the hospital's per-diagnosis checks, added checks). */
export async function readWardChecks(call,encounterId){
 if(!validId(encounterId))return {phase:"notFound"};
 return planOf(await call("GET",WARD_CHECK_ROUTES.checks(encounterId)));
}
/**
 * The same checks for every stay of one list, in one read: {encounterId: plan}. A stay the service could not read has its failure, never an
 * empty plan. null when the service does not know this read (404 or 400): the caller then asks stay by stay.
 */
export async function readWardChecksTogether(call,encounterIds){
 const ids=encounterIds.filter(validId).map(x=>x.toLowerCase());
 if(!ids.length)return {};
 const r=await call("GET","ward-checks",undefined,"encounters="+ids.join(","));
 if(!r?.ok)return [400,404].includes(r?.status)?null:Object.fromEntries(encounterIds.map(id=>[id,{phase:failureOf(r)}]));
 const items=new Map((Array.isArray(r.data?.items)?r.data.items:[]).map(x=>[String(x?.encounterId).toLowerCase(),x]));
 return Object.fromEntries(encounterIds.map(id=>{const x=items.get(id.toLowerCase());return [id,x?.wardChecks?planOf({ok:true,data:x.wardChecks}):{phase:x?.code==="not_found"?"notFound":x?.code==="encounter_not_in_bed"?"notInBed":"unavailable"}];}));
}
/**
 * POST a check to one patient with its reason. body: {commandId, expectedVersion, kind (screen id), reason}. The same commandId is sent again
 * after a lost reply, so the check is never added twice. Answers {ok:true, plan} or {ok:false, failure, definite}.
 */
export async function addWardCheck(call,encounterId,body){
 const kind=serverKind(body?.kind);
 if(!validId(encounterId)||!kind||reasonError(body?.reason))return {ok:false,failure:"invalid",definite:true};
 const r=await call("POST",WARD_CHECK_ROUTES.checks(encounterId),{commandId:body.commandId,expectedVersion:body.expectedVersion,kind,reason:String(body.reason).trim()});
 if(r?.ok){const plan=planOf(r);return plan.phase==="ready"?{ok:true,plan}:{ok:false,failure:"unavailable",definite:false};}
 return {ok:false,failure:failureOf(r),definite:definite(r)};
}
/**
 * POST a wound, drip line, falls and bedsores or incident entry. body: {commandId, kind (screen id), recordedAt, values}. The server answers
 * whether it is worrying and why (reason codes from the hospital's settings). Answers {ok:true, entry} or {ok:false, failure, definite}.
 */
export async function recordWardCheckEntry(call,encounterId,body){
 const kind=serverKind(body?.kind),answers=entryAnswers(body?.kind,body?.values);
 if(!validId(encounterId)||!answers||!kind)return {ok:false,failure:"invalid",definite:true};
 const r=await call("POST",WARD_CHECK_ROUTES.entries(encounterId),{commandId:body.commandId,kind,recordedAt:body.recordedAt,answers});
 if(r?.ok){
  const d=r.data??{};
  if(typeof d.entryId!=="string"||typeof d.worrying!=="boolean")return {ok:false,failure:"unavailable",definite:false};
  return {ok:true,entry:{entryId:d.entryId,recordedAt:typeof d.recordedAt==="string"?d.recordedAt:body.recordedAt,worrying:d.worrying,
   reasons:Array.isArray(d.reasons)?d.reasons.filter(x=>typeof x==="string"):[]}};
 }
 return {ok:false,failure:failureOf(r),definite:definite(r)};
}
/**
 * GET the wound, drip line, falls and incident entries of a stay (kind: the screen's own id). null when they could not be read, which is never
 * "none"; more: older entries exist that this answer does not hold.
 */
export async function readWardCheckEntries(call,encounterId){
 if(!validId(encounterId))return null;
 const r=await call("GET",WARD_CHECK_ROUTES.entries(encounterId));
 if(!r?.ok||String(r.data?.encounterId??"").toLowerCase()!==String(encounterId).toLowerCase()||!Array.isArray(r.data.items))return null;
 const items=r.data.items.map(x=>({entryId:x?.entryId,kind:kindOfServer(x?.kind),recordedAt:x?.recordedAt,recordedBy:typeof x?.recordedBy==="string"?x.recordedBy:null,
  answers:x?.answers&&typeof x.answers==="object"?x.answers:{},worrying:x?.worrying===true,reasons:Array.isArray(x?.reasons)?x.reasons.filter(y=>typeof y==="string"):[]}));
 return items.some(x=>typeof x.entryId!=="string"||!x.kind||typeof x.recordedAt!=="string")?null:{items,more:r.data.truncated===true};
}
/**
 * Checks of the list that were already made today, by anyone, so that the next nurse is not asked again. Only a check with no time of its own
 * (one asked for by the diagnosis): one with a time is moved on by the service itself. made: [{kind, day}] from the chart; today: the hospital's day.
 */
export function madeToday(plan,made,today){
 const untimed=new Set((plan?.phase==="ready"?toCheckToday(plan):[]).filter(c=>!c.dueAt).map(c=>c.kind));
 return new Set(made.filter(m=>today&&m.day===today&&untimed.has(m.kind)).map(m=>m.kind));
}
/** GET the hospital's ward-round settings in force (read only here; administrators change them in the settings screen). */
export async function readWardRoundSettings(call){
 const r=await call("GET",WARD_CHECK_ROUTES.settings());
 if(!r?.ok)return {phase:failureOf(r)};
 const d=r.data??{};
 return Number.isSafeInteger(d.version)?{phase:"ready",version:d.version,worryingRules:Array.isArray(d.worryingRules)?d.worryingRules:[]}:{phase:"unavailable"};
}
/** Words for a worrying reason code. A code the hospital added without words is shown as written, never dropped. */
export function reasonWords(code,lang){
 const t=WARD_ROUND_TEXT[lang]??WARD_ROUND_TEXT.en;
 return t["reason_"+code]??String(code).toLowerCase().replace(/_/g," ");
}
/** Tell the doctor when the worry has no observation alert to escalate. No API yet (MISSING_API.doctorCall). */
export async function requestDoctorCall(_encounterId,_body){return {ok:false,error:"not_available_yet"};}

// ---------------------------------------------------------------- words (English as drawn; French awaits a native clinical reviewer)
export const WARD_ROUND_TEXT=Object.freeze({
 en:{
  title:"Ward round",intro:"Bed by bed. Record what you find; it goes on the patient's chart under your name.",
  wardAndBed:"Ward and bed",bed:"Bed",patient:"Patient",inFor:"In for",dayN:"day {n}",toCheck:"To check today",lastEntry:"Last entry",action:"Action",
  useOffline:"Use without connection",offlineLater:"Without a connection you can still read the round on this screen, but checks cannot be recorded until you are connected again. Nothing is kept on this device.",
  searchList:"Search this list",shownOf:"{n} of {t}",noMatch:"No bed matches this search.",printSheet:"Print round sheet",printLater:"The round sheet is printed from the round you have read.",
  checksLeft:"Checks still to do",byBed:"By bed",warningScore:"Warning score",
  seePatient:"See patient",back:"Ward round",nextBed:"Next bed",noBeds:"No occupied beds with a stay on this ward.",
  nothingYet:"Nothing yet",nothingListed:"Nothing listed",overdue:"overdue",planUnread:"Could not be read",notListed:"Not recorded",
  allergy:"Allergy",allergyNone:"No known allergy",
  checking:"What are you checking?",planFor:"Only the checks for: {r}",planForStay:"Only the checks for this stay.",
  plan_denied:"Your role cannot read this patient's check list, so every check is offered.",
  plan_off:"The ward check list is switched off for this hospital (nursing module not enabled), so every check is offered.",
  plan_unavailable:"The check list could not be read, so every check is offered. This does not mean nothing is due.",
  plan_login:"Sign in again to read the check list. Every check is offered meanwhile.",plan_offline:"No connection: the check list could not be read. Every check is offered.",
  plan_notFound:"This stay has no ward check list (it is not in a bed). Every check is offered.",plan_notInBed:"This stay is not in a bed, so it has no ward check list. Every check is offered.",
  plan_conflict:"The check list could not be read. Every check is offered.",plan_already:"The check list could not be read. Every check is offered.",plan_invalid:"The check list could not be read. Every check is offered.",plan_reused:"The check list could not be read. Every check is offered.",
  due:"due",dueAt:"{k} due {t}",orders:"Doctor's orders",
  addCheck:"Add a check",addKind:"New problem to check",addReason:"Why it is needed",addSave:"Add to this patient",addChoose:"Choose the check and say why",
  addNeedsPlan:"The check list must be read before a check can be added.",added:"Added to this patient's checks.",
  fail_conflict:"Someone changed this patient's check list. It has been read again: check it and add again.",fail_already:"This check is already on the list.",
  fail_denied:"Your role cannot do this.",fail_off:"Ward checks are switched off for this hospital (nursing module not enabled).",
  fail_unavailable:"Not confirmed. Press again: the same entry is sent, never a second one.",fail_notInBed:"This stay is no longer in a bed.",
  fail_invalid:"Refused: check the values and try again.",fail_login:"Sign in again, then press again.",fail_offline:"No connection. Nothing was recorded.",
  fail_reused:"This entry was already sent with other values. Close the form and record it again.",fail_notFound:"This patient's stay was not found.",
  medicines:"Medicines",review:"Doctor's review",
  save:"Save to chart",saving:"Saving…",cancel:"Cancel",fillIn:"Fill in: {f}",looksWrong:"{f} looks wrong. Check and retype.",unusual:"{f} is unusual. Correct it, or press Save again if it is right.",
  saved:"Saved to the chart",refused:"Not recorded: the chart refused this entry. Check the values and the patient's chart before trying again.",
  uncertain:"The save could not be confirmed. Press Save again: the same entry is sent, never a second one.",
  otherPerson:"Someone else has signed in since these values were typed. They were cleared and nothing was recorded. Enter your own values.",
  verifyFailed:"Could not check the patient's stay. Nothing was recorded.",offline:"No connection. Nothing was recorded.",
  worrying:"Worrying",worryCritical:"outside the hospital's alert limits",worryNews:"warning score {n}",
  tellDoctor:"Tell the doctor now",telling:"Sending…",told:"Sent to the doctor or the on-duty team. This is not yet an acknowledgement by a person.",
  tellRefused:"Your role cannot send this alert. Call the doctor directly.",tellFailed:"Not sent. Call the doctor directly, then try again.",
  tellUnavailable:"Calling the doctor from here is not available yet for this worry. Call the doctor directly.",
  alertUnread:"The alert check could not be read. Do not assume the value is normal.",
  chart:"Chart today and before",nothingSaved:"Nothing recorded yet.",you:"You",fullChart:"All readings",
  fluidsLine:"In {i} mL · Out {o} mL",
  required:"Required",errNumber:"Type a number",errRange:"Outside what this field can hold",errDbp:"BP bottom must be lower than BP top",errOneAmount:"Enter at least one amount",errFlow:"Enter the flow for prongs or a mask",
  reasonShort:"Say why in at least 3 characters",reasonLong:"At most 300 characters",choose:"Choose",
  check_vitals:"Vital signs",check_pain:"Pain",check_oxygen:"Oxygen",check_glucose:"Blood sugar",check_fluids:"Fluids",check_wound:"Wound care",check_drip:"Drip line",check_falls:"Falls and bedsores",check_incident:"Something else",check_review:"Doctor's review",
  vitals_temp:"Temperature (°C)",vitals_sbp:"BP top (mmHg)",vitals_dbp:"BP bottom (mmHg)",vitals_hr:"Pulse",vitals_rr:"Breathing per minute",vitals_spo2:"SpO₂ (%)",vitals_avpu:"Awake and aware",vitals_onO2:"On oxygen",
  pain_score:"Score (0 to 10)",pain_site:"Where",pain_quality:"Feels",pain_action:"What was done",
  oxygen_device:"Given by",oxygen_flow:"Litres per minute",oxygen_spo2:"SpO₂ now (%)",
  glucose_value:"Glucose (mmol/L)",glucose_timing:"Taken",glucose_action:"Action",
  fluids_oral:"Drunk (mL)",fluids_iv:"Given by drip (mL)",fluids_urine:"Urine (mL)",fluids_other:"Vomit, drain or other loss (mL)",
  wound_site:"Where on the body",wound_kind:"Kind",wound_length:"Length (cm)",wound_width:"Width (cm)",wound_depth:"Depth (cm)",wound_look:"Looks",wound_exudate:"Fluid",wound_smell:"Bad smell",wound_pain:"Pain (0 to 10)",wound_dressing:"Dressing used",wound_nextChange:"Next change",
  drip_site:"Line is in",drip_look:"Site looks",drip_running:"Drip is running",drip_action:"Action",
  falls_fallRisk:"Risk of falling",falls_skin:"Skin over bones",falls_mobility:"Moves",falls_protection:"Protection",
  incident_what:"What happened",incident_note:"What you saw and did",
  opt_A:"Alert",opt_C:"New confusion",opt_V:"Responds to voice",opt_P:"Responds to pain",opt_U:"Unresponsive",
  opt_SHARP:"Sharp",opt_DULL:"Dull",opt_BURNING:"Burning",opt_CRAMPING:"Cramping",opt_PRESSING:"Pressing",
  opt_MEDICINE_GIVEN:"Medicine given (see round)",opt_POSITION_CHANGED:"Position changed",opt_ICE_OR_HEAT:"Ice or heat",opt_DOCTOR_ASKED:"Doctor asked",opt_NOTHING_NEEDED:"Nothing needed",
  opt_ROOM_AIR:"Room air",opt_NASAL_PRONGS:"Nasal prongs",opt_FACE_MASK:"Face mask",
  opt_BEFORE_MEAL:"Before a meal",opt_AFTER_MEAL:"After a meal",opt_FASTING:"Fasting",opt_RANDOM:"Random",
  opt_NONE:"None",opt_SUGAR_GIVEN:"Sugar given",opt_INSULIN_PER_ORDER:"Insulin per order",
  opt_SURGICAL:"Surgical",opt_CUT_OR_INJURY:"Cut or injury",opt_BURN:"Burn",opt_PRESSURE_SORE:"Pressure sore",opt_ULCER:"Ulcer",
  opt_CLEAN_HEALING:"Clean and healing",opt_RED_SWOLLEN:"Red and swollen",opt_YELLOW_GREEN:"Yellow or green",opt_BLACK_TISSUE:"Black tissue",opt_OPENED_UP:"Opened up",
  opt_CLEAR:"Clear",opt_BLOODY:"Bloody",opt_PUS:"Pus",opt_NO:"No",opt_YES:"Yes",
  opt_IN_12_HOURS:"In 12 hours",opt_TOMORROW:"Tomorrow",opt_IN_2_DAYS:"In 2 days",opt_IN_3_DAYS:"In 3 days",
  opt_LEFT_HAND:"Left hand",opt_RIGHT_HAND:"Right hand",opt_LEFT_ARM:"Left arm",opt_RIGHT_ARM:"Right arm",
  opt_HEALTHY:"Healthy",opt_RED:"Red",opt_SWOLLEN:"Swollen",opt_PAINFUL:"Painful",opt_LEAKING:"Leaking",
  opt_FLUSHED:"Flushed",opt_REPLACED:"Replaced",opt_REMOVED:"Removed",
  opt_LOW:"Low",opt_MEDIUM:"Medium",opt_HIGH:"High",opt_BROKEN:"Broken",
  opt_WALKS_ALONE:"Walks alone",opt_WALKS_WITH_HELP:"Walks with help",opt_STAYS_IN_BED:"Stays in bed",
  opt_BED_RAILS_UP:"Bed rails up",opt_TURNED_REGULARLY:"Turn every 2 hours",opt_CALL_BELL_IN_REACH:"Call bell in reach",opt_NONE_NEEDED:"None needed",
  opt_FALL:"Fall",opt_BLEEDING:"Bleeding",opt_CONVULSION:"Convulsion",opt_BREATHING_DIFFICULTY:"Breathing difficulty",opt_LINE_PULLED_OUT:"Line or tube pulled out",opt_FAMILY_CONCERN:"Family concern",opt_OTHER:"Other",
  reason_WOUND_SIGNS_OF_INFECTION:"possible wound infection",reason_WOUND_NECROTIC_TISSUE:"black tissue in the wound",reason_WOUND_DEHISCENCE:"wound opened up",
  reason_WOUND_PURULENT_EXUDATE:"pus from the wound",reason_WOUND_MALODOUR:"bad smell from the wound",reason_WOUND_SEVERE_PAIN:"severe wound pain",
  reason_DRIP_SITE_PHLEBITIS_SIGNS:"drip line problem: red, swollen or painful",reason_DRIP_SITE_INFILTRATION:"drip line problem: leaking",reason_DRIP_NOT_RUNNING:"drip line problem: not running",
  reason_HIGH_FALL_RISK:"high risk of falling",reason_PRESSURE_INJURY_RED_SKIN:"red skin over bones",reason_PRESSURE_INJURY_BROKEN_SKIN:"broken skin: start wound care",reason_INCIDENT_REPORTED:"incident reported",
  ward:"Ward",loading:"Loading…",denied:"Your role cannot view this ward.",unavailable:"Could not be read. This does not mean there is nothing to do.",login:"Sign in again to see this ward.",noWards:"No ward has been created yet. The ward manager or the hospital administrator adds the wards and their beds on the Bed board.",tryAgain:"Try again",
 },
 fr:{
  title:"Tour de salle",intro:"Lit par lit. Ce que vous saisissez va au dossier sous votre nom.",
  wardAndBed:"Service et lit",bed:"Lit",patient:"Patient",inFor:"Motif",dayN:"jour {n}",toCheck:"À contrôler",lastEntry:"Dernière saisie",action:"Action",
  useOffline:"Utiliser sans connexion",offlineLater:"Sans connexion, vous pouvez encore lire la tournée sur cet écran, mais les contrôles ne peuvent pas être enregistrés avant le retour de la connexion. Rien n’est gardé sur cet appareil.",
  searchList:"Chercher dans la liste",shownOf:"{n} sur {t}",noMatch:"Aucun lit ne correspond à cette recherche.",printSheet:"Imprimer la feuille de tour",printLater:"La feuille de tournée est imprimée depuis la tournée que vous avez lue.",
  checksLeft:"Contrôles restants",byBed:"Par lit",warningScore:"Score d’alerte",
  seePatient:"Voir le patient",back:"Tour de salle",nextBed:"Lit suivant",noBeds:"Aucun lit occupé avec un séjour dans ce service.",
  nothingYet:"Rien pour l’instant",nothingListed:"Rien de prévu",overdue:"en retard",planUnread:"Lecture impossible",notListed:"Non renseigné",
  allergy:"Allergie",allergyNone:"Aucune allergie connue",
  checking:"Que contrôlez-vous ?",planFor:"Contrôles liés à : {r}",planForStay:"Seulement les surveillances de ce séjour.",
  plan_denied:"Votre rôle ne permet pas de lire la liste des surveillances de ce patient : toutes les surveillances sont proposées.",
  plan_off:"La liste des surveillances est désactivée pour cet hôpital (module infirmier non activé) : toutes les surveillances sont proposées.",
  plan_unavailable:"La liste des surveillances n’a pas pu être lue : toutes sont proposées. Cela ne signifie pas que rien n’est à faire.",
  plan_login:"Reconnectez-vous pour lire la liste des surveillances. Toutes sont proposées en attendant.",plan_offline:"Pas de connexion : la liste des surveillances n’a pas pu être lue. Toutes sont proposées.",
  plan_notFound:"Ce séjour n’a pas de liste de surveillances (il n’est pas dans un lit). Toutes sont proposées.",plan_notInBed:"Ce séjour n’est pas dans un lit : il n’a pas de liste de surveillances. Toutes sont proposées.",
  plan_conflict:"La liste des surveillances n’a pas pu être lue. Toutes sont proposées.",plan_already:"La liste des surveillances n’a pas pu être lue. Toutes sont proposées.",plan_invalid:"La liste des surveillances n’a pas pu être lue. Toutes sont proposées.",plan_reused:"La liste des surveillances n’a pas pu être lue. Toutes sont proposées.",
  due:"à faire",dueAt:"{k} à {t}",orders:"Prescriptions médicales",
  addCheck:"Ajouter un contrôle",addKind:"Nouveau problème à contrôler",addReason:"Pourquoi",addSave:"Ajouter à ce patient",addChoose:"Choisissez la surveillance et dites pourquoi",
  addNeedsPlan:"La liste des surveillances doit être lue avant d’en ajouter une.",added:"Ajoutée aux surveillances de ce patient.",
  fail_conflict:"Quelqu’un a modifié la liste des surveillances de ce patient. Elle a été relue : vérifiez-la et ajoutez de nouveau.",fail_already:"Cette surveillance est déjà dans la liste.",
  fail_denied:"Votre rôle ne permet pas de faire cela.",fail_off:"Les surveillances du service sont désactivées pour cet hôpital (module infirmier non activé).",
  fail_unavailable:"Non confirmé. Appuyez de nouveau : la même saisie est renvoyée, jamais une seconde.",fail_notInBed:"Ce séjour n’est plus dans un lit.",
  fail_invalid:"Refusé : vérifiez les valeurs et réessayez.",fail_login:"Reconnectez-vous, puis appuyez de nouveau.",fail_offline:"Pas de connexion. Rien n’a été enregistré.",
  fail_reused:"Cette saisie a déjà été envoyée avec d’autres valeurs. Fermez le formulaire et saisissez de nouveau.",fail_notFound:"Le séjour de ce patient est introuvable.",
  medicines:"Médicaments",review:"Visite du médecin",
  save:"Enregistrer au dossier",saving:"Enregistrement…",cancel:"Annuler",fillIn:"À remplir : {f}",looksWrong:"{f} semble faux. Vérifiez et ressaisissez.",unusual:"{f} est inhabituel. Corrigez, ou appuyez de nouveau sur Enregistrer si c’est juste.",
  saved:"Enregistré au dossier",refused:"Non enregistré : le dossier a refusé cette saisie. Vérifiez les valeurs et le dossier du patient avant de réessayer.",
  uncertain:"L’enregistrement n’a pas pu être confirmé. Appuyez de nouveau sur Enregistrer : la même saisie est renvoyée, jamais une seconde.",
  otherPerson:"Une autre personne s’est connectée depuis la saisie de ces valeurs. Elles ont été effacées et rien n’a été enregistré. Saisissez vos propres valeurs.",
  verifyFailed:"Impossible de vérifier le séjour du patient. Rien n’a été enregistré.",offline:"Pas de connexion. Rien n’a été enregistré.",
  worrying:"Inquiétant",worryCritical:"en dehors des limites d’alerte de l’hôpital",worryNews:"score d’alerte {n}",
  tellDoctor:"Prévenir le médecin maintenant",telling:"Envoi…",told:"Envoyé au médecin ou à l’équipe de garde. Ce n’est pas encore une prise en compte par une personne.",
  tellRefused:"Votre rôle ne permet pas d’envoyer cette alerte. Appelez directement le médecin.",tellFailed:"Non envoyé. Appelez directement le médecin, puis réessayez.",
  tellUnavailable:"Prévenir le médecin d’ici n’est pas encore disponible pour cette inquiétude. Appelez directement le médecin.",
  alertUnread:"La vérification d’alerte n’a pas pu être lue. Ne supposez pas que la valeur est normale.",
  chart:"Dossier, aujourd’hui et avant",nothingSaved:"Rien de saisi.",you:"Vous",fullChart:"Toutes les mesures",
  fluidsLine:"Entrées {i} mL · Sorties {o} mL",
  required:"Obligatoire",errNumber:"Saisissez un nombre",errRange:"Hors de ce que ce champ peut contenir",errDbp:"La diastolique doit être inférieure à la systolique",errOneAmount:"Saisissez au moins une quantité",errFlow:"Saisissez le débit pour lunettes ou masque",
  reasonShort:"Indiquez le motif en 3 caractères au moins",reasonLong:"300 caractères au plus",choose:"Choisir",
  check_vitals:"Signes vitaux",check_pain:"Douleur",check_oxygen:"Oxygène",check_glucose:"Glycémie",check_fluids:"Liquides",check_wound:"Soins de plaie",check_drip:"Perfusion",check_falls:"Chutes et escarres",check_incident:"Autre chose",check_review:"Visite du médecin",
  vitals_temp:"Température (°C)",vitals_sbp:"TA systolique (mmHg)",vitals_dbp:"TA diastolique (mmHg)",vitals_hr:"Pouls",vitals_rr:"Respirations par minute",vitals_spo2:"SpO₂ (%)",vitals_avpu:"Conscience",vitals_onO2:"Sous oxygène",
  pain_score:"Score (0 à 10)",pain_site:"Lieu",pain_quality:"Type",pain_action:"Ce qui a été fait",
  oxygen_device:"Apport par",oxygen_flow:"Litres par minute",oxygen_spo2:"SpO₂ actuelle (%)",
  glucose_value:"Glycémie (mmol/L)",glucose_timing:"Prise",glucose_action:"Action",
  fluids_oral:"Bu (mL)",fluids_iv:"Perfusé (mL)",fluids_urine:"Urines (mL)",fluids_other:"Vomissements, drain, autres pertes (mL)",
  wound_site:"Endroit du corps",wound_kind:"Nature",wound_length:"Longueur (cm)",wound_width:"Largeur (cm)",wound_depth:"Profondeur (cm)",wound_look:"Aspect",wound_exudate:"Écoulement",wound_smell:"Mauvaise odeur",wound_pain:"Douleur (0 à 10)",wound_dressing:"Pansement utilisé",wound_nextChange:"Prochain changement",
  drip_site:"Voie posée",drip_look:"Aspect du point",drip_running:"La perfusion coule",drip_action:"Action",
  falls_fallRisk:"Risque de chute",falls_skin:"Peau sur les os",falls_mobility:"Mobilité",falls_protection:"Protection",
  incident_what:"Ce qui s’est passé",incident_note:"Ce que vous avez vu et fait",
  opt_A:"Éveillé",opt_C:"Confusion nouvelle",opt_V:"Répond à la voix",opt_P:"Répond à la douleur",opt_U:"Ne répond pas",
  opt_SHARP:"Vive",opt_DULL:"Sourde",opt_BURNING:"Brûlure",opt_CRAMPING:"Crampes",opt_PRESSING:"Oppressante",
  opt_MEDICINE_GIVEN:"Médicament donné (voir tournée)",opt_POSITION_CHANGED:"Position changée",opt_ICE_OR_HEAT:"Froid ou chaud",opt_DOCTOR_ASKED:"Médecin consulté",opt_NOTHING_NEEDED:"Rien à faire",
  opt_ROOM_AIR:"Air ambiant",opt_NASAL_PRONGS:"Lunettes nasales",opt_FACE_MASK:"Masque",
  opt_BEFORE_MEAL:"Avant repas",opt_AFTER_MEAL:"Après repas",opt_FASTING:"À jeun",opt_RANDOM:"À tout moment",
  opt_NONE:"Aucune",opt_SUGAR_GIVEN:"Sucre donné",opt_INSULIN_PER_ORDER:"Insuline selon prescription",
  opt_SURGICAL:"Chirurgicale",opt_CUT_OR_INJURY:"Coupure ou blessure",opt_BURN:"Brûlure",opt_PRESSURE_SORE:"Escarre",opt_ULCER:"Ulcère",
  opt_CLEAN_HEALING:"Propre, cicatrise",opt_RED_SWOLLEN:"Rouge et gonflée",opt_YELLOW_GREEN:"Jaune ou verte",opt_BLACK_TISSUE:"Tissu noir",opt_OPENED_UP:"Désunie",
  opt_CLEAR:"Clair",opt_BLOODY:"Sanglant",opt_PUS:"Pus",opt_NO:"Non",opt_YES:"Oui",
  opt_IN_12_HOURS:"Dans 12 heures",opt_TOMORROW:"Demain",opt_IN_2_DAYS:"Dans 2 jours",opt_IN_3_DAYS:"Dans 3 jours",
  opt_LEFT_HAND:"Main gauche",opt_RIGHT_HAND:"Main droite",opt_LEFT_ARM:"Bras gauche",opt_RIGHT_ARM:"Bras droit",
  opt_HEALTHY:"Saine",opt_RED:"Rouge",opt_SWOLLEN:"Gonflé",opt_PAINFUL:"Douloureux",opt_LEAKING:"Fuit",
  opt_FLUSHED:"Rincée",opt_REPLACED:"Remplacée",opt_REMOVED:"Retirée",
  opt_LOW:"Faible",opt_MEDIUM:"Moyen",opt_HIGH:"Élevé",opt_BROKEN:"Lésée",
  opt_WALKS_ALONE:"Marche seul",opt_WALKS_WITH_HELP:"Marche avec aide",opt_STAYS_IN_BED:"Reste au lit",
  opt_BED_RAILS_UP:"Barrières relevées",opt_TURNED_REGULARLY:"Retourner toutes les 2 heures",opt_CALL_BELL_IN_REACH:"Sonnette à portée",opt_NONE_NEEDED:"Aucune nécessaire",
  opt_FALL:"Chute",opt_BLEEDING:"Saignement",opt_CONVULSION:"Convulsion",opt_BREATHING_DIFFICULTY:"Gêne respiratoire",opt_LINE_PULLED_OUT:"Voie ou sonde arrachée",opt_FAMILY_CONCERN:"Inquiétude de la famille",opt_OTHER:"Autre",
  reason_WOUND_SIGNS_OF_INFECTION:"infection possible de la plaie",reason_WOUND_NECROTIC_TISSUE:"tissu noir dans la plaie",reason_WOUND_DEHISCENCE:"plaie désunie",
  reason_WOUND_PURULENT_EXUDATE:"pus dans la plaie",reason_WOUND_MALODOUR:"mauvaise odeur de la plaie",reason_WOUND_SEVERE_PAIN:"douleur forte de la plaie",
  reason_DRIP_SITE_PHLEBITIS_SIGNS:"problème de voie veineuse : rouge, gonflée ou douloureuse",reason_DRIP_SITE_INFILTRATION:"problème de voie veineuse : fuite",reason_DRIP_NOT_RUNNING:"problème de voie veineuse : ne coule pas",
  reason_HIGH_FALL_RISK:"risque de chute élevé",reason_PRESSURE_INJURY_RED_SKIN:"peau rouge sur les points d’appui",reason_PRESSURE_INJURY_BROKEN_SKIN:"peau lésée : commencer le soin de plaie",reason_INCIDENT_REPORTED:"incident signalé",
  ward:"Service",loading:"Chargement…",denied:"Votre rôle ne permet pas de consulter ce service.",unavailable:"Lecture impossible. Cela ne signifie pas qu’il n’y a rien à faire.",login:"Reconnectez-vous pour voir ce service.",noWards:"Aucun service n’est encore créé. Le responsable du service ou l’administrateur de l’hôpital ajoute les services et leurs lits sur le tableau des lits.",tryAgain:"Réessayer",
 },
});

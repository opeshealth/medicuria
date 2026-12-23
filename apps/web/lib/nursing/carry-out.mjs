// <total-nurse-3> Pure rules of the nurse's drawn Record vital signs, repeat triage and Write handover pages (3-nurse.html, 13 Dec 2026).
// No clinical threshold is kept here: NEWS2 comes from lib/triage-news.mjs (Royal College of Physicians limits, owner decision 2026-12-12);
// the bounds below only catch typing errors (the drawing's readVitals), and every service still validates what it receives.
import {triageNews} from "../triage-news.mjs";

/** The drawn readings: field id, text key, the M06 observation code and unit, and the drawing's typing-error bounds. */
export const VITAL_CODES=Object.freeze([
 {id:"t",label:"temp",code:"BODY_TEMPERATURE",unit:"°C",min:30,max:45},
 {id:"sys",label:"sys",code:"BP_SYSTOLIC",unit:"mmHg",min:50,max:260},
 {id:"dia",label:"dia",code:"BP_DIASTOLIC",unit:"mmHg",min:30,max:160},
 {id:"hr",label:"hr",code:"HEART_RATE",unit:"/min",min:20,max:250},
 {id:"rr",label:"rr",code:"RESPIRATORY_RATE",unit:"/min",min:4,max:80},
 {id:"o2",label:"o2",code:"SPO2_ROOM_AIR",unit:"%",min:40,max:100},
]);
const num=v=>Number(String(v??"").trim().replace(",","."));
const clean=v=>String(v??"").trim().replace(",",".");

/** The NEWS2 reading list (lib/triage-news) for what is typed so far; SpO₂ on oxygen is its own code. */
export function newsReadings(f){
 const out=[];
 const add=(code,v)=>{if(String(v??"").trim()&&!Number.isNaN(num(v)))out.push({code,value:clean(v)});};
 add("BODY_TEMPERATURE",f.t);add("BP_SYSTOLIC",f.sys);add("HEART_RATE",f.hr);add("RESPIRATORY_RATE",f.rr);
 add(f.oxygen==="SUPPLEMENTAL_OXYGEN"?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR",f.o2);
 if(f.avpu)out.push({code:"AVPU",value:f.avpu});
 return out;
}
/** NEWS2 for the form, or null when no scored sign is typed: {total, response, points, outside (the codes that score points)}. */
export function newsOf(f){
 const n=triageNews(newsReadings(f));
 return n?{...n,outside:Object.entries(n.points).filter(([,p])=>p>0).map(([code])=>code)}:null;
}
/** The first problem with the Record vital signs form as "field:words", "" when it can be saved (drawing's order, then the NEWS2 questions). */
export function checkVitals(f,t){
 for(const v of VITAL_CODES){const raw=String(f[v.id]??"").trim();if(!raw)return v.id+":"+t.eVital.replace("{l}",t[v.label]);const n=num(raw);if(Number.isNaN(n)||n<v.min||n>v.max)return v.id+":"+t.eWrong.replace("{l}",t[v.label]);}
 if(num(f.dia)>=num(f.sys))return "dia:"+t.eBp;
 if(String(f.pain??"").trim()&&!(Number.isInteger(num(f.pain))&&num(f.pain)>=0&&num(f.pain)<=10))return "pain:"+t.ePain;
 if(!f.oxygen)return "oxygen:"+t.eOxygen;
 if(!f.avpu)return "avpu:"+t.eAvpu;
 if(String(f.wt??"").trim()&&!(num(f.wt)>=0.3&&num(f.wt)<=400))return "wt:"+t.eWeight;
 return "";
}
/** The M06 bedside-capture commands for one set of readings: capture, source (with the NEWS2 total) and verification request for each,
 *  the comment as the first reading's context. Every id is new: one set per intent, kept by the caller for replays. */
export function vitalsCommands(f,measuredAt,newId,who){
 const entries=VITAL_CODES.map(v=>[v.id==="o2"&&f.oxygen==="SUPPLEMENTAL_OXYGEN"?"SPO2_ON_OXYGEN":v.code,clean(f[v.id]),v.unit,false]);
 if(String(f.pain??"").trim())entries.push(["PAIN_SCORE",clean(f.pain),"/10",false]);
 entries.push(["CONSCIOUSNESS_AVPU",f.avpu,"{AVPU}",true]);
 if(String(f.wt??"").trim())entries.push(["BODY_WEIGHT",clean(f.wt),"kg",false]);
 const news=triageNews(newsReadings(f),who);
 const source="MANUAL_ENTRY"+(news?":NEWS2="+news.total:"");
 const commands=[];
 entries.forEach(([code,value,unit,categorical],i)=>{
  const observationId=newId();
  const push=(operation,inputs)=>commands.push({operation,inputs,commandId:newId(),observationId,code});
  push(categorical?"observation.capture_categorical":"observation.capture_numeric",{observationId,code,value,unit,measuredAt});
  push("observation.attach_source",{observationId,source});
  if(i===0&&String(f.com??"").trim())push("observation.record_context",{observationId,context:String(f.com).trim().slice(0,500)});
  push("observation.request_verification",{observationId});
 });
 return commands;
}
/** The M03 reassessment for a repeat triage: request (with the rationale), start, the structured readings as
 *  OBSERVATION_RECORD commands (append-only while the reassessment is in progress), the text, complete.
 *  The priority is sent after it. readings defaults to none, so older callers keep the text-only steps. */
export function againSteps(text,rationale,readings=[],sendTo="",declined=[]){
 return [{action:"REASSESSMENT_REQUESTED",extra:{rationale}},{action:"REASSESSMENT_STARTED"},
  // A sign that could not be measured, with its reason.
  ...declined.map(extra=>({action:"MEASUREMENT_DECLINED",extra})),
  ...readings.map(observation=>({action:"OBSERVATION_RECORD",extra:{observation}})),
  {action:"REASSESSMENT_DOCUMENTED",extra:{text}},
  // The drawn "Send to": the consultation point id, stored on the case before completion (REASSESSMENT_SEND_TO).
  ...(sendTo?[{action:"REASSESSMENT_SEND_TO",extra:{text:sendTo}}]:[]),
  {action:"REASSESSMENT_COMPLETED"}];
}
/** The drawn "Why not?" reasons and the M10 task reason codes they are recorded with. */
export const WHY_NOT=Object.freeze([
 {code:"PATIENT_DECLINED",en:"Patient refused",fr:"Le patient a refusé"},
 {code:"PATIENT_OFF_WARD",en:"Patient absent",fr:"Patient absent"},
 {code:"RESOURCE_UNAVAILABLE",en:"Item not available",fr:"Matériel non disponible"},
 {code:"UNSAFE_FOR_PATIENT",en:"Unsafe for the patient",fr:"Dangereux pour le patient"},
]);
const LIMIT=1000;
/**
 * The M10 handover for one patient of the drawn Write handover page, or the first missing field. The service keeps four SBAR parts
 * (each 1 to 1000 characters); the drawn condition, to-do list, waiting-for, shift and general message are written into "What to do"
 * (recommendation) under their own words, so the receiver reads all of it. Nothing is added that the nurse did not write or choose.
 */
export function handoverBody(note,common,w){
 const sit=String(note.s??"").trim(),bg=String(note.b??"").trim(),as=String(note.a??"").trim(),todo=String(note.r??"").trim();
 if(!sit)return {ok:false,field:"hos",words:w.eSituation};
 if(!bg)return {ok:false,field:"hob",words:w.eBackground};
 if(!as)return {ok:false,field:"hoa",words:w.eAssessment};
 if(!todo)return {ok:false,field:"hor",words:w.eTodo};
 const lines=[todo,
  w.lvLabel+": "+note.lvText,
  ...(String(note.td??"").split(/\r?\n/).map(x=>x.trim()).filter(Boolean).length?[w.todoLabel+": "+String(note.td).split(/\r?\n/).map(x=>x.trim()).filter(Boolean).join("; ")]:[]),
  ...(String(note.pd??"").trim()?[w.waitLabel+": "+String(note.pd).trim()]:[]),
  ...(common.shift?[w.shiftLabel+": "+common.shift]:[]),
  ...(String(common.general??"").trim()?[w.generalLabel+": "+String(common.general).trim()]:[])];
 const rec=lines.join("\n");
 for(const [field,v] of [["hos",sit],["hob",bg],["hoa",as],["hor",rec]])if(v.length>LIMIT)return {ok:false,field,words:w.eLong};
 return {ok:true,body:{patientId:String(note.patientId).toLowerCase(),receiverId:String(common.receiver).toLowerCase(),situation:sit,background:bg,assessment:as,recommendation:rec}};
}

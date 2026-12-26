/**
 * One set of vital signs, one command: every reading taken together is saved together in the visit record, or none is. Used by every form that
 * records measurements of a stay or a consultation (nurse, ward round, ward record, doctor). The triage has its own record: see
 * recordedVitals in lib/triage-handoff.mjs.
 */
import {measurementName} from "../care-chart/care-chart.mjs";
import {MEASUREMENT_CHOICES} from "./measurement-choices.mjs";
export const VITAL_SET="observation.capture_vitals";

/**
 * The command of one press. The ids are made once and the draft is kept by the form, so a retry after a lost answer sends the same command and
 * nothing is recorded twice. An entry is {code,value,unit,categorical,context}; context is what the staff member wrote about that reading.
 */
export function vitalSetDraft({entries,measuredAt,source,revision,boundary=null,newId}){
 const readings=entries.map(e=>({observationId:newId(),kind:e.categorical?"categorical":"numeric",code:e.code,unit:e.unit,value:e.value,...(e.context?{context:e.context}:{})}));
 return {commands:[{operation:VITAL_SET,inputs:{measuredAt,source,readings},commandId:newId(),expectedRevision:revision}],next:0,boundary,newId,held:[],
  observations:readings.map(r=>({observationId:r.observationId,code:r.code}))};
}
/** The readings the service holds for a second person, from its 409 answer; null for every other refusal. */
async function heldBy(response){
 try{const b=await response.clone().json();return b?.code==="observation_set_held"&&Array.isArray(b.observationIds)?b.observationIds:null;}catch{return null;}
}
/**
 * Sends the set. Readings that must wait for a second person are kept by the service for that review and named; the others are then sent as a new
 * set. draft.observations are the readings in the record afterwards, draft.held the codes of those that wait.
 * Answers: complete, held (every reading waits), uncertain or interrupted (press again: the same command is sent), or the status of a refusal.
 */
export async function sendVitalSet(draft,send,current=()=>true){
 while(draft.next<draft.commands.length&&current()){
  const cmd=draft.commands[draft.next];
  const response=await send(cmd);
  if(!current())return "interrupted";
  if(!response.ok){
   const ids=response.status===409?await heldBy(response):null;
   const all=cmd.inputs.readings,rest=ids?all.filter(r=>!ids.includes(r.observationId)):all;
   if(rest.length===all.length)return response.status;
   draft.held.push(...all.filter(r=>!rest.includes(r)).map(r=>r.code));
   draft.observations=draft.observations.filter(o=>!ids.includes(o.observationId));
   if(!rest.length){draft.next=draft.commands.length;return "held";}
   draft.commands[draft.next]={...cmd,commandId:draft.newId(),inputs:{...cmd.inputs,readings:rest}};
   continue;
  }
  const ack=await response.json();
  // A repeated command answers with the revision of its first answer, which is the same one.
  if(ack.revision!==cmd.expectedRevision+1)return "uncertain";
  draft.next++;
 }
 return draft.next===draft.commands.length?draft.observations.length?"complete":"held":"interrupted";
}
/** What staff are told about readings that wait for a second person, or an empty string. */
export function heldWords(codes,lang){
 if(!codes?.length)return "";
 // The ward round also records fluids, and names consciousness by its longer code.
 const name=c=>MEASUREMENT_CHOICES.find(m=>m.code===c)?.[lang==="fr"?"fr":"en"]??measurementName(c==="CONSCIOUSNESS_AVPU"?"AVPU":c,lang);
 const list=codes.map(name).join(", ");
 return lang==="fr"?"À revoir par une seconde personne, pas encore au dossier : "+list+".":"Held for review by a second person, not in the record yet: "+list+".";
}

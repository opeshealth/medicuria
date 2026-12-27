"use client";
/**
 * The doctor drawn forms' encounter commands (M04 ADT and M05 note drafts), copied from the
 * canonical workbenches (EncounterCommands.tsx, NoteWorkbench.tsx) and reduced to the calls the
 * drawn doctor pages make. Nothing is decided here: the clinical service re-reads the visit,
 * checks the revision and the permission on every command, and a refusal is reported, never guessed.
 * One command id per intent: while an answer is outstanding the same id is sent again (a replay),
 * never a second command.
 */
import {csrfHeader,uuid} from "../../../../lib/clinical-bff";
import {uuidV4} from "../../../../lib/uuid";

export type AdtFlags={
 admissionRequested:boolean;admissionApproved:boolean;bedProposed:boolean;
 transferRequested:boolean;transferAccepted:boolean;transferDestination:string|null;recordedTransferWard:string|null};
export type EncounterSummary={revision:number;stage:string;adt:AdtFlags|null};
export type CommandOutcome={ok:true;revision:number}|{ok:false;status:number;code:string;words:string};

const base=(patient:string,encounter:string)=>"/api/clinical/longitudinal/"+patient.toLowerCase()+"/"+encounter.toLowerCase();

/** Reads the visit summary the commands fence on: revision, stage and (when sent) the ADT flags. */
export async function readEncounterSummary(patient:string,encounter:string):Promise<EncounterSummary|Extract<CommandOutcome,{ok:false}>>{
 if(!uuid.test(patient)||!uuid.test(encounter))return {ok:false,status:400,code:"invalid_ids",words:""};
 try{
  const r=await fetch(base(patient,encounter)+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
  if(r.status!==200){let code="";try{const v=await r.json() as {code?:unknown;error?:unknown};code=typeof v.code==="string"?v.code:typeof v.error==="string"?v.error:"";}catch{/* no body */}
   return {ok:false,status:r.status,code,words:""};}
  const j=await r.json() as {patientId?:unknown;encounterId?:unknown;data?:Record<string,unknown>};
  const d=j.data??{};
  if(j.patientId!==patient.toLowerCase()||j.encounterId!==encounter.toLowerCase()||!Number.isSafeInteger(d.revision)||typeof d.stage!=="string")
   return {ok:false,status:503,code:"unavailable",words:""};
  const b=(k:string)=>typeof d[k]==="boolean"?d[k] as boolean:null;
  const flags=[b("admissionRequested"),b("admissionApproved"),b("bedProposed"),b("transferRequested"),b("transferAccepted")];
  const id=(k:string)=>typeof d[k]==="string"&&uuid.test(d[k] as string)?(d[k] as string):null;
  const adt=flags.every(f=>f!==null)?{admissionRequested:flags[0]!,admissionApproved:flags[1]!,bedProposed:flags[2]!,transferRequested:flags[3]!,transferAccepted:flags[4]!,
   transferDestination:id("transferDestination"),recordedTransferWard:id("recordedTransferWard")}:null;
  return {revision:d.revision as number,stage:d.stage as string,adt};
 }catch{return {ok:false,status:0,code:"unavailable",words:""};}
}

export type CommandLedger={id:(key:string)=>string;done:(key:string)=>void};
export function commandLedger():CommandLedger{
 const kept=new Map<string,string>();
 return {id:key=>{let v=kept.get(key);if(!v){v=uuidV4();kept.set(key,v);}return v;},done:key=>{kept.delete(key);}};
}

/** One encounter command (adt-commands or the note commands route), fenced on the summary revision. */
export async function postEncounterCommand(patient:string,encounter:string,route:"adt-commands"|"commands",operation:string,
 inputs:Record<string,string>,revision:number,commandId:string):Promise<CommandOutcome>{
 try{
  const r=await fetch(base(patient,encounter)+"/"+route,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
   body:JSON.stringify({commandId,expectedRevision:revision,operation,inputs})});
  let body:{revision?:unknown;code?:unknown;error?:unknown}|null=null;
  try{body=await r.json();}catch{body=null;}
  if(r.status===200&&body&&Number.isSafeInteger(body.revision))return {ok:true,revision:body.revision as number};
  const code=typeof body?.code==="string"?body.code:typeof body?.error==="string"?body.error:"request_failed";
  return {ok:false,status:r.status,code,words:code};
  // Sent and not answered: it may be saved (lib/answer-lost.ts). The ledger keeps the command id, so the next press is the same command.
 }catch{return {ok:false,status:0,code:"clinical_answer_lost",words:"clinical_answer_lost"};}
}

/** Reads the summary, then sends one ADT command; the intent key keeps its id until the service answers. */
export async function adtCommand(patient:string,encounter:string,operation:string,inputs:Record<string,string>,ledger:CommandLedger,revision?:number):Promise<CommandOutcome>{
 const fresh=revision===undefined?await readEncounterSummary(patient,encounter):null;
 const rev=revision??(fresh&&"revision" in fresh?fresh.revision:null);
 if(rev===null)return fresh&&"ok" in fresh?fresh:{ok:false,status:503,code:"unavailable",words:"unavailable"};
 const key=encounter+"|"+operation+"|"+JSON.stringify(inputs)+"|"+rev;
 const out=await postEncounterCommand(patient,encounter,"adt-commands",operation,inputs,rev,ledger.id(key));
 if(out.ok||(out.status>=400&&out.status<500))ledger.done(key);
 return out;
}

/**
 * Creates a note draft on the visit and writes its body (M05 note.create_draft + note.write_draft).
 * Returns the outcome of the last step; a refusal at either step is reported by the caller.
 */
export async function createNoteDraft(patient:string,encounter:string,body:string,ledger:CommandLedger,noteId?:string):Promise<CommandOutcome&{noteId:string}>{
 const id=noteId??uuidV4();
 const summary=await readEncounterSummary(patient,encounter);
 if(!("revision" in summary))return {...summary,noteId:id};
 const createKey=encounter+"|note.create_draft|"+id;
 const created=await postEncounterCommand(patient,encounter,"commands","note.create_draft",{noteId:id},summary.revision,ledger.id(createKey));
 if(!created.ok){if(created.status>=400&&created.status<500)ledger.done(createKey);return {...created,noteId:id};}
 ledger.done(createKey);
 const writeKey=encounter+"|note.write_draft|"+id+"|"+body.slice(0,200);
 const written=await postEncounterCommand(patient,encounter,"commands","note.write_draft",{noteId:id,body},created.revision,ledger.id(writeKey));
 if(written.ok||(written.status>=400&&written.status<500))ledger.done(writeKey);
 return {...written,noteId:id};
}

/** Plain words for a refused encounter command, in the patient's screen language. */
export function refusedWords(code:string,lang:"en"|"fr"):string{
 const maker=lang==="fr"?"Une autre personne doit faire cette étape (la demande et l’approbation ne reviennent pas à la même personne).":"Another person must do this step (the request and the approval do not belong to the same person).";
 const denied=lang==="fr"?"Votre rôle ne peut pas faire cette étape pour cette visite.":"Your role cannot do this step for this visit.";
 const conflict=lang==="fr"?"La visite a changé entre-temps ou n’est pas à l’étape requise. Relisez la visite, puis réessayez.":"The visit changed meanwhile or is not at the step this needs. Read the visit again, then try again.";
 const invalid=lang==="fr"?"Vérifiez ce que vous avez saisi.":"Check what you entered.";
 switch(code){
  case "maker_checker_required":case "maker_checker_violation":case "separation_of_duties":return maker;
  case "permission_denied":case "forbidden":case "not_found":return denied;
  case "version_conflict":case "conflict":case "state_conflict":case "invalid_transition":case "task_state":return conflict;
  case "invalid_request":case "invalid_content":case "constraint_violation":return invalid;
  default:return lang==="fr"?"L’enregistrement n’a pas été confirmé. Réessayez.":"The record was not confirmed. Try again.";
 }
}

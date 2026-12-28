"use client";
/**
 * The emergency shift handover (clinical-core V640) through the BFF /api/clinical/triage/emergency/handovers...: the list (waiting, and written
 * today), one handover, and the two drawn commands (Write handover, Accept handover). The server decides who may read, write and accept (never
 * the writer). Each command keeps its own commandId until the service answers, so a retry after a lost reply never writes twice.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {LOST_CODE,sendSave} from "../../../../lib/answer-lost";
import {answerLostText} from "../../../../lib/clinical/server-message";
import {uuidV4} from "../../../../lib/uuid";

export type Handover={handoverId:string;reference:string;message:string;writtenBy:string;writtenAt:string;status:"WAITING"|"ACCEPTED";
 acceptedBy:string|null;acceptedAt:string|null;patientCount:number;patients:{caseId:string;patientId:string}[];patientsNotShown:number};
export type HandoverList=Handover[]|"denied"|"unavailable"|undefined;

const base="/api/clinical/triage/emergency/handovers";
type Res<T>={ok:true;data:T}|{ok:false;status:number;code:string};
async function call<T>(method:"GET"|"POST",path:string,body?:unknown):Promise<Res<T>>{
 if(method==="POST"){
  // A lost answer may be saved: it gets its own code, and the next press is the same command with the time of the first one (lib/answer-lost.ts).
  const r=await sendSave<T>("handover",base+path,{body,key:String((body as {commandId?:unknown}|undefined)?.commandId??""),noKeyHeader:true});
  return r.ok?{ok:true,data:r.data}:{ok:false,status:r.status,code:r.code};
 }
 try{
  const res=await fetch(base+path,{method,credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{Accept:"application/json"}});
  let value:unknown=null;try{value=await res.json();}catch{value=null;}
  if(res.ok)return {ok:true,data:value as T};
  const v=value as {code?:unknown}|null;
  return {ok:false,status:res.status,code:typeof v?.code==="string"?v.code:"request_failed"};
 }catch{return {ok:false,status:0,code:"unreachable"};}
}
// The proxy answers a missing right with 404.
const failed=(r:{status:number})=>r.status===401||r.status===403||r.status===404?"denied" as const:"unavailable" as const;

/** The department's handovers; reload after a command. */
export function useHandovers(enabled:boolean){
 const [list,setList]=useState<HandoverList>(undefined);
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  if(!enabled){setList(undefined);return;}
  let live=true;
  const read=()=>void call<{handovers:Handover[]}>("GET","").then(r=>{if(live)setList(r.ok&&Array.isArray(r.data.handovers)?r.data.handovers:r.ok?"unavailable":failed(r));});
  read();
  const id=window.setInterval(()=>{if(document.visibilityState!=="hidden")read();},30000);
  return ()=>{live=false;window.clearInterval(id);};
 },[enabled,tick]);
 return {list,reload};
}

/** Words for a refusal, in the reader's language. */
export function refusalWords(code:string,tr:(en:string,fr:string)=>string){
 if(LOST_CODE.test(code))return tr(answerLostText("en"),answerLostText("fr"));
 switch(code){
  case "own_handover":return tr("You wrote this handover: somebody else must accept it.","Vous avez rédigé cette relève : une autre personne doit l’accepter.");
  case "already_accepted":return tr("Somebody has already accepted this handover.","Quelqu’un a déjà accepté cette relève.");
  case "not_found":return tr("A patient listed is no longer an open emergency case you can see.","Un patient listé n’est plus un cas d’urgence ouvert que vous pouvez voir.");
  case "permission_denied":case "forbidden":case "authentication_required":return tr("Your role may not do this.","Votre rôle ne permet pas cette action.");
  case "invalid_request":return tr("Check the message: 1 to 4000 characters.","Vérifiez le message : 1 à 4000 caractères.");
  default:return tr("The handover service did not answer. Try again; nothing is saved twice.","Le service des relèves n’a pas répondu. Réessayez ; rien n’est enregistré deux fois.");
 }
}

/** The two commands. Each returns an error sentence, or nothing on success. */
export function useHandoverCommands(onSaved:()=>void,tr:(en:string,fr:string)=>string){
 const ids=useRef<Record<string,{key:string;id:string}>>({});
 const idFor=(slot:string,key:string)=>{const p=ids.current[slot];if(p&&p.key===key)return p.id;const id=uuidV4();ids.current[slot]={key,id};return id;};
 /** Writes the shift handover with the patients it covers; the same text and patients keep their command id. */
 const write=useCallback(async(message:string,patients:{caseId:string;patientId:string}[])=>{
  const pairs=patients.map(p=>p.caseId+":"+p.patientId).join(",");
  const key=message.trim()+"|"+pairs;
  const r=await call<{handover:Handover}>("POST","",{commandId:idFor("write",key),message,patients:pairs});
  if(!r.ok)return refusalWords(r.code,tr);
  delete ids.current.write;onSaved();return undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[onSaved,tr]);
 /** Accepts a handover. The service refuses the person who wrote it. */
 const accept=useCallback(async(handoverId:string)=>{
  const r=await call<{handover:Handover}>("POST","/"+handoverId+"/accept",{commandId:idFor("accept",handoverId)});
  if(!r.ok)return refusalWords(r.code,tr);
  delete ids.current.accept;onSaved();return undefined;
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[onSaved,tr]);
 return {write,accept};
}

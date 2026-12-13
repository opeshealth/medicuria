"use client";
/**
 * Clinical note commands and reads of one visit, the same calls the drawn consultation makes (../consultation/use-consultation.ts):
 * POST /api/clinical/longitudinal/{patient}/{encounter}/commands with {commandId,expectedRevision,operation,inputs}, and the reads
 * summary, note-index and notes/{id}. clinical-core decides every permission and the signing rule (the author signs a draft alone unless the
 * hospital switched on notes.signing_requires_second_review). A signed note is never written to again: a change is a new amendment note.
 *
 * Retries are never duplicates: each step keeps its command id and expected revision until the service gives a definite answer.
 */
import {useCallback,useRef} from "react";
import {csrfHeader} from "../../../lib/clinical-bff";
import {uuidV4} from "../../../lib/uuid";
import {noteRevision,outcome,type Outcome} from "../../consultation/drawer-commands";

export type NoteDetail={id:string;status:string;author:string;title:string;body:string;parent:string|null;signer:string|null;signedAt:string|null;
 createdAt:string|null;updatedAt:string|null;sections:Record<string,string>};
const str=(v:unknown)=>typeof v==="string"?v:"";
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const base=(patient:string,encounter:string)=>`/api/clinical/longitudinal/${encodeURIComponent(patient)}/${encodeURIComponent(encounter)}/`;

export async function getJson(url:string,signal?:AbortSignal):Promise<{status:number;body:unknown}>{
 try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal});let body:unknown=null;try{body=await r.json();}catch{}return {status:r.status,body};}
 catch{return {status:0,body:null};}
}
async function postJson(url:string,body:unknown):Promise<{status:number;body:unknown}>{
 try{const r=await fetch(url,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(body)});
  let b:unknown=null;try{b=await r.json();}catch{}return {status:r.status,body:b};}catch{return {status:0,body:null};}
}

/** The opened note, only when the answer is this patient's, this visit's and this note. */
export function readNoteDetail(body:unknown,patient:string,encounter:string,id:string):NoteDetail|null{
 const b=obj(body),n=obj(b.data);
 const same=(a:unknown,x:string)=>typeof a==="string"&&a.toLowerCase()===x.toLowerCase();
 if(!same(b.patientId,patient)||!same(b.encounterId,encounter)||!same(n.id,id)||typeof n.status!=="string")return null;
 const sections=Object.fromEntries(Object.entries(obj(n.sections)).filter(([,v])=>typeof v==="string")) as Record<string,string>;
 return {id:str(n.id).toLowerCase(),status:str(n.status),author:str(n.author),title:str(n.title),body:str(n.body),parent:UUID.test(str(n.parent))?str(n.parent).toLowerCase():null,
  signer:str(n.signer)||null,signedAt:str(n.signedAt)||null,createdAt:str(n.createdAt)||null,updatedAt:str(n.updatedAt)||null,sections};
}
export async function fetchNote(patient:string,encounter:string,id:string,signal?:AbortSignal):Promise<{status:number;note:NoteDetail|null}>{
 const r=await getJson(base(patient,encounter)+"notes/"+encodeURIComponent(id),signal);
 return {status:r.status,note:r.status===200?readNoteDetail(r.body,patient,encounter,id):null};
}

/** One sender per screen: it keeps the visit revisions and the command ids of steps whose answer was lost. */
export function useNoteCommands(){
 const revisions=useRef(new Map<string,number>());
 const pending=useRef(new Map<string,{commandId:string;expected:number}>());
 return useCallback(async(patient:string,encounter:string,operation:string,inputs:Record<string,string>):Promise<Outcome<number>>=>{
  const visit=patient.toLowerCase()+"/"+encounter.toLowerCase(),url=base(patient,encounter);
  let rev=revisions.current.get(visit);
  if(rev===undefined){
   const s=await getJson(url+"summary");const d=obj(obj(s.body).data);
   if(s.status!==200||!Number.isSafeInteger(d.revision))return s.status>=400&&s.status<500?{kind:"refused",status:s.status,code:""}:{kind:"unknown",status:s.status};
   rev=d.revision as number;revisions.current.set(visit,rev);
  }
  const key=visit+" "+operation+" "+JSON.stringify(inputs);
  const step=pending.current.get(key)??{commandId:uuidV4(),expected:rev};
  pending.current.set(key,step);
  const r=await postJson(url+"commands",{commandId:step.commandId,expectedRevision:step.expected,operation,inputs});
  const o=outcome(r.status,r.body,noteRevision(step.expected));
  if(o.kind==="unknown")return o;
  pending.current.delete(key);
  if(o.kind==="refused"){if(o.status===409)revisions.current.delete(visit);return o;}
  revisions.current.set(visit,o.value);return o;
 },[]);
}
export type NoteSender=ReturnType<typeof useNoteCommands>;

/** Writes a new note and signs it: create, title, body, sign. The note id is chosen once by the caller, so a retry continues the same note. */
export async function writeAndSign(send:NoteSender,patient:string,encounter:string,noteId:string,title:string,body:string,done:Set<string>):Promise<Outcome<number>>{
 const steps:[string,Record<string,string>][]=[["note.create_draft",{noteId}],["note.title_draft",{noteId,title:title.slice(0,160)}],["note.write_draft",{noteId,body:body.slice(0,8192)}],["note.sign",{noteId}]];
 let last:Outcome<number>={kind:"unknown",status:0};
 for(const [operation,inputs] of steps){
  const k=operation+JSON.stringify(inputs);
  if(done.has(k))continue;
  last=await send(patient,encounter,operation,inputs);
  if(last.kind!=="saved")return last;
  done.add(k);
 }
 return last.kind==="saved"?last:{kind:"saved",value:0};
}

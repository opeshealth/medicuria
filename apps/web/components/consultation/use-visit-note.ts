"use client";
import {useCallback,useEffect,useRef,useSyncExternalStore} from "react";
import {csrfHeader} from "../../lib/clinical-bff";
import {observationSessionBoundary} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {createVisitNote,type NoteAnswer,type VisitNote,type VisitNoteState} from "../../lib/consultation/visit-note.mjs";
import {uuidV4} from "../../lib/uuid";
import {useCurrentStaff} from "../app-shell/CurrentStaff";

/**
 * The doctor's note of the open visit, shared by the consultation page, its step view, the note drawer and "Sign and finish". It is kept in the
 * memory of this tab only (never in browser storage or an address), so text whose saving was not confirmed is still there when the doctor comes
 * back to the patient. Another person signing in on the same computer never sees or sends it.
 */
const READ_TIMEOUT_MS=20000;
const open=new Map<string,{boundary:string|null;note:VisitNote}>();
const request=async(url:string,init?:RequestInit):Promise<NoteAnswer>=>{
 try{
  const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",signal:AbortSignal.timeout(READ_TIMEOUT_MS),...init});
  return {status:r.status,body:await r.json().catch(()=>null) as unknown};
 }catch{return {status:0,body:null};}
};
let guarded=false;
/** Closing the tab with unsaved words asks first; moving inside the app needs no question, because the text stays in memory and goes on being sent. */
function guardTab(){
 if(guarded||typeof window==="undefined")return;
 guarded=true;
 window.addEventListener("beforeunload",e=>{if([...open.values()].some(x=>x.note.get().dirty)){e.preventDefault();e.returnValue="";}});
}
function noteOf(patientId:string,encounterId:string,staff:{current:string|null}):VisitNote{
 const boundary=observationSessionBoundary(),key=(patientId+"/"+encounterId).toLowerCase();
 for(const [k,x] of open)if(x.boundary!==boundary){x.note.close();open.delete(k);}
 const known=open.get(key);if(known)return known.note;
 const base=`/api/clinical/longitudinal/${encodeURIComponent(patientId)}/${encodeURIComponent(encounterId)}/`;
 // The session is checked before every request: what one person wrote is never sent under another person's name.
 const mine=()=>observationSessionBoundary()===boundary;
 const note=createVisitNote({
  read:async path=>mine()?request(base+path,{headers:{Accept:"application/json"}}):{status:401,body:null},
  send:async body=>mine()?request(base+"commands",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(body)}):{status:401,body:null},
  staff:()=>staff.current,newId:uuidV4,now:()=>Date.now(),later:(fn,ms)=>{const id=setTimeout(fn,ms);return()=>clearTimeout(id);},
 });
 open.set(key,{boundary,note});guardTab();
 return note;
}
const NONE:VisitNoteState={phase:"loading",fields:{title:"",history:"",examination:"",assessment:"",plan:""},confidential:false,noteId:null,created:false,dirty:false,signing:false,refusal:null,secondReview:false,savedAt:null};
export type VisitNoteDesk={state:VisitNoteState;/** The state at this moment, for code that waited for a saving. */current:()=>VisitNoteState}&Pick<VisitNote,"set"|"flush"|"sign"|"resolve"|"open"|"another">;

/** `active` false: the visit is not open (or the page has no note), and nothing is read. */
export function useVisitNote(patientId:string,encounterId:string,active:boolean):VisitNoteDesk{
 const staff=useRef<string|null>(null);staff.current=useCurrentStaff();
 const held=useRef<{key:string;note:VisitNote}|null>(null),key=active?patientId+"/"+encounterId:"";
 if(held.current?.key!==key)held.current=key?{key,note:noteOf(patientId,encounterId,staff)}:null;
 const note=held.current?.note??null;
 const state=useSyncExternalStore(useCallback((l:()=>void)=>note?note.subscribe(l):()=>{},[note]),()=>note?note.get():NONE,()=>NONE);
 useEffect(()=>{if(!note)return;void note.open();return()=>note.leave();},[note]);
 const no=async()=>false;
 return {state,current:()=>note?note.get():NONE,set:(...a)=>note?.set(...a),flush:()=>note?note.flush():no(),sign:()=>note?note.sign():no(),resolve:w=>note?note.resolve(w):no(),open:()=>note?note.open():no(),another:()=>note?.another()};
}

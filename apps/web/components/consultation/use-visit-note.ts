"use client";
/** The unsaved and saved text of the visit note, shared by the consultation page, its drawers and the overview. Saves to the clinical service at
 * /api/clinical/longitudinal/<patient>/<visit>/. Text of one person is never shown to, or sent for, another person. */
import {useCallback,useEffect,useRef,useSyncExternalStore} from "react";
import {csrfHeader} from "../../lib/clinical-bff";
import {createVisitNote,type NoteAnswer,type VisitNote,type VisitNoteState} from "../../lib/consultation/visit-note.mjs";
import {readTwice} from "../../lib/read-again.mjs";
import {uuidV4} from "../../lib/uuid";
import {SESSION_RESET,samePersonReset} from "../../lib/ui/forget-on-new-person";
import {useCurrentFacility,useCurrentStaff} from "../app-shell/CurrentStaff";
import {isStill} from "../app-shell/person-now";

/**
 * The doctor's note of the open visit, shared by the consultation page, its step view, the note drawer and "Sign and finish". It is kept in the
 * memory of this tab only (never in browser storage or an address), so text whose saving was not confirmed is still there when the doctor comes
 * back to the patient, also after signing in again. It belongs to one person in one facility: anybody else signing in on the same computer never
 * sees or sends it.
 */
const READ_TIMEOUT_MS=20000;
type Held={person:string;facility:string|null;dropped:boolean;note:VisitNote};
const open=new Map<string,Held>();
const drop=(k:string,x:Held)=>{x.dropped=true;x.note.close();open.delete(k);};
const dropAll=()=>{for(const [k,x] of [...open])drop(k,x);};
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
 window.addEventListener(SESSION_RESET,e=>{if(!samePersonReset(e))dropAll();});
}
/** The one note of this visit for this person and facility, made at the first use. Notes held for another person or facility are dropped first, because
 * a ward computer is shared. */
function noteOf(patientId:string,encounterId:string,person:string,facility:string|null):VisitNote{
 const key=(patientId+"/"+encounterId).toLowerCase();
 for(const [k,x] of [...open])if(x.person!==person||x.facility!==facility)drop(k,x);
 const known=open.get(key);if(known)return known.note;
 const base=`/api/clinical/longitudinal/${encodeURIComponent(patientId)}/${encodeURIComponent(encounterId)}/`;
 const held={person,facility,dropped:false} as Held,no=(status:number):NoteAnswer=>({status,body:null});
 // Who is signed in is checked before every request: what one person wrote is never sent under another person's name.
 const mine=async(go:()=>Promise<NoteAnswer>):Promise<NoteAnswer>=>{
  const who=held.dropped?"other":await isStill(person);
  if(who==="other"||held.dropped){if(open.get(key)===held)drop(key,held);return no(401);}
  return who==="same"?go():no(who==="ended"?401:0);
 };
 const note=createVisitNote({
  read:path=>mine(()=>readTwice(()=>request(base+path,{headers:{Accept:"application/json"}}),{stopped:()=>held.dropped})),
  send:body=>mine(()=>request(base+"commands",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(body)})),
  staff:()=>person,newId:uuidV4,now:()=>Date.now(),later:(fn,ms)=>{const id=setTimeout(fn,ms);return()=>clearTimeout(id);},
 });
 held.note=note;open.set(key,held);guardTab();
 return note;
}
const NONE:VisitNoteState={phase:"loading",fields:{title:"",history:"",examination:"",assessment:"",plan:""},confidential:false,noteId:null,created:false,dirty:false,signing:false,refusal:null,secondReview:false,savedAt:null};
export type VisitNoteDesk={state:VisitNoteState;/** The state at this moment, for code that waited for a saving. */current:()=>VisitNoteState}&Pick<VisitNote,"set"|"flush"|"sign"|"resolve"|"open"|"another">;

/** `active` false: the visit is not open (or the page has no note), and nothing is read. */
export function useVisitNote(patientId:string,encounterId:string,active:boolean):VisitNoteDesk{
 const staff=useCurrentStaff(),facility=useCurrentFacility();
 const held=useRef<{key:string;note:VisitNote}|null>(null),key=active&&staff?[staff,facility??"",patientId,encounterId].join("/"):"";
 if(held.current?.key!==key)held.current=key&&staff?{key,note:noteOf(patientId,encounterId,staff,facility)}:null;
 const note=held.current?.note??null;
 const state=useSyncExternalStore(useCallback((l:()=>void)=>note?note.subscribe(l):()=>{},[note]),()=>note?note.get():NONE,()=>NONE);
 useEffect(()=>{if(!note)return;void note.open();return()=>note.leave();},[note]);
 const no=async()=>false;
 return {state,current:()=>note?note.get():NONE,set:(...a)=>note?.set(...a),flush:()=>note?note.flush():no(),sign:()=>note?note.sign():no(),resolve:w=>note?note.resolve(w):no(),open:()=>note?note.open():no(),another:()=>note?.another()};
}

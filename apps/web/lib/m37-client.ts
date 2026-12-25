"use client";
/**
 * Shared browser client for the person's own M37 notifications, the same calls the doctor and payroll screens make:
 * GET /api/operations/proxy/connectors/M37/inbox, POST …/<id>/acknowledge (one Idempotency-Key per item, kept until the server answers),
 * and GET/PUT …/notification-preferences (per-type delivery choices; urgent and critical are always on and never listed).
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {csrfHeader} from "./clinical-bff";
import {cachedGetJson,invalidateRequests} from "./request-cache.mjs";
import {uuidV4} from "./uuid";
import {showTime} from "./facility-profile";
import {markNoticesRead,noticeFacts} from "./app-shell/notice-read";
import {noticeRef} from "./app-shell/notice-words";

const BASE="/api/operations/proxy/connectors/M37/";
export type M37Item={id:string;title:string;/** noticeRef: whose words these are (notice-words.ts). */ref?:string|null;urgent:boolean;critical?:boolean;/** Marked read by this person, or acknowledged. */read:boolean;/** Acknowledged. Reading never sets it. */acked:boolean;at:string|null;link:string|null};
export type M37Phase="loading"|"ready"|"denied"|"failed";
const INBOX=BASE+"inbox";
/** One read of the person's own inbox, shared by the bell and the home page that ask at the same time. Nothing is kept from it. */
export const readInbox=(signal?:AbortSignal)=>cachedGetJson(INBOX,{ttlMs:0,signal});
/** The last list of this page's memory: drawn at once when the person comes back to their home, while it is read again. */
let lastInbox:M37Item[]=[];
/** After something was read or acknowledged: a read already on the way is not used and the last list is not shown again; the next one asks. */
export const inboxChanged=()=>{lastInbox=[];invalidateRequests(INBOX);};
if(typeof window!=="undefined"&&typeof window.addEventListener==="function")for(const e of ["medicuria:session-reset","medicuria:inbox-updated"])window.addEventListener(e,inboxChanged);
const str=(v:unknown)=>typeof v==="string"?v:null;

export function parseM37Inbox(body:unknown):M37Item[]|null{
 const list=Array.isArray(body)?body:body&&typeof body==="object"?((body as {items?:unknown[]}).items??(body as {notifications?:unknown[]}).notifications??null):null;
 if(!Array.isArray(list))return null;
 return list.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").map(x=>{
  const sev=String(str(x.severity)??str(x.priority)??"").toUpperCase(),link=str(x.deep_link)??str(x.deepLink);
  return {id:String(x.item_id??x.itemId??x.notificationId??x.id??""),title:String(x.title??x.subject??x.template_ref??x.templateKey??x.message??""),ref:noticeRef(x),
   critical:sev==="CRITICAL",urgent:["CRITICAL","HIGH","URGENT"].includes(sev),
   read:noticeFacts(x).read,acked:noticeFacts(x).acked,
   at:str(x.created_at)??str(x.createdAt),link:link&&/^\/workforce\/[A-Za-z0-9/_?=&.-]*$/.test(link)?link:null};
 }).filter(n=>n.id);
}

/** The signed-in person's inbox with acknowledge, mark read and mark all read. Reading is not acknowledging: an urgent message stays open. */
export function useM37Inbox(){
 const [state,setState]=useState<{phase:M37Phase;items:M37Item[]}>(()=>({phase:"loading",items:lastInbox}));
 const [again,setAgain]=useState(0);
 const keys=useRef(new Map<string,string>());
 useEffect(()=>{
  const ctl=new AbortController();
  void readInbox(ctl.signal).then(r=>{
   if(ctl.signal.aborted)return;
   const items=r.status===200?parseM37Inbox(r.body):null;
   lastInbox=items??[];
   setState(items?{phase:"ready",items}:{phase:r.status===401||r.status===403?"denied":"failed",items:[]});
  });
  return()=>ctl.abort();
 },[again]);
 const reload=useCallback(()=>{inboxChanged();setAgain(x=>x+1);},[]);
 const ack=useCallback(async(id:string)=>{
  let key=keys.current.get(id);if(!key){key=uuidV4();keys.current.set(id,key);}
  try{
   const r=await fetch(BASE+encodeURIComponent(id)+"/acknowledge",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",body:"{}"});
   if(r.status>0&&r.status<500&&r.status!==401)keys.current.delete(id);
   return r.ok;
  }catch{return false;}
 },[]);
 /** Marks messages read; returns how many the service did not confirm. The bell and the home follow at once. */
 const markRead=useCallback(async(ids:readonly string[])=>{
  const done=await markNoticesRead(ids);
  if(done.size)window.dispatchEvent(new Event("medicuria:inbox-updated"));
  reload();return ids.length-done.size;
 },[reload]);
 const markAll=useCallback(()=>markRead(state.items.filter(x=>!x.read).map(x=>x.id)),[state.items,markRead]);
 return {...state,reload,ack,markRead,markAll};
}

export type M37Pref={type:string;enabled:boolean};
/** Per-type delivery choices. Each change is saved at once (PUT of the whole list); on refusal the previous list is restored. */
export function useM37Prefs(){
 const [prefs,setPrefs]=useState<M37Pref[]|null>(null);
 const [phase,setPhase]=useState<M37Phase>("loading");
 const [saving,setSaving]=useState(false),[error,setError]=useState("");
 useEffect(()=>{
  const ctl=new AbortController();
  void fetch(BASE+"notification-preferences",{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",signal:ctl.signal}).then(async r=>{
   if(ctl.signal.aborted)return;
   if(r.status===401||r.status===403){setPhase("denied");return;}
   const b=r.ok?await r.json().catch(()=>null) as {preferences?:M37Pref[]}|null:null;
   if(b&&Array.isArray(b.preferences)){setPrefs(b.preferences.map(p=>({type:String(p.type),enabled:p.enabled!==false})));setPhase("ready");}else setPhase("failed");
  }).catch(()=>{if(!ctl.signal.aborted)setPhase("failed");});
  return()=>ctl.abort();
 },[]);
 const set=useCallback(async(type:string,enabled:boolean)=>{
  if(!prefs)return false;
  const before=prefs,next=prefs.map(p=>p.type===type?{...p,enabled}:p);
  setPrefs(next);setSaving(true);setError("");
  try{
   const r=await fetch(BASE+"notification-preferences",{method:"PUT",headers:{Accept:"application/json","Content-Type":"application/json",...csrfHeader()},credentials:"same-origin",body:JSON.stringify({preferences:next})});
   if(!r.ok){let code="request_failed";try{const e=await r.json() as {error?:string};if(typeof e.error==="string")code=e.error;}catch{/* generic */}
    setPrefs(before);setError(code);return false;}
   const b=await r.json().catch(()=>null) as {preferences?:M37Pref[]}|null;
   if(b&&Array.isArray(b.preferences))setPrefs(b.preferences.map(p=>({type:String(p.type),enabled:p.enabled!==false})));
   return true;
  }catch{setPrefs(before);setError("request_failed");return false;}
  finally{setSaving(false);}
 },[prefs]);
 return {prefs,phase,saving,error,set};
}

const LABELS:Record<string,{en:string;fr:string}>={
 RESULTS:{en:"Results",fr:"Résultats"},IMAGING:{en:"Imaging",fr:"Imagerie"},PATIENTS:{en:"Patients",fr:"Patients"},
 APPOINTMENTS:{en:"Appointments",fr:"Rendez-vous"},STOCK:{en:"Stock requests",fr:"Demandes de stock"},TASKS:{en:"Tasks",fr:"Tâches"},
 HANDOVER:{en:"Handover",fr:"Transmissions"},MEDICINES:{en:"Medicines",fr:"Médicaments"},PATIENT_SAFETY:{en:"Patient safety",fr:"Sécurité des patients"},
 PRESCRIPTIONS:{en:"Prescriptions",fr:"Ordonnances"},ARRIVALS:{en:"Arrivals",fr:"Arrivées"},CLAIMS:{en:"Claims",fr:"Dossiers d’assurance"},
 PAYMENTS:{en:"Payments",fr:"Paiements"},APPROVALS:{en:"Approvals",fr:"Approbations"},MESSAGES:{en:"Messages",fr:"Messages"},
 SYSTEM:{en:"System",fr:"Système"},OTHER:{en:"Other",fr:"Autre"},
};
export const m37TypeLabel=(type:string,lang:"en"|"fr")=>LABELS[type]?.[lang]??type;
/** Time of an item in the facility time zone (facility profile), or a dash. */
export const m37When=(iso:string|null)=>iso?showTime(iso):"—";

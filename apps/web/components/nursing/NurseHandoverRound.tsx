"use client";
/**
 * Drawn "From today's ward round" on the Handover page (3-nurse.html, 13 Dec 2026): each patient in a bed of the nurse's ward as
 * "Name · Ward · Bed n", then "still to check: …" (the checks still listed for today) and the doctor's orders of the stay; under it
 * "Hand over to", "Anything to add" and "Send handover".
 *
 * Reads, the same as the ward round: the ward list (/api/beds/proxy/occupancy), the chosen ward's board, and each stay's ward-check list
 * (M10 encounters/{id}/ward-checks), four at a time. Nothing is written here: the service has no handover of a whole ward yet (one handover
 * is written per patient, with "Write handover"), so "Send handover" is on and, pressed, says nothing was saved (owner order 14 Dec 2026).
 */
import {NotConnectedButton} from "./NurseNotConnected";
import {useEffect,useState} from "react";
import {Pencil,Send} from "lucide-react";
import {SOURCES,boardUrl,hasRows,parserFor,readPhase,validId,type Read} from "../../lib/dashboards/nurse.mjs";
import {nursingCall} from "../../lib/nursing/client";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {ordersOf,readWardChecks,toCheckToday,WARD_ROUND_TEXT,type NursingCall,type Plan} from "./ward-round.mjs";
import d2 from "./nurse-drawn-2.module.css";

type Lang="en"|"fr";
export const ROUND_TEXT={
 en:{title:"From today's ward round",stillToCheck:"still to check: {c}",nothing:"nothing listed",unread:"the check list could not be read",bed:"Bed",
  handTo:"Hand over to",choose:"Choose",add:"Anything to add",send:"Send handover",sendNotYet:"Not built yet: the service has no handover of a whole ward. Write one handover per patient with Write handover.",
  loading:"Loading…",noBeds:"No patient is in a bed on your ward.",failed:"The ward could not be read. This does not mean there is nothing to hand over.",staffDown:"The staff list could not be loaded."},
 fr:{title:"Issu du tour de salle d'aujourd'hui",stillToCheck:"reste à vérifier : {c}",nothing:"rien n’est listé",unread:"la liste des contrôles n’a pas pu être lue",bed:"Lit",
  handTo:"Transmettre à",choose:"Choisir",add:"À ajouter",send:"Envoyer la transmission",sendNotYet:"Pas encore construit : le service ne permet pas de transmettre tout un service. Écrivez une transmission par patient avec « Écrire la transmission ».",
  loading:"Chargement…",noBeds:"Aucun patient n’occupe de lit dans votre service.",failed:"Le service n’a pas pu être lu. Cela ne veut pas dire qu’il n’y a rien à transmettre.",staffDown:"La liste du personnel n’a pas pu être chargée."},
} as const;
/** Who wrote a received handover (read from the handover the server returns; never sent by the page). */
export const senderOf=(h:Record<string,unknown>):string=>typeof h.senderId==="string"?h.senderId:"";
type Bed={bedId:string;bed:string;patientId:string|null;encounterId:string|null};
type Ward={wardId:string;ward:string;name:string;occupied?:number};

const get=async(url:string,key:string,signal:AbortSignal):Promise<Read<any>>=>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{const r=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});let body:unknown=null;try{body=await r.json();}catch{body=null;}return readPhase(r.status,body,parserFor(key));}
 catch{return {phase:"unavailable"};}
};

export function NurseHandoverRound({lang}:{lang:Lang}){
 const t=ROUND_TEXT[lang],w=WARD_ROUND_TEXT[lang] as Record<string,string>;
 const [ward,setWard]=useState<Ward|null>(null),[phase,setPhase]=useState<"loading"|"ready"|"failed"|"none">("loading");
 const [beds,setBeds]=useState<Bed[]>([]),[plans,setPlans]=useState<Record<string,Plan>>({});
 const [to,setTo]=useState(""),[extra,setExtra]=useState("");
 const staff=useStaffDirectory();
 useEffect(()=>{const c=new AbortController();
  void (async()=>{
   const occ=await get(SOURCES.occupancy.url,"occupancy",c.signal);if(c.signal.aborted)return;
   if(!hasRows(occ)){setPhase("failed");return;}
   const rows=(occ.rows??[]) as Ward[];
   let saved="";try{saved=window.localStorage.getItem("medicuria.nurse.ward")??"";}catch{/* no storage */}
   const chosen=rows.find(x=>x.wardId===saved.toLowerCase())??rows.find(x=>(x.occupied??0)>0)??rows[0];
   if(!chosen){setPhase("none");return;}
   setWard(chosen);
   const url=boardUrl(chosen.wardId);if(!url){setPhase("failed");return;}
   const board=await get(url,"board",c.signal);if(c.signal.aborted)return;
   if(!hasRows(board)){setPhase("failed");return;}
   const list=((board.rows??[]) as Bed[]).filter(b=>validId(b.patientId)&&validId(b.encounterId));
   setBeds(list);setPhase(list.length?"ready":"none");
   const queue=[...list];
   const call=nursingCall as unknown as NursingCall;
   const worker=async()=>{for(let b=queue.shift();b;b=queue.shift()){const p=await readWardChecks(call,b.encounterId as string);if(c.signal.aborted)return;const id=b.encounterId as string;setPlans(m=>({...m,[id]:p}));}};
   await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
  })();
  return()=>c.abort();},[]);
 const who=usePatientIdentities(beds.map(b=>b.patientId as string));
 const wardName=ward?(ward.name||ward.ward):"";
 const line=(b:Bed)=>{const p=plans[b.encounterId as string];
  if(!p)return "…";
  if(p.phase!=="ready")return t.stillToCheck.replace("{c}",t.unread);
  const checks=toCheckToday(p).map(c=>w["check_"+c.kind]).filter(Boolean);
  const orders=ordersOf(p).map(o=>o.reason).filter((x):x is string=>!!x);
  return [t.stillToCheck.replace("{c}",checks.length?checks.join(", "):t.nothing),...orders].join(" · ");};
 const people=staff.entries.filter(e=>e.userRef);
 return <section className={d2.roundCard} aria-labelledby="ho-round-title" data-handover-round="">
  <h2 id="ho-round-title">{t.title}</h2>
  {phase==="loading"?<p className={d2.quiet} role="status">{t.loading}</p>:phase==="failed"?<p className={d2.quiet} role="status">{t.failed}</p>:phase==="none"?<p className={d2.quiet} role="status">{t.noBeds}</p>
   :<ul className={d2.roundList}>{beds.map(b=>{const id=(b.patientId as string).toLowerCase(),n=who[id];
    return <li key={b.bedId}><b>{n?.loading?"…":n?.name??"—"}</b> · {[wardName,t.bed+" "+b.bed].filter(Boolean).join(" · ")}<br/>{line(b)}</li>;})}</ul>}
  <div className={d2.roundForm}>
   <label htmlFor="ho-round-to"><span><Pencil aria-hidden="true"/>{t.handTo}</span>
    <select id="ho-round-to" value={to} onChange={e=>setTo(e.target.value)}><option value="">{t.choose}</option>{people.map(e=><option key={e.userRef!} value={e.userRef!}>{e.displayName}</option>)}</select>
    {staff.phase==="failed"&&<small>{t.staffDown}</small>}</label>
   <label htmlFor="ho-round-add"><span><Pencil aria-hidden="true"/>{t.add}</span><input id="ho-round-add" value={extra} maxLength={1000} onChange={e=>setExtra(e.target.value)}/></label>
  </div>
  <div className={d2.roundSend}>{/* enable-nurse-2: on; no service takes a whole-ward handover yet, so pressing it says nothing was saved */}<NotConnectedButton lang={lang} label={t.send} icon={Send} className="button-primary" data="ho-round-send"/></div>
 </section>;
}

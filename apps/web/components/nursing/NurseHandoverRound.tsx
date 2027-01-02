"use client";
/**
 * Drawn "From today's ward round" on the Handover page (3-nurse.html, 13 Dec 2026): each patient in a bed of the nurse's ward as
 * "Name · Ward · Bed n", then "still to check: …" (the checks still listed for today) and the doctor's orders of the stay; under it
 * "Hand over to", "Anything to add" and "Send handover".
 *
 * Reads, the same as the ward round: the ward list (/api/beds/proxy/occupancy), the chosen ward's board, and each stay's ward-check list
 * (M10 encounters/{id}/ward-checks), four at a time. "Send handover" sends the whole-ward handover the service holds since V515
 * (POST handovers/ward through /api/nursing/proxy, ho.submitWard): one batch and one per-patient record for every bed shown, each with
 * that patient's still-to-check line as its situation and "Anything to add" (or the ward's standing sentence) as its recommendation.
 * One command id per intent, kept until the service answers, so a retry after a lost answer replays instead of sending twice.
 * There is no handover draft in the service: nothing is kept server-side until Send is pressed (Write handover keeps its own honest
 * on-screen draft the same way), and nothing is handed over until the receiver accepts.
 */
import {useEffect,useRef,useState} from "react";
import {BedMark} from "../ui/BedMark";
import {uuidV4} from "../../lib/uuid";
import {serverMessage,refusedWith} from "../../lib/clinical/server-message";
import {commandIds,isId,refusal} from "../../lib/nursing/task-direction";
import {Pencil,Send} from "lucide-react";
import {SOURCES,boardUrl,hasRows,parserFor,readPhase,validId,type Read} from "../../lib/dashboards/nurse.mjs";
import {nursingCall} from "../../lib/nursing/client";
import {fetchTwice} from "../../lib/read-again.mjs";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {ordersOf,readWardChecks,readWardChecksTogether,toCheckToday,WARD_ROUND_TEXT,type NursingCall,type Plan} from "./ward-round.mjs";
import {handoverRefusal} from "./handover-records.mjs";
import {ReceiverOptions} from "./ReceiverOptions";
import {checksMadeToday} from "./WardRound";
import {useFacilityProfile} from "../../lib/facility-profile";
import d2 from "./nurse-drawn-2.module.css";

type Lang="en"|"fr";
export const ROUND_TEXT={
 en:{title:"From today's ward round",stillToCheck:"still to check: {c}",nothing:"nothing listed",unread:"the check list could not be read",bed:"Bed",
  handTo:"Hand over to",choose:"Choose",add:"Anything to add",send:"Send handover",sending:"Sending…",
  chooseReceiver:"Choose who receives the handover",sentOk:"Handover sent for {n} patients to {name}. Nothing is handed over until they accept it.",
  leftTitle:"Not handed over",leftSay:"These patients are not in the handover. Your words for them are kept here until you leave this page. Hand each one over with Write handover if it is still needed.",
  leftOpen:"An earlier handover still waits for its receiver.",leftBed:"No longer in a bed of this ward.",leftOther:"Came to the ward or was handed over since.",
  newcomer:"In the ward, but not on the list when this handover was written. Read the patient's record.",
  refused:"Not sent: ",defaultRec:"Continue the checks still listed above and hand over any change to the receiving nurse.",
  loading:"Loading…",noBeds:"No patient is in a bed on your ward.",noWards:"No ward has been created yet. The ward manager or the hospital administrator adds the wards and their beds on the Bed board.",failed:"The ward could not be read. This does not mean there is nothing to hand over.",staffDown:"The staff list could not be loaded."},
 fr:{title:"Issu du tour de salle d'aujourd'hui",stillToCheck:"reste à vérifier : {c}",nothing:"rien n’est listé",unread:"la liste des contrôles n’a pas pu être lue",bed:"Lit",
  handTo:"Transmettre à",choose:"Choisir",add:"À ajouter",send:"Envoyer la transmission",sending:"Envoi…",
  chooseReceiver:"Choisissez qui reçoit la transmission",sentOk:"Transmission envoyée pour {n} patients à {name}. Rien n’est transmis tant qu’elle n’est pas acceptée.",
  leftTitle:"Non transmis",leftSay:"Ces patients ne sont pas dans la transmission. Vos mots pour eux restent ici jusqu’à ce que vous quittiez cette page. Transmettez chacun avec « Écrire la transmission » si c’est encore nécessaire.",
  leftOpen:"Une transmission précédente attend encore son destinataire.",leftBed:"N’occupe plus de lit dans ce service.",leftOther:"Arrivé dans le service ou transmis depuis.",
  newcomer:"Dans le service, mais pas sur la liste au moment d’écrire cette transmission. Lisez le dossier du patient.",
  refused:"Non envoyé : ",defaultRec:"Poursuivez les contrôles encore listés ci-dessus et transmettez tout changement à l’infirmier qui prend le relais.",
  loading:"Chargement…",noBeds:"Aucun patient n’occupe de lit dans votre service.",noWards:"Aucun service n’est encore créé. Le responsable du service ou l’administrateur de l’hôpital ajoute les services et leurs lits sur le tableau des lits.",failed:"Le service n’a pas pu être lu. Cela ne veut pas dire qu’il n’y a rien à transmettre.",staffDown:"La liste du personnel n’a pas pu être chargée."},
} as const;
/** Who wrote a received handover (read from the handover the server returns; never sent by the page). */
export const senderOf=(h:Record<string,unknown>):string=>typeof h.senderId==="string"?h.senderId:"";
type Bed={bedId:string;bed:string;patientId:string|null;encounterId:string|null};
/** A patient the service left out of the ward handover, with what the nurse had written for them. */
type Left={patientId:string;encounterId:string;reason:string;bed:string;words:string};
type Ward={wardId:string;ward:string;name:string;occupied?:number};

const get=async(url:string,key:string,signal:AbortSignal):Promise<Read<any>>=>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{const r=await fetchTwice(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});return readPhase(r.status,r.body,parserFor(key));}
 catch{return {phase:"unavailable"};}
};

/** Hands the whole ward over to one nurse in a single command, with what is due and open for each bed. onSent: the page reads its lists again. */
export function NurseHandoverRound({lang,onSent}:{lang:Lang;onSent?:()=>void}){
 const t=ROUND_TEXT[lang],w=WARD_ROUND_TEXT[lang] as Record<string,string>;
 const [ward,setWard]=useState<Ward|null>(null),[phase,setPhase]=useState<"loading"|"ready"|"failed"|"none">("loading");
 const [beds,setBeds]=useState<Bed[]>([]),[plans,setPlans]=useState<Record<string,Plan>>({});
 const zone=useFacilityProfile().timeZone;
 /** The checks already made today, by stay; null when that could not be read: then every check stays on the list. */
 const [made,setMade]=useState<Record<string,Set<string>|null>>({});
 const [to,setTo]=useState(""),[extra,setExtra]=useState("");
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState("");
 const [left,setLeft]=useState<Left[]>([]);
 const cmds=useRef(commandIds(uuidV4)).current;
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
   // The whole ward in one read; a service that does not know that read yet is asked stay by stay.
   const all=list.length?await readWardChecksTogether(call,list.map(b=>b.encounterId as string).slice(0,50)):{};
   if(c.signal.aborted)return;
   if(all){setPlans(m=>({...m,...all}));queue.splice(0,50);}
   const worker=async()=>{for(let b=queue.shift();b;b=queue.shift()){const p=await readWardChecks(call,b.encounterId as string);if(c.signal.aborted)return;const id=b.encounterId as string;setPlans(m=>({...m,[id]:p}));}};
   await Promise.all(Array.from({length:Math.min(4,queue.length)},worker));
  })();
  return()=>c.abort();},[]);
 useEffect(()=>{let live=true;const queue=beds.filter(b=>plans[b.encounterId as string]?.phase==="ready"&&made[b.encounterId as string]===undefined);
  const worker=async()=>{for(let b=queue.shift();b&&live;b=queue.shift()){const id=b.encounterId as string,m=await checksMadeToday(b.patientId as string,id,plans[id],zone).catch(()=>null);if(live)setMade(x=>({...x,[id]:m}));}};
  void Promise.all(Array.from({length:4},worker));
  return()=>{live=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[beds,plans]);
 const reading=beds.some(b=>{const p=plans[b.encounterId as string];return !p||(p.phase==="ready"&&made[b.encounterId as string]===undefined);});
 const who=usePatientIdentities([...beds.map(b=>b.patientId as string),...left.map(x=>x.patientId)]);
 const wardName=ward?(ward.name||ward.ward):"";
 const line=(b:Bed)=>{const p=plans[b.encounterId as string];
  if(!p)return "…";
  if(p.phase!=="ready")return t.stillToCheck.replace("{c}",t.unread);
  const done=made[b.encounterId as string];if(done===undefined)return "…";
  const checks=toCheckToday(p).filter(c=>!done?.has(c.kind)).map(c=>w["check_"+c.kind]).filter(Boolean);
  const orders=ordersOf(p).map(o=>o.reason).filter((x):x is string=>!!x);
  return [t.stillToCheck.replace("{c}",checks.length?checks.join(", "):t.nothing),...orders].join(" · ");};
 const send=async()=>{
  if(busy)return;
  if(!ward||!isId(ward.wardId)){setMsg(t.failed);return;}
  if(!isId(to)){setMsg(t.chooseReceiver);document.getElementById("ho-round-to")?.focus();return;}
  if(!beds.length){setMsg(t.noBeds);return;}
  const rec=extra.trim().slice(0,1000)||t.defaultRec;
  // One sentence for the whole ward goes once: written again for each patient, a full ward would be larger than the service accepts.
  const body={wardId:ward.wardId.toLowerCase(),receiverId:to.toLowerCase(),situation:t.newcomer,recommendation:rec,...(extra.trim()?{generalMessage:extra.trim().slice(0,1000)}:{}),
   patients:beds.map(b=>({encounterId:(b.encounterId as string).toLowerCase(),patientId:(b.patientId as string).toLowerCase(),situation:line(b).slice(0,1000)}))};
  setBusy(true);setMsg("");
  try{
   const r=await nursingCall("POST","handovers/ward",{commandId:cmds.id("ward-handover",body),...body});
   if(!r.ok){setMsg(refusedWith(t.refused,r.error,handoverRefusal(r.error,lang)||refusal(r.error,lang,serverMessage)));return;}
   cmds.done("ward-handover",body);
   const n=typeof r.data.patientCount==="number"?r.data.patientCount:beds.length;
   const skipped=(Array.isArray(r.data.leftOut)?r.data.leftOut:[]) as {patientId?:unknown;encounterId?:unknown;reason?:unknown}[];
   setLeft(skipped.filter(x=>isId(String(x.encounterId))&&isId(String(x.patientId))).map(x=>{const id=String(x.encounterId).toLowerCase(),wrote=body.patients.find(p=>p.encounterId===id);
    return {patientId:String(x.patientId).toLowerCase(),encounterId:id,reason:String(x.reason),bed:beds.find(b=>b.encounterId?.toLowerCase()===id)?.bed??"",words:[wrote?.situation,extra.trim()].filter(Boolean).join(" · ")};}));
   setMsg(t.sentOk.replace("{n}",String(n)).replace("{name}",staff.find(to)?.displayName??to.slice(0,8)));
   onSent?.();
  }finally{setBusy(false);}
 };
 return <section className={d2.roundCard} aria-labelledby="ho-round-title" data-handover-round="">
  <h2 id="ho-round-title">{t.title}</h2>
  {phase==="loading"?<p className={d2.quiet} role="status">{t.loading}</p>:phase==="failed"?<p className={d2.quiet} role="status">{t.failed}</p>:phase==="none"?<p className={d2.quiet} role="status">{ward?t.noBeds:t.noWards}</p>
   :<ul className={d2.roundList}>{beds.map(b=>{const id=(b.patientId as string).toLowerCase(),n=who[id];
    return <li key={b.bedId}><b>{n?.loading?"…":n?.name??"—"}</b> · <BedMark/>{[wardName,t.bed+" "+b.bed].filter(Boolean).join(" · ")}<br/>{line(b)}</li>;})}</ul>}
  <div className={d2.roundForm}>
   <label htmlFor="ho-round-to"><span><Pencil aria-hidden="true"/>{t.handTo}</span>
    <select id="ho-round-to" value={to} onChange={e=>setTo(e.target.value)}><option value="">{t.choose}</option><ReceiverOptions entries={staff.entries} lang={lang}/></select>
    {staff.phase==="failed"&&<small>{t.staffDown}</small>}</label>
   <label htmlFor="ho-round-add"><span><Pencil aria-hidden="true"/>{t.add}</span><input id="ho-round-add" value={extra} maxLength={1000} onChange={e=>setExtra(e.target.value)}/></label>
  </div>
  {msg&&<p className={d2.quiet} role="status" aria-live="polite" data-ho-round-msg="">{msg}</p>}
  {left.length>0&&<div role="alert" data-ho-left-out=""><h3>{t.leftTitle}</h3><p className={d2.quiet}>{t.leftSay}</p>
   <ul className={d2.roundList}>{left.map(x=>{const n=who[x.patientId];
    return <li key={x.encounterId}><b>{n?.loading?"…":n?.name??"—"}</b>{x.bed&&<> · <BedMark/>{t.bed+" "+x.bed}</>}<br/>{x.reason==="HANDOVER_OPEN"?t.leftOpen:x.reason==="NOT_IN_BED"?t.leftBed:t.leftOther}{x.words&&<><br/>{x.words}</>}</li>;})}</ul></div>}
  <div className={d2.roundSend}><button type="button" className="button-primary" onClick={()=>void send()} disabled={busy||reading||phase!=="ready"} aria-busy={busy||undefined} data-ho-round-send=""><Send aria-hidden="true"/>{busy?t.sending:t.send}</button></div>
 </section>;
}

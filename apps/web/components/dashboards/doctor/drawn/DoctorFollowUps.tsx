"use client";
/**
 * Follow-ups, exactly as drawn (2-doctor.html, menu "Follow-ups", 13 Dec 2026): Book follow-up, the four tiles (Due today, Coming up,
 * Missed — call them, Done), the tabs Today / Upcoming / Missed / Done, the "<tab> follow-ups" list (Patient, Why, Due, Where it stands,
 * Action: Details), "Other follow-ups screens" (Discharge planning, Discharge authorisation) and "Where follow-ups stand".
 *
 * Read: the scheduling waitlist (/api/scheduling/proxy/waitlist/page, M02-S04 "Waitlist and rescheduling", the menu item's own screen):
 * a patient to see again with the wished window. Today: the window starts today; Upcoming: later; Missed: still waiting after the window;
 * Done: booked. Where it stands: Asked (waiting), Booked (offered or booked); Came and Closed are not sent. Why and the phone (Call) come from
 * the doctor's follow-up (/api/scheduling/proxy/follow-ups, V100), written after the waitlist entry with its own idempotency key.
 * A follow-up asked at discharge has no waitlist entry: it is listed from the follow-ups themselves, with its own state.
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {CalendarClock,CalendarDays,CalendarPlus,Check,CircleCheck,Clock,Eye,LogOut,MessageSquare,MousePointerClick,Loader,Phone,TriangleAlert,User,Pencil,X} from "lucide-react";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {DischargeAuthorisationDrawn,DischargePlanningDrawn} from "./DoctorAdtForms";
import {useJsonRead} from "../DrawnMore";
import {usePatientIdentities,patientLabel} from "../../../shared-pickers/pickers";
{}import {facilityDay} from "../../../../lib/facility-format";
import {facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {Acts,Btn,Card,Chart,Charts,Detail,Drawer,Field,Head,ListBar,More,Page,Panel,PatientWho,Ring,Steps,Table,Tabs,Tiles,Unread,cx,dayWords,matches,useLang,type Lang} from "./Kit";
import {api as schedulingApi,uuid as uuidRe} from "../../../../lib/scheduling/client";
import {ResourceSelect,type ResourceList} from "../../../scheduling/pickers";
import {IdentityProofIssue} from "../../../registry/IdentityProofIssue";
import {uuidV4} from "../../../../lib/uuid";

export type Wait={id:string;patientId:string|null;status:string;from:string|null;until:string|null;createdAt:string|null;followUp?:FollowUp};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown)=>typeof v==="string"&&v?v:null;
export function parseWaitlist(body:unknown):Wait[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return (items.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>UUID.test(String(x.id))).map(x=>{const p=str(x.patient_ref)??str(x.patientRef);
  return {id:String(x.id),patientId:p&&UUID.test(p)?p.toLowerCase():null,status:String(x.status??"").toUpperCase(),from:str(x.preferred_from)??str(x.preferredFrom),until:str(x.preferred_until)??str(x.preferredUntil),createdAt:str(x.created_at)??str(x.createdAt)};});
}
export type FollowUp={followUpId:string;patientRef:string;dueOn:string;reason:string;contactPhone:string|null;status:string;stands:string;createdAt:string};
/** GET /api/scheduling/proxy/follow-ups (scheduling-core V100). */
export function parseFollowUps(body:unknown):FollowUp[]|null{
 if(!Array.isArray(body))return null;
 return body.filter((x):x is FollowUp=>!!x&&typeof x==="object"&&typeof (x as FollowUp).followUpId==="string"&&typeof (x as FollowUp).reason==="string")
  .map(x=>({...x,patientRef:String(x.patientRef).toLowerCase()}));
}
type Tab="today"|"upcoming"|"missed"|"done";
const TEXT={
 en:{title:"Follow-ups",line:"Patients you asked to see again, and what happens to each.",book:"Book follow-up",tiles:"Follow-ups",dueToday:"Due today",comingUp:"Coming up",missedCall:"Missed — call them",
  done:"Done",tabs:"Follow-up lists",today:"Today",upcoming:"Upcoming",missed:"Missed",listToday:"Today follow-ups",listUpcoming:"Upcoming follow-ups",listMissed:"Missed follow-ups",listDone:"Done follow-ups",
  patient:"Patient",why:"Why",due:"Due",stands:"Where it stands",action:"Action",other:"Other follow-ups screens",planning:"Discharge planning",authorisation:"Discharge authorisation",
  chart:"Where follow-ups stand",word:"follow-ups",noService:"Not sent: the waitlist does not say whether the patient came or the follow-up is closed.",date:"Date",reason:"Reason",
  bookBtn:"Book",asked:"Asked",booked:"Booked",came:"Came",closed:"Closed",
  details:"Details",call:"Call",phone:"Phone to call if missed",needWhy:"Write why the patient should come back.",fuFailed:"Put on the waitlist, but the reason and phone were not saved: ",noPhoneW:"No phone given",what:"the follow-up list",item:"Item",asked2:"Asked on",window:"Wished window",state:"State",
  waiting:"Waiting",offered:"Slot offered",bookedW:"Booked",cancelled:"Cancelled",title2:"Follow-up · {n}",
  resource:"Resource",priority:"Priority (1–9)",untilW:"Until",closeBtn:"Close",needPatient:"Check the patient's identity first.",needResource:"Choose a resource first.",refused:"Not recorded: "},
 fr:{title:"Suivis",line:"Les patients que vous avez demandé à revoir, et ce qu’il advient de chacun.",book:"Programmer un suivi",tiles:"Suivis",dueToday:"Prévus aujourd’hui",comingUp:"À venir",missedCall:"Manqués — appelez-les",
  done:"Faits",tabs:"Listes de suivis",today:"Aujourd’hui",upcoming:"À venir",missed:"Manqués",listToday:"Suivis du jour",listUpcoming:"Suivis à venir",listMissed:"Suivis manqués",listDone:"Suivis faits",
  patient:"Patient",why:"Motif",due:"Prévu",stands:"Où il en est",action:"Action",other:"Autres écrans de suivi",planning:"Préparation de la sortie",authorisation:"Autorisation de sortie",
  chart:"Où en sont les suivis",word:"suivis",noService:"Non envoyé : la liste d’attente ne dit pas si le patient est venu ni si le suivi est clos.",date:"Date",reason:"Motif",
  bookBtn:"Programmer",asked:"Demandé",booked:"Programmé",came:"Venu",closed:"Clos",
  details:"Détails",call:"Appeler",phone:"Téléphone à appeler en cas d’absence",needWhy:"Indiquez pourquoi le patient doit revenir.",fuFailed:"Inscrit sur la liste d’attente, mais le motif et le téléphone n’ont pas été enregistrés : ",noPhoneW:"Aucun téléphone donné",what:"la liste des suivis",item:"Élément",asked2:"Demandé le",window:"Période souhaitée",state:"État",
  waiting:"En attente",offered:"Créneau proposé",bookedW:"Programmé",cancelled:"Annulé",title2:"Suivi · {n}",
  resource:"Ressource",priority:"Priorité (1–9)",untilW:"Jusqu’au",closeBtn:"Fermer",needPatient:"Contrôlez d’abord l’identité du patient.",needResource:"Choisissez d’abord une ressource.",refused:"Non enregistré : "},
} as const;

/** The drawing's Follow-ups screens (G["Follow-ups"]): the list, Discharge planning, Discharge authorisation. */
export const FOLLOW_UP_SCREENS:readonly GenericScreen[]=[
 {en:"Follow-ups today",fr:"Suivis du jour",lineEn:"Patients you asked to see again",lineFr:"Les patients que vous avez demandé à revoir",icon:CalendarDays},
 {en:"Discharge planning",fr:"Préparation de la sortie",lineEn:"Plan the way home",lineFr:"Préparer le retour à la maison",icon:LogOut},
 {en:"Discharge authorisation",fr:"Autorisation de sortie",lineEn:"Sign the discharge",lineFr:"Signer la sortie",icon:LogOut},
];
export function DoctorFollowUps({lang:asked,initialSub=0}:{lang?:Lang;initialSub?:number}){
 const lang=useLang(asked),t=TEXT[lang];
 const [sub,setSub]=useState(initialSub);
 const [tab,setTab]=useState<Tab>("today"),[q,setQ]=useState(""),[booking,setBooking]=useState(false);
 const hospital=useFacilityProfile();
 const zone=hospital.timeZone??null,today=facilityToday();
 const [tick,setTick]=useState(0);
 const read=useJsonRead<Wait[]>("/api/scheduling/proxy/waitlist/page?limit=100",parseWaitlist,tick);
 // Why and the phone to call: the follow-ups the doctor asked for (scheduling-core V100), matched to the waitlist row by patient, newest first.
 // The service lists the oldest due date first and at most 100, so the read starts 90 days back: a new follow-up is not pushed out by old ones.
 const [fuFrom]=useState(()=>facilityDay(Date.now()-90*86400000,zone));
 const fus=useJsonRead<FollowUp[]>("/api/scheduling/proxy/follow-ups?limit=100&from="+fuFrom,parseFollowUps,tick);
 const fuOf=(w:Wait)=>w.followUp??(w.patientId?(fus.data??[]).filter(f=>f.patientRef===w.patientId&&f.status==="OPEN").sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]??null:null);
 // "Book follow-up" writes a waitlist entry and a follow-up due on its first day (else the day it was asked): that pair is one row. A follow-up
 // with no such entry (asked at discharge) is a row of its own.
 const all=useMemo(()=>{
  const waits=(read.data??[]).filter(w=>w.status!=="CANCELLED"),taken=new Set(waits.map(w=>{const at=w.from??w.createdAt;return w.patientId+"|"+(at?facilityDay(at,zone):"");}));
  const own=(fus.data??[]).filter(f=>f.status!=="CANCELLED"&&f.stands!=="CANCELLED"&&!taken.has(f.patientRef+"|"+f.dueOn))
   .map((f):Wait=>({id:f.followUpId,patientId:UUID.test(f.patientRef)?f.patientRef:null,status:f.stands==="BOOKED"||f.stands==="DONE"?"BOOKED":"WAITING",from:null,until:null,createdAt:f.createdAt,followUp:f}));
  return [...waits,...own];
 },[read.data,fus.data,zone]);
 const who=usePatientIdentities(all.map(w=>w.patientId).filter((x):x is string=>!!x));
 const [now]=useState(()=>Date.now());
 const [open,setOpen]=useState<Wait|null>(null);
 const live=(w:Wait)=>w.status==="WAITING"||w.status==="OFFERED";
 const day=(v:string|null)=>v?facilityDay(v,zone):null;
 /** The day a row is due: a follow-up's own date, else the first day of the wished window. */
 const due=(w:Wait)=>w.followUp?.dueOn??day(w.from);
 const groups:Record<Tab,Wait[]>={
  today:all.filter(w=>live(w)&&due(w)===today),
  upcoming:all.filter(w=>live(w)&&(due(w)??"")>today),
  missed:all.filter(w=>w.followUp?w.followUp.stands==="MISSED":w.status==="WAITING"&&!!w.until&&Date.parse(w.until)<now),
  done:all.filter(w=>w.status==="BOOKED")};
 const ready=read.phase==="ready";
 if(sub>0)return <Page data-drawn-doctor="follow-ups-other"><GenericDrawn item={{en:"Follow-ups",fr:"Suivis"}} icon={CalendarDays} screens={FOLLOW_UP_SCREENS} sub={sub} onSub={setSub} lang={lang}>{sub===1?<DischargePlanningDrawn lang={lang}/>:<DischargeAuthorisationDrawn lang={lang}/>}</GenericDrawn><div className={cx.end}/></Page>;
 const titles:Record<Tab,string>={today:t.listToday,upcoming:t.listUpcoming,missed:t.listMissed,done:t.listDone};
 const list=groups[tab].filter(w=>matches(q,w.patientId?who[w.patientId]?.name:null));
 const steps=[{icon:Pencil,label:t.asked},{icon:CalendarDays,label:t.booked},{icon:User,label:t.came},{icon:Check,label:t.closed}];
 const reached=(w:Wait)=>w.followUp?.stands==="DONE"?3:w.status==="BOOKED"||w.status==="OFFERED"?2:1;
 const stateWord=(w:Wait)=>w.followUp?.stands==="DONE"?t.came:w.status==="WAITING"?t.waiting:w.status==="OFFERED"?t.offered:w.status==="BOOKED"?t.bookedW:t.cancelled;
 const name=(w:Wait)=>patientLabel(w.patientId&&who[w.patientId]?{...who[w.patientId],age:null}:undefined,lang);
 return <Page data-drawn-doctor="follow-ups">
  <Head icon={CalendarDays} title={t.title} line={t.line} id="fu-title" actions={<Btn primary icon={CalendarPlus} onClick={()=>setBooking(true)}>{t.book}</Btn>}/>
  <Tiles label={t.tiles} items={[
   {key:"today",icon:CalendarDays,label:t.dueToday,value:ready?groups.today.length:null,why:t.what},{key:"up",icon:CalendarClock,label:t.comingUp,value:ready?groups.upcoming.length:null,why:t.what},
   {key:"missed",icon:TriangleAlert,label:t.missedCall,value:ready?groups.missed.length:null,why:t.what},{key:"done",icon:CircleCheck,label:t.done,value:ready?groups.done.length:null,why:t.what}]}/>
  <Tabs idPrefix="fu" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"today",label:t.today,icon:CalendarDays,count:ready?groups.today.length:null},{key:"upcoming",label:t.upcoming,icon:CalendarDays,count:ready?groups.upcoming.length:null},
   {key:"missed",label:t.missed,icon:CalendarDays,tone:"amber",count:ready?groups.missed.length:null},{key:"done",label:t.done,icon:CalendarDays,count:ready?groups.done.length:null}]}/>
  <Panel idPrefix="fu" active={tab}>
   <Card icon={CalendarDays} title={titles[tab]} id="fu-list-h">
    <ListBar q={q} onQ={setQ} shown={list.length} total={groups[tab].length} lang={lang}/>
    <Unread phase={read.phase} lang={lang} what={t.what}/>
    {ready&&<Table lang={lang} caption={titles[tab]} empty={list.length===0} cols={[{icon:User,label:t.patient},{icon:MessageSquare,label:t.why},{icon:Clock,label:t.due},{icon:Loader,label:t.stands},{icon:MousePointerClick,label:t.action}]}>
     {list.map(w=><tr key={w.id}><td>{w.patientId?<PatientWho who={who[w.patientId]} lang={lang}/>:"—"}</td>
      <td>{fuOf(w)?.reason??<span aria-hidden="true">—</span>}</td><td>{w.followUp?dayWords(w.followUp.dueOn,lang):w.from?showTime(w.from):"—"}</td>
      <td><Steps steps={steps} reached={reached(w)} word={stateWord(w)}/></td>
      <td><span data-row-actions="">{tab==="missed"&&(fuOf(w)?.contactPhone?<Btn icon={Phone} href={"tel:"+fuOf(w)!.contactPhone!.replace(/[^+0-9]/g,"")}>{t.call}</Btn>:<Btn icon={Phone} why={t.noPhoneW}>{t.call}</Btn>)}<Btn primary icon={Eye} onClick={()=>setOpen(w)}>{t.details}</Btn></span></td></tr>)}
    </Table>}
   </Card>
  </Panel>
  <More label={t.other}>
   <Btn icon={LogOut} onClick={()=>setSub(1)}>{t.planning}</Btn>
   <Btn icon={LogOut} onClick={()=>setSub(2)}>{t.authorisation}</Btn>
  </More>
  <Charts label={t.chart}><Chart icon={Loader} title={t.chart}>{ready?<Ring word={t.word} label={t.chart} rows={[
   {key:"today",label:t.today,value:groups.today.length,tone:"navy"},{key:"up",label:t.upcoming,value:groups.upcoming.length,tone:"blue"},
   {key:"missed",label:t.missed,value:groups.missed.length,tone:"green"},{key:"done",label:t.done,value:groups.done.length,tone:"amber"}]}/>:<Unread phase={read.phase} lang={lang} what={t.what}/>}</Chart></Charts>
  <div className={cx.end}/>
  {booking&&<BookFollowUp lang={lang} onClose={()=>setBooking(false)} onDone={()=>setTick(n=>n+1)}/>}
  {open&&<Drawer title={t.title2.replace("{n}",name(open))} onClose={()=>setOpen(null)} lang={lang}>
   {open.patientId&&<PatientWho who={who[open.patientId]} lang={lang}/>}<div className={cx.gap10}/>
   <Detail lang={lang} rows={[[t.asked2,open.createdAt?showTime(open.createdAt):"—"],open.followUp?[t.due,dayWords(open.followUp.dueOn,lang)]:[t.window,(open.from?showTime(open.from):"—")+" – "+(open.until?showTime(open.until):"—")],[t.state,stateWord(open)],[t.reason,fuOf(open)?.reason??"—"],[t.phone,fuOf(open)?.contactPhone??"—"]]}/>
   <Steps steps={steps} reached={reached(open)} word={stateWord(open)}/>
  </Drawer>}
 </Page>;
}

/** "Book follow-up", as drawn: the patient's identity proof (M01→M02 waitlist flow), a resource, the wished window and
 *  priority, then Book. The waitlist service takes no reason text (the drawn Why stays unsent, said in words). One
 *  idempotency key per booking intent. */
function BookFollowUp({lang,onClose,onDone}:{lang:Lang;onClose:()=>void;onDone?:(m:string)=>void}){
 const t=TEXT[lang];
 const [patientRef,setPatientRef]=useState(""),[proofId,setProofId]=useState(""),[resourceId,setResourceId]=useState("");
 const [priority,setPriority]=useState("5"),[from,setFrom]=useState(""),[until,setUntil]=useState(""),[reason,setReason]=useState(""),[phone,setPhone]=useState("");
 const fuKey=useRef<{k:string;id:string}|null>(null);
 const hospitalZone=useFacilityProfile().timeZone??null;
 const [list,setList]=useState<ResourceList>({rows:[],ready:false,failure:null});
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const intent=useRef<{k:string;id:string}|null>(null);
 useEffect(()=>{let live=true;void schedulingApi<import("../../../../lib/scheduling/client").Row[]>("GET","resources",{query:{limit:100}}).then(r=>{if(live)setList(r.ok?{rows:r.data,ready:true,failure:null}:{rows:[],ready:false,failure:{status:r.status,code:r.error}});});return()=>{live=false;};},[]);
 const book=async()=>{
  const pri=Number(priority);
  if(!proofId||!uuidRe.test(patientRef)){setError(t.needPatient);return;}
  if(!uuidRe.test(resourceId)){setError(t.needResource);return;}
  if(reason.trim().length<2){setError(t.needWhy);return;}
  if(!Number.isInteger(pri)||pri<1||pri>9){setError(t.bookBtn);return;}
  const fromMs=from?Date.parse(from):undefined,untilMs=until?Date.parse(until):undefined;
  if(untilMs!==undefined&&fromMs!==undefined&&untilMs<=fromMs){setError(t.bookBtn);return;}
  const payload={patientRef,proofId,resourceId,priority:pri,...(fromMs!==undefined?{preferredFrom:new Date(fromMs).toISOString()}:{}),...(untilMs!==undefined?{preferredUntil:new Date(untilMs).toISOString()}:{})};
  const ks=JSON.stringify(payload);if(intent.current?.k!==ks)intent.current={k:ks,id:uuidV4()};
  setBusy(true);setError("");
  const r=await schedulingApi("POST","waitlist",{body:payload,idempotencyKey:intent.current.id});
  setBusy(false);
  if(!r.ok){if(r.status>0&&r.status<500)intent.current=null;setError(t.refused+r.error);return;}
  intent.current=null;
  // The reason and the phone are kept as the doctor's follow-up (V100); due on the first day of the wished window, else today.
  const fu={patientRef,dueOn:fromMs!==undefined?facilityDay(fromMs,hospitalZone):facilityToday(),reason:reason.trim(),contactPhone:phone.trim()||null};
  const fs=JSON.stringify(fu);if(fuKey.current?.k!==fs)fuKey.current={k:fs,id:uuidV4()};
  setBusy(true);
  const f=await schedulingApi("POST","follow-ups",{body:fu,idempotencyKey:fuKey.current.id});
  setBusy(false);
  if(!f.ok){if(f.status>0&&f.status<500)fuKey.current=null;onDone?.(t.bookedW);setError(t.fuFailed+f.error);return;}
  fuKey.current=null;onDone?.(t.bookedW);onClose();};
 return <Drawer title={t.book} onClose={onClose} lang={lang}>
  <IdentityProofIssue id="bf-proof" lang={lang} purpose="WAITLIST" onProof={(pid,pref)=>{setProofId(pid);setPatientRef(pref);}}/>
  <ResourceSelect label={t.resource} lang={lang} list={list} value={resourceId} required onChange={setResourceId}/>
  <Field id="bf-pri" label={t.priority}><select id="bf-pri" className={cx.in} value={priority} onChange={e=>setPriority(e.target.value)}>
   {[1,2,3,4,5,6,7,8,9].map(n=><option key={n} value={n}>{n}</option>)}</select></Field>
  <Field id="bf-from" label={t.window}><input id="bf-from" type="datetime-local" className={cx.in} value={from} onChange={e=>setFrom(e.target.value)}/></Field>
  <Field id="bf-until" label={t.untilW}><input id="bf-until" type="datetime-local" className={cx.in} min={from||undefined} value={until} onChange={e=>setUntil(e.target.value)}/></Field>
  <Field id="bf-r" label={t.reason}><input id="bf-r" className={cx.in} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)} /></Field>
  <Field id="bf-ph" label={t.phone}><input id="bf-ph" className={cx.in} type="tel" inputMode="tel" maxLength={32} value={phone} onChange={e=>setPhone(e.target.value)}/></Field>
  {error&&<p role="alert">{error}</p>}
  <Acts><Btn icon={X} onClick={onClose}>{t.closeBtn}</Btn><Btn primary icon={Check} busy={busy} onClick={()=>void book()}>{t.bookBtn}</Btn></Acts>
 </Drawer>;
}
export default DoctorFollowUps;

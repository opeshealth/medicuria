"use client";
/**
 * The two drawn nurse forms of 3-nurse.INTEGRATION.md "Forms" that had no screen yet:
 *  - "Report a death to the doctor" / "Signaler un décès au médecin" (Inpatients, 3-death.js addon): Patient, Time found, What you saw, Colleague present, all required; submit "Call the doctor".
 *  - "Ask for a swap" / "Demander un échange" (Team & roster › Cover & swaps): Date, My shift (Morning 07–15, Afternoon 15–23, Night 23–07), Who covers; submit "Send request".
 * Patient choices come from the real inpatient list the page already reads; colleagues are not listed because no roster-swap service exists.
 * The death report is kept by the M10 nursing service (V602, POST death-reports): append-only, audited, and its outbox event asks M37 to
 * call the doctor on duty. Ask for a swap uses the HR roster-swap request the doctor's Team page uses (M24, POST roster-swaps with an
 * idempotency key; the server checks the shift is the caller's own): the date and the drawn shift band pick the nurse's own published
 * shift; colleagues come from the HR staff directory.
 */
import {useEffect,useRef,useState} from "react";
import {call,newKey} from "../../lib/hr/client";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import {facilityDay} from "../../lib/facility-format";
import {nursingCall} from "../../lib/nursing/client";
import {uuidV4} from "../../lib/uuid";
import {dayOfTime} from "../../lib/beds/ward-record";
import {refusedMessage} from "../../lib/clinical/server-message";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {facilityInputToIso} from "../dashboards/kit";
import {Check,FileBadge,Repeat} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import {FormDialog,type L} from "../drawn-work/DrawnKit";

const DEATH={
 en:{open:"Report a death to the doctor",title:"Report a death to the doctor",intro:"Only a doctor can confirm a death. This calls the doctor on duty and keeps your observations.",
  patient:"Patient",time:"Time found",saw:"What you saw",colleague:"Colleague present",ok:"Call the doctor",close:"Close",
  sent:"Report kept. The doctor on duty is being called.",refused:"Not saved: ",future:"The time found cannot be later than now."},
 fr:{open:"Signaler un décès au médecin",title:"Signaler un décès au médecin",intro:"Seul un médecin peut constater un décès. Ceci appelle le médecin de garde et conserve vos observations.",
  patient:"Patient",time:"Heure de la constatation",saw:"Ce que vous avez observé",colleague:"Collègue présent",ok:"Appeler le médecin",close:"Fermer",
  sent:"Signalement conservé. Le médecin de garde est appelé.",refused:"Non enregistré : ",future:"L’heure de la constatation ne peut pas être après maintenant."},
} as const;

const SWAP={
 en:{open:"Ask for a swap",title:"Ask for a swap",date:"Date",shift:"My shift",cover:"Who covers",ok:"Send request",close:"Close",
  shifts:[["morning","Morning 07–15"],["afternoon","Afternoon 15–23"],["night","Night 23–07"]] as [string,string][],
  sent:"Swap request sent to the roster reviewer.",noShift:"You have no published shift in that slot on that date.",noOwn:"Your staff record is not linked: ask HR.",failed:"Not sent: "},
 fr:{open:"Demander un échange",title:"Demander un échange",date:"Date",shift:"Ma garde",cover:"Remplacé par",ok:"Envoyer la demande",close:"Fermer",
  shifts:[["morning","Matin 07–15"],["afternoon","Après-midi 15–23"],["night","Nuit 23–07"]] as [string,string][],
  sent:"Demande d’échange envoyée au valideur du planning.",noShift:"Vous n’avez pas de garde publiée sur ce créneau à cette date.",noOwn:"Votre dossier du personnel n’est pas relié : demandez aux RH.",failed:"Non envoyé : "},
} as const;

export type DeathPatient={id:string;label:string};

/** Inpatients: the drawn button over the list and its dialog. */
export function ReportDeathButton({lang,patients}:{lang:L;patients:DeathPatient[]}){
 const [open,setOpen]=useState(false);const t=DEATH[lang];
 const [said,setSaid]=useState("");const profile=useFacilityProfile();
 // one command id per intent: a retry after a lost reply replays instead of making a second report
 const cmd=useRef<{key:string;id:string}|null>(null);
 const submit=async(v:Record<string,string>):Promise<string|null>=>{
  const inHospital=(x:string)=>facilityInputToIso(x,profile.timeZone||undefined),day=dayOfTime("past",facilityToday(),v.t??"",inHospital),foundAt=day?inHospital(day+"T"+v.t):"";
  if(!foundAt)return t.future;
  const key=JSON.stringify([v.p,foundAt,v.o,v.c]);
  if(cmd.current?.key!==key)cmd.current={key,id:uuidV4()};
  const r=await nursingCall("POST","death-reports",{commandId:cmd.current.id,patientId:v.p.toLowerCase(),foundAt,observations:v.o,colleaguePresent:v.c});
  if(!r.ok)return refusedMessage(t.refused,r.error,lang);
  cmd.current=null;setOpen(false);setSaid(t.sent);return null;
 };
 return <div className="cx-row end" data-nurse-report-death="">
  <button type="button" className="button-secondary" onClick={()=>setOpen(true)}><FileBadge aria-hidden="true"/><span>{t.open}</span></button>
  {open&&<FormDialog lang={lang} title={t.title} intro={t.intro} ok={t.ok} close={t.close} onClose={()=>setOpen(false)} onSubmit={submit} fields={[
   {name:"p",label:t.patient,type:"select",required:true,options:patients.map(p=>[p.id,p.label])},
   {name:"t",label:t.time,type:"time",required:true},
   {name:"o",label:t.saw,type:"textarea",required:true},
   {name:"c",label:t.colleague,type:"text",required:true},
  ]}/>}
  {said&&<span className="visually-hidden" role="status" aria-live="polite">{said}</span>}
 </div>;
}

/** Team & roster › Cover & swaps: the drawn "Ask for a swap" button and its dialog, sent to the HR roster-swap service. */
type RShift={id:string;staffId:string;startsAt:string};
const sx=(v:unknown)=>typeof v==="string"?v:"";
function band(startsAt:string,zone:string|undefined):string{
 const h=Number(new Intl.DateTimeFormat("en-GB",{hour:"2-digit",hour12:false,timeZone:zone}).format(new Date(startsAt)));
 return h>=7&&h<15?"morning":h>=15&&h<23?"afternoon":"night";
}
/** Asks to swap an own published shift with a colleague. It sends a request to human resources; the roster itself does not change here. */
export function AskSwapButton({lang}:{lang:L}){
 const [open,setOpen]=useState(false);const t=SWAP[lang];
 const profile=useFacilityProfile();const zone=profile.timeZone||undefined;
 const [own,setOwn]=useState<string|null>(null),[people,setPeople]=useState<[string,string][]>([]),[shifts,setShifts]=useState<RShift[]>([]);
 const [said,setSaid]=useState("");const key=useRef<{k:string;id:string}|null>(null);
 useEffect(()=>{if(!open||own!==null)return;let live=true;
  void call<{linked:boolean;employment?:{id?:string}}>("GET","me/profile").then(r=>{if(live)setOwn(r.ok&&r.data.linked&&typeof r.data.employment?.id==="string"?r.data.employment.id:"");});
  void cachedGetJson("/api/hr/proxy/staff-directory",{ttlMs:60000}).then((r:{status:number;body:unknown})=>{if(!live)return;
   const l=r.status===200&&r.body&&typeof r.body==="object"&&Array.isArray((r.body as {items?:unknown}).items)?(r.body as {items:Record<string,unknown>[]}).items:[];
   setPeople(l.filter(x=>x&&x.left!==true&&sx(x.id)&&sx(x.displayName)).map(x=>[sx(x.id),sx(x.displayName)+(sx(x.role)?" · "+sx(x.role):"")]));});
  void cachedGetJson("/api/hr/proxy/rosters?status=PUBLISHED&size=25",{ttlMs:30000}).then(async(r:{status:number;body:unknown})=>{
   const l=r.status===200&&r.body&&typeof r.body==="object"&&Array.isArray((r.body as {items?:unknown}).items)?(r.body as {items:Record<string,unknown>[]}).items:[];
   const today=facilityToday();const out:RShift[]=[];
   for(const ro of l.filter(x=>sx(x.periodEnd).slice(0,10)>=today)){
    const d:{status:number;body:unknown}=await cachedGetJson("/api/hr/proxy/rosters/"+encodeURIComponent(sx(ro.id)),{ttlMs:30000});
    const b=d.status===200&&d.body&&typeof d.body==="object"?(d.body as {shifts?:unknown}).shifts:null;
    if(Array.isArray(b))for(const x of b as Record<string,unknown>[])if(x&&sx(x.id)&&sx(x.startsAt))out.push({id:sx(x.id),staffId:sx(x.staffId),startsAt:sx(x.startsAt)});
   }
   if(live)setShifts(out);});
  return()=>{live=false;};},[open,own]);
 const submit=async(v:Record<string,string>):Promise<string|null>=>{
  if(!own)return t.noOwn;
  const mine=shifts.find(x=>x.staffId===own&&facilityDay(x.startsAt,zone??null)===v.sd&&band(x.startsAt,zone)===v.ss);
  if(!mine)return t.noShift;
  const k=JSON.stringify([mine.id,v.sc]);if(key.current?.k!==k)key.current={k,id:newKey()};
  const r=await call("POST","roster-swaps",{key:key.current.id,body:{staffId:own,shiftId:mine.id,colleagueStaffId:v.sc,reason:t.title}});
  if(!r.ok)return refusedMessage(t.failed,r.code,lang);
  key.current=null;setOpen(false);setSaid(t.sent);return null;
 };
 return <>
  <button type="button" className="button-primary" onClick={()=>setOpen(true)} data-nurse-ask-swap=""><Repeat aria-hidden="true"/><span>{t.open}</span></button>
  {open&&<FormDialog lang={lang} title={t.title} ok={t.ok} close={t.close} onClose={()=>setOpen(false)} onSubmit={submit} fields={[
   {name:"sd",label:t.date,type:"date",required:true},
   {name:"ss",label:t.shift,type:"select",required:true,options:t.shifts},
   {name:"sc",label:t.cover,type:"select",required:true,options:people.filter(([id])=>id!==own)},
  ]}/>}
  {said&&<span className="visually-hidden" role="status" aria-live="polite">{said}</span>}
 </>;
}

const SWAP_LIST={
 en:{caption:"My swap requests",date:"Date",shift:"My shift",cover:"Cover by",state:"State",action:"Action",accept:"Accept",accepting:"Accepting…",accepted:"You accepted. The roster reviewer decides.",asksYou:"{n} asks you to cover",acceptFailed:"Not accepted: ",none:"No swap requests yet.",failed:"Your swap requests could not be read. Try again later.",
  states:{REQUESTED:"Waiting",APPROVED:"Approved",REJECTED:"Refused",CANCELLED:"Cancelled"} as Record<string,string>},
 fr:{caption:"Mes demandes d’échange",date:"Date",shift:"Ma garde",cover:"Remplacé par",state:"État",action:"Action",accept:"Accepter",accepting:"Acceptation…",accepted:"Vous avez accepté. Le valideur du planning décide.",asksYou:"{n} vous demande de le remplacer",acceptFailed:"Non accepté : ",none:"Pas encore de demande d’échange.",failed:"Vos demandes d’échange n’ont pas pu être lues. Réessayez plus tard.",
  states:{REQUESTED:"En attente",APPROVED:"Acceptée",REJECTED:"Refusée",CANCELLED:"Annulée"} as Record<string,string>},
} as const;
/** Team & roster › Cover & swaps: the nurse's own swap requests (HR GET roster-swaps?staffId=), the same read as the doctor's Team page. */
export function MySwapRequests({lang}:{lang:L}){
 const t=SWAP_LIST[lang];const profile=useFacilityProfile();
 const [rows,setRows]=useState<Record<string,unknown>[]|null|"failed">(null);const own=useRef("");
 // The colleague's own step (HR POST roster-swaps/{id}/accept; the server checks that the caller is that colleague). The reviewer still decides.
 const [accepted,setAccepted]=useState<ReadonlySet<string>>(new Set()),[busy,setBusy]=useState(""),[problem,setProblem]=useState("");
 const keys=useRef<Record<string,string>>({});
 const accept=async(x:Record<string,unknown>)=>{
  const id=sx(x.id);if(!id||busy)return;
  setBusy(id);setProblem("");
  const r=await call("POST","roster-swaps/"+encodeURIComponent(id)+"/accept",{key:keys.current[id]??=newKey(),body:{expectedVersion:Number(x.version)}});
  setBusy("");
  if(!r.ok){setProblem(refusedMessage(t.acceptFailed,r.code,lang));return;}
  delete keys.current[id];setAccepted(s=>new Set([...s,id]));
 };
 useEffect(()=>{let live=true;
  void call<{linked:boolean;employment?:{id?:string}}>("GET","me/profile").then(async p=>{
   const own=p.ok&&p.data.linked&&typeof p.data.employment?.id==="string"?p.data.employment.id:"";
   if(!own){if(live)setRows("failed");return;}
   ownRef(own);
   const r=await call<{items?:Record<string,unknown>[]}>("GET","roster-swaps",{query:{staffId:own,size:50}});
   if(live)setRows(r.ok&&Array.isArray(r.data.items)?r.data.items:"failed");});
  return()=>{live=false;};},[]);
 function ownRef(v:string){own.current=v;}
 if(rows==="failed")return <p className="g" role="status">{t.failed}</p>;
 if(rows===null)return <p className="g" role="status">…</p>;
 if(!rows.length)return <p className="g" role="status">{t.none}</p>;
 const zone=profile.timeZone||null;
 return <><table className="list-rows" data-nurse-swaps=""><caption className="visually-hidden">{t.caption}</caption>
  <thead><tr><th scope="col"><WordIcon words={t.date}/>{t.date}</th><th scope="col"><WordIcon words={t.shift}/>{t.shift}</th><th scope="col"><WordIcon words={t.cover}/>{t.cover}</th><th scope="col"><WordIcon words={t.state}/>{t.state}</th><th scope="col"><WordIcon words={t.action}/>{t.action}</th></tr></thead>
  <tbody>{rows.map((x,i)=>{
   const id=sx(x.id),asked=!!own.current&&sx(x.colleagueStaffId)===own.current,done=accepted.has(id)||!!sx(x.colleagueAcceptedAt);
   return <tr key={id||i} data-swap-asks-me={asked||undefined}><td data-label={t.date}>{sx(x.startsAt)?facilityDay(sx(x.startsAt),zone):"—"}</td>
   <td data-label={t.shift}>{sx(x.startsAt)?showTime(sx(x.startsAt),{part:"time"})+(sx(x.endsAt)?"–"+showTime(sx(x.endsAt),{part:"time"}):""):"—"}</td>
   <td data-label={t.cover}>{(own.current&&sx(x.staffId)===own.current?[sx(x.colleagueGivenName),sx(x.colleagueFamilyName)]:[sx(x.givenName),sx(x.familyName)]).filter(Boolean).join(" ")||"—"}</td><td data-label={t.state}>{t.states[sx(x.status)]??sx(x.status)}{asked&&<small>{t.asksYou.replace("{n}",[sx(x.givenName),sx(x.familyName)].filter(Boolean).join(" ")||"—")}</small>}</td>
   <td data-label={t.action} data-action>{asked&&sx(x.status)==="REQUESTED"?done?<span role="status">{t.accepted}</span>
    :<button type="button" className="button-primary" disabled={!!busy} aria-busy={busy===id||undefined} onClick={()=>void accept(x)} data-nurse-swap-accept=""><Check aria-hidden="true"/>{busy===id?t.accepting:t.accept}</button>:"—"}</td></tr>;})}</tbody></table>{problem&&<p className="g" role="alert">{problem}</p>}</>;
}

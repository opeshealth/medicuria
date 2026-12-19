"use client";
/**
 * Handover as drawn (2-doctor.html, menu "Handover", 13 Dec 2026): head card with "Write handover", the four tiles (Waiting for me, Unstable
 * patients, Sent, not accepted, Accepted), the For me / Sent by me / History tabs and the "Handovers" list (Number, Shift, From, To, Patients,
 * Progress, Action).
 *
 * Read: the handovers waiting for the signed-in person (/api/nursing/proxy/my-handovers, M10). A handover there is one patient's handover;
 * Open and "Write handover" go to the existing handover screen, where it is accepted or sent back, or written. Handovers the doctor sent (?scope=mine)
 * and past handovers (?scope=myHistory) come from /api/nursing/proxy/handovers. The shift and the patient's stability have no read for the doctor yet: their drawn places say so.
 */
import {useState} from "react";
import Link from "next/link";
import {ArrowRight,ArrowRightLeft,CheckCheck,Clock,Hash,History,Inbox,MousePointerClick,PenLine,Send,TriangleAlert,User,Users,ListChecks,UserRound} from "lucide-react";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,ThIcon,drawn} from "../DrawnPage";
import {NotConnected,drawnMore,useJsonRead} from "../DrawnMore";
import {NoFigure,Pill,ReadLines,WhoCell,useOpenable,usePageLang,type Lang} from "./PageKit";

type Handover={id:string;patientId:string;by:string|null;to:string|null;at:string|null;status:string};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown)=>typeof v==="string"?v:"";
function parseHandovers(body:unknown):Handover[]|null{
 const l=body&&typeof body==="object"&&Array.isArray((body as {handovers?:unknown}).handovers)?(body as {handovers:unknown[]}).handovers:null;
 if(!l)return null;
 return l.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&UUID.test(str((x as Record<string,unknown>).patientId))).map(x=>({id:str(x.handoverId),patientId:str(x.patientId).toLowerCase(),
  by:str(x.submittedBy)||str(x.senderId)||str(x.authorId)||null,to:str(x.receiverId)||null,at:str(x.submittedAt)||null,status:str(x.status).toUpperCase()}));
}
/** V612: patients whose current stability on a live handover the caller sent or receives is Unstable (/unstable-patients?scope=mine). */
const parseUnstableCount=(body:unknown):number|null=>body&&typeof body==="object"&&Array.isArray((body as {patients?:unknown}).patients)?(body as {patients:unknown[]}).patients.length:null;
type Tab="mine"|"sent"|"history";
const TEXT={
 en:{title:"Handover",line:"Pass your patients safely to the next shift. Nothing is handed over until the receiver accepts it.",write:"Write handover",tiles:"Handovers",
  waitingMe:"Waiting for me",unstable:"Unstable patients",sentNot:"Sent, not accepted",accepted:"Accepted",tabs:"Handover lists",forMe:"For me",sentByMe:"Sent by me",history:"History",
  list:"Handovers",number:"Number",shift:"Shift",from:"From",to:"To",patients:"Patients",progress:"Progress",action:"Action",open:"Open",me:"Me",sent:"Sent",
  none:"No handover is waiting for you.",src:"handovers",noneSent:"You have not sent a handover.",noneHistory:"No past handover.",accepted1:"Accepted",returned:"Sent back",withdrawn:"Withdrawn",
  shiftNotYet:"The shift is not sent with a handover yet."},
 fr:{title:"Transmissions",line:"Transmettez vos patients en sécurité à l’équipe suivante. Rien n’est transmis tant que le destinataire ne l’a pas accepté.",write:"Rédiger une transmission",tiles:"Transmissions",
  waitingMe:"En attente pour moi",unstable:"Patients instables",sentNot:"Envoyées, non acceptées",accepted:"Acceptées",tabs:"Listes de transmissions",forMe:"Pour moi",sentByMe:"Envoyées par moi",history:"Historique",
  list:"Transmissions",number:"Numéro",shift:"Garde",from:"De",to:"À",patients:"Patients",progress:"Avancement",action:"Action",open:"Ouvrir",me:"Moi",sent:"Envoyée",
  none:"Aucune transmission ne vous attend.",src:"transmissions",noneSent:"Vous n’avez envoyé aucune transmission.",noneHistory:"Aucune transmission passée.",accepted1:"Acceptée",returned:"Renvoyée",withdrawn:"Retirée",
  shiftNotYet:"La garde n’est pas encore envoyée avec une transmission."},
} as const;

const tab0=()=>"/api/nursing/proxy/handovers?scope=myHistory&limit=100";
export function HandoverPage({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const read=useJsonRead<Handover[]>("/api/nursing/proxy/my-handovers",parseHandovers);
 const sentRead=useJsonRead<Handover[]>("/api/nursing/proxy/handovers?scope=mine&limit=100",parseHandovers);
 const pastRead=useJsonRead<Handover[]>(tab0(),parseHandovers);
 const unstableRead=useJsonRead<number>("/api/nursing/proxy/unstable-patients?scope=mine",parseUnstableCount);
 const mine=read.data??[],sentList=sentRead.data??[],past=pastRead.data??[];
 const who=usePatientIdentities([...mine,...sentList,...past].map(h=>h.patientId));
 const directory=useStaffDirectory();
 const [tab,setTab]=useState<Tab>("mine");
 const ready=read.phase==="ready",sentReady=sentRead.phase==="ready";
 const pill=(st:string)=>st==="ACKNOWLEDGED"?<Pill tone="good">{t.accepted1}</Pill>:st==="REJECTED"?<Pill tone="urgent">{t.returned}</Pill>:st==="WITHDRAWN"?<Pill tone="neutral">{t.withdrawn}</Pill>:<Pill tone="warning">{t.sent}</Pill>;
 const href=open("M10-S04");
 return <div className={drawnMore.page} data-drawn-handover="">
  <DrawnHead icon={ArrowRightLeft} title={t.title} line={t.line} id="ho-title" actions={href&&<Link href={href+"?write=1"} prefetch={false} className={"button-primary "+drawn.headAction}><PenLine aria-hidden="true"/>{t.write}</Link>}/>
  <DrawnStrip label={t.tiles} tiles={[
   {key:"me",icon:Inbox,label:t.waitingMe,value:ready?mine.length:<NoFigure lang={lang}/>},
   {key:"unstable",icon:TriangleAlert,label:t.unstable,value:unstableRead.phase==="ready"&&unstableRead.data!==null?unstableRead.data:<NoFigure lang={lang}/>},
   {key:"sent",icon:Send,label:t.sentNot,value:sentReady?sentList.filter(h=>h.status==="SUBMITTED").length:<NoFigure lang={lang}/>},
   {key:"accepted",icon:CheckCheck,label:t.accepted,value:sentReady?sentList.filter(h=>h.status==="ACKNOWLEDGED").length:<NoFigure lang={lang}/>},
  ]}/>
  <DrawnTabs idPrefix="ho" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"mine",label:t.forMe,icon:Inbox,count:ready?mine.length:undefined},{key:"sent",label:t.sentByMe,icon:Send,count:sentReady?sentList.length:undefined},{key:"history",label:t.history,icon:History,count:pastRead.phase==="ready"?past.length:undefined}]}/>
  <div id={"ho-panel-"+tab} role="tabpanel" aria-labelledby={"ho-tab-"+tab}>
   <DrawnCard icon={ArrowRightLeft} title={t.list} titleId="ho-list-h">
    {(()=>{
     const r=tab==="mine"?read:tab==="sent"?sentRead:pastRead,rows=tab==="mine"?mine:tab==="sent"?sentList:past;
     const empty=tab==="mine"?t.none:tab==="sent"?t.noneSent:t.noneHistory;
     return <>
     <ReadLines reads={[[t.src,r.phase]]} lang={lang}/>
     {r.phase==="ready"&&(rows.length===0?<p className={drawnMore.none}>{empty}</p>:<>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.list}</caption>
       <thead><tr><th scope="col"><ThIcon icon={Hash}/>{t.number}</th><th scope="col"><ThIcon icon={Clock}/>{t.shift}</th><th scope="col"><ThIcon icon={UserRound}/>{t.from}</th>
        <th scope="col"><ThIcon icon={User}/>{t.to}</th><th scope="col"><ThIcon icon={Users}/>{t.patients}</th><th scope="col"><ThIcon icon={ListChecks}/>{t.progress}</th>
        <th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{rows.map(h=><tr key={h.id||h.patientId}>
        <td data-label={t.number}>{h.id?h.id.slice(0,8).toUpperCase():"—"}</td>
        <td data-label={t.shift}>{h.at?showTime(h.at):"—"}</td>
        <td data-label={t.from}>{tab==="sent"?t.me:directory.find(h.by)?.displayName??"—"}</td>
        <td data-label={t.to}>{tab==="mine"?t.me:directory.find(h.to)?.displayName??"—"}</td>
        <td data-primary="" data-label={t.patients}><WhoCell who={who[h.patientId]} lang={lang}/></td>
        <td data-label={t.progress}>{pill(h.status)}</td>
        <td data-action="">{href?<Link href={href} prefetch={false} className={"button-primary "+drawn.rowAction}><ArrowRight aria-hidden="true"/>{t.open}</Link>:"—"}</td>
       </tr>)}</tbody>
      </table></div>
      {tab==="mine"&&<NotConnected>{t.shiftNotYet}</NotConnected>}
     </>)}
    </>;})()}
   </DrawnCard>
  </div>
 </div>;
}
export default HandoverPage;

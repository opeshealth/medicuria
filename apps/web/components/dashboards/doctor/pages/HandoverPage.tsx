"use client";
/**
 * Handover as drawn (2-doctor.html, menu "Handover", 13 Dec 2026): head card with "Write handover", the four tiles (Waiting for me, Unstable
 * patients, Sent, not accepted, Accepted), the For me / Sent by me / History tabs and the "Handovers" list (Number, Shift, From, To, Patients,
 * Progress, Action).
 *
 * Read: the handovers waiting for the signed-in person (/api/nursing/proxy/my-handovers, M10). A handover there is one patient's handover;
 * Open and "Write handover" go to the existing handover screen, where it is accepted or sent back, or written. Handovers the doctor sent,
 * past handovers, the shift and the patient's stability have no read for the doctor yet: their drawn places say so.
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

type Handover={id:string;patientId:string;by:string|null;at:string|null;status:string};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown)=>typeof v==="string"?v:"";
function parseHandovers(body:unknown):Handover[]|null{
 const l=body&&typeof body==="object"&&Array.isArray((body as {handovers?:unknown}).handovers)?(body as {handovers:unknown[]}).handovers:null;
 if(!l)return null;
 return l.filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object"&&UUID.test(str((x as Record<string,unknown>).patientId))).map(x=>({id:str(x.handoverId),patientId:str(x.patientId).toLowerCase(),
  by:str(x.submittedBy)||str(x.authorId)||null,at:str(x.submittedAt)||null,status:str(x.status).toUpperCase()}));
}
type Tab="mine"|"sent"|"history";
const TEXT={
 en:{title:"Handover",line:"Pass your patients safely to the next shift. Nothing is handed over until the receiver accepts it.",write:"Write handover",tiles:"Handovers",
  waitingMe:"Waiting for me",unstable:"Unstable patients",sentNot:"Sent, not accepted",accepted:"Accepted",tabs:"Handover lists",forMe:"For me",sentByMe:"Sent by me",history:"History",
  list:"Handovers",number:"Number",shift:"Shift",from:"From",to:"To",patients:"Patients",progress:"Progress",action:"Action",open:"Open",me:"Me",sent:"Sent",
  none:"No handover is waiting for you.",src:"handovers",sentNotYet:"The handovers you sent are not connected to the doctor's pages yet.",historyNotYet:"Past handovers are not connected yet.",
  shiftNotYet:"The shift and each patient's stability are not sent with a handover yet."},
 fr:{title:"Transmissions",line:"Transmettez vos patients en sécurité à l’équipe suivante. Rien n’est transmis tant que le destinataire ne l’a pas accepté.",write:"Rédiger une transmission",tiles:"Transmissions",
  waitingMe:"En attente pour moi",unstable:"Patients instables",sentNot:"Envoyées, non acceptées",accepted:"Acceptées",tabs:"Listes de transmissions",forMe:"Pour moi",sentByMe:"Envoyées par moi",history:"Historique",
  list:"Transmissions",number:"Numéro",shift:"Garde",from:"De",to:"À",patients:"Patients",progress:"Avancement",action:"Action",open:"Ouvrir",me:"Moi",sent:"Envoyée",
  none:"Aucune transmission ne vous attend.",src:"transmissions",sentNotYet:"Les transmissions que vous avez envoyées ne sont pas encore reliées aux pages du médecin.",historyNotYet:"L’historique des transmissions n’est pas encore relié.",
  shiftNotYet:"La garde et la stabilité de chaque patient ne sont pas encore envoyées avec une transmission."},
} as const;

export function HandoverPage({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const read=useJsonRead<Handover[]>("/api/nursing/proxy/my-handovers",parseHandovers);
 const mine=read.data??[];
 const who=usePatientIdentities(mine.map(h=>h.patientId));
 const directory=useStaffDirectory();
 const [tab,setTab]=useState<Tab>("mine");
 const ready=read.phase==="ready";
 const href=open("M10-S04");
 return <div className={drawnMore.page} data-drawn-handover="">
  <DrawnHead icon={ArrowRightLeft} title={t.title} line={t.line} id="ho-title" actions={href&&<Link href={href+"?write=1"} prefetch={false} className={"button-primary "+drawn.headAction}><PenLine aria-hidden="true"/>{t.write}</Link>}/>
  <DrawnStrip label={t.tiles} tiles={[
   {key:"me",icon:Inbox,label:t.waitingMe,value:ready?mine.length:<NoFigure lang={lang}/>},
   {key:"unstable",icon:TriangleAlert,label:t.unstable,value:<NoFigure lang={lang}/>},
   {key:"sent",icon:Send,label:t.sentNot,value:<NoFigure lang={lang}/>},
   {key:"accepted",icon:CheckCheck,label:t.accepted,value:<NoFigure lang={lang}/>},
  ]}/>
  <DrawnTabs idPrefix="ho" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"mine",label:t.forMe,icon:Inbox,count:ready?mine.length:undefined},{key:"sent",label:t.sentByMe,icon:Send},{key:"history",label:t.history,icon:History}]}/>
  <div id={"ho-panel-"+tab} role="tabpanel" aria-labelledby={"ho-tab-"+tab}>
   <DrawnCard icon={ArrowRightLeft} title={t.list} titleId="ho-list-h">
    {tab==="sent"&&<NotConnected>{t.sentNotYet}</NotConnected>}
    {tab==="history"&&<NotConnected>{t.historyNotYet}</NotConnected>}
    {tab==="mine"&&<>
     <ReadLines reads={[[t.src,read.phase]]} lang={lang}/>
     {ready&&(mine.length===0?<p className={drawnMore.none}>{t.none}</p>:<>
      <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
       <caption className="visually-hidden">{t.list}</caption>
       <thead><tr><th scope="col"><ThIcon icon={Hash}/>{t.number}</th><th scope="col"><ThIcon icon={Clock}/>{t.shift}</th><th scope="col"><ThIcon icon={UserRound}/>{t.from}</th>
        <th scope="col"><ThIcon icon={User}/>{t.to}</th><th scope="col"><ThIcon icon={Users}/>{t.patients}</th><th scope="col"><ThIcon icon={ListChecks}/>{t.progress}</th>
        <th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
       <tbody>{mine.map(h=><tr key={h.id||h.patientId}>
        <td data-label={t.number}>—</td>
        <td data-label={t.shift}>{h.at?showTime(h.at):"—"}</td>
        <td data-label={t.from}>{directory.find(h.by)?.displayName??"—"}</td>
        <td data-label={t.to}>{t.me}</td>
        <td data-primary="" data-label={t.patients}><WhoCell who={who[h.patientId]} lang={lang}/></td>
        <td data-label={t.progress}><Pill tone="warning">{t.sent}</Pill></td>
        <td data-action="">{href?<Link href={href} prefetch={false} className={"button-primary "+drawn.rowAction}><ArrowRight aria-hidden="true"/>{t.open}</Link>:"—"}</td>
       </tr>)}</tbody>
      </table></div>
      <NotConnected>{t.shiftNotYet}</NotConnected>
     </>)}
    </>}
   </DrawnCard>
  </div>
 </div>;
}
export default HandoverPage;

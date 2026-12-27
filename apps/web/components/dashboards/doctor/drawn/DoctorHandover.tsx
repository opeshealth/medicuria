"use client";
/**
 * Handover, exactly as drawn (2-doctor.html, menu "Handover", 13 Dec 2026): the list (Write handover, the four tiles, For me / Sent by me /
 * History, the Handovers table with its progress circles), the handover page (All handovers, Print, the head with the stability pills and
 * the circles, each patient's S · B · A · R, Record, "I have read and understood this patient", Accept handover) and "Write handover"
 * (Hand over to, each of the doctor's admitted patients with Include and S · B · A · R, Send handover, Save draft, Cancel).
 *
 * Service: the nursing handover (M10). A handover there is one patient's; one drawn handover is the patients one person sent at one time.
 * Accept handover acknowledges each of them; Send handover submits one per included patient to the receiver, one command id per patient.
 * V610-V612: each patient's stability for the shift (written with the handover, shown as a pill, counted in "Unstable patients" from
 * /unstable-patients), the "To do this shift" items (written one per line, ticked done by the receiver) and the questions (the receiver asks
 * on the handover; the sender opens the handover from "Sent by me", sees the question and replies; the answer shows under it).
 * V1175: the patients of one sending share one number (HO-...), the shift, the ward and the general message, and each keeps "Waiting for";
 * Save draft keeps the draft on the server for its author only (GET/POST handover-draft; patient text never goes to browser storage).
 * What goes with a handover: sending offers the receiver the laboratory results the sender still waits for; accepting takes over, as ticked, the
 * responsibility for each patient, those results, and the consultations the sender has not finished. Each is the command staff already use elsewhere.
 * Make a task opens the new task form of Tasks with the patient, the visit and the line filled in.
 */
import {useEffect,useMemo,useRef,useState,type RefObject} from "react";
import {ArrowLeft,CalendarDays,Check,CircleCheck,Eye,FileText,Inbox,MessageCircleQuestion,NotebookText,Pencil,Plus,Printer,Save,Send,TriangleAlert,User,Building2,IdCard,Clock,Users,ListChecks,MousePointerClick,X,ArrowRightLeft} from "lucide-react";
import {nursingCall} from "../../../../lib/nursing/client";
import {refusal} from "../../../../lib/nursing/task-direction";
import {serverMessage,refusedWith} from "../../../../lib/clinical/server-message";
import {linesTooLong} from "../../../../lib/clinical/kept-text.mjs";
import {uuidV4} from "../../../../lib/uuid";
import {printDocument} from "../../../print/PrintPreview";
import {bff} from "../../../../lib/clinical-bff";
import {postQueueAction} from "../../../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand} from "../../../../lib/consultation/queue-commands.mjs";
import {adtCommand,commandLedger,refusedWords} from "./encounter-commands";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities,patientLabel} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {steady,useJsonRead} from "../DrawnMore";
import {notNamed,parseAwaitedImaging,withAwaitedImaging,type AwaitedImaging} from "../../../../lib/dashboards/awaited-imaging.mjs";
import {NewTask} from "./DoctorTasks";
import {Acts,Btn,Card,Field,Head,Ic,Page,Panel,PatientWho,Pill,Steps,Table,Tabs,Tiles,Unread,cx,fill,useLang,useToast,type Lang} from "./Kit";

type Json=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:"";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Tab="mine"|"sent"|"history";
const STATUS_WORD={en:{REJECTED:"Sent back",WITHDRAWN:"Withdrawn"},fr:{REJECTED:"Renvoyée",WITHDRAWN:"Retirée"}} as const;
const TEXT={
 en:{with:"Taken over with this handover",takeAnswer:"I answer for these patients from now on",takeResults:"Take over the awaited laboratory results offered to me",takeTickets:"Take over the {n} consultations {a} has not finished",
  offerResults:"Offer the laboratory results I still wait for to the receiver",imagingUnread:"The imaging you still wait for could not be read. Write it under Waiting for.",imagingAwaited:"Imaging you still wait for: {n}",notTaken:"The handover is accepted, but this was not taken over. Press Accept handover to try again: ",answerFor:"Responsibility for {p}",resultsWord:"Laboratory results",ticketsWord:"Unfinished consultations",
  changedNow:"changed meanwhile",listUnread:"the list could not be read",notRecorded:"not recorded",notOffered:" Some awaited laboratory results were not offered to the receiver. Offer them from your list of awaited results.",takeReason:"Handover accepted",
  title:"Handover",line:"Pass your patients safely to the next shift. Nothing is handed over until the receiver accepts it.",write:"Write handover",tiles:"Handovers",waitingMe:"Waiting for me",
  unstable:"Unstable patients",sentNot:"Sent, not accepted",accepted:"Accepted",tabs:"Handover lists",forMe:"For me",sentByMe:"Sent by me",history:"History",list:"Handovers",number:"Number",
  shift:"Shift",from:"From",to:"To",patients:"Patients",progress:"Progress",action:"Action",open:"Open",me:"Me",written:"Written",sent:"Sent",read:"Read",acceptedStep:"Accepted",
  what:"the handovers waiting for you",patientsN:"{n} patients",back:"All handovers",print:"Print",fromTo:"from {a} to {b}",general:"General message",record:"Record",
  situation:"S · Situation",background:"B · Background",assessment:"A · Assessment",todo:"R · What to do",todoShift:"To do this shift",understood:"I have read and understood this patient",
  inTasks:"In my tasks",makeTask:"Make a task",capped:"At most {n} patients' handovers are listed here; there may be more.",weekend:"Weekend cover",draftFailed:"The draft was not kept: ",draftUnread:"Your saved draft could not be read. Nothing was saved over it. Leave this page and open it again.",draftBack:"Your saved draft is filled in below.",draftLeft:"The saved draft could not be emptied; you may see it again.",
  questions:"Questions",ask:"Ask",accept:"Accept handover",askFirst:"Ask before accepting",readN:"{a} of {b} patients read",tickAll:"Tick every patient as read first",acceptedDone:"Handover accepted",
  refused:"Not recorded: ",saveDraft:"Save draft",draftKept:"Draft kept. Send it when ready.",shiftReceiver:"Shift and receiver",ward:"Ward",handTo:"Hand over to *",choose:"Choose…",
  include:"Include",stable:"Stable",watch:"Watch",unstableOne:"Unstable",situationReq:"Situation *",backgroundL:"Background",assessmentL:"Assessment",whatReq:"What to do *",todoLines:"To do (one per line)",
  waitingFor:"Waiting for",sendHo:"Send handover",cancel:"Cancel",chooseReceiver:"Choose who receives it",includeOne:"Include at least one patient",fillSit:"Write the situation and what to do for {n}",
  sentDone:"Handover sent to {n}",mineWhat:"your admitted patients",notSent:"the handovers you sent",
  noHistory:"past handovers",
  noStability:"Not available yet: the handover service keeps no stability for a patient.",
  noTask:"Not available yet: a doctor's task to a colleague has no service.",noAsk:"Not available yet: questions on a handover have no service.",sheet:"Handover",
  noTodos:"Nothing to do was written.",ticked:"Done",unanswered:"Not answered yet",answerBy:"Answer",asked:"Question sent",stabilityOf:"Stability",
  nothing:"No handover is waiting for you.",reply:"Reply",replied:"Answer sent",replyTo:"Reply to: {q}",noQuestions:"No question was asked.",questionsUnread:"The questions could not be read. This does not mean that nobody asked.",toAnswer:"Questions to answer: {n}",wrote:"{n} wrote the handover",sentYou:"Sent to you",someone:"Someone",dayNight:"Day to Night",nightDay:"Night to Day"},
 fr:{with:"Repris avec cette transmission",takeAnswer:"Je réponds désormais de ces patients",takeResults:"Reprendre les résultats de laboratoire attendus qui me sont proposés",takeTickets:"Reprendre les {n} consultations que {a} n’a pas terminées",
  offerResults:"Proposer au destinataire les résultats de laboratoire que j’attends encore",imagingUnread:"L’imagerie que vous attendez encore n’a pas pu être lue. Écrivez-la dans « En attente de ».",imagingAwaited:"Imagerie que vous attendez encore : {n}",notTaken:"La transmission est acceptée, mais ceci n’a pas été repris. Appuyez sur Accepter la transmission pour réessayer : ",answerFor:"Responsabilité de {p}",resultsWord:"Résultats de laboratoire",ticketsWord:"Consultations non terminées",
  changedNow:"modifié entre-temps",listUnread:"la liste n’a pas pu être lue",notRecorded:"non enregistré",notOffered:" Certains résultats de laboratoire attendus n’ont pas été proposés au destinataire. Proposez-les depuis votre liste de résultats attendus.",takeReason:"Transmission acceptée",
  title:"Relève",line:"Transmettez vos patients en sécurité. Rien n’est transmis tant que le destinataire n’accepte pas.",write:"Rédiger la transmission",tiles:"Transmissions",waitingMe:"En attente de moi",
  unstable:"Patients instables",sentNot:"Envoyées, non acceptées",accepted:"Acceptées",tabs:"Listes de transmissions",forMe:"Pour moi",sentByMe:"Envoyées par moi",history:"Historique",list:"Transmissions",number:"Numéro",
  shift:"Poste",from:"De",to:"À",patients:"Patients",progress:"Progression",action:"Action",open:"Ouvrir",me:"Moi",written:"Rédigée",sent:"Envoyée",read:"Lue",acceptedStep:"Acceptée",
  what:"les transmissions qui vous attendent",patientsN:"{n} patients",back:"Toutes les transmissions",print:"Imprimer",fromTo:"de {a} à {b}",general:"Message général",record:"Dossier",
  situation:"S · Situation",background:"B · Contexte",assessment:"A · Évaluation",todo:"R · À faire",todoShift:"À faire pendant ce poste",understood:"J’ai lu et compris ce patient",
  inTasks:"Dans mes tâches",makeTask:"Créer une tâche",capped:"Au plus {n} transmissions de patients sont listées ici ; il peut y en avoir d’autres.",weekend:"Garde du week-end",draftFailed:"Le brouillon n’a pas été conservé : ",draftUnread:"Votre brouillon enregistré n’a pas pu être lu. Rien n’a été enregistré par-dessus. Quittez cette page et rouvrez-la.",draftBack:"Votre brouillon enregistré est repris ci-dessous.",draftLeft:"Le brouillon enregistré n’a pas pu être vidé ; il peut réapparaître.",
  questions:"Questions",ask:"Demander",accept:"Accepter la transmission",askFirst:"Demander avant d’accepter",readN:"{a} patients lus sur {b}",tickAll:"Cochez d’abord chaque patient comme lu",acceptedDone:"Transmission acceptée",
  refused:"Non enregistré : ",saveDraft:"Enregistrer le brouillon",draftKept:"Brouillon conservé. Envoyez-le quand il est prêt.",shiftReceiver:"Poste et destinataire",ward:"Service",handTo:"Transmettre à *",choose:"Choisir…",
  include:"Inclure",stable:"Stable",watch:"Surveiller",unstableOne:"Instable",situationReq:"Situation *",backgroundL:"Antécédents",assessmentL:"Évaluation",whatReq:"Que faire *",todoLines:"À faire (une par ligne)",
  waitingFor:"En attente de",sendHo:"Envoyer la transmission",cancel:"Annuler",chooseReceiver:"Choisissez le destinataire",includeOne:"Incluez au moins un patient",fillSit:"Écrivez la situation et ce qu’il faut faire pour {n}",
  sentDone:"Transmission envoyée à {n}",mineWhat:"vos patients hospitalisés",notSent:"les transmissions que vous avez envoyées",
  noHistory:"les transmissions passées",
  noStability:"Pas encore disponible : le service des transmissions ne garde pas la stabilité d’un patient.",
  noTask:"Pas encore disponible : une tâche d’un médecin à un collègue n’a pas de service.",noAsk:"Pas encore disponible : les questions sur une transmission n’ont pas de service.",sheet:"Relève",
  noTodos:"Rien à faire n’a été écrit.",ticked:"Fait",unanswered:"Pas encore de réponse",answerBy:"Réponse",asked:"Question envoyée",stabilityOf:"Stabilité",
  nothing:"Aucune transmission ne vous attend.",reply:"Répondre",replied:"Réponse envoyée",replyTo:"Répondre à : {q}",noQuestions:"Aucune question n’a été posée.",questionsUnread:"Les questions n’ont pas pu être lues. Cela ne veut pas dire que personne n’a demandé.",toAnswer:"Questions en attente de réponse : {n}",wrote:"{n} a rédigé la transmission",sentYou:"Envoyée à vous",someone:"Quelqu’un",dayNight:"Jour vers nuit",nightDay:"Nuit vers jour"},
} as const;

type Handover={id:string;patientId:string;encounterId:string;by:string;to:string;at:string;status:string;version:number;s:string;b:string;a:string;r:string;send:string;number:number|null;shift:string;general:string;ward:string;waiting:string;stability:string};
type Group={key:string;by:string;to:string;at:string;number:number|null;shift:string;general:string;ward:string;items:Handover[]};
/** The service lists at most this many patient handovers at once; a full list says so. */
const LIST_MAX=100;
function parseHandovers(body:unknown):Handover[]|null{
 const l=body&&typeof body==="object"&&Array.isArray((body as Json).handovers)?(body as {handovers:unknown[]}).handovers:null;
 if(!l)return null;
 return l.filter((x):x is Json=>!!x&&typeof x==="object"&&UUID.test(s((x as Json).handoverId))).map(x=>({id:s(x.handoverId).toLowerCase(),patientId:s(x.patientId).toLowerCase(),encounterId:s(x.encounterId).toLowerCase(),
  by:s(x.submittedBy)||s(x.senderId)||s(x.authorId),to:s(x.receiverId),at:s(x.submittedAt),status:s(x.status).toUpperCase(),version:Number(x.version)||0,s:s(x.situation),b:s(x.background),a:s(x.assessment),r:s(x.recommendation),
  send:s(x.sendId).toLowerCase(),number:typeof x.number==="number"?x.number:null,shift:s(x.shiftLabel),general:s(x.generalMessage),ward:s(x.wardId).toLowerCase(),waiting:s(x.waitingFor),stability:s(x.stability).toUpperCase()}));
}
/** The drawn shifts. The English words are what is stored; each reader sees them in their own language. */
const SHIFTS=[["Day to Night","dayNight"],["Night to Day","nightDay"],["Weekend cover","weekend"]] as const;
const shiftWord=(v:string,lang:Lang)=>{const f=SHIFTS.find(x=>x[0]===v||TEXT.fr[x[1]]===v);return f?TEXT[lang][f[1]]:v;};
/** The drawn title of a handover, for example "HO-112 · Night to Day"; one written before numbers existed has only its shift, or the page's word. */
const titleOf=(g:Group,lang:Lang)=>[g.number!==null?"HO-"+g.number:"",shiftWord(g.shift,lang)].filter(Boolean).join(" · ")||TEXT[lang].sheet;
/** One drawn handover: the patients of one sending (V1175); before that, what one person sent to one receiver in the same minute. */
const groups=(rows:Handover[]):Group[]=>{const m=new Map<string,Group>();for(const h of rows){const k=h.send||h.by+"|"+h.to+"|"+h.at.slice(0,16);const g=m.get(k)??{key:k,by:h.by,to:h.to,at:h.at,number:h.number,shift:h.shift,general:h.general,ward:h.ward,items:[]};g.items.push(h);m.set(k,g);}return [...m.values()];};
const waiting=(g:Group)=>g.items.some(h=>h.status==="SUBMITTED"),accepted=(g:Group)=>g.items.every(h=>h.status==="ACKNOWLEDGED");
/** How far a handover already sent has come, from its patients' own states. "Read" is not recorded by the service, so it is lit only with Accepted. */
function progress(g:Group,lang:Lang):{reached:number;word:string}{
 const t=TEXT[lang],states=g.items.map(h=>h.status);
 if(accepted(g))return {reached:3,word:t.acceptedStep};
 if(waiting(g))return {reached:1,word:t.sent};
 const other=states.find(x=>x!=="ACKNOWLEDGED")??"";
 return {reached:1,word:STATUS_WORD[lang][other as keyof typeof STATUS_WORD.en]??other};
}
type Todo={id:string;text:string;done:boolean};
function parseTodos(body:unknown):Todo[]|null{
 const l=body&&typeof body==="object"&&Array.isArray((body as Json).todos)?(body as {todos:unknown[]}).todos:null;
 if(!l)return null;
 return l.filter((x):x is Json=>!!x&&typeof x==="object"&&UUID.test(s((x as Json).todoId))).map(x=>({id:s(x.todoId).toLowerCase(),text:s(x.text),done:x.done===true}));
}
type Question={id:string;q:string;answer:string;at:string};
function parseQuestions(body:unknown):Question[]|null{
 const l=body&&typeof body==="object"&&Array.isArray((body as Json).questions)?(body as {questions:unknown[]}).questions:null;
 if(!l)return null;
 return l.filter((x):x is Json=>!!x&&typeof x==="object"&&UUID.test(s((x as Json).questionId))).map(x=>({id:s(x.questionId),q:s(x.question),answer:s(x.answer),at:s(x.askedAt)}));
}
const parseLatestStability=(body:unknown):string|null=>{
 const l=body&&typeof body==="object"&&Array.isArray((body as Json).marks)?(body as {marks:unknown[]}).marks:null;
 if(!l)return null;const first=l[0];return first&&typeof first==="object"?s((first as Json).stability).toUpperCase():"";
};
const parseCount=(body:unknown):number|null=>body&&typeof body==="object"&&Array.isArray((body as Json).patients)?(body as {patients:unknown[]}).patients.length:null;
type Stab="UNSTABLE"|"WATCH"|"STABLE";
type Visit={patientId:string;encounterId:string};
function parseVisits(body:unknown):Visit[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as Json).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Json=>!!r&&typeof r==="object"&&UUID.test(s((r as Json).patientId))&&UUID.test(s((r as Json).encounterId))&&["ACTIVE","DISCHARGE_PLANNED","DISCHARGED"].includes(String((r as Json).stage)))
  .map(r=>({patientId:s(r.patientId).toLowerCase(),encounterId:s(r.encounterId).toLowerCase()}));
}

/** The drawn patients cell: how many are unstable, to watch and stable; the plain count when no condition was written. */
function Conditions({group,lang}:{group:Group;lang:Lang}){
 const t=TEXT[lang],n=(k:Stab)=>group.items.filter(h=>h.stability===k).length;
 const rows=([["UNSTABLE","urg",t.unstableOne],["WATCH","warn",t.watch],["STABLE","ok",t.stable]] as const).filter(([k])=>n(k)>0);
 return <>{rows.length>0&&<span className={cx.rowActs}>{rows.map(([k,tone,w])=><Pill key={k} tone={tone}>{n(k)+" "+w}</Pill>)}</span>}<small>{fill(t.patientsN,{n:group.items.length})}</small></>;
}
/** The drawn table "Handovers", the same seven columns for For me, Sent by me and History. */
function HandoverTable({rows,lang,caption,steps,who,toAnswer,onOpen}:{rows:Group[];lang:Lang;caption:string;steps:{icon:typeof Pencil;label:string}[];who:(g:Group)=>{from:string;to:string;ward:string};toAnswer:boolean;onOpen:(g:Group)=>void}){
 const t=TEXT[lang];
 return <Table lang={lang} caption={caption} empty={rows.length===0} cols={[{icon:IdCard,label:t.number},{icon:Clock,label:t.shift},{icon:Building2,label:t.from},{icon:Building2,label:t.to},{icon:User,label:t.patients},{icon:ListChecks,label:t.progress},{icon:MousePointerClick,label:t.action}]}>
  {rows.map(g=>{const p=who(g);return <tr key={g.key}>
   <td><b>{g.number!==null?"HO-"+g.number:"—"}</b></td>
   <td><b className={cx.n}>{shiftWord(g.shift,lang)||"—"}</b><small>{[g.at?showTime(g.at):"",p.ward].filter(Boolean).join(" · ")}</small></td>
   <td>{p.from}</td><td>{p.to}</td><td><Conditions group={g} lang={lang}/></td>
   <td><Steps steps={steps} {...progress(g,lang)}/>{toAnswer&&waiting(g)&&<ToAnswer ids={g.items.map(h=>h.id)} lang={lang}/>}</td>
   <td><span data-row-actions=""><Btn primary icon={Eye} onClick={()=>onOpen(g)}>{t.open}</Btn></span></td></tr>;})}
 </Table>;
}

export function DoctorHandover({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const [tick,setTick]=useState(0);
 const [tab,setTab]=useState<Tab>("mine"),[view,setView]=useState<"list"|"write"|string>("list");
 const read=steady(useJsonRead<Handover[]>("/api/nursing/proxy/my-handovers",parseHandovers,tick));
 // Only on the list: a handover being read or written keeps what is ticked and typed.
 useAutoRefresh(()=>setTick(n=>n+1),view==="list");
 const rows=read.data??[];
 // V515 scoped lists: the handovers this doctor sent (scope=mine) and the decided ones he sent or received (scope=myHistory; the drawn count needs it at once).
 const sentRead=steady(useJsonRead<Handover[]>("/api/nursing/proxy/handovers?scope=mine&limit=100",parseHandovers,tick));
 const histRead=steady(useJsonRead<Handover[]>("/api/nursing/proxy/handovers?scope=myHistory&limit=100",parseHandovers,tick));
 // V612: patients whose current stability on a live handover the doctor sent or receives is Unstable
 const unstable=steady(useJsonRead<number>("/api/nursing/proxy/unstable-patients?scope=mine",parseCount,tick));
 const sentRows=sentRead.data??[];
 const who=usePatientIdentities([...rows,...sentRows,...(histRead.data??[])].map(h=>h.patientId));
 const staff=useStaffDirectory();
 const name=(ref:string)=>staff.find(ref)?.displayName??t.someone;
 // The signed-in doctor: the receiver of every handover "For me", the sender of every one "Sent by me".
 const me=rows[0]?.to||sentRows[0]?.by||"";
 const wards=useJsonRead<{wardId:string;name:string}[]>("/api/beds/proxy/occupancy",parseWardList);
 const wardName=(id:string)=>id?(wards.data??[]).find(w=>w.wardId===id)?.name??"":"";
 const [toast,say]=useToast();
 const list=groups(rows.filter(h=>h.status==="SUBMITTED"||h.status==="OPEN"||h.status===""));
 const ready=read.phase==="ready";
 const steps=[{icon:Pencil,label:t.written},{icon:Send,label:t.sent},{icon:Eye,label:t.read},{icon:CircleCheck,label:t.acceptedStep}];
 const open=list.find(g=>g.key===view);
 // A handover sent, or already decided, opens read-only. Its sender answers the receiver's questions there.
 const sentGroups=groups(sentRows),histGroups=groups(histRead.data??[]);
 const outgoing=view.startsWith("out:")?[...sentGroups,...histGroups].find(g=>"out:"+g.key===view):undefined;
 if(view==="write")return <Page data-drawn-doctor="handover-write"><WriteHandover lang={lang} onBack={()=>setView("list")} onSent={m=>{setView("list");say(m);setTick(n=>n+1);}}/>{toast}</Page>;
 if(open)return <Page data-drawn-doctor="handover-open"><HandoverOpen group={open} ward={wardName(open.ward)} lang={lang} who={who} name={name} steps={steps} say={say} onBack={()=>setView("list")} onDone={m=>{setView("list");say(m);setTick(n=>n+1);}}/>{toast}</Page>;
 if(outgoing)return <Page data-drawn-doctor="handover-sent"><HandoverOpen group={outgoing} ward={wardName(outgoing.ward)} lang={lang} who={who} name={name} steps={steps} say={say} sent={{...progress(outgoing,lang),mine:sentGroups.some(g=>g.key===outgoing.key)}} onBack={()=>setView("list")} onDone={say}/>{toast}</Page>;
 return <Page data-drawn-doctor="handover">
  <Head icon={ArrowRightLeft} title={t.title} line={t.line} id="ho-title" actions={<Btn primary icon={Pencil} onClick={()=>setView("write")}>{t.write}</Btn>}/>
  <Tiles label={t.tiles} items={[
   {key:"me",icon:Inbox,label:t.waitingMe,value:ready?list.length:null,why:t.what},
   {key:"unstable",icon:TriangleAlert,label:t.unstable,value:unstable.phase==="ready"?unstable.data:null,why:unstable.phase==="ready"?undefined:t.unstable},
   {key:"sent",icon:Send,label:t.sentNot,value:sentRead.phase==="ready"?sentGroups.filter(waiting).length:null,why:sentRead.phase==="ready"?undefined:t.notSent},
   {key:"accepted",icon:CircleCheck,label:t.accepted,value:histRead.phase==="ready"?histGroups.filter(accepted).length:null,why:histRead.phase==="ready"?undefined:t.noHistory}]}/>
  <Tabs idPrefix="ho" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"mine",label:t.forMe,icon:Inbox,count:ready?list.length:null},{key:"sent",label:t.sentByMe,icon:Send,count:sentRead.phase==="ready"?sentGroups.length:null},{key:"history",label:t.history,icon:NotebookText,count:histRead.phase==="ready"?histGroups.length:null}]}/>
  <Panel idPrefix="ho" active={tab}>
   <Card icon={ArrowRightLeft} title={t.list} id="ho-list-h">
    {(()=>{const r=tab==="mine"?read:tab==="sent"?sentRead:histRead,data=tab==="mine"?list:tab==="sent"?sentGroups:histGroups;
     return <><Unread phase={r.phase} lang={lang} what={tab==="mine"?t.what:tab==="sent"?t.notSent:t.noHistory}/>
      {r.phase==="ready"&&<HandoverTable rows={data} lang={lang} caption={tab==="mine"?t.list:tab==="sent"?t.sentByMe:t.history} steps={steps} who={g=>({from:g.by===me?t.me:name(g.by),to:g.to===me?t.me:name(g.to),ward:wardName(g.ward)})}
       toAnswer={tab==="sent"} onOpen={g=>setView(tab==="mine"?g.key:"out:"+g.key)}/>}
      {r.phase==="ready"&&(r.data??[]).length>=LIST_MAX&&<p className={cx.note} role="note">{fill(t.capped,{n:LIST_MAX})}</p>}
      {tab==="mine"&&ready&&list.length===0&&<span className={cx.why}>{t.nothing}</span>}</>;})()}
   </Card>
  </Panel>
  <div className={cx.end}/>
  {toast}
 </Page>;
}

/** A laboratory result still expected: who follows it, to whom it is offered. */
type Awaited={itemId:string;patientId:string;ownerId:string;offeredTo:string;revision:number};
/** Every page of one list of expected results, read when it is needed so that the revisions are the present ones; null when it could not be read whole. */
async function readAwaited(view:"assigned"|"offered"):Promise<Awaited[]|null>{
 const rows:Awaited[]=[];
 for(let page=0,after="";page<10;page++){
  const r=await bff<{items:Json[]}>("lab","GET","expected-results/"+view+after);
  if(!r.ok||!Array.isArray(r.data?.items))return null;
  const items=r.data.items;
  rows.push(...items.filter(x=>UUID.test(s(x.itemId))).map(x=>({itemId:s(x.itemId),patientId:s(x.patientId).toLowerCase(),ownerId:s(x.ownerId).toLowerCase(),offeredTo:s(x.offeredTo).toLowerCase(),revision:Number(x.revision)||0})));
  if(items.length<100)return rows;
  after="/after/"+s(items[items.length-1].itemId);
 }
 return null;
}
/** The consultations in progress in the queues this doctor may see, with who started each. */
type OpenTicket={entryId:string;revision:number;startedBy:string};
function parseTickets(body:unknown):OpenTicket[]|null{
 const l=body&&typeof body==="object"&&Array.isArray((body as Json).entries)?(body as {entries:unknown[]}).entries:null;
 return l&&l.filter((x):x is Json=>!!x&&typeof x==="object"&&(x as Json).state==="IN_CONSULTATION"&&UUID.test(s((x as Json).entryId))).map(x=>({entryId:s(x.entryId),revision:Number(x.revision)||0,startedBy:s(x.startedBy).toLowerCase()}));
}

/** One handover. `sent`: one the doctor sent, or one already decided: read only, and its sender (`mine`) answers the questions. */
function HandoverOpen({group,ward,lang,who,name,steps,sent,say,onBack,onDone}:{sent?:{reached:number;word:string;mine:boolean};group:Group;ward:string;say:(m:string)=>void;lang:Lang;who:ReturnType<typeof usePatientIdentities>;name:(r:string)=>string;steps:{icon:typeof Pencil;label:string}[];onBack:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang];
 const [readIds,setRead]=useState<Set<string>>(new Set()),[error,setError]=useState(""),[busy,setBusy]=useState(false);
 const cmds=useRef(new Map<string,string>()).current;
 const askRef=useRef<HTMLInputElement>(null);
 // Make a task: the line opens the new task form filled in; a line already in the receiver's open tasks says so, as drawn.
 const staff=useStaffDirectory();
 const [making,setMaking]=useState<{h:Handover;text:string}|null>(null),[made,setMade]=useState(0);
 const mine=useJsonRead<{patientId:string;text:string}[]>(sent?null:"/api/nursing/proxy/my-tasks?limit=100",parseMyTasks,made);
 const inTasks=(h:Handover,text:string)=>(mine.data??[]).some(x=>x.patientId===h.patientId&&x.text===text.trim());
 // Taken over with it. The consultations are not ticked beforehand: the colleague may still be with the patient.
 const [also,setAlso]=useState({answer:true,results:true,tickets:false}),done=useRef(new Set<string>()).current,ledger=useRef(commandLedger()).current;
 const [turn,setTurn]=useState(0),queue=useJsonRead<OpenTicket[]>(sent?null:"/api/clinical/triage/consultation/queue",parseTickets,turn);
 const tickets=(queue.data??[]).filter(x=>x.startedBy===group.by.toLowerCase());
 /** What was ticked, one command after the other. Answers what was not taken over, each with its reason; what succeeded is not sent again. */
 const takeOver=async():Promise<string[]>=>{
  const left:string[]=[],me=group.to.toLowerCase();
  if(also.answer)for(const h of group.items){
   if(done.has("answer"+h.id))continue;
   // Joining the care team comes first; it is refused without a change for somebody already in it, and the next command decides.
   const joined=await adtCommand(h.patientId,h.encounterId,"encounter.join_team",{clinicianId:me},ledger);
   const r=!joined.ok&&(joined.status===0||joined.status>=500)?joined:await adtCommand(h.patientId,h.encounterId,"encounter.change_responsible",{clinicianId:me},ledger);
   if(r.ok)done.add("answer"+h.id);
   else left.push(fill(t.answerFor,{p:patientLabel(who[h.patientId]?{...who[h.patientId],age:null}:undefined,lang)})+" ("+refusedWords(r.code,lang)+")");
  }
  if(also.results){
   const rows=await readAwaited("offered"),mine=new Set(group.items.map(h=>h.patientId));
   if(!rows)left.push(t.resultsWord+" ("+t.listUnread+")");
   let missed=0;
   for(const x of (rows??[]).filter(x=>mine.has(x.patientId)&&x.ownerId===group.by.toLowerCase())){
    const id=ledger.id("result"+x.itemId+"|"+x.revision);
    if(!(await bff("lab","POST","expected-results/"+x.itemId+"/accept",{body:{commandId:id,revision:x.revision},idempotencyKey:id})).ok)missed++;
   }
   if(missed)left.push(t.resultsWord+" ("+missed+" "+t.notRecorded+")");
  }
  if(also.tickets){
   let missed=0;
   for(const x of tickets){
    if(done.has("ticket"+x.entryId))continue;
    const out=await sendQueueCommand(queueCommand(x,"TAKE_OVER",ledger.id("ticket"+x.entryId+"|"+x.revision),t.takeReason+(group.number!==null?" HO-"+group.number:"")),
     body=>postQueueAction(x.entryId,body));
    if(out.kind==="done")done.add("ticket"+x.entryId);else missed++;
   }
   if(missed){left.push(t.ticketsWord+" ("+missed+" "+t.changedNow+")");setTurn(n=>n+1);}
  }
  return left;
 };
 /** Acknowledges every patient of the handover, then takes over the results that are still awaited. All patients must be ticked first. Patients already
  * acknowledged are skipped, so pressing again finishes what is missing. */
 const accept=async()=>{
  if(readIds.size<group.items.length){setError(t.tickAll);return;}
  setBusy(true);setError("");
  for(const h of group.items){
   if(done.has("ack"+h.id))continue;
   const key="ack"+h.id;if(!cmds.has(key))cmds.set(key,uuidV4());
   const r=await nursingCall("POST","handovers/"+h.id+"/acknowledge",{commandId:cmds.get(key)});
   if(!r.ok){setBusy(false);setError(refusedWith(t.refused,r.error,refusal(r.error,lang,serverMessage)));return;}
   cmds.delete(key);done.add("ack"+h.id);
  }
  const left=await takeOver();
  setBusy(false);
  if(left.length){setError(t.notTaken+left.join("; "));return;}
  onDone(t.acceptedDone);
 };
 // One heading for each patient, with what was written for the next shift under it.
 const print=()=>printDocument({kind:"document",title:titleOf(group,lang),date:group.at?showTime(group.at):null,record:{kind:"HANDOVER",ref:group.items[0]?.id},
  subject:[...(ward?[[lang==="fr"?"Service":"Ward",ward] as [string,string]]:[]),[lang==="fr"?"Transmis par":"Handed over by",name(group.by)],...(sent?[[lang==="fr"?"Remis à":"Handed to",name(group.items[0].to)] as [string,string]]:[])],
  sections:[...(group.general?[{type:"text" as const,title:t.general,text:group.general}]:[]),...group.items.map(h=>({type:"facts" as const,columns:1 as const,title:patientLabel(who[h.patientId]?{...who[h.patientId],age:null}:undefined,lang),
   rows:([[t.situation,h.s],[t.background,h.b],[t.assessment,h.a],[t.todo,h.r],[t.waitingFor,h.waiting]] as const).map(([k,v]):[string,string]=>[k,v||"—"])}))]},lang);
 const head=<>{name(group.by)} · {group.at?showTime(group.at):"—"}</>;
 return <>
  <div className={cx.bar}><Btn icon={ArrowLeft} onClick={onBack}>{t.back}</Btn><span className={cx.showing}/><Btn icon={Printer} onClick={print}>{t.print}</Btn></div>
  <div className={cx.card}>
   <header className={cx.head}><span className={cx.headTile} aria-hidden="true"><Ic icon={CalendarDays}/></span>
    <div className={cx.headText}><h1>{titleOf(group,lang)}</h1><small>{ward&&ward+" · "}{head} · {fill(t.fromTo,{a:name(group.by),b:sent?name(group.items[0].to):t.me})}</small></div>
    <span className={cx.headActs}><Conditions group={group} lang={lang}/></span></header>
   <Steps steps={steps} reached={sent?.reached??1} word={sent?.word??t.sent}/>
  </div>
  {group.general&&<><div className={cx.gap10}/><Card icon={CalendarDays} title={t.general} id="ho-gen"><p className={cx.g}>{group.general}</p></Card></>}
  {group.items.map(h=><div key={h.id}><div className={cx.gap10}/>
   <Card icon={CalendarDays} title={patientLabel(who[h.patientId]?{...who[h.patientId],age:null}:undefined,lang)} id={"ho-p-"+h.id}>
    <div className={cx.bar}><PatientWho who={who[h.patientId]} lang={lang}/><span className={cx.showing}/>
     <StabilityPill id={h.id} lang={lang}/>
     {UUID.test(h.patientId)&&<PatientTaskLink screen="M05-S01" patient={h.patientId} encounter={h.encounterId||null} className={cx.sm}><Ic icon={Eye}/>{t.record}</PatientTaskLink>}</div>
    <table className={cx.dl}><tbody>{([[t.situation,h.s],[t.background,h.b],[t.assessment,h.a],[t.todo,h.r]] as const).map(([k,v])=><tr key={k}><th scope="row">{k}</th><td>{v||"—"}</td></tr>)}</tbody></table>
    <h3 className={cx.groupTitle}>{t.todoShift}</h3>
    <TodoList id={h.id} lang={lang} readOnly={!!sent} onTask={sent?undefined:text=>setMaking({h,text})} inTasks={text=>inTasks(h,text)}/>
    <small>{t.waitingFor}: {h.waiting||"—"}</small>
    {!sent&&<label className={cx.f}><input type="checkbox" checked={readIds.has(h.id)} onChange={e=>setRead(p=>{const n=new Set(p);if(e.target.checked)n.add(h.id);else n.delete(h.id);return n;})}/> {t.understood}</label>}
   </Card></div>)}
  <div className={cx.gap10}/>
  <Card icon={MessageCircleQuestion} title={t.questions} id="ho-q">{sent?<Answers items={group.items.map(h=>({id:h.id,patient:patientLabel(who[h.patientId]?{...who[h.patientId],age:null}:undefined,lang)}))} mine={sent.mine} lang={lang} onDone={onDone}/>:<Questions ids={group.items.map(h=>h.id)} lang={lang} inputRef={askRef}/>}</Card>
  <div className={cx.gap10}/>
  <Card icon={NotebookText} title={t.history} id="ho-h"><ol className={cx.lines}>
   <li className={cx.line}><b>{group.at?showTime(group.at,{part:"time"}):"—"}</b><span>{fill(t.wrote,{n:name(group.by)})}</span></li>
   <li className={cx.line}><b>{group.at?showTime(group.at,{part:"time"}):"—"}</b><span>{sent?t.sent+" · "+name(group.items[0].to):t.sentYou}</span></li></ol></Card>
  {!sent&&<><div className={cx.gap10}/><Card icon={CircleCheck} title={t.with} id="ho-with"><ul className={cx.lines}>
   {([["answer",t.takeAnswer],["results",t.takeResults],...(tickets.length?[["tickets",fill(t.takeTickets,{n:tickets.length,a:name(group.by)})] as const]:[])] as const).map(([k,w])=>
    <li key={k} className={cx.line}><label className={cx.f}><input type="checkbox" data-take-over={k} checked={also[k]} disabled={busy} onChange={e=>setAlso(p=>({...p,[k]:e.target.checked}))}/> {w}</label></li>)}</ul></Card></>}
  {!sent&&<div className={cx.bar}><small aria-live="polite">{fill(t.readN,{a:readIds.size,b:group.items.length})}</small><span className={cx.showing}/>
   <Btn primary icon={Check} busy={busy} onClick={()=>void accept()}>{t.accept}</Btn><Btn icon={MessageCircleQuestion} onClick={()=>askRef.current?.focus()}>{t.askFirst}</Btn></div>}
  {error&&<p className={cx.note} role="alert">{error}</p>}
  {making&&<NewTask lang={lang} people={staff.entries.filter(e=>e.userRef).map(e=>({ref:e.userRef!,name:e.displayName}))}
   prefill={{assignee:staff.find(making.h.to)?.userRef??undefined,patient:making.h.patientId,encounter:making.h.encounterId,what:making.text,urgent:making.h.stability==="UNSTABLE"}} onClose={()=>setMaking(null)} onDone={m=>{setMaking(null);say(m);setMade(n=>n+1);}}/>}
  <div className={cx.end}/>
 </>;
}

/** V612: the newest stability judgement on one patient's handover. */
function StabilityPill({id,lang}:{id:string;lang:Lang}){
 const t=TEXT[lang];const r=useJsonRead<string>("/api/nursing/proxy/handovers/"+id+"/stability",parseLatestStability);
 const v=r.data??"";
 if(r.phase!=="ready"||!v)return <Pill tone="grey"><span aria-hidden="true">—</span><span className="visually-hidden">{t.stabilityOf}</span></Pill>;
 return <Pill tone={v==="UNSTABLE"?"urg":v==="WATCH"?"warn":"ok"}>{v==="UNSTABLE"?t.unstableOne:v==="WATCH"?t.watch:t.stable}</Pill>;
}
/** V610: the to-do items of one patient's handover; the receiver ticks each done (once, never undone). */
function TodoList({id,lang,readOnly,onTask,inTasks}:{id:string;lang:Lang;readOnly?:boolean;onTask?:(text:string)=>void;inTasks:(text:string)=>boolean}){
 const t=TEXT[lang];const [again,setAgain]=useState(0),[error,setError]=useState(""),[busy,setBusy]=useState("");
 const r=useJsonRead<Todo[]>("/api/nursing/proxy/handovers/"+id+"/todos",parseTodos,again);
 const cmds=useRef(new Map<string,string>()).current;
 /** Marks one thing to do of the handover as done, with a command id kept until the service confirms it. */
 const tick=async(todo:Todo)=>{
  if(todo.done||busy)return;
  const key="done"+todo.id;if(!cmds.has(key))cmds.set(key,uuidV4());
  setBusy(todo.id);setError("");
  const res=await nursingCall("POST","handovers/"+id+"/todos/"+todo.id+"/done",{commandId:cmds.get(key)});
  setBusy("");
  if(!res.ok){setError(refusedWith(t.refused,res.error,refusal(res.error,lang,serverMessage)));return;}
  cmds.delete(key);setAgain(n=>n+1);
 };
 const list=r.data??[];
 return <>
  <Unread phase={r.phase} lang={lang} what={t.todoShift}/>
  {r.phase==="ready"&&(list.length===0?<small>{t.noTodos}</small>:<ul className={cx.lines}>{list.map(x=><li key={x.id} className={cx.line}>
   <label className={cx.f}><input type="checkbox" checked={x.done} disabled={readOnly||x.done||busy===x.id} onChange={()=>void tick(x)}/> {x.text}</label>{x.done&&<Pill tone="ok">{t.ticked}</Pill>}
   {onTask&&(inTasks(x.text)?<Pill tone="ok">{t.inTasks}</Pill>:!x.done&&<Btn icon={Plus} onClick={()=>onTask(x.text)}>{t.makeTask}</Btn>)}</li>)}</ul>)}
  {error&&<p className={cx.note} role="alert">{error}</p>}
 </>;
}
/** V611: questions on the handovers of one group; the receiver asks on the first, the sender's answer shows under each. */
function Questions({ids,lang,inputRef}:{ids:string[];lang:Lang;inputRef:RefObject<HTMLInputElement|null>}){
 const t=TEXT[lang];const [again,setAgain]=useState(0),[text,setText]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const first=ids[0]??null;
 const r=useJsonRead<Question[]>(first?"/api/nursing/proxy/handovers/"+first+"/questions":null,parseQuestions,again);
 const cmds=useRef(new Map<string,string>()).current;
 /** Sends a question about the handover. The same words keep their command id until they are saved. */
 const ask=async()=>{
  const q=text.trim();if(!q||!first)return;
  const key=first+q;if(!cmds.has(key))cmds.set(key,uuidV4());
  setBusy(true);setError("");setNotice("");
  const res=await nursingCall("POST","handovers/"+first+"/questions",{commandId:cmds.get(key),question:q});
  setBusy(false);
  if(!res.ok){setError(refusedWith(t.refused,res.error,refusal(res.error,lang,serverMessage)));return;}
  cmds.delete(key);setText("");setNotice(t.asked);setAgain(n=>n+1);
 };
 const list=r.data??[];
 return <>
  {list.length>0&&<ol className={cx.lines}>{list.map(q=><li key={q.id} className={cx.line}><b>{q.at?showTime(q.at,{part:"time"}):"—"}</b><span>{q.q}<br/><small>{t.answerBy}: {q.answer||t.unanswered}</small></span></li>)}</ol>}
  <div className={cx.bar}><input ref={inputRef} className={cx.in} aria-label={t.questions} value={text} maxLength={1000} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void ask();}}}/><Btn icon={Send} busy={busy} onClick={()=>void ask()}>{t.ask}</Btn></div>
  {error&&<p className={cx.note} role="alert">{error}</p>}
  <p className={cx.note} role="status">{notice}</p>
 </>;
}

/** The questions of every patient of one handover; "failed" is never shown as "none". */
type Asked=Question&{handoverId:string};
function useAsked(ids:readonly string[],again:number):Asked[]|"failed"|null{
 const [rows,setRows]=useState<Asked[]|"failed"|null>(null);
 const key=ids.join(",");
 useEffect(()=>{let live=true;const all=key?key.split(","):[];
  void Promise.all(all.map(async id=>{const r=await nursingCall("GET","handovers/"+id+"/questions");const l=r.ok?parseQuestions(r.data):null;return l&&l.map(q=>({...q,handoverId:id}));}))
   .then(lists=>{if(live)setRows(lists.every((l):l is Asked[]=>!!l)?lists.flat():"failed");});
  return()=>{live=false;};},[key,again]);
 return rows;
}
/** On the list "Sent by me": how many questions of the receiver still wait for the sender's answer. */
function ToAnswer({ids,lang}:{ids:readonly string[];lang:Lang}){
 const rows=useAsked(ids,0),n=Array.isArray(rows)?rows.filter(q=>!q.answer).length:0;
 return n>0?<Pill tone="warn" icon={MessageCircleQuestion}>{fill(TEXT[lang].toAnswer,{n})}</Pill>:null;
}
/** The sender's side of the questions (V611): each question with its answer, or a Reply box. An answer is given once; only the sender may give it. */
function Answers({items,mine,lang,onDone}:{items:{id:string;patient:string}[];mine:boolean;lang:Lang;onDone:(m:string)=>void}){
 const t=TEXT[lang];const [again,setAgain]=useState(0),[text,setText]=useState<Record<string,string>>({}),[error,setError]=useState(""),[busy,setBusy]=useState("");
 const rows=useAsked(items.map(x=>x.id),again);
 const cmds=useRef(new Map<string,string>()).current;
 /** Answers one question of a handover; the same answer keeps its command id until it is saved. */
 const reply=async(q:Asked)=>{
  const answer=(text[q.id]??"").trim();if(!answer||busy)return;
  const key=q.id+answer;if(!cmds.has(key))cmds.set(key,uuidV4());
  setBusy(q.id);setError("");
  const r=await nursingCall("POST","handovers/"+q.handoverId+"/questions/"+q.id+"/answer",{commandId:cmds.get(key),answer});
  setBusy("");
  if(!r.ok){setError(refusedWith(t.refused,r.error,refusal(r.error,lang,serverMessage)));return;}
  cmds.delete(key);setAgain(n=>n+1);onDone(t.replied);
 };
 if(rows===null)return <Unread phase="reading" lang={lang} what={t.questions}/>;
 if(rows==="failed")return <p className={cx.note} role="alert">{t.questionsUnread}</p>;
 return <>
  {rows.length===0?<small>{t.noQuestions}</small>:<ol className={cx.lines}>{rows.map(q=><li key={q.id} className={cx.line}><b>{q.at?showTime(q.at,{part:"time"}):"—"}</b>
   <span><small>{items.find(x=>x.id===q.handoverId)?.patient}</small><br/>{q.q}<br/>{q.answer||!mine?<small>{t.answerBy}: {q.answer||t.unanswered}</small>
    :<span className={cx.bar}><input className={cx.in} aria-label={fill(t.replyTo,{q:q.q})} maxLength={1000} value={text[q.id]??""} onChange={e=>setText(p=>({...p,[q.id]:e.target.value}))} onKeyDown={e=>{if(e.key==="Enter"){e.preventDefault();void reply(q);}}}/><Btn icon={Send} busy={busy===q.id} onClick={()=>void reply(q)}>{t.reply}</Btn></span>}</span></li>)}</ol>}
  {error&&<p className={cx.note} role="alert">{error}</p>}
 </>;
}

/** The receiver's open tasks, to know which to-do lines are already among them. */
const CLOSED_TASK=["PERFORMED","REVIEWED","CHECKED","VERIFIED","NOT_DONE","CANCELLED"];
function parseMyTasks(body:unknown):{patientId:string;text:string}[]|null{
 const l=body&&typeof body==="object"&&Array.isArray((body as Json).tasks)?(body as {tasks:unknown[]}).tasks:null;
 return l&&l.filter((x):x is Json=>!!x&&typeof x==="object"&&!CLOSED_TASK.includes(s((x as Json).status).toUpperCase())).map(x=>({patientId:s(x.patientId).toLowerCase(),text:s(x.description).trim()}));
}
/** V1175: the draft kept on the server for its author. content null: none is kept. */
type Kept={revision:number;content:Json|null};
function parseKept(body:unknown):Kept|null{
 const b=body&&typeof body==="object"?body as Json:null;
 return b&&typeof b.revision==="number"?{revision:b.revision,content:b.content&&typeof b.content==="object"?b.content as Json:null}:null;
}
type Draft={include:boolean;s:string;b:string;a:string;r:string;st:Stab|"";todo:string;wait:string};
function parseWardList(body:unknown):{wardId:string;name:string}[]|null{
 const w=body&&typeof body==="object"&&Array.isArray((body as {wards?:unknown}).wards)?(body as {wards:unknown[]}).wards:null;
 if(!w)return null;
 return (w.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>UUID.test(String(x.wardId))).map(x=>({wardId:String(x.wardId).toLowerCase(),name:String(x.name??x.ward??"")}));
}
function WriteHandover({lang,onBack,onSent}:{lang:Lang;onBack:()=>void;onSent:(m:string)=>void}){
 const t=TEXT[lang];
 const visits=useJsonRead<Visit[]>("/api/beds/proxy/encounter-worklist-my-stays",parseVisits);
 const stays=useMemo(()=>visits.data??[],[visits.data]);
 const who=usePatientIdentities(stays.map(v=>v.patientId));
 const staff=useStaffDirectory();
 const people=staff.entries.filter(e=>e.userRef);
 const wards=useJsonRead<{wardId:string;name:string}[]>("/api/beds/proxy/occupancy",parseWardList);
 const [ward,setWard]=useState(""),[shift,setShift]=useState(""),[general,setGeneral]=useState("");
 const [to,setTo]=useState(""),[d,setD]=useState<Record<string,Draft>>({}),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const cmds=useRef(new Map<string,string>()).current;
 // The draft kept on the server is filled in once. A patient the doctor has already started to write is left alone.
 const kept=useJsonRead<Kept>("/api/nursing/proxy/handover-draft",parseKept);
 const revision=useRef<number|null>(null),[saving,setSaving]=useState(false);
 useEffect(()=>{
  if(!kept.data||revision.current!==null)return;
  revision.current=kept.data.revision;
  const c=kept.data.content;if(!c)return;
  setTo(v=>v||s(c.receiverId));setWard(v=>v||s(c.wardId));setShift(v=>v||s(c.shiftLabel));setGeneral(v=>v||s(c.generalMessage));
  const rows=(Array.isArray(c.patients)?c.patients:[]).filter((x):x is Json=>!!x&&typeof x==="object"&&UUID.test(s((x as Json).encounterId)));
  setD(p=>{const n={...p};for(const x of rows){const was=n[s(x.encounterId)];if(was&&(was.s||was.b||was.a||was.r||was.todo||was.wait||was.st))continue;
   const st=s(x.stability);n[s(x.encounterId)]={include:x.include!==false,s:s(x.situation),b:s(x.background),a:s(x.assessment),r:s(x.recommendation),st:st==="UNSTABLE"||st==="WATCH"||st==="STABLE"?st:"",todo:s(x.todos),wait:s(x.waitingFor)};}return n;});
  setNotice(TEXT[lang].draftBack);
 },[kept.data,lang]);
 useEffect(()=>{setD(p=>{const n={...p};for(const v of stays)if(!n[v.encounterId])n[v.encounterId]={include:true,s:"",b:"",a:"",r:"",st:"",todo:"",wait:""};return n;});},[stays]);
 // The imaging the doctor still waits for is written under Waiting for, once, after the kept draft is filled in. What the doctor then removes stays removed.
 const imaging=useJsonRead<AwaitedImaging[]>("/api/imaging/proxy/worklists/requests",parseAwaitedImaging),filled=useRef(new Set<string>()).current;
 const awaitedOf=(enc:string)=>(imaging.data??[]).filter(x=>x.encounterId===enc.toLowerCase()).map(x=>x.study);
 useEffect(()=>{
  if(!imaging.data||kept.phase==="reading")return;
  const rows=imaging.data,now=stays.filter(v=>!filled.has(v.encounterId)&&rows.some(x=>x.encounterId===v.encounterId));
  if(!now.length)return;
  for(const v of now)filled.add(v.encounterId);
  setD(p=>{const n={...p};for(const v of now){const was=n[v.encounterId];if(was)n[v.encounterId]={...was,wait:withAwaitedImaging(was.wait,rows.filter(x=>x.encounterId===v.encounterId).map(x=>x.study),500)??was.wait};}return n;});
 },[imaging.data,kept.phase,stays,filled]);
 const set=(enc:string,k:keyof Draft,v:string|boolean)=>setD(p=>({...p,[enc]:{...p[enc],[k]:v}}));
 /** Save draft: keeps the whole form on the server for this person. Patient text never goes to browser storage. */
 const saveDraft=async()=>{
  // Without the draft or the patient list, a save could replace what was kept with an emptier form.
  if(revision.current===null||visits.phase!=="ready"){setNotice("");setError(t.draftUnread);return;}
  const content={...(to?{receiverId:to.toLowerCase()}:{}),...(ward?{wardId:ward}:{}),...(shift?{shiftLabel:shift}:{}),...(general?{generalMessage:general}:{}),
   patients:stays.filter(v=>d[v.encounterId]).map(v=>{const x=d[v.encounterId];return {encounterId:v.encounterId,patientId:v.patientId,include:x.include,situation:x.s,background:x.b,assessment:x.a,recommendation:x.r,todos:x.todo,waitingFor:x.wait,...(x.st?{stability:x.st}:{})};})};
  const key="draft"+revision.current+JSON.stringify(content);if(!cmds.has(key))cmds.set(key,uuidV4());
  setSaving(true);setError("");setNotice("");
  const r=await nursingCall("POST","handover-draft",{commandId:cmds.get(key),expectedRevision:revision.current,content});
  setSaving(false);
  if(!r.ok){setError(t.draftFailed+refusal(r.error,lang,serverMessage));return;}
  cmds.delete(key);revision.current=Number(r.data.revision)||0;setNotice(t.draftKept);
 };
 /** After the handover was sent the draft is emptied; when that fails the doctor is told that it may come back. */
 const emptyDraft=async():Promise<string>=>{
  if(!revision.current)return "";
  // The page closes after this, so a lost reply is answered here: the same command once more.
  const body={commandId:uuidV4(),expectedRevision:revision.current};
  let r=await nursingCall("POST","handover-draft/clear",body);
  if(!r.ok&&(r.status===0||r.status>=500))r=await nursingCall("POST","handover-draft/clear",body);
  return r.ok?"":" "+t.draftLeft;
 };
 // The results the sender still waits for are offered with the handover; they stay with the sender until the receiver accepts.
 const [offer,setOffer]=useState(true),handed=useRef(new Set<string>()).current;
 /** Offers the awaited results of the handed-over patients to the receiver, who still has to accept them. Gives words when some could not be offered, so
  * that the sender knows. */
 const offerAwaited=async():Promise<string>=>{
  if(!offer)return "";
  const rows=await readAwaited("assigned");if(!rows)return t.notOffered;
  let missed=false;
  for(const x of rows.filter(x=>handed.has(x.patientId)&&x.offeredTo!==to.toLowerCase())){
   const key="offer"+x.itemId+"|"+x.revision+to;if(!cmds.has(key))cmds.set(key,uuidV4());
   const id=cmds.get(key)!;
   if(!(await bff("lab","POST","expected-results/"+x.itemId+"/offer",{body:{commandId:id,revision:x.revision,recipientId:to.toLowerCase()},idempotencyKey:id})).ok)missed=true;
  }
  return missed?t.notOffered:"";
 };
 /** Sends the handover, patient by patient. Each patient needs a situation and a recommendation. Every patient has a command id of its own, so a second
  * press after a failure sends no patient twice. */
 const send=async()=>{
  if(!to){setError(t.chooseReceiver);return;}
  const chosen=stays.filter(v=>d[v.encounterId]?.include);
  if(!chosen.length){setError(t.includeOne);return;}
  const bad=chosen.find(v=>!d[v.encounterId].s.trim()||!d[v.encounterId].r.trim());
  if(bad){setError(fill(t.fillSit,{n:patientLabel(who[bad.patientId]?{...who[bad.patientId],age:null}:undefined,lang)}));return;}
  // The service keeps 20 things to do of 500 characters each: more is said before anything is sent, and the patient is named.
  for(const v of chosen){const long=linesTooLong(lang,t.todoLines+" · "+patientLabel(who[v.patientId]?{...who[v.patientId],age:null}:undefined,lang),d[v.encounterId].todo,20,500);if(long){setError(long);return;}}
  setBusy(true);setError("");
  // One id for the whole sending, so that its patients share one number, shift and message. A changed receiver, shift, ward or message is another sending.
  const head={...(shift?{shiftLabel:shift}:{}),...(general.trim()?{generalMessage:general.trim()}:{}),...(ward?{wardId:ward}:{})};
  const sendKey="send"+to+JSON.stringify(head);if(!cmds.has(sendKey))cmds.set(sendKey,uuidV4());
  for(const v of chosen){
   const x=d[v.encounterId],body={patientId:v.patientId,receiverId:to.toLowerCase(),situation:x.s.trim(),background:x.b.trim(),assessment:x.a.trim(),recommendation:x.r.trim(),outstandingTaskIds:[],dueDoseIds:[],sendId:cmds.get(sendKey),...head,...(x.wait.trim()?{waitingFor:x.wait.trim()}:{})};
   const key=v.encounterId+JSON.stringify(body);if(!cmds.has(key))cmds.set(key,uuidV4());
   const r=await nursingCall("POST","encounters/"+v.encounterId+"/handovers",{commandId:cmds.get(key),...body});
   if(!r.ok){setBusy(false);setError(refusedWith(t.refused,r.error,refusal(r.error,lang,serverMessage)));return;}
   // V610/V612: the patient's stability for the shift and the to-do lines go onto the handover just written (one command id each, kept for a retry)
   const hid=s(r.data.handoverId);
   if(UUID.test(hid)){
    const extra:[string,Record<string,unknown>][]=[];
    if(x.st)extra.push(["handovers/"+hid+"/stability",{stability:x.st}]);
    for(const line of x.todo.split("\n").map(l=>l.trim()).filter(Boolean))extra.push(["handovers/"+hid+"/todos",{text:line}]);
    for(const [route,b] of extra){
     const k=route+JSON.stringify(b);if(!cmds.has(k))cmds.set(k,uuidV4());
     const e=await nursingCall("POST",route,{commandId:cmds.get(k),...b});
     if(!e.ok){setBusy(false);setError(refusedWith(t.refused,e.error,refusal(e.error,lang,serverMessage)));return;}
     cmds.delete(k);
    }
   }
   cmds.delete(key);handed.add(v.patientId);set(v.encounterId,"include",false);
  }
  cmds.delete(sendKey);
  const left=await offerAwaited()+await emptyDraft();
  setBusy(false);onSent(fill(t.sentDone,{n:people.find(p=>p.userRef===to)?.displayName??""})+left);
 };
 return <>
  <header className={cx.head}><Btn icon={ArrowLeft} onClick={onBack}>{lang==="fr"?"Retour":"Back"}</Btn>
   <span className={cx.headTile} aria-hidden="true"><Ic icon={Pencil}/></span><div className={cx.headText}><h1>{t.write}</h1></div>
   <span className={cx.headActs}><Btn icon={Save} busy={saving} onClick={()=>void saveDraft()}>{t.saveDraft}</Btn></span></header>
  <Card icon={Users} title={t.shiftReceiver} id="hw-shift">
   <div className={cx.grid2}>
    <Field id="hw-shift-s" label={t.shift}><select id="hw-shift-s" className={cx.in} value={shift} onChange={e=>setShift(e.target.value)}><option value="">{t.choose}</option>{SHIFTS.map(([v,k])=><option key={v} value={v}>{t[k]}</option>)}</select></Field>
    <Field id="hw-ward" label={t.ward}><select id="hw-ward" className={cx.in} value={ward} onChange={e=>setWard(e.target.value)}><option value="">—</option>{(wards.data??[]).map(w=><option key={w.wardId} value={w.wardId}>{w.name}</option>)}</select></Field>
    <Field id="hw-to" label={t.handTo}><select id="hw-to" className={cx.in} value={to} onChange={e=>setTo(e.target.value)}><option value="">{t.choose}</option>{people.map(p=><option key={p.userRef!} value={p.userRef!}>{p.displayName}</option>)}</select></Field>
   </div>
   <Field id="hw-gen" label={t.general}><textarea id="hw-gen" className={cx.in} value={general} maxLength={1000} onChange={e=>setGeneral(e.target.value)}/></Field>
   <label className={cx.f}><input type="checkbox" data-offer-results="" checked={offer} onChange={e=>setOffer(e.target.checked)}/> {t.offerResults}</label>
  </Card>
  {imaging.phase!=="reading"&&!imaging.data?<p className={cx.note} role="status">{t.imagingUnread}</p>:null}
  <Unread phase={visits.phase} lang={lang} what={t.mineWhat}/>
  {stays.map(v=>{const x=d[v.encounterId];if(!x)return null;const id="hw-"+v.encounterId;return <div key={v.encounterId}><div className={cx.gap10}/>
   <Card icon={FileText} title={patientLabel(who[v.patientId]?{...who[v.patientId],age:null}:undefined,lang)} id={id}>
    <div className={cx.bar}><PatientWho who={who[v.patientId]} lang={lang}/><span className={cx.showing}/>
     <label className={cx.f}><input type="checkbox" checked={x.include} onChange={e=>set(v.encounterId,"include",e.target.checked)}/> {t.include}</label>
     <span role="radiogroup" aria-label={t.unstableOne+" / "+t.watch+" / "+t.stable} className={cx.rowActs}>
      {([["UNSTABLE",t.unstableOne],["WATCH",t.watch],["STABLE",t.stable]] as const).map(([k,w])=><label key={k} className={cx.f}><input type="radio" name={id+"-st"} checked={x.st===k} onChange={()=>set(v.encounterId,"st",k)}/> {w}</label>)}</span></div>
    <Field id={id+"-s"} label={t.situationReq}><textarea id={id+"-s"} className={cx.in} maxLength={1000} value={x.s} onChange={e=>set(v.encounterId,"s",e.target.value)}/></Field>
    <Field id={id+"-b"} label={t.backgroundL}><textarea id={id+"-b"} className={cx.in} maxLength={1000} value={x.b} onChange={e=>set(v.encounterId,"b",e.target.value)}/></Field>
    <Field id={id+"-a"} label={t.assessmentL}><textarea id={id+"-a"} className={cx.in} maxLength={1000} value={x.a} onChange={e=>set(v.encounterId,"a",e.target.value)}/></Field>
    <Field id={id+"-r"} label={t.whatReq}><textarea id={id+"-r"} className={cx.in} maxLength={1000} value={x.r} onChange={e=>set(v.encounterId,"r",e.target.value)}/></Field>
    <Field id={id+"-t"} label={t.todoLines}><textarea id={id+"-t"} className={cx.in} maxLength={1000} value={x.todo} onChange={e=>set(v.encounterId,"todo",e.target.value)}/></Field>
    <Field id={id+"-w"} label={t.waitingFor}><input id={id+"-w"} className={cx.in} value={x.wait} maxLength={500} onChange={e=>set(v.encounterId,"wait",e.target.value)}/></Field>
    {notNamed(x.wait,awaitedOf(v.encounterId)).length?<p className={cx.note}>{fill(t.imagingAwaited,{n:notNamed(x.wait,awaitedOf(v.encounterId)).join(", ")})}</p>:null}
   </Card></div>;})}
  {error&&<p className={cx.note} role="alert">{error}</p>}
  <p className={cx.note} role="status">{notice}</p>
  <Acts><Btn primary icon={Send} busy={busy} onClick={()=>void send()}>{t.sendHo}</Btn><Btn icon={X} onClick={onBack}>{t.cancel}</Btn></Acts>
  <div className={cx.end}/>
 </>;
}
export default DoctorHandover;

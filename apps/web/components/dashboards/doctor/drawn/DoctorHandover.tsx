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
 * on the handover; the sender opens the handover from "Sent by me", sees the question and replies; the answer shows under it). Drawn parts still with no service are drawn and disabled with the reason: the shift,
 * the ward, the general message, "Waiting for" and Make a task.
 */
import {useEffect,useMemo,useRef,useState,type RefObject} from "react";
import {ArrowLeft,CalendarDays,Check,CircleCheck,Eye,FileText,Inbox,LayoutDashboard,MessageCircleQuestion,NotebookText,Pencil,Plus,Printer,Save,Send,TriangleAlert,User,Building2,IdCard,Clock,Users,ListChecks,MousePointerClick,X} from "lucide-react";
import {nursingCall} from "../../../../lib/nursing/client";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {refusal} from "../../../../lib/nursing/task-direction";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {uuidV4} from "../../../../lib/uuid";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities,patientLabel} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {useJsonRead} from "../DrawnMore";
import {Acts,Btn,Card,Drawer,Field,Head,Ic,Page,Panel,PatientWho,Pill,Steps,Table,Tabs,Tiles,Unread,cx,fill,useLang,useToast,type Lang} from "./Kit";

type Json=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:"";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Tab="mine"|"sent"|"history";
const STATUS_WORD={en:{REJECTED:"Sent back",WITHDRAWN:"Withdrawn"},fr:{REJECTED:"Renvoyée",WITHDRAWN:"Retirée"}} as const;
const TEXT={
 en:{title:"Handover",line:"Pass your patients safely to the next shift. Nothing is handed over until the receiver accepts it.",write:"Write handover",tiles:"Handovers",waitingMe:"Waiting for me",
  unstable:"Unstable patients",sentNot:"Sent, not accepted",accepted:"Accepted",tabs:"Handover lists",forMe:"For me",sentByMe:"Sent by me",history:"History",list:"Handovers",number:"Number",
  shift:"Shift",from:"From",to:"To",patients:"Patients",progress:"Progress",action:"Action",open:"Open",me:"Me",written:"Written",sent:"Sent",read:"Read",acceptedStep:"Accepted",
  what:"the handovers waiting for you",patientsN:"{n} patients",back:"All handovers",print:"Print",fromTo:"from {a} to {b}",general:"General message",record:"Record",
  situation:"S · Situation",background:"B · Background",assessment:"A · Assessment",todo:"R · What to do",todoShift:"To do this shift",understood:"I have read and understood this patient",
  questions:"Questions",ask:"Ask",accept:"Accept handover",askFirst:"Ask before accepting",readN:"{a} of {b} patients read",tickAll:"Tick every patient as read first",acceptedDone:"Handover accepted",
  refused:"Not recorded: ",saveDraft:"Save draft",draftKept:"Draft kept on this screen. Send it when ready.",shiftReceiver:"Shift and receiver",ward:"Ward",handTo:"Hand over to *",choose:"Choose…",
  include:"Include",stable:"Stable",watch:"Watch",unstableOne:"Unstable",situationReq:"Situation *",backgroundL:"Background",assessmentL:"Assessment",whatReq:"What to do *",todoLines:"To do (one per line)",
  waitingFor:"Waiting for",sendHo:"Send handover",cancel:"Cancel",chooseReceiver:"Choose who receives it",includeOne:"Include at least one patient",fillSit:"Write the situation and what to do for {n}",
  sentDone:"Handover sent to {n}",mineWhat:"your admitted patients",notSent:"the handovers you sent",
  noHistory:"past handovers",noShift:"Choose a ward to send the shift, the general message and Waiting for with the handover of that ward.",
  noStability:"Not connected yet: the handover service keeps no stability for a patient.",noTodo:"Sent with a ward handover: choose the ward above.",
  noTask:"Not connected yet: a doctor's task to a colleague has no service.",noAsk:"Not connected yet: questions on a handover have no service.",sheet:"Handover",printed:"Print {n}",
  noTodos:"Nothing to do was written.",ticked:"Done",unanswered:"Not answered yet",answerBy:"Answer",asked:"Question sent",stabilityOf:"Stability",
  nothing:"No handover is waiting for you.",reply:"Reply",replied:"Answer sent",replyTo:"Reply to: {q}",noQuestions:"No question was asked.",questionsUnread:"The questions could not be read. This does not mean that nobody asked.",toAnswer:"Questions to answer: {n}",wrote:"{n} wrote the handover",sentYou:"Sent to you",someone:"Someone",dayNight:"Day to Night",nightDay:"Night to Day"},
 fr:{title:"Transmissions",line:"Transmettez vos patients en sécurité à l’équipe suivante. Rien n’est transmis tant que le destinataire ne l’a pas accepté.",write:"Rédiger une transmission",tiles:"Transmissions",waitingMe:"En attente pour moi",
  unstable:"Patients instables",sentNot:"Envoyées, non acceptées",accepted:"Acceptées",tabs:"Listes de transmissions",forMe:"Pour moi",sentByMe:"Envoyées par moi",history:"Historique",list:"Transmissions",number:"Numéro",
  shift:"Garde",from:"De",to:"À",patients:"Patients",progress:"Avancement",action:"Action",open:"Ouvrir",me:"Moi",written:"Rédigée",sent:"Envoyée",read:"Lue",acceptedStep:"Acceptée",
  what:"les transmissions qui vous attendent",patientsN:"{n} patients",back:"Toutes les transmissions",print:"Imprimer",fromTo:"de {a} à {b}",general:"Message général",record:"Dossier",
  situation:"S · Situation",background:"B · Contexte",assessment:"A · Évaluation",todo:"R · À faire",todoShift:"À faire pendant cette garde",understood:"J’ai lu et compris pour ce patient",
  questions:"Questions",ask:"Demander",accept:"Accepter la transmission",askFirst:"Demander avant d’accepter",readN:"{a} patients lus sur {b}",tickAll:"Cochez d’abord chaque patient comme lu",acceptedDone:"Transmission acceptée",
  refused:"Non enregistré : ",saveDraft:"Garder le brouillon",draftKept:"Brouillon gardé sur cet écran. Envoyez-le quand il est prêt.",shiftReceiver:"Garde et destinataire",ward:"Service",handTo:"Transmettre à *",choose:"Choisir…",
  include:"Inclure",stable:"Stable",watch:"À surveiller",unstableOne:"Instable",situationReq:"Situation *",backgroundL:"Contexte",assessmentL:"Évaluation",whatReq:"À faire *",todoLines:"À faire (une ligne chacun)",
  waitingFor:"En attente de",sendHo:"Envoyer la transmission",cancel:"Annuler",chooseReceiver:"Choisissez le destinataire",includeOne:"Incluez au moins un patient",fillSit:"Écrivez la situation et ce qu’il faut faire pour {n}",
  sentDone:"Transmission envoyée à {n}",mineWhat:"vos patients hospitalisés",notSent:"les transmissions que vous avez envoyées",
  noHistory:"les transmissions passées",noShift:"Choisissez un service pour envoyer la garde, le message général et « En attente de » avec la transmission de ce service.",
  noStability:"Pas encore relié : le service des transmissions ne garde pas la stabilité d’un patient.",noTodo:"Envoyé avec une transmission de service : choisissez le service plus haut.",
  noTask:"Pas encore relié : une tâche d’un médecin à un collègue n’a pas de service.",noAsk:"Pas encore relié : les questions sur une transmission n’ont pas de service.",sheet:"Transmission",printed:"Imprimer {n}",
  noTodos:"Rien à faire n’a été écrit.",ticked:"Fait",unanswered:"Pas encore de réponse",answerBy:"Réponse",asked:"Question envoyée",stabilityOf:"Stabilité",
  nothing:"Aucune transmission ne vous attend.",reply:"Répondre",replied:"Réponse envoyée",replyTo:"Répondre à : {q}",noQuestions:"Aucune question n’a été posée.",questionsUnread:"Les questions n’ont pas pu être lues. Cela ne veut pas dire que personne n’a demandé.",toAnswer:"Questions en attente de réponse : {n}",wrote:"{n} a rédigé la transmission",sentYou:"Envoyée à vous",someone:"Quelqu’un",dayNight:"Jour vers nuit",nightDay:"Nuit vers jour"},
} as const;

type Handover={id:string;patientId:string;encounterId:string;by:string;to:string;at:string;status:string;version:number;s:string;b:string;a:string;r:string};
type Group={key:string;by:string;at:string;items:Handover[]};
function parseHandovers(body:unknown):Handover[]|null{
 const l=body&&typeof body==="object"&&Array.isArray((body as Json).handovers)?(body as {handovers:unknown[]}).handovers:null;
 if(!l)return null;
 return l.filter((x):x is Json=>!!x&&typeof x==="object"&&UUID.test(s((x as Json).handoverId))).map(x=>({id:s(x.handoverId).toLowerCase(),patientId:s(x.patientId).toLowerCase(),encounterId:s(x.encounterId).toLowerCase(),
  by:s(x.submittedBy)||s(x.senderId)||s(x.authorId),to:s(x.receiverId),at:s(x.submittedAt),status:s(x.status).toUpperCase(),version:Number(x.version)||0,s:s(x.situation),b:s(x.background),a:s(x.assessment),r:s(x.recommendation)}));
}
/** One drawn handover: what one person sent to one receiver at one time (the same minute). */
const groups=(rows:Handover[]):Group[]=>{const m=new Map<string,Group>();for(const h of rows){const k=h.by+"|"+h.to+"|"+h.at.slice(0,16);const g=m.get(k)??{key:k,by:h.by,at:h.at,items:[]};g.items.push(h);m.set(k,g);}return [...m.values()];};
/** How far a handover already sent has come, from its patients' own states. */
function progress(g:Group,lang:Lang):{reached:number;word:string}{
 const t=TEXT[lang],states=g.items.map(h=>h.status);
 if(states.every(x=>x==="ACKNOWLEDGED"))return {reached:4,word:t.acceptedStep};
 if(states.includes("SUBMITTED"))return {reached:2,word:t.sent};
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
 return items.filter((r):r is Json=>!!r&&typeof r==="object"&&UUID.test(s((r as Json).patientId))&&UUID.test(s((r as Json).encounterId))&&((r as Json).stage==="ACTIVE"||(r as Json).stage==="DISCHARGE_PLANNED"))
  .map(r=>({patientId:s(r.patientId).toLowerCase(),encounterId:s(r.encounterId).toLowerCase()}));
}

export function DoctorHandover({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const [tick,setTick]=useState(0);
 const [tab,setTab]=useState<Tab>("mine"),[view,setView]=useState<"list"|"write"|string>("list");
 const read=useJsonRead<Handover[]>("/api/nursing/proxy/my-handovers",parseHandovers,tick);
 const rows=read.data??[];
 // V515 scoped lists: the handovers this doctor sent (scope=mine) and the decided ones (scope=history), read only when their tab or tile needs them.
 const sentRead=useJsonRead<Handover[]>("/api/nursing/proxy/handovers?scope=mine&limit=100",parseHandovers,tick);
 const histRead=useJsonRead<Handover[]>(tab==="history"?"/api/nursing/proxy/handovers?scope=history&limit=100":null,parseHandovers,tick);
 // V612: patients whose current stability on a live handover the doctor sent or receives is Unstable
 const unstable=useJsonRead<number>("/api/nursing/proxy/unstable-patients?scope=mine",parseCount,tick);
 const sentRows=sentRead.data??[];
 const who=usePatientIdentities([...rows,...sentRows,...(histRead.data??[])].map(h=>h.patientId));
 const staff=useStaffDirectory();
 const name=(ref:string)=>staff.find(ref)?.displayName??t.someone;
 const [toast,say]=useToast();
 const list=groups(rows.filter(h=>h.status==="SUBMITTED"||h.status==="OPEN"||h.status===""));
 const ready=read.phase==="ready";
 const steps=[{icon:Pencil,label:t.written},{icon:Send,label:t.sent},{icon:Eye,label:t.read},{icon:CircleCheck,label:t.acceptedStep}];
 const open=list.find(g=>g.key===view);
 // A handover sent, or already decided, opens read-only. Its sender answers the receiver's questions there.
 const sentGroups=groups(sentRows),histGroups=groups(histRead.data??[]);
 const outgoing=view.startsWith("out:")?[...sentGroups,...histGroups].find(g=>"out:"+g.key===view):undefined;
 if(view==="write")return <Page data-drawn-doctor="handover-write"><WriteHandover lang={lang} onBack={()=>setView("list")} onSent={m=>{setView("list");say(m);setTick(n=>n+1);}}/>{toast}</Page>;
 if(open)return <Page data-drawn-doctor="handover-open"><HandoverOpen group={open} lang={lang} who={who} name={name} steps={steps} onBack={()=>setView("list")} onDone={m=>{setView("list");say(m);setTick(n=>n+1);}}/>{toast}</Page>;
 if(outgoing)return <Page data-drawn-doctor="handover-sent"><HandoverOpen group={outgoing} lang={lang} who={who} name={name} steps={steps} sent={{...progress(outgoing,lang),mine:sentGroups.some(g=>g.key===outgoing.key)}} onBack={()=>setView("list")} onDone={say}/>{toast}</Page>;
 return <Page data-drawn-doctor="handover">
  <Head icon={LayoutDashboard} title={t.title} line={t.line} id="ho-title" actions={<Btn primary icon={Pencil} onClick={()=>setView("write")}>{t.write}</Btn>}/>
  <Tiles label={t.tiles} items={[
   {key:"me",icon:Inbox,label:t.waitingMe,value:ready?list.length:null,why:t.what},
   {key:"unstable",icon:TriangleAlert,label:t.unstable,value:unstable.phase==="ready"?unstable.data:null,why:unstable.phase==="ready"?undefined:t.unstable},
   {key:"sent",icon:Send,label:t.sentNot,value:sentRead.phase==="ready"?sentGroups.filter(g=>progress(g,lang).reached===2).length:null,why:sentRead.phase==="ready"?undefined:t.notSent},
   {key:"accepted",icon:CircleCheck,label:t.accepted,value:sentRead.phase==="ready"?sentGroups.filter(g=>progress(g,lang).reached===4).length:null,why:sentRead.phase==="ready"?undefined:t.notSent}]}/>
  <Tabs idPrefix="ho" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"mine",label:t.forMe,icon:LayoutDashboard,count:ready?list.length:null},{key:"sent",label:t.sentByMe,icon:Send,count:sentRead.phase==="ready"?sentGroups.length:null},{key:"history",label:t.history,icon:NotebookText}]}/>
  <Panel idPrefix="ho" active={tab}>
   <Card icon={LayoutDashboard} title={t.list} id="ho-list-h">
    {(tab==="sent"||tab==="history")&&(()=>{const r=tab==="sent"?sentRead:histRead;const data=tab==="sent"?sentGroups:histGroups;
     return <><Unread phase={r.phase} lang={lang} what={tab==="sent"?t.notSent:t.noHistory}/>
      {r.phase==="ready"&&<Table lang={lang} caption={tab==="sent"?t.sentByMe:t.history} empty={data.length===0} cols={[{icon:User,label:t.patients},{icon:Clock,label:t.sent},{icon:Building2,label:t.from},{icon:Building2,label:t.to},{icon:ListChecks,label:t.progress},{icon:MousePointerClick,label:t.action}]}>
       {data.map(g=><tr key={g.key}><td>{g.items.length===1?<PatientWho who={who[g.items[0].patientId]} lang={lang}/>:fill(t.patientsN,{n:g.items.length})}</td><td>{g.at?showTime(g.at):"—"}</td><td>{g.by?name(g.by):"—"}</td><td>{g.items[0].to?name(g.items[0].to):"—"}</td>
        <td><Steps steps={steps} {...progress(g,lang)}/>{tab==="sent"&&g.items.some(h=>h.status==="SUBMITTED")&&<ToAnswer ids={g.items.map(h=>h.id)} lang={lang}/>}</td>
        <td><span data-row-actions=""><Btn primary icon={Eye} onClick={()=>setView("out:"+g.key)}>{t.open}</Btn></span></td></tr>)}
      </Table>}</>;})()}
    {tab==="mine"&&<><Unread phase={read.phase} lang={lang} what={t.what}/>
     {ready&&<Table lang={lang} caption={t.list} empty={list.length===0} cols={[{icon:IdCard,label:t.number},{icon:Clock,label:t.shift},{icon:Building2,label:t.from},{icon:Building2,label:t.to},{icon:User,label:t.patients},{icon:ListChecks,label:t.progress},{icon:MousePointerClick,label:t.action}]}>
      {list.map(g=><tr key={g.key}>
       <td><b>—</b></td>
       <td><b className={cx.n}>—</b><small>{g.at?showTime(g.at):"—"}</small></td>
       <td>{name(g.by)}</td><td>{t.me}</td>
       <td>{fill(t.patientsN,{n:g.items.length})}</td>
       <td><Steps steps={steps} reached={1} word={t.sent}/></td>
       <td><span data-row-actions=""><Btn primary icon={Eye} onClick={()=>setView(g.key)}>{t.open}</Btn></span></td>
      </tr>)}
     </Table>}
     {ready&&list.length===0&&<span className={cx.why}>{t.nothing}</span>}</>}
   </Card>
  </Panel>
  <div className={cx.end}/>
  {toast}
 </Page>;
}

/** One handover. `sent`: one the doctor sent, or one already decided: read only, and its sender (`mine`) answers the questions. */
function HandoverOpen({group,lang,who,name,steps,sent,onBack,onDone}:{sent?:{reached:number;word:string;mine:boolean};group:Group;lang:Lang;who:ReturnType<typeof usePatientIdentities>;name:(r:string)=>string;steps:{icon:typeof Pencil;label:string}[];onBack:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang];
 const [readIds,setRead]=useState<Set<string>>(new Set()),[error,setError]=useState(""),[busy,setBusy]=useState(false),[printing,setPrinting]=useState(false);
 const cmds=useRef(new Map<string,string>()).current;
 const askRef=useRef<HTMLInputElement>(null);
 const accept=async()=>{
  if(readIds.size<group.items.length){setError(t.tickAll);return;}
  setBusy(true);setError("");
  for(const h of group.items){
   const key="ack"+h.id;if(!cmds.has(key))cmds.set(key,uuidV4());
   const r=await nursingCall("POST","handovers/"+h.id+"/acknowledge",{commandId:cmds.get(key)});
   if(!r.ok){setBusy(false);setError(t.refused+refusal(r.error,lang,serverMessage));return;}
   cmds.delete(key);
  }
  setBusy(false);onDone(t.acceptedDone);
 };
 const head=<>{name(group.by)} · {group.at?showTime(group.at):"—"}</>;
 return <>
  <div className={cx.bar}><Btn icon={ArrowLeft} onClick={onBack}>{t.back}</Btn><span className={cx.showing}/><Btn icon={Printer} onClick={()=>setPrinting(true)}>{t.print}</Btn></div>
  <div className={cx.card}>
   <header className={cx.head}><span className={cx.headTile} aria-hidden="true"><Ic icon={CalendarDays}/></span>
    <div className={cx.headText}><h1>{t.sheet}</h1><small>{head} · {fill(t.fromTo,{a:name(group.by),b:sent?name(group.items[0].to):t.me})}</small></div>
    <span className={cx.headActs}><Pill tone="grey">{fill(t.patientsN,{n:group.items.length})}</Pill></span></header>
   <Steps steps={steps} reached={sent?.reached??1} word={sent?.word??t.sent}/>
  </div>
  <div className={cx.gap10}/>
  <Card icon={CalendarDays} title={t.general} id="ho-gen"><p className={cx.g}><span aria-hidden="true">—</span><span className={cx.why}>{t.noShift}</span></p></Card>
  {group.items.map(h=><div key={h.id}><div className={cx.gap10}/>
   <Card icon={CalendarDays} title={patientLabel(who[h.patientId]?{...who[h.patientId],age:null}:undefined,lang)} id={"ho-p-"+h.id}>
    <div className={cx.bar}><PatientWho who={who[h.patientId]} lang={lang}/><span className={cx.showing}/>
     <StabilityPill id={h.id} lang={lang}/>
     {UUID.test(h.patientId)&&<PatientTaskLink screen="M05-S01" patient={h.patientId} encounter={h.encounterId||null} className={cx.sm}><Ic icon={Eye}/>{t.record}</PatientTaskLink>}</div>
    <table className={cx.dl}><tbody>{([[t.situation,h.s],[t.background,h.b],[t.assessment,h.a],[t.todo,h.r]] as const).map(([k,v])=><tr key={k}><th scope="row">{k}</th><td>{v||"—"}</td></tr>)}</tbody></table>
    <h3 className={cx.groupTitle}>{t.todoShift}</h3>
    <TodoList id={h.id} lang={lang} readOnly={!!sent}/>
    {!sent&&<div className={cx.bar}><span className={cx.showing}/><Btn icon={Plus} href={screenPath("M10-S02")}>{lang==="fr"?"Créer une tâche":"Make a task"}</Btn></div>}
    <small>{t.waitingFor}: —<span className={cx.why}>{t.noTodo}</span></small>
    {!sent&&<label className={cx.f}><input type="checkbox" checked={readIds.has(h.id)} onChange={e=>setRead(p=>{const n=new Set(p);if(e.target.checked)n.add(h.id);else n.delete(h.id);return n;})}/> {t.understood}</label>}
   </Card></div>)}
  <div className={cx.gap10}/>
  <Card icon={MessageCircleQuestion} title={t.questions} id="ho-q">{sent?<Answers items={group.items.map(h=>({id:h.id,patient:patientLabel(who[h.patientId]?{...who[h.patientId],age:null}:undefined,lang)}))} mine={sent.mine} lang={lang} onDone={onDone}/>:<Questions ids={group.items.map(h=>h.id)} lang={lang} inputRef={askRef}/>}</Card>
  <div className={cx.gap10}/>
  <Card icon={NotebookText} title={t.history} id="ho-h"><ol className={cx.lines}>
   <li className={cx.line}><b>{group.at?showTime(group.at,{part:"time"}):"—"}</b><span>{fill(t.wrote,{n:name(group.by)})}</span></li>
   <li className={cx.line}><b>{group.at?showTime(group.at,{part:"time"}):"—"}</b><span>{sent?t.sent+" · "+name(group.items[0].to):t.sentYou}</span></li></ol></Card>
  {!sent&&<div className={cx.bar}><small aria-live="polite">{fill(t.readN,{a:readIds.size,b:group.items.length})}</small><span className={cx.showing}/>
   <Btn primary icon={Check} busy={busy} onClick={()=>void accept()}>{t.accept}</Btn><Btn icon={MessageCircleQuestion} onClick={()=>askRef.current?.focus()}>{t.askFirst}</Btn></div>}
  {error&&<p className={cx.note} role="alert">{error}</p>}
  {printing&&<Drawer title={fill(t.printed,{n:t.sheet})} onClose={()=>setPrinting(false)} lang={lang} width={860}>
   <Btn primary icon={Printer} onClick={()=>window.print()}>{t.print}</Btn><div className={cx.gap10}/>
   <div className={cx.sheet}><b className={cx.sheetTitle}>{t.sheet}</b><small>{head}</small>
    {group.items.map(h=><table key={h.id} className={cx.dl}><caption>{patientLabel(who[h.patientId]?{...who[h.patientId],age:null}:undefined,lang)}</caption><tbody>
     {([[t.situation,h.s],[t.background,h.b],[t.assessment,h.a],[t.todo,h.r]] as const).map(([k,v])=><tr key={k}><th scope="row">{k}</th><td>{v||"—"}</td></tr>)}</tbody></table>)}</div>
  </Drawer>}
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
function TodoList({id,lang,readOnly}:{id:string;lang:Lang;readOnly?:boolean}){
 const t=TEXT[lang];const [again,setAgain]=useState(0),[error,setError]=useState(""),[busy,setBusy]=useState("");
 const r=useJsonRead<Todo[]>("/api/nursing/proxy/handovers/"+id+"/todos",parseTodos,again);
 const cmds=useRef(new Map<string,string>()).current;
 const tick=async(todo:Todo)=>{
  if(todo.done||busy)return;
  const key="done"+todo.id;if(!cmds.has(key))cmds.set(key,uuidV4());
  setBusy(todo.id);setError("");
  const res=await nursingCall("POST","handovers/"+id+"/todos/"+todo.id+"/done",{commandId:cmds.get(key)});
  setBusy("");
  if(!res.ok){setError(t.refused+refusal(res.error,lang,serverMessage));return;}
  cmds.delete(key);setAgain(n=>n+1);
 };
 const list=r.data??[];
 return <>
  <Unread phase={r.phase} lang={lang} what={t.todoShift}/>
  {r.phase==="ready"&&(list.length===0?<small>{t.noTodos}</small>:<ul className={cx.lines}>{list.map(x=><li key={x.id} className={cx.line}>
   <label className={cx.f}><input type="checkbox" checked={x.done} disabled={readOnly||x.done||busy===x.id} onChange={()=>void tick(x)}/> {x.text}</label>{x.done&&<Pill tone="ok">{t.ticked}</Pill>}</li>)}</ul>)}
  {error&&<p className={cx.note} role="alert">{error}</p>}
 </>;
}
/** V611: questions on the handovers of one group; the receiver asks on the first, the sender's answer shows under each. */
function Questions({ids,lang,inputRef}:{ids:string[];lang:Lang;inputRef:RefObject<HTMLInputElement|null>}){
 const t=TEXT[lang];const [again,setAgain]=useState(0),[text,setText]=useState(""),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const first=ids[0]??null;
 const r=useJsonRead<Question[]>(first?"/api/nursing/proxy/handovers/"+first+"/questions":null,parseQuestions,again);
 const cmds=useRef(new Map<string,string>()).current;
 const ask=async()=>{
  const q=text.trim();if(!q||!first)return;
  const key=first+q;if(!cmds.has(key))cmds.set(key,uuidV4());
  setBusy(true);setError("");setNotice("");
  const res=await nursingCall("POST","handovers/"+first+"/questions",{commandId:cmds.get(key),question:q});
  setBusy(false);
  if(!res.ok){setError(t.refused+refusal(res.error,lang,serverMessage));return;}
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
 const reply=async(q:Asked)=>{
  const answer=(text[q.id]??"").trim();if(!answer||busy)return;
  const key=q.id+answer;if(!cmds.has(key))cmds.set(key,uuidV4());
  setBusy(q.id);setError("");
  const r=await nursingCall("POST","handovers/"+q.handoverId+"/questions/"+q.id+"/answer",{commandId:cmds.get(key),answer});
  setBusy("");
  if(!r.ok){setError(t.refused+refusal(r.error,lang,serverMessage));return;}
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

type Draft={include:boolean;s:string;b:string;a:string;r:string;st:Stab|"";todo:string;wait:string};
function parseWardList(body:unknown):{wardId:string;name:string}[]|null{
 const w=body&&typeof body==="object"&&Array.isArray((body as {wards?:unknown}).wards)?(body as {wards:unknown[]}).wards:null;
 if(!w)return null;
 return (w.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>UUID.test(String(x.wardId))).map(x=>({wardId:String(x.wardId).toLowerCase(),name:String(x.name??x.ward??"")}));
}
function WriteHandover({lang,onBack,onSent}:{lang:Lang;onBack:()=>void;onSent:(m:string)=>void}){
 const t=TEXT[lang];
 const visits=useJsonRead<Visit[]>("/api/beds/proxy/encounter-worklist-mine",parseVisits);
 const stays=useMemo(()=>visits.data??[],[visits.data]);
 const who=usePatientIdentities(stays.map(v=>v.patientId));
 const staff=useStaffDirectory();
 const people=staff.entries.filter(e=>e.userRef);
 const wards=useJsonRead<{wardId:string;name:string}[]>("/api/beds/proxy/occupancy",parseWardList);
 const [ward,setWard]=useState(""),[shift,setShift]=useState(""),[general,setGeneral]=useState("");
 const [to,setTo]=useState(""),[d,setD]=useState<Record<string,Draft>>({}),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
 const cmds=useRef(new Map<string,string>()).current;
 useEffect(()=>{setD(p=>{const n={...p};for(const v of stays)if(!n[v.encounterId])n[v.encounterId]={include:true,s:"",b:"",a:"",r:"",st:"",todo:"",wait:""};return n;});},[stays]);
 const set=(enc:string,k:keyof Draft,v:string|boolean)=>setD(p=>({...p,[enc]:{...p[enc],[k]:v}}));
 const send=async()=>{
  if(!to){setError(t.chooseReceiver);return;}
  const chosen=stays.filter(v=>d[v.encounterId]?.include);
  if(!chosen.length){setError(t.includeOne);return;}
  const bad=chosen.find(v=>!d[v.encounterId].s.trim()||!d[v.encounterId].r.trim());
  if(bad){setError(fill(t.fillSit,{n:patientLabel(who[bad.patientId]?{...who[bad.patientId],age:null}:undefined,lang)}));return;}
  setBusy(true);setError("");
  if(ward){
   // V515 ward handover: shift, general message and, per patient, SBAR, stability, to-do lines and Waiting for, in one command.
   const lines=(x:Draft)=>x.todo.split("\n").map(l=>l.trim()).filter(Boolean).slice(0,20).map(l=>l.slice(0,300));
   const body={wardId:ward,receiverId:to.toLowerCase(),...(shift?{shiftLabel:shift}:{}),...(general.trim()?{generalMessage:general.trim()}:{}),
    patients:chosen.map(v=>{const x=d[v.encounterId];return {encounterId:v.encounterId,patientId:v.patientId,situation:x.s.trim(),recommendation:x.r.trim(),
     ...(x.b.trim()?{background:x.b.trim()}:{}),...(x.a.trim()?{assessment:x.a.trim()}:{}),...(x.st?{stability:x.st}:{}),...(lines(x).length?{todos:lines(x)}:{}),...(x.wait.trim()?{waitingFor:x.wait.trim().slice(0,500)}:{})};})};
   const key="ward"+JSON.stringify(body);if(!cmds.has(key))cmds.set(key,uuidV4());
   const r=await nursingCall("POST","handovers/ward",{commandId:cmds.get(key),...body});
   setBusy(false);
   if(!r.ok){setError(t.refused+refusal(r.error,lang,serverMessage));return;}
   cmds.delete(key);onSent(fill(t.sentDone,{n:people.find(p=>p.userRef===to)?.displayName??""}));return;
  }
  for(const v of chosen){
   const x=d[v.encounterId],body={patientId:v.patientId,receiverId:to.toLowerCase(),situation:x.s.trim(),background:x.b.trim(),assessment:x.a.trim(),recommendation:x.r.trim(),outstandingTaskIds:[],dueDoseIds:[]};
   const key=v.encounterId+JSON.stringify(body);if(!cmds.has(key))cmds.set(key,uuidV4());
   const r=await nursingCall("POST","encounters/"+v.encounterId+"/handovers",{commandId:cmds.get(key),...body});
   if(!r.ok){setBusy(false);setError(t.refused+refusal(r.error,lang,serverMessage));return;}
   // V610/V612: the patient's stability for the shift and the to-do lines go onto the handover just written (one command id each, kept for a retry)
   const hid=s(r.data.handoverId);
   if(UUID.test(hid)){
    const extra:[string,Record<string,unknown>][]=[];
    if(x.st)extra.push(["handovers/"+hid+"/stability",{stability:x.st}]);
    for(const line of x.todo.split("\n").map(l=>l.trim()).filter(Boolean).slice(0,20))extra.push(["handovers/"+hid+"/todos",{text:line.slice(0,500)}]);
    for(const [route,b] of extra){
     const k=route+JSON.stringify(b);if(!cmds.has(k))cmds.set(k,uuidV4());
     const e=await nursingCall("POST",route,{commandId:cmds.get(k),...b});
     if(!e.ok){setBusy(false);setError(t.refused+refusal(e.error,lang,serverMessage));return;}
     cmds.delete(k);
    }
   }
   cmds.delete(key);set(v.encounterId,"include",false);
  }
  setBusy(false);onSent(fill(t.sentDone,{n:people.find(p=>p.userRef===to)?.displayName??""}));
 };
 return <>
  <header className={cx.head}><Btn icon={ArrowLeft} onClick={onBack}>{lang==="fr"?"Retour":"Back"}</Btn>
   <span className={cx.headTile} aria-hidden="true"><Ic icon={Pencil}/></span><div className={cx.headText}><h1>{t.write}</h1></div>
   <span className={cx.headActs}><Btn icon={Save} onClick={()=>setNotice(t.draftKept)}>{t.saveDraft}</Btn></span></header>
  <Card icon={Users} title={t.shiftReceiver} id="hw-shift">
   <div className={cx.grid2}>
    <Field id="hw-shift-s" label={t.shift}><select id="hw-shift-s" className={cx.in} value={shift} disabled={!ward} aria-describedby="hw-why" onChange={e=>setShift(e.target.value)}><option value="">{t.choose}</option><option value={t.dayNight}>{t.dayNight}</option><option value={t.nightDay}>{t.nightDay}</option></select></Field>
    <Field id="hw-ward" label={t.ward}><select id="hw-ward" className={cx.in} value={ward} aria-describedby="hw-why" onChange={e=>setWard(e.target.value)}><option value="">—</option>{(wards.data??[]).map(w=><option key={w.wardId} value={w.wardId}>{w.name}</option>)}</select></Field>
    <Field id="hw-to" label={t.handTo}><select id="hw-to" className={cx.in} value={to} onChange={e=>setTo(e.target.value)}><option value="">{t.choose}</option>{people.map(p=><option key={p.userRef!} value={p.userRef!}>{p.displayName}</option>)}</select></Field>
   </div>
   <Field id="hw-gen" label={t.general}><textarea id="hw-gen" className={cx.in} value={general} maxLength={1000} disabled={!ward} aria-describedby="hw-why" onChange={e=>setGeneral(e.target.value)}/></Field>
   {!ward&&<span id="hw-why" className={cx.why}>{t.noShift}</span>}
  </Card>
  <Unread phase={visits.phase} lang={lang} what={t.mineWhat}/>
  {stays.map(v=>{const x=d[v.encounterId];if(!x)return null;const id="hw-"+v.encounterId;return <div key={v.encounterId}><div className={cx.gap10}/>
   <Card icon={FileText} title={patientLabel(who[v.patientId]?{...who[v.patientId],age:null}:undefined,lang)} id={id}>
    <div className={cx.bar}><PatientWho who={who[v.patientId]} lang={lang}/><span className={cx.showing}/>
     <label className={cx.f}><input type="checkbox" checked={x.include} onChange={e=>set(v.encounterId,"include",e.target.checked)}/> {t.include}</label>
     <span role="radiogroup" aria-label={t.unstableOne+" / "+t.watch+" / "+t.stable} className={cx.rowActs}>
      {([["UNSTABLE",t.unstableOne],["WATCH",t.watch],["STABLE",t.stable]] as const).map(([k,w])=><label key={k} className={cx.f}><input type="radio" name={id+"-st"} checked={x.st===k} onChange={()=>set(v.encounterId,"st",k)}/> {w}</label>)}</span></div>
    <Field id={id+"-s"} label={t.situationReq}><textarea id={id+"-s"} className={cx.in} value={x.s} onChange={e=>set(v.encounterId,"s",e.target.value)}/></Field>
    <Field id={id+"-b"} label={t.backgroundL}><textarea id={id+"-b"} className={cx.in} value={x.b} onChange={e=>set(v.encounterId,"b",e.target.value)}/></Field>
    <Field id={id+"-a"} label={t.assessmentL}><textarea id={id+"-a"} className={cx.in} value={x.a} onChange={e=>set(v.encounterId,"a",e.target.value)}/></Field>
    <Field id={id+"-r"} label={t.whatReq}><textarea id={id+"-r"} className={cx.in} value={x.r} onChange={e=>set(v.encounterId,"r",e.target.value)}/></Field>
    <Field id={id+"-t"} label={t.todoLines}><textarea id={id+"-t"} className={cx.in} value={x.todo} onChange={e=>set(v.encounterId,"todo",e.target.value)}/></Field>
    <Field id={id+"-w"} label={t.waitingFor}><input id={id+"-w"} className={cx.in} value={x.wait} maxLength={500} disabled={!ward} aria-describedby={id+"-td"} onChange={e=>set(v.encounterId,"wait",e.target.value)}/></Field>
    {!ward&&<span id={id+"-td"} className={cx.why}>{t.noTodo}</span>}
   </Card></div>;})}
  {error&&<p className={cx.note} role="alert">{error}</p>}
  <p className={cx.note} role="status">{notice}</p>
  <Acts><Btn primary icon={Send} busy={busy} onClick={()=>void send()}>{t.sendHo}</Btn><Btn icon={X} onClick={onBack}>{t.cancel}</Btn></Acts>
  <div className={cx.end}/>
 </>;
}
export default DoctorHandover;

"use client";
/**
 * Incidents, exactly as drawn (2-doctor.html, menu "Incidents", 13 Dec 2026): Report incident, the four tiles (Open, Reported by me, With harm,
 * Missed tasks now), "Missed tasks, not yet dealt with" (Task, Patient, Given to, Late by, Action: Open task, Report), the tabs Open / Reported by
 * me / Closed with the reports list, and "Report an incident" (the six numbered parts, Save draft, Send report).
 *
 * Read: the doctor's tasks (M10 /api/nursing/proxy/my-tasks); the missed ones are those the service marks overdue. Open task opens the Tasks
 * page. Patient-safety incident reports have no service the doctor may use: the reports, their figures and the form's commands are drawn,
 * disabled, with the reason.
 */
import {useState} from "react";
import {ArrowLeft,ClipboardList,Clock,Eye,FileText,FolderOpen,Hash,LayoutDashboard,MapPin,MousePointerClick,OctagonAlert,Save,Send,Shapes,Stethoscope,TriangleAlert,User,AlarmClock} from "lucide-react";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {useJsonRead} from "../DrawnMore";
import {Acts,Btn,Card,Field,Head,Ic,ListBar,Page,Panel,PatientWho,Pill,Table,Tabs,Tiles,Unread,cx,fill,matches,useLang,type Lang} from "./Kit";

type Task={id:string;patientId:string;title:string;assignedTo:string;overdueSeconds:number};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const s=(v:unknown)=>typeof v==="string"?v:"";
function pTasks(body:unknown):Task[]|null{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;if(!Array.isArray(v))return null;
 return (v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>x.overdue===true&&!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(s(x.status).toUpperCase()))
  .map(x=>({id:s(x.taskId),patientId:s(x.patientId).toLowerCase(),title:s(x.description)||s(x.categoryDisplay),assignedTo:s(x.assignedTo),overdueSeconds:Number(x.overdueSeconds)||0}));}
type Tab="open"|"mine"|"closed";
const TEXT={
 en:{title:"Incidents",line:"Report anything that harmed or could have harmed a patient or staff. Reporting is for learning, not blame.",report:"Report incident",tiles:"Incidents",open:"Open",mine:"Reported by me",
  harm:"With harm",missedNow:"Missed tasks now",missed:"Missed tasks, not yet dealt with",task:"Task",patient:"Patient",givenTo:"Given to",lateBy:"Late by",action:"Action",openTask:"Open task",reportShort:"Report",
  tabs:"Incident lists",closed:"Closed",openReports:"Open reports",mineReports:"Reports by me",closedReports:"Closed reports",number:"Number",what:"What",whereWhen:"Where and when",harmCol:"Harm",review:"Review",
  noIncident:"Not connected yet: incident reports have no service the doctor may use.",tasksWhat:"your tasks",me:"Me",someone:"Someone",late:"{h} h {m} min",lateM:"{m} min",
  formTitle:"Report an incident",back:"Back",draft:"Save draft",intro:"If someone is in danger, give care first. Write facts, not blame. Fields marked * are required.",
  p1:"What kind of incident",kind:"Kind *",p2:"When and where",when:"Date and time it happened *",place:"Place *",p3:"Who was affected",person:"Person affected *",p4:"What happened",whatHappened:"What happened *",
  p5:"Harm",p6:"Action taken and who was told",did:"What you did straight away *",send:"Send report"},
 fr:{title:"Incidents",line:"Signalez tout ce qui a nui ou aurait pu nuire à un patient ou au personnel. Signaler sert à apprendre, pas à blâmer.",report:"Signaler un incident",tiles:"Incidents",open:"Ouverts",mine:"Signalés par moi",
  harm:"Avec dommage",missedNow:"Tâches manquées maintenant",missed:"Tâches manquées, pas encore traitées",task:"Tâche",patient:"Patient",givenTo:"Confiée à",lateBy:"Retard",action:"Action",openTask:"Ouvrir la tâche",reportShort:"Signaler",
  tabs:"Listes d’incidents",closed:"Clos",openReports:"Signalements ouverts",mineReports:"Mes signalements",closedReports:"Signalements clos",number:"Numéro",what:"Quoi",whereWhen:"Où et quand",harmCol:"Dommage",review:"Revue",
  noIncident:"Pas encore relié : les signalements d’incident n’ont pas de service utilisable par le médecin.",tasksWhat:"vos tâches",me:"Moi",someone:"Quelqu’un",late:"{h} h {m} min",lateM:"{m} min",
  formTitle:"Signaler un incident",back:"Retour",draft:"Garder le brouillon",intro:"Si quelqu’un est en danger, soignez d’abord. Écrivez des faits, pas des reproches. Les champs marqués * sont obligatoires.",
  p1:"Type d’incident",kind:"Type *",p2:"Quand et où",when:"Date et heure des faits *",place:"Lieu *",p3:"Qui a été touché",person:"Personne touchée *",p4:"Ce qui s’est passé",whatHappened:"Ce qui s’est passé *",
  p5:"Dommage",p6:"Mesures prises et personnes prévenues",did:"Ce que vous avez fait tout de suite *",send:"Envoyer le signalement"},
} as const;
const lateWords=(sec:number,t:(typeof TEXT)[Lang])=>{const m=Math.floor(sec/60),h=Math.floor(m/60);return h?fill(t.late,{h,m:m%60}):fill(t.lateM,{m});};

export function DoctorIncidents({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const read=useJsonRead<Task[]>("/api/nursing/proxy/my-tasks?limit=100",pTasks);
 const missed=read.data??[];
 const who=usePatientIdentities(missed.map(x=>x.patientId).filter(x=>UUID.test(x)));
 const staff=useStaffDirectory();
 const [tab,setTab]=useState<Tab>("open"),[q,setQ]=useState(""),[form,setForm]=useState(false);
 const shown=missed.filter(x=>matches(q,x.title,who[x.patientId]?.name));
 if(form)return <Page data-drawn-doctor="incident-report"><IncidentForm lang={lang} onBack={()=>setForm(false)}/></Page>;
 const titles:Record<Tab,string>={open:t.openReports,mine:t.mineReports,closed:t.closedReports};
 return <Page data-drawn-doctor="incidents">
  <Head icon={LayoutDashboard} title={t.title} line={t.line} id="in-title" actions={<Btn primary icon={OctagonAlert} onClick={()=>setForm(true)}>{t.report}</Btn>}/>
  <Tiles label={t.tiles} items={[{key:"open",icon:FolderOpen,label:t.open,value:null,why:t.noIncident},{key:"mine",icon:User,label:t.mine,value:null,why:t.noIncident},
   {key:"harm",icon:TriangleAlert,label:t.harm,value:null,why:t.noIncident},{key:"missed",icon:AlarmClock,label:t.missedNow,value:read.phase==="ready"?missed.length:null,why:t.tasksWhat}]}/>
  <Card icon={AlarmClock} title={t.missed} id="in-missed">
   <ListBar q={q} onQ={setQ} shown={shown.length} total={missed.length} lang={lang}/>
   <Unread phase={read.phase} lang={lang} what={t.tasksWhat}/>
   {read.phase==="ready"&&<Table lang={lang} caption={t.missed} empty={shown.length===0} cols={[{icon:ClipboardList,label:t.task},{icon:User,label:t.patient},{icon:Send,label:t.givenTo},{icon:Clock,label:t.lateBy},{icon:MousePointerClick,label:t.action}]}>
    {shown.map(x=><tr key={x.id}><td><b className={cx.n}>{x.title||"—"}</b></td><td><PatientWho who={who[x.patientId]} lang={lang}/></td>
     <td>{staff.find(x.assignedTo)?.displayName??t.someone}</td><td><Pill tone="urg">{lateWords(x.overdueSeconds,t)}</Pill></td>
     <td><span data-row-actions=""><Btn primary icon={Eye} href={screenPath("M10-S03")}>{t.openTask}</Btn><Btn icon={OctagonAlert} onClick={()=>setForm(true)}>{t.reportShort}</Btn></span></td></tr>)}
   </Table>}
  </Card>
  <Tabs idPrefix="in" label={t.tabs} active={tab} onChange={setTab} tabs={[{key:"open",label:t.open,icon:LayoutDashboard},{key:"mine",label:t.mine,icon:FileText},{key:"closed",label:t.closed,icon:LayoutDashboard}]}/>
  <Panel idPrefix="in" active={tab}>
   <Card icon={Stethoscope} title={titles[tab]} id="in-list">
    <Table lang={lang} caption={titles[tab]} cols={[{icon:Hash,label:t.number},{icon:Shapes,label:t.what},{icon:User,label:t.patient},{icon:MapPin,label:t.whereWhen},{icon:Stethoscope,label:t.harmCol},{icon:ClipboardList,label:t.review},{icon:MousePointerClick,label:t.action}]}>
     <tr><td colSpan={7}><p className={cx.empty}>{t.noIncident}</p></td></tr></Table>
   </Card>
  </Panel>
  <div className={cx.end}/>
 </Page>;
}

/** "Report an incident": the drawn form in its six numbered parts. No incident service: every field and command is disabled with the reason. */
function IncidentForm({lang,onBack}:{lang:Lang;onBack:()=>void}){
 const t=TEXT[lang];
 const part=(n:number,title:string,children:React.ReactNode)=><><div className={cx.gap10}/><Card icon={FileText} title={n+" · "+title} id={"inf-"+n}>{children}</Card></>;
 const f=(id:string,label:string,area?:boolean)=><Field id={id} label={label}>{area?<textarea id={id} className={cx.in} disabled aria-describedby="inf-why"/>:<input id={id} className={cx.in} disabled aria-describedby="inf-why"/>}</Field>;
 return <>
  <header className={cx.head}><Btn icon={ArrowLeft} onClick={onBack}>{t.back}</Btn><span className={cx.headTile} aria-hidden="true"><Ic icon={OctagonAlert}/></span>
   <div className={cx.headText}><h1>{t.formTitle}</h1></div><span className={cx.headActs}><Btn icon={Save} why={t.noIncident}>{t.draft}</Btn></span></header>
  <p className={cx.note}>{t.intro}</p><span id="inf-why" className={cx.why}>{t.noIncident}</span>
  {part(1,t.p1,f("inf-kind",t.kind))}{part(2,t.p2,<div className={cx.grid2}>{f("inf-when",t.when)}{f("inf-place",t.place)}</div>)}
  {part(3,t.p3,f("inf-person",t.person))}{part(4,t.p4,f("inf-what",t.whatHappened,true))}{part(5,t.p5,f("inf-harm",t.p5))}{part(6,t.p6,f("inf-did",t.did,true))}
  <Acts><Btn primary icon={Send} why={t.noIncident}>{t.send}</Btn></Acts>
  <div className={cx.end}/>
 </>;
}
export default DoctorIncidents;

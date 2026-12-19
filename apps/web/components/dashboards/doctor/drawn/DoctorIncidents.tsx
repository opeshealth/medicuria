"use client";
/**
 * Incidents, exactly as drawn (2-doctor.html, menu "Incidents", 13 Dec 2026): Report incident, the four tiles (Open, Reported by me, With harm,
 * Missed tasks now), "Missed tasks, not yet dealt with" (Task, Patient, Given to, Late by, Action: Open task, Report), the tabs Open / Reported by
 * me / Closed with the reports list and detail, and "Report an incident" (the six numbered parts, Save draft, Send report).
 *
 * Reads and commands: the patient-safety incidents service (M10 gate, contract medicuria-incidents-v1.json) through
 * /api/incidents/proxy/reports — the same client the nurse page uses (lib/nursing/incidents). The drawn form's six parts map to the
 * contract fields: kind→category, when→occurredAt, where→place, who→patientRef (text), what happened→description, harm→severity,
 * done straight away→immediateAction. One command id per report intent, kept while the answer is unknown. "Save draft" has no service
 * (reports are append-only sends): drawn, disabled, with the reason.
 * The missed-tasks card still reads the doctor's tasks (M10 /api/nursing/proxy/my-tasks); Report there pre-fills the form.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {ArrowLeft,ClipboardList,Clock,Eye,FileText,FolderOpen,Hash,LayoutDashboard,MapPin,MousePointerClick,OctagonAlert,Save,Send,Shapes,Stethoscope,TriangleAlert,User,AlarmClock,Check,X,ListOrdered,Plus} from "lucide-react";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {useJsonRead} from "../DrawnMore";
import {INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,incidentsCall,listIncidents,type IncidentRow,type IncidentScope} from "../../../../lib/nursing/incidents";
import {uuidV4} from "../../../../lib/uuid";
import {documentError,storeDocument} from "../../../../lib/document-store/client";
import {StoredDocuments} from "../../../document-store/StoredDocuments";
import {stateLabel} from "../../../../lib/clinical/server-message";
import {showTime} from "../../../../lib/facility-profile";
import {Acts,Btn,Card,Detail,Drawer,Field,Head,Ic,ListBar,Page,Panel,PatientWho,Pill,Table,Tabs,Tiles,Unread,cx,fill,matches,useLang,type Lang} from "./Kit";

type Task={id:string;patientId:string;title:string;assignedTo:string;overdueSeconds:number};
{}const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const s=(v:unknown)=>typeof v==="string"?v:"";
function pTasks(body:unknown):Task[]|null{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;if(!Array.isArray(v))return null;
 return (v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>x.overdue===true&&!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(s(x.status).toUpperCase()))
  .map(x=>({id:s(x.taskId),patientId:s(x.patientId).toLowerCase(),title:s(x.description)||s(x.categoryDisplay),assignedTo:s(x.assignedTo),overdueSeconds:Number(x.overdueSeconds)||0}));}
type Tab="open"|"mine"|"closed";
const TEXT={
 en:{title:"Incidents",line:"Report anything that harmed or could have harmed a patient or staff. Reporting is for learning, not blame.",report:"Report incident",tiles:"Incidents",open:"Open",mine:"Reported by me",
  harm:"With harm",missedNow:"Missed tasks now",missed:"Missed tasks, not yet dealt with",task:"Task",patient:"Patient",givenTo:"Given to",lateBy:"Late by",action:"Action",openTask:"Open task",reportShort:"Report",
  tabs:"Incident lists",closed:"Closed",openReports:"Open reports",mineReports:"Reports by me",closedReports:"Closed reports",number:"Number",what:"What",whereWhen:"Where and when",harmCol:"Harm",review:"Review",
  noIncident:"Incident reports could not be read. This does not mean there are none.",tasksWhat:"your tasks",me:"Me",someone:"Someone",late:"{h} h {m} min",lateM:"{m} min",none:"No report in this list.",
  formTitle:"Report an incident",back:"Back",allIncidents:"All incidents",harmIs:"Harm: ",missedTask:"Task or care that was missed",draft:"Save draft",intro:"If someone is in danger, give care first. Write facts, not blame. Fields marked * are required.",
  p1:"What kind of incident",kind:"Kind *",p2:"When and where",when:"Date and time it happened *",place:"Place *",p3:"Who was affected",person:"Person affected",personPh:"Name or reference, if known",
  p4:"What happened",whatHappened:"What happened *",p5:"Harm",harmLabel:"Harm *",p6:"Action taken and who was told",did:"What you did straight away *",send:"Send report",harmDesc:{NO_HARM:"Nothing happened to the person",MINOR:"Small injury, simple care",MODERATE:"Needed treatment or longer stay",SEVERE:"Lasting or serious injury",DEATH:"The person died"},injury:"Injury or effect",order:"Order of events",timeW:"Time",thenW:"What happened then",addLine:"Add a line",p7:"Why do you think it happened",factors:["Heavy workload","Not enough staff","Poor communication or handover","Unclear instructions","Missing supply or equipment","Lighting, floor or space","Training needed","Patient condition","System or computer problem"],yourView:"Your view (optional)",prevent:"How could it be prevented? (optional)",p8:"Attachments and sending",photos:"Photos or documents",noStore:"Chosen files are stored on the hospital backup store once the report is sent.",storedN:"{n} file(s) stored on the hospital backup store.",storeFailed:"The report was sent, but a file could not be stored: ",facts:"These are the facts as I know them *",eFacts:"Tick that these are the facts as you know them",eDid:"Write what you did straight away",sending:"Sending…",
  eKind:"Choose what kind of incident",eWhen:"Enter when it happened",ePlace:"Enter where it happened",eWhat:"Write what happened (at least 10 characters)",eHarm:"Choose the harm",
  sent:"Report sent. Thank you — reporting is for learning, not blame.",failed:"The report could not be sent. Try again: nothing is sent twice.",noDraft:"Drafts are not kept: a report is sent once, as recorded.",
  dTitle:"Incident report",timeline:"Timeline",harmWord:"Harm",kindWord:"Kind",stateWord:"State",reportedAt:"Reported",occurredAt:"Happened",placeWord:"Place",whoWord:"Person affected",didWord:"Done straight away",whyWord:"Why it happened",close:"Close"},
 fr:{title:"Incidents",line:"Signalez tout ce qui a nui ou aurait pu nuire à un patient ou au personnel. Signaler sert à apprendre, pas à blâmer.",report:"Signaler un incident",tiles:"Incidents",open:"Ouverts",mine:"Signalés par moi",
  harm:"Avec dommage",missedNow:"Tâches manquées maintenant",missed:"Tâches manquées, pas encore traitées",task:"Tâche",patient:"Patient",givenTo:"Confiée à",lateBy:"Retard",action:"Action",openTask:"Ouvrir la tâche",reportShort:"Signaler",
  tabs:"Listes d’incidents",closed:"Clos",openReports:"Signalements ouverts",mineReports:"Mes signalements",closedReports:"Signalements clos",number:"Numéro",what:"Quoi",whereWhen:"Où et quand",harmCol:"Dommage",review:"Revue",
  noIncident:"Les signalements n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a aucun.",tasksWhat:"vos tâches",me:"Moi",someone:"Quelqu’un",late:"{h} h {m} min",lateM:"{m} min",none:"Aucun signalement dans cette liste.",
  formTitle:"Signaler un incident",back:"Retour",allIncidents:"Tous les incidents",harmIs:"Dommage : ",missedTask:"Tâche ou soin manqué",draft:"Garder le brouillon",intro:"Si quelqu’un est en danger, soignez d’abord. Écrivez des faits, pas des reproches. Les champs marqués * sont obligatoires.",
  p1:"Type d’incident",kind:"Type *",p2:"Quand et où",when:"Date et heure des faits *",place:"Lieu *",p3:"Qui a été touché",person:"Personne touchée",personPh:"Nom ou référence, si connu",
  p4:"Ce qui s’est passé",whatHappened:"Ce qui s’est passé *",p5:"Dommage",harmLabel:"Dommage *",p6:"Mesures prises et personnes prévenues",did:"Ce que vous avez fait tout de suite *",send:"Envoyer le signalement",harmDesc:{NO_HARM:"Rien n’est arrivé à la personne",MINOR:"Petite blessure, soins simples",MODERATE:"A nécessité un traitement ou un séjour plus long",SEVERE:"Blessure durable ou grave",DEATH:"La personne est décédée"},injury:"Blessure ou effet",order:"Ordre des événements",timeW:"Heure",thenW:"Ce qui s’est passé ensuite",addLine:"Ajouter une ligne",p7:"Pourquoi pensez-vous que c’est arrivé",factors:["Charge de travail élevée","Pas assez de personnel","Mauvaise communication ou transmission","Consignes peu claires","Fourniture ou équipement manquant","Éclairage, sol ou espace","Formation nécessaire","État du patient","Problème de système ou d’ordinateur"],yourView:"Votre avis (facultatif)",prevent:"Comment l’éviter ? (facultatif)",p8:"Pièces jointes et envoi",photos:"Photos ou documents",noStore:"Les fichiers choisis sont conservés sur le stockage de sauvegarde de l’hôpital une fois le signalement envoyé.",storedN:"{n} fichier(s) conservé(s) sur le stockage de sauvegarde de l’hôpital.",storeFailed:"Le signalement est envoyé, mais un fichier n’a pas pu être conservé : ",facts:"Ce sont les faits tels que je les connais *",eFacts:"Cochez que ce sont les faits tels que vous les connaissez",eDid:"Écrivez ce que vous avez fait tout de suite",sending:"Envoi…",
  eKind:"Choisissez le type d’incident",eWhen:"Indiquez quand les faits se sont produits",ePlace:"Indiquez où les faits se sont produits",eWhat:"Écrivez ce qui s’est passé (10 caractères minimum)",eHarm:"Choisissez le dommage",
  sent:"Signalement envoyé. Merci — on déclare pour apprendre, pas pour blâmer.",failed:"Le signalement n’a pas pu être envoyé. Réessayez : rien n’est envoyé deux fois.",noDraft:"Aucun brouillon n’est gardé : un signalement est envoyé une fois, tel quel.",
  dTitle:"Rapport d’incident",timeline:"Chronologie",harmWord:"Dommage",kindWord:"Type",stateWord:"État",reportedAt:"Signalé le",occurredAt:"Faits le",placeWord:"Lieu",whoWord:"Personne touchée",didWord:"Mesures immédiates",whyWord:"Pourquoi c'est arrivé",close:"Fermer"},
} as const;
const lateWords=(sec:number,t:(typeof TEXT)[Lang])=>{const m=Math.floor(sec/60),h=Math.floor(m/60);return h?fill(t.late,{h,m:m%60}):fill(t.lateM,{m});};
const word=(code:string,list:readonly {code:string;en:string;fr:string}[],lang:Lang)=>{const f=list.find(c=>c.code===code);return f?(lang==="fr"?f.fr:f.en):code;};

function useReports(scope:IncidentScope,tick:number){
 const [state,setState]=useState<{phase:"reading"|"ready"|"failed";rows:IncidentRow[]}>({phase:"reading",rows:[]});
 useEffect(()=>{let live=true;setState(p=>({...p,phase:"reading"}));
  void listIncidents(scope).then(r=>{if(!live)return;setState({phase:r.failed||!r.rows?"failed":"ready",rows:r.rows??[]});});
  return()=>{live=false;};},[scope,tick]);
 return state;
}

export function DoctorIncidents({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const read=useJsonRead<Task[]>("/api/nursing/proxy/my-tasks?limit=100",pTasks);
 const missed=read.data??[];
 const who=usePatientIdentities(missed.map(x=>x.patientId).filter(x=>UUID.test(x)));
 const staff=useStaffDirectory();
 const [tab,setTab]=useState<Tab>("open"),[q,setQ]=useState(""),[form,setForm]=useState(false),[tick,setTick]=useState(0);
 const [preset,setPreset]=useState<{category?:string;text?:string}|null>(null);
 const [selected,setSelected]=useState<IncidentRow|null>(null);
 const open=useReports("open",tick),mine=useReports("mine",tick),closed=useReports("closed",tick);
 const current=tab==="open"?open:tab==="mine"?mine:closed;
 const repWho=usePatientIdentities(current.rows.map(r=>r.patientId).filter((x):x is string=>!!x&&UUID.test(x)));
 const shown=missed.filter(x=>matches(q,x.title,who[x.patientId]?.name));
 const harmCount=open.phase==="ready"?open.rows.filter(r=>r.severity&&r.severity!=="NO_HARM").length:null;
 const openForm=(p?:{category?:string;text?:string})=>{setPreset(p??null);setForm(true);};
 if(form)return <Page data-drawn-doctor="incident-report"><IncidentForm lang={lang} preset={preset} onBack={()=>setForm(false)} onSent={()=>{setForm(false);setTick(n=>n+1);}}/></Page>;
 const titles:Record<Tab,string>={open:t.openReports,mine:t.mineReports,closed:t.closedReports};
 return <Page data-drawn-doctor="incidents">
  <Head icon={LayoutDashboard} title={t.title} line={t.line} id="in-title" actions={<Btn primary icon={OctagonAlert} onClick={()=>openForm()}>{t.report}</Btn>}/>
  <Tiles label={t.tiles} items={[{key:"open",icon:FolderOpen,label:t.open,value:open.phase==="ready"?open.rows.length:null,why:open.phase==="ready"?undefined:t.noIncident},{key:"mine",icon:User,label:t.mine,value:mine.phase==="ready"?mine.rows.length:null,why:mine.phase==="ready"?undefined:t.noIncident},
   {key:"harm",icon:TriangleAlert,label:t.harm,value:harmCount,why:harmCount===null?t.noIncident:undefined},{key:"missed",icon:AlarmClock,label:t.missedNow,value:read.phase==="ready"?missed.length:null,why:t.tasksWhat}]}/>
  <Card icon={AlarmClock} title={t.missed} id="in-missed">
   <ListBar q={q} onQ={setQ} shown={shown.length} total={missed.length} lang={lang}/>
   <Unread phase={read.phase} lang={lang} what={t.tasksWhat}/>
   {read.phase==="ready"&&<Table lang={lang} caption={t.missed} empty={shown.length===0} cols={[{icon:ClipboardList,label:t.task},{icon:User,label:t.patient},{icon:Send,label:t.givenTo},{icon:Clock,label:t.lateBy},{icon:MousePointerClick,label:t.action}]}>
    {shown.map(x=><tr key={x.id}><td><b className={cx.n}>{x.title||"—"}</b></td><td><PatientWho who={who[x.patientId]} lang={lang}/></td>
     <td>{staff.find(x.assignedTo)?.displayName??t.someone}</td><td><Pill tone="urg">{lateWords(x.overdueSeconds,t)}</Pill></td>
     <td><span data-row-actions=""><Btn primary icon={Eye} href={screenPath("M10-S03")}>{t.openTask}</Btn><Btn icon={OctagonAlert} onClick={()=>openForm({category:"MISSED_OR_DELAYED_CARE",text:x.title})}>{t.reportShort}</Btn></span></td></tr>)}
   </Table>}
  </Card>
  <Tabs idPrefix="in" label={t.tabs} active={tab} onChange={setTab} tabs={[{key:"open",label:t.open,icon:LayoutDashboard,count:open.phase==="ready"?open.rows.length:null},{key:"mine",label:t.mine,icon:FileText,count:mine.phase==="ready"?mine.rows.length:null},{key:"closed",label:t.closed,icon:LayoutDashboard,count:closed.phase==="ready"?closed.rows.length:null}]}/>
  <Panel idPrefix="in" active={tab}>
   <Card icon={Stethoscope} title={titles[tab]} id="in-list">
    <Unread phase={current.phase==="failed"?"failed":current.phase} lang={lang} what={t.noIncident}/>
    {current.phase==="ready"&&<Table lang={lang} caption={titles[tab]} empty={current.rows.length===0} cols={[{icon:Hash,label:t.number},{icon:Shapes,label:t.what},{icon:User,label:t.patient},{icon:MapPin,label:t.whereWhen},{icon:Stethoscope,label:t.harmCol},{icon:ClipboardList,label:t.review},{icon:MousePointerClick,label:t.action}]}>
     {current.rows.map(r=><tr key={r.id}>
      <td>{r.id.slice(0,8)}…</td>
      <td><b className={cx.n}>{word(r.category,INCIDENT_CATEGORIES,lang)}</b><small>{r.description}</small></td>
      <td>{r.patientId&&UUID.test(r.patientId)?<PatientWho who={repWho[r.patientId.toLowerCase()]} lang={lang}/>:"—"}</td>
      <td>{r.createdAt?showTime(r.createdAt):"—"}</td>
      <td>{word(r.severity,INCIDENT_SEVERITIES,lang)}</td>
      <td><Pill tone={r.status==="REPORTED"?"warn":"ok"}>{stateLabel(r.status,lang)}</Pill></td>
      <td><span data-row-actions=""><Btn primary icon={Eye} onClick={()=>setSelected(r)}>{t.openTask}</Btn></span></td></tr>)}
    </Table>}
    {current.phase==="ready"&&current.rows.length===0&&<p className={cx.empty}>{t.none}</p>}
   </Card>
  </Panel>
  <div className={cx.end}/>
  {selected&&<Drawer title={t.dTitle} onClose={()=>setSelected(null)} lang={lang}>
   <Detail lang={lang} rows={[
    [t.kindWord,word(selected.category,INCIDENT_CATEGORIES,lang)],
    [t.harmWord,<Pill key="h" tone={selected.severity==="NO_HARM"?"ok":"warn"}>{t.harmIs+word(selected.severity,INCIDENT_SEVERITIES,lang)}</Pill>],
    [t.stateWord,stateLabel(selected.status,lang)],
    [t.reportedAt,selected.createdAt?showTime(selected.createdAt):"—"],
    [t.patient,selected.patientId&&UUID.test(selected.patientId)?<PatientWho who={repWho[selected.patientId.toLowerCase()]} lang={lang}/>:"—"],
   ]}/>
   <div className={cx.gap10}/><h3 className={cx.chartTitle}><Ic icon={FileText}/>{t.what}</h3><p>{selected.description||"—"}</p>
   {(selected.place||selected.occurredAt||selected.immediateAction)&&<><div className={cx.gap10}/><Detail lang={lang} rows={[
    ...(selected.occurredAt?[[t.occurredAt,showTime(selected.occurredAt)] as [string,string]]:[]),
    ...(selected.place?[[t.placeWord,selected.place] as [string,string]]:[]),
    ...(selected.immediateAction?[[t.didWord,selected.immediateAction] as [string,string]]:[]),...(selected.whyItHappened?[[t.whyWord,selected.whyItHappened] as [string,string]]:[]),
   ]}/></>}
   <div className={cx.gap10}/><h3 className={cx.chartTitle}><Ic icon={Clock}/>{t.timeline}</h3>
   <ol className={cx.lines}><li className={cx.line}><b>{selected.createdAt?showTime(selected.createdAt,{part:"time"}):"—"}</b><span>{stateLabel(selected.status,lang)}</span></li></ol>
   <div className={cx.gap10}/><h3 className={cx.chartTitle}><Ic icon={FolderOpen}/>{t.photos}</h3>
   <StoredDocuments owner="incident" subject={selected.id} lang={lang} label={t.photos} accept="image/*,application/pdf"/>
   <Acts><Btn icon={ArrowLeft} onClick={()=>setSelected(null)}>{t.allIncidents}</Btn></Acts>
  </Drawer>}
 </Page>;
}

/** "Report an incident": the drawn six-part form, sent to the incidents service (append-only; one command id per intent). */
function IncidentForm({lang,onBack,onSent,preset}:{lang:Lang;onBack:()=>void;onSent:()=>void;preset?:{category?:string;text?:string}|null}){
 const t=TEXT[lang];
 const [kind,setKind]=useState(preset?.category??""),[when,setWhen]=useState(""),[place,setPlace]=useState(""),[person,setPerson]=useState("");
 const [what,setWhat]=useState(preset?.text??""),[harm,setHarm]=useState(""),[did,setDid]=useState(""),[why,setWhy]=useState(""),[missedTask,setMissedTask]=useState("");
 const [injury,setInjury]=useState(""),[factors,setFactors]=useState<number[]>([]),[prevent,setPrevent]=useState(""),[events,setEvents]=useState<{t:string;w:string}[]>([{t:"",w:""},{t:"",w:""}]),[facts,setFacts]=useState(false);
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(""),[bad,setBad]=useState("");
 const [files,setFiles]=useState<File[]>([]);
 const intent=useRef<{key:string;id:string}|null>(null);
 const part=(n:number,title:string,children:React.ReactNode)=><><div className={cx.gap10}/><Card icon={FileText} title={n+" · "+title} id={"inf-"+n}>{children}</Card></>;
 const send=async()=>{
  if(kind&&!INCIDENT_CATEGORIES.some(c=>c.code===kind)){setBad("kind");setMsg(t.eKind);return;}
  if(!kind){setBad("kind");setMsg(t.eKind);document.getElementById("inf-kind")?.focus();return;}
  if(!when){setBad("when");setMsg(t.eWhen);document.getElementById("inf-when")?.focus();return;}
  if(!place.trim()){setBad("place");setMsg(t.ePlace);document.getElementById("inf-place")?.focus();return;}
  if(what.trim().length<10){setBad("what");setMsg(t.eWhat);document.getElementById("inf-what")?.focus();return;}
  if(!harm||!INCIDENT_SEVERITIES.some(c=>c.code===harm)){setBad("harm");setMsg(t.eHarm);document.getElementById("inf-harm")?.focus();return;}
  if(!did.trim()){setBad("did");setMsg(t.eDid);document.getElementById("inf-did")?.focus();return;}
  if(!facts){setBad("facts");setMsg(t.eFacts);document.getElementById("inf-facts")?.focus();return;}
  const occurredAt=new Date(when).toISOString();
  // The service has no field for the order of events, injury, factors or prevention: they are folded into the description (English labels, as recorded).
  const T=TEXT.en,ev=events.filter(e=>e.w.trim()).map(e=>(e.t?e.t+" ":"")+e.w.trim());
  const text=(kind==="MISSED_OR_DELAYED_CARE"&&missedTask.trim()?t.missedTask+": "+missedTask.trim()+"\n":"")+what.trim()
   +(ev.length?"\n"+T.order+": "+ev.join("; "):"")+(injury.trim()?"\n"+T.injury+": "+injury.trim():"")
   +(factors.length?"\n"+T.p7+": "+factors.map(i=>T.factors[i]).join(", "):"")+(prevent.trim()?"\n"+T.prevent.replace(" (optional)","")+" "+prevent.trim():"");
  const body:Record<string,unknown>={category:kind,severity:harm,description:text.slice(0,2000),place:place.trim().slice(0,120),occurredAt,
   ...(did.trim()?{immediateAction:did.trim().slice(0,1000)}:{}),...(why.trim()?{whyItHappened:why.trim().slice(0,1000)}:{}),...(person.trim()?{patientRef:person.trim().slice(0,160)}:{})};
  const key=JSON.stringify(body);
  if(!intent.current||intent.current.key!==key)intent.current={key,id:uuidV4()};
  setBusy(true);setMsg("");
  try{
   const r=await incidentsCall("POST","reports",{commandId:intent.current.id,...body});
   if(r.ok){
    intent.current=null;
    // Photos or documents go to the document store (operations V1140) under the new report's id.
    const sid=String((r.data as Record<string,unknown>).id??(r.data as Record<string,unknown>).reportId??"");
    let stored=0,fail="";
    for(const f of files){const s=await storeDocument("incident",sid,f);if(s.ok)stored++;else if(!fail)fail=documentError(s.code,lang);}
    setFiles([]);
    setMsg(t.sent+(stored?" "+t.storedN.replace("{n}",String(stored)):"")+(fail?" "+t.storeFailed+fail:""));
    onSent();}
   else{if(r.status>0&&r.status<500)intent.current=null;setMsg(t.failed);}
  }finally{setBusy(false);}
 };
 return <>
  <header className={cx.head}><Btn icon={ArrowLeft} onClick={onBack}>{t.back}</Btn><span className={cx.headTile} aria-hidden="true"><Ic icon={OctagonAlert}/></span>
   <div className={cx.headText}><h1>{t.formTitle}</h1></div><span className={cx.headActs}><Btn icon={Save} why={t.noDraft}>{t.draft}</Btn></span></header>
  <p className={cx.note}>{t.intro}</p>
  {part(1,t.p1,<Field id="inf-kind" label={t.kind}><select id="inf-kind" className={cx.in} value={kind} onChange={e=>setKind(e.target.value)} aria-invalid={bad==="kind"||undefined} aria-required="true">
   <option value="">{t.kind}</option>{INCIDENT_CATEGORIES.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select></Field>,
   )}
  {kind==="MISSED_OR_DELAYED_CARE"&&<Field id="inf-missed" label={t.missedTask}><input id="inf-missed" className={cx.in} maxLength={300} value={missedTask} onChange={e=>setMissedTask(e.target.value)}/></Field>}
  {part(2,t.p2,<div className={cx.grid2}>
   <Field id="inf-when" label={t.when}><input id="inf-when" type="datetime-local" className={cx.in} value={when} onChange={e=>setWhen(e.target.value)} aria-invalid={bad==="when"||undefined} aria-required="true"/></Field>
   <Field id="inf-place" label={t.place}><input id="inf-place" className={cx.in} maxLength={200} value={place} onChange={e=>setPlace(e.target.value)} aria-invalid={bad==="place"||undefined} aria-required="true"/></Field></div>)}
  {part(3,t.p3,<Field id="inf-person" label={t.person}><input id="inf-person" className={cx.in} maxLength={160} placeholder={t.personPh} value={person} onChange={e=>setPerson(e.target.value)}/></Field>)}
  {part(4,t.p4,<><Field id="inf-what" label={t.whatHappened}><textarea id="inf-what" className={cx.in} maxLength={2000} value={what} onChange={e=>setWhat(e.target.value)} aria-invalid={bad==="what"||undefined} aria-required="true"/></Field>
   <b className={cx.n}><Ic icon={ListOrdered}/> {t.order}</b>
   {events.map((ev,i)=><div key={i} className={cx.grid2}><input type="time" className={cx.in} aria-label={t.timeW} value={ev.t} onChange={e=>setEvents(a=>a.map((x,j)=>j===i?{...x,t:e.target.value}:x))}/>
    <input className={cx.in} maxLength={200} aria-label={t.thenW} placeholder={t.thenW} value={ev.w} onChange={e=>setEvents(a=>a.map((x,j)=>j===i?{...x,w:e.target.value}:x))}/></div>)}
   <Btn icon={Plus} onClick={()=>setEvents(a=>a.length<20?[...a,{t:"",w:""}]:a)}>{t.addLine}</Btn></>)}
  {part(5,t.p5,<><fieldset id="inf-harm" tabIndex={-1} className={cx.grid2} aria-invalid={bad==="harm"||undefined} aria-required="true"><legend>{t.harmLabel}</legend>
   {INCIDENT_SEVERITIES.map(c=><label key={c.code} className={cx.in}><input type="radio" name="inf-harm" value={c.code} checked={harm===c.code} onChange={()=>setHarm(c.code)}/>{" "}
    <span><b>{lang==="fr"?c.fr:c.en}{(c.code==="SEVERE"||c.code==="DEATH")&&<> <Ic icon={TriangleAlert}/></>}</b><br/><small>{t.harmDesc[c.code]}</small></span></label>)}</fieldset>
   <div className={cx.gap10}/><Field id="inf-injury" label={t.injury}><textarea id="inf-injury" className={cx.in} maxLength={500} value={injury} onChange={e=>setInjury(e.target.value)}/></Field></>)}
  {part(6,t.p6,<><Field id="inf-did" label={t.did}><textarea id="inf-did" className={cx.in} maxLength={1000} value={did} onChange={e=>setDid(e.target.value)} aria-invalid={bad==="did"||undefined} aria-required="true"/></Field></>)}
  {part(7,t.p7,<><fieldset className={cx.grid2}><legend className="sr-only">{t.p7}</legend>{t.factors.map((f,i)=><label key={i}><input type="checkbox" checked={factors.includes(i)} onChange={e=>setFactors(a=>e.target.checked?[...a,i]:a.filter(x=>x!==i))}/> {f}</label>)}</fieldset>
   <div className={cx.gap10}/><Field id="inf-why" label={t.yourView}><textarea id="inf-why" className={cx.in} maxLength={1000} value={why} onChange={e=>setWhy(e.target.value)}/></Field>
   <div className={cx.gap10}/><Field id="inf-prev" label={t.prevent}><textarea id="inf-prev" className={cx.in} maxLength={500} value={prevent} onChange={e=>setPrevent(e.target.value)}/></Field></>)}
  {part(8,t.p8,<><Field id="inf-files" label={t.photos}><input id="inf-files" type="file" multiple accept="image/*,application/pdf" className={cx.in} disabled={busy} aria-describedby="inf-files-why" onChange={e=>setFiles(Array.from(e.target.files??[]).slice(0,10))} data-document-store="incident"/></Field><small id="inf-files-why">{t.noStore}</small>
   <div className={cx.gap10}/><label><input id="inf-facts" type="checkbox" checked={facts} onChange={e=>setFacts(e.target.checked)} aria-invalid={bad==="facts"||undefined} aria-required="true"/> {t.facts}</label></>)}
  {msg&&<p role={bad?"alert":"status"} className={cx.note}>{msg}</p>}
  <Acts><Btn icon={X} onClick={onBack}>{t.back}</Btn><Btn primary icon={busy?undefined:Check} busy={busy} onClick={()=>void send()}>{busy?t.sending:t.send}</Btn></Acts>
  <div className={cx.end}/>
 </>;
}
export default DoctorIncidents;

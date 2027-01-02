"use client";
/**
 * Incidents, exactly as drawn (2-doctor.html, menu "Incidents", 13 Dec 2026): Report incident, the four tiles (Open, Reported by me, With harm,
 * Missed tasks now), "Missed tasks, not yet dealt with" (Task, Patient, Given to, Late by, Action: Open task, Report), the tabs Open / Reported by
 * me / Closed with the reports list and detail, and "Report an incident" (the six numbered parts, Save draft, Send report).
 *
 * Reads and commands: the patient-safety incidents service (M10 gate, contract medicuria-incidents-v1.json) through
 * /api/incidents/proxy/reports — the same client the nurse page uses (lib/nursing/incidents). The drawn form's six parts map to the
 * contract fields: kind→category, when→occurredAt, where→place, who→patientRef (text), what happened→description, harm→severity,
 * done straight away→immediateAction, and the order of events, injury, factors, prevention and the rest each in its own field (V920). One command
 * id per report intent, kept while the answer is unknown. "Save draft" keeps the unfinished report on the server for its author only (route
 * drafts); while that service does not answer the button is disabled and says why.
 * The missed-tasks card still reads the doctor's tasks (M10 /api/nursing/proxy/my-tasks); Report there pre-fills the form.
 */
import {DateInput} from "../../../ui/DateInput";
import {useEffect,useRef,useState} from "react";
import {ArrowLeft,ClipboardList,Clock,Eye,FileText,FolderOpen,Hash,MapPin,MousePointerClick,OctagonAlert,Save,Send,Shapes,Stethoscope,TriangleAlert,User,AlarmClock,Check,X,ListOrdered,Plus,Printer,RefreshCw} from "lucide-react";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {mayRead} from "../../../../lib/app-shell/viewer-access";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {EncounterPicker,PatientPicker,patientLabel,usePatientIdentities} from "../../../shared-pickers/pickers";
import {printDocument} from "../../../print/PrintPreview";
import {readText} from "../../../print/print-page";
import {PrintRowsButton} from "../../../drawn-support/PrintRowsButton";
import {PrintShownButton} from "../../../drawn-support/PrintShownButton";
import {useJsonRead} from "../DrawnMore";
import {INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,incidentBody,incidentNo,incidentRefusal,incidentsCall,listIncidents,type IncidentRow} from "../../../../lib/nursing/incidents";
import {allReadings} from "../../../../lib/clinical/vitals-line.mjs";
import {uuidV4} from "../../../../lib/uuid";
import {answerLostText} from "../../../../lib/clinical/server-message";
import {mayBeSaved} from "../../../../lib/answer-lost";
import {documentError,storeDocument} from "../../../../lib/document-store/client";
import {StoredDocuments} from "../../../document-store/StoredDocuments";
import {showTime} from "../../../../lib/facility-profile";
import {Acts,Btn,Card,Detail,Field,Head,Ic,ListBar,Page,Panel,PatientWho,Pill,Steps,Table,Tabs,Tiles,Unread,cx,fill,matches,useLang,type Lang} from "./Kit";

type Task={id:string;patientId:string;title:string;assignedTo:string;overdueSeconds:number};
{}const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const s=(v:unknown)=>typeof v==="string"?v:"";
function pTasks(body:unknown):Task[]|null{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;if(!Array.isArray(v))return null;
 return (v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>x.overdue===true&&!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(s(x.status).toUpperCase()))
  .map(x=>({id:s(x.taskId),patientId:s(x.patientId).toLowerCase(),title:s(x.description)||s(x.categoryDisplay),assignedTo:s(x.assignedTo),overdueSeconds:Number(x.overdueSeconds)||0}));}
type Tab="open"|"mine"|"closed";
const TEXT={
 en:{title:"Incidents",line:"Report anything that harmed or could have harmed a patient or staff. Reporting is for learning, not blame.",report:"Report incident",tiles:"Incidents",open:"Open",mine:"Reported by me",
  harm:"With harm",missedNow:"Missed tasks now",missed:"Missed tasks, not yet dealt with",task:"Task",patient:"Patient",givenTo:"Given to",lateBy:"Late by",action:"Action",openTask:"Open",reportShort:"Report",
  tabs:"Incident lists",closed:"Closed",openReports:"Open reports",mineReports:"Reports by me",closedReports:"Closed reports",number:"Number",what:"What",whereWhen:"Where and when",harmCol:"Harm",review:"Review",
  noIncident:"Incident reports could not be read. This does not mean there are none.",tasksWhat:"your tasks",tryAgain:"Try again",me:"Me",someone:"Someone",late:"{h} h {m} min",lateM:"{m} min",none:"No report in this list.",
  formTitle:"Report an incident",back:"Back",allIncidents:"All incidents",harmIs:"Harm: ",missedTask:"Task or care that was missed",draft:"Save draft",intro:"If someone is in danger, give care first. Write facts, not blame. Fields marked * are required.",
  p1:"What kind of incident",kind:"Kind *",p2:"When and where",when:"Date and time it happened *",place:"Place *",p3:"Who was affected",person:"Person affected",personPh:"Name or reference, if known",
  p4:"What happened",whatHappened:"What happened *",p5:"Harm",harmLabel:"Harm *",p6:"Action taken and who was told",did:"What you did straight away *",send:"Send report",harmDesc:{NO_HARM:"Nothing happened to the person",MINOR:"Small injury, simple care",MODERATE:"Needed treatment or longer stay",SEVERE:"Lasting or serious injury",DEATH:"The person died"},injury:"Injury or effect",order:"Order of events",timeW:"Time",thenW:"What happened then",addLine:"Add a line",p7:"Why do you think it happened",factors:["Heavy workload","Not enough staff","Poor communication or handover","Unclear instructions","Missing supply or equipment","Lighting, floor or space","Training needed","Patient condition","System or computer problem"],yourView:"Your view (optional)",prevent:"How could it be prevented? (optional)",p8:"Attachments and sending",photos:"Photos or documents",noStore:"Chosen files are stored on the hospital backup store once the report is sent.",storedN:"{n} file(s) stored on the hospital backup store.",storeFailed:"The report was sent, but a file could not be stored: ",facts:"These are the facts as I know them *",eFacts:"Tick that these are the facts as you know them",eDid:"Write what you did straight away",sending:"Sending…",
  eKind:"Choose what kind of incident",eWhen:"Enter when it happened",ePlace:"Enter where it happened",eWhat:"Write what happened (at least 10 characters)",eHarm:"Choose the harm",
  sent:"Report sent. Thank you — reporting is for learning, not blame.",failed:"The report could not be sent. Try again: nothing is sent twice.",noDraft:"The draft store did not answer, so a draft cannot be kept now.",draftKept:"Draft kept. Only you can see it.",draftBack:"Your draft is back. Check it, then send it.",draftFailed:"The draft could not be kept. Try again.",draftOther:"This draft was changed in another window. Open the form again.",tooLong:"One answer is too long to store. Shorten it: ",
  st:["Reported","Under review","Actions agreed","Closed"],hidden:"Name hidden",notRecorded:"Not recorded",notReviewed:"Not yet reviewed.",vitals:"Vital signs after the event",vitalsFailed:"The vital signs could not be read.",seenBy:"Seen or examined by",witness:"Witnesses",told:"Who has been told",
  tolds:["Patient","Family","Nurse in charge","Head of department","Pharmacy","Maintenance"],hideName:"Hide my name from the report",visit:"Visit",factorsWord:"Contributing factors",preventWord:"How it could be prevented",reportedBy:"Reported by",addInfo:"Add information",add:"Add",added:"Added to the report.",addFailed:"Not added. Try again: nothing is added twice.",eAdd:"Write the information first",
  noAdditions:"Added information could not be read here.",youReported:"You reported it",youAdded:"You added",now:"Now",printReport:"Print report",whatHappenedCard:"What happened",actions:"Actions to stop it happening again",noActions:"No actions agreed yet.",noPatient:"No patient involved.",harmTold:"Harm and who was told",headReviews:"The head of department reviews, agrees actions and closes reports.",capped:"Only the newest {n} reports are shown.",
  dTitle:"Incident report",timeline:"Follow-up",harmWord:"Harm",kindWord:"Kind",stateWord:"State",reportedAt:"Reported",occurredAt:"Happened",placeWord:"Place",whoWord:"Person affected",didWord:"Done straight away",whyWord:"Why it happened",close:"Close"},
 fr:{title:"Incidents",line:"Signalez tout ce qui a nui ou aurait pu nuire. On signale pour apprendre, pas pour blâmer.",report:"Signaler un incident",tiles:"Incidents",open:"Ouverts",mine:"Signalés par moi",
  harm:"Avec préjudice",missedNow:"Tâches manquées",missed:"Tâches manquées non traitées",task:"Tâche",patient:"Patient",givenTo:"Confiée à",lateBy:"Retard",action:"Action",openTask:"Ouvrir",reportShort:"Signaler",
  tabs:"Listes d’incidents",closed:"Clôturé",openReports:"Rapports ouverts",mineReports:"Mes signalements",closedReports:"Rapports clos",number:"Numéro",what:"Quoi",whereWhen:"Où et quand",harmCol:"Préjudice",review:"Revue",
  noIncident:"Les signalements n’ont pas pu être lus. Cela ne veut pas dire qu’il n’y en a aucun.",tasksWhat:"vos tâches",tryAgain:"Réessayer",me:"Moi",someone:"Quelqu’un",late:"{h} h {m} min",lateM:"{m} min",none:"Aucun signalement dans cette liste.",
  formTitle:"Signaler un incident",back:"Retour",allIncidents:"Tous les incidents",harmIs:"Dommage : ",missedTask:"Tâche ou soin manqué",draft:"Enregistrer le brouillon",intro:"En cas de danger, soignez d’abord. Notez des faits, sans blâme. Les champs * sont obligatoires.",
  p1:"Quel type d’incident",kind:"Nature *",p2:"Quand et où",when:"Date et heure des faits *",place:"Lieu *",p3:"Personne concernée",person:"Personne touchée",personPh:"Nom ou référence, si connu",
  p4:"Ce qui s’est passé",whatHappened:"Ce qui s’est passé *",p5:"Préjudice",harmLabel:"Dommage *",p6:"Mesure prise et personnes informées",did:"Ce que vous avez fait immédiatement *",send:"Envoyer le rapport",harmDesc:{NO_HARM:"La personne n’a rien eu",MINOR:"Petite blessure, soins simples",MODERATE:"Traitement ou séjour prolongé nécessaire",SEVERE:"Blessure durable ou grave",DEATH:"La personne est décédée"},injury:"Blessure ou effet",order:"Ordre des faits",timeW:"Heure",thenW:"Ce qui s’est passé ensuite",addLine:"Ajouter une ligne",p7:"Pourquoi cela est-il arrivé selon vous",factors:["Charge de travail élevée","Pas assez de personnel","Mauvaise communication ou transmission","Consignes peu claires","Fourniture ou équipement manquant","Éclairage, sol ou espace","Formation nécessaire","État du patient","Problème de système ou d’ordinateur"],yourView:"Votre avis (facultatif)",prevent:"Comment l’éviter ? (facultatif)",p8:"Pièces jointes et envoi",photos:"Photos ou documents",noStore:"Les fichiers choisis sont conservés sur le stockage de sauvegarde de l’hôpital une fois le signalement envoyé.",storedN:"{n} fichier(s) conservé(s) sur le stockage de sauvegarde de l’hôpital.",storeFailed:"Le signalement est envoyé, mais un fichier n’a pas pu être conservé : ",facts:"Voici les faits tels que je les connais *",eFacts:"Cochez que ce sont les faits tels que vous les connaissez",eDid:"Écrivez ce que vous avez fait tout de suite",sending:"Envoi…",
  eKind:"Choisissez le type d’incident",eWhen:"Indiquez quand les faits se sont produits",ePlace:"Indiquez où les faits se sont produits",eWhat:"Écrivez ce qui s’est passé (10 caractères minimum)",eHarm:"Choisissez le dommage",
  sent:"Signalement envoyé. Merci — on déclare pour apprendre, pas pour blâmer.",failed:"Le signalement n’a pas pu être envoyé. Réessayez : rien n’est envoyé deux fois.",noDraft:"Le service des brouillons n’a pas répondu : un brouillon ne peut pas être gardé maintenant.",draftKept:"Brouillon gardé. Vous seul pouvez le voir.",draftBack:"Votre brouillon est de retour. Vérifiez-le, puis envoyez-le.",draftFailed:"Le brouillon n’a pas pu être gardé. Réessayez.",draftOther:"Ce brouillon a été modifié dans une autre fenêtre. Ouvrez de nouveau le formulaire.",tooLong:"Une réponse est trop longue. Raccourcissez-la : ",
  st:["Signalé","En cours de revue","Mesures convenues","Clôturé"],hidden:"Nom masqué",notRecorded:"Non consigné",notReviewed:"Pas encore examiné.",vitals:"Constantes après l’événement",vitalsFailed:"Les constantes n’ont pas pu être lues.",seenBy:"Vu ou examiné par",witness:"Témoins",told:"Personnes informées",
  tolds:["Patient","Famille","Infirmier responsable","Chef de service","Pharmacie","Maintenance"],hideName:"Masquer mon nom dans le rapport",visit:"Consultation ou séjour",factorsWord:"Facteurs contributifs",preventWord:"Comment l’éviter",reportedBy:"Signalé par",addInfo:"Ajouter une information",add:"Ajouter",added:"Ajouté au rapport.",addFailed:"Non ajouté. Réessayez : rien n’est ajouté deux fois.",eAdd:"Écrivez d’abord l’information",
  noAdditions:"Les informations ajoutées n’ont pas pu être lues ici.",youReported:"Vous l’avez signalé",youAdded:"Vous avez ajouté",now:"Maintenant",printReport:"Imprimer le rapport",whatHappenedCard:"Ce qui s’est passé",actions:"Mesures pour que cela ne se reproduise pas",noActions:"Aucune mesure convenue pour l’instant.",noPatient:"Aucun patient concerné.",harmTold:"Préjudice et personnes informées",headReviews:"Le chef de service examine, convient des mesures et clôt les rapports.",capped:"Seuls les {n} rapports les plus récents sont affichés.",
  dTitle:"Rapport d’incident",timeline:"Suivi",harmWord:"Préjudice",kindWord:"Nature",stateWord:"État",reportedAt:"Signalé le",occurredAt:"Faits le",placeWord:"Lieu",whoWord:"Personne touchée",didWord:"Fait immédiatement",whyWord:"Pourquoi c'est arrivé",close:"Fermer"},
} as const;
const lateWords=(sec:number,t:(typeof TEXT)[Lang])=>{const m=Math.floor(sec/60),h=Math.floor(m/60);return h?fill(t.late,{h,m:m%60}):fill(t.lateM,{m});};
const word=(code:string,list:readonly {code:string;en:string;fr:string}[],lang:Lang)=>{const f=list.find(c=>c.code===code);return f?(lang==="fr"?f.fr:f.en):code;};

/** Every report of the hospital this person may read, or their own. Someone without the right to the hospital's list (403) gets their own reports in
 *  the open and closed tabs too, and the page says so (ownOnly). The shared client splits the hospital list in "open" and "closed" by REPORTED
 *  only; both halves are read together here and split again on CLOSED, so a report under review stays open. */
function useReports(scope:"unit"|"mine",tick:number){
 const [state,setState]=useState<{phase:"reading"|"ready"|"failed";rows:IncidentRow[];ownOnly?:boolean}>({phase:"reading",rows:[]});
 useEffect(()=>{let live=true;setState(p=>({...p,phase:"reading"}));
  // Someone known to lack the right to the hospital's list is not made to ask for it: their own reports are read at once.
  const own=scope==="unit"&&!mayRead("hospitalIncidents");
  void Promise.all(scope==="mine"||own?[listIncidents("mine")]:[listIncidents("open"),listIncidents("closed")]).then(async first=>{
   // A refused hospital list can reach the page as 403 or, when the refusal carries no JSON body, as a failed read (503). Either way the
   // doctor's own reports (scope=mine) are read instead and the page says only their own are shown; a real outage then fails on "mine" too.
   const refused=scope==="unit"&&!own&&first.some(r=>r.status===403||r.failed),ownOnly=own||refused,all=refused?[await listIncidents("mine")]:first;if(!live)return;
   const failed=all.some(r=>r.failed||!r.rows),byId=new Map(all.flatMap(r=>r.rows??[]).map(r=>[r.id,r]));
   setState({phase:failed?"failed":"ready",ownOnly,rows:[...byId.values()].sort((x,y)=>(y.createdAt??"").localeCompare(x.createdAt??""))});});
  return()=>{live=false;};},[scope,tick]);
 return state;
}
type T=(typeof TEXT)[Lang];
/** The four drawn review steps. "Actions agreed" has no stored state of its own yet, so a report goes from Under review to Closed. */
const reviewSteps=(t:T)=>[{icon:Send,label:t.st[0]},{icon:Eye,label:t.st[1]},{icon:ListOrdered,label:t.st[2]},{icon:Check,label:t.st[3]}];
const reviewAt=(status:string)=>status==="CLOSED"?3:status==="ASSIGNED"?1:0;
function Review({status,t}:{status:string;t:T}){const at=reviewAt(status);return <Steps steps={reviewSteps(t)} reached={at} word={t.st[at]}/>;}
const harmTone=(sev:string)=>sev==="NO_HARM"?"ok" as const:sev==="MINOR"?"warn" as const:"urg" as const;
/** Several lines are stored as one line, joined with "; " (the service takes no line breaks); they are shown again as a list. */
const parts=(v:string|null)=>v?v.split("; ").map(x=>x.trim()).filter(Boolean):[];

type Reading={code:string;value:string;unit:string;at:string};
const VITALS=[["BP_SYSTOLIC","TA max","BP systolic"],["BP_DIASTOLIC","TA min","BP diastolic"],["HEART_RATE","Pouls","Pulse"],["BODY_TEMPERATURE","Température","Temperature"],["SPO2_ROOM_AIR","SpO₂ à l’air ambiant","SpO₂ on room air"],["SPO2_ON_OXYGEN","SpO₂ sous oxygène","SpO₂ on oxygen"],["SPO2","SpO₂","SpO₂"]] as const;
/** Oxygen is written on room air or on oxygen: the first of them after the event is shown, with its own words. */
const firstOxygen=(list:Reading[])=>{const oxygen=list.filter(x=>x.code.startsWith("SPO2")).sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));return list.filter(x=>!oxygen.includes(x)||x===oxygen[0]);};
/** The first reading of each vital sign measured after the event, from the record of the visit named on the report (the chart's own read). */
function VitalsAfter({row,lang}:{row:IncidentRow;lang:Lang}){
 const t=TEXT[lang],[state,setState]=useState<{phase:"reading"|"ready"|"failed";list:Reading[]}>({phase:"reading",list:[]});
 const patient=row.patientId,visit=row.encounterId,since=row.occurredAt??row.createdAt;
 useEffect(()=>{
  if(!patient||!visit||!since)return;
  const c=new AbortController(),from=Date.parse(since);
  const base="/api/clinical/longitudinal/"+encodeURIComponent(patient)+"/"+encodeURIComponent(visit);
  void Promise.all(VITALS.map(async([code]):Promise<Reading|null>=>{
   const rows=await allReadings(base,code,async a=>{const r=await fetch(a,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:c.signal});return r.ok?r.json():null;});
   if(!rows)throw new Error("vitals_unavailable");
   const after=rows.filter(o=>typeof o.value==="string"&&typeof o.measuredAt==="string"&&Date.parse(o.measuredAt)>=from&&!["CORRECTED","INVALIDATED","REJECTED"].includes(String(o.status)))
    .sort((x,y)=>Date.parse(String(x.measuredAt))-Date.parse(String(y.measuredAt)))[0];
   return after?{code,value:String(after.value),unit:typeof after.unit==="string"?after.unit:"",at:String(after.measuredAt)}:null;
  })).then(v=>{if(!c.signal.aborted)setState({phase:"ready",list:firstOxygen(v.filter((x):x is Reading=>x!==null))});}).catch(()=>{if(!c.signal.aborted)setState({phase:"failed",list:[]});});
  return()=>c.abort();
 },[patient,visit,since]);
 // What the reporter wrote comes first; the readings of the chart are added under it.
 return <>{row.vitalsAfter&&<div>{row.vitalsAfter}</div>}
  {patient&&visit&&(state.phase==="reading"?<div>…</div>:state.phase==="failed"?<div>{t.vitalsFailed}</div>
   :state.list.map(x=>{const w=VITALS.find(v=>v[0]===x.code)!;return <div key={x.code}>{lang==="fr"?w[1]:w[2]}: {x.value} {x.unit} ({showTime(x.at)})</div>;}))}
  {!row.vitalsAfter&&!(patient&&visit&&(state.phase!=="ready"||state.list.length>0))&&t.notRecorded}</>;
}

type Addition={id:string;text:string;at:string;byMe:boolean};
function pAdditions(body:unknown):Addition[]|null{
 const v=body&&typeof body==="object"?(body as {additions?:unknown}).additions:null;
 return Array.isArray(v)?(v as Record<string,unknown>[]).map(x=>({id:s(x.additionId),text:s(x.text),at:s(x.recordedAt),byMe:x.recordedByMe===true})).filter(x=>x.id):null;
}

/** One incident as a page, as drawn: Print report, the four steps, what happened, the order of events, why, the actions, the patient with the
 *  vital signs after the event, the harm and who was told, the attachments and the follow-up with "Add information" (append-only). */
function IncidentPage({row,lang,onBack}:{row:IncidentRow;lang:Lang;onBack:()=>void}){
 const t=TEXT[lang],staff=useStaffDirectory();
 const [tick,setTick]=useState(0),[text,setText]=useState(""),[busy,setBusy]=useState(false),[msg,setMsg]=useState("");
 const added=useJsonRead<Addition[]>("/api/incidents/proxy/"+row.id+"/additions",pAdditions,tick);
 const intent=useRef<{text:string;id:string}|null>(null);
 const pid=row.patientId&&UUID.test(row.patientId)?row.patientId.toLowerCase():null;
 const who=usePatientIdentities(pid?[pid]:[]);
 const kind=word(row.category,INCIDENT_CATEGORIES,lang),harm=word(row.severity,INCIDENT_SEVERITIES,lang),when=row.occurredAt??row.createdAt;
 const by=row.reportedByMe?t.me:row.hideReporter||!row.reportedById?t.hidden:staff.find(row.reportedById)?.displayName??t.someone;
 /** Adds a line to a report, which itself is not edited; the same text keeps its command id until a definite answer. */
 const add=async()=>{
  // one line: the service takes no line breaks
  const value=text.replace(/\s*[\r\n]+\s*/g,"; ").trim();
  if(!value){setMsg(t.eAdd);document.getElementById("in-add")?.focus();return;}
  if(!intent.current||intent.current.text!==value)intent.current={text:value,id:uuidV4()};
  setBusy(true);setMsg("");
  try{const r=await incidentsCall("POST",row.id+"/additions",{commandId:intent.current.id,text:value});
   if(r.ok){intent.current=null;setText("");setMsg(t.added);setTick(n=>n+1);}
   else{if(r.status>0&&r.status<500&&r.status!==401)intent.current=null;setMsg((!r.ok&&incidentRefusal(r.error,lang))||t.addFailed);}
  }finally{setBusy(false);}
 };
 /** The report as it is printed: every field, in the order of the form. */
 const facts=(vitals:string):[string,string][]=>[[t.kindWord,kind],[t.occurredAt,when?showTime(when):"—"],[t.placeWord,row.place||"—"],[t.patient,pid?patientLabel(who[pid],lang):row.affectedPerson||"—"],[t.harmWord,harm],
  [t.what,row.description],[t.didWord,row.immediateAction||"—"],[t.order,parts(row.sequenceOfEvents).join("; ")||"—"],[t.injury,row.injuryAfter||"—"],[t.vitals,vitals],
  [t.seenBy,row.examinedBy||"—"],[t.witness,row.witness||"—"],[t.told,row.whoWasTold||"—"],[t.factorsWord,row.contributingFactors||"—"],[t.whyWord,row.whyItHappened||"—"],[t.preventWord,row.prevention||"—"],
  [t.reportedBy,by],[t.stateWord,t.st[reviewAt(row.status)]],...(added.data??[]).map((x):[string,string]=>[t.addInfo+" "+showTime(x.at),x.text])];
 const print=()=>{
  // The vital signs after the event are read by their own part of the page: the paper takes the words shown there.
  const shown=document.querySelector("[data-vitals-after]"),vitals=(shown?readText(shown).trim().replace(/\s*\n\s*/g,"; "):row.vitalsAfter)||t.notRecorded;
  printDocument({kind:"document",title:t.dTitle,number:incidentNo(row),date:when?showTime(when):null,record:{kind:"INCIDENT_REPORT",ref:row.id,title:t.dTitle+" "+incidentNo(row)},signs:"standard",
   sections:[{type:"facts",columns:1,rows:facts(vitals)}]},lang);
 };
 return <Page data-drawn-doctor="incident">
  <Acts><Btn icon={ArrowLeft} onClick={onBack}>{t.allIncidents}</Btn><Btn icon={Printer} onClick={print}>{t.printReport}</Btn></Acts>
  <Card icon={OctagonAlert} title={incidentNo(row)+" · "+kind} id="in-one" actions={<Pill tone={harmTone(row.severity)}>{t.harmIs+harm}</Pill>}>
   <small>{[row.place,when?showTime(when):null,t.reportedBy.toLowerCase()+" "+by].filter(Boolean).join(" · ")}</small><div className={cx.gap10}/><Review status={row.status} t={t}/></Card>
  <div className={cx.gap10}/>
  <div className={cx.grid2}><div>
   <Card icon={FileText} title={t.whatHappenedCard} id="in-what"><p>{row.description||"—"}</p><b>{t.didWord}</b><p>{row.immediateAction||t.notRecorded}</p></Card><div className={cx.gap10}/>
   <Card icon={ListOrdered} title={t.order} id="in-order">{row.sequenceOfEvents?<ol className={cx.lines}>{parts(row.sequenceOfEvents).map((x,i)=>{const m=/^(\d\d:\d\d) (.*)$/.exec(x);return <li key={i} className={cx.line}><b>{m?m[1]:i+1}</b><span>{m?m[2]:x}</span></li>;})}</ol>:<p>{t.notRecorded}</p>}</Card><div className={cx.gap10}/>
   <Card icon={Shapes} title={t.whyWord} id="in-why">{row.contributingFactors&&<p>{parts(row.contributingFactors).map(f=><Pill key={f} tone="rou">{f}</Pill>)}</p>}<p>{row.whyItHappened||t.notReviewed}</p>{row.prevention&&<p><b>{t.preventWord}:</b> {row.prevention}</p>}</Card><div className={cx.gap10}/>
   <Card icon={ClipboardList} title={t.actions} id="in-actions"><p>{t.noActions}</p></Card>
  </div><div>
   <Card icon={User} title={t.patient} id="in-patient">{pid?<><PatientWho who={who[pid]} lang={lang}/><Detail lang={lang} rows={[[t.vitals,<div key="v" data-vitals-after=""><VitalsAfter row={row} lang={lang}/></div>]]}/></>
    :<><p>{row.affectedPerson||t.noPatient}</p>{row.vitalsAfter&&<p><b>{t.vitals}:</b> {row.vitalsAfter}</p>}</>}</Card><div className={cx.gap10}/>
   <Card icon={Stethoscope} title={t.harmTold} id="in-harm"><Detail lang={lang} rows={[[t.injury,row.injuryAfter||t.notRecorded],[t.seenBy,row.examinedBy||t.notRecorded],[t.witness,row.witness||t.notRecorded],[t.told,row.whoWasTold||t.notRecorded]]}/></Card><div className={cx.gap10}/>
   <Card icon={FolderOpen} title={t.photos} id="in-files"><StoredDocuments owner="incident" subject={row.id} lang={lang} label={t.photos} accept="image/*,application/pdf"/></Card><div className={cx.gap10}/>
   <Card icon={Clock} title={t.timeline} id="in-follow">
    <ol className={cx.lines}><li><b>{row.createdAt?showTime(row.createdAt):"—"}</b> <span>{row.reportedByMe?t.youReported:t.st[0]}</span></li>
     {(added.data??[]).map(x=><li key={x.id}><b>{showTime(x.at)}</b> <span>{x.byMe?t.youAdded:t.addInfo}: {x.text}</span></li>)}
     {row.status!=="REPORTED"&&<li><b>{t.now}</b> <span>{t.st[reviewAt(row.status)]}</span></li>}</ol>
    {added.phase!=="ready"&&added.phase!=="reading"&&<p className={cx.note}>{t.noAdditions}</p>}
    {added.phase==="ready"&&row.status!=="CLOSED"&&<><Field id="in-add" label={t.addInfo}><input id="in-add" className={cx.in} maxLength={1000} value={text} onChange={e=>setText(e.target.value)}/></Field>
     <Btn primary icon={Plus} busy={busy} onClick={()=>void add()}>{t.add}</Btn></>}
    {msg&&<p role="status">{msg}</p>}<p className={cx.note}>{t.headReviews}</p></Card>
  </div></div>
  <div className={cx.end}/>
 </Page>;
}

export function DoctorIncidents({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const [taskTry,setTaskTry]=useState(0);
 const read=useJsonRead<Task[]>("/api/nursing/proxy/my-tasks?limit=100",pTasks,taskTry);
 const missed=read.data??[];
 const who=usePatientIdentities(missed.map(x=>x.patientId).filter(x=>UUID.test(x)));
 const staff=useStaffDirectory();
 const [tab,setTab]=useState<Tab>("open"),[q,setQ]=useState(""),[form,setForm]=useState(false),[tick,setTick]=useState(0);
 const [preset,setPreset]=useState<{category?:string;text?:string}|null>(null);
 const [selected,setSelected]=useState<IncidentRow|null>(null);
 const unit=useReports("unit",tick),mine=useReports("mine",tick);
 const open={phase:unit.phase,rows:unit.rows.filter(r=>r.status!=="CLOSED")},closed={phase:unit.phase,rows:unit.rows.filter(r=>r.status==="CLOSED")};
 const current=tab==="open"?open:tab==="mine"?mine:closed;
 const repWho=usePatientIdentities(current.rows.map(r=>r.patientId).filter((x):x is string=>!!x&&UUID.test(x)));
 const shown=missed.filter(x=>matches(q,x.title,who[x.patientId]?.name));
 const harmCount=open.phase==="ready"?open.rows.filter(r=>r.severity&&r.severity!=="NO_HARM").length:null;
 const openForm=(p?:{category?:string;text?:string})=>{setPreset(p??null);setForm(true);};
 if(form)return <Page data-drawn-doctor="incident-report"><IncidentForm lang={lang} preset={preset} onBack={()=>setForm(false)} onSent={()=>{setForm(false);setTick(n=>n+1);}}/></Page>;
 if(selected)return <IncidentPage row={selected} lang={lang} onBack={()=>setSelected(null)}/>;
 const titles:Record<Tab,string>={open:t.openReports,mine:t.mineReports,closed:t.closedReports};
 return <Page data-drawn-doctor="incidents">
  <Head icon={OctagonAlert} title={t.title} line={t.line} id="in-title" actions={<><Btn primary icon={OctagonAlert} onClick={()=>openForm()}>{t.report}</Btn>
   <PrintRowsButton lang={lang} className={cx.sm} disabled={current.phase!=="ready"||!current.rows.length} make={()=>({title:titles[tab],cols:[t.number,t.what,t.patient,t.whereWhen,t.harmCol,t.review],
    warnings:[[50,100].includes((tab==="mine"?mine:unit).rows.length)&&fill(t.capped,{n:(tab==="mine"?mine:unit).rows.length}),unit.ownOnly&&tab!=="mine"&&(lang==="fr"?"Seuls vos propres signalements sont affichés.":"Only your own reports are shown.")],
    rows:current.rows.map(r=>[incidentNo(r),{text:word(r.category,INCIDENT_CATEGORIES,lang),strong:true,note:r.description},(r.patientId&&repWho[r.patientId.toLowerCase()]?.name)||"—",
     {text:r.place||"—",note:r.occurredAt?showTime(r.occurredAt):r.createdAt?showTime(r.createdAt):null},word(r.severity,INCIDENT_SEVERITIES,lang),t.st[reviewAt(r.status)]])})}/></>}/>
  <Tiles label={t.tiles} items={[{key:"open",icon:FolderOpen,label:t.open,value:open.phase==="ready"?open.rows.length:null,why:open.phase==="ready"?undefined:t.noIncident},{key:"mine",icon:User,label:t.mine,value:mine.phase==="ready"?mine.rows.length:null,why:mine.phase==="ready"?undefined:t.noIncident},
   {key:"harm",icon:TriangleAlert,label:t.harm,value:harmCount,why:harmCount===null?t.noIncident:undefined},{key:"missed",icon:AlarmClock,label:t.missedNow,value:read.phase==="ready"?missed.length:null,why:t.tasksWhat}]}/>
  <Card icon={AlarmClock} title={t.missed} id="in-missed" actions={<PrintShownButton lang={lang} title={t.missed} scope="section" className={cx.sm} filters={[q.trim()]}/>}>
   {read.phase==="ready"&&<ListBar q={q} onQ={setQ} shown={shown.length} total={missed.length} lang={lang}/>}
   <Unread phase={read.phase} lang={lang} what={t.tasksWhat}/>
   {(read.phase==="failed"||read.phase==="off")&&<Btn icon={RefreshCw} onClick={()=>setTaskTry(n=>n+1)}>{t.tryAgain}</Btn>}
   {read.phase==="ready"&&<Table lang={lang} caption={t.missed} empty={shown.length===0} cols={[{icon:ClipboardList,label:t.task},{icon:User,label:t.patient},{icon:Send,label:t.givenTo},{icon:Clock,label:t.lateBy},{icon:MousePointerClick,label:t.action}]}>
    {shown.map(x=><tr key={x.id}><td><b className={cx.n}>{x.title||"—"}</b></td><td><PatientWho who={who[x.patientId]} lang={lang}/></td>
     <td>{staff.find(x.assignedTo)?.displayName??t.someone}</td><td><Pill tone="urg">{lateWords(x.overdueSeconds,t)}</Pill></td>
     <td><span data-row-actions=""><Btn primary icon={Eye} href={screenPath("M10-S03")}>{t.openTask}</Btn><Btn icon={OctagonAlert} onClick={()=>openForm({category:"MISSED_OR_DELAYED_CARE",text:x.title})}>{t.reportShort}</Btn></span></td></tr>)}
   </Table>}
  </Card>
  <Tabs idPrefix="in" label={t.tabs} active={tab} onChange={setTab} tabs={[{key:"open",label:t.open,icon:FolderOpen,count:open.phase==="ready"?open.rows.length:null},{key:"mine",label:t.mine,icon:FileText,count:mine.phase==="ready"?mine.rows.length:null},{key:"closed",label:t.closed,icon:Check,count:closed.phase==="ready"?closed.rows.length:null}]}/>
  <Panel idPrefix="in" active={tab}>
   <Card icon={Stethoscope} title={titles[tab]} id="in-list">
    <Unread phase={current.phase==="failed"?"failed":current.phase} lang={lang} what={t.noIncident}/>
    {unit.ownOnly&&tab!=="mine"&&<p role="status" className={cx.note}>{lang==="fr"?"Seuls vos propres signalements sont affichés.":"Only your own reports are shown."}</p>}
    {current.phase==="ready"&&current.rows.length>0&&<Table lang={lang} caption={titles[tab]} cols={[{icon:Hash,label:t.number},{icon:Shapes,label:t.what},{icon:User,label:t.patient},{icon:MapPin,label:t.whereWhen},{icon:Stethoscope,label:t.harmCol},{icon:ClipboardList,label:t.review},{icon:MousePointerClick,label:t.action}]}>
     {current.rows.map(r=><tr key={r.id}>
      <td><b>{incidentNo(r)}</b></td>
      <td><b className={cx.n}>{word(r.category,INCIDENT_CATEGORIES,lang)}</b><small>{r.description}</small></td>
      <td>{r.patientId&&UUID.test(r.patientId)?<PatientWho who={repWho[r.patientId.toLowerCase()]} lang={lang}/>:"—"}</td>
      <td>{r.place||"—"}<small>{r.occurredAt?showTime(r.occurredAt):r.createdAt?showTime(r.createdAt):"—"}</small></td>
      <td><Pill tone={harmTone(r.severity)}>{word(r.severity,INCIDENT_SEVERITIES,lang)}</Pill></td>
      <td><Review status={r.status} t={t}/></td>
      <td><span data-row-actions=""><Btn primary icon={Eye} onClick={()=>setSelected(r)}>{lang==="fr"?"Ouvrir":"Open"}</Btn></span></td></tr>)}
    </Table>}
    {current.phase==="ready"&&current.rows.length===0&&<p className={cx.empty}>{t.none}</p>}
    {/* the service answers at most 50 or 100 reports: a full answer is said, never passed off as the whole list */}
    {(()=>{const n=(tab==="mine"?mine:unit).rows.length;return n===50||n===100?<p className={cx.note}>{fill(t.capped,{n})}</p>:null;})()}
   </Card>
  </Panel>
  <div className={cx.end}/>
 </Page>;
}

/** The unfinished report as the draft store keeps it: plain words only, at most 1,200 characters each. Chosen files are not part of a draft. */
type DraftContent=Record<string,string>;
type Draft={version:number;content:DraftContent|null};
function pDraft(body:unknown):Draft|null{
 if(!body||typeof body!=="object")return null;const b=body as {version?:unknown;content?:unknown};
 return typeof b.version==="number"?{version:b.version,content:b.content&&typeof b.content==="object"?Object.fromEntries(Object.entries(b.content).filter((e):e is [string,string]=>typeof e[1]==="string")):null}:null;
}
/** "Report an incident": the drawn form, sent to the incidents service (append-only; one command id per intent). */
function IncidentForm({lang,onBack,onSent,preset}:{lang:Lang;onBack:()=>void;onSent:()=>void;preset?:{category?:string;text?:string}|null}){
 const t=TEXT[lang];
 const [kind,setKind]=useState(preset?.category??""),[when,setWhen]=useState(""),[place,setPlace]=useState(""),[person,setPerson]=useState(""),[patient,setPatient]=useState(""),[visit,setVisit]=useState("");
 const [what,setWhat]=useState(preset?.text??""),[harm,setHarm]=useState(""),[did,setDid]=useState(""),[why,setWhy]=useState(""),[missedTask,setMissedTask]=useState("");
 const [injury,setInjury]=useState(""),[factors,setFactors]=useState<number[]>([]),[prevent,setPrevent]=useState(""),[events,setEvents]=useState<{t:string;w:string}[]>([{t:"",w:""},{t:"",w:""}]),[facts,setFacts]=useState(false);
 const [vitals,setVitals]=useState(""),[seenBy,setSeenBy]=useState(""),[witness,setWitness]=useState(""),[told,setTold]=useState<number[]>([]),[hideName,setHideName]=useState(false);
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(""),[bad,setBad]=useState("");
 const [files,setFiles]=useState<File[]>([]);
 const intent=useRef<{key:string;id:string}|null>(null);
 const draft=useJsonRead<Draft>("/api/incidents/proxy/drafts",pDraft),draftVersion=useRef(0),draftIntent=useRef<{key:string;id:string}|null>(null),restored=useRef(false);
 // The author's draft comes back once, into a form opened without a missed task and not yet written in.
 useEffect(()=>{
  if(!draft.data||restored.current)return;
  restored.current=true;draftVersion.current=draft.data.version;
  const c=draft.data.content;if(!c||preset?.category||preset?.text||kind||what)return;
  const g=(key:string)=>c[key]??"",nums=(key:string)=>g(key).split(",").filter(Boolean).map(Number).filter(Number.isInteger);
  setKind(g("kind"));setWhen(g("when"));setPlace(g("place"));setPerson(g("person"));setPatient(g("patient"));setVisit(g("visit"));setWhat(g("what"));setHarm(g("harm"));setDid(g("did"));setWhy(g("why"));setMissedTask(g("missedTask"));
  setInjury(g("injury"));setPrevent(g("prevent"));setVitals(g("vitals"));setSeenBy(g("seenBy"));setWitness(g("witness"));setFactors(nums("factors"));setTold(nums("told"));setHideName(g("hideName")==="yes");
  const lines=g("events").split("\n").filter(Boolean).map(x=>{const i=x.indexOf("|");return {t:x.slice(0,i),w:x.slice(i+1)};});if(lines.length)setEvents([...lines,{t:"",w:""}]);
  setMsg(t.draftBack);
 },[draft.data,preset,kind,what,t]);
 /** Keeps the unfinished report, or clears it with null. The version read is sent, so a draft changed elsewhere is not overwritten; the person is told
  * instead. */
 const saveDraft=async(content:DraftContent|null):Promise<boolean>=>{
  const key=JSON.stringify([draftVersion.current,content]);
  if(!draftIntent.current||draftIntent.current.key!==key)draftIntent.current={key,id:uuidV4()};
  const r=await incidentsCall("POST","drafts",{commandId:draftIntent.current.id,expectedVersion:draftVersion.current,content});
  if(r.ok){draftIntent.current=null;const v=(r.data as {version?:unknown}).version;if(typeof v==="number")draftVersion.current=v;return true;}
  if(r.status>0&&r.status<500&&r.status!==401)draftIntent.current=null;
  setMsg(r.error==="version_conflict"?t.draftOther:t.draftFailed);return false;
 };
 const keep=async()=>{
  if(busy)return;
  const all:DraftContent={kind,when,place,person,patient,visit,what,harm,did,why,missedTask,injury,prevent,vitals,seenBy,witness,factors:factors.join(","),told:told.join(","),hideName:hideName?"yes":"",
   events:events.filter(e=>e.t||e.w.trim()).map(e=>e.t+"|"+e.w.trim()).join("\n")};
  const content=Object.fromEntries(Object.entries(all).filter(([,v])=>v.trim()));
  // only the order of events can pass 1,200 characters; every other field is limited where it is typed
  if((content.events??"").length>1200){setBad("draft");setMsg(t.tooLong+t.order);return;}
  setBusy(true);setBad("");setMsg("");
  try{if(await saveDraft(Object.keys(content).length?content:null))setMsg(t.draftKept);}finally{setBusy(false);}
 };
 const part=(n:number,title:string,children:React.ReactNode)=><><div className={cx.gap10}/><Card icon={FileText} title={n+" · "+title} id={"inf-"+n}>{children}</Card></>;
 /** Files the incident report. The first missing field is named and gets the focus; nothing is sent until every required part is there. */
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
  // Each drawn part goes to its own field (V920). The service takes one line per field and at most 1,000 characters for the description:
  // line breaks become "; ", and a text that is too long is refused here in words, never cut without saying so.
  const one=(v:string)=>v.replace(/\s*[\r\n]+\s*/g,"; ").trim();
  const description=(kind==="MISSED_OR_DELAYED_CARE"&&missedTask.trim()?t.missedTask+": "+missedTask.trim()+". ":"")+one(what);
  const sequence=events.filter(e=>e.w.trim()).map(e=>(e.t?e.t+" ":"")+e.w.trim().replaceAll(";",",")).join("; ");
  const long=description.length>1000?t.whatHappened:sequence.length>1200?t.order:one(did).length>1000?t.did:one(why).length>1000?t.yourView:one(prevent).length>1000?t.prevent:"";
  if(long){setBad("long");setMsg(t.tooLong+long);return;}
  const built=incidentBody({category:kind,severity:harm,description,immediateAction:one(did),place:place.trim(),occurredAt,witness:witness.trim(),whyItHappened:one(why),hideReporter:hideName,
   encounterId:patient&&visit?visit:null,details:{affectedPerson:person,sequenceOfEvents:sequence,injuryAfter:injury,vitalsAfter:vitals,examinedBy:seenBy,whoWasTold:told.map(i=>t.tolds[i]).filter(Boolean).join("; "),
    contributingFactors:factors.map(i=>t.factors[i]).filter(Boolean).join("; "),prevention:prevent}},"");
  if(!built.ok){setBad(built.field);setMsg(built.field==="category"?t.eKind:built.field==="severity"?t.eHarm:t.eWhat);return;}
  const body:Record<string,unknown>={...built.body,...(patient?{patientId:patient}:{})};
  const key=JSON.stringify(body);
  if(!intent.current||intent.current.key!==key)intent.current={key,id:uuidV4()};
  setBusy(true);setMsg("");
  try{
   const r=await incidentsCall("POST","reports",{...body,commandId:intent.current.id});
   if(r.ok){
    intent.current=null;
    // Photos or documents go to the document store (operations V1140) under the new report's id.
    const sid=String((r.data as Record<string,unknown>).incidentId??"");
    // The sent report replaces the draft. A draft that could not be emptied only comes back next time; the report itself is recorded.
    if(draft.data&&draftVersion.current>0)await saveDraft(null);
    let stored=0,fail="";
    for(const f of files){const s=await storeDocument("incident",sid,f);if(s.ok)stored++;else if(!fail)fail=documentError(s.code,lang);}
    setFiles([]);
    setMsg(t.sent+(stored?" "+t.storedN.replace("{n}",String(stored)):"")+(fail?" "+t.storeFailed+fail:""));
    onSent();}
   else{if(r.status>0&&r.status<500&&r.status!==401)intent.current=null;setMsg((!r.ok&&incidentRefusal(r.error,lang))||(mayBeSaved({status:r.status,code:r.error})?answerLostText(lang):t.failed));} // a switched-off right says so
  }finally{setBusy(false);}
 };
 return <>
  <header className={cx.head}><Btn icon={ArrowLeft} onClick={onBack}>{t.back}</Btn><span className={cx.headTile} aria-hidden="true"><Ic icon={OctagonAlert}/></span>
   <div className={cx.headText}><h1>{t.formTitle}</h1></div><span className={cx.headActs}><Btn icon={Save} busy={busy} why={draft.phase==="ready"?null:t.noDraft} onClick={()=>void keep()}>{t.draft}</Btn></span></header>
  <p className={cx.note}>{t.intro}</p>
  {part(1,t.p1,<Field id="inf-kind" label={t.kind}><select id="inf-kind" className={cx.in} value={kind} onChange={e=>setKind(e.target.value)} aria-invalid={bad==="kind"||undefined} aria-describedby={bad==="kind"?"inf-said":undefined} aria-required="true">
   <option value="">{t.kind}</option>{INCIDENT_CATEGORIES.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select></Field>,
   )}
  {kind==="MISSED_OR_DELAYED_CARE"&&<Field id="inf-missed" label={t.missedTask}><input id="inf-missed" className={cx.in} maxLength={300} value={missedTask} onChange={e=>setMissedTask(e.target.value)}/></Field>}
  {part(2,t.p2,<div className={cx.grid2}>
   <Field id="inf-when" label={t.when}><DateInput id="inf-when" type="datetime-local" className={cx.in} value={when} onChange={e=>setWhen(e.target.value)} aria-invalid={bad==="when"||undefined} aria-describedby={bad==="when"?"inf-said":undefined} aria-required="true"/></Field>
   <Field id="inf-place" label={t.place}><input id="inf-place" className={cx.in} maxLength={120} value={place} onChange={e=>setPlace(e.target.value)} aria-invalid={bad==="place"||undefined} aria-describedby={bad==="place"?"inf-said":undefined} aria-required="true"/></Field></div>)}
  {part(3,t.p3,<><PatientPicker id="inf-patient" lang={lang} label={t.patient} value={patient} onChange={v=>{setPatient(v);setVisit("");}}/>
   {patient&&<EncounterPicker id="inf-visit" lang={lang} label={t.visit} patient={patient} value={visit} onChange={setVisit}/>}<Field id="inf-person" label={t.person}><input id="inf-person" className={cx.in} maxLength={160} placeholder={t.personPh} value={person} onChange={e=>setPerson(e.target.value)}/></Field></>)}
  {part(4,t.p4,<><Field id="inf-what" label={t.whatHappened}><textarea id="inf-what" className={cx.in} maxLength={1000} value={what} onChange={e=>setWhat(e.target.value)} aria-invalid={bad==="what"||undefined} aria-describedby={bad==="what"?"inf-said":undefined} aria-required="true"/></Field>
   <b className={cx.n}><Ic icon={ListOrdered}/> {t.order}</b>
   {events.map((ev,i)=><div key={i} className={cx.grid2}><DateInput type="time" className={cx.in} aria-label={t.timeW} value={ev.t} onChange={e=>setEvents(a=>a.map((x,j)=>j===i?{...x,t:e.target.value}:x))}/>
    <input className={cx.in} maxLength={200} aria-label={t.thenW} placeholder={t.thenW} value={ev.w} onChange={e=>setEvents(a=>a.map((x,j)=>j===i?{...x,w:e.target.value}:x))}/></div>)}
   <Btn icon={Plus} onClick={()=>setEvents(a=>a.length<20?[...a,{t:"",w:""}]:a)}>{t.addLine}</Btn></>)}
  {part(5,t.p5,<><fieldset id="inf-harm" tabIndex={-1} className={cx.grid2} aria-invalid={bad==="harm"||undefined} aria-describedby={bad==="harm"?"inf-said":undefined} aria-required="true"><legend>{t.harmLabel}</legend>
   {INCIDENT_SEVERITIES.map(c=><label key={c.code} className={cx.in}><input type="radio" name="inf-harm" value={c.code} checked={harm===c.code} onChange={()=>setHarm(c.code)}/>{" "}
    <span><b>{lang==="fr"?c.fr:c.en}{(c.code==="SEVERE"||c.code==="DEATH")&&<> <Ic icon={TriangleAlert}/></>}</b><br/><small>{t.harmDesc[c.code]}</small></span></label>)}</fieldset>
   <div className={cx.gap10}/><Field id="inf-injury" label={t.injury}><textarea id="inf-injury" className={cx.in} maxLength={500} value={injury} onChange={e=>setInjury(e.target.value)}/></Field>
   <Field id="inf-vitals" label={t.vitals}><input id="inf-vitals" className={cx.in} maxLength={500} value={vitals} onChange={e=>setVitals(e.target.value)}/></Field></>)}
  {part(6,t.p6,<><Field id="inf-did" label={t.did}><textarea id="inf-did" className={cx.in} maxLength={1000} value={did} onChange={e=>setDid(e.target.value)} aria-invalid={bad==="did"||undefined} aria-describedby={bad==="did"?"inf-said":undefined} aria-required="true"/></Field>
   <div className={cx.grid2}><Field id="inf-seen" label={t.seenBy}><input id="inf-seen" className={cx.in} maxLength={200} value={seenBy} onChange={e=>setSeenBy(e.target.value)}/></Field>
    <Field id="inf-witness" label={t.witness}><input id="inf-witness" className={cx.in} maxLength={200} value={witness} onChange={e=>setWitness(e.target.value)}/></Field></div>
   <fieldset className={cx.grid2}><legend>{t.told}</legend>{t.tolds.map((f,i)=><label key={i}><input type="checkbox" checked={told.includes(i)} onChange={e=>setTold(a=>e.target.checked?[...a,i]:a.filter(x=>x!==i))}/> {f}</label>)}</fieldset></>)}
  {part(7,t.p7,<><fieldset className={cx.grid2}><legend className="visually-hidden">{t.p7}</legend>{t.factors.map((f,i)=><label key={i}><input type="checkbox" checked={factors.includes(i)} onChange={e=>setFactors(a=>e.target.checked?[...a,i]:a.filter(x=>x!==i))}/> {f}</label>)}</fieldset>
   <div className={cx.gap10}/><Field id="inf-why" label={t.yourView}><textarea id="inf-why" className={cx.in} maxLength={1000} value={why} onChange={e=>setWhy(e.target.value)}/></Field>
   <div className={cx.gap10}/><Field id="inf-prev" label={t.prevent}><textarea id="inf-prev" className={cx.in} maxLength={500} value={prevent} onChange={e=>setPrevent(e.target.value)}/></Field></>)}
  {part(8,t.p8,<><Field id="inf-files" label={t.photos}><input id="inf-files" type="file" multiple accept="image/*,application/pdf" className={cx.in} disabled={busy} aria-describedby="inf-files-why" onChange={e=>setFiles(Array.from(e.target.files??[]).slice(0,10))} data-document-store="incident"/></Field><small id="inf-files-why">{t.noStore}</small>
   <div className={cx.gap10}/><label><input id="inf-hide" type="checkbox" checked={hideName} onChange={e=>setHideName(e.target.checked)}/> {t.hideName}</label>
   <div className={cx.gap10}/><label><input id="inf-facts" type="checkbox" checked={facts} onChange={e=>setFacts(e.target.checked)} aria-invalid={bad==="facts"||undefined} aria-describedby={bad==="facts"?"inf-said":undefined} aria-required="true"/> {t.facts}</label></>)}
  {msg&&<p id="inf-said" role={bad?"alert":"status"} className={cx.note}>{msg}</p>}
  <Acts><Btn icon={X} onClick={onBack}>{t.back}</Btn><Btn icon={Save} busy={busy} why={draft.phase==="ready"?null:t.noDraft} onClick={()=>void keep()}>{t.draft}</Btn><Btn primary icon={busy?undefined:Check} busy={busy} onClick={()=>void send()}>{busy?t.sending:t.send}</Btn></Acts>
  <div className={cx.end}/>
 </>;
}
export default DoctorIncidents;

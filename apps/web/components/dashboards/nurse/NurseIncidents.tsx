"use client";
/**
 * Nurse incident reporting (3-nurse.html "<INC>"), coded to the incidents service contract the backend
 * agent builds: POST /api/incidents/proxy/reports {encounterId?, category, severity, description,
 * commandId} and GET /api/incidents/proxy/reports?scope=open|mine|closed (see lib/nursing/incidents).
 * The drawn form (kind, when, where, harm, what happened, done at once, who saw it, hide my name) is
 * kept whole on screen and sent as the contract's own fields (occurredAt, place, immediateAction,
 * witness, hideReporter). One command id per report intent:
 * a retry after a lost answer replays, never a second report. A list that cannot be read says so.
 */
import {useEffect,useRef,useState} from "react";
import {CircleAlert,Eye,Info,RefreshCw,Save,X} from "lucide-react";
import {facilityInputToIso} from "../kit/index";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {showTime} from "../../../lib/facility-profile";
import {uuidV4} from "../../../lib/uuid";
import {takeActivePatient} from "../../../lib/patient-context/active-patient";
import {stateLabel} from "../../../lib/clinical/server-message";
import {INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,incidentBody,incidentsCall,listIncidents,type IncidentRow,type IncidentScope} from "../../../lib/nursing/incidents";
import {usePatientIdentities} from "../../shared-pickers/pickers";
import {listClass} from "../../nursing/NursePage";
import styles from "./nurse.module.css";
import more from "./nurse-more.module.css";

type Lang="en"|"fr";
export const INCIDENTS_TEXT={
 en:{report:"Report incident",kind:"What kind",when:"When",where:"Where",harm:"Harm",what:"What happened",did:"Done at once",send:"Send report",sending:"Sending…",cancel:"Cancel",draft:"Save draft",draftKept:"Draft kept on this screen. Send it when ready.",
   moreOff:"Not connected: the incident service does not keep these parts of the drawn report yet: who was affected, the order of events, injury and vital signs after the event, who examined it and who was told, the factors, how it could be prevented, and attached photos or documents.",
  eWhat:"Write what happened",eKind:"Choose what kind",eHarm:"Choose the harm",
  sent:"Report sent. Thank you — reporting is for learning, not blame.",failed:"The report could not be sent. Try again: nothing is sent twice.",
  number:"Number",patient:"Patient",whereWhen:"Where and when",review:"Review",action:"Action",open:"Open report",
  witness:"Who saw it (optional)",hideName:"Hide my name from the report",whatHappened:"What happened",doneStraight:"Done straight away",
  timeline:"Order of events",why:"Why it happened",notRecorded:"Not recorded",occurred:"It happened",reported:"Reported",reviewDue:"Review due",reporter:"Reporter",reporterHidden:"Name hidden",close:"Close",
  loading:"Loading the reports…",unavailable:"The incident reports could not be loaded. This does not mean there are none.",
  none:"No report in this list.",retry:"Try again",
  places:["Outpatient room 3","Medical A","Medical B","Emergency","Pharmacy","Laboratory","Imaging","Other place"]},
 fr:{report:"Déclarer un incident",kind:"Quel type",when:"Quand",where:"Où",harm:"Dommage",what:"Ce qui s’est passé",did:"Ce qui a été fait aussitôt",send:"Envoyer la déclaration",sending:"Envoi…",cancel:"Annuler",draft:"Enregistrer le brouillon",draftKept:"Brouillon gardé sur cet écran. Envoyez-le quand il est prêt.",
   moreOff:"Non relié : le service des incidents ne garde pas encore ces parties de la déclaration dessinée : la personne touchée, l’ordre des événements, la blessure et les constantes après l’événement, qui l’a examinée et qui a été prévenu, les facteurs, comment l’éviter, et les photos ou documents joints.",
  eWhat:"Écrivez ce qui s’est passé",eKind:"Choisissez le type",eHarm:"Choisissez le dommage",
  sent:"Déclaration envoyée. Merci — on déclare pour apprendre, pas pour blâmer.",failed:"La déclaration n’a pas pu être envoyée. Réessayez : rien n’est envoyé deux fois.",
  number:"Numéro",patient:"Patient",whereWhen:"Lieu et moment",review:"Examen",action:"Action",open:"Ouvrir la déclaration",
  witness:"Qui l’a vu (facultatif)",hideName:"Masquer mon nom dans la déclaration",whatHappened:"Ce qui s’est passé",doneStraight:"Fait aussitôt",
  timeline:"Ordre des événements",why:"Pourquoi c’est arrivé",notRecorded:"Non consigné",occurred:"C’est arrivé",reported:"Signalé",reviewDue:"Revue prévue",reporter:"Déclarant",reporterHidden:"Nom masqué",close:"Fermer",
  loading:"Chargement des déclarations…",unavailable:"Les déclarations d’incident n’ont pas pu être chargées. Cela ne veut pas dire qu’il n’y en a aucune.",
  none:"Aucune déclaration dans cette liste.",retry:"Réessayer",
  places:["Salle de consultation 3","Médecine A","Médecine B","Urgences","Pharmacie","Laboratoire","Imagerie","Autre lieu"]},
} as const;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** The drawn "Save draft": the unfinished report is kept in this tab's memory only (never stored, never sent) and comes back when the form is
 *  opened again; sending it or Cancel drops it. */
type IncidentDraft={kind:string;harm:string;when:string;where:string;what:string;did:string;why:string;witness:string;hideName:boolean};
let keptDraft:IncidentDraft|null=null;

/** The drawn "Report incident" button and its form. presetCategory/presetText prefill it (a missed task reported as an incident). */
export function IncidentReportForm({lang,onReported,presetCategory,presetText}:{lang:Lang;onReported?:()=>void;presetCategory?:string;presetText?:string}){
 const t=INCIDENTS_TEXT[lang];
 const [open,setOpen]=useState(false);
 const [kind,setKind]=useState(""),[harm,setHarm]=useState(""),[when,setWhen]=useState(""),[where,setWhere]=useState<string>(INCIDENTS_TEXT.en.places[0]);
 const [what,setWhat]=useState(""),[did,setDid]=useState(""),[why,setWhy]=useState(""),[witness,setWitness]=useState(""),[hideName,setHideName]=useState(false);
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(""),[bad,setBad]=useState("");
 const intent=useRef<{key:string;id:string}|null>(null);
 const enc=useRef<string|null>(null);
 const toggle=(next:boolean)=>{
  setOpen(next);setMsg("");setBad("");
  if(next&&keptDraft){const d=keptDraft;setKind(d.kind);setHarm(d.harm);setWhen(d.when);setWhere(d.where);setWhat(d.what);setDid(d.did);setWhy(d.why);setWitness(d.witness);setHideName(d.hideName);}
  else if(next){if(presetCategory&&!kind)setKind(presetCategory);if(presetText&&!what)setWhat(p=>p||presetText);}
  if(!next)keptDraft=null;
  if(next&&!enc.current){const a=takeActivePatient();if(a&&UUID.test(a.encounter))enc.current=a.encounter.toLowerCase();}
 };
 async function send(){
  if(busy)return;
  if(!kind){setBad("kind");setMsg(t.eKind);document.getElementById("inc-kind")?.focus();return;}
  if(!harm){setBad("harm");setMsg(t.eHarm);document.getElementById("inc-harm")?.focus();return;}
  if(what.trim().length<10){setBad("what");setMsg(t.eWhat);document.getElementById("inc-what")?.focus();return;}
  const description=what.trim();
  const occurredAt=when?facilityInputToIso(when)||null:null;
  const key=JSON.stringify([kind,harm,enc.current,description,did,why,witness,hideName,where,occurredAt]);
  if(!intent.current||intent.current.key!==key)intent.current={key,id:uuidV4()};
  const built=incidentBody({encounterId:enc.current,category:kind,severity:harm,description,immediateAction:did||null,place:where||null,occurredAt,witness:witness||null,whyItHappened:why||null,hideReporter:hideName},intent.current.id);
  if(!built.ok){setBad(built.field);setMsg(built.field==="category"?t.eKind:built.field==="severity"?t.eHarm:t.eWhat);return;}
  setBusy(true);setMsg("");
  try{
   const r=await incidentsCall("POST","reports",built.body);
   if(r.ok){intent.current=null;keptDraft=null;setMsg(t.sent);setKind("");setHarm("");setWhat("");setDid("");setWhy("");setWitness("");setHideName(false);onReported?.();}
   else{if(r.status>0&&r.status<500)intent.current=null;setMsg(t.failed);}
  }finally{setBusy(false);}
 }
 const field=(id:string,label:string,control:React.ReactNode,required=false)=><div className={more.field}><span id={id+"-l"}>{label}{required?" *":""}</span>{control}</div>;
 return <span>
  <button type="button" className="button-primary" aria-expanded={open} onClick={()=>toggle(!open)} data-nurse-report-incident="">
   <CircleAlert aria-hidden="true"/>{t.report}</button>
  {open&&<form className={styles.card} noValidate onSubmit={e=>{e.preventDefault();void send();}}>
   {field("inc-kind",t.kind,<select id="inc-kind" aria-labelledby="inc-kind-l" aria-invalid={bad==="kind"||undefined} aria-required="true" value={kind} onChange={e=>setKind(e.target.value)}>
    <option value="">{t.kind}</option>{INCIDENT_CATEGORIES.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select>,true)}
   <div className={more.two}>
    {field("inc-when",t.when,<input id="inc-when" type="datetime-local" value={when} onChange={e=>setWhen(e.target.value)}/>)}
    {field("inc-where",t.where,<select id="inc-where" aria-labelledby="inc-where-l" value={where} onChange={e=>setWhere(e.target.value)}>
     {t.places.map(p=><option key={p} value={p}>{p}</option>)}</select>)}
   </div>
   {field("inc-harm",t.harm,<select id="inc-harm" aria-labelledby="inc-harm-l" aria-invalid={bad==="harm"||undefined} aria-required="true" value={harm} onChange={e=>setHarm(e.target.value)}>
    <option value="">{t.harm}</option>{INCIDENT_SEVERITIES.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select>,true)}
   {field("inc-what",t.what,<textarea id="inc-what" rows={4} maxLength={2000} aria-labelledby="inc-what-l" aria-invalid={bad==="what"||undefined} aria-required="true" value={what} onChange={e=>setWhat(e.target.value)}/>,true)}
   {field("inc-did",t.did,<textarea id="inc-did" rows={3} maxLength={1000} aria-labelledby="inc-did-l" value={did} onChange={e=>setDid(e.target.value)}/>)}
   {field("inc-why",t.why,<textarea id="inc-why" rows={3} maxLength={1000} aria-labelledby="inc-why-l" value={why} onChange={e=>setWhy(e.target.value)}/>)}
    {field("inc-witness",t.witness,<input id="inc-witness" aria-labelledby="inc-witness-l" maxLength={200} autoComplete="off" value={witness} onChange={e=>setWitness(e.target.value)}/>)}
   <label className={more.field}><input type="checkbox" checked={hideName} onChange={e=>setHideName(e.target.checked)}/><span>{t.hideName}</span></label>
   <p className={styles.calmBar} role="note" data-not-connected="incident-sections"><Info aria-hidden="true"/><span>{t.moreOff}</span></p>
   <p role="status" aria-live="polite">{msg}</p>
   <div className={more.acts}>
    <button type="button" className="button-secondary" disabled={busy} onClick={()=>toggle(false)}><X aria-hidden="true"/>{t.cancel}</button>
    <button type="button" className="button-secondary" disabled={busy} data-nurse-incident-draft="" onClick={()=>{keptDraft={kind,harm,when,where,what,did,why,witness,hideName};setBad("");setMsg(t.draftKept);}}><Save aria-hidden="true"/>{t.draft}</button>
    <button type="submit" className="button-primary" disabled={busy} aria-busy={busy||undefined}><CircleAlert aria-hidden="true"/>{busy?t.sending:t.send}</button>
   </div>
  </form>}
 </span>;
}

/** One reports list (open unit list, mine, or closed), per the incidents contract scopes. */
export function IncidentReportsList({lang,scope,reloadKey}:{lang:Lang;scope:IncidentScope;reloadKey:number}){
 const t=INCIDENTS_TEXT[lang];
 const staff=useStaffDirectory();
 const [openId,setOpenId]=useState<string|null>(null);
 const [read,setRead]=useState<{rows:IncidentRow[]|null;failed:boolean}>({rows:null,failed:false});
 const [tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setRead(r=>({rows:r.rows,failed:false}));
  void listIncidents(scope).then(r=>{if(live)setRead(r);});
  return()=>{live=false;};},[scope,tick,reloadKey]);
 const who=usePatientIdentities((read.rows??[]).map(r=>r.patientId).filter((x):x is string=>!!x&&UUID.test(x)));
 const word=(code:string,list:readonly {code:string;en:string;fr:string}[])=>list.find(c=>c.code===code)?(lang==="fr"?list.find(c=>c.code===code)!.fr:list.find(c=>c.code===code)!.en):code;
 if(read.rows===null&&!read.failed)return <div className="list-rows-wrap"><table className={listClass+" "+styles.tb}>
   <thead><tr>{[t.number,t.what,t.patient,t.whereWhen,t.harm,t.review,t.action].map(c=><th scope="col" key={c}>{c}</th>)}</tr></thead>
   <tbody><tr><td colSpan={7}><p role="status">{t.loading}</p></td></tr></tbody></table></div>;
 if(read.failed||read.rows===null)return <p role="alert">{t.unavailable} <button type="button" className="button-secondary" onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>;
 if(!read.rows.length)return <p role="status">{t.none}</p>;
 const sel=read.rows.find(r=>r.id===openId)??null;
 const timelineOf=(r:IncidentRow):[string,string|null][]=>[[t.occurred,r.occurredAt??r.createdAt],[t.reported,r.createdAt],[t.reviewDue,r.reviewDueAt]];
 return <><div className="list-rows-wrap"><table className={listClass+" "+styles.tb}>
  <thead><tr>{[t.number,t.what,t.patient,t.whereWhen,t.harm,t.review,t.action].map(c=><th scope="col" key={c}>{c}</th>)}</tr></thead>
  <tbody>{read.rows.map(r=><tr key={r.id} data-incident-id={r.id}>
   <td data-label={t.number}>{r.id}</td>
   <td data-label={t.what}><b>{word(r.category,INCIDENT_CATEGORIES)}</b><small>{r.description}</small></td>
   <td data-label={t.patient}>{r.patientId?(who[r.patientId.toLowerCase()]?.loading?"…":who[r.patientId.toLowerCase()]?.name??"—"):"—"}</td>
   <td data-time="" data-label={t.whereWhen}>{r.createdAt?showTime(r.createdAt):"—"}</td>
   <td data-label={t.harm}>{word(r.severity,INCIDENT_SEVERITIES)}</td>
   <td data-label={t.review}>{stateLabel(r.status,lang)}</td>
   <td data-label={t.action} data-action><button type="button" className="button-secondary" aria-expanded={openId===r.id} onClick={()=>setOpenId(openId===r.id?null:r.id)} data-incident-open=""><Eye aria-hidden="true"/>{t.open}</button></td>
  </tr>)}</tbody></table></div>
 {sel&&<section className={styles.card} aria-labelledby="inc-detail-title" data-incident-detail={sel.id}>
  <div className={more.acts}><h2 id="inc-detail-title">{word(sel.category,INCIDENT_CATEGORIES)} · {sel.id}</h2>
   <button type="button" className="button-secondary" onClick={()=>setOpenId(null)}><X aria-hidden="true"/>{t.close}</button></div>
  <h3>{t.whatHappened}</h3><p>{sel.description}</p>
  <p><b>{t.doneStraight}:</b> {sel.immediateAction||t.notRecorded}</p>
  {sel.place&&<p><b>{t.where}:</b> {sel.place}</p>}
  {sel.witness&&<p><b>{t.witness}:</b> {sel.witness}</p>}
  <h3>{t.timeline}</h3>
  <ol>{timelineOf(sel).filter(([,at])=>at).map(([label,at],i)=><li key={label+i}><b>{label}:</b> <time dateTime={at as string}>{showTime(at as string)}</time></li>)}</ol>
  <h3>{t.why}</h3><p>{sel.whyItHappened||t.notRecorded}</p>
  <p><b>{t.harm}:</b> {word(sel.severity,INCIDENT_SEVERITIES)} · <b>{t.review}:</b> {stateLabel(sel.status,lang)}</p>
  <p><b>{t.reporter}:</b> {sel.hideReporter?t.reporterHidden:(sel.reportedById?(staff.find(sel.reportedById)?.displayName??sel.reportedById):"—")}</p>
 </section>}
 </>;
}

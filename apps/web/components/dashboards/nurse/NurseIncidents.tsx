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
import {DateInput} from "../../ui/DateInput";
import {useEffect,useRef,useState} from "react";
import {CircleAlert,Eye,Info,RefreshCw,Save,X} from "lucide-react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {WordIcon} from "../../ui/WordIcon";
import {facilityInputToIso} from "../kit/index";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {showTime} from "../../../lib/facility-profile";
import {uuidV4} from "../../../lib/uuid";
import {takeActivePatient} from "../../../lib/patient-context/active-patient";
import {answerLostText,stateLabel} from "../../../lib/clinical/server-message";
import {mayBeSaved} from "../../../lib/answer-lost";
import {StoredDocuments} from "../../document-store/StoredDocuments";
import {INCIDENT_DETAIL_KEYS,type IncidentDetailKey,INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,INCIDENT_DESCRIPTION_MAX,incidentBody,incidentNo,incidentsCall,listIncidents,type IncidentRow,type IncidentScope} from "../../../lib/nursing/incidents";
import {usePatientIdentities} from "../../shared-pickers/pickers";
import {listClass} from "../../nursing/NurseKit";
import {PrintRowsButton} from "../../drawn-support/PrintRowsButton";

type Lang="en"|"fr";
export const INCIDENTS_TEXT={
 en:{report:"Report incident",kind:"What kind",when:"When",where:"Where",harm:"Harm",what:"What happened",did:"Done at once",send:"Send report",sending:"Sending…",cancel:"Cancel",draft:"Save draft",draftKept:"Draft kept on this screen. Send it when ready.",
   moreOff:"Photos or documents: send the report, then open it in the list to attach them. They are kept on the hospital backup store.",attach:"Photos or documents",
  details:{affectedPerson:"Who was affected",sequenceOfEvents:"Order of events",injuryAfter:"Injury or effect",vitalsAfter:"Vital signs after the event",examinedBy:"Who examined them",whoWasTold:"Who was told",contributingFactors:"Contributing factors",prevention:"How could it be prevented? (optional)"},
  eWhat:"Write what happened",eKind:"Choose what kind",eHarm:"Choose the harm",
  sent:"Report sent. Thank you — reporting is for learning, not blame.",failed:"The report could not be sent. Try again: nothing is sent twice.",
  number:"Number",patient:"Patient",whereWhen:"Where and when",review:"Review",action:"Action",open:"Open report",
  witness:"Who saw it (optional)",hideName:"Hide my name from the report",whatHappened:"What happened",doneStraight:"Done straight away",
  timeline:"Order of events",why:"Why it happened",notRecorded:"Not recorded",occurred:"It happened",reported:"Reported",reviewDue:"Review due",reporter:"Reporter",reporterHidden:"Name hidden",close:"Close",
  loading:"Loading the reports…",unavailable:"The incident reports could not be loaded. This does not mean there are none.",
  none:"No report in this list.",retry:"Try again"},
 fr:{report:"Déclarer un incident",kind:"Quel type",when:"Quand",where:"Où",harm:"Dommage",what:"Ce qui s’est passé",did:"Ce qui a été fait aussitôt",send:"Envoyer la déclaration",sending:"Envoi…",cancel:"Annuler",draft:"Enregistrer le brouillon",draftKept:"Brouillon gardé sur cet écran. Envoyez-le quand il est prêt.",
   moreOff:"Photos ou documents : envoyez la déclaration, puis ouvrez-la dans la liste pour les joindre. Ils sont conservés sur le stockage de sauvegarde de l’hôpital.",attach:"Photos ou documents",
  details:{affectedPerson:"Personne concernée",sequenceOfEvents:"Ordre des faits",injuryAfter:"Blessure ou effet",vitalsAfter:"Constantes après l’événement",examinedBy:"Qui l’a examinée",whoWasTold:"Qui a été prévenu",contributingFactors:"Facteurs contributifs",prevention:"Comment l’éviter ? (facultatif)"},
  eWhat:"Écrivez ce qui s’est passé",eKind:"Choisissez le type",eHarm:"Choisissez le dommage",
  sent:"Déclaration envoyée. Merci — on déclare pour apprendre, pas pour blâmer.",failed:"La déclaration n’a pas pu être envoyée. Réessayez : rien n’est envoyé deux fois.",
  number:"Numéro",patient:"Patient",whereWhen:"Lieu et moment",review:"Examen",action:"Action",open:"Ouvrir la déclaration",
  witness:"Qui l’a vu (facultatif)",hideName:"Masquer mon nom dans la déclaration",whatHappened:"Ce qui s’est passé",doneStraight:"Fait aussitôt",
  timeline:"Ordre des événements",why:"Pourquoi c’est arrivé",notRecorded:"Non consigné",occurred:"C’est arrivé",reported:"Signalé",reviewDue:"Revue prévue",reporter:"Déclarant",reporterHidden:"Nom masqué",close:"Fermer",
  loading:"Chargement des déclarations…",unavailable:"Les déclarations d’incident n’ont pas pu être chargées. Cela ne veut pas dire qu’il n’y en a aucune.",
  none:"Aucune déclaration dans cette liste.",retry:"Réessayer"},
} as const;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** The drawn "Save draft": the unfinished report is kept in this tab's memory only (never stored, never sent) and comes back when the form is
 *  opened again; sending it or Cancel drops it. */
type IncidentDraft={kind:string;harm:string;when:string;where:string;what:string;did:string;why:string;witness:string;hideName:boolean;details:Record<IncidentDetailKey,string>};
const NO_DETAILS=():Record<IncidentDetailKey,string>=>Object.fromEntries(INCIDENT_DETAIL_KEYS.map(k=>[k,""])) as Record<IncidentDetailKey,string>;
/** Fields shown as several lines; the others are one line. */
const LONG_DETAILS:ReadonlySet<IncidentDetailKey>=new Set(["sequenceOfEvents","injuryAfter","contributingFactors","prevention"]);
let keptDraft:IncidentDraft|null=null;

/** The drawn "Report incident" button and its form. presetCategory/presetText prefill it (a missed task reported as an incident). */
export function IncidentReportForm({lang,onReported,presetCategory,presetText}:{lang:Lang;onReported?:()=>void;presetCategory?:string;presetText?:string}){
 const t=INCIDENTS_TEXT[lang];
 const [open,setOpen]=useState(false);
 const [kind,setKind]=useState(""),[harm,setHarm]=useState(""),[when,setWhen]=useState(""),[where,setWhere]=useState("");
 const [what,setWhat]=useState(""),[did,setDid]=useState(""),[why,setWhy]=useState(""),[witness,setWitness]=useState(""),[hideName,setHideName]=useState(false);
 const [details,setDetails]=useState<Record<IncidentDetailKey,string>>(NO_DETAILS);
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(""),[bad,setBad]=useState("");
 const intent=useRef<{key:string;id:string}|null>(null);
 const enc=useRef<string|null>(null);
 const toggle=(next:boolean)=>{
  setOpen(next);setMsg("");setBad("");
  if(next&&keptDraft){const d=keptDraft;setKind(d.kind);setHarm(d.harm);setWhen(d.when);setWhere(d.where);setWhat(d.what);setDid(d.did);setWhy(d.why);setWitness(d.witness);setHideName(d.hideName);setDetails({...NO_DETAILS(),...d.details});}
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
  const key=JSON.stringify([kind,harm,enc.current,description,did,why,witness,hideName,where,occurredAt,details]);
  if(!intent.current||intent.current.key!==key)intent.current={key,id:uuidV4()};
  const built=incidentBody({encounterId:enc.current,category:kind,severity:harm,description,immediateAction:did||null,place:where||null,occurredAt,witness:witness||null,whyItHappened:why||null,hideReporter:hideName,details},intent.current.id);
  if(!built.ok){setBad(built.field);setMsg(built.field==="category"?t.eKind:built.field==="severity"?t.eHarm:t.eWhat);return;}
  setBusy(true);setMsg("");
  try{
   const r=await incidentsCall("POST","reports",built.body);
   if(r.ok){intent.current=null;keptDraft=null;setMsg(t.sent);setKind("");setHarm("");setWhat("");setDid("");setWhy("");setWitness("");setHideName(false);setDetails(NO_DETAILS());onReported?.();}
   else{if(r.status>0&&r.status<500&&r.status!==401)intent.current=null;setMsg(mayBeSaved({status:r.status,code:r.error})?answerLostText(lang):t.failed);}
  }finally{setBusy(false);}
 }
 const field=(id:string,label:string,control:React.ReactNode,required=false)=><label className="w"><span id={id+"-l"}><WordIcon words={label}/>{label}{required?" *":""}</span>{control}</label>;
 return <span>
  <button type="button" className="button-primary" aria-expanded={open} onClick={()=>toggle(!open)} data-nurse-report-incident="">
   <CircleAlert aria-hidden="true"/>{t.report}</button>
  {open&&<form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();void send();}}>
   <div className="cx-fields">{field("inc-kind",t.kind,<select className="in" id="inc-kind" aria-labelledby="inc-kind-l" aria-invalid={bad==="kind"||undefined} aria-describedby={bad==="kind"?"inc-said":undefined} aria-required="true" value={kind} onChange={e=>setKind(e.target.value)}>
    <option value="">{t.kind}</option>{INCIDENT_CATEGORIES.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select>,true)}
   <>
    {field("inc-when",t.when,<DateInput className="in" id="inc-when" type="datetime-local" value={when} onChange={e=>setWhen(e.target.value)}/>)}
    {/* The place is written by the reporter and never chosen for them: a list with a first place already chosen put a wrong place on the report. */}
    {field("inc-where",t.where,<input className="in" id="inc-where" aria-labelledby="inc-where-l" maxLength={120} autoComplete="off" value={where} onChange={e=>setWhere(e.target.value)}/>)}
   </>
   {field("inc-harm",t.harm,<select className="in" id="inc-harm" aria-labelledby="inc-harm-l" aria-invalid={bad==="harm"||undefined} aria-describedby={bad==="harm"?"inc-said":undefined} aria-required="true" value={harm} onChange={e=>setHarm(e.target.value)}>
    <option value="">{t.harm}</option>{INCIDENT_SEVERITIES.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.fr:c.en}</option>)}</select>,true)}
   {field("inc-what",t.what,<textarea className="in" id="inc-what" rows={4} maxLength={INCIDENT_DESCRIPTION_MAX} aria-labelledby="inc-what-l" aria-invalid={bad==="what"||undefined} aria-describedby={bad==="what"?"inc-said":undefined} aria-required="true" value={what} onChange={e=>setWhat(e.target.value)}/>,true)}
   {field("inc-did",t.did,<textarea className="in" id="inc-did" rows={3} maxLength={1000} aria-labelledby="inc-did-l" value={did} onChange={e=>setDid(e.target.value)}/>)}
   {field("inc-why",t.why,<textarea className="in" id="inc-why" rows={3} maxLength={1000} aria-labelledby="inc-why-l" value={why} onChange={e=>setWhy(e.target.value)}/>)}
    {field("inc-witness",t.witness,<input className="in" id="inc-witness" aria-labelledby="inc-witness-l" maxLength={200} autoComplete="off" value={witness} onChange={e=>setWitness(e.target.value)}/>)}
    {INCIDENT_DETAIL_KEYS.map(k=>field("inc-"+k,t.details[k],LONG_DETAILS.has(k)
     ?<textarea className="in" id={"inc-"+k} rows={3} maxLength={k==="sequenceOfEvents"?2000:1000} aria-labelledby={"inc-"+k+"-l"} value={details[k]} onChange={e=>{const v=e.target.value;setDetails(d=>({...d,[k]:v}));}} data-incident-detail-field={k}/>
     :<input className="in" id={"inc-"+k} aria-labelledby={"inc-"+k+"-l"} maxLength={k==="vitalsAfter"?500:k==="whoWasTold"?300:200} autoComplete="off" value={details[k]} onChange={e=>{const v=e.target.value;setDetails(d=>({...d,[k]:v}));}} data-incident-detail-field={k}/>))}
   <label className="c w"><input type="checkbox" checked={hideName} onChange={e=>setHideName(e.target.checked)}/><span>{t.hideName}</span></label>
   </div>
    <p className="cx-note" role="note" data-incident-attach-after-send=""><Info aria-hidden="true"/><span>{t.moreOff}</span></p>
   <p id="inc-said" role="status" aria-live="polite">{msg}</p>
   <div className="cx-row end">
    <button type="button" className="button-secondary" disabled={busy} onClick={()=>toggle(false)}><X aria-hidden="true"/>{t.cancel}</button>
    <button type="button" className="button-secondary" disabled={busy} data-nurse-incident-draft="" onClick={()=>{keptDraft={kind,harm,when,where,what,did,why,witness,hideName,details};setBad("");setMsg(t.draftKept);}}><Save aria-hidden="true"/>{t.draft}</button>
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
 // New reports and answers appear by themselves, not while one is open; a timed read that fails leaves the list as it is.
 const silent=useRef(false);
 useAutoRefresh(()=>{silent.current=true;setTick(n=>n+1);},openId===null);
 useEffect(()=>{let live=true;setRead(r=>({rows:r.rows,failed:false}));
  const quiet=silent.current;silent.current=false;
  void listIncidents(scope).then(r=>{if(live&&!(quiet&&r.failed))setRead(r);});
  return()=>{live=false;};},[scope,tick,reloadKey]);
 const who=usePatientIdentities((read.rows??[]).map(r=>r.patientId).filter((x):x is string=>!!x&&UUID.test(x)));
 const word=(code:string,list:readonly {code:string;en:string;fr:string}[])=>list.find(c=>c.code===code)?(lang==="fr"?list.find(c=>c.code===code)!.fr:list.find(c=>c.code===code)!.en):code;
 if(read.rows===null&&!read.failed)return <div className="list-rows-wrap"><table className={listClass}>
   <thead><tr>{[t.number,t.what,t.patient,t.whereWhen,t.harm,t.review,t.action].map(c=><th scope="col" key={c}><WordIcon words={c}/>{c}</th>)}</tr></thead>
   <tbody><tr><td colSpan={7}><p role="status">{t.loading}</p></td></tr></tbody></table></div>;
 if(read.failed||read.rows===null)return <p role="alert">{t.unavailable} <button type="button" className="button-secondary" onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button></p>;
 if(!read.rows.length)return <p role="status">{t.none}</p>;
 const sel=read.rows.find(r=>r.id===openId)??null;
 const timelineOf=(r:IncidentRow):[string,string|null][]=>[[t.occurred,r.occurredAt??r.createdAt],[t.reported,r.createdAt],[t.reviewDue,r.reviewDueAt]];
 const fr=lang==="fr",printed=read.rows,title=scope==="open"?(fr?"Incidents ouverts":"Open incident reports"):scope==="mine"?(fr?"Incidents que j’ai signalés":"Incidents reported by me"):(fr?"Incidents clos":"Closed incident reports");
 return <><div className="cx-row"><PrintRowsButton lang={lang} make={()=>({title,cols:[t.number,t.what,t.patient,t.whereWhen,t.harm,t.review],
  rows:printed.map(r=>[incidentNo(r),{text:word(r.category,INCIDENT_CATEGORIES),strong:true,note:r.description},r.patientId?who[r.patientId.toLowerCase()]?.name??null:null,
   {text:r.occurredAt??r.createdAt?showTime((r.occurredAt??r.createdAt) as string):null,note:r.place||null},word(r.severity,INCIDENT_SEVERITIES),stateLabel(r.status,lang)])})}/></div>
 <div className="list-rows-wrap"><table className={listClass}>
  <thead><tr>{[t.number,t.what,t.patient,t.whereWhen,t.harm,t.review,t.action].map(c=><th scope="col" key={c}><WordIcon words={c}/>{c}</th>)}</tr></thead>
  <tbody>{read.rows.map(r=><tr key={r.id} data-incident-id={r.id}>
   <td data-label={t.number}>{incidentNo(r)}</td>
   <td data-label={t.what}><b>{word(r.category,INCIDENT_CATEGORIES)}</b><small>{r.description}</small></td>
   <td data-label={t.patient}>{r.patientId?(who[r.patientId.toLowerCase()]?.loading?"…":who[r.patientId.toLowerCase()]?.name??"—"):"—"}</td>
   <td data-time="" data-label={t.whereWhen}>{r.occurredAt??r.createdAt?showTime((r.occurredAt??r.createdAt) as string):"—"}{r.place&&<small>{r.place}</small>}</td>
   <td data-label={t.harm}>{word(r.severity,INCIDENT_SEVERITIES)}</td>
   <td data-label={t.review}>{stateLabel(r.status,lang)}</td>
   <td data-label={t.action} data-action><button type="button" className="button-secondary" aria-expanded={openId===r.id} onClick={()=>setOpenId(openId===r.id?null:r.id)} data-incident-open=""><Eye aria-hidden="true"/>{t.open}</button></td>
  </tr>)}</tbody></table></div>
 {sel&&<section className="cx-card" aria-labelledby="inc-detail-title" data-incident-detail={sel.id}>
  <div className="cx-row between"><h2 id="inc-detail-title">{word(sel.category,INCIDENT_CATEGORIES)} · {incidentNo(sel)}</h2>
   <button type="button" className="button-secondary" onClick={()=>setOpenId(null)}><X aria-hidden="true"/>{t.close}</button></div>
  <h3>{t.whatHappened}</h3><p>{sel.description}</p>
  <p><b>{t.doneStraight}:</b> {sel.immediateAction||t.notRecorded}</p>
  {sel.place&&<p><b>{t.where}:</b> {sel.place}</p>}
  {sel.witness&&<p><b>{t.witness}:</b> {sel.witness}</p>}
  {sel.affectedPerson&&<p><b>{t.details.affectedPerson}:</b> {sel.affectedPerson}</p>}
  <h3>{t.timeline}</h3>
  {sel.sequenceOfEvents&&<p data-incident-sequence="">{sel.sequenceOfEvents}</p>}
  <ol>{timelineOf(sel).filter(([,at])=>at).map(([label,at],i)=><li key={label+i}><b>{label}:</b> <time dateTime={at as string}>{showTime(at as string)}</time></li>)}</ol>
  <h3>{t.why}</h3><p>{sel.whyItHappened||t.notRecorded}</p>
  {(["injuryAfter","vitalsAfter","examinedBy","whoWasTold","contributingFactors","prevention"] as const).map(k=><p key={k} data-incident-detail-value={k}><b>{t.details[k]}:</b> {sel[k]||t.notRecorded}</p>)}
  <p><b>{t.harm}:</b> {word(sel.severity,INCIDENT_SEVERITIES)} · <b>{t.review}:</b> {stateLabel(sel.status,lang)}</p>
  <p><b>{t.reporter}:</b> {sel.hideReporter?t.reporterHidden:(sel.reportedById?(staff.find(sel.reportedById)?.displayName??"—"):"—")}</p>
  <h3>{t.attach}</h3>
  <StoredDocuments owner="incident" subject={sel.id} lang={lang} label={t.attach} accept="image/*,application/pdf"/>
 </section>}
 </>;
}

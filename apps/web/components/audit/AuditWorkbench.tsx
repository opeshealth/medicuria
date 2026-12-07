"use client";
import {Check,ChevronLeft,ChevronRight,Download,Eye,FileText,History,Lock,RefreshCw,Search,Send,ShieldCheck,Undo2,X} from "lucide-react";
import {containDialogFocus} from "../../lib/ui/dialog";

import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useId,useRef,useState} from "react";
import Link from "next/link";
import {call,uuid,code,type EventRow,type RequestRow,type HoldRow,
 type ChainStatus,type IntegrityManifest} from "../../lib/audit/client";
import {codeLabel} from "../../lib/dashboards/doctor.mjs";
import styles from "../../app/workforce/audit/audit.module.css";
import actions from "../shared-pickers/actions.module.css";
import {FacilityDateTimeInput,Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {SubjectPicker} from "../privacy/SubjectPicker";

export type Screen="M34-S01"|"M34-S02"|"M34-S03"|"M34-S04"|"M34-S05";
type Locale="en"|"fr";
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M34-S01",en:"Audit search",fr:"Recherche dans l'audit"},
 {id:"M34-S02",en:"Audit event detail",fr:"Détail de l'événement d'audit"},
 {id:"M34-S03",en:"Clinical provenance timeline",fr:"Chronologie de provenance clinique"},
 {id:"M34-S04",en:"Audit evidence export",fr:"Exportation des preuves d'audit"},
 {id:"M34-S05",en:"Retention hold and disposal review",fr:"Contrôle des mesures de conservation"}
];
const texts={
 en:{
  title:"Audit and evidence governance",language:"Language",refresh:"Refresh",loading:"Loading authorized evidence…",
  noAccess:"You are not authorized to view this evidence.",signIn:"Sign in with hospital identity",
  failed:"The audit service is unavailable or returned an error.",none:"No authorized records match.",
  select:"Select event",open:"Inspect",stream:"Stream ID",subject:"Opaque subject",action:"Action",
  outcome:"Outcome",sequence:"Sequence",recorded:"Recorded",search:"Filter by action, outcome or subject",
  details:"Immutable evidence detail",source:"Source reference",hash:"Event SHA-256",
  previous:"Previous digest",input:"Evidence payload digest",proof:"Independent attestation",
  timeline:"Verified provenance timeline",verify:"Verify complete stream integrity",
  good:"Chain integrity verified",bad:"Integrity not verified. Do not use this stream as trusted evidence.",
  export:"Request controlled evidence manifest",purpose:"Purpose code",recipient:"Recipient code",
  from:"From sequence",to:"To sequence",expires:"Expiry (UTC)",request:"Submit request",
  approve:"Approve independently",deny:"Deny request",reason:"Decision reason",
  selected:"Selected record",noSelection:"Select a request before reviewing.",
  manifest:"Inspect approved integrity manifest",notSigned:"This is a digest manifest, not a signed clinical export.",
  holds:"External retention/legal holds",retention:"Request retention review",
  policy:"Retention policy code",holdActive:"Active hold",holdEnded:"Rescinded",
  noDelete:"A retention approval never deletes medical or audit records.",
  status:"Status",version:"Version",review:"Review",busy:"Saving",success:"Action accepted by the service.",
  invalid:"Enter valid identifiers, codes, ranges and a future expiry.",error:"Request rejected: ",
  warning:"Metadata only. Source attestations, legal holds and original clinical documents are controlled by independent institutional authorities.",
  notProven:"Integrity checks do not establish a qualified digital signature or legal certification.",
  placeHold:"Place legal hold",authorityRef:"Authority reference (order or case number)",rescind:"Rescind hold",
  rescindConfirm:"Rescind this retention hold? The stream becomes eligible for retention review again. Rescission is recorded permanently and must be performed by a different person than the one who placed the hold.",
  approveConfirm:"Record this decision? It is permanent and audited.",confirmTitle:"Confirm action",confirm:"Confirm",cancel:"Cancel",
  provTitle:"Provenance search by subject",provSubject:"Subject reference",provRun:"Search provenance",
  provEmpty:"No provenance events found for this subject in your facility.",sourceActor:"Source actor",
  prevPage:"Previous page",nextPage:"Next page",page:"Page",
  signedLabel:"Signed export object",
  signedNOT_CONNECTED:"NOT CONNECTED. No signing service or qualified signature provider is configured. This manifest is a digest only and must not be presented as a signed or certified export.",
  signedOther:"Unrecognised signing status; treat as not signed: ",clinicalExported:"Clinical data exported",
  yes:"Yes",no:"No",invalidAuthority:"Authority reference must be 3 to 160 characters: letters, numbers or . _ : / -",
  holdBlocks:"An active hold blocks disposal approval for its stream.",
  choose:"Select",streamPick:"Record stream",streamUnread:"Streams could not be listed. Enter the stream reference.",noSubject:"No patient subject",
  actor:"Actor",anyValue:"All",after:"Recorded from",before:"Recorded until",bounded:"Filters apply to the latest 100 events read, not to the whole audit trail.",
  codeHint:"Upper-case code, for example AUDIT_REVIEW.",codeError:"Enter an upper-case code (letters, digits, underscore).",streamError:"Choose the stream.",
  subjectError:"Choose the patient.",rangeError:"Enter a first sequence of 1 or more and a last sequence not before it (at most 10000 apart).",
  expiryError:"Enter a date and time in the future.",rescindReason:"Rescission reason code",sourceId:"Source",manifestHash:"Manifest SHA-256",
  filters:"Search filters",scope:"Scope",release:"Recipient and expiry",holdForm:"Hold",none2:"No requests are recorded.",noHolds:"No retention holds are recorded.",
  related:"Inspect related events",created:"Requested",range:"Sequences",streamRef:"Stream"
 },
 fr:{
  title:"Gouvernance de l'audit et des preuves",language:"Langue",refresh:"Actualiser",loading:"Chargement des preuves autorisées…",
  noAccess:"Vous n'êtes pas autorisé à consulter ces preuves.",signIn:"Connexion avec l'identité hospitalière",
  failed:"Le service d'audit est indisponible ou a renvoyé une erreur.",none:"Aucun enregistrement autorisé correspondant.",
  select:"Choisir l'événement",open:"Examiner",stream:"Identifiant du flux",subject:"Sujet de référence",action:"Action",
  outcome:"Résultat",sequence:"Séquence",recorded:"Enregistré le",search:"Filtrer par action, résultat ou sujet",
  details:"Détail des preuves immuables",source:"Référence source",hash:"SHA-256 de l'événement",
  previous:"Empreinte précédente",input:"Empreinte des données",proof:"Attestation indépendante",
  timeline:"Chronologie de provenance vérifiée",verify:"Vérifier l'intégrité du flux complet",
  good:"Intégrité de la chaîne vérifiée",bad:"Intégrité non vérifiée. Ne pas utiliser ce flux comme preuve fiable.",
  export:"Demander un manifeste de preuves contrôlé",purpose:"Code de finalité",recipient:"Code du destinataire",
  from:"Séquence initiale",to:"Séquence finale",expires:"Expiration (UTC)",request:"Soumettre",
  approve:"Approuver indépendamment",deny:"Refuser la demande",reason:"Motif de décision",
  selected:"Enregistrement sélectionné",noSelection:"Sélectionnez une demande pour décider.",
  manifest:"Examiner le manifeste d'intégrité approuvé",notSigned:"Ceci est un manifeste d'empreintes, pas un export clinique signé.",
  holds:"Mesures de conservation imposées",retention:"Demander une révision de conservation",
  policy:"Code de politique de conservation",holdActive:"Mesure active",holdEnded:"Mesure levée",
  noDelete:"Une approbation de conservation ne supprime jamais les dossiers médicaux ou d'audit.",
  status:"État",version:"Version",review:"Examiner",busy:"Enregistrement",success:"Action acceptée par le service.",
  invalid:"Vérifiez les identifiants, codes, plages et l'expiration future.",error:"Demande rejetée : ",
  warning:"Métadonnées uniquement. Attestations, mesures légales et documents cliniques demeurent sous contrôle des autorités institutionnelles indépendantes.",
  notProven:"Les empreintes ne constituent pas une signature numérique qualifiée ou une certification légale.",
  placeHold:"Poser un gel juridique",authorityRef:"Référence de l'autorité (ordonnance ou n° de dossier)",rescind:"Lever le gel",
  rescindConfirm:"Lever ce gel de conservation ? Le flux redevient éligible à la révision de conservation. La levée est consignée définitivement et doit être faite par une autre personne que celle qui a posé le gel.",
  approveConfirm:"Consigner cette décision ? Elle est définitive et journalisée.",confirmTitle:"Confirmer l'action",confirm:"Confirmer",cancel:"Annuler",
  provTitle:"Recherche de provenance par sujet",provSubject:"Référence du sujet",provRun:"Rechercher la provenance",
  provEmpty:"Aucun événement de provenance pour ce sujet dans votre établissement.",sourceActor:"Acteur source",
  prevPage:"Page précédente",nextPage:"Page suivante",page:"Page",
  signedLabel:"Objet d'export signé",
  signedNOT_CONNECTED:"NON CONNECTÉ. Aucun service de signature ni fournisseur de signature qualifiée n'est configuré. Ce manifeste est une simple empreinte et ne doit pas être présenté comme un export signé ou certifié.",
  signedOther:"Statut de signature non reconnu ; considérer comme non signé : ",clinicalExported:"Données cliniques exportées",
  yes:"Oui",no:"Non",invalidAuthority:"La référence doit comporter 3 à 160 caractères : lettres, chiffres ou . _ : / -",
  holdBlocks:"Un gel actif bloque l'approbation d'élimination de son flux.",
  choose:"Choisir",streamPick:"Flux d'enregistrements",streamUnread:"Les flux n'ont pas pu être listés. Saisissez la référence du flux.",noSubject:"Aucun patient concerné",
  actor:"Acteur",anyValue:"Tous",after:"Enregistré à partir du",before:"Enregistré jusqu'au",bounded:"Les filtres portent sur les 100 derniers événements lus, pas sur tout le journal d'audit.",
  codeHint:"Code en majuscules, par exemple AUDIT_REVIEW.",codeError:"Saisissez un code en majuscules (lettres, chiffres, tiret bas).",streamError:"Choisissez le flux.",
  subjectError:"Choisissez le patient.",rangeError:"Saisissez une séquence initiale d'au moins 1 et une séquence finale non antérieure (écart de 10000 au plus).",
  expiryError:"Saisissez une date et une heure futures.",rescindReason:"Code du motif de levée",sourceId:"Source",manifestHash:"SHA-256 du manifeste",
  filters:"Filtres de recherche",scope:"Périmètre",release:"Destinataire et expiration",holdForm:"Gel",none2:"Aucune demande enregistrée.",noHolds:"Aucune mesure de conservation enregistrée.",
  related:"Examiner les événements liés",created:"Demandée le",range:"Séquences",streamRef:"Flux"
 }
} as const;
type Fields={
 streamId:string;subject:string;filter:string;purpose:string;recipient:string;
 fromSequence:string;toSequence:string;expiresAt:string;policy:string;reason:string;
 authorityRef:string;provSubject:string;patient:string;actor:string;action:string;outcome:string;after:string;before:string;rescindReason:string
};
const initial:Fields={streamId:"",subject:"",filter:"",purpose:"AUDIT_REVIEW",recipient:"REGULATOR",
 fromSequence:"1",toSequence:"1",expiresAt:"",policy:"REVIEW_REQUIRED",reason:"AUDIT_REQUEST",authorityRef:"",provSubject:"",patient:"",actor:"",action:"",outcome:"",after:"",before:"",rescindReason:"AUDIT_REQUEST"};
function Input({label,value,onChange,lang,type="text",hint,error,required=true}:{label:string;value:string;
 onChange:(text:string)=>void;lang:Locale;type?:string;hint?:string;error?:string|null;required?:boolean}){
 if(type==="datetime-local"){
  return <Field label={label} lang={lang} required={required} hint={hint} error={error}><FacilityDateTimeInput lang={lang} required={required} value={value} onChange={onChange}/></Field>;
 }
 return <Field label={label} lang={lang} required={required} hint={hint} error={error}><input value={value} type={type}
  onChange={event=>onChange(event.target.value)} autoComplete="off" spellCheck={false}/></Field>;
}
/** A stream picked from the latest events; the typed reference appears only when that list cannot be read. */
function StreamField({value,onChange,events,failed,name,lang,error}:{value:string;onChange:(v:string)=>void;events:EventRow[];
 failed:boolean;name:(id:unknown)=>string;lang:Locale;error?:string|null}){
 const t=texts[lang];
 if(failed)return <Input lang={lang} label={t.stream} hint={t.streamUnread} value={value} onChange={v=>onChange(v.trim())} error={error}/>;
 const latest=new Map<string,EventRow>();
 for(const e of events)if(!latest.has(e.stream_id))latest.set(e.stream_id,e);
 return <Field label={t.streamPick} lang={lang} required error={error}><select value={value} onChange={e=>onChange(e.target.value)}>
  <option value="">{t.choose}</option>
  {[...latest.values()].map(e=><option key={e.stream_id} value={e.stream_id}>{streamLabel(e.stream_id,events,name,lang)}</option>)}
 </select></Field>;
}
function streamLabel(stream:string,events:EventRow[],name:(id:unknown)=>string,lang:Locale){
 const e=events.find(x=>x.stream_id===stream);
 if(!e)return stream.slice(0,8);
 return (e.subject_ref?name(e.subject_ref):texts[lang].noSubject)+" · "+codeLabel(e.action,lang)+" · "+showTime(e.recorded_at)+" · "+stream.slice(0,8);
}
type ProvRow={id:string;stream_id:string;sequence:number;source_id:string;source_actor:string;action:string;
 outcome:string;payload_sha256:string;event_sha256:string;occurred_at:string};
const PAGE=25;
const NAV_ICONS={"M34-S01":Search,"M34-S02":FileText,"M34-S03":History,"M34-S04":Download,"M34-S05":Lock} as const;
function NavIcon({id}:{id:Screen}){const I=NAV_ICONS[id];return <I aria-hidden="true"/>;}
const authorityOk=(v:string)=>/^[A-Za-z0-9._:\/-]{3,160}$/.test(v);
function Confirm({open,message,title,yes,no,onYes,onNo}:{open:boolean;message:string;title:string;yes:string;
 no:string;onYes:()=>void;onNo:()=>void}){
 const ref=useRef<HTMLDialogElement>(null);
 const id=useId();
 useEffect(()=>{
  const d=ref.current;if(!d)return;
  if(open&&!d.open){if(typeof d.showModal==="function")d.showModal();else d.setAttribute("open","");}
  if(!open&&d.open){if(typeof d.close==="function")d.close();else d.removeAttribute("open");}
 },[open]);
 return <dialog onKeyDown={containDialogFocus} ref={ref} className={styles.dialog} aria-labelledby={id} onCancel={e=>{e.preventDefault();onNo();}}>
  <h3 id={id}>{title}</h3><p>{message}</p>
  <div className={styles.actions}><button type="button" className={actions.secondary} autoFocus onClick={onNo}><X aria-hidden="true"/>{no}</button>
   <button type="button" onClick={onYes}><Check aria-hidden="true"/>{yes}</button></div>
 </dialog>;
}
export function AuditWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();
 const [form,setForm]=useState<Fields>(initial);
 const [records,setRecords]=useState<EventRow[]>([]);
 const [requests,setRequests]=useState<RequestRow[]>([]);
 const [holds,setHolds]=useState<HoldRow[]>([]);
 const [selectedEvent,setSelectedEvent]=useState<EventRow|null>(null);
 const [selectedRequest,setSelectedRequest]=useState<RequestRow|null>(null);
 const [detail,setDetail]=useState<EventRow|null>(null);
 const [chain,setChain]=useState<ChainStatus|null>(null);
 const [manifest,setManifest]=useState<IntegrityManifest|null>(null);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [notice,setNotice]=useState("");
 const [busy,setBusy]=useState(false);
 const [holdPage,setHoldPage]=useState(0);
 const [holdMore,setHoldMore]=useState(false);
 const [prov,setProv]=useState<ProvRow[]|null>(null);
 const [provPage,setProvPage]=useState(0);
 const [provMore,setProvMore]=useState(false);
 const [pending,setPending]=useState<{message:string;run:()=>void}|null>(null);
 const [tried,setTried]=useState(false);
 const [pool,setPool]=useState<EventRow[]>([]);
 const [poolFailed,setPoolFailed]=useState(false);
 const [attempted,setAttempted]=useState<""|"prov"|"hold"|"retention"|"export"|"review">("");
 const name=usePatientNames([...pool,...records].map(e=>e.subject_ref));
 const t=texts[lang];
 const labels=screens.find(s=>s.id===screen)!;
 const change=(field:keyof Fields)=>(v:string)=>setForm(x=>({...x,[field]:v}));
 const collection=screen==="M34-S04"?"exports":screen==="M34-S05"?"retention/reviews":"events";
 const refresh=useCallback(async()=>{
  const result=await call<EventRow[]|RequestRow[]>("GET",collection,{query:{limit:collection==="events"?100:50}});
  if(!result.ok){
   setState(result.status===401?"signin":result.status===403?"forbidden":"error");
   setNotice(result.code);setRecords([]);setRequests([]);setSelectedRequest(null);setSelectedEvent(null);
   return;
  }
  if(collection==="events"){setRecords(result.data as EventRow[]);setPool(result.data as EventRow[]);setPoolFailed(false);}
  else{
   setRequests(result.data as RequestRow[]);
   const events=await call<EventRow[]>("GET","events",{query:{limit:100}});
   setPool(events.ok?events.data:[]);setPoolFailed(!events.ok);
  }
  if(screen==="M34-S05"){
   const h=await call<HoldRow[]>("GET","retention/holds",{query:{limit:PAGE+1,offset:holdPage*PAGE}});
   if(h.ok){setHolds(h.data.slice(0,PAGE));setHoldMore(h.data.length>PAGE);}
   else{setState(h.status===403?"forbidden":"error");setNotice(h.code);return;}
  }
  setState("ready");
 },[collection,screen,holdPage]);
 useEffect(()=>{void refresh();},[refresh]);
 const action=async(route:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice("");
  try{
   const r=await call<{id:string;status:string;version:number}>("POST",route,{body});
   if(!r.ok){setNotice(t.error+codeLabel(r.code,lang));return;}
   await refresh();setNotice(t.success);
   setSelectedRequest(null);
  }finally{setBusy(false);}
 };
 const inspect=async(record:EventRow)=>{
  setSelectedEvent(record);setDetail(null);
  const result=await call<EventRow>("GET","events/"+record.id);
  if(result.ok)setDetail(result.data);
  else setNotice(t.error+codeLabel(result.code,lang));
 };
 const verify=async(stream=form.streamId)=>{
  if(!uuid.test(stream)){setNotice(t.invalid);return;}
  setBusy(true);setChain(null);
  try{
   const result=await call<ChainStatus>("GET","streams/"+stream+"/verify");
   if(result.ok)setChain(result.data);else setNotice(t.error+codeLabel(result.code,lang));
  }finally{setBusy(false);}
 };
 const timeline=async(stream=form.streamId)=>{
  if(!uuid.test(stream)){setNotice(t.invalid);return;}
  setBusy(true);
  try{
   const r=await call<EventRow[]>("GET","streams/"+stream+"/timeline",{query:{limit:100}});
   if(r.ok)setRecords(r.data);else setNotice(t.error+codeLabel(r.code,lang));
  }finally{setBusy(false);}
 };
 const requestExport=()=>{
  setAttempted("export");
  const from=Number(form.fromSequence),to=Number(form.toSequence);
  if(!uuid.test(form.streamId)||!code.test(form.purpose)||!code.test(form.recipient)||
   !Number.isSafeInteger(from)||from<1||!Number.isSafeInteger(to)||to<from||to-from>10000||
   !form.expiresAt||Date.parse(form.expiresAt)<=Date.now()){
   setNotice(t.invalid);return;
  }
  void action("exports",{streamId:form.streamId,purpose:form.purpose,recipient:form.recipient,
   fromSequence:from,toSequence:to,expiresAt:new Date(form.expiresAt).toISOString()});
 };
 const searchProv=async(page:number)=>{
  setAttempted("prov");
  if(!uuid.test(form.provSubject.trim())){setNotice(t.invalid);return;}
  setBusy(true);
  try{
   const r=await call<ProvRow[]>("GET","subjects/"+form.provSubject.trim()+"/provenance",
    {query:{limit:PAGE+1,offset:page*PAGE}});
   if(r.ok){setProv(r.data.slice(0,PAGE));setProvMore(r.data.length>PAGE);setProvPage(page);setNotice("");}
   else{setProv(null);setNotice(t.error+codeLabel(r.code,lang));}
  }finally{setBusy(false);}
 };
 const placeHold=()=>{
  setTried(true);setAttempted("hold");
  if(!uuid.test(form.streamId)||!code.test(form.reason)||!authorityOk(form.authorityRef)){setNotice(t.invalid);return;}
  void action("retention/holds",{streamId:form.streamId,reason:form.reason,authorityRef:form.authorityRef});
 };
 const requestRetention=()=>{
  setAttempted("retention");
  if(!uuid.test(form.streamId)||!code.test(form.policy)||!code.test(form.reason)){
   setNotice(t.invalid);return;
  }
  void action("retention/reviews",{streamId:form.streamId,policy:form.policy,reason:form.reason});
 };
 const review=(approve:boolean)=>{
  if(!selectedRequest){setNotice(t.noSelection);return;}
  setAttempted("review");
  if(!code.test(form.reason)){setNotice(t.invalid);return;}
  const route=(screen==="M34-S04"?"exports/":"retention/reviews/")+selectedRequest.id+"/review";
  const body={expectedVersion:selectedRequest.version,approve,reason:form.reason};
  setPending({message:t.approveConfirm,run:()=>void action(route,body)});
 };
 const viewManifest=async()=>{
  if(!selectedRequest||selectedRequest.status!=="APPROVED")return;
  setManifest(null);
  const r=await call<IntegrityManifest>("GET","exports/"+selectedRequest.id+"/manifest");
  if(r.ok)setManifest(r.data);else setNotice(t.error+codeLabel(r.code,lang));
 };
 const instant=(v:string)=>v?Date.parse(v):NaN;
 const eventList=records.filter(r=>(screen!=="M34-S01"||(
   (!form.patient||r.subject_ref===form.patient)&&(!form.actor||r.source_actor===form.actor)&&
   (!form.action||r.action===form.action)&&(!form.outcome||r.outcome===form.outcome)&&
   (!form.after||Date.parse(r.recorded_at)>=instant(form.after))&&(!form.before||Date.parse(r.recorded_at)<=instant(form.before))))&&
   (!form.filter||[r.action,r.outcome,r.subject_ref||"",r.stream_id].some(x=>x.toLowerCase().includes(form.filter.toLowerCase()))));
 const options=(key:"subject_ref"|"source_actor"|"action"|"outcome")=>[...new Set(pool.map(e=>e[key]).filter(Boolean))] as string[];
 const pick=(key:"patient"|"actor"|"action"|"outcome",label:string,values:string[],text:(v:string)=>string)=>
  <Field label={label} lang={lang}><select value={form[key]} onChange={e=>change(key)(e.target.value)}><option value="">{t.anyValue}</option>
   {values.map(v=><option key={v} value={v}>{text(v)}</option>)}</select></Field>;
 const codeInput=(key:"purpose"|"recipient"|"policy"|"reason"|"rescindReason",label:string,owner:typeof attempted)=>
  <Input lang={lang} label={label} hint={t.codeHint} value={form[key]} onChange={v=>change(key)(v.toUpperCase())}
   error={owner&&attempted===owner&&!code.test(form[key])?t.codeError:null}/>;
 const stream=(owner:typeof attempted)=><StreamField lang={lang} value={form.streamId} onChange={change("streamId")} events={pool} failed={poolFailed}
  name={name} error={owner&&attempted===owner&&!uuid.test(form.streamId)?t.streamError:null}/>;
 const from=Number(form.fromSequence),to=Number(form.toSequence);
 const rangeBad=attempted==="export"&&(!Number.isSafeInteger(from)||from<1||!Number.isSafeInteger(to)||to<from||to-from>10000);
 const detailLabel:Record<string,string>={subject_ref:t.subject,action:t.action,outcome:t.outcome,sequence:t.sequence,recorded_at:t.recorded,
  occurred_at:t.recorded,payload_sha256:t.input,event_sha256:t.hash,previous_sha256:t.previous,source_actor:t.actor,source_id:t.sourceId,
  source_event_id:t.source,stream_id:t.streamRef};
 const detailValue=(key:string,value:unknown)=>key==="subject_ref"&&value?name(value):key==="action"||key==="outcome"?codeLabel(String(value),lang):
  (key==="recorded_at"||key==="occurred_at")&&value?showTime(String(value),{seconds:true}):String(value??"—");
 const shown=detail||selectedEvent;
 return <section className={styles.workbench} aria-label={labels[lang]}>
  <div className={styles.head}><div>

   <h1 data-module-id="M34" data-screen-id={screen}>{labels[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang}
    onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
  </div>
  <p className={styles.notice} role="note">{t.warning} {t.notProven}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Tâches d’audit":"Audit tasks"}>{screens.map(s=>
   <Link data-screen-id={s.id} key={s.id} href={screenPath(s.id)}
    aria-current={screen===s.id?"page":undefined}><NavIcon id={s.id}/>{s[lang]}</Link>)}</nav>
  <div className={styles.toolbar}><h2>{t.title}</h2>
   <button type="button" onClick={()=>void refresh()} disabled={busy}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  {state==="loading"&&<p role="status">{t.loading}</p>}
  {state==="signin"&&<p role="alert"><a href="/login?workspace=operations">{t.signIn}</a></p>}
  {state==="forbidden"&&<p role="alert">{t.noAccess}</p>}
  {state==="error"&&<p role="alert">{t.failed} ({codeLabel(notice,lang)})</p>}
  {state==="ready"&&<>
   {["M34-S01","M34-S02","M34-S03"].includes(screen)&&<div className={styles.panel}>
    {screen==="M34-S01"&&<form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}>
     <FormSection legend={t.filters} columns={2} note={t.bounded}>
      {pick("patient",t.subject,options("subject_ref"),v=>name(v))}
      {pick("actor",t.actor,options("source_actor"),v=>v.slice(0,8))}
      {pick("action",t.action,options("action"),v=>codeLabel(v,lang))}
      {pick("outcome",t.outcome,options("outcome"),v=>codeLabel(v,lang))}
      <Input lang={lang} required={false} type="datetime-local" label={t.after} value={form.after} onChange={change("after")}/>
      <Input lang={lang} required={false} type="datetime-local" label={t.before} value={form.before} onChange={change("before")}/>
      <Input lang={lang} required={false} label={t.search} value={form.filter} onChange={change("filter")}/>
     </FormSection></form>}
    {screen==="M34-S03"&&<div className="form-stack">
     {stream("")}
     <div className={styles.actions}>
      <button type="button" disabled={busy||!form.streamId} onClick={()=>void timeline()}><History aria-hidden="true"/>{t.timeline}</button>
      <button type="button" className={actions.secondary} disabled={busy||!form.streamId} onClick={()=>void verify()}><ShieldCheck aria-hidden="true"/>{t.verify}</button>
     </div></div>}
    {screen==="M34-S03"&&<section aria-labelledby="prov-h">
     <h3 id="prov-h">{t.provTitle}</h3>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void searchProv(0);}}>
      <SubjectPicker id="m34-prov-subject" lang={lang} label={t.provSubject} value={form.provSubject} onChange={change("provSubject")}
       error={attempted==="prov"&&!uuid.test(form.provSubject.trim())?t.subjectError:null}/>
      <FormActions primary={t.provRun} busy={busy} icon={<Search aria-hidden="true"/>}/>
     </form>
     {prov&&(prov.length===0?<p className={styles.muted} role="status">{t.provEmpty}</p>:
      <div className={styles.tableWrap}><table className={styles.table}>
       <caption>{t.provTitle}</caption>
       <thead><tr><th scope="col">{t.recorded}</th><th scope="col">{t.stream}</th><th scope="col">{t.sequence}</th>
        <th scope="col">{t.action}</th><th scope="col">{t.outcome}</th><th scope="col">{t.sourceActor}</th>
        <th scope="col">{t.hash}</th></tr></thead>
       <tbody>{prov.map(r=><tr key={r.id}>
        <td>{showTime(r.occurred_at,{seconds:true})}</td><td>{streamLabel(r.stream_id,pool,name,lang)}</td>
        <td>{r.sequence}</td><td>{codeLabel(r.action,lang)}</td><td>{codeLabel(r.outcome,lang)}</td><td><code>{r.source_actor.slice(0,8)}</code></td>
        <td><code>{r.event_sha256.slice(0,16)}…</code></td></tr>)}</tbody>
      </table></div>)}
     {prov&&<nav className={styles.actions} aria-label={t.page}>
      <button type="button" disabled={busy||provPage===0} onClick={()=>void searchProv(provPage-1)}><ChevronLeft aria-hidden="true"/>{t.prevPage}</button>
      <span aria-live="polite">{t.page} {provPage+1}</span>
      <button type="button" disabled={busy||!provMore} onClick={()=>void searchProv(provPage+1)}><ChevronRight aria-hidden="true"/>{t.nextPage}</button>
     </nav>}
    </section>}
    {chain&&<p className={chain.verified?styles.success:styles.error} role="status">
     {chain.verified?t.good:t.bad} ({chain.count})</p>}
    {eventList.length===0?<p className={styles.muted}>{t.none}</p>:
     <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">{t.open}</th><th scope="col">{t.subject}</th><th scope="col">{t.action}</th>
       <th scope="col">{t.outcome}</th><th scope="col">{t.sequence}</th>
       <th scope="col">{t.recorded}</th></tr></thead>
      <tbody>{eventList.map(e=><tr key={e.id}>
       <td><button type="button" aria-pressed={selectedEvent?.id===e.id}
        className={actions.secondary} aria-label={t.open+" "+codeLabel(e.action,lang)+" "+e.sequence}
        onClick={()=>void inspect(e)}><Eye aria-hidden="true"/>{t.open}</button></td>
       <td>{e.subject_ref?name(e.subject_ref):t.noSubject}</td>
       <td>{codeLabel(e.action,lang)}</td><td>{codeLabel(e.outcome,lang)}</td><td>{e.sequence}</td>
       <td>{showTime(e.recorded_at,{seconds:true})}</td>
      </tr>)}</tbody>
     </table></div>}
    {shown&&<div className={styles.details}>
     <h3>{t.details}</h3><dl>
      {Object.entries(shown).filter(([key])=>detailLabel[key]).map(([key,value])=><div key={key}>
       <dt>{detailLabel[key]}</dt><dd>{detailValue(key,value)}</dd>
      </div>)}</dl>
     <div className={styles.actions}>
      <button type="button" disabled={busy} onClick={()=>void timeline(shown.stream_id)}><History aria-hidden="true"/>{t.related}</button>
      <button type="button" className={actions.secondary} disabled={busy} onClick={()=>void verify(shown.stream_id)}><ShieldCheck aria-hidden="true"/>{t.verify}</button>
     </div></div>}
   </div>}
   {screen==="M34-S04"&&<div className={styles.panel}>
    <h2>{t.export}</h2><p className={styles.muted}>{t.notSigned}</p>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();requestExport();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.scope} columns={2}>
      {stream("export")}{codeInput("purpose",t.purpose,"export")}
      <Input lang={lang} label={t.from} type="number" value={form.fromSequence} onChange={change("fromSequence")} error={rangeBad?t.rangeError:null}/>
      <Input lang={lang} label={t.to} type="number" value={form.toSequence} onChange={change("toSequence")} error={rangeBad?t.rangeError:null}/>
     </FormSection>
     <FormSection legend={t.release} columns={2}>
      {codeInput("recipient",t.recipient,"export")}
      <Input lang={lang} label={t.expires} type="datetime-local" value={form.expiresAt} onChange={change("expiresAt")}
       error={attempted==="export"&&!(Date.parse(form.expiresAt)>Date.now())?t.expiryError:null}/>
     </FormSection>
     <FormActions primary={t.request} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
    </form>
    <h3>{t.review}</h3>
    {requests.length===0?<p className={styles.muted} role="status">{t.none2}</p>:<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th scope="col">{t.select}</th><th scope="col">{t.purpose}</th><th scope="col">{t.recipient}</th><th scope="col">{t.range}</th><th scope="col">{t.status}</th></tr></thead>
     <tbody>{[...requests].sort((a,b)=>Number(b.status==="PROPOSED")-Number(a.status==="PROPOSED")).map(e=><tr key={e.id}>
      <td><button type="button" className={actions.secondary} aria-pressed={selectedRequest?.id===e.id}
       onClick={()=>{setSelectedRequest(e);setManifest(null);}}><Eye aria-hidden="true"/>{streamLabel(e.stream_id,pool,name,lang)}</button></td>
      <td>{codeLabel(e.purpose,lang)}</td><td>{codeLabel(e.recipient,lang)}</td><td>{e.from_sequence}–{e.to_sequence}</td><td>{codeLabel(e.status,lang)}</td>
     </tr>)}</tbody></table></div>}
    {selectedRequest&&<div className={styles.review}>
     <p>{t.selected}: {streamLabel(selectedRequest.stream_id,pool,name,lang)} ({codeLabel(selectedRequest.status,lang)}){selectedRequest.expires_at?" · "+t.expires+" "+showTime(selectedRequest.expires_at):""}</p>
     {selectedRequest.status==="PROPOSED"&&<>
      {codeInput("reason",t.reason,"review")}
      <div className={styles.actions}>
       <button type="button" disabled={busy} onClick={()=>review(true)}><Check aria-hidden="true"/>{t.approve}</button>
       <button type="button" className={actions.secondary} disabled={busy} onClick={()=>review(false)}><X aria-hidden="true"/>{t.deny}</button>
      </div></>}
     {selectedRequest.status==="APPROVED"&&<button type="button" onClick={()=>void viewManifest()}><FileText aria-hidden="true"/>
      {t.manifest}</button>}
     {manifest&&<div className={styles.details}>
      <p className={manifest.signedObjectStatus==="NOT_CONNECTED"?styles.error:styles.alert} role="alert">
       <strong>{t.signedLabel}: {manifest.signedObjectStatus}</strong>{" "}
       {manifest.signedObjectStatus==="NOT_CONNECTED"?t.signedNOT_CONNECTED:t.signedOther+manifest.signedObjectStatus}</p>
      <dl>
       <div><dt>{t.manifestHash}</dt><dd><code>{manifest.manifestSha256}</code></dd></div>
       <div><dt>{t.streamRef}</dt><dd>{streamLabel(manifest.streamId,pool,name,lang)}</dd></div>
       <div><dt>{t.clinicalExported}</dt><dd>{manifest.clinicalDataExported?t.yes:t.no}</dd></div>
       <div><dt>{t.expires}</dt><dd>{showTime(manifest.validUntil,{seconds:true})}</dd></div>
      </dl></div>}
    </div>}
   </div>}
   {screen==="M34-S05"&&<div className={styles.panel}>
    <h2>{t.holds}</h2><p className={styles.muted}>{t.noDelete}</p>
    {codeInput("rescindReason",t.rescindReason,"")}
    {holds.length===0?<p className={styles.muted} role="status">{t.noHolds}</p>:<div className={styles.tableWrap}><table className={styles.table}>
     <caption>{t.holds}</caption>
     <thead><tr><th scope="col">{t.stream}</th><th scope="col">{t.reason}</th><th scope="col">{t.authorityRef}</th>
      <th scope="col">{t.status}</th><th scope="col">{t.review}</th></tr></thead>
     <tbody>{holds.map(h=><tr key={h.hold_id}>
      <td>{streamLabel(h.stream_id,pool,name,lang)}</td><td>{codeLabel(h.reason,lang)}</td><td>{h.authority_ref}</td>
      <td>{h.rescinded_at?t.holdEnded:t.holdActive}</td>
      <td>{!h.rescinded_at&&<button type="button" disabled={busy}
       className={actions.secondary} aria-label={t.rescind+" "+h.authority_ref}
       onClick={()=>setPending({message:t.rescindConfirm,
        run:()=>void action("retention/holds/"+h.hold_id+"/rescind",{reason:form.rescindReason})})}><Undo2 aria-hidden="true"/>{t.rescind}</button>}</td>
     </tr>)}</tbody>
    </table></div>}
    <nav className={styles.actions} aria-label={t.page}>
     <button type="button" disabled={busy||holdPage===0} onClick={()=>setHoldPage(holdPage-1)}><ChevronLeft aria-hidden="true"/>{t.prevPage}</button>
     <span aria-live="polite">{t.page} {holdPage+1}</span>
     <button type="button" disabled={busy||!holdMore} onClick={()=>setHoldPage(holdPage+1)}><ChevronRight aria-hidden="true"/>{t.nextPage}</button>
    </nav>
    <p className={styles.muted}>{t.holdBlocks}</p>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();placeHold();}}>
     <h3>{t.placeHold}</h3><RequiredNote lang={lang}/>
     <FormSection legend={t.holdForm} columns={2}>
      {stream("hold")}{codeInput("reason",t.reason,"hold")}
      <Field label={t.authorityRef} lang={lang} required error={tried&&!authorityOk(form.authorityRef)?t.invalidAuthority:null}>
       <input value={form.authorityRef} onChange={e=>change("authorityRef")(e.target.value)} autoComplete="off"
        spellCheck={false} aria-invalid={tried&&!authorityOk(form.authorityRef)||undefined}/></Field>
     </FormSection>
     <FormActions primary={t.placeHold} busyLabel={t.busy} busy={busy} icon={<Lock aria-hidden="true"/>}/>
    </form>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();requestRetention();}}>
     <h3>{t.retention}</h3>
     <FormSection legend={t.review} columns={2}>
      {stream("retention")}{codeInput("policy",t.policy,"retention")}{codeInput("reason",t.reason,"retention")}
     </FormSection>
     <FormActions primary={t.request} busyLabel={t.busy} busy={busy} icon={<Send aria-hidden="true"/>}/>
    </form>
    {requests.length===0?<p className={styles.muted} role="status">{t.none2}</p>:<div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th scope="col">{t.select}</th><th scope="col">{t.policy}</th><th scope="col">{t.reason}</th><th scope="col">{t.status}</th></tr></thead>
     <tbody>{[...requests].sort((a,b)=>Number(b.status==="PROPOSED")-Number(a.status==="PROPOSED")).map(e=><tr key={e.id}>
      <td><button type="button" className={actions.secondary} aria-pressed={selectedRequest?.id===e.id}
       onClick={()=>setSelectedRequest(e)}><Eye aria-hidden="true"/>{streamLabel(e.stream_id,pool,name,lang)}</button></td>
      <td>{codeLabel(e.policy,lang)}</td><td>{codeLabel(e.reason,lang)}</td><td>{codeLabel(e.status,lang)}</td></tr>)}</tbody>
    </table></div>}
    {selectedRequest?.status==="PROPOSED"&&<div className={styles.review}>
     <p>{t.selected}: {streamLabel(selectedRequest.stream_id,pool,name,lang)}</p>
     {codeInput("reason",t.reason,"review")}
     <div className={styles.actions}>
      <button type="button" disabled={busy} onClick={()=>review(true)}><Check aria-hidden="true"/>{t.approve}</button>
      <button type="button" className={actions.secondary} disabled={busy} onClick={()=>review(false)}><X aria-hidden="true"/>{t.deny}</button>
     </div></div>}
   </div>}
  </>}
  {notice&&state==="ready"&&<p className={styles.alert} role="status" aria-live="polite">{notice}</p>}
  <Confirm open={pending!==null} message={pending?.message||""} title={t.confirmTitle} yes={t.confirm} no={t.cancel}
   onNo={()=>setPending(null)} onYes={()=>{const p=pending;setPending(null);p?.run();}}/>
  <p className={styles.footer}>{t.notProven} {t.noDelete}</p>
 </section>;
}

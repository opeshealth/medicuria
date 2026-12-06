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
  holdBlocks:"An active hold blocks disposal approval for its stream."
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
  holdBlocks:"Un gel actif bloque l'approbation d'élimination de son flux."
 }
} as const;
type Fields={
 streamId:string;subject:string;filter:string;purpose:string;recipient:string;
 fromSequence:string;toSequence:string;expiresAt:string;policy:string;reason:string;
 authorityRef:string;provSubject:string
};
const initial:Fields={streamId:"",subject:"",filter:"",purpose:"AUDIT_REVIEW",recipient:"REGULATOR",
 fromSequence:"1",toSequence:"1",expiresAt:"",policy:"REVIEW_REQUIRED",reason:"AUDIT_REQUEST",authorityRef:"",provSubject:""};
function Field({label,value,onChange,type="text"}:{label:string;value:string;
 onChange:(text:string)=>void;type?:string}){
 return <label className={styles.field}>{label}<input value={value} type={type}
  onChange={event=>onChange(event.target.value)} autoComplete="off" spellCheck={false}/></label>;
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
  <div className={styles.actions}><button type="button" autoFocus onClick={onNo}><X aria-hidden="true"/>{no}</button>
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
 const t=texts[lang];
 const labels=screens.find(s=>s.id===screen)!;
 const change=(field:keyof Fields)=>(v:string)=>setForm(x=>({...x,[field]:v}));
 const collection=screen==="M34-S04"?"exports":screen==="M34-S05"?"retention/reviews":"events";
 const refresh=useCallback(async()=>{
  const result=await call<EventRow[]|RequestRow[]>("GET",collection,{query:{limit:50}});
  if(!result.ok){
   setState(result.status===401?"signin":result.status===403?"forbidden":"error");
   setNotice(result.code);setRecords([]);setRequests([]);setSelectedRequest(null);setSelectedEvent(null);
   return;
  }
  if(collection==="events")setRecords(result.data as EventRow[]);
  else setRequests(result.data as RequestRow[]);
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
 const verify=async()=>{
  if(!uuid.test(form.streamId)){setNotice(t.invalid);return;}
  setBusy(true);setChain(null);
  try{
   const result=await call<ChainStatus>("GET","streams/"+form.streamId+"/verify");
   if(result.ok)setChain(result.data);else setNotice(t.error+codeLabel(result.code,lang));
  }finally{setBusy(false);}
 };
 const timeline=async()=>{
  if(!uuid.test(form.streamId)){setNotice(t.invalid);return;}
  setBusy(true);
  try{
   const r=await call<EventRow[]>("GET","streams/"+form.streamId+"/timeline",{query:{limit:100}});
   if(r.ok)setRecords(r.data);else setNotice(t.error+codeLabel(r.code,lang));
  }finally{setBusy(false);}
 };
 const requestExport=()=>{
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
  setTried(true);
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
  setTried(true);
  if(!uuid.test(form.streamId)||!code.test(form.reason)||!authorityOk(form.authorityRef)){setNotice(t.invalid);return;}
  void action("retention/holds",{streamId:form.streamId,reason:form.reason,authorityRef:form.authorityRef});
 };
 const requestRetention=()=>{
  if(!uuid.test(form.streamId)||!code.test(form.policy)||!code.test(form.reason)){
   setNotice(t.invalid);return;
  }
  void action("retention/reviews",{streamId:form.streamId,policy:form.policy,reason:form.reason});
 };
 const review=(approve:boolean)=>{
  if(!selectedRequest){setNotice(t.noSelection);return;}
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
 const eventList=records.filter(r=>!form.filter||
   [r.action,r.outcome,r.subject_ref||"",r.stream_id].some(x=>x.toLowerCase().includes(form.filter.toLowerCase())));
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
    {screen==="M34-S01"&&<Field label={t.search} value={form.filter} onChange={change("filter")}/>}
    {screen==="M34-S03"&&<div className={styles.fields}>
     <Field label={t.stream} value={form.streamId} onChange={change("streamId")}/>
     <div className={styles.actions}>
      <button type="button" disabled={busy} onClick={()=>void timeline()}><History aria-hidden="true"/>{t.timeline}</button>
      <button type="button" disabled={busy} onClick={()=>void verify()}><ShieldCheck aria-hidden="true"/>{t.verify}</button>
     </div></div>}
    {screen==="M34-S03"&&<section aria-labelledby="prov-h">
     <h3 id="prov-h">{t.provTitle}</h3>
     <form noValidate onSubmit={e=>{e.preventDefault();void searchProv(0);}}>
      <div className={styles.fields}>
       <label className={styles.field}>{t.provSubject}
        <input value={form.provSubject} onChange={e=>change("provSubject")(e.target.value)} autoComplete="off"
         spellCheck={false} aria-invalid={tried&&!uuid.test(form.provSubject.trim())||undefined}/></label>
      </div>
      <button type="submit" disabled={busy}><Search aria-hidden="true"/>{t.provRun}</button>
     </form>
     {prov&&(prov.length===0?<p className={styles.muted} role="status">{t.provEmpty}</p>:
      <div className={styles.tableWrap}><table className={styles.table}>
       <caption>{t.provTitle}</caption>
       <thead><tr><th scope="col">{t.recorded}</th><th scope="col">{t.stream}</th><th scope="col">{t.sequence}</th>
        <th scope="col">{t.action}</th><th scope="col">{t.outcome}</th><th scope="col">{t.sourceActor}</th>
        <th scope="col">{t.hash}</th></tr></thead>
       <tbody>{prov.map(r=><tr key={r.id}>
        <td>{showTime(r.occurred_at,{seconds:true})}</td><td><code>{r.stream_id.slice(0,8)}</code></td>
        <td>{r.sequence}</td><td>{codeLabel(r.action,lang)}</td><td>{codeLabel(r.outcome,lang)}</td><td>{r.source_actor}</td>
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
      <thead><tr><th scope="col">{t.open}</th><th scope="col">{t.action}</th>
       <th scope="col">{t.outcome}</th><th scope="col">{t.sequence}</th>
       <th scope="col">{t.recorded}</th></tr></thead>
      <tbody>{eventList.map(e=><tr key={e.id}>
       <td><button type="button" aria-pressed={selectedEvent?.id===e.id}
        onClick={()=>void inspect(e)}><Eye aria-hidden="true"/>{e.id.slice(0,8)}</button></td>
       <td>{codeLabel(e.action,lang)}</td><td>{codeLabel(e.outcome,lang)}</td><td>{e.sequence}</td>
       <td>{showTime(e.recorded_at,{seconds:true})}</td>
      </tr>)}</tbody>
     </table></div>}
    {(detail||selectedEvent)&&<div className={styles.details}>
     <h3>{t.details}</h3><dl>
      {Object.entries(detail||selectedEvent||{}).map(([key,value])=><div key={key}>
       <dt>{key.replaceAll("_"," ")}</dt><dd><code>{String(value??"—")}</code></dd>
      </div>)}</dl></div>}
   </div>}
   {screen==="M34-S04"&&<div className={styles.panel}>
    <h2>{t.export}</h2><p className={styles.muted}>{t.notSigned}</p>
    <form onSubmit={e=>{e.preventDefault();requestExport();}}>
     <div className={styles.fields}>
      <Field label={t.stream} value={form.streamId} onChange={change("streamId")}/>
      <Field label={t.purpose} value={form.purpose} onChange={change("purpose")}/>
      <Field label={t.recipient} value={form.recipient} onChange={change("recipient")}/>
      <Field label={t.from} type="number" value={form.fromSequence} onChange={change("fromSequence")}/>
      <Field label={t.to} type="number" value={form.toSequence} onChange={change("toSequence")}/>
      <Field label={t.expires} type="datetime-local" value={form.expiresAt} onChange={change("expiresAt")}/>
     </div><button type="submit" disabled={busy}><Send aria-hidden="true"/>{t.request}</button>
    </form>
    <h3>{t.review}</h3>
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.stream}</th><th>{t.status}</th><th>{t.version}</th></tr></thead>
     <tbody>{requests.map(e=><tr key={e.id}>
      <td><button type="button" aria-pressed={selectedRequest?.id===e.id}
       onClick={()=>{setSelectedRequest(e);setManifest(null);}}><Eye aria-hidden="true"/>{e.id.slice(0,8)}</button></td>
      <td><code>{e.stream_id.slice(0,12)}…</code></td><td>{codeLabel(e.status,lang)}</td><td>{e.version}</td>
     </tr>)}</tbody></table></div>
    {selectedRequest&&<div className={styles.review}>
     <p>{t.selected} — {selectedRequest.id} ({codeLabel(selectedRequest.status,lang)})</p>
     {selectedRequest.status==="PROPOSED"&&<>
      <Field label={t.reason} value={form.reason} onChange={change("reason")}/>
      <div className={styles.actions}>
       <button type="button" disabled={busy} onClick={()=>review(true)}><Check aria-hidden="true"/>{t.approve}</button>
       <button type="button" disabled={busy} onClick={()=>review(false)}><X aria-hidden="true"/>{t.deny}</button>
      </div></>}
     {selectedRequest.status==="APPROVED"&&<button type="button" onClick={()=>void viewManifest()}><FileText aria-hidden="true"/>
      {t.manifest}</button>}
     {manifest&&<div className={styles.details}>
      <p className={manifest.signedObjectStatus==="NOT_CONNECTED"?styles.error:styles.alert} role="alert">
       <strong>{t.signedLabel}: {manifest.signedObjectStatus}</strong>{" "}
       {manifest.signedObjectStatus==="NOT_CONNECTED"?t.signedNOT_CONNECTED:t.signedOther+manifest.signedObjectStatus}</p>
      <dl>
       <div><dt>manifest SHA-256</dt><dd><code>{manifest.manifestSha256}</code></dd></div>
       <div><dt>stream</dt><dd><code>{manifest.streamId}</code></dd></div>
       <div><dt>{t.clinicalExported}</dt><dd>{manifest.clinicalDataExported?t.yes:t.no}</dd></div>
       <div><dt>{t.expires}</dt><dd>{showTime(manifest.validUntil,{seconds:true})}</dd></div>
      </dl></div>}
    </div>}
   </div>}
   {screen==="M34-S05"&&<div className={styles.panel}>
    <h2>{t.holds}</h2><p className={styles.muted}>{t.noDelete}</p>
    <div className={styles.tableWrap}><table className={styles.table}>
     <caption>{t.holds}</caption>
     <thead><tr><th scope="col">{t.stream}</th><th scope="col">{t.reason}</th><th scope="col">{t.authorityRef}</th>
      <th scope="col">{t.status}</th><th scope="col">{t.review}</th></tr></thead>
     <tbody>{holds.map(h=><tr key={h.hold_id}>
      <td><code>{h.stream_id.slice(0,16)}…</code></td><td>{h.reason}</td><td>{h.authority_ref}</td>
      <td>{h.rescinded_at?t.holdEnded:t.holdActive}</td>
      <td>{!h.rescinded_at&&<button type="button" disabled={busy}
       aria-label={t.rescind+" "+h.hold_id.slice(0,8)}
       onClick={()=>setPending({message:t.rescindConfirm,
        run:()=>void action("retention/holds/"+h.hold_id+"/rescind",{reason:form.reason})})}><Undo2 aria-hidden="true"/>{t.rescind}</button>}</td>
     </tr>)}</tbody>
    </table></div>
    <nav className={styles.actions} aria-label={t.page}>
     <button type="button" disabled={busy||holdPage===0} onClick={()=>setHoldPage(holdPage-1)}><ChevronLeft aria-hidden="true"/>{t.prevPage}</button>
     <span aria-live="polite">{t.page} {holdPage+1}</span>
     <button type="button" disabled={busy||!holdMore} onClick={()=>setHoldPage(holdPage+1)}><ChevronRight aria-hidden="true"/>{t.nextPage}</button>
    </nav>
    <p className={styles.muted}>{t.holdBlocks}</p>
    <h3>{t.placeHold}</h3>
    <form noValidate onSubmit={e=>{e.preventDefault();placeHold();}}>
     <div className={styles.fields}>
      <Field label={t.stream} value={form.streamId} onChange={change("streamId")}/>
      <Field label={t.reason} value={form.reason} onChange={change("reason")}/>
      <label className={styles.field}>{t.authorityRef}
       <input value={form.authorityRef} onChange={e=>change("authorityRef")(e.target.value)} autoComplete="off"
        spellCheck={false} aria-invalid={tried&&!authorityOk(form.authorityRef)||undefined}/>
       {tried&&!authorityOk(form.authorityRef)&&<span className={styles.error}>{t.invalidAuthority}</span>}</label>
     </div><button type="submit" disabled={busy}><Lock aria-hidden="true"/>{t.placeHold}</button>
    </form>
    <h3>{t.retention}</h3>
    <form onSubmit={e=>{e.preventDefault();requestRetention();}}>
     <div className={styles.fields}>
      <Field label={t.stream} value={form.streamId} onChange={change("streamId")}/>
      <Field label={t.policy} value={form.policy} onChange={change("policy")}/>
      <Field label={t.reason} value={form.reason} onChange={change("reason")}/>
     </div><button type="submit" disabled={busy}><Send aria-hidden="true"/>{t.request}</button>
    </form>
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.status}</th><th>{t.version}</th></tr></thead>
     <tbody>{requests.map(e=><tr key={e.id}>
      <td><button type="button" aria-pressed={selectedRequest?.id===e.id}
       onClick={()=>setSelectedRequest(e)}><Eye aria-hidden="true"/>{e.id.slice(0,8)}</button></td>
      <td>{codeLabel(e.status,lang)}</td><td>{e.version}</td></tr>)}</tbody>
    </table></div>
    {selectedRequest?.status==="PROPOSED"&&<div className={styles.review}>
     <p>{t.selected}: {selectedRequest.id}</p>
     <Field label={t.reason} value={form.reason} onChange={change("reason")}/>
     <div className={styles.actions}>
      <button type="button" disabled={busy} onClick={()=>review(true)}><Check aria-hidden="true"/>{t.approve}</button>
      <button type="button" disabled={busy} onClick={()=>review(false)}><X aria-hidden="true"/>{t.deny}</button>
     </div></div>}
   </div>}
  </>}
  {notice&&state==="ready"&&<p className={styles.alert} role="status" aria-live="polite">{notice}</p>}
  <Confirm open={pending!==null} message={pending?.message||""} title={t.confirmTitle} yes={t.confirm} no={t.cancel}
   onNo={()=>setPending(null)} onYes={()=>{const p=pending;setPending(null);p?.run();}}/>
  <p className={styles.footer}>{t.notProven} {t.noDelete}</p>
 </section>;
}

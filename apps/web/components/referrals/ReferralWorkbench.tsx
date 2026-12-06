"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {EvidencePanel} from "../evidence/EvidencePanel";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {ArrowRightLeft,Ban,CalendarCheck,CheckCheck,ChevronRight,ChevronsDown,CircleCheck,CircleX,ClipboardCheck,FilePlus,FolderCheck,Link2,List,RefreshCw,RotateCcw,Send,ShieldCheck,TriangleAlert,Undo2,UserCheck} from "lucide-react";
import {api,uuid,code,hex,type Row,type History,type Detail,type Escalation,type Page} from "../../lib/referrals/client";
import baseStyles from "../../app/workforce/referrals/referrals.module.css";
import local from "./referral-workspace.module.css";
const styles:Record<string,string>={...baseStyles,root:baseStyles.root+" "+local.root,primaryAction:local.primaryAction};
export type Screen="M16-S01"|"M16-S02"|"M16-S03"|"M16-S04"|"M16-S05";
type Locale="en"|"fr";
const SCREEN_ICONS={"M16-S01":List,"M16-S02":FilePlus,"M16-S03":ClipboardCheck,"M16-S04":ArrowRightLeft,"M16-S05":CalendarCheck};
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M16-S01",en:"Referral worklist",fr:"Liste des références"},
 {id:"M16-S02",en:"Referral preparation",fr:"Préparation d'une référence"},
 {id:"M16-S03",en:"Referral acceptance review",fr:"Examen de l'acceptation"},
 {id:"M16-S04",en:"Transition handover",fr:"Transfert et remise du patient"},
 {id:"M16-S05",en:"Referral follow-up and closure",fr:"Suivi et clôture de la référence"}
];
/* Plain names for the record fields listed under "details". Display only; the keys themselves are never sent anywhere. */
const FIELD_NAMES:Record<string,[string,string]>={
 id:["Referral ID","ID de la référence"],patient_ref:["Patient reference","Référence du patient"],
 recipient_facility:["Receiving facility","Établissement destinataire"],reason_code:["Reason code","Code du motif"],
 summary_sha256:["Summary fingerprint","Empreinte du résumé"],status:["Status","Statut"],version:["Version","Version"],
 created_at:["Created","Créé le"],updated_at:["Updated","Mis à jour le"],urgency:["Urgency","Urgence"],
 response_deadline:["Response deadline","Délai de réponse"],owner_side:["Current owner","Responsable actuel"],
 openEscalations:["Open escalations","Escalades ouvertes"],lastTransitionReason:["Reason for last change","Motif du dernier changement"]
};
const fieldName=(key:string,lang:"en"|"fr")=>Object.hasOwn(FIELD_NAMES,key)?FIELD_NAMES[key][lang==="fr"?1:0]:key.replaceAll("_"," ");
const dictionary={
 en:{language:"Language",refresh:"Refresh",loading:"Loading",all:"All",subject:"Verified patient ID",recipient:"Receiving facility ID",
  reason:"Referral reason code",summary:"Clinician-signed summary SHA-256",
  consent:"Independent consent proof ID",proof:"External receiving/handover proof ID",
  create:"Prepare referral",authorize:"Authorize independently",send:"Send authorized referral",
  accept:"Record receiving acceptance",reject:"Record receiving rejection",
  transfer:"Confirm witnessed handover",attend:"Record verified attendance",
  close:"Close reviewed referral",cancel:"Cancel draft/authorized referral",
  work:"Live hospital referrals",select:"Select",status:"Status",time:"Created",
  detail:"Selected referral",history:"Transition history",empty:"No authorized referrals found.",
  invalid:"Enter valid IDs, reason codes, and 64-character SHA-256 digests.",
  denied:"Action denied: ",success:"Server accepted the action.",busy:"Processing",
  signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Referral service unavailable.",warning:"Only metadata and evidence digests are stored here. Actual clinical summaries and transfer consent are issued and verified by independent authorities.",
  caution:"Sender, receiving staff and handover must be independently authorized. No unverified clinical data are released.",
  review:"Use independently issued proof bound to this exact referral, patient and receiving facility.",
  noSelection:"Select a referral before an action.",notCertified:"Clinical referral release is not institutionally approved.",
  source:"Source status",to:"New status",version:"Version",
  withdraw:"Withdraw referral",withdrawReason:"Withdrawal reason code",reasonCol:"Reason",linkTitle:"Encounter / appointment link",
  encounter:"Encounter ID",appointment:"Appointment ID",bind:"Bind link (set once)",noLink:"Not linked.",
  escalations:"Escalations",escalate:"Raise escalation",level:"Level",ack:"Acknowledge",noEsc:"No escalations.",
  urgency:"Urgency",deadline:"Response deadline",owner:"Responsible side",attachments:"Attachments (one per line: document ID, kind code, SHA-256)",
  rejectReason:"Rejection reason code",capacity:"Capacity code",transport:"Transport code",risks:"Clinical risk codes (comma separated; empty if none)",
  outstanding:"Outstanding result codes (comma separated; empty if none)",advice:"Returned advice SHA-256",reopen:"Reopen as draft",reopenReason:"Reopen reason code",
  returned:"Rejected: responsibility is back with the referring team. Reopen or withdraw this referral.",recorded:"Recorded step data",
  more:"Load more",loadingDetail:"Loading detail",detailFailed:"Could not load detail: ",openEsc:"open"},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement",all:"Tous",subject:"Identifiant du patient vérifié",recipient:"Identifiant de l'établissement receveur",
  reason:"Code du motif de référence",summary:"Empreinte SHA-256 du résumé médical signé",
  consent:"Identifiant de preuve de consentement indépendante",proof:"Identifiant de preuve de réception/transfert",
  create:"Préparer la référence",authorize:"Autoriser indépendamment",send:"Envoyer la référence autorisée",
  accept:"Enregistrer l'acceptation",reject:"Enregistrer le refus",
  transfer:"Confirmer le transfert avec témoin",attend:"Enregistrer la présence vérifiée",
  close:"Clore la référence révisée",cancel:"Annuler la référence non finalisée",
  work:"Références hospitalières en temps réel",select:"Sélectionner",status:"État",time:"Créé",
  detail:"Référence sélectionnée",history:"Historique des transitions",empty:"Aucune référence autorisée.",
  invalid:"Saisissez des identifiants, des codes et des empreintes SHA-256 valides.",
  denied:"Action refusée : ",success:"Action acceptée par le serveur.",busy:"Traitement",
  signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service de référence indisponible.",warning:"Seules les métadonnées et empreintes sont stockées ici. Les résumés cliniques et consentements sont délivrés par des autorités indépendantes.",
  caution:"Le transfert exige des autorisations indépendantes. Aucune donnée clinique non vérifiée n'est divulguée.",
  review:"Utilisez une preuve indépendante liée à cette référence, au patient et au destinataire.",
  noSelection:"Choisissez une référence avant d'agir.",notCertified:"Le déploiement clinique n'est pas approuvé.",
  source:"État source",to:"Nouvel état",version:"Version",
  withdraw:"Retirer la référence",withdrawReason:"Code du motif de retrait",reasonCol:"Motif",linkTitle:"Lien consultation / rendez-vous",
  encounter:"Identifiant de la consultation",appointment:"Identifiant du rendez-vous",bind:"Lier (une seule fois)",noLink:"Aucun lien.",
  escalations:"Escalades",escalate:"Déclencher une escalade",level:"Niveau",ack:"Accuser réception",noEsc:"Aucune escalade.",
  urgency:"Urgence",deadline:"Date limite de réponse",owner:"Partie responsable",attachments:"Pièces jointes (une par ligne : Identifiant du document, code du type, SHA-256)",
  rejectReason:"Code du motif de refus",capacity:"Code de capacité",transport:"Code de transport",risks:"Codes de risque clinique (séparés par des virgules ; vide si aucun)",
  outstanding:"Codes des résultats en attente (séparés par des virgules ; vide si aucun)",advice:"SHA-256 de l'avis retourné",reopen:"Rouvrir en brouillon",reopenReason:"Code du motif de réouverture",
  returned:"Refusée : la responsabilité revient à l'équipe référente. Rouvrez ou retirez cette référence.",recorded:"Données enregistrées",
  more:"Charger plus",loadingDetail:"Chargement du détail",detailFailed:"Détail indisponible : ",openEsc:"ouvertes"}
} as const;
type Form={patientRef:string;recipientFacility:string;reasonCode:string;summarySha256:string;
 consentProofId:string;transitionProofId:string;withdrawReason:string;encounterRef:string;appointmentRef:string;escReason:string;escLevel:string;
 urgency:string;responseDeadline:string;attachments:string;rejectReason:string;capacity:string;transport:string;risks:string;outstanding:string;advice:string;reopenReason:string};
const initial:Form={patientRef:"",recipientFacility:"",reasonCode:"SPECIALIST_REVIEW",
 summarySha256:"",consentProofId:"",transitionProofId:"",withdrawReason:"",encounterRef:"",appointmentRef:"",escReason:"",escLevel:"URGENT",
 urgency:"ROUTINE",responseDeadline:"",attachments:"",rejectReason:"",capacity:"",transport:"",risks:"",outstanding:"",advice:"",reopenReason:""};
const codeList=(value:string)=>value.split(",").map(x=>x.trim()).filter(Boolean);
function Field({label,value,onChange}:{label:string;value:string;onChange:(v:string)=>void}){
 return <label className={styles.field}>{label}<input value={value} spellCheck={false}
  autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
export function ReferralWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dictionary[lang];
 const [form,setForm]=useState<Form>(initial);
 const [rows,setRows]=useState<Row[]>([]);
 const [selected,setSelected]=useState<Row|null>(null);
 const [history,setHistory]=useState<History[]>([]);
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const [filter,setFilter]=useState("");
 const [cursor,setCursor]=useState<string|undefined>();
 const [detail,setDetail]=useState<Detail|null>(null);
 const [escs,setEscs]=useState<Escalation[]>([]);
 const [detailState,setDetailState]=useState<"idle"|"loading"|"error">("idle");
 const change=(key:keyof Form)=>(value:string)=>setForm(s=>({...s,[key]:value}));
 const current=screens.find(x=>x.id===screen)!;
 const refresh=useCallback(async(after?:string)=>{
  const query:Record<string,number|string>={limit:50};
  if(filter)query.status=filter;
  if(after)query.after=after;
  const response=await api<Page>("GET","page",{query});
  if(response.ok){
   const items=response.data.items;
   setRows(prev=>after?[...prev,...items]:items);
   setCursor(response.data.nextCursor);
   setSelected(prev=>items.find(x=>x.id===prev?.id)||(after?prev:null));
   setState("ready");
  }else{
   setRows([]);setSelected(null);setHistory([]);setDetail(null);setEscs([]);setCursor(undefined);setNotice(serverMessage(response.error,lang));
   setState(response.status===401?"signin":response.status===403?"forbidden":"error");
  }
 },[filter]);
 useEffect(()=>{void refresh();},[refresh]);
 const loadDetail=useCallback(async(id:string)=>{
  setDetailState("loading");
  const [d,e,h]=await Promise.all([api<Detail>("GET","detail/"+id),api<Escalation[]>("GET","escalations/"+id),
   api<History[]>("GET","history/"+id,{query:{limit:100}})]);
  if(d.ok&&e.ok&&h.ok){setDetail(d.data);setEscs(e.data);setHistory(h.data);setDetailState("idle");}
  else{setDetail(null);setEscs([]);setDetailState("error");
   setNotice(serverMessage(!d.ok?d.error:!e.ok?e.error:!h.ok?h.error:"request_failed",lang));}
 },[]);
 const select=(row:Row)=>{setSelected(row);setHistory([]);setDetail(null);setEscs([]);void loadDetail(row.id);};
 const run=async(route:string,body:object)=>{
  if(busy)return;
  setBusy(true);setNotice("");
  try{
   const response=await api<{id:string;status:string;version:number}>("POST",route,{body});
   if(!response.ok){setNotice(t.denied+serverMessage(response.error,lang));return;}
   await refresh();if(selected)void loadDetail(selected.id);setNotice(t.success+" ["+response.data.status+"]");
  }finally{setBusy(false);}
 };
 const create=()=>{
  if(!uuid.test(form.patientRef)||!uuid.test(form.recipientFacility)||!uuid.test(form.consentProofId)||
    !code.test(form.reasonCode)||!hex.test(form.summarySha256)){
   setNotice(t.invalid);return;
  }
  const deadline=new Date(form.responseDeadline);
  const attachments=form.attachments.split("\n").map(x=>x.trim()).filter(Boolean).map(line=>{
   const [documentRef,kindCode,sha256]=line.split(",").map(x=>x.trim());return {documentRef,kindCode,sha256};});
  if(Number.isNaN(deadline.getTime())||attachments.some(x=>!uuid.test(x.documentRef??"")||!code.test(x.kindCode??"")||!hex.test(x.sha256??""))){
   setNotice(t.invalid);return;
  }
  void run("create",{patientRef:form.patientRef,recipientFacility:form.recipientFacility,
   reasonCode:form.reasonCode,summarySha256:form.summarySha256,consentProofId:form.consentProofId,
   urgency:form.urgency,responseDeadline:deadline.toISOString(),attachments});
 };
 const action=(name:string,external=false)=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(external&&!uuid.test(form.transitionProofId)){setNotice(t.invalid);return;}
  void run("action/"+selected.id+"/"+name,{expectedVersion:selected.version,
   proofId:external?form.transitionProofId:null});
 };
 const options=rows;
 const reject=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!uuid.test(form.transitionProofId)||!code.test(form.rejectReason)||(form.capacity&&!code.test(form.capacity))){setNotice(t.invalid);return;}
  void run("action/"+selected.id+"/reject",{expectedVersion:selected.version,proofId:form.transitionProofId,
   reasonCode:form.rejectReason,capacityCode:form.capacity||null});
 };
 const accept=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!uuid.test(form.transitionProofId)||!code.test(form.capacity)){setNotice(t.invalid);return;}
  void run("action/"+selected.id+"/accept",{expectedVersion:selected.version,proofId:form.transitionProofId,capacityCode:form.capacity});
 };
 const handover=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  const riskCodes=codeList(form.risks),outstandingResultCodes=codeList(form.outstanding);
  if(!uuid.test(form.transitionProofId)||!code.test(form.transport)||![...riskCodes,...outstandingResultCodes].every(x=>code.test(x))){setNotice(t.invalid);return;}
  void run("action/"+selected.id+"/transfer",{expectedVersion:selected.version,proofId:form.transitionProofId,
   transportCode:form.transport,riskCodes,outstandingResultCodes});
 };
 const closeReferral=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!hex.test(form.advice)){setNotice(t.invalid);return;}
  void run("action/"+selected.id+"/close",{expectedVersion:selected.version,proofId:null,returnedAdviceSha256:form.advice});
 };
 const reopen=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!code.test(form.reopenReason)){setNotice(t.invalid);return;}
  void run("action/"+selected.id+"/reopen",{expectedVersion:selected.version,proofId:null,reasonCode:form.reopenReason});
 };
 const withdraw=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!code.test(form.withdrawReason)){setNotice(t.invalid);return;}
  void run("action/"+selected.id+"/withdraw",{expectedVersion:selected.version,reasonCode:form.withdrawReason});
 };
 const bind=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  const e=form.encounterRef.trim(),a=form.appointmentRef.trim();
  if((!e&&!a)||(e&&!uuid.test(e))||(a&&!uuid.test(a))){setNotice(t.invalid);return;}
  void run("link/"+selected.id,{encounterRef:e||null,appointmentRef:a||null});
 };
 const escalate=()=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(!code.test(form.escReason)){setNotice(t.invalid);return;}
  void run("escalate/"+selected.id,{level:form.escLevel,reasonCode:form.escReason});
 };
 return <section className={styles.root} data-workstation-state={state}>
  <div className={styles.head}><div>
   <h1 data-screen-id={screen}>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang}
    onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option>
   </select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Postes de référence":"Referral workstations"}>{screens.map(s=>
   <Link key={s.id} href={screenPath(s.id)}
    data-screen-id={s.id} aria-current={s.id===screen?"page":undefined}>{(()=>{const NavIcon=SCREEN_ICONS[s.id];return <NavIcon aria-hidden="true"/>;})()}{s[lang]}</Link>)}</nav>
  <div className={styles.head}><h2>{t.work}</h2>
   <button type="button" disabled={busy} onClick={()=>void refresh()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  {state==="loading"&&<p role="status">{t.loading}</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&<div className={styles.panel}>
   <label className={styles.field}>{t.status}<select value={filter}
    onChange={e=>setFilter(e.target.value)}><option value="">{t.all}</option>
    {["DRAFT","AUTHORIZED","SENT","ACCEPTED","REJECTED","TRANSFERRED","ATTENDED","CLOSED","CANCELLED","WITHDRAWN"].map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></label>
   {!options.length?<p role="status">{t.empty}</p>:
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.select}</th><th>{t.status}</th><th>{t.subject}</th><th>{t.urgency}</th><th>{t.deadline}</th><th>{t.owner}</th><th>{t.time}</th></tr></thead>
     <tbody>{options.map(row=><tr key={row.id}>
      <td><button type="button" aria-pressed={selected?.id===row.id}
       onClick={()=>void select(row)}><ChevronRight aria-hidden="true"/>{row.id.slice(0,8)}</button></td>
      <td>{stateLabel(row.status,lang)}</td><td><code>{row.patient_ref.slice(0,12)}…</code></td>
      <td>{row.urgency?stateLabel(row.urgency,lang):"—"}</td><td>{row.response_deadline?showTime(row.response_deadline,{seconds:true}):"—"}</td><td>{stateLabel(row.owner_side,lang)}</td>
      <td>{showTime(row.created_at,{seconds:true})}</td></tr>)}</tbody>
    </table></div>}
   {cursor&&<button type="button" disabled={busy} onClick={()=>void refresh(cursor)}><ChevronsDown aria-hidden="true"/>{t.more}</button>}
   {selected&&detailState==="loading"&&<p role="status">{t.loadingDetail}</p>}
   {selected&&detailState==="error"&&<p role="alert">{t.detailFailed}{notice}</p>}
   {selected&&<details className={styles.details} open={screen==="M16-S01"}>
    <summary>{t.detail}: {selected.id}</summary>
    <dl>{Object.entries(detail??selected).filter(([,v])=>v===null||typeof v!=="object").map(([k,v])=><div key={k}>
     <dt>{fieldName(k,lang)}</dt><dd>{["status","urgency","owner_side"].includes(k)&&v?stateLabel(v,lang):String(v??"—")}</dd></div>)}</dl>
   </details>}
   {selected&&<details className={styles.details}>
    <summary>{t.history} ({history.length})</summary>
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t.source}</th><th>{t.to}</th><th>{t.version}</th><th>{t.reasonCol}</th></tr></thead>
     <tbody>{history.map(h=><tr key={h.version}>
      <td>{h.from_status}</td><td>{h.to_status}</td><td>{h.version}</td><td>{h.reason_code??"—"}</td></tr>)}</tbody>
    </table></div>
   </details>}
   {selected&&detail&&(detail.attachments.length>0||detail.stepDetails.length>0)&&<details className={styles.details}>
    <summary>{t.recorded}</summary>
    {detail.attachments.length>0&&<ul>{detail.attachments.map(x=><li key={x.document_ref}>{x.kind_code} · <code>{x.document_ref}</code> · <code>{x.digest_sha256.slice(0,16)}…</code></li>)}</ul>}
    {detail.stepDetails.length>0&&<ul>{detail.stepDetails.map(x=><li key={x.version}>v{x.version}
     {x.capacity_code&&<> · {t.capacity}: {x.capacity_code}</>}
     {x.transport_code&&<> · {t.transport}: {x.transport_code}</>}
     {x.transport_code&&<> · {t.risks}: {x.risk_codes||"—"} · {t.outstanding}: {x.outstanding_result_codes||"—"}</>}
     {x.returned_advice_sha256&&<> · {t.advice}: <code>{x.returned_advice_sha256.slice(0,16)}…</code></>}</li>)}</ul>}
   </details>}
   {selected&&detail&&<details className={styles.details}>
    <summary>{t.linkTitle}</summary>
    {detail.link?<p>{detail.link.encounter_ref??"—"} / {detail.link.appointment_ref??"—"}</p>:<p role="status">{t.noLink}</p>}
   </details>}
   {selected&&detail&&<details className={styles.details}>
    <summary>{t.escalations} ({detail.openEscalations} {t.openEsc})</summary>
    {!escs.length?<p role="status">{t.noEsc}</p>:<ul>{escs.map(x=><li key={x.id}>{x.level} · {x.reason_code} ·{" "}
     {x.acknowledged_at?showTime(x.acknowledged_at,{seconds:true}):
      <button type="button" disabled={busy} onClick={()=>void run("ack/"+x.id,{})}><CheckCheck aria-hidden="true"/>{t.ack}</button>}</li>)}</ul>}
   </details>}
  </div>}
  {state==="ready"&&<div className={styles.panel}>
   {screen==="M16-S02"&&<>
    <h2>{t.create}</h2><p className={styles.muted}>{t.caution}</p>
    <form onSubmit={e=>{e.preventDefault();create();}}><div className={styles.grid}>
     <Field label={t.subject} value={form.patientRef} onChange={change("patientRef")}/>
     <Field label={t.recipient} value={form.recipientFacility} onChange={change("recipientFacility")}/>
     <Field label={t.reason} value={form.reasonCode} onChange={change("reasonCode")}/>
     <Field label={t.summary} value={form.summarySha256} onChange={change("summarySha256")}/>
     <Field label={t.consent} value={form.consentProofId} onChange={change("consentProofId")}/>
     <label className={styles.field}>{t.urgency}<select value={form.urgency} onChange={e=>change("urgency")(e.target.value)}>
      <option value="ROUTINE">{stateLabel("ROUTINE",lang)}</option><option value="URGENT">{stateLabel("URGENT",lang)}</option><option value="EMERGENCY">{stateLabel("EMERGENCY",lang)}</option></select></label>
     <label className={styles.field}>{t.deadline}<input type="datetime-local" value={form.responseDeadline} onChange={e=>change("responseDeadline")(e.target.value)}/></label>
     <label className={styles.field}>{t.attachments}<textarea rows={3} spellCheck={false} autoComplete="off" value={form.attachments} onChange={e=>change("attachments")(e.target.value)}/></label>
    </div><button className={styles.primaryAction} disabled={busy} type="submit"><FilePlus aria-hidden="true"/>{t.create}</button></form>
    <div className={styles.actions}>
     {selected?.status==="DRAFT"&&<button className={styles.primaryAction} type="button" disabled={busy}
      onClick={()=>action("authorize")}><ShieldCheck aria-hidden="true"/>{t.authorize}</button>}
     {selected?.status==="AUTHORIZED"&&<button className={styles.primaryAction} type="button" disabled={busy}
      onClick={()=>action("send")}><Send aria-hidden="true"/>{t.send}</button>}
     {selected&&["DRAFT","AUTHORIZED"].includes(selected.status)&&
      <button type="button" disabled={busy} onClick={()=>action("cancel")}><Ban aria-hidden="true"/>{t.cancel}</button>}
    </div>
    {selected?.status==="REJECTED"&&<><p role="status">{t.returned}</p><div className={styles.actions}>
     <Field label={t.reopenReason} value={form.reopenReason} onChange={change("reopenReason")}/>
     <button type="button" disabled={busy} onClick={reopen}><RotateCcw aria-hidden="true"/>{t.reopen}</button></div></>}
    {selected&&["AUTHORIZED","SENT","REJECTED"].includes(selected.status)&&<div className={styles.actions}>
     <Field label={t.withdrawReason} value={form.withdrawReason} onChange={change("withdrawReason")}/>
     <button type="button" disabled={busy} onClick={withdraw}><Undo2 aria-hidden="true"/>{t.withdraw}</button></div>}
    {selected&&<form onSubmit={e=>{e.preventDefault();bind();}}><h3>{t.linkTitle}</h3>
     <Field label={t.encounter} value={form.encounterRef} onChange={change("encounterRef")}/>
     <Field label={t.appointment} value={form.appointmentRef} onChange={change("appointmentRef")}/>
     <button className={styles.primaryAction} type="submit" disabled={busy||!!detail?.link}><Link2 aria-hidden="true"/>{t.bind}</button></form>}
    {selected&&<form onSubmit={e=>{e.preventDefault();escalate();}}><h3>{t.escalate}</h3>
     <label className={styles.field}>{t.level}<select value={form.escLevel} onChange={e=>change("escLevel")(e.target.value)}>
      <option>URGENT</option><option>EMERGENCY</option></select></label>
     <Field label={t.reason} value={form.escReason} onChange={change("escReason")}/>
     <button className={styles.primaryAction} type="submit" disabled={busy}><TriangleAlert aria-hidden="true"/>{t.escalate}</button></form>}
   </>}
   {screen==="M16-S02"&&<EvidencePanel module="M16" lang={lang}/>}
   {screen==="M16-S03"&&<>
    <h2>{t.review}</h2>
    <Field label={t.proof} value={form.transitionProofId} onChange={change("transitionProofId")}/>
    <Field label={t.capacity} value={form.capacity} onChange={change("capacity")}/>
    <Field label={t.rejectReason} value={form.rejectReason} onChange={change("rejectReason")}/>
    {selected?.status==="SENT"&&<div className={styles.actions}>
     <button className={styles.primaryAction} type="button" disabled={busy} onClick={accept}><CircleCheck aria-hidden="true"/>{t.accept}</button>
     <button type="button" disabled={busy||!form.rejectReason} onClick={reject}><CircleX aria-hidden="true"/>{t.reject}</button>
    </div>}
   </>}
   {screen==="M16-S04"&&<>
    <h2>{t.transfer}</h2><p className={styles.muted}>{t.review}</p>
    <Field label={t.proof} value={form.transitionProofId} onChange={change("transitionProofId")}/>
    <Field label={t.transport} value={form.transport} onChange={change("transport")}/>
    <Field label={t.risks} value={form.risks} onChange={change("risks")}/>
    <Field label={t.outstanding} value={form.outstanding} onChange={change("outstanding")}/>
    {selected?.status==="ACCEPTED"&&<button className={styles.primaryAction} type="button" disabled={busy}
     onClick={handover}><ArrowRightLeft aria-hidden="true"/>{t.transfer}</button>}
   </>}
   {screen==="M16-S05"&&<>
    <h2>{t.history}</h2>
    <Field label={t.proof} value={form.transitionProofId} onChange={change("transitionProofId")}/>
    <Field label={t.advice} value={form.advice} onChange={change("advice")}/>
    <div className={styles.actions}>
     {selected?.status==="TRANSFERRED"&&<button className={styles.primaryAction} type="button" disabled={busy}
      onClick={()=>action("attend",true)}><UserCheck aria-hidden="true"/>{t.attend}</button>}
     {selected?.status==="ATTENDED"&&<button className={styles.primaryAction} type="button" disabled={busy}
      onClick={closeReferral}><FolderCheck aria-hidden="true"/>{t.close}</button>}
    </div>
   </>}
   {screen==="M16-S01"&&<p className={styles.muted}>{t.work}. {t.notCertified}</p>}
  </div>}
  {notice&&state==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  <p className={styles.footer}>{t.notCertified}</p>
 </section>;
}

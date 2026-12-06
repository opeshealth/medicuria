"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {Activity,Boxes,Check,CheckCheck,ClipboardCheck,Droplet,Eye,FlaskConical,PackagePlus,Play,RefreshCw,Send,ShieldAlert,Trash2,Undo2,Unlock} from "lucide-react";
import {api,uuid,ref,type Unit,type Screening,type TxEvent,type Trace,type PolicyStatus} from "../../lib/m15/client";
import styles from "./blood-bank.module.css";
import {BloodPolicySettings} from "./BloodPolicySettings";
const S02_RULES=["STORAGE","SCREENING"] as ("STORAGE"|"SCREENING")[],S03_RULES=["COMPATIBILITY"] as "COMPATIBILITY"[];
import {SCREEN_IDS,type Screen} from "../../lib/m15/screens";
export type {Screen};
type Locale="en"|"fr";
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M15-S01",en:"Blood unit inventory",fr:"Inventaire des unités de sang"},
 {id:"M15-S02",en:"Blood unit intake and screening",fr:"Réception et dépistage des unités"},
 {id:"M15-S03",en:"Compatibility and reservation",fr:"Compatibilité et réservation"},
 {id:"M15-S04",en:"Blood unit issue and return",fr:"Délivrance et retour des unités"},
 {id:"M15-S05",en:"Bedside transfusion verification",fr:"Vérification transfusionnelle au chevet"},
 {id:"M15-S06",en:"Transfusion monitoring and reaction",fr:"Surveillance transfusionnelle et réaction"}
];
const NAV_ICON:Record<Screen,typeof Boxes>={"M15-S01":Boxes,"M15-S02":FlaskConical,"M15-S03":Droplet,"M15-S04":Send,"M15-S05":ClipboardCheck,"M15-S06":Activity};
const d={
 en:{language:"Language",refresh:"Refresh",loading:"Loading",signin:"Hospital sign-in required.",forbidden:"Your role cannot access blood bank records.",
  unavailable:"Blood bank service unavailable.",empty:"No blood units match this view.",select:"Open blood unit",state:"State",all:"All states",
  unit:"Unit",product:"Product",group:"Group",expiry:"Expires",expired:"EXPIRED",storage:"Storage",version:"Version",
  warning:"Compatibility, screening and storage rules are loaded by an independent transfusion-service authority. Nothing is assumed here: with no approved rule the action is blocked.",
  notConfigured:"Not configured: the following approved data is empty, so the related actions are blocked: ",
  storageRules:"approved storage locations",screeningRules:"screening rules",compatRules:"compatibility rules",
  intake:"Register received unit",unitRef:"Unit identifier",productCode:"Product code",groupCode:"Unit group code",origin:"Origin reference",
  collected:"Collection time (optional)",expires:"Expiry time",results:"Screening results (one per line: TEST=RESULT)",
  submitIntake:"Register unit",addResults:"Record screening results",review:"Submit screening review",reviewStorage:"Approved storage code",
  quarantine:"Quarantine",discard:"Discard unit",reason:"Reason code",
  patient:"Patient ID (verified)",request:"Request reference",reserve:"Reserve compatible unit",release:"Release reservation",
  receiver:"Receiving staff ID (independent, on shift)",transport:"Transport reference",issue:"Issue unit",condition:"Return condition code",
  returnUnit:"Record unit return",returnReview:"Review returned unit",disposition:"Disposition",backToStock:"Return to stock",
  scannedUnit:"Scanned unit identifier",scannedPatient:"Scanned patient ID",check:"Record bedside check",administer:"Confirm checks and start transfusion",
  checks:"Independent bedside checks passed",needTwo:"Two different staff members must each pass the check before administration.",
  mismatch:"STOP. Patient or unit identity does not match. Do not transfuse. The mismatch has been recorded and escalated.",
  obsCode:"Observation code",obsRef:"Observation record reference",observe:"Record observation",reaction:"Report reaction",
  reviewReaction:"Record independent reaction review",complete:"Complete transfusion",reactionOpen:"A reaction is open and escalated; completion is blocked until independently reviewed.",
  timeline:"Transfusion timeline",trace:"Patient and unit trace",noEvents:"No events yet.",noSelection:"Select a unit first.",
  invalid:"Check the highlighted values: references use letters, digits and . _ : / -; patient and staff IDs are IDs.",
  confirmDiscard:"Discard this unit? This cannot be undone.",confirmQuarantine:"Quarantine this unit?",confirmAdminister:"Confirm both identity checks passed and start the transfusion?",
  confirmReaction:"Report a transfusion reaction? This escalates immediately.",confirmReturn:"Record this unit as returned?",
  success:"Saved.",denied:"Not done: ",reservation:"Reservation",status:"Status",stale:"This unit changed. Refreshed; review and retry.",
  footer:"Built at the product owner direction on an unknown source (Issue 71). Not approved for clinical use until the independent review and transfusion-service sign-off."},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas d'accéder à la banque de sang.",
  unavailable:"Service de banque de sang indisponible.",empty:"Aucune unité pour cette vue.",select:"Ouvrir l'unité",state:"État",all:"Tous les états",
  unit:"Unité",product:"Produit",group:"Groupe",expiry:"Expire",expired:"EXPIRÉE",storage:"Stockage",version:"Version",
  warning:"Les règles de compatibilité, de dépistage et de stockage sont chargées par une autorité indépendante du service de transfusion. Rien n'est supposé ici : sans règle approuvée, l'action est bloquée.",
  notConfigured:"Non configuré : les données approuvées suivantes sont vides, les actions liées sont bloquées : ",
  storageRules:"lieux de stockage approuvés",screeningRules:"règles de dépistage",compatRules:"règles de compatibilité",
  intake:"Enregistrer une unité reçue",unitRef:"Identifiant de l'unité",productCode:"Code du produit",groupCode:"Code du groupe de l'unité",origin:"Référence d'origine",
  collected:"Heure de prélèvement (facultatif)",expires:"Heure d'expiration",results:"Résultats de dépistage (un par ligne : TEST=RÉSULTAT)",
  submitIntake:"Enregistrer l'unité",addResults:"Enregistrer les résultats",review:"Soumettre la revue de dépistage",reviewStorage:"Code de stockage approuvé",
  quarantine:"Mettre en quarantaine",discard:"Éliminer l'unité",reason:"Code du motif",
  patient:"Identifiant du patient (vérifié)",request:"Référence de la demande",reserve:"Réserver l'unité compatible",release:"Libérer la réservation",
  receiver:"Identifiant du receveur (indépendant, en service)",transport:"Référence de transport",issue:"Délivrer l'unité",condition:"Code de l'état au retour",
  returnUnit:"Enregistrer le retour",returnReview:"Revoir l'unité retournée",disposition:"Décision",backToStock:"Remettre en stock",
  scannedUnit:"Identifiant d'unité scanné",scannedPatient:"Identifiant patient scanné",check:"Enregistrer le contrôle au chevet",administer:"Confirmer les contrôles et débuter la transfusion",
  checks:"Contrôles indépendants réussis",needTwo:"Deux membres du personnel différents doivent chacun réussir le contrôle avant l'administration.",
  mismatch:"STOP. L'identité du patient ou de l'unité ne correspond pas. Ne pas transfuser. L'écart est enregistré et escaladé.",
  obsCode:"Code d'observation",obsRef:"Référence de l'observation",observe:"Enregistrer l'observation",reaction:"Signaler une réaction",
  reviewReaction:"Enregistrer la revue indépendante de la réaction",complete:"Terminer la transfusion",reactionOpen:"Une réaction est ouverte et escaladée ; la fin est bloquée jusqu'à la revue indépendante.",
  timeline:"Chronologie de la transfusion",trace:"Traçabilité patient et unité",noEvents:"Aucun événement.",noSelection:"Choisissez d'abord une unité.",
  invalid:"Vérifiez les valeurs : références en lettres, chiffres et . _ : / - ; identifiants patient et personnel valides.",
  confirmDiscard:"Éliminer cette unité ? Action irréversible.",confirmQuarantine:"Mettre cette unité en quarantaine ?",confirmAdminister:"Confirmer que les deux contrôles d'identité sont réussis et débuter la transfusion ?",
  confirmReaction:"Signaler une réaction transfusionnelle ? Escalade immédiate.",confirmReturn:"Enregistrer cette unité comme retournée ?",
  success:"Enregistré.",denied:"Non effectué : ",reservation:"Réservation",status:"Statut",stale:"Cette unité a changé. Actualisée ; vérifiez et réessayez.",
  footer:"Réalisé sur directive du propriétaire du produit à partir d'une source inconnue (point 71). Non approuvé pour l'usage clinique avant la revue indépendante et la validation du service de transfusion."}
} as const;
const reasons:Record<string,{en:string;fr:string}>={
 screening_policy_not_configured:{en:"No approved screening rule is configured for this product.",fr:"Aucune règle de dépistage approuvée pour ce produit."},
 compatibility_policy_not_configured:{en:"No approved compatibility rule is configured.",fr:"Aucune règle de compatibilité approuvée."},
 storage_policy_not_configured:{en:"No approved storage location is configured.",fr:"Aucun lieu de stockage approuvé."},
 storage_not_approved:{en:"That storage code is not approved.",fr:"Ce code de stockage n'est pas approuvé."},
 incompatible_unit:{en:"This unit is not compatible under the approved rules.",fr:"Unité non compatible selon les règles approuvées."},
 patient_grouping_evidence_required:{en:"Independent laboratory grouping evidence is required.",fr:"Une preuve de groupage du laboratoire est requise."},
 crossmatch_evidence_required:{en:"Independent crossmatch evidence is required.",fr:"Une preuve d'épreuve de compatibilité est requise."},
 crossmatch_incompatible:{en:"Crossmatch result is not compatible.",fr:"Résultat d'épreuve non compatible."},
 patient_grouping_conflict:{en:"Laboratory grouping results for this patient disagree. The laboratory must resolve them.",fr:"Les résultats de groupage de ce patient se contredisent. Le laboratoire doit trancher."},
 maker_checker_denied:{en:"An independent person must perform this step.",fr:"Une personne indépendante doit réaliser cette étape."},
 bedside_checker_must_be_independent:{en:"A different staff member must perform the second check.",fr:"Un autre membre du personnel doit faire le second contrôle."},
 bedside_checks_incomplete:{en:"Two independent passed checks are required.",fr:"Deux contrôles réussis indépendants sont requis."},
 reaction_review_pending:{en:"Open reaction must be reviewed first.",fr:"La réaction ouverte doit d'abord être revue."},
 unit_expired:{en:"The unit is expired.",fr:"L'unité est expirée."},
 stale_version:{en:"This unit changed. Refresh and retry.",fr:"Cette unité a changé. Actualisez et réessayez."},
 evidence_revoked_or_expired:{en:"Laboratory evidence or policy was revoked or expired.",fr:"Preuve ou règle révoquée ou expirée."}
};
type Form={unitRef:string;productCode:string;groupCode:string;origin:string;collected:string;expires:string;results:string;storage:string;reason:string;
 patient:string;request:string;receiver:string;transport:string;condition:string;disposition:string;scannedUnit:string;scannedPatient:string;obsCode:string;obsRef:string};
const initial:Form={unitRef:"",productCode:"",groupCode:"",origin:"",collected:"",expires:"",results:"",storage:"",reason:"",patient:"",request:"",receiver:"",transport:"",condition:"",disposition:"AVAILABLE",scannedUnit:"",scannedPatient:"",obsCode:"",obsRef:""};
function Field({label,value,onChange,type}:{label:string;value:string;onChange:(v:string)=>void;type?:string}){
 return <label className={styles.field}>{label}<input value={value} type={type??"text"} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
function parseResults(text:string){
 const rows=text.split("\n").map(x=>x.trim()).filter(Boolean).map(line=>{const i=line.indexOf("=");return {testCode:line.slice(0,i).trim(),resultCode:line.slice(i+1).trim()};});
 return rows.length>0&&rows.length<=64&&rows.every(r=>ref.test(r.testCode)&&ref.test(r.resultCode))?rows:null;
}
export function BloodBankWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=d[lang];
 const [form,setForm]=useState<Form>(initial);
 const [units,setUnits]=useState<Unit[]>([]);
 const [policy,setPolicy]=useState<PolicyStatus|null>(null);
 const [selected,setSelected]=useState<Unit|null>(null);
 const [screening,setScreening]=useState<Screening[]>([]);
 const [events,setEvents]=useState<TxEvent[]>([]);
 const [unread,setUnread]=useState<{screening?:ReadFailure;events?:ReadFailure;trace?:ReadFailure}>({});
 const [trace,setTrace]=useState<Trace[]|null>(null);
 const [filter,setFilter]=useState("");
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[stop,setStop]=useState(false);
 const change=(k:keyof Form)=>(v:string)=>setForm(s=>({...s,[k]:v}));
 const current=screens.find(x=>x.id===screen)!;
 const explain=(code:string)=>reasons[code]?reasons[code][lang]:serverMessage(code,lang);
 const loadDetail=useCallback(async(id:string)=>{
  const [s,e,tr]=await Promise.all([api<Screening[]>("GET","screening/"+id),api<TxEvent[]>("GET","transfusion/"+id),api<Trace[]>("GET","trace/"+id)]);
  setScreening(s.ok?s.data:[]);setEvents(e.ok?e.data:[]);setTrace(tr.ok?tr.data:null);
  const failure=(r:{ok:true}|{ok:false;status:number;error:string}):ReadFailure|undefined=>r.ok?undefined:{status:r.status,code:r.error};
  setUnread({screening:failure(s),events:failure(e),trace:failure(tr)});
 },[]);
 const refresh=useCallback(async(keepId?:string)=>{
  const query:Record<string,number|string>={limit:100};
  if(filter)query.state=filter;
  const [list,pol]=await Promise.all([api<Unit[]>("GET","units",{query}),api<PolicyStatus>("GET","policy")]);
  if(list.ok){
   setUnits(list.data);setPolicy(pol.ok?pol.data:null);
   const next=list.data.find(x=>x.unitId===keepId);
   setSelected(next??null);
   if(next)void loadDetail(next.unitId);
   setState("ready");
  }else{
   setUnits([]);setSelected(null);setNotice(serverMessage(list.error,lang));
   setState(list.status===401?"signin":list.status===403?"forbidden":"error");
  }
 },[filter,loadDetail]);
 useEffect(()=>{void refresh();},[refresh]);
 const pick=(u:Unit)=>{setSelected(u);setStop(false);setScreening([]);setEvents([]);setTrace(null);void loadDetail(u.unitId);};
 const post=async(route:string,body:object,keep?:string)=>{
  if(busy)return;
  setBusy(true);setNotice("");setStop(false);
  try{
   const r=await api<Unit>("POST",route,{body});
   if(!r.ok){
    if(r.error==="bedside_identity_mismatch")setStop(true);
    else setNotice(t.denied+explain(r.error));
    if(r.error==="stale_version")setNotice(t.stale);
    await refresh(keep);return;
   }
   setNotice(t.success);await refresh(r.data.unitId);
  }finally{setBusy(false);}
 };
 const act=(action:string,fields:Record<string,unknown>={},confirmText?:string)=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(confirmText&&!window.confirm(confirmText))return;
  void post("action/"+selected.unitId,{action,expectedVersion:selected.version,commandId:crypto.randomUUID(),...fields},selected.unitId);
 };
 const invalid=()=>setNotice(t.invalid);
 const intake=()=>{
  const r=form.results.trim()?parseResults(form.results):[];
  if(!ref.test(form.unitRef)||!ref.test(form.productCode)||!/^[A-Za-z0-9_.:/+-]{1,40}$/.test(form.groupCode)||!ref.test(form.origin)||!form.expires||r===null){invalid();return;}
  void post("receive",{unitRef:form.unitRef,productCode:form.productCode,groupCode:form.groupCode,originRef:form.origin,
   collectedAt:form.collected?new Date(form.collected).toISOString():null,expiresAt:new Date(form.expires).toISOString(),
   results:r.length?r:null,commandId:crypto.randomUUID()});
 };
 const sel=selected;
 const res=sel?.reservation;
 const blocked=policy?[policy.storageLocations===0&&t.storageRules,policy.screeningRules===0&&t.screeningRules,policy.compatibilityRules===0&&t.compatRules].filter(Boolean) as string[]:[];
 return <section className={styles.root} data-workstation-state={state}>
  <div className={styles.head}><div><h1 data-screen-id={screen}>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Postes de la banque de sang":"Blood bank workstations"}>{screens.map(s=>{const Icon=NAV_ICON[s.id];return <Link key={s.id} href={screenPath(s.id)} data-screen-id={s.id} aria-current={s.id===screen?"page":undefined}><Icon className="icon-md" aria-hidden="true"/>{s[lang]}</Link>;})}</nav>
  {state==="loading"&&<p role="status">{t.loading}</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&blocked.length>0&&<p className={styles.warning} role="status">{t.notConfigured}{blocked.join(", ")}</p>}
  {state==="ready"&&<div className={styles.panel}>
   <div className={styles.head}><h2>{t.unit}</h2><button type="button" disabled={busy} onClick={()=>void refresh(sel?.unitId)}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
   <label className={styles.field}>{t.state}<select value={filter} onChange={e=>setFilter(e.target.value)}>
    <option value="">{t.all}</option>{["RECEIVED","QUARANTINED","AVAILABLE","RESERVED","ISSUED","ADMINISTERED","RETURNED","DISCARDED"].map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></label>
   {!units.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.select}</th><th>{t.state}</th><th>{t.product}</th><th>{t.group}</th><th>{t.expiry}</th><th>{t.storage}</th></tr></thead>
    <tbody>{units.map(u=><tr key={u.unitId}>
     <td><button type="button" aria-pressed={sel?.unitId===u.unitId} onClick={()=>pick(u)}><Eye aria-hidden="true"/>{u.unitRef}</button></td>
     <td>{stateLabel(u.state,lang)}</td><td>{u.productCode}</td><td>{u.groupCode}</td>
     <td>{showTime(u.expiresAt,{seconds:true})} {u.expired&&<strong>{t.expired}</strong>}</td><td>{u.storageCode??"-"}</td></tr>)}</tbody></table></div>}
  </div>}
  {state==="ready"&&sel&&<div className={styles.panel}>
   <h2>{sel.unitRef} - {stateLabel(sel.state,lang)} (v{sel.version})</h2>
   {res&&<p className={styles.muted}>{t.reservation}: {stateLabel(res.status,lang)}; {t.checks}: {res.bedsideChecksPassed}/2{res.reactionOpen?" - "+t.reactionOpen:""}</p>}
   {screen==="M15-S01"&&<>
    <div className={styles.actions}>
     {["RECEIVED","AVAILABLE"].includes(sel.state)&&<button type="button" disabled={busy} onClick={()=>{if(!ref.test(form.reason)){invalid();return;}act("QUARANTINE",{reasonCode:form.reason},t.confirmQuarantine);}}><ShieldAlert aria-hidden="true"/>{t.quarantine}</button>}
     {["RECEIVED","QUARANTINED","AVAILABLE","RETURNED"].includes(sel.state)&&<button type="button" disabled={busy} onClick={()=>{if(!ref.test(form.reason)){invalid();return;}act("DISCARD",{reasonCode:form.reason},t.confirmDiscard);}}><Trash2 aria-hidden="true"/>{t.discard}</button>}
    </div>
    <Field label={t.reason} value={form.reason} onChange={change("reason")}/>
    <details className={styles.details}><summary>{t.trace}</summary>
     {unread.trace?<UnreadList failure={unread.trace}/>:!trace?<p role="status">{t.forbidden}</p>:<div className={styles.tableWrap}><table className={styles.table}><tbody>{trace.map(x=><tr key={x.version}><td>{x.version}</td><td>{stateLabel(x.action,lang)}</td><td>{x.fromState?stateLabel(x.fromState,lang):"-"} → {stateLabel(x.toState,lang)}</td><td>{showTime(x.occurredAt,{seconds:true})}</td></tr>)}</tbody></table></div>}
    </details>
   </>}
   {screen==="M15-S02"&&sel.state==="RECEIVED"&&<>
    <h3>{t.addResults}</h3>
    {unread.screening?<UnreadList failure={unread.screening}/>:!screening.length?<p role="status">{t.noEvents}</p>:<ul>{screening.map(s=><li key={s.testCode}>{s.testCode} = {s.resultCode}</li>)}</ul>}
    <label className={styles.field}>{t.results}<textarea rows={4} value={form.results} onChange={e=>change("results")(e.target.value)}/></label>
    <div className={styles.actions}>
     <button type="button" disabled={busy} onClick={()=>{const r=parseResults(form.results);if(!r){invalid();return;}act("RECORD_SCREENING",{results:r});}}><FlaskConical aria-hidden="true"/>{t.addResults}</button>
    </div>
    <Field label={t.reviewStorage} value={form.storage} onChange={change("storage")}/>
    <button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>{if(!ref.test(form.storage)){invalid();return;}act("SCREEN_REVIEW",{storageCode:form.storage});}}><ClipboardCheck aria-hidden="true"/>{t.review}</button>
   </>}
   {screen==="M15-S03"&&<>
    {sel.state==="AVAILABLE"&&<form onSubmit={e=>{e.preventDefault();if(!uuid.test(form.patient)||!ref.test(form.request)){invalid();return;}act("RESERVE",{patientRef:form.patient,requestRef:form.request});}}>
     <Field label={t.patient} value={form.patient} onChange={change("patient")}/><Field label={t.request} value={form.request} onChange={change("request")}/>
     <button className={styles.primaryAction} type="submit" disabled={busy}><Check aria-hidden="true"/>{t.reserve}</button></form>}
    {sel.state==="RESERVED"&&<button type="button" disabled={busy} onClick={()=>act("RELEASE_RESERVATION")}><Unlock aria-hidden="true"/>{t.release}</button>}
   </>}
   {screen==="M15-S04"&&<>
    {sel.state==="RESERVED"&&<form onSubmit={e=>{e.preventDefault();if(!uuid.test(form.receiver)||!ref.test(form.transport)){invalid();return;}act("ISSUE",{receiverId:form.receiver,transportRef:form.transport});}}>
     <Field label={t.receiver} value={form.receiver} onChange={change("receiver")}/><Field label={t.transport} value={form.transport} onChange={change("transport")}/>
     <button className={styles.primaryAction} type="submit" disabled={busy}><Send aria-hidden="true"/>{t.issue}</button></form>}
    {sel.state==="ISSUED"&&<form onSubmit={e=>{e.preventDefault();if(!ref.test(form.condition)){invalid();return;}act("RETURN",{conditionCode:form.condition},t.confirmReturn);}}>
     <Field label={t.condition} value={form.condition} onChange={change("condition")}/><button className={styles.primaryAction} type="submit" disabled={busy}><Undo2 aria-hidden="true"/>{t.returnUnit}</button></form>}
    {sel.state==="RETURNED"&&<form onSubmit={e=>{e.preventDefault();if(!ref.test(form.reason)||(form.disposition==="AVAILABLE"&&!ref.test(form.storage))){invalid();return;}
      act("RETURN_REVIEW",{reasonCode:form.reason,disposition:form.disposition,storageCode:form.disposition==="AVAILABLE"?form.storage:null},form.disposition==="DISCARD"?t.confirmDiscard:undefined);}}>
     <label className={styles.field}>{t.disposition}<select value={form.disposition} onChange={e=>change("disposition")(e.target.value)}><option value="AVAILABLE">{t.backToStock}</option><option value="DISCARD">{t.discard}</option></select></label>
     <Field label={t.reason} value={form.reason} onChange={change("reason")}/><Field label={t.reviewStorage} value={form.storage} onChange={change("storage")}/>
     <button className={styles.primaryAction} type="submit" disabled={busy}><ClipboardCheck aria-hidden="true"/>{t.returnReview}</button></form>}
   </>}
   {screen==="M15-S05"&&sel.state==="ISSUED"&&<>
    <p className={styles.muted}>{t.needTwo}</p>
    <form onSubmit={e=>{e.preventDefault();if(!ref.test(form.scannedUnit)||!uuid.test(form.scannedPatient)){invalid();return;}act("BEDSIDE_CHECK",{scannedUnitRef:form.scannedUnit,scannedPatientRef:form.scannedPatient});}}>
     <Field label={t.scannedUnit} value={form.scannedUnit} onChange={change("scannedUnit")}/><Field label={t.scannedPatient} value={form.scannedPatient} onChange={change("scannedPatient")}/>
     <button className={styles.primaryAction} type="submit" disabled={busy}><CheckCheck aria-hidden="true"/>{t.check}</button></form>
    <button type="button" disabled={busy||(res?.bedsideChecksPassed??0)<2} onClick={()=>act("ADMINISTER",{},t.confirmAdminister)}><Play aria-hidden="true"/>{t.administer}</button>
   </>}
   {screen==="M15-S06"&&sel.state==="ADMINISTERED"&&<>
    {res?.reactionOpen&&<p className={styles.warning} role="alert">{t.reactionOpen}</p>}
    <form onSubmit={e=>{e.preventDefault();if(!ref.test(form.obsCode)||(form.obsRef&&!ref.test(form.obsRef))){invalid();return;}act("RECORD_OBSERVATION",{observationCode:form.obsCode,observationRef:form.obsRef||null});}}>
     <Field label={t.obsCode} value={form.obsCode} onChange={change("obsCode")}/><Field label={t.obsRef} value={form.obsRef} onChange={change("obsRef")}/>
     <div className={styles.actions}>
      <button className={styles.primaryAction} type="submit" disabled={busy}><Activity aria-hidden="true"/>{t.observe}</button>
      {!res?.reactionOpen&&<button type="button" disabled={busy} onClick={()=>{if(!ref.test(form.obsCode)){invalid();return;}act("REPORT_REACTION",{observationCode:form.obsCode,observationRef:form.obsRef||null},t.confirmReaction);}}><ShieldAlert aria-hidden="true"/>{t.reaction}</button>}
      {res?.reactionOpen&&<button type="button" disabled={busy} onClick={()=>{if(!ref.test(form.obsCode)){invalid();return;}act("REVIEW_REACTION",{observationCode:form.obsCode,observationRef:form.obsRef||null});}}><ClipboardCheck aria-hidden="true"/>{t.reviewReaction}</button>}
      {res?.status==="ADMINISTERED"&&!res.reactionOpen&&<button type="button" disabled={busy} onClick={()=>act("COMPLETE_TRANSFUSION")}><CheckCheck aria-hidden="true"/>{t.complete}</button>}
     </div></form>
   </>}
   {screen==="M15-S06"&&<><h3>{t.timeline}</h3>
    {unread.events?<UnreadList failure={unread.events}/>:!events.length?<p role="status">{t.noEvents}</p>:<div className={styles.tableWrap}><table className={styles.table}><tbody>{events.map((x,i)=><tr key={i}><td>{stateLabel(x.kind,lang)}</td><td>{x.observationCode??"-"}</td><td>{x.observationRef??"-"}</td><td>{showTime(x.recordedAt,{seconds:true})}</td></tr>)}</tbody></table></div>}</>}
  </div>}
  {state==="ready"&&screen==="M15-S02"&&<BloodPolicySettings lang={lang} kinds={S02_RULES}/>}
  {state==="ready"&&screen==="M15-S03"&&<BloodPolicySettings lang={lang} kinds={S03_RULES}/>}
  {state==="ready"&&screen==="M15-S02"&&<div className={styles.panel}>
   <h2>{t.intake}</h2>
   <form onSubmit={e=>{e.preventDefault();intake();}}><div className={styles.grid}>
    <Field label={t.unitRef} value={form.unitRef} onChange={change("unitRef")}/><Field label={t.productCode} value={form.productCode} onChange={change("productCode")}/>
    <Field label={t.groupCode} value={form.groupCode} onChange={change("groupCode")}/><Field label={t.origin} value={form.origin} onChange={change("origin")}/>
    <Field label={t.collected} type="datetime-local" value={form.collected} onChange={change("collected")}/><Field label={t.expires} type="datetime-local" value={form.expires} onChange={change("expires")}/>
   </div>
   <label className={styles.field}>{t.results}<textarea rows={4} value={form.results} onChange={e=>change("results")(e.target.value)}/></label>
   <button className={styles.primaryAction} type="submit" disabled={busy}><PackagePlus aria-hidden="true"/>{t.submitIntake}</button></form>
  </div>}
  {stop&&<p className={styles.stop} role="alert">{t.mismatch}</p>}
  {notice&&state==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  <p className={styles.footer}>{t.footer}</p>
 </section>;
}

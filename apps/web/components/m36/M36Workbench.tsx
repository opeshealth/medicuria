"use client";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList} from "../app-shell/ListRead";
import {FacilityDateTimeInput,Field as KitField,FormActions,FormSection,RequiredNote,useConfirmDialog} from "../dashboards/kit";
import {PatientPicker} from "../shared-pickers/pickers";
import actionStyles from "../shared-pickers/actions.module.css";
import {stateWord} from "../reliability/state-words";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useState} from "react";
import Link from "next/link";
import {Activity,Archive,Check,ClipboardCheck,Cpu,Eye,Gauge,Link2,MapPin,Play,PlusCircle,RefreshCw,Send,ShieldAlert,ShieldCheck,Unlock,Unlink,X} from "lucide-react";
import {api,gatewayKey,ref,unitRe,uuid,str,type Row} from "../../lib/m36/client";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
/** Facility time zone and format (M02 zone, M29 profile), never the browser clock. */
const when=(v:unknown,_lang:string)=>typeof v==="string"&&!Number.isNaN(new Date(v).getTime())?showTime(v):"—";
import styles from "./m36.module.css";

import {screens,type Screen} from "../../lib/m36/screens";
type Locale="en"|"fr";
type Load="loading"|"ready"|"signin"|"forbidden"|"error";
const NAV_ICON:Record<Screen,typeof Cpu>={"M36-S01":Cpu,"M36-S02":PlusCircle,"M36-S03":Link2,"M36-S04":ClipboardCheck,"M36-S05":Gauge};
const T={
 en:{language:"Language",refresh:"Refresh",loading:"Loading",signin:"Hospital login required.",forbidden:"Your role cannot access these records.",
  unavailable:"Device integration service unavailable.",none:"No records found. Nothing has been configured yet.",
  actionDenied:"Action refused: ",done:"Saved.",invalid:"Check the highlighted values: references use letters, digits and . _ : / -.",
  select:"Select",state:"State",created:"Created",confirmTitle:"Please confirm",busy:"Saving",
  warning:"Device integration is a governed intake path. No device protocol, credential or clinical limit is built in: approved models, mappings and clock tolerances are configured data and everything unconfigured fails closed.",
  footer:"Not complete or production-ready. No physical device, vendor protocol or patient identity service has been exercised.",
  device:"Device",serial:"Serial reference",model:"Model",location:"Location",firmware:"Firmware",connectivity:"Connectivity",lastSeen:"Last seen",
  filter:"State filter",all:"All",reason:"Reason code",relocate:"Relocate",newLocation:"New location reference",
  markMapped:"Mark mapped",activate:"Activate",quarantine:"Quarantine",release:"Release from quarantine",retire:"Retire permanently",
  confirmActivate:"Activate this device for clinical data intake?",confirmQuarantine:"Quarantine this device? New readings will be held for review.",
  confirmRelease:"Release this device from quarantine?",confirmRetire:"Retire this device permanently? This cannot be undone.",
  gateways:"Gateways",gateway:"Gateway",queue:"Queue depth",
  models:"Approved device models",vendor:"Vendor reference",modelRef:"Model reference",protocol:"Protocol reference",proposeModel:"Propose model",
  approve:"Approve",reject:"Reject",retireModel:"Retire",decision:"Decision",pendingHint:"Approval must come from a different person than the proposer.",
  enrol:"Enrol device",credentialRef:"Credential reference (vault pointer only)",noModels:"No approved model exists. Propose and approve a model first.",
  mappings:"Field mappings",source:"Source field code",observation:"Observation code",unit:"Unit (as declared, no conversion)",proposeMapping:"Propose mapping",
  mapNote:"No unit conversion or plausibility limit is applied: a reading whose unit differs from the approved mapping is quarantined.",
  selectDevice:"Select a device",
  assocNew:"Request association",patient:"Patient reference (from the identity service)",startsAt:"Starts at",ends:"Ends",verifier:"Verified by",
  verify:"Verify identity and bed",rejectAssoc:"Reject",end:"End association",confirmEnd:"End this patient-device association now?",
  assocNote:"Patient identity is attested by the verifying person; this module does not look up or create patient identities.",noActive:"No ACTIVE device available.",
  readings:"Device readings",status:"Status",value:"Value",deviceTime:"Device time",skew:"Clock skew (s)",why:"Quarantine reason",
  association:"Verified association",note:"Review note code",releaseReading:"Release to chart queue",rejectReading:"Reject reading",
  confirmRelease2:"Release this reading? It will be queued for the chart for the associated patient.",confirmReject:"Reject this reading permanently?",
  releaseHint:"Unit, mapping and inactive-device faults can only be rejected. Other faults need a verified association covering the device time.",
  register:"Register gateway",gatewayRef:"Gateway reference",reports:"Recent reports",reported:"Reported",drift:"Clock drift (s)",retry:"Retries",lastDelivery:"Last delivery",error:"Error",
  policy:"Clock and heartbeat policy",maxSkew:"Max clock skew (s)",stale:"Heartbeat stale after (s)",proposePolicy:"Propose policy",
  policyNone:"No approved policy: connectivity is UNKNOWN and every reading is quarantined.",
  diagnostics:"Requested diagnostics",runDiagnostic:"Run authorized diagnostic",requested:"Requested",answerBy:"Answer due by",outcome:"Outcome",
  diagNote:"A request is not a result. A result appears here only after the gateway returns it with a valid signature.",
  confirmDiagnostic:"Ask this gateway to run a diagnostic now?",diagSent:"Diagnostic requested. No result has been received yet.",
  diagUnconfirmed:"The request was not confirmed. Select the button again to retry the same request safely.",
  stREQUESTED:"Requested, waiting for the gateway",stPICKED_UP:"Picked up by the gateway, no result yet",stOBSERVED:"Signed result received",
  stFAILED:"Gateway reported a failure",stTIMED_OUT:"Timed out, no result received",
  errKey:"This gateway has no approved signing key. Propose a key and have another person approve it first.",
  errOpen:"A diagnostic is already open for this gateway. Wait for its result or for it to time out.",
  errRole:"Your role is not authorized to run gateway diagnostics.",
  keys:"Gateway signing keys",publicKey:"Ed25519 public key (base64)",proposeKey:"Propose key",
  invalidKey:"Enter the gateway's Ed25519 public key in base64 (60 characters). Never enter a private key."},
 fr:{language:"Langue",refresh:"Actualiser",loading:"Chargement",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service d'intégration des appareils indisponible.",none:"Aucun enregistrement. Rien n'est encore configuré.",
  actionDenied:"Action refusée : ",done:"Enregistré.",invalid:"Vérifiez les valeurs : références en lettres, chiffres et . _ : / -.",
  select:"Sélectionner",state:"État",created:"Créé",confirmTitle:"Veuillez confirmer",busy:"Enregistrement",
  warning:"L'intégration des appareils est un canal d'entrée contrôlé. Aucun protocole, identifiant ou limite clinique n'est intégré : modèles approuvés, correspondances et tolérances d'horloge sont des données configurées et tout ce qui n'est pas configuré est refusé.",
  footer:"Non terminé ni prêt pour la production. Aucun appareil physique, protocole fournisseur ni service d'identité patient n'a été exercé.",
  device:"Appareil",serial:"Référence de série",model:"Modèle",location:"Emplacement",firmware:"Micrologiciel",connectivity:"Connectivité",lastSeen:"Dernière activité",
  filter:"Filtre d'état",all:"Tous",reason:"Code du motif",relocate:"Déplacer",newLocation:"Nouvelle référence d'emplacement",
  markMapped:"Marquer comme mis en correspondance",activate:"Activer",quarantine:"Mettre en quarantaine",release:"Sortir de quarantaine",retire:"Retirer définitivement",
  confirmActivate:"Activer cet appareil pour la saisie de données cliniques ?",confirmQuarantine:"Mettre cet appareil en quarantaine ? Les nouvelles mesures seront retenues pour revue.",
  confirmRelease:"Sortir cet appareil de quarantaine ?",confirmRetire:"Retirer définitivement cet appareil ? Action irréversible.",
  gateways:"Passerelles",gateway:"Passerelle",queue:"File d'attente",
  models:"Modèles d'appareils approuvés",vendor:"Référence fournisseur",modelRef:"Référence du modèle",protocol:"Référence du protocole",proposeModel:"Proposer le modèle",
  approve:"Approuver",reject:"Refuser",retireModel:"Retirer",decision:"Décision",pendingHint:"L'approbation doit venir d'une autre personne que le proposant.",
  enrol:"Enrôler l'appareil",credentialRef:"Référence d'identifiant (pointeur du coffre uniquement)",noModels:"Aucun modèle approuvé. Proposez et approuvez d'abord un modèle.",
  mappings:"Correspondances de champs",source:"Code du champ source",observation:"Code d'observation",unit:"Unité (déclarée, sans conversion)",proposeMapping:"Proposer la correspondance",
  mapNote:"Aucune conversion d'unité ni limite de plausibilité n'est appliquée : une mesure dont l'unité diffère de la correspondance approuvée est mise en quarantaine.",
  selectDevice:"Sélectionnez un appareil",
  assocNew:"Demander l'association",patient:"Référence patient (Identifiant du service d'identité)",startsAt:"Début",ends:"Fin",verifier:"Vérifié par",
  verify:"Vérifier identité et lit",rejectAssoc:"Refuser",end:"Terminer l'association",confirmEnd:"Terminer maintenant cette association patient-appareil ?",
  assocNote:"L'identité du patient est attestée par la personne qui vérifie ; ce module ne recherche ni ne crée d'identité patient.",noActive:"Aucun appareil ACTIF disponible.",
  readings:"Mesures d'appareil",status:"Statut",value:"Valeur",deviceTime:"Heure de l'appareil",skew:"Écart d'horloge (s)",why:"Motif de quarantaine",
  association:"Association vérifiée",note:"Code de la note de revue",releaseReading:"Libérer vers la file du dossier",rejectReading:"Refuser la mesure",
  confirmRelease2:"Libérer cette mesure ? Elle sera mise en file pour le dossier du patient associé.",confirmReject:"Refuser définitivement cette mesure ?",
  releaseHint:"Les erreurs d'unité, de correspondance ou d'appareil inactif ne peuvent qu'être refusées. Les autres exigent une association vérifiée couvrant l'heure de l'appareil.",
  register:"Enregistrer la passerelle",gatewayRef:"Référence de la passerelle",reports:"Rapports récents",reported:"Signalé",drift:"Dérive d'horloge (s)",retry:"Reprises",lastDelivery:"Dernière livraison",error:"Erreur",
  policy:"Politique d'horloge et de signal de vie",maxSkew:"Écart d'horloge max. (s)",stale:"Signal périmé après (s)",proposePolicy:"Proposer la politique",
  policyNone:"Aucune politique approuvée : la connectivité est INCONNUE et toute mesure est mise en quarantaine.",
  diagnostics:"Diagnostics demandés",runDiagnostic:"Lancer un diagnostic autorisé",requested:"Demandé",answerBy:"Réponse attendue avant",outcome:"Issue",
  diagNote:"Une demande n'est pas un résultat. Un résultat n'apparaît ici qu'après son renvoi par la passerelle avec une signature valide.",
  confirmDiagnostic:"Demander à cette passerelle de lancer un diagnostic maintenant ?",diagSent:"Diagnostic demandé. Aucun résultat n'a encore été reçu.",
  diagUnconfirmed:"La demande n'a pas été confirmée. Sélectionnez de nouveau le bouton pour renvoyer la même demande sans risque.",
  stREQUESTED:"Demandé, en attente de la passerelle",stPICKED_UP:"Pris en charge par la passerelle, pas encore de résultat",stOBSERVED:"Résultat signé reçu",
  stFAILED:"La passerelle a signalé un échec",stTIMED_OUT:"Délai dépassé, aucun résultat reçu",
  errKey:"Cette passerelle n'a pas de clé de signature approuvée. Proposez une clé et faites-la approuver par une autre personne.",
  errOpen:"Un diagnostic est déjà en cours pour cette passerelle. Attendez son résultat ou l'expiration du délai.",
  errRole:"Votre rôle n'autorise pas le diagnostic des passerelles.",
  keys:"Clés de signature de la passerelle",publicKey:"Clé publique Ed25519 (base64)",proposeKey:"Proposer la clé",
  invalidKey:"Saisissez la clé publique Ed25519 de la passerelle en base64 (60 caractères). Ne saisissez jamais une clé privée."}
} as const;
type Dict=Record<keyof (typeof T)["en"],string>;

function loadState(status:number):Load{return status===401?"signin":status===403?"forbidden":"error";}
function Field({lang,label,value,onChange,type="text",required=false}:{lang:Locale;label:string;value:string;onChange:(v:string)=>void;type?:string;required?:boolean}){
 if(type==="datetime-local")return <KitField lang={lang} label={label} required={required}><FacilityDateTimeInput lang={lang} required={required} value={value} onChange={onChange}/></KitField>;
 return <KitField lang={lang} label={label} required={required}><input autoComplete="off" spellCheck={false} type={type}
  value={value} onChange={e=>onChange(e.target.value)}/></KitField>;
}
/** Device names come from the device list; an identifier is never shown. */
const deviceName=(rows:Row[],id:unknown)=>{const d=rows.find(x=>x.device_id===id);return d?str(d.serial_ref):"—";};
function useList(route:string,query?:Record<string,string|number>){
 const [rows,setRows]=useState<Row[]>([]);
 const [state,setState]=useState<Load>("loading");
 const [err,setErr]=useState("");
 const key=JSON.stringify(query??{});
 const reload=useCallback(async()=>{
  const r=await api<Row[]>("GET",route,{query:JSON.parse(key)});
  if(!r.ok){setRows([]);setErr(r.error);setState(loadState(r.status));return;}
  setRows(r.data);setErr("");setState("ready");
 },[route,key]);
 useEffect(()=>{void reload();},[reload]);
 return {rows,state,err,reload};
}
function Gate({state,err,t,children}:{state:Load;err:string;t:Dict;children:React.ReactNode}){
 if(state==="loading")return <p role="status">{t.loading}…</p>;
 if(state==="signin")return <div role="alert"><RefusalState kind="signin"/></div>;
 if(state==="forbidden")return <div role="alert"><RefusalState kind="role"/></div>;
 if(state==="error")return <div role="alert"><RefusalState code={err}/></div>;
 return <>{children}</>;
}
function DataTable({head,rows,render,selectedId,onSelect,idKey,nameKey,t}:{head:string[];rows:Row[];render:(r:Row)=>React.ReactNode[];
 selectedId?:string;onSelect?:(r:Row)=>void;idKey:string;nameKey?:string;t:Dict}){
 if(!rows.length)return <p role="status">{t.none}</p>;
 return <div className={styles.tableWrap}><table className={styles.table}>
  <thead><tr>{onSelect&&<th>{t.select}</th>}{head.map(h=><th key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.map(r=><tr key={str(r[idKey])}>
   {onSelect&&<td><button type="button" className={actionStyles.secondary} aria-pressed={selectedId===r[idKey]} aria-label={nameKey?t.select+" "+str(r[nameKey]):undefined} onClick={()=>onSelect(r)}><Eye aria-hidden="true"/>{t.select}</button></td>}
   {render(r).map((c,i)=><td key={i}>{c}</td>)}</tr>)}</tbody></table></div>;
}
function useRunner(t:Dict,lang:Locale,after:()=>Promise<void>|void){
 const {ask,dialog}=useConfirmDialog(lang);
 const [busy,setBusy]=useState(false);
 const [notice,setNotice]=useState("");
 const run=async(route:string,body:Record<string,unknown>,confirmText?:string)=>{
  if(busy)return false;
  if(confirmText){
   const ok=await ask({title:t.confirmTitle,message:confirmText,tone:"danger"});
   if(!ok)return false;
  }
  setBusy(true);setNotice("");
  try{
   const r=await api<Row>("POST",route,{body});
   if(!r.ok){setNotice(t.actionDenied+r.error.replaceAll("_"," "));return false;}
   await after();setNotice(t.done);return true;
  }finally{setBusy(false);}
 };
 return {busy,notice,setNotice,run,dialog};
}

function Fleet({t,lang}:{t:Dict;lang:Locale}){
 const [filter,setFilter]=useState("");
 const dev=useList("devices",{limit:100,...(filter?{state:filter}:{})});
 const gws=useList("gateways",{limit:100});
 const [sel,setSel]=useState<Row|null>(null);
 const [reason,setReason]=useState("");
 const [loc,setLoc]=useState("");
 const r=useRunner(t,lang,async()=>{await dev.reload();});
 useEffect(()=>{setSel(p=>dev.rows.find(x=>x.device_id===p?.device_id)??null);},[dev.rows]);
 const act=(action:string,confirm?:string)=>{
  if(!sel)return;
  if(["QUARANTINE","RETIRE"].includes(action)&&!ref.test(reason)){r.setNotice(t.invalid);return;}
  if(action==="RELOCATE"&&!ref.test(loc)){r.setNotice(t.invalid);return;}
  void r.run("devices/"+sel.device_id+"/actions",{action,expectedVersion:sel.version,
   reasonCode:["QUARANTINE","RETIRE"].includes(action)?reason:null,locationRef:action==="RELOCATE"?loc:null},confirm);
 };
 const s=sel?String(sel.state):"";
 return <>
  <div className={styles.panel}><h2>{t.device}</h2>
   <KitField lang={lang} label={t.filter}><select value={filter} onChange={e=>setFilter(e.target.value)}>
    <option value="">{t.all}</option>{["ENROLLED","MAPPED","ACTIVE","QUARANTINED","RETIRED"].map(x=><option key={x} value={x}>{stateWord(lang,x)}</option>)}</select></KitField>
   <Gate state={dev.state} err={dev.err} t={t}>
    <DataTable t={t} idKey="device_id" nameKey="serial_ref" rows={dev.rows} selectedId={sel?String(sel.device_id):undefined} onSelect={setSel}
     head={[t.serial,t.model,t.location,t.state,t.connectivity,t.firmware,t.lastSeen]}
     render={x=>[str(x.serial_ref),str(x.vendor_ref)+" / "+str(x.model_ref),str(x.location_ref),<span className={styles.badge} key="s">{stateWord(lang,x.state)}</span>,
      stateWord(lang,x.connectivity),str(x.firmware_ref),when(x.last_seen_at,lang)]}/></Gate>
   {sel&&<div className={styles.section}>
    <FormSection legend={str(sel.serial_ref)} columns={2}>
     <Field lang={lang} label={t.reason} value={reason} onChange={setReason}/>
     <Field lang={lang} label={t.newLocation} value={loc} onChange={setLoc}/></FormSection>
    <div className={styles.actions}>
     {s==="ENROLLED"&&<button type="button" disabled={r.busy} onClick={()=>act("MARK_MAPPED")}><Check aria-hidden="true"/>{t.markMapped}</button>}
     {s==="MAPPED"&&<button type="button" disabled={r.busy} onClick={()=>act("ACTIVATE",t.confirmActivate)}><Play aria-hidden="true"/>{t.activate}</button>}
     {s==="ACTIVE"&&<button type="button" className={styles.danger} disabled={r.busy} onClick={()=>act("QUARANTINE",t.confirmQuarantine)}><ShieldAlert aria-hidden="true"/>{t.quarantine}</button>}
     {s==="QUARANTINED"&&<button type="button" disabled={r.busy} onClick={()=>act("RELEASE",t.confirmRelease)}><Unlock aria-hidden="true"/>{t.release}</button>}
     {s!=="RETIRED"&&<button type="button" className={actionStyles.secondary} disabled={r.busy} onClick={()=>act("RELOCATE")}><MapPin aria-hidden="true"/>{t.relocate}</button>}
     {s!=="RETIRED"&&<button type="button" className={styles.danger} disabled={r.busy} onClick={()=>act("RETIRE",t.confirmRetire)}><Archive aria-hidden="true"/>{t.retire}</button>}
    </div></div>}
   {r.notice&&<p className={styles.notice} role="status" aria-live="polite">{r.notice}</p>}
  </div>
  <div className={styles.panel}><h2>{t.gateways}</h2>
   <Gate state={gws.state} err={gws.err} t={t}>
    <DataTable t={t} idKey="gateway_id" rows={gws.rows}
     head={[t.gateway,t.location,t.state,t.connectivity,t.queue,t.reported]}
     render={x=>[str(x.gateway_ref),str(x.location_ref),stateWord(lang,x.status_code),stateWord(lang,x.connectivity),str(x.queue_depth),when(x.reported_at,lang)]}/></Gate></div>
  {r.dialog}
 </>;
}

function Enrolment({t,lang}:{t:Dict;lang:Locale}){
 const models=useList("models",{limit:100});
 const devs=useList("devices",{limit:100});
 const [vendor,setVendor]=useState("");const [modelRef,setModelRef]=useState("");const [proto,setProto]=useState("");
 const [modelId,setModelId]=useState("");const [serial,setSerial]=useState("");const [loc,setLoc]=useState("");
 const [fw,setFw]=useState("");const [cred,setCred]=useState("");
 const [devId,setDevId]=useState("");const [src,setSrc]=useState("");const [obs,setObs]=useState("");const [unit,setUnit]=useState("");
 const maps=useList(devId&&uuid.test(devId)?"devices/"+devId+"/mappings":"policy");
 const r=useRunner(t,lang,async()=>{await Promise.all([models.reload(),devs.reload(),maps.reload()]);});
 const approved=models.rows.filter(m=>m.decision==="APPROVED");
 return <>
  <div className={styles.panel}><h2>{t.models}</h2><p className={styles.muted}>{t.pendingHint}</p>
   <Gate state={models.state} err={models.err} t={t}>
    <DataTable t={t} idKey="model_id" rows={models.rows} head={[t.vendor,t.modelRef,t.protocol,t.decision,""]}
     render={m=>[str(m.vendor_ref),str(m.model_ref),str(m.protocol_ref),<span className={styles.badge} key="d">{stateWord(lang,m.decision)}</span>,
      <span className={styles.actions} key="a">
       {m.decision==="PENDING"&&<><button type="button" disabled={r.busy} onClick={()=>void r.run("models/"+m.model_id+"/decision",{decision:"APPROVE"})}><Check aria-hidden="true"/>{t.approve}</button>
        <button type="button" className={actionStyles.secondary} disabled={r.busy} onClick={()=>void r.run("models/"+m.model_id+"/decision",{decision:"REJECT"})}><X aria-hidden="true"/>{t.reject}</button></>}
       {m.decision==="APPROVED"&&<button type="button" className={styles.danger} disabled={r.busy}
        onClick={()=>void r.run("models/"+m.model_id+"/decision",{decision:"RETIRE"},t.confirmRetire)}><Archive aria-hidden="true"/>{t.retireModel}</button>}</span>]}/></Gate>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
    if(![vendor,modelRef,proto].every(v=>ref.test(v))){r.setNotice(t.invalid);return;}
    void r.run("models",{vendorRef:vendor,modelRef,protocolRef:proto});}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.proposeModel} columns={2}><Field lang={lang} label={t.vendor} value={vendor} onChange={setVendor} required/>
     <Field lang={lang} label={t.modelRef} value={modelRef} onChange={setModelRef} required/>
     <Field lang={lang} label={t.protocol} value={proto} onChange={setProto} required/></FormSection>
    <FormActions primary={t.proposeModel} icon={<Send aria-hidden="true"/>} busy={r.busy}/></form></div>
  <div className={styles.panel}><h2>{t.enrol}</h2>
   {models.state!=="ready"?<Gate state={models.state} err={models.err} t={t}>{null}</Gate>:!approved.length?<p role="status">{t.noModels}</p>:
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
    if(!uuid.test(modelId)||!ref.test(serial)||(loc&&!ref.test(loc))||(fw&&!ref.test(fw))||(cred&&!ref.test(cred))){r.setNotice(t.invalid);return;}
    void r.run("devices",{modelId,serialRef:serial,locationRef:loc||null,firmwareRef:fw||null,credentialRef:cred||null,gatewayId:null});}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.enrol} columns={2}>
     <KitField lang={lang} label={t.model} required><select value={modelId} onChange={e=>setModelId(e.target.value)}>
      <option value="">{t.select}</option>{approved.map(m=><option key={String(m.model_id)} value={String(m.model_id)}>{str(m.vendor_ref)} / {str(m.model_ref)}</option>)}</select></KitField>
     <Field lang={lang} label={t.serial} value={serial} onChange={setSerial} required/>
     <Field lang={lang} label={t.location} value={loc} onChange={setLoc}/>
     <Field lang={lang} label={t.firmware} value={fw} onChange={setFw}/>
     <Field lang={lang} label={t.credentialRef} value={cred} onChange={setCred}/></FormSection>
    <FormActions primary={t.enrol} icon={<PlusCircle aria-hidden="true"/>} busy={r.busy}/></form>}</div>
  <div className={styles.panel}><h2>{t.mappings}</h2><p className={styles.warning}>{t.mapNote}</p>
   {devs.state!=="ready"?<Gate state={devs.state} err={devs.err} t={t}>{null}</Gate>:
   <KitField lang={lang} label={t.device}><select value={devId} onChange={e=>setDevId(e.target.value)}>
    <option value="">{t.selectDevice}</option>{devs.rows.filter(d=>d.state!=="RETIRED").map(d=>
     <option key={String(d.device_id)} value={String(d.device_id)}>{str(d.serial_ref)} — {stateWord(lang,d.state)}</option>)}</select></KitField>}
   {devId&&<Gate state={maps.state} err={maps.err} t={t}>
    <DataTable t={t} idKey="mapping_id" rows={maps.rows} head={[t.source,t.observation,t.unit,t.decision,""]}
     render={m=>[str(m.source_code),str(m.observation_code),str(m.unit),<span className={styles.badge} key="d">{stateWord(lang,m.decision)}</span>,
      <span className={styles.actions} key="a">
       {m.decision==="PENDING"&&<><button type="button" disabled={r.busy} onClick={()=>void r.run("mappings/"+m.mapping_id+"/decision",{decision:"APPROVE"})}><Check aria-hidden="true"/>{t.approve}</button>
        <button type="button" className={actionStyles.secondary} disabled={r.busy} onClick={()=>void r.run("mappings/"+m.mapping_id+"/decision",{decision:"REJECT"})}><X aria-hidden="true"/>{t.reject}</button></>}
       {m.decision==="APPROVED"&&<button type="button" className={styles.danger} disabled={r.busy}
        onClick={()=>void r.run("mappings/"+m.mapping_id+"/decision",{decision:"RETIRE"},t.confirmRetire)}><Archive aria-hidden="true"/>{t.retireModel}</button>}</span>]}/></Gate>}
   {devId&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
    if(!ref.test(src)||!ref.test(obs)||!unitRe.test(unit)){r.setNotice(t.invalid);return;}
    void r.run("devices/"+devId+"/mappings",{sourceCode:src,observationCode:obs,unit});}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.proposeMapping} columns={2}><Field lang={lang} label={t.source} value={src} onChange={setSrc} required/>
     <Field lang={lang} label={t.observation} value={obs} onChange={setObs} required/>
     <Field lang={lang} label={t.unit} value={unit} onChange={setUnit} required/></FormSection>
    <FormActions primary={t.proposeMapping} icon={<Send aria-hidden="true"/>} busy={r.busy}/></form>}
  </div>
  {r.notice&&<p className={styles.notice} role="status" aria-live="polite">{r.notice}</p>}
  {r.dialog}
 </>;
}

function Associations({t,lang}:{t:Dict;lang:Locale}){
 const devs=useList("devices",{limit:100,state:"ACTIVE"});
 const as=useList("associations",{limit:100});
 const all=useList("devices",{limit:100});
 const [devId,setDevId]=useState("");const [patient,setPatient]=useState("");const [loc,setLoc]=useState("");const [start,setStart]=useState("");
 const r=useRunner(t,lang,async()=>{await Promise.all([devs.reload(),as.reload()]);});
 return <>
  <div className={styles.panel}><h2>{t.assocNew}</h2><p className={styles.warning}>{t.assocNote}</p>
   <Gate state={devs.state} err={devs.err} t={t}>
    {!devs.rows.length?<p role="status">{t.noActive}</p>:
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
     const when_=start?new Date(start):null;
     if(!uuid.test(devId)||!uuid.test(patient)||!ref.test(loc)||!when_||Number.isNaN(when_.getTime())){r.setNotice(t.invalid);return;}
     void r.run("associations",{deviceId:devId,patientRef:patient,locationRef:loc,startsAt:when_.toISOString()});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.assocNew} columns={2}>
      <KitField lang={lang} label={t.device} required><select value={devId} onChange={e=>setDevId(e.target.value)}>
       <option value="">{t.select}</option>{devs.rows.map(d=><option key={String(d.device_id)} value={String(d.device_id)}>{str(d.serial_ref)}</option>)}</select></KitField>
      <div className="field-wide"><PatientPicker id="m36-patient" lang={lang} value={patient} onChange={setPatient} label={t.patient}/></div>
      <Field lang={lang} label={t.location} value={loc} onChange={setLoc} required/>
      <Field lang={lang} label={t.startsAt} type="datetime-local" value={start} onChange={setStart} required/></FormSection>
     <FormActions primary={t.assocNew} icon={<Link2 aria-hidden="true"/>} busy={r.busy}/></form>}</Gate></div>
  <div className={styles.panel}><h2>{t.association}</h2>
   <Gate state={as.state} err={as.err} t={t}>
    <DataTable t={t} idKey="association_id" rows={as.rows} head={[t.device,t.location,t.startsAt,t.ends,t.state,t.verifier,""]}
     render={a=>[deviceName(all.rows,a.device_id),str(a.location_ref),when(a.starts_at,lang),when(a.ends_at,lang),
      <span className={styles.badge} key="s">{stateWord(lang,a.state)}</span>,a.verified_by?(lang==="fr"?"Membre du personnel":"Staff member"):"—",
      <span className={styles.actions} key="a">
       {a.state==="PENDING_VERIFICATION"&&<><button type="button" disabled={r.busy} onClick={()=>void r.run("associations/"+a.association_id+"/actions",{action:"VERIFY"})}><ShieldCheck aria-hidden="true"/>{t.verify}</button>
        <button type="button" className={actionStyles.secondary} disabled={r.busy} onClick={()=>void r.run("associations/"+a.association_id+"/actions",{action:"REJECT"})}><X aria-hidden="true"/>{t.rejectAssoc}</button></>}
       {a.state==="ACTIVE"&&<button type="button" className={styles.danger} disabled={r.busy}
        onClick={()=>void r.run("associations/"+a.association_id+"/actions",{action:"END"},t.confirmEnd)}><Unlink aria-hidden="true"/>{t.end}</button>}</span>]}/></Gate>
   {r.notice&&<p className={styles.notice} role="status" aria-live="polite">{r.notice}</p>}</div>
  {r.dialog}
 </>;
}

function Review({t,lang}:{t:Dict;lang:Locale}){
 const [status,setStatus]=useState("QUARANTINED");
 const rd=useList("readings",{limit:100,status});
 const devs=useList("devices",{limit:100});
 const [sel,setSel]=useState<Row|null>(null);
 const [assocId,setAssocId]=useState("");const [note,setNote]=useState("");
 const as=useList("associations",{limit:100,...(sel?{deviceId:String(sel.device_id)}:{})});
 const r=useRunner(t,lang,async()=>{setSel(null);await rd.reload();});
 const pick=(x:Row)=>{setSel(x);setAssocId("");};
 const releasable=sel&&["NO_ASSOCIATION","CLOCK_POLICY_MISSING","CLOCK_SKEW_EXCEEDED"].includes(String(sel.quarantine_reason));
 const covering=sel?as.rows.filter(a=>["ACTIVE","ENDED"].includes(String(a.state))&&a.verified_by):[];
 return <div className={styles.panel}><h2>{t.readings}</h2>
  <KitField lang={lang} label={t.status}><select value={status} onChange={e=>{setStatus(e.target.value);setSel(null);}}>
   {["QUARANTINED","ACCEPTED","RELEASED","REJECTED"].map(x=><option key={x} value={x}>{stateWord(lang,x)}</option>)}</select></KitField>
  <Gate state={rd.state} err={rd.err} t={t}>
   <DataTable t={t} idKey="reading_id" nameKey="source_code" rows={rd.rows} selectedId={sel?String(sel.reading_id):undefined} onSelect={pick}
    head={[t.device,t.source,t.value,t.deviceTime,t.skew,t.status,t.why]}
    render={x=>[deviceName(devs.rows,x.device_id),str(x.source_code),str(x.value_num)+" "+str(x.unit),when(x.device_time,lang),str(x.clock_skew_seconds),
     <span className={styles.badge} key="s">{stateWord(lang,x.status)}</span>,x.quarantine_reason?stateWord(lang,x.quarantine_reason):"—"]}/></Gate>
  {sel&&sel.status==="QUARANTINED"&&<div className={styles.section}>
   <p className={styles.muted}>{t.releaseHint}</p>
   {releasable&&as.state!=="ready"&&<UnreadList failure={as.state==="loading"?null:{status:as.state==="forbidden"?403:as.state==="signin"?401:503,code:as.err}} reading={as.state==="loading"}/>}
   <FormSection legend={deviceName(devs.rows,sel.device_id)+" · "+str(sel.source_code)} columns={2}>
    {releasable&&<KitField lang={lang} label={t.association}><select value={assocId} onChange={e=>setAssocId(e.target.value)}>
     <option value="">{t.select}</option>{covering.map(a=><option key={String(a.association_id)} value={String(a.association_id)}>
      {str(a.location_ref)} · {when(a.starts_at,lang)}</option>)}</select></KitField>}
    <Field lang={lang} label={t.note} value={note} onChange={setNote}/></FormSection>
   <div className={styles.actions}>
    {releasable&&<button type="button" disabled={r.busy} onClick={()=>{
     if(!uuid.test(assocId)||!ref.test(note)){r.setNotice(t.invalid);return;}
     void r.run("readings/"+sel.reading_id+"/review",{decision:"RELEASE",associationId:assocId,noteCode:note},t.confirmRelease2);}}><Unlock aria-hidden="true"/>{t.releaseReading}</button>}
    <button type="button" className={styles.danger} disabled={r.busy} onClick={()=>{
     if(!ref.test(note)){r.setNotice(t.invalid);return;}
     void r.run("readings/"+sel.reading_id+"/review",{decision:"REJECT",associationId:null,noteCode:note},t.confirmReject);}}><X aria-hidden="true"/>{t.rejectReading}</button>
   </div></div>}
  {r.notice&&<p className={styles.notice} role="status" aria-live="polite">{r.notice}</p>}{r.dialog}</div>;
}

const diagState:Record<string,keyof Dict>={REQUESTED:"stREQUESTED",PICKED_UP:"stPICKED_UP",OBSERVED:"stOBSERVED",FAILED:"stFAILED",TIMED_OUT:"stTIMED_OUT"};
const diagError:Record<string,keyof Dict>={gateway_key_required:"errKey",diagnostic_already_open:"errOpen",capability_denied:"errRole",workforce_grant_not_current:"errRole"};
/** Operator request and its outcome. Mounted per gateway (key=gateway_id), so a pending command never crosses gateways. */
function DiagnosticRuns({gatewayId,t,lang,onClosed}:{gatewayId:string;t:Dict;lang:Locale;onClosed:()=>void}){
 const {ask,dialog}=useConfirmDialog(lang);
 const runs=useList("gateways/"+gatewayId+"/diagnostics",{limit:20});
 const keys=useList("gateways/"+gatewayId+"/keys");
 const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");
 const [pending,setPending]=useState<string|null>(null);
 const [pk,setPk]=useState("");
 const k=useRunner(t,lang,keys.reload);
 const {reload}=runs;
 const open=runs.rows.some(x=>x.state==="REQUESTED"||x.state==="PICKED_UP");
 useEffect(()=>{
  if(!open)return;
  const timer=setInterval(()=>void reload(),10000);
  return ()=>{clearInterval(timer);onClosed();};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[open,reload]);
 const request=async()=>{
  if(busy)return;
  if(!pending){
   const ok=await ask({title:t.runDiagnostic,message:t.confirmDiagnostic,confirmLabel:t.runDiagnostic,tone:"primary"});
   if(!ok)return;
  }
  const commandId=pending??crypto.randomUUID();
  setBusy(true);setNotice("");setPending(commandId);
  try{
   const r=await api<Row>("POST","gateways/"+gatewayId+"/diagnostics",{commandId});
   if(!r.ok&&(r.status===0||r.status>=500)){setNotice(t.diagUnconfirmed);return;}
   setPending(null);
   if(r.ok){setNotice(t.diagSent);}
   else{const m=diagError[r.error];setNotice(m?t[m]:t.actionDenied+r.error.replaceAll("_"," "));}
   await reload();
  }finally{setBusy(false);}
 };
 return <>
  <div className={styles.section}><h3>{t.diagnostics}</h3>
   <p className={styles.muted}>{t.diagNote}</p>
   <div className={styles.actions}><button type="button" disabled={busy||open} onClick={()=>void request()}><Activity aria-hidden="true"/>{t.runDiagnostic}</button>
    <button type="button" disabled={busy} onClick={()=>void reload()}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
   {notice&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
   <Gate state={runs.state} err={runs.err} t={t}>
    <DataTable t={t} idKey="diagnostic_id" rows={runs.rows} head={[t.requested,t.outcome,t.answerBy,t.reported,t.state,t.queue,t.retry,t.drift,t.lastDelivery,t.error]}
     render={x=>{const m=diagState[str(x.state)];return [when(x.requested_at,lang),<span className={styles.badge} key="s">{m?t[m]:str(x.state)}</span>,
      when(x.expires_at,lang),when(x.reported_at,lang),str(x.status_code),str(x.queue_depth),str(x.retry_count),str(x.clock_drift_seconds),
      when(x.last_delivery_at,lang),str(x.error_code)];}}/></Gate></div>
  <div className={styles.section}><h3>{t.keys}</h3>
   <Gate state={keys.state} err={keys.err} t={t}>
    <DataTable t={t} idKey="key_id" rows={keys.rows} head={[t.publicKey,t.decision,""]}
     render={x=>[str(x.public_key),<span className={styles.badge} key="d">{stateWord(lang,x.decision)}</span>,
      <span className={styles.actions} key="a">
       {x.decision==="PENDING"&&<><button type="button" disabled={k.busy} onClick={()=>void k.run("gateway-keys/"+x.key_id+"/decision",{decision:"APPROVE"})}><Check aria-hidden="true"/>{t.approve}</button>
        <button type="button" className={actionStyles.secondary} disabled={k.busy} onClick={()=>void k.run("gateway-keys/"+x.key_id+"/decision",{decision:"REJECT"})}><X aria-hidden="true"/>{t.reject}</button></>}
       {x.decision==="APPROVED"&&<button type="button" className={styles.danger} disabled={k.busy}
        onClick={()=>void k.run("gateway-keys/"+x.key_id+"/decision",{decision:"RETIRE"})}><Archive aria-hidden="true"/>{t.retireModel}</button>}</span>]}/>
    <p className={styles.muted}>{t.pendingHint}</p>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
     if(!gatewayKey.test(pk)){k.setNotice(t.invalidKey);return;}
     void k.run("gateways/"+gatewayId+"/keys",{publicKey:pk});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.proposeKey}><Field lang={lang} label={t.publicKey} value={pk} onChange={setPk} required/></FormSection>
     <FormActions primary={t.proposeKey} icon={<Send aria-hidden="true"/>} busy={k.busy}/></form></Gate>
   {k.notice&&<p className={styles.notice} role="status" aria-live="polite">{k.notice}</p>}</div>
  {k.dialog}{dialog}
 </>;
}

function Diagnostics({t,lang}:{t:Dict;lang:Locale}){
 const gws=useList("gateways",{limit:100});
 const pol=useList("policy");
 const [sel,setSel]=useState<Row|null>(null);
 const reps=useList(sel?"gateways/"+sel.gateway_id+"/reports":"policy",sel?{limit:20}:undefined);
 const [gref,setGref]=useState("");const [gloc,setGloc]=useState("");
 const [skew,setSkew]=useState("");const [stale,setStale]=useState("");
 const r=useRunner(t,lang,async()=>{await Promise.all([gws.reload(),pol.reload()]);});
 return <>
  <div className={styles.panel}><h2>{t.gateways}</h2>
   <Gate state={gws.state} err={gws.err} t={t}>
    <DataTable t={t} idKey="gateway_id" nameKey="gateway_ref" rows={gws.rows} selectedId={sel?String(sel.gateway_id):undefined} onSelect={setSel}
     head={[t.gateway,t.location,t.state,t.connectivity,t.queue,t.retry,t.drift,t.lastDelivery,t.error]}
     render={x=>[str(x.gateway_ref),str(x.location_ref),stateWord(lang,x.status_code),stateWord(lang,x.connectivity),str(x.queue_depth),str(x.retry_count),
      str(x.clock_drift_seconds),when(x.last_delivery_at,lang),str(x.error_code)]}/></Gate>
   {sel&&<div className={styles.section}><h3>{t.reports}</h3>
    <Gate state={reps.state} err={reps.err} t={t}>
     <DataTable t={t} idKey="report_id" rows={reps.rows} head={[t.reported,t.state,t.queue,t.retry,t.drift,t.error]}
      render={x=>[when(x.reported_at,lang),stateWord(lang,x.status_code),str(x.queue_depth),str(x.retry_count),str(x.clock_drift_seconds),str(x.error_code)]}/></Gate></div>}
   {sel&&<DiagnosticRuns key={String(sel.gateway_id)} gatewayId={String(sel.gateway_id)} t={t} lang={lang}
    onClosed={()=>{void gws.reload();void reps.reload();}}/>}
   <form className={"form-stack "+styles.section} noValidate onSubmit={e=>{e.preventDefault();
    if(!ref.test(gref)||!ref.test(gloc)){r.setNotice(t.invalid);return;}
    void r.run("gateways",{gatewayRef:gref,locationRef:gloc});}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.register} columns={2}><Field lang={lang} label={t.gatewayRef} value={gref} onChange={setGref} required/>
     <Field lang={lang} label={t.location} value={gloc} onChange={setGloc} required/></FormSection>
    <FormActions primary={t.register} icon={<PlusCircle aria-hidden="true"/>} busy={r.busy}/></form></div>
  <div className={styles.panel}><h2>{t.policy}</h2>
   <Gate state={pol.state} err={pol.err} t={t}>
    {!pol.rows.some(p=>p.decision==="APPROVED")&&<p className={styles.warning}>{t.policyNone}</p>}
    <DataTable t={t} idKey="policy_id" rows={pol.rows} head={[t.maxSkew,t.stale,t.decision,""]}
     render={p=>[str(p.max_clock_skew_seconds),str(p.heartbeat_stale_seconds),<span className={styles.badge} key="d">{stateWord(lang,p.decision)}</span>,
      <span className={styles.actions} key="a">
       {p.decision==="PENDING"&&<><button type="button" disabled={r.busy} onClick={()=>void r.run("policy/"+p.policy_id+"/decision",{decision:"APPROVE"})}><Check aria-hidden="true"/>{t.approve}</button>
        <button type="button" className={actionStyles.secondary} disabled={r.busy} onClick={()=>void r.run("policy/"+p.policy_id+"/decision",{decision:"REJECT"})}><X aria-hidden="true"/>{t.reject}</button></>}</span>]}/>
    <p className={styles.muted}>{t.pendingHint}</p>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
     const a=Number(skew),b=Number(stale);
     if(!Number.isInteger(a)||!Number.isInteger(b)||a<1||a>86400||b<1||b>604800){r.setNotice(t.invalid);return;}
     void r.run("policy",{maxClockSkewSeconds:a,heartbeatStaleSeconds:b});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.proposePolicy} columns={2}><Field lang={lang} label={t.maxSkew} type="number" value={skew} onChange={setSkew} required/>
      <Field lang={lang} label={t.stale} type="number" value={stale} onChange={setStale} required/></FormSection>
     <FormActions primary={t.proposePolicy} icon={<Send aria-hidden="true"/>} busy={r.busy}/></form></Gate>
   {r.notice&&<p className={styles.notice} role="status" aria-live="polite">{r.notice}</p>}</div>
  {r.dialog}
 </>;
}

export function M36Workbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t:Dict=T[lang];
 const current=screens.find(s=>s.id===screen)!;
 return <section className={styles.root}>
  <div className={styles.head}><div><h1 data-module-id="M36" data-screen-id={screen}>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning}>{t.warning}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Tâches des appareils":"Device tasks"}>{screens.map(s=>{const Icon=NAV_ICON[s.id];return <Link data-screen-id={s.id} key={s.id} href={screenPath(s.id)} aria-current={screen===s.id?"page":undefined}><Icon className="icon-md" aria-hidden="true"/>{s[lang]}</Link>;})}</nav>
  {screen==="M36-S01"&&<Fleet t={t} lang={lang}/>}
  {screen==="M36-S02"&&<Enrolment t={t} lang={lang}/>}
  {screen==="M36-S03"&&<Associations t={t} lang={lang}/>}
  {screen==="M36-S04"&&<Review t={t} lang={lang}/>}
  {screen==="M36-S05"&&<Diagnostics t={t} lang={lang}/>}
  <p className={styles.footer}>{t.footer}</p>
 </section>;
}

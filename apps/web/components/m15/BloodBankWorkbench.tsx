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
import {Activity,Boxes,Check,CheckCheck,ClipboardCheck,Droplet,Eye,FlaskConical,PackagePlus,Play,Plus,RefreshCw,ScanBarcode,Send,ShieldAlert,Trash2,Undo2,Unlock} from "lucide-react";
import {api,uuid,ref,type Unit,type Screening,type TxEvent,type Trace,type PolicyStatus} from "../../lib/m15/client";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import styles from "./blood-bank.module.css";
import {BloodPolicySettings} from "./BloodPolicySettings";
import {FacilityDateTimeInput,Field as KitField,FormActions,FormSection,PatientBanner,RequiredNote,facilityInputToIso,useConfirmDialog} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import actions from "../shared-pickers/actions.module.css";
import type {ReactElement,ReactNode} from "react";
const S02_RULES=["STORAGE","SCREENING"] as ("STORAGE"|"SCREENING")[],S03_RULES=["COMPATIBILITY"] as "COMPATIBILITY"[];
const ABO_RH_GROUPS=["O+","O-","A+","A-","B+","B-","AB+","AB-"] as const;
const DEFAULT_SCREEN_TESTS=["HIV_1_2","HBSAG","HCV","SYPHILIS","MALARIA"] as const;
const SCREEN_RESULTS=["NON_REACTIVE","REACTIVE","INDETERMINATE"] as const;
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
 en:{language:"Language",needsAction:"Waiting at this step",patientShort:"Patient",choose:"Select…",storageUnread:"Approved storage locations could not be read. Type the approved code; the server checks it.",policyUnread:"The configured rules could not be read.",refresh:"Refresh",loading:"Loading",signin:"Hospital sign-in required.",forbidden:"Your role cannot access blood bank records.",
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
  receiver:"Receiving staff member (independent, on shift)",noReceivers:"No other staff member on shift is cleared to receive blood. The blood bank manager must give a ward nurse the custody-receive permission and a shift.",receiversUnread:"The list of staff on shift could not be read.",shiftUntil:"on shift until",transport:"Transport reference",issue:"Issue unit",condition:"Return condition code",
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
 fr:{language:"Langue",needsAction:"En attente à cette étape",patientShort:"Patient",choose:"Choisir…",storageUnread:"La liste des lieux de stockage approuvés est illisible. Saisissez le code approuvé ; le serveur le vérifie.",policyUnread:"La configuration des règles est illisible.",refresh:"Actualiser",loading:"Chargement",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas d'accéder à la banque de sang.",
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
  receiver:"Membre du personnel receveur (indépendant, en service)",noReceivers:"Aucun autre membre du personnel en service n'est habilité à recevoir du sang. Le responsable de la banque de sang doit donner à un infirmier l'habilitation de réception et une période de service.",receiversUnread:"La liste du personnel en service est illisible.",shiftUntil:"en service jusqu'à",transport:"Référence de transport",issue:"Délivrer l'unité",condition:"Code de l'état au retour",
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
// The unit states each workstation has work in. A screen opens on these so that waiting units are visible at once.
const WORK:Partial<Record<Screen,string[]>>={"M15-S02":["RECEIVED"],"M15-S03":["AVAILABLE","RESERVED"],"M15-S04":["RESERVED","ISSUED","RETURNED"],"M15-S05":["ISSUED"],"M15-S06":["ADMINISTERED"]};
function parseResults(text:string){
 const rows=text.split("\n").map(x=>x.trim()).filter(Boolean).map(line=>{const i=line.indexOf("=");return {testCode:line.slice(0,i).trim(),resultCode:line.slice(i+1).trim()};});
 return rows.length>0&&rows.length<=64&&rows.every(r=>ref.test(r.testCode)&&ref.test(r.resultCode))?rows:null;
}
export function BloodBankWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=d[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const [form,setForm]=useState<Form>(initial);
 const [units,setUnits]=useState<Unit[]>([]);
 const [policy,setPolicy]=useState<PolicyStatus|null>(null);
 const [selected,setSelected]=useState<Unit|null>(null);
 const [screening,setScreening]=useState<Screening[]>([]);
 const [events,setEvents]=useState<TxEvent[]>([]);
 const [unread,setUnread]=useState<{screening?:ReadFailure;events?:ReadFailure;trace?:ReadFailure}>({});
 const [trace,setTrace]=useState<Trace[]|null>(null);
 const [filter,setFilter]=useState(WORK[screen]?"WORK":"");
 const [storage,setStorage]=useState<string[]|null|undefined>(undefined);
 const [detailFor,setDetailFor]=useState("");
 const [receivers,setReceivers]=useState<{receiverId:string;shiftUntil:string}[]|null|undefined>(undefined);
 const staffList=useStaffNames();
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[stop,setStop]=useState(false);
 const [bbTab,setBbTab]=useState<"work"|"policy">("work");
 const [screenRows,setScreenRows]=useState<{testCode:string;resultCode:string}[]>([{testCode:"HIV_1_2",resultCode:""},{testCode:"HBSAG",resultCode:""},{testCode:"HCV",resultCode:""}]);
 const syncScreenRows=(next:{testCode:string;resultCode:string}[])=>{
  setScreenRows(next);
  setForm(s=>({...s,results:next.filter(r=>r.testCode.trim()&&r.resultCode.trim()).map(r=>`${r.testCode.trim()}=${r.resultCode.trim()}`).join("\n")}));
 };
 const expiryBadge=(expiresAt:string,expired:boolean)=>{
  if(expired)return {label:t.expired,bg:"var(--danger-bg-v3,#FDECEC)",color:"var(--danger-fg,#991B1B)",border:"var(--danger-border,#C47B7B)"};
  const hrs=(new Date(expiresAt).getTime()-Date.now())/3600000;
  if(!Number.isFinite(hrs))return null;
  if(hrs<=72)return {label:lang==="fr"?`Expire < ${Math.max(1,Math.ceil(hrs))}h`:`Expires in ${Math.max(1,Math.ceil(hrs))}h`,bg:"var(--danger-bg-v3,#FDECEC)",color:"var(--danger-fg,#991B1B)",border:"var(--danger-border,#C47B7B)"};
  if(hrs<=168)return {label:lang==="fr"?`Expire dans ${Math.ceil(hrs/24)}j`:`Expires in ${Math.ceil(hrs/24)}d`,bg:"var(--warning-bg-v3,#FFF4D8)",color:"var(--warning-fg,#854D0E)",border:"var(--warning-border,#B28A48)"};
  return null;
 };
 const change=(k:keyof Form)=>(v:string)=>setForm(s=>({...s,[k]:v}));
 const current=screens.find(x=>x.id===screen)!;
 const explain=(code:string)=>reasons[code]?reasons[code][lang]:serverMessage(code,lang);
 const loadDetail=useCallback(async(id:string)=>{
  const [s,e,tr]=await Promise.all([api<Screening[]>("GET","screening/"+id),api<TxEvent[]>("GET","transfusion/"+id),api<Trace[]>("GET","trace/"+id)]);
  setScreening(s.ok?s.data:[]);setEvents(e.ok?e.data:[]);setTrace(tr.ok?tr.data:null);
  const failure=(r:{ok:true}|{ok:false;status:number;error:string}):ReadFailure|undefined=>r.ok?undefined:{status:r.status,code:r.error};
  setUnread({screening:failure(s),events:failure(e),trace:failure(tr)});setDetailFor(id);
 },[]);
 const refresh=useCallback(async(keepId?:string)=>{
  const states=filter==="WORK"?WORK[screen]??[""]:[filter];
  const [lists,pol,rows,rcv]=await Promise.all([
   Promise.all(states.map(st=>api<Unit[]>("GET","units",{query:st?{limit:100,state:st}:{limit:100}}))),
   api<PolicyStatus>("GET","policy"),
   screen==="M15-S02"||screen==="M15-S04"?api<{kind:string;label:string}[]>("GET","policy-rows"):Promise.resolve(null),
   screen==="M15-S04"?api<{receiverId:string;shiftUntil:string}[]>("GET","custody-receivers"):Promise.resolve(null)]);
  const failed=lists.find(x=>!x.ok);
  if(!failed){
   const found=lists.flatMap(x=>x.ok?x.data:[]);
   setUnits(found);setPolicy(pol.ok?pol.data:null);
   setReceivers(rcv===null?undefined:rcv.ok?rcv.data:null);
   setStorage(rows===null?undefined:rows.ok?[...new Set(rows.data.filter(r=>r.kind==="STORAGE").map(r=>r.label))]:null);
   let next=found.find(x=>x.unitId===keepId)??null;
   // A unit that has just moved on to another step stays open so its new state can be read.
   if(!next&&keepId){const one=await api<Unit>("GET","unit/"+keepId);if(one.ok)next=one.data;}
   setSelected(next);
   if(next)void loadDetail(next.unitId);
   setState("ready");
  }else if(!failed.ok){
   setUnits([]);setSelected(null);setNotice(serverMessage(failed.error,lang));
   setState(failed.status===401?"signin":failed.status===403?"forbidden":"error");
  }
 },[filter,screen,loadDetail]);
 useEffect(()=>{void refresh();},[refresh]);
 // Entries belong to one unit and one person: they are cleared on a new selection and after every saved step.
 const pick=(u:Unit)=>{setForm(initial);setNotice("");setSelected(u);setStop(false);setScreening([]);setEvents([]);setTrace(null);setUnread({});setDetailFor("");void loadDetail(u.unitId);};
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
   setForm(initial);setNotice(t.success);await refresh(r.data.unitId);
  }finally{setBusy(false);}
 };
 const act=async(action:string,fields:Record<string,unknown>={},confirmText?:string)=>{
  if(!selected){setNotice(t.noSelection);return;}
  if(confirmText){
   const ok=await ask({title:current[lang],message:confirmText,tone:"danger"});
   if(!ok)return;
  }
  void post("action/"+selected.unitId,{action,expectedVersion:selected.version,commandId:crypto.randomUUID(),...fields},selected.unitId);
 };
 const invalid=()=>setNotice(t.invalid);
 const intake=()=>{
  const r=form.results.trim()?parseResults(form.results):[];
  if(!ref.test(form.unitRef)||!ref.test(form.productCode)||!/^[A-Za-z0-9_.:/+-]{1,40}$/.test(form.groupCode)||!ref.test(form.origin)||!form.expires||r===null){invalid();return;}
  const expIso=facilityInputToIso(form.expires)||new Date(form.expires).toISOString();
  const colIso=form.collected?(facilityInputToIso(form.collected)||new Date(form.collected).toISOString()):null;
  void post("receive",{unitRef:form.unitRef,productCode:form.productCode,groupCode:form.groupCode,originRef:form.origin,
   collectedAt:colIso,expiresAt:expIso,
   results:r.length?r:null,commandId:crypto.randomUUID()});
 };
 const sel=selected;
 const res=sel?.reservation;
 const allergyStatus=usePatientAllergyStatus(res?.patientRef,lang);
 const who=usePatientIdentities([...units.map(u=>u.reservation?.patientRef??""),res?.patientRef??""].filter(Boolean));
 const patientName=(id:string)=>who[id]?.name?patientLabel(who[id],lang):t.patientShort+" "+id.slice(0,8);
 const loaded=!!sel&&detailFor===sel.unitId;
 const blocked=policy?[policy.storageLocations===0&&t.storageRules,policy.screeningRules===0&&t.screeningRules,policy.compatibilityRules===0&&t.compatRules].filter(Boolean) as string[]:[];
 const field=(label:string,child:ReactElement<Record<string,unknown>>,wide?:boolean)=><KitField label={label} lang={lang} wide={wide}>{child}</KitField>;
 const text=(label:string,k:keyof Form,required=true,type="text",wide?:boolean)=>field(label,<input value={form[k]} type={type} required={required} spellCheck={false} autoComplete="off" onChange={e=>change(k)(e.target.value)}/>,wide);
 const storageField=(required:boolean)=>storage===null?<KitField label={t.reviewStorage} lang={lang} hint={t.storageUnread}><input value={form.storage} required={required} autoComplete="off" onChange={e=>change("storage")(e.target.value)}/></KitField>
  :field(t.reviewStorage,<select value={form.storage} required={required} onChange={e=>change("storage")(e.target.value)}><option value="">{t.choose}</option>{(storage??[]).map(x=><option key={x} value={x}>{x}</option>)}</select>);
 const submit=(label:string,icon:ReactNode,secondary?:ReactNode)=><FormActions primary={label} icon={icon} primaryClassName={styles.primaryAction} busy={busy} secondary={secondary}/>;
 return <section className={styles.root} data-workstation-state={state}>
  <div className={styles.head}><div><h1 data-screen-id={screen}>{current[lang]}</h1></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <nav className={styles.nav} aria-label={lang==="fr"?"Postes de la banque de sang":"Blood bank workstations"}>{screens.map(s=>{const Icon=NAV_ICON[s.id];return <Link key={s.id} href={screenPath(s.id)} data-screen-id={s.id} aria-current={s.id===screen?"page":undefined}><Icon className="icon-md" aria-hidden="true"/>{s[lang]}</Link>;})}</nav>
  {state==="loading"&&<p role="status">{t.loading}</p>}
  {state==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {state==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {state==="error"&&<div role="alert"><RefusalState code={notice}/></div>}
  {state==="ready"&&!policy&&<p role="alert">{t.policyUnread}</p>}
  {state==="ready"&&blocked.length>0&&<p className={styles.warning} role="status">{t.notConfigured}{blocked.join(", ")}</p>}
  {state==="ready"&&(screen==="M15-S02"||screen==="M15-S03")&&<div role="tablist" aria-label={current[lang]} style={{display:"flex",gap:"0.5rem",marginBottom:"0.75rem",borderBottom:"1px solid var(--divider,#D9E0E7)",paddingBottom:"0.5rem"}}>
   <button type="button" role="tab" aria-selected={bbTab==="work"} className={bbTab==="work"?styles.primaryAction:actions.secondary} onClick={()=>setBbTab("work")}>{current[lang]}</button>
   <button type="button" role="tab" aria-selected={bbTab==="policy"} className={bbTab==="policy"?styles.primaryAction:actions.secondary} onClick={()=>setBbTab("policy")}>{lang==="fr"?"Règles & politique transfusionnelle":"Transfusion Policy Settings"}</button>
  </div>}
  {state==="ready"&&bbTab==="work"&&<div className={styles.panel}>
   <div className={styles.head}><h2>{t.unit}</h2><button className={actions.secondary} type="button" disabled={busy} onClick={()=>void refresh(sel?.unitId)}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
   <label className={styles.field}>{t.state}<select value={filter} onChange={e=>setFilter(e.target.value)}>
    {WORK[screen]&&<option value="WORK">{t.needsAction}</option>}<option value="">{t.all}</option>{["RECEIVED","QUARANTINED","AVAILABLE","RESERVED","ISSUED","ADMINISTERED","RETURNED","DISCARDED"].map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></label>
   {!units.length?<p role="status">{t.empty}</p>:<div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t.select}</th><th>{t.state}</th><th>{t.product}</th><th>{t.group}</th><th>{t.expiry}</th><th>{t.storage}</th></tr></thead>
    <tbody>{units.map(u=>{
     const badge=expiryBadge(u.expiresAt,u.expired);
     return <tr key={u.unitId}>
      <td><button className={actions.secondary} type="button" aria-pressed={sel?.unitId===u.unitId} onClick={()=>pick(u)}><Eye aria-hidden="true"/>{u.unitRef}</button></td>
      <td>{stateLabel(u.state,lang)}</td><td>{u.productCode}</td><td><strong>{u.groupCode}</strong></td>
      <td style={{fontVariantNumeric:"tabular-nums"}}>{showTime(u.expiresAt,{seconds:true})}{badge&&<span style={{marginLeft:"0.45rem",display:"inline-block",padding:"0.1rem 0.45rem",fontSize:"0.74rem",fontWeight:600,borderRadius:"4px",background:badge.bg,color:badge.color,border:`1px solid ${badge.border}`}}>{badge.label}</span>}</td>
      <td>{u.storageCode??"-"}</td></tr>;
    })}</tbody></table></div>}
  </div>}
  {state==="ready"&&bbTab==="work"&&sel&&<div className={styles.panel}>
   <h2>{sel.unitRef} - {stateLabel(sel.state,lang)} (v{sel.version})</h2>
   {res?.patientRef&&<PatientBanner name={patientName(res.patientRef)} identifier={res.patientRef.slice(0,8)} location={`${sel.unitRef} · ${sel.productCode} (${sel.groupCode})`} demographics={`${t.reservation}: ${stateLabel(res.status,lang)} · ${t.checks}: ${res.bedsideChecksPassed}/2${res.reactionOpen?" · "+t.reactionOpen:""}`} allergy={allergyStatus} lang={lang}/>}
   {res&&<p className={styles.muted}>{patientName(res.patientRef)} · {t.reservation}: {stateLabel(res.status,lang)}; {t.checks}: {res.bedsideChecksPassed}/2{res.reactionOpen?" - "+t.reactionOpen:""}</p>}
   {screen==="M15-S01"&&<>
    {["RECEIVED","QUARANTINED","AVAILABLE","RETURNED"].includes(sel.state)&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.reason)){invalid();return;}act("DISCARD",{reasonCode:form.reason},t.confirmDiscard);}}>
     <FormSection legend={t.reason}>{text(t.reason,"reason")}</FormSection>
     <div className="form-actions">
      {["RECEIVED","AVAILABLE"].includes(sel.state)&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>{if(!ref.test(form.reason)){invalid();return;}act("QUARANTINE",{reasonCode:form.reason},t.confirmQuarantine);}}><ShieldAlert aria-hidden="true"/>{t.quarantine}</button>}
      <button className={actions.secondary} type="submit" disabled={busy}><Trash2 aria-hidden="true"/>{t.discard}</button>
     </div></form>}
    <details className={styles.details}><summary>{t.trace}</summary>
     {!loaded||unread.trace||!trace?<UnreadList failure={unread.trace??null} reading={!loaded}/>:<div className={styles.tableWrap}><table className={styles.table}><tbody>{trace.map(x=><tr key={x.version}><td>{x.version}</td><td>{stateLabel(x.action,lang)}</td><td>{x.fromState?stateLabel(x.fromState,lang):"-"} → {stateLabel(x.toState,lang)}</td><td>{showTime(x.occurredAt,{seconds:true})}</td></tr>)}</tbody></table></div>}
    </details>
   </>}
   {screen==="M15-S02"&&sel.state==="RECEIVED"&&<>
    <h3>{t.addResults}</h3>
    {!loaded||unread.screening?<UnreadList failure={unread.screening??null} reading={!loaded}/>:!screening.length?<p role="status">{t.noEvents}</p>:<ul>{screening.map(s=><li key={s.testCode}>{s.testCode} = {s.resultCode}</li>)}</ul>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();const r=parseResults(form.results||screenRows.map(x=>`${x.testCode}=${x.resultCode}`).join("\n"));if(!r){invalid();return;}act("RECORD_SCREENING",{results:r});}}>
     <FormSection legend={t.addResults}>
      <div style={{display:"flex",flexDirection:"column",gap:"0.5rem"}}>
       {screenRows.map((row,idx)=><div key={idx} style={{display:"grid",gridTemplateColumns:"1fr 1fr auto",gap:"0.5rem",alignItems:"end"}}>
        <KitField label={lang==="fr"?"Test de dépistage":"Screening Test"} lang={lang}>
         <input value={row.testCode} list="m15-test-codes" onChange={e=>syncScreenRows(screenRows.map((r,i)=>i===idx?{...r,testCode:e.target.value}:r))}/>
        </KitField>
        <KitField label={lang==="fr"?"Résultat":"Result"} lang={lang}>
         <select value={row.resultCode} onChange={e=>syncScreenRows(screenRows.map((r,i)=>i===idx?{...r,resultCode:e.target.value}:r))}>
          <option value="">{lang==="fr"?"Choisir le résultat…":"Choose result…"}</option>{SCREEN_RESULTS.map(sr=><option key={sr} value={sr}>{stateLabel(sr,lang)}</option>)}
         </select>
        </KitField>
        {screenRows.length>1&&<button type="button" className={actions.secondary} aria-label={lang==="fr"?"Retirer la ligne":"Remove row"} onClick={()=>syncScreenRows(screenRows.filter((_,i)=>i!==idx))}><Trash2 className="icon-sm" aria-hidden="true"/></button>}
       </div>)}
       <datalist id="m15-test-codes">{DEFAULT_SCREEN_TESTS.map(tc=><option key={tc} value={tc}/>)}</datalist>
       <div><button type="button" className={actions.secondary} onClick={()=>syncScreenRows([...screenRows,{testCode:"",resultCode:""}])}><Plus className="icon-sm" aria-hidden="true"/>{lang==="fr"?"Ajouter un test":"Add screening test"}</button></div>
      </div>
     </FormSection>
     {submit(t.addResults,<FlaskConical aria-hidden="true"/>)}</form>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.storage)){invalid();return;}act("SCREEN_REVIEW",{storageCode:form.storage});}}>
     <FormSection legend={t.review}>{storageField(true)}</FormSection>
     {submit(t.review,<ClipboardCheck aria-hidden="true"/>)}</form>
   </>}
   {screen==="M15-S03"&&<>
    {sel.state==="AVAILABLE"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!uuid.test(form.patient)||!ref.test(form.request)){invalid();return;}act("RESERVE",{patientRef:form.patient,requestRef:form.request});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.reserve}>
      <PatientPicker id="m15-patient" lang={lang} label={t.patient} value={form.patient} onChange={change("patient")}/>
      {text(t.request,"request")}
     </FormSection>
     {submit(t.reserve,<Check aria-hidden="true"/>)}</form>}
    {sel.state==="RESERVED"&&<div className={styles.actions}><button className={actions.secondary} type="button" disabled={busy} onClick={()=>act("RELEASE_RESERVATION")}><Unlock aria-hidden="true"/>{t.release}</button></div>}
   </>}
   {screen==="M15-S04"&&<>
    {sel.state==="RESERVED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!uuid.test(form.receiver)||!ref.test(form.transport)){invalid();return;}act("ISSUE",{receiverId:form.receiver,transportRef:form.transport});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.issue} columns={2} note={receivers===null?<span role="alert">{t.receiversUnread}</span>:receivers&&receivers.length===0?<span role="alert">{t.noReceivers}</span>:undefined}>
      {field(t.receiver,<select value={form.receiver} required onChange={e=>change("receiver")(e.target.value)}><option value="">{t.choose}</option>{(receivers??[]).map(r=><option key={r.receiverId} value={r.receiverId}>{staffName(staffList,r.receiverId,lang)} ({t.shiftUntil} {showTime(r.shiftUntil)})</option>)}</select>)}{text(t.transport,"transport")}</FormSection>
     {submit(t.issue,<Send aria-hidden="true"/>)}</form>}
    {sel.state==="ISSUED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.condition)){invalid();return;}act("RETURN",{conditionCode:form.condition},t.confirmReturn);}}>
     <FormSection legend={t.returnUnit}>{text(t.condition,"condition")}</FormSection>
     {submit(t.returnUnit,<Undo2 aria-hidden="true"/>)}</form>}
    {sel.state==="RETURNED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.reason)||(form.disposition==="AVAILABLE"&&!ref.test(form.storage))){invalid();return;}
      act("RETURN_REVIEW",{reasonCode:form.reason,disposition:form.disposition,storageCode:form.disposition==="AVAILABLE"?form.storage:null},form.disposition==="DISCARD"?t.confirmDiscard:undefined);}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.returnReview} columns={2}>
      {field(t.disposition,<select value={form.disposition} onChange={e=>change("disposition")(e.target.value)}><option value="AVAILABLE">{t.backToStock}</option><option value="DISCARD">{t.discard}</option></select>)}
      {text(t.reason,"reason")}
      {form.disposition==="AVAILABLE"&&storageField(true)}
     </FormSection>
     {submit(t.returnReview,<ClipboardCheck aria-hidden="true"/>)}</form>}
   </>}
   {screen==="M15-S05"&&sel.state==="ISSUED"&&<>
    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(220px,1fr))",gap:"0.75rem",padding:"0.85rem 1rem",border:"1px solid var(--brand,#073656)",background:"var(--info-bg-v3,#EAF2FB)",borderRadius:"var(--radius-card,8px)",marginBottom:"0.85rem"}}>
     <div>
      <div style={{fontSize:"0.74rem",textTransform:"uppercase",fontWeight:600,color:"var(--brand,#073656)",display:"flex",alignItems:"center",gap:"0.35rem"}}><ScanBarcode className="icon-sm" aria-hidden="true"/>{lang==="fr"?"Vérification visuelle / code-barres au chevet":"Bedside Dual-Person Visual/Barcode Check"}</div>
      <div style={{fontSize:"0.95rem",fontWeight:700,marginTop:"0.25rem"}}>{sel.unitRef} · {sel.groupCode} ({sel.productCode})</div>
      <div style={{fontSize:"0.82rem",color:"var(--secondary,#475569)"}}>{t.needTwo}</div>
     </div>
     <div style={{display:"flex",alignItems:"center",gap:"0.6rem"}}>
      {[1,2].map(n=>{const done=(res?.bedsideChecksPassed??0)>=n;return <div key={n} style={{flex:1,border:`1px solid ${done?"var(--success-border,#72A483)":"var(--border-strong,#CBD2D5)"}`,background:done?"var(--success-bg-v3,#EAF6ED)":"var(--surface,#FFFFFF)",borderRadius:"var(--radius-sm,6px)",padding:"0.5rem 0.65rem",textAlign:"center"}}>
       <div style={{fontSize:"0.72rem",textTransform:"uppercase",color:"var(--text-muted,#526174)"}}>{lang==="fr"?`Contrôle #${n}`:`Verifier #${n}`}</div>
       <strong style={{color:done?"var(--success-fg,#166534)":"var(--text-muted,#526174)"}}>{done?(lang==="fr"?"Validé":"Verified"):(lang==="fr"?"En attente":"Pending")}</strong>
      </div>;})}
     </div>
    </div>
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.scannedUnit)||!uuid.test(form.scannedPatient)){invalid();return;}act("BEDSIDE_CHECK",{scannedUnitRef:form.scannedUnit,scannedPatientRef:form.scannedPatient});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.check} columns={2}>{text(t.scannedUnit,"scannedUnit")}{text(t.scannedPatient,"scannedPatient")}</FormSection>
     {submit(t.check,<CheckCheck aria-hidden="true"/>)}</form>
    <div className={styles.actions}><button className={actions.secondary} type="button" disabled={busy||(res?.bedsideChecksPassed??0)<2} onClick={()=>act("ADMINISTER",{},t.confirmAdminister)}><Play aria-hidden="true"/>{t.administer}</button></div>
   </>}
   {screen==="M15-S06"&&sel.state==="ADMINISTERED"&&<>
    {res?.reactionOpen&&<p className={styles.warning} role="alert">{t.reactionOpen}</p>}
    <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.obsCode)||(form.obsRef&&!ref.test(form.obsRef))){invalid();return;}act("RECORD_OBSERVATION",{observationCode:form.obsCode,observationRef:form.obsRef||null});}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.observe} columns={2}>{text(t.obsCode,"obsCode")}{text(t.obsRef,"obsRef",false)}</FormSection>
     {submit(t.observe,<Activity aria-hidden="true"/>,<>
       {!res?.reactionOpen&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>{if(!ref.test(form.obsCode)){invalid();return;}act("REPORT_REACTION",{observationCode:form.obsCode,observationRef:form.obsRef||null},t.confirmReaction);}}><ShieldAlert aria-hidden="true"/>{t.reaction}</button>}
       {res?.reactionOpen&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>{if(!ref.test(form.obsCode)){invalid();return;}act("REVIEW_REACTION",{observationCode:form.obsCode,observationRef:form.obsRef||null});}}><ClipboardCheck aria-hidden="true"/>{t.reviewReaction}</button>}
       {res?.status==="ADMINISTERED"&&!res.reactionOpen&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>act("COMPLETE_TRANSFUSION")}><CheckCheck aria-hidden="true"/>{t.complete}</button>}
     </>)}</form>
   </>}
   {screen==="M15-S06"&&<><h3>{t.timeline}</h3>
    {!loaded||unread.events?<UnreadList failure={unread.events??null} reading={!loaded}/>:!events.length?<p role="status">{t.noEvents}</p>:<div className={styles.tableWrap}><table className={styles.table}><tbody>{events.map((x,i)=><tr key={i}><td>{stateLabel(x.kind,lang)}</td><td>{x.observationCode??"-"}</td><td>{x.observationRef??"-"}</td><td>{showTime(x.recordedAt,{seconds:true})}</td></tr>)}</tbody></table></div>}</>}
  </div>}
  {state==="ready"&&bbTab==="policy"&&screen==="M15-S02"&&<BloodPolicySettings lang={lang} kinds={S02_RULES}/>}
  {state==="ready"&&bbTab==="policy"&&screen==="M15-S03"&&<BloodPolicySettings lang={lang} kinds={S03_RULES}/>}
  {state==="ready"&&bbTab==="work"&&screen==="M15-S02"&&<div className={styles.panel}>
   <h2>{t.intake}</h2>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();intake();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.intake} columns={2}>
     {text(t.unitRef,"unitRef")}{text(t.productCode,"productCode")}
     {field(t.groupCode,<select value={form.groupCode} required onChange={e=>change("groupCode")(e.target.value)}><option value="">{t.choose}</option>{ABO_RH_GROUPS.map(g=><option key={g} value={g}>{g}</option>)}</select>)}
     {text(t.origin,"origin")}
     <FacilityDateTimeInput label={t.collected} lang={lang} value={form.collected} onChange={change("collected")}/>
     <FacilityDateTimeInput label={t.expires} lang={lang} required value={form.expires} onChange={change("expires")}/>
     <div className="field-wide" style={{display:"flex",flexDirection:"column",gap:"0.45rem"}}>
      <div style={{fontSize:"0.84rem",fontWeight:600}}>{lang==="fr"?"Résultats de dépistage initiaux (optionnel)":"Initial Screening Results (optional)"}</div>
      {screenRows.map((row,idx)=><div key={idx} style={{display:"grid",gridTemplateColumns:"1fr 1fr auto",gap:"0.5rem",alignItems:"end"}}>
       <KitField label={lang==="fr"?"Test":"Test"} lang={lang}><input value={row.testCode} list="m15-test-codes" onChange={e=>syncScreenRows(screenRows.map((r,i)=>i===idx?{...r,testCode:e.target.value}:r))}/></KitField>
       <KitField label={lang==="fr"?"Résultat":"Result"} lang={lang}><select value={row.resultCode} onChange={e=>syncScreenRows(screenRows.map((r,i)=>i===idx?{...r,resultCode:e.target.value}:r))}><option value="">{lang==="fr"?"Choisir le résultat…":"Choose result…"}</option>{SCREEN_RESULTS.map(sr=><option key={sr} value={sr}>{stateLabel(sr,lang)}</option>)}</select></KitField>
       {screenRows.length>1&&<button type="button" className={actions.secondary} aria-label="Remove" onClick={()=>syncScreenRows(screenRows.filter((_,i)=>i!==idx))}><Trash2 className="icon-sm" aria-hidden="true"/></button>}
      </div>)}
      <div><button type="button" className={actions.secondary} onClick={()=>syncScreenRows([...screenRows,{testCode:"",resultCode:""}])}><Plus className="icon-sm" aria-hidden="true"/>{lang==="fr"?"Ajouter un test":"Add test"}</button></div>
     </div>
    </FormSection>
    {submit(t.submitIntake,<PackagePlus aria-hidden="true"/>)}</form>
  </div>}
  {stop&&<p className={styles.stop} role="alert">{t.mismatch}</p>}
  {notice&&state==="ready"&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  <p className={styles.footer}>{t.footer}</p>
  {dialog}
 </section>;
}

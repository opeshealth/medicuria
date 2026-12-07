"use client";
/**
 * Blood bank screens M15-S01 to M15-S06: inventory, intake and screening, compatibility and reservation, issue and return, bedside
 * verification, transfusion monitoring. Every read and action goes through the /api/m15/proxy BFF. Nothing is assumed here: storage
 * locations, screening rules and compatibility rules are the hospital's own, and with no approved rule the service blocks the action.
 */
import {useCallback,useEffect,useState} from "react";
import type {ReactElement,ReactNode} from "react";
import {Activity,ArrowLeft,Check,CheckCheck,CircleAlert,CircleCheck,ClipboardCheck,Eye,FlaskConical,PackagePlus,Play,Plus,RotateCw,Send,ShieldAlert,Trash2,Undo2,Unlock} from "lucide-react";
import {Badge,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,Panel,PatientBanner,RequiredNote,SearchFilterBar,StateMessage,TabList,TabPanel,WorklistTable,facilityInputToIso,useConfirmDialog,type Column,type Tone} from "../dashboards/kit";
import {PatientPicker,patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {OutsideShell} from "../app-shell/ShellControls";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {recordNumber} from "../../lib/registry/patient-search";
import {api,uuid,ref,type Unit,type Screening,type TxEvent,type Trace,type PolicyStatus} from "../../lib/m15/client";
import {type Screen} from "../../lib/m15/screens";
import {BloodPolicySettings} from "./BloodPolicySettings";
import ui from "../lab/lab-workspace.module.css";
import styles from "./blood-bank.module.css";
export type {Screen};
type Locale="en"|"fr";
const TITLES:Record<Screen,{en:string;fr:string}>={
 "M15-S01":{en:"Blood unit inventory",fr:"Inventaire des unités de sang"},
 "M15-S02":{en:"Blood unit intake and screening",fr:"Réception et dépistage des unités"},
 "M15-S03":{en:"Compatibility and reservation",fr:"Compatibilité et réservation"},
 "M15-S04":{en:"Blood unit issue and return",fr:"Délivrance et retour des unités"},
 "M15-S05":{en:"Bedside transfusion verification",fr:"Vérification transfusionnelle au chevet"},
 "M15-S06":{en:"Transfusion monitoring and reaction",fr:"Surveillance transfusionnelle et réaction"},
};
const S02_RULES=["STORAGE","SCREENING"] as ("STORAGE"|"SCREENING")[],S03_RULES=["COMPATIBILITY"] as "COMPATIBILITY"[];
const ABO_RH_GROUPS=["O+","O-","A+","A-","B+","B-","AB+","AB-"] as const;
const UNIT_STATES=["RECEIVED","QUARANTINED","AVAILABLE","RESERVED","ISSUED","ADMINISTERED","RETURNED","DISCARDED"] as const;
const d={
 en:{language:"Language",needsAction:"Waiting at this step",all:"All units",tabs:"Units by state",work:"Units",rules:"Blood bank rules",search:"Search by unit, product, group or patient",
  retry:"Try again",loading:"Loading…",failedTitle:"The blood units could not be loaded",failed:"Nothing was changed. Check your connection, then try again.",stale:"The list could not be refreshed, so it may be out of date.",
  signin:"Your session has ended. Sign in with your hospital account to continue.",forbidden:"Your role does not give access to the blood bank.",
  empty:"Nothing waiting here.",noMatch:"No unit matches your search.",open:"Open",back:"Back to the list",state:"State",action:"Action",
  unit:"Unit",product:"Product",group:"Group",expiry:"Expires",expired:"Expired",expiresIn:"Expires in",hours:"h",days:"d",storage:"Storage",patient:"Patient",reservation:"Reservation",
  policyUnread:"The blood bank rules could not be read, so some actions may be refused.",
  notConfigured:"Not set up yet, so the related actions are blocked: ",storageRules:"approved storage locations",screeningRules:"screening rules",compatRules:"compatibility rules",
  intake:"Register a received unit",unitRef:"Unit number",productCode:"Product code",groupCode:"Blood group of the unit",origin:"Where the unit comes from (reference)",
  collected:"Collection time (optional)",expires:"Expiry time",firstResults:"Screening results, if already known",submitIntake:"Register unit",
  addResults:"Record screening results",screenTest:"Screening test",screenResult:"Result",screenHint:"Use the test and result codes of the hospital's screening rules.",rulesInForce:"Screening rules in force: ",
  addRow:"Add a test",removeRow:"Remove this test",recorded:"Results already recorded",review:"Review the screening and store the unit",reviewStorage:"Storage location",
  storageUnread:"The approved storage locations could not be read. Type the approved location; the service checks it.",choose:"Choose…",
  quarantineSection:"Quarantine or discard",quarantine:"Quarantine",discard:"Discard unit",reason:"Reason",
  reserveSection:"Reserve this unit for a patient",request:"Transfusion request reference",reserve:"Reserve unit",release:"Release reservation",
  issueSection:"Issue the unit",receiver:"Staff member receiving the unit",noReceivers:"No other staff member on shift may receive blood. The blood bank manager must give a ward nurse the right to receive blood, and a shift.",
  receiversUnread:"The list of staff on shift could not be read.",shiftUntil:"on shift until",transport:"Transport reference",issue:"Issue unit",
  returnSection:"Record the return of the unit",condition:"Condition of the unit on return",returnUnit:"Record return",
  returnReview:"Decide on the returned unit",disposition:"Decision",backToStock:"Return to stock",
  checkSection:"Bedside check",checkIntro:"Two different staff members must each pass the check before the transfusion starts.",checker:"Check",checkDone:"Passed",checkWaiting:"Waiting",
  scannedUnit:"Unit number scanned from the bag",scannedPatient:"Patient wristband code",check:"Record bedside check",administer:"Start transfusion",checks:"Bedside checks passed",
  mismatch:"STOP. The patient or the unit does not match. Do not transfuse. The mismatch has been recorded and escalated.",
  observeSection:"Record an observation",obsCode:"Observation",obsRef:"Observation record reference (optional)",observe:"Record observation",reaction:"Report a reaction",
  reviewReaction:"Record the reaction review",complete:"Complete transfusion",reactionOpen:"A reaction is open and escalated. The transfusion cannot be completed until a second person has reviewed it.",
  timeline:"Transfusion timeline",trace:"Unit history",noEvents:"Nothing recorded yet.",step:"Step",from:"From",to:"To",time:"Time",what:"Event",
  invalid:"Check the values. References use letters, digits and . _ : / - only.",incompleteRows:"Fill in both the test and the result on each line, or remove the line.",
  confirmDiscard:"Discard this unit? This cannot be undone.",confirmQuarantine:"Quarantine this unit?",confirmReserve:"Reserve this unit for this patient?",confirmRelease:"Release this reservation?",
  confirmIssue:"Issue this unit for this patient?",confirmReturn:"Record this unit as returned?",confirmAdminister:"Both bedside checks passed. Start the transfusion of this unit for this patient?",
  confirmReaction:"Report a transfusion reaction? It is escalated at once.",confirmComplete:"Record this transfusion as complete?",
  success:"Saved.",denied:"Not saved. ",changed:"This unit changed. It was refreshed: check it and try again."},
 fr:{language:"Langue",needsAction:"En attente à cette étape",all:"Toutes les unités",tabs:"Unités par état",work:"Unités",rules:"Règles de la banque de sang",search:"Rechercher par unité, produit, groupe ou patient",
  retry:"Réessayer",loading:"Chargement…",failedTitle:"Les unités de sang n’ont pas pu être chargées",failed:"Rien n’a été modifié. Vérifiez votre connexion, puis réessayez.",stale:"La liste n’a pas pu être actualisée ; elle n’est peut-être plus à jour.",
  signin:"Votre session est terminée. Connectez-vous avec votre compte hospitalier pour continuer.",forbidden:"Votre rôle ne donne pas accès à la banque de sang.",
  empty:"Rien en attente ici.",noMatch:"Aucune unité ne correspond à votre recherche.",open:"Ouvrir",back:"Retour à la liste",state:"État",action:"Action",
  unit:"Unité",product:"Produit",group:"Groupe",expiry:"Expire",expired:"Expirée",expiresIn:"Expire dans",hours:"h",days:"j",storage:"Stockage",patient:"Patient",reservation:"Réservation",
  policyUnread:"Les règles de la banque de sang n’ont pas pu être lues ; certaines actions peuvent être refusées.",
  notConfigured:"Pas encore configuré ; les actions liées sont bloquées : ",storageRules:"lieux de stockage approuvés",screeningRules:"règles de dépistage",compatRules:"règles de compatibilité",
  intake:"Enregistrer une unité reçue",unitRef:"Numéro de l’unité",productCode:"Code du produit",groupCode:"Groupe sanguin de l’unité",origin:"Provenance de l’unité (référence)",
  collected:"Heure de prélèvement (facultatif)",expires:"Heure d’expiration",firstResults:"Résultats de dépistage, s’ils sont déjà connus",submitIntake:"Enregistrer l’unité",
  addResults:"Enregistrer les résultats de dépistage",screenTest:"Test de dépistage",screenResult:"Résultat",screenHint:"Utilisez les codes de test et de résultat des règles de dépistage de l’hôpital.",rulesInForce:"Règles de dépistage en vigueur : ",
  addRow:"Ajouter un test",removeRow:"Retirer ce test",recorded:"Résultats déjà enregistrés",review:"Revoir le dépistage et stocker l’unité",reviewStorage:"Lieu de stockage",
  storageUnread:"Les lieux de stockage approuvés n’ont pas pu être lus. Saisissez le lieu approuvé ; le service le vérifie.",choose:"Choisir…",
  quarantineSection:"Mettre en quarantaine ou éliminer",quarantine:"Mettre en quarantaine",discard:"Éliminer l’unité",reason:"Motif",
  reserveSection:"Réserver cette unité pour un patient",request:"Référence de la demande de transfusion",reserve:"Réserver l’unité",release:"Libérer la réservation",
  issueSection:"Délivrer l’unité",receiver:"Membre du personnel qui reçoit l’unité",noReceivers:"Aucun autre membre du personnel en service ne peut recevoir du sang. Le responsable de la banque de sang doit donner à un infirmier le droit de recevoir du sang, ainsi qu’une période de service.",
  receiversUnread:"La liste du personnel en service n’a pas pu être lue.",shiftUntil:"en service jusqu’à",transport:"Référence de transport",issue:"Délivrer l’unité",
  returnSection:"Enregistrer le retour de l’unité",condition:"État de l’unité au retour",returnUnit:"Enregistrer le retour",
  returnReview:"Décider du sort de l’unité retournée",disposition:"Décision",backToStock:"Remettre en stock",
  checkSection:"Contrôle au chevet",checkIntro:"Deux membres du personnel différents doivent chacun réussir le contrôle avant le début de la transfusion.",checker:"Contrôle",checkDone:"Réussi",checkWaiting:"En attente",
  scannedUnit:"Numéro de l’unité scanné sur la poche",scannedPatient:"Code du bracelet du patient",check:"Enregistrer le contrôle au chevet",administer:"Débuter la transfusion",checks:"Contrôles au chevet réussis",
  mismatch:"STOP. Le patient ou l’unité ne correspond pas. Ne pas transfuser. L’écart a été enregistré et escaladé.",
  observeSection:"Enregistrer une observation",obsCode:"Observation",obsRef:"Référence de l’observation (facultatif)",observe:"Enregistrer l’observation",reaction:"Signaler une réaction",
  reviewReaction:"Enregistrer la revue de la réaction",complete:"Terminer la transfusion",reactionOpen:"Une réaction est ouverte et escaladée. La transfusion ne peut pas être terminée avant sa revue par une deuxième personne.",
  timeline:"Chronologie de la transfusion",trace:"Historique de l’unité",noEvents:"Rien d’enregistré pour l’instant.",step:"Étape",from:"De",to:"Vers",time:"Heure",what:"Événement",
  invalid:"Vérifiez les valeurs. Les références utilisent uniquement des lettres, des chiffres et . _ : / -.",incompleteRows:"Renseignez le test et le résultat sur chaque ligne, ou retirez la ligne.",
  confirmDiscard:"Éliminer cette unité ? Cette action est irréversible.",confirmQuarantine:"Mettre cette unité en quarantaine ?",confirmReserve:"Réserver cette unité pour ce patient ?",confirmRelease:"Libérer cette réservation ?",
  confirmIssue:"Délivrer cette unité pour ce patient ?",confirmReturn:"Enregistrer le retour de cette unité ?",confirmAdminister:"Les deux contrôles au chevet sont réussis. Débuter la transfusion de cette unité pour ce patient ?",
  confirmReaction:"Signaler une réaction transfusionnelle ? Elle est escaladée aussitôt.",confirmComplete:"Enregistrer la fin de cette transfusion ?",
  success:"Enregistré.",denied:"Non enregistré. ",changed:"Cette unité a changé. Elle a été actualisée : vérifiez-la et réessayez."}
} as const;
const reasons:Record<string,{en:string;fr:string}>={
 screening_policy_not_configured:{en:"No approved screening rule exists for this product.",fr:"Aucune règle de dépistage approuvée pour ce produit."},
 compatibility_policy_not_configured:{en:"No approved compatibility rule exists.",fr:"Aucune règle de compatibilité approuvée."},
 storage_policy_not_configured:{en:"No approved storage location exists.",fr:"Aucun lieu de stockage approuvé."},
 storage_not_approved:{en:"That storage location is not approved.",fr:"Ce lieu de stockage n’est pas approuvé."},
 incompatible_unit:{en:"This unit is not compatible under the approved rules.",fr:"Unité non compatible selon les règles approuvées."},
 patient_grouping_evidence_required:{en:"The laboratory must first confirm the patient's blood group.",fr:"Le laboratoire doit d’abord confirmer le groupe sanguin du patient."},
 crossmatch_evidence_required:{en:"The laboratory must first record the crossmatch.",fr:"Le laboratoire doit d’abord enregistrer l’épreuve de compatibilité."},
 crossmatch_incompatible:{en:"The crossmatch result is not compatible.",fr:"Le résultat de l’épreuve de compatibilité n’est pas compatible."},
 patient_grouping_conflict:{en:"The laboratory's blood group results for this patient disagree. The laboratory must resolve them.",fr:"Les résultats de groupage de ce patient se contredisent. Le laboratoire doit trancher."},
 maker_checker_denied:{en:"A different person must do this step.",fr:"Une autre personne doit réaliser cette étape."},
 bedside_checker_must_be_independent:{en:"A different staff member must do the second check.",fr:"Un autre membre du personnel doit faire le second contrôle."},
 bedside_checks_incomplete:{en:"Two passed checks by two different people are required.",fr:"Deux contrôles réussis par deux personnes différentes sont requis."},
 reaction_review_pending:{en:"The open reaction must be reviewed first.",fr:"La réaction ouverte doit d’abord être revue."},
 unit_expired:{en:"The unit has expired.",fr:"L’unité est expirée."},
 evidence_revoked_or_expired:{en:"The laboratory evidence or the rule was withdrawn or has expired.",fr:"La preuve du laboratoire ou la règle a été retirée ou a expiré."}
};
type Form={unitRef:string;productCode:string;groupCode:string;origin:string;collected:string;expires:string;storage:string;reason:string;
 patient:string;request:string;receiver:string;transport:string;condition:string;disposition:string;scannedUnit:string;scannedPatient:string;obsCode:string;obsRef:string};
const initial:Form={unitRef:"",productCode:"",groupCode:"",origin:"",collected:"",expires:"",storage:"",reason:"",patient:"",request:"",receiver:"",transport:"",condition:"",disposition:"AVAILABLE",scannedUnit:"",scannedPatient:"",obsCode:"",obsRef:""};
type ScreenRow={testCode:string;resultCode:string};
const EMPTY_ROWS:ScreenRow[]=[{testCode:"",resultCode:""}];
// The unit states each workstation has work in. A screen opens on these so that waiting units are visible at once.
const WORK:Partial<Record<Screen,string[]>>={"M15-S02":["RECEIVED"],"M15-S03":["AVAILABLE","RESERVED"],"M15-S04":["RESERVED","ISSUED","RETURNED"],"M15-S05":["ISSUED"],"M15-S06":["ADMINISTERED"]};
/** The filled lines as results; null when a line is half filled or a code is not a valid reference. Empty lines are ignored. */
function screeningResults(lines:ScreenRow[]):ScreenRow[]|null{
 const filled=lines.map(r=>({testCode:r.testCode.trim(),resultCode:r.resultCode.trim()})).filter(r=>r.testCode||r.resultCode);
 return filled.length<=64&&filled.every(r=>ref.test(r.testCode)&&ref.test(r.resultCode))?filled:null;
}
const stateTone=(state:string):Tone|undefined=>state==="AVAILABLE"?"good":state==="QUARANTINED"||state==="RETURNED"?"warning":state==="DISCARDED"?undefined:"info";

export function BloodBankWorkbench({screen}:{screen:Screen}){
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=d[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const [form,setForm]=useState<Form>(initial),[screenRows,setScreenRows]=useState<ScreenRow[]>(EMPTY_ROWS),[formError,setFormError]=useState("");
 const [units,setUnits]=useState<Unit[]>([]),[policy,setPolicy]=useState<PolicyStatus|null>(null);
 const [selected,setSelected]=useState<Unit|null>(null);
 const [screening,setScreening]=useState<Screening[]|null>(null),[events,setEvents]=useState<TxEvent[]|null>(null),[trace,setTrace]=useState<Trace[]|null>(null),[detailFor,setDetailFor]=useState("");
 const [tab,setTab]=useState(WORK[screen]?"WORK":"ALL"),[query,setQuery]=useState(""),[section,setSection]=useState<"work"|"rules">("work");
 const [storage,setStorage]=useState<string[]|null|undefined>(undefined),[screenRules,setScreenRules]=useState<string[]>([]);
 const [receivers,setReceivers]=useState<{receiverId:string;shiftUntil:string}[]|null|undefined>(undefined);
 const staffList=useStaffNames();
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading"),[stale,setStale]=useState(false);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<{kind:"saved"|"problem";text:string}|null>(null),[stop,setStop]=useState(false);
 const change=(k:keyof Form)=>(v:string)=>{setForm(s=>({...s,[k]:v}));setFormError("");};
 const explain=(code:string)=>reasons[code]?reasons[code][lang]:serverMessage(code,lang);
 const loadDetail=useCallback(async(id:string)=>{
  const [s,e,tr]=await Promise.all([api<Screening[]>("GET","screening/"+id),api<TxEvent[]>("GET","transfusion/"+id),api<Trace[]>("GET","trace/"+id)]);
  setScreening(s.ok?s.data:null);setEvents(e.ok?e.data:null);setTrace(tr.ok?tr.data:null);setDetailFor(id);
 },[]);
 const refresh=useCallback(async(keepId?:string)=>{
  const [list,pol,rules,rcv]=await Promise.all([
   api<Unit[]>("GET","units",{query:{limit:200}}),
   api<PolicyStatus>("GET","policy"),
   screen==="M15-S02"||screen==="M15-S04"?api<{kind:string;label:string}[]>("GET","policy-rows"):Promise.resolve(null),
   screen==="M15-S04"?api<{receiverId:string;shiftUntil:string}[]>("GET","custody-receivers"):Promise.resolve(null)]);
  if(!list.ok){
   if(list.status===401||list.status===403){setUnits([]);setSelected(null);setState(list.status===401?"signin":"forbidden");}
   else{setStale(true);setState(s=>s==="ready"?"ready":"error");}
   return;
  }
  setUnits(list.data);setPolicy(pol.ok?pol.data:null);setStale(false);
  setReceivers(rcv===null?undefined:rcv.ok?rcv.data:null);
  setStorage(rules===null?undefined:rules.ok?[...new Set(rules.data.filter(r=>r.kind==="STORAGE").map(r=>r.label))]:null);
  setScreenRules(rules?.ok?rules.data.filter(r=>r.kind==="SCREENING").map(r=>r.label):[]);
  if(keepId){
   // A unit that has just moved on to another step stays open so its new state can be read.
   let next=list.data.find(x=>x.unitId===keepId)??null;
   if(!next){const one=await api<Unit>("GET","unit/"+keepId);if(one.ok)next=one.data;}
   setSelected(next);
   if(next)void loadDetail(next.unitId);
  }
  setState("ready");
 },[screen,loadDetail]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(()=>refresh(selected?.unitId),!busy);
 // Entries belong to one unit and one person: they are cleared on a new selection and after every saved step.
 const clearEntries=()=>{setForm(initial);setScreenRows(EMPTY_ROWS);setFormError("");};
 const pick=(u:Unit|null)=>{clearEntries();setNotice(null);setStop(false);setSelected(u);setScreening(null);setEvents(null);setTrace(null);setDetailFor("");if(u)void loadDetail(u.unitId);};
 const post=async(route:string,body:object,keep?:string)=>{
  if(busy)return;
  setBusy(true);setNotice(null);setStop(false);
  try{
   const r=await api<Unit>("POST",route,{body});
   if(!r.ok){
    if(r.error==="bedside_identity_mismatch")setStop(true);
    else setNotice({kind:"problem",text:r.error==="stale_version"?t.changed:t.denied+explain(r.error)});
    await refresh(keep);return;
   }
   clearEntries();setNotice({kind:"saved",text:t.success});await refresh(keep?r.data.unitId:undefined);
  }finally{setBusy(false);}
 };
 const sel=selected,res=sel?.reservation;
 const allergyStatus=usePatientAllergyStatus(res?.patientRef,lang);
 const who=usePatientIdentities([...units.map(u=>u.reservation?.patientRef??""),res?.patientRef??"",uuid.test(form.patient)?form.patient:""].filter(Boolean));
 const patientName=(id:string)=>patientLabel(who[id],lang)+" · "+recordNumber(id);
 const unitWords=(u:Unit)=>`${t.unit} ${u.unitRef} · ${u.productCode} · ${u.groupCode}`;
 /** One action on the open unit. With a question, the dialog names the unit and the patient before anything is sent. */
 const act=async(action:string,fields:Record<string,unknown>={},confirmWith?:{label:string;question:string;patient?:string;extra?:string;danger?:boolean})=>{
  if(!sel)return;
  if(confirmWith){
   const patient=confirmWith.patient??res?.patientRef;
   const message=[confirmWith.question,unitWords(sel),patient?patientName(patient):"",confirmWith.extra??""].filter(Boolean).join(" · ");
   if(!await ask({title:confirmWith.label,message,confirmLabel:confirmWith.label,tone:confirmWith.danger?"danger":"primary"}))return;
  }
  void post("action/"+sel.unitId,{action,expectedVersion:sel.version,commandId:crypto.randomUUID(),...fields},sel.unitId);
 };
 const invalid=(message:string=t.invalid)=>setFormError(message);
 const intake=()=>{
  const results=screeningResults(screenRows);
  if(!results){invalid(t.incompleteRows);return;}
  if(!ref.test(form.unitRef)||!ref.test(form.productCode)||!/^[A-Za-z0-9_.:/+-]{1,40}$/.test(form.groupCode)||!ref.test(form.origin)||!form.expires){invalid();return;}
  const expIso=facilityInputToIso(form.expires)||new Date(form.expires).toISOString();
  const colIso=form.collected?(facilityInputToIso(form.collected)||new Date(form.collected).toISOString()):null;
  void post("receive",{unitRef:form.unitRef,productCode:form.productCode,groupCode:form.groupCode,originRef:form.origin,collectedAt:colIso,expiresAt:expIso,results:results.length?results:null,commandId:crypto.randomUUID()});
 };
 const loaded=!!sel&&detailFor===sel.unitId;
 const blocked=policy?[policy.storageLocations===0&&t.storageRules,policy.screeningRules===0&&t.screeningRules,policy.compatibilityRules===0&&t.compatRules].filter(Boolean) as string[]:[];
 const field=(label:string,child:ReactElement<Record<string,unknown>>,hint?:string)=><Field label={label} lang={lang} hint={hint}>{child}</Field>;
 const text=(label:string,k:keyof Form,required=true,hint?:string)=>field(label,<input value={form[k]} required={required} spellCheck={false} autoComplete="off" onChange={e=>change(k)(e.target.value)}/>,hint);
 const storageField=()=>storage===null?field(t.reviewStorage,<input value={form.storage} required autoComplete="off" onChange={e=>change("storage")(e.target.value)}/>,t.storageUnread)
  :field(t.reviewStorage,<select value={form.storage} required onChange={e=>change("storage")(e.target.value)}><option value="">{t.choose}</option>{(storage??[]).map(x=><option key={x} value={x}>{x}</option>)}</select>);
 const submit=(label:string,icon:ReactNode,secondary?:ReactNode)=><><FormError message={formError}/><FormActions primary={label} icon={icon} primaryClassName={ui.primary} busy={busy} secondary={secondary}/></>;
 const expiry=(u:Unit)=>{
  const hours=(new Date(u.expiresAt).getTime()-Date.now())/3600000;
  return <>{showTime(u.expiresAt)} {u.expired?<Badge tone="urgent">{t.expired}</Badge>:!Number.isFinite(hours)?null
   :hours<=72?<Badge tone="urgent">{`${t.expiresIn} ${Math.max(1,Math.ceil(hours))} ${t.hours}`}</Badge>
   :hours<=168?<Badge tone="warning">{`${t.expiresIn} ${Math.ceil(hours/24)} ${t.days}`}</Badge>:null}</>;
 };
 const screeningLines=(legend:string,hint:boolean)=><FormSection legend={legend} note={hint?<>{t.screenHint}{screenRules.length>0&&<> {t.rulesInForce}{screenRules.join(" · ")}</>}</>:undefined}>
  {screenRows.map((row,idx)=><div key={idx} className={styles.line}>
   <Field label={t.screenTest} lang={lang}><input value={row.testCode} spellCheck={false} autoComplete="off" onChange={e=>{setFormError("");setScreenRows(screenRows.map((r,i)=>i===idx?{...r,testCode:e.target.value}:r));}}/></Field>
   <Field label={t.screenResult} lang={lang}><input value={row.resultCode} spellCheck={false} autoComplete="off" onChange={e=>{setFormError("");setScreenRows(screenRows.map((r,i)=>i===idx?{...r,resultCode:e.target.value}:r));}}/></Field>
   {screenRows.length>1&&<button type="button" className={ui.quiet} onClick={()=>setScreenRows(screenRows.filter((_,i)=>i!==idx))}><Trash2 aria-hidden="true"/>{t.removeRow}</button>}
  </div>)}
  <div><button type="button" className={ui.secondary} onClick={()=>setScreenRows([...screenRows,{testCode:"",resultCode:""}])}><Plus aria-hidden="true"/>{t.addRow}</button></div>
 </FormSection>;
 // Worklist: state tabs with counts, one search field, soonest expiry first.
 const work=WORK[screen];
 const inTab=(key:string)=>units.filter(u=>key==="ALL"||(key==="WORK"?work?.includes(u.state):u.state===key));
 const tabs=[...(work?[{key:"WORK",label:t.needsAction}]:[]),{key:"ALL",label:t.all},...UNIT_STATES.filter(st=>units.some(u=>u.state===st)).map(st=>({key:st as string,label:stateLabel(st,lang)}))];
 const activeTab=tabs.some(x=>x.key===tab)?tab:"ALL";
 const needle=query.trim().toLowerCase(),here=inTab(activeTab);
 const shown=here.filter(u=>!needle||[u.unitRef,u.productCode,u.groupCode,stateLabel(u.state,lang),u.reservation?patientName(u.reservation.patientRef):""].join(" ").toLowerCase().includes(needle))
  .sort((a,b)=>a.expiresAt.localeCompare(b.expiresAt));
 const columns:Column<Unit>[]=[
  {key:"unit",label:t.unit,render:u=><span className={ui.accession}>{u.unitRef}</span>},
  {key:"product",label:t.product,render:u=>u.productCode},
  {key:"group",label:t.group,render:u=><strong>{u.groupCode}</strong>},
  {key:"state",label:t.state,render:u=><Badge tone={stateTone(u.state)}>{stateLabel(u.state,lang)}</Badge>},
  {key:"expiry",label:t.expiry,render:expiry},
  {key:"storage",label:t.storage,render:u=>u.storageCode??"—"},
  {key:"patient",label:t.patient,render:u=>u.reservation?patientName(u.reservation.patientRef):"—"},
  {key:"action",label:t.action,render:u=><button type="button" className={ui.secondary} onClick={()=>pick(u)}><Eye aria-hidden="true"/>{t.open}</button>},
 ];
 const retry=<button type="button" className={ui.secondary} onClick={()=>void refresh(sel?.unitId)}><RotateCw aria-hidden="true"/>{t.retry}</button>;
 const hasRules=screen==="M15-S02"||screen==="M15-S03";
 return <><section className={ui.root} lang={lang} data-workstation-state={state}>
  <header className={ui.head}><h1 data-screen-id={screen}>{TITLES[screen][lang]}</h1>
   <OutsideShell><label className={ui.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></header>
  {stop&&<p className={styles.stop} role="alert"><ShieldAlert aria-hidden="true"/>{t.mismatch}</p>}
  <div className={ui.messages} aria-live="polite">{notice&&state==="ready"&&<p className={ui.message} data-kind={notice.kind} role="status">{notice.kind==="saved"?<CircleCheck aria-hidden="true"/>:<CircleAlert aria-hidden="true"/>}{notice.text}</p>}</div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<div role="alert"><StateMessage kind="login" message={t.signin} action={retry}/></div>}
  {state==="forbidden"&&<div role="alert"><StateMessage kind="denied" message={t.forbidden}/></div>}
  {state==="error"&&<div role="alert"><StateMessage kind="error" title={t.failedTitle} message={t.failed} action={retry}/></div>}
  {state==="ready"&&<fieldset className={ui.work} disabled={busy} aria-busy={busy}>
   {stale&&<StateMessage kind="unavailable" message={t.stale} action={retry}/>}
   {!policy&&<StateMessage kind="unavailable" message={t.policyUnread}/>}
   {blocked.length>0&&<div className={ui.notice} role="note"><p>{t.notConfigured}{blocked.join(", ")}</p>{hasRules&&section==="work"&&<button type="button" className={ui.secondary} onClick={()=>setSection("rules")}><ClipboardCheck aria-hidden="true"/>{t.rules}</button>}</div>}
   {hasRules&&!sel&&<TabList tabs={[{key:"work",label:t.work},{key:"rules",label:t.rules}]} active={section} onChange={setSection} label={TITLES[screen][lang]} idPrefix="m15-section"/>}
   {section==="rules"&&hasRules&&!sel&&<TabPanel idPrefix="m15-section" tabKey="rules" active><BloodPolicySettings lang={lang} kinds={screen==="M15-S02"?S02_RULES:S03_RULES}/></TabPanel>}
   {(section==="work"||!hasRules)&&!sel&&<div className={ui.stack}>
    <TabList tabs={tabs.map(x=>({...x,count:inTab(x.key).length}))} active={activeTab} onChange={setTab} label={t.tabs} idPrefix="m15-units"/>
    <SearchFilterBar query={query} onQueryChange={setQuery} placeholder={t.search} totalCount={here.length} filteredCount={shown.length} lang={lang}/>
    <TabPanel idPrefix="m15-units" tabKey={activeTab} active>
     {shown.length?<WorklistTable caption={t.tabs} columns={columns} rows={shown} rowKey={u=>u.unitId} rowTone={u=>u.expired?"urgent":undefined} clinical/>:<StateMessage kind="empty" message={needle?t.noMatch:t.empty}/>}
    </TabPanel>
    {screen==="M15-S02"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();intake();}}>
     <RequiredNote lang={lang}/>
     <FormSection legend={t.intake} columns={2}>
      {text(t.unitRef,"unitRef")}{text(t.productCode,"productCode")}
      {field(t.groupCode,<select value={form.groupCode} required onChange={e=>change("groupCode")(e.target.value)}><option value="">{t.choose}</option>{ABO_RH_GROUPS.map(g=><option key={g} value={g}>{g}</option>)}</select>)}
      {text(t.origin,"origin")}
      <FacilityDateTimeInput label={t.collected} lang={lang} value={form.collected} onChange={change("collected")}/>
      <FacilityDateTimeInput label={t.expires} lang={lang} required value={form.expires} onChange={change("expires")}/>
     </FormSection>
     {screeningLines(t.firstResults,true)}
     {submit(t.submitIntake,<PackagePlus aria-hidden="true"/>)}
    </form>}
   </div>}
   {sel&&<div className={ui.stack}>
    <div><button type="button" className={ui.quiet} onClick={()=>pick(null)}><ArrowLeft aria-hidden="true"/>{t.back}</button></div>
    {res?.patientRef&&<PatientBanner name={patientLabel(who[res.patientRef],lang)} identifier={recordNumber(res.patientRef)} demographics={unitWords(sel)} location={`${t.reservation}: ${stateLabel(res.status,lang)}`} allergy={allergyStatus} lang={lang}/>}
    <dl className={ui.facts}>
     <div><dt>{t.unit}</dt><dd className={ui.accession}>{sel.unitRef}</dd></div>
     <div><dt>{t.product}</dt><dd>{sel.productCode}</dd></div>
     <div><dt>{t.group}</dt><dd><strong>{sel.groupCode}</strong></dd></div>
     <div><dt>{t.state}</dt><dd><Badge tone={stateTone(sel.state)}>{stateLabel(sel.state,lang)}</Badge></dd></div>
     <div><dt>{t.expiry}</dt><dd>{expiry(sel)}</dd></div>
     <div><dt>{t.storage}</dt><dd>{sel.storageCode??"—"}</dd></div>
     {res&&<div><dt>{t.checks}</dt><dd>{res.bedsideChecksPassed} / 2</dd></div>}
    </dl>
    {screen==="M15-S01"&&<>
     {["RECEIVED","QUARANTINED","AVAILABLE","RETURNED"].includes(sel.state)&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.reason)){invalid();return;}void act("DISCARD",{reasonCode:form.reason},{label:t.discard,question:t.confirmDiscard,extra:form.reason,danger:true});}}>
      <FormSection legend={t.quarantineSection}>{text(t.reason,"reason")}
       <FormError message={formError}/>
       <div className="form-actions">
        {["RECEIVED","AVAILABLE"].includes(sel.state)&&<button className={ui.secondary} type="button" disabled={busy} onClick={()=>{if(!ref.test(form.reason)){invalid();return;}void act("QUARANTINE",{reasonCode:form.reason},{label:t.quarantine,question:t.confirmQuarantine,extra:form.reason,danger:true});}}><ShieldAlert aria-hidden="true"/>{t.quarantine}</button>}
        <button className={ui.danger} type="submit" disabled={busy}><Trash2 aria-hidden="true"/>{t.discard}</button>
       </div></FormSection></form>}
     <Panel title={t.trace}>
      {!loaded?<StateMessage kind="loading" message={t.loading}/>:!trace?<StateMessage kind="unavailable" message={t.failed} action={retry}/>:!trace.length?<StateMessage kind="empty" message={t.noEvents}/>
       :<WorklistTable caption={t.trace} rows={trace} rowKey={x=>String(x.version)} columns={[
        {key:"step",label:t.step,render:x=>stateLabel(x.action,lang)},{key:"from",label:t.from,render:x=>x.fromState?stateLabel(x.fromState,lang):"—"},
        {key:"to",label:t.to,render:x=>stateLabel(x.toState,lang)},{key:"time",label:t.time,render:x=>showTime(x.occurredAt,{seconds:true})}]}/>}
     </Panel>
    </>}
    {screen==="M15-S02"&&sel.state==="RECEIVED"&&<>
     <Panel title={t.recorded}>
      {!loaded?<StateMessage kind="loading" message={t.loading}/>:!screening?<StateMessage kind="unavailable" message={t.failed} action={retry}/>:!screening.length?<StateMessage kind="empty" message={t.noEvents}/>
       :<WorklistTable caption={t.recorded} rows={screening} rowKey={x=>x.testCode} columns={[{key:"test",label:t.screenTest,render:x=>x.testCode},{key:"result",label:t.screenResult,render:x=>stateLabel(x.resultCode,lang)},{key:"time",label:t.time,render:x=>showTime(x.recordedAt)}]}/>}
     </Panel>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();const results=screeningResults(screenRows);if(!results||!results.length){invalid(t.incompleteRows);return;}void act("RECORD_SCREENING",{results});}}>
      {screeningLines(t.addResults,true)}
      <FormError message={formError}/>
      <div className="form-actions"><button type="submit" className={ui.secondary} disabled={busy}><FlaskConical aria-hidden="true"/>{t.addResults}</button></div>
     </form>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.storage)){invalid();return;}void act("SCREEN_REVIEW",{storageCode:form.storage});}}>
      <FormSection legend={t.review}>{storageField()}</FormSection>
      <FormActions primary={t.review} icon={<ClipboardCheck aria-hidden="true"/>} primaryClassName={ui.primary} busy={busy}/></form>
    </>}
    {screen==="M15-S03"&&<>
     {sel.state==="AVAILABLE"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!uuid.test(form.patient)||!ref.test(form.request)){invalid();return;}void act("RESERVE",{patientRef:form.patient,requestRef:form.request},{label:t.reserve,question:t.confirmReserve,patient:form.patient});}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.reserveSection}>
       <PatientPicker id="m15-patient" lang={lang} label={t.patient} value={form.patient} onChange={change("patient")}/>
       {text(t.request,"request")}
      </FormSection>
      {submit(t.reserve,<Check aria-hidden="true"/>)}</form>}
     {sel.state==="RESERVED"&&<div className={ui.rowActions}><button className={ui.secondary} type="button" disabled={busy} onClick={()=>void act("RELEASE_RESERVATION",{},{label:t.release,question:t.confirmRelease})}><Unlock aria-hidden="true"/>{t.release}</button></div>}
    </>}
    {screen==="M15-S04"&&<>
     {sel.state==="RESERVED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!uuid.test(form.receiver)||!ref.test(form.transport)){invalid();return;}void act("ISSUE",{receiverId:form.receiver,transportRef:form.transport},{label:t.issue,question:t.confirmIssue,extra:`${t.receiver}: ${staffName(staffList,form.receiver,lang)}`});}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.issueSection} columns={2} note={receivers===null?<span role="alert">{t.receiversUnread}</span>:receivers&&receivers.length===0?<span role="alert">{t.noReceivers}</span>:undefined}>
       {field(t.receiver,<select value={form.receiver} required onChange={e=>change("receiver")(e.target.value)}><option value="">{t.choose}</option>{(receivers??[]).map(r=><option key={r.receiverId} value={r.receiverId}>{staffName(staffList,r.receiverId,lang)} ({t.shiftUntil} {showTime(r.shiftUntil)})</option>)}</select>)}{text(t.transport,"transport")}</FormSection>
      {submit(t.issue,<Send aria-hidden="true"/>)}</form>}
     {sel.state==="ISSUED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.condition)){invalid();return;}void act("RETURN",{conditionCode:form.condition},{label:t.returnUnit,question:t.confirmReturn,extra:form.condition});}}>
      <FormSection legend={t.returnSection}>{text(t.condition,"condition")}</FormSection>
      {submit(t.returnUnit,<Undo2 aria-hidden="true"/>)}</form>}
     {sel.state==="RETURNED"&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.reason)||(form.disposition==="AVAILABLE"&&!ref.test(form.storage))){invalid();return;}
       void act("RETURN_REVIEW",{reasonCode:form.reason,disposition:form.disposition,storageCode:form.disposition==="AVAILABLE"?form.storage:null},form.disposition==="DISCARD"?{label:t.discard,question:t.confirmDiscard,extra:form.reason,danger:true}:undefined);}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.returnReview} columns={2}>
       {field(t.disposition,<select value={form.disposition} onChange={e=>change("disposition")(e.target.value)}><option value="AVAILABLE">{t.backToStock}</option><option value="DISCARD">{t.discard}</option></select>)}
       {text(t.reason,"reason")}
       {form.disposition==="AVAILABLE"&&storageField()}
      </FormSection>
      {submit(t.returnReview,<ClipboardCheck aria-hidden="true"/>)}</form>}
    </>}
    {screen==="M15-S05"&&sel.state==="ISSUED"&&<>
     <Panel title={t.checkSection} description={t.checkIntro}>
      <ul className={styles.checks}>{[1,2].map(n=>{const done=(res?.bedsideChecksPassed??0)>=n;return <li key={n} data-done={done||undefined}>{t.checker} {n} <Badge tone={done?"good":undefined}>{done?t.checkDone:t.checkWaiting}</Badge></li>;})}</ul>
     </Panel>
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.scannedUnit)||!uuid.test(form.scannedPatient)){invalid();return;}void act("BEDSIDE_CHECK",{scannedUnitRef:form.scannedUnit,scannedPatientRef:form.scannedPatient});}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.check} columns={2}>{text(t.scannedUnit,"scannedUnit")}{text(t.scannedPatient,"scannedPatient")}
       <FormError message={formError}/>
       <div className="form-actions"><button type="submit" className={(res?.bedsideChecksPassed??0)<2?ui.primary:ui.secondary} disabled={busy}><CheckCheck aria-hidden="true"/>{t.check}</button></div>
      </FormSection></form>
     <div className={ui.rowActions}><button className={(res?.bedsideChecksPassed??0)>=2?ui.primary:ui.secondary} type="button" disabled={busy||(res?.bedsideChecksPassed??0)<2} onClick={()=>void act("ADMINISTER",{},{label:t.administer,question:t.confirmAdminister})}><Play aria-hidden="true"/>{t.administer}</button></div>
    </>}
    {screen==="M15-S06"&&sel.state==="ADMINISTERED"&&<>
     {res?.reactionOpen&&<div role="alert"><StateMessage kind="error" message={t.reactionOpen}/></div>}
     <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();if(!ref.test(form.obsCode)||(form.obsRef&&!ref.test(form.obsRef))){invalid();return;}void act("RECORD_OBSERVATION",{observationCode:form.obsCode,observationRef:form.obsRef||null});}}>
      <RequiredNote lang={lang}/>
      <FormSection legend={t.observeSection} columns={2}>{text(t.obsCode,"obsCode")}{text(t.obsRef,"obsRef",false)}</FormSection>
      {submit(t.observe,<Activity aria-hidden="true"/>,<>
        {!res?.reactionOpen&&<button className={ui.danger} type="button" disabled={busy} onClick={()=>{if(!ref.test(form.obsCode)){invalid();return;}void act("REPORT_REACTION",{observationCode:form.obsCode,observationRef:form.obsRef||null},{label:t.reaction,question:t.confirmReaction,extra:form.obsCode,danger:true});}}><ShieldAlert aria-hidden="true"/>{t.reaction}</button>}
        {res?.reactionOpen&&<button className={ui.secondary} type="button" disabled={busy} onClick={()=>{if(!ref.test(form.obsCode)){invalid();return;}void act("REVIEW_REACTION",{observationCode:form.obsCode,observationRef:form.obsRef||null});}}><ClipboardCheck aria-hidden="true"/>{t.reviewReaction}</button>}
        {res?.status==="ADMINISTERED"&&!res.reactionOpen&&<button className={ui.secondary} type="button" disabled={busy} onClick={()=>void act("COMPLETE_TRANSFUSION",{},{label:t.complete,question:t.confirmComplete})}><CheckCheck aria-hidden="true"/>{t.complete}</button>}
      </>)}</form>
    </>}
    {screen==="M15-S06"&&<Panel title={t.timeline}>
     {!loaded?<StateMessage kind="loading" message={t.loading}/>:!events?<StateMessage kind="unavailable" message={t.failed} action={retry}/>:!events.length?<StateMessage kind="empty" message={t.noEvents}/>
      :<WorklistTable caption={t.timeline} rows={events.map((x,i)=>({...x,key:String(i)}))} rowKey={x=>x.key} columns={[
       {key:"what",label:t.what,render:x=>stateLabel(x.kind,lang)},{key:"code",label:t.obsCode,render:x=>x.observationCode??"—"},{key:"time",label:t.time,render:x=>showTime(x.recordedAt,{seconds:true})}]}/>}
    </Panel>}
   </div>}
  </fieldset>}
 </section>{dialog}</>;
}

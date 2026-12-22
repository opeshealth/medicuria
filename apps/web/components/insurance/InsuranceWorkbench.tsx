"use client";
// The drawing's own sheet first, so this page's overrides come after it.
import "../drawn/Dw1";
import {useDrawnSidebar} from "../app-shell/ShellControls";
import {DrawnInsurance} from "../billing-and-cashier/cx/InsuranceRoute";
import Link from "next/link";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OutsideShell} from "../app-shell/ShellControls";
import {FolderOpen,LogIn,RefreshCw} from "lucide-react";
import {InFrontDialog,PanelAction,PatientBanner,StateMessage,useInFrontAwareConfirm} from "../dashboards/kit";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useCallback,useEffect,useState} from "react";
import {api,type Row} from "../../lib/insurance/client";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import styles from "./insurance.module.css";
import actions from "../shared-pickers/actions.module.css";
import {ListNote,useInsuranceList} from "./InsuranceShared";
import {InsuranceRecord} from "./InsuranceRecord";
import {AdjudicationForm,AppealDecisionForm,AppealForm,AuthorizationDecisionForm,AuthorizationForm,ClaimForm,ConfirmAdjudicationForm,CoverageForm,EligibilityForm,EndCoverageForm,ReviseClaimForm,SettlementForm,StepButtons,type FormContext,type Run,type Step} from "./InsuranceForms";
import {insuranceCodeLabel,insuranceRefusal} from "../../lib/insurance/settings";
import {formatMinor} from "../../lib/billing-and-cashier/format";
import {DBars,DCard,DGrid,DList,DRing,StatePill,Who,type Point} from "../billing-and-cashier/DrawnKit";
import drawn from "../billing-and-cashier/drawn.module.css";
import {AlertTriangle,FileBadge,ShieldCheck} from "lucide-react";
/** The owner's drawing (1-cashier-billing-finance.html) shows two insurance pages: "Cover & permission" (cover, prior permission) and "Claims".
 * The six workflow pages stay; inside each drawn page they are its tabs, because the drawn sidebar opens only the first of them. */
const DRAWN_PAGE:Record<Screen,"cover"|"claims">={"M20-S01":"cover","M20-S02":"cover","M20-S03":"cover","M20-S04":"claims","M20-S05":"claims","M20-S06":"claims"};
const DRAWN_WORDS={
 en:{cover:"Cover & permission",coverSub:"Who is covered, and by whom",claims:"Claims",claimsSub:"Create, check, send, adjudicate, confirm, settle, appeal",
  restricted:"Insurance is a restricted module: off until the hospital is authorised. The system is not connected to insurers, so claims and permissions are sent outside it and recorded here.",
  tabs:{"M20-S01":"Patient cover","M20-S02":"Prior permission","M20-S03":"Permission answers","M20-S04":"Prepare","M20-S05":"Send and decide","M20-S06":"Appeal and settle"},
  card:"Card",validTo:"Valid to",claim:"Claim",insurer:"Insurer",amount:"Amount",state:"State",drafts:"Drafts",withInsurers:"With insurers",denied:"Denied",settled:"Settled",
  byInsurerCount:"Patients covered, by insurer",coverState:"Cover state",number:"Number",byState:"Claims by state",byInsurer:"Claims by insurer",share:"Share",estimate:"Estimate"},
 fr:{cover:"Couverture et accord",coverSub:"Qui est couvert, et par qui",claims:"Demandes de remboursement",claimsSub:"Créer, vérifier, envoyer, juger, confirmer, régler, contester",
  restricted:"L’assurance est un module restreint : désactivé tant que l’hôpital n’est pas autorisé. Le système n’est pas relié aux assureurs : les demandes et accords sont envoyés en dehors et enregistrés ici.",
  tabs:{"M20-S01":"Couverture du patient","M20-S02":"Accord préalable","M20-S03":"Réponses aux accords","M20-S04":"Préparer","M20-S05":"Envoyer et juger","M20-S06":"Contester et régler"},
  card:"Carte",validTo:"Valide jusqu’au",claim:"Demande",insurer:"Assureur",amount:"Montant",state:"État",drafts:"Brouillons",withInsurers:"Chez les assureurs",denied:"Refusées",settled:"Réglées",
  byInsurerCount:"Patients couverts, par assureur",coverState:"État des couvertures",number:"Nombre",byState:"Demandes par état",byInsurer:"Demandes par assureur",share:"Part",estimate:"Estimation"}
} as const;
const STATE_TONE=(s:string):"ok"|"warn"|"urg"=>["ACTIVE","APPROVED","SETTLED"].includes(s)?"ok":["DENIED","CANCELLED","EXPIRED","ENDED"].includes(s)?"urg":"warn";
export type Screen="M20-S01"|"M20-S02"|"M20-S03"|"M20-S04"|"M20-S05"|"M20-S06";
type Locale="en"|"fr";
const screens:{id:Screen;en:string;fr:string}[]=[
 {id:"M20-S01",en:"Payer eligibility review",fr:"Examen de l'éligibilité auprès du payeur"},
 {id:"M20-S02",en:"Payer authorization request",fr:"Demande d'autorisation au payeur"},
 {id:"M20-S03",en:"Authorization tracking",fr:"Suivi des autorisations"},
 {id:"M20-S04",en:"Claim preparation",fr:"Préparation de la demande de remboursement"},
 {id:"M20-S05",en:"Claim submission and adjudication",fr:"Soumission et décision sur la demande"},
 {id:"M20-S06",en:"Claim appeal and settlement",fr:"Appel et règlement de la demande"}
];
/** The page strip: the six workflow pages plus the payer and plan set-up page (M20-S07, rendered by PayersAndPlans). */
export const insuranceStrip:{id:string;en:string;fr:string}[]=[...screens,{id:"M20-S07",en:"Insurance payers and plans",fr:"Assureurs et régimes d'assurance"}];
const dictionary={
 en:{choose:"Select",cover:"Cover",payerAnswer:"Payer answer",supportGroup:"Clinical support",documents:"Supporting documents",authorizations:"Approved authorizations",appealGroup:"Appeal",paymentGroup:"Payment",
  required:"Enter this value.",pickPatient:"Select the patient.",pickVisit:"Select the visit.",dateOrder:"Enter a date that is not before the start date.",future:"Enter a date and time in the future.",
  badSha:"Choose the document file so its fingerprint can be computed.",shaHint:"Choose each document file: its fingerprint (SHA-256) is computed on the server from the file. The hospital keeps the document itself.",badAmount:"Enter a whole number.",badCode:"Use letters, digits, dot, dash or underscore.",codeHint:"The code exactly as the payer states it.",
  badServices:"Each line needs a service, a quantity of at least 1 and a whole-number estimate, and no service twice.",badDocuments:"Each document needs a reference without commas and its 64-character SHA-256 value.",
  service:"Service",quantity:"Quantity",estimate:"Estimate (smallest currency unit)",addService:"Add a service",removeLine:"Remove line",addDocument:"Add a document",docRef:"Document reference",docSha:"Document file",
  noActivePayer:"No payer is in use. Set one up in Payer settings.",noCoverage:"No cover is registered. Register it on the eligibility screen.",noEligibility:"No current eligible decision for this cover. Record one on the eligibility screen.",
  noCodes:"This payer has no accepted service codes. Add them in Payer settings.",noAuthorization:"No approved authorization for this cover.",pickCoverFirst:"Select the cover first.",noGrounds:"This payer has no appeal grounds. Add them in Payer settings.",
  ended:"Ended",endCover:"End this cover",endDate:"Last covered day",confirmEnd:"End this cover? This cannot be undone.",estimateTotal:"Estimate",selectCover:"Open a cover in the list to record an eligibility decision or to end it.",
  selectRecord:"Open a record in the list to act on it.",open:"Open",waiting:"Waiting for action",record:"Record",coveragePeriod:"Period",
  language:"Language",refresh:"Refresh",work:"Live records",select:"Select",status:"Status",created:"Created",all:"All",
  empty:"No records found.",loading:"Loading",signin:"Hospital sign-in required.",forbidden:"Your role cannot access these records.",
  unavailable:"Insurance service unavailable.",invalid:"Some values are missing or not in the expected format. Check the 64-character SHA-256 values, the dates and the amounts (whole numbers).",
  success:"Saved.",
  
  
  confirmSubmit:"Send this version to the payer? It cannot be changed or undone afterwards.",confirmSettle:"Record this settlement in billing? This cannot be undone.",
  confirmCancel:"Cancel this record? This cannot be undone.",confirmAppeal:"Submit this appeal to the payer?",
  patient:"Patient",payer:"Payer",policy:"Policy reference",member:"Member reference",holder:"Policy holder reference",from:"Coverage from",to:"Coverage to",
  coverageCreate:"Register coverage",coverage:"Cover",responseRef:"Payer response reference",responseSha:"Payer response file",decision:"Eligibility decision",
  confirmedFrom:"Confirmed from",confirmedTo:"Confirmed to",exclusions:"Exclusions noted",validUntil:"Decision valid until",recordElig:"Record eligibility decision",
  history:"Eligibility checks",eligibility:"Eligibility decision used",encounter:"Visit",serviceDate:"Date of service",reqFrom:"Requested from",reqTo:"Requested to",
  services:"Requested services",support:"Clinical support reference",supportSha:"Clinical support file",due:"Payer response due (if communicated)",
  createAuth:"Save authorization draft",submitAuth:"Submit authorization request",openAuth:"Open authorization",overdue:"Overdue",
  outcome:"Outcome",decisionRef:"Payer decision reference",decisionSha:"Payer decision file",approved:"Approved amount (whole number, smallest currency unit)",limitUnits:"Approved limit (units)",
  denialReason:"Denial reason code",recordDecision:"Record payer decision",expire:"Mark expired",cancel:"Cancel",
  authIds:"Authorization IDs (separated by commas)",evidence:"Supporting documents (one per line: reference, SHA-256 value)",prepare:"Prepare claim from billing",
  validate:"Validate claim",revise:"Revise (new version)",findings:"Validation findings",versions:"Retained versions",
  submitClaim:"Submit validated claim",adjudication:"Record adjudication",remittance:"Remittance reference",responseDigest:"Payer response file",deniedLines:"Denied lines (one code per line)",
  confirmAdj:"Confirm adjudication (second person)",appealGround:"Appeal ground code",adjId:"Payer decision",submitAppeal:"Submit appeal",
  appealOutcome:"Appeal outcome",recordAppeal:"Record appeal decision",appealId:"Appeal",payment:"Payment reference",amount:"Settlement amount (whole number, smallest currency unit)",
  settle:"Reconcile and settle",total:"Total (smallest currency unit)",approvedCol:"Approved",version:"Version",detail:"Selected record",full:"Claim detail"},
 fr:{choose:"Choisir",cover:"Couverture",payerAnswer:"Réponse du payeur",supportGroup:"Justificatif clinique",documents:"Pièces justificatives",authorizations:"Autorisations approuvées",appealGroup:"Recours",paymentGroup:"Paiement",
  required:"Saisissez cette valeur.",pickPatient:"Choisissez le patient.",pickVisit:"Choisissez la consultation.",dateOrder:"Saisissez une date qui ne précède pas la date de début.",future:"Saisissez une date et une heure à venir.",
  badSha:"Choisissez le fichier du document pour en calculer l'empreinte.",shaHint:"Choisissez le fichier de chaque document : son empreinte (SHA-256) est calculée sur le serveur à partir du fichier. L'hôpital conserve le document lui-même.",badAmount:"Saisissez un nombre entier.",badCode:"Utilisez des lettres, chiffres, point, tiret ou soulignement.",codeHint:"Le code tel que le payeur l'indique.",
  badServices:"Chaque ligne exige un service, une quantité d'au moins 1 et une estimation en nombre entier, sans service répété.",badDocuments:"Chaque pièce exige une référence sans virgule et sa valeur SHA-256 de 64 caractères.",
  service:"Service",quantity:"Quantité",estimate:"Estimation (plus petite unité de la devise)",addService:"Ajouter un service",removeLine:"Retirer la ligne",addDocument:"Ajouter une pièce",docRef:"Référence de la pièce",docSha:"Fichier de la pièce",
  noActivePayer:"Aucun payeur en service. Paramétrez-en un dans Paramètres des payeurs.",noCoverage:"Aucune couverture enregistrée. Enregistrez-la sur l'écran d'éligibilité.",noEligibility:"Aucune décision d'éligibilité en cours pour cette couverture. Enregistrez-en une sur l'écran d'éligibilité.",
  noCodes:"Ce payeur n'a aucun code de service accepté. Ajoutez-les dans Paramètres des payeurs.",noAuthorization:"Aucune autorisation approuvée pour cette couverture.",pickCoverFirst:"Choisissez d'abord la couverture.",noGrounds:"Ce payeur n'a aucun motif de recours. Ajoutez-les dans Paramètres des payeurs.",
  ended:"Terminée",endCover:"Terminer cette couverture",endDate:"Dernier jour couvert",confirmEnd:"Terminer cette couverture ? Action irréversible.",estimateTotal:"Estimation",selectCover:"Ouvrez une couverture dans la liste pour enregistrer une décision d'éligibilité ou la terminer.",
  selectRecord:"Ouvrez un dossier dans la liste pour agir.",open:"Ouvrir",waiting:"En attente d'action",record:"Dossier",coveragePeriod:"Période",
  language:"Langue",refresh:"Actualiser",work:"Dossiers en temps réel",select:"Sélectionner",status:"État",created:"Créé",all:"Tous",
  empty:"Aucun dossier.",loading:"Chargement",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",
  unavailable:"Service d'assurance indisponible.",invalid:"Des valeurs manquent ou ne sont pas au format attendu. Vérifiez les valeurs SHA-256 de 64 caractères, les dates et les montants (nombres entiers).",
  success:"Enregistré.",
  
  
  confirmSubmit:"Envoyer cette version au payeur ? Elle ne pourra plus être modifiée ni annulée.",confirmSettle:"Enregistrer ce règlement dans la facturation ? Action irréversible.",
  confirmCancel:"Annuler ce dossier ? Action irréversible.",confirmAppeal:"Soumettre cet appel au payeur ?",
  patient:"Patient",payer:"Payeur",policy:"Référence de la police",member:"Référence du membre",holder:"Référence du titulaire",from:"Couverture du",to:"Couverture au",
  coverageCreate:"Enregistrer la couverture",coverage:"Couverture",responseRef:"Référence de la réponse du payeur",responseSha:"Fichier de la réponse du payeur",decision:"Décision d'éligibilité",
  confirmedFrom:"Confirmée du",confirmedTo:"Confirmée au",exclusions:"Exclusions relevées",validUntil:"Décision valide jusqu'à",recordElig:"Enregistrer la décision d'éligibilité",
  history:"Vérifications d'éligibilité",eligibility:"Décision d'éligibilité utilisée",encounter:"Consultation",serviceDate:"Date de service",reqFrom:"Demandée du",reqTo:"Demandée au",
  services:"Services demandés",support:"Référence du justificatif clinique",supportSha:"Fichier du justificatif clinique",due:"Réponse du payeur attendue (si communiquée)",
  createAuth:"Enregistrer le brouillon",submitAuth:"Soumettre la demande d'autorisation",openAuth:"Ouvrir l'autorisation",overdue:"En retard",
  outcome:"Résultat",decisionRef:"Référence de la décision du payeur",decisionSha:"Fichier de la décision",approved:"Montant approuvé (nombre entier, plus petite unité de la devise)",limitUnits:"Limite approuvée (unités)",
  denialReason:"Code du motif de refus",recordDecision:"Enregistrer la décision du payeur",expire:"Marquer expirée",cancel:"Annuler",
  authIds:"Identifiants des autorisations (séparés par des virgules)",evidence:"Pièces justificatives (une par ligne : référence, valeur SHA-256)",prepare:"Préparer depuis la facturation",
  validate:"Valider la demande",revise:"Réviser (nouvelle version)",findings:"Constats de validation",versions:"Versions conservées",
  submitClaim:"Soumettre la demande validée",adjudication:"Enregistrer la décision",remittance:"Référence de remise",responseDigest:"Fichier de la réponse du payeur",deniedLines:"Lignes refusées (un code par ligne)",
  confirmAdj:"Confirmer la décision (seconde personne)",appealGround:"Code du motif d'appel",adjId:"Décision du payeur",submitAppeal:"Soumettre l'appel",
  appealOutcome:"Résultat de l'appel",recordAppeal:"Enregistrer la décision d'appel",appealId:"Appel",payment:"Référence du paiement",amount:"Montant du règlement (nombre entier, plus petite unité de la devise)",
  settle:"Rapprocher et régler",total:"Total (plus petite unité de la devise)",approvedCol:"Approuvé",version:"Version",detail:"Dossier sélectionné",full:"Détail de la demande"}
} as const;
const listRoute:Record<Screen,string>={"M20-S01":"coverages","M20-S02":"authorizations","M20-S03":"authorizations","M20-S04":"claims","M20-S05":"claims","M20-S06":"claims"};
const filters:Record<Screen,string[]>={"M20-S01":[],"M20-S02":["DRAFT","SUBMITTED"],"M20-S03":["SUBMITTED","APPROVED","DENIED","EXPIRED","CANCELLED","DRAFT"],
 "M20-S04":["DRAFT","VALIDATED","CANCELLED"],"M20-S05":["VALIDATED","SUBMITTED","ADJUDICATED"],"M20-S06":["ADJUDICATED","APPEALED","SETTLED"]};
/** The states each screen exists to act on: shown first when the screen opens. Nothing is hidden. */
const pending:Record<Screen,string[]>={"M20-S01":[],"M20-S02":["DRAFT"],"M20-S03":["SUBMITTED"],"M20-S04":["DRAFT","VALIDATED"],"M20-S05":["VALIDATED","SUBMITTED"],"M20-S06":["ADJUDICATED","APPEALED"]};
/* total-cashier (13 Dec 2026): the drawn jobs (cashier, billing officer, finance manager) get the drawn pages only; this screen stays for the undrawn jobs. */
export function InsuranceWorkbench({screen}:{screen:Screen}){
 return useDrawnSidebar()?<DrawnInsurance page={DRAWN_PAGE[screen]==="claims"?"claims":"cover"}/>:<OldInsuranceWorkbench screen={screen}/>;
}
/* end total-cashier */
function OldInsuranceWorkbench({screen}:{screen:Screen}){
 const profile=useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=dictionary[lang];
 // Questions asked while a record is open use that record dialog's own bar (no stacked modal).
 const {ask,dialog,bridge}=useInFrontAwareConfirm(lang);
 const name=(code:unknown)=>insuranceCodeLabel(code,lang);
 // Amounts arrive as whole numbers in the smallest unit of the currency. The number of decimal places is not sent, so none is assumed.
 const money=(value:unknown,currency:unknown)=>value===null||value===undefined||!/^-?\d+$/.test(String(value))?"—":formatMinor(String(value),0,typeof currency==="string"?currency:"",lang);
 const day=(value:unknown)=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value??""));if(!m)return value?String(value):"—";const f=profile.values.dateFormat;return f==="MM/DD/YYYY"?m[2]+"/"+m[3]+"/"+m[1]:f==="YYYY-MM-DD"?m[0]:m[3]+"/"+m[2]+"/"+m[1];};
 const [rows,setRows]=useState<Row[]>([]);
 const [selectedId,setSelectedId]=useState("");
 const [detail,setDetail]=useState<Row|null>(null),[detailFailed,setDetailFailed]=useState("");
 const [state,setState]=useState<"loading"|"ready"|"signin"|"forbidden"|"error">("loading");
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState(""),[bad,setBad]=useState(false),[failure,setFailure]=useState("");
 const [filter,setFilter]=useState("");
 const [findings,setFindings]=useState<Row[]>([]);
 const [stamp,setStamp]=useState(0);
 const current=screens.find(s=>s.id===screen)!;
 const route=listRoute[screen];
 const refresh=useCallback(async()=>{
  // All records of the list (newest 100); the state chips filter them on the page so every chip can show its count.
  const query:Record<string,number|string>={limit:100};
  const response=await api<Row[]>("GET",route,{query});
  if(response.ok){setRows(response.data);setState("ready");setFailure("");}
  else{setRows([]);setFailure(response.error);setState(response.status===401?"signin":response.status===403?"forbidden":"error");}
 },[route]);
 useEffect(()=>{void refresh();},[refresh]);
 useAutoRefresh(()=>{if(!busy)void refresh();},state!=="signin"&&state!=="forbidden");
 const selected=rows.find(r=>r.id===selectedId)??null;
 // The full record is read again whenever the list shows a newer version of it.
 const selectedVersion=selected?String(selected.version??"")+String(selected.status??""):"";
 useEffect(()=>{
  let live=true;
  if(!selectedId||!selectedVersion||route==="coverages"){setDetail(null);setDetailFailed("");return;}
  void (async()=>{
   const r=await api<Row>("GET",(route==="authorizations"?"authorization/":"claim/")+selectedId);
   if(!live)return;
   if(r.ok){setDetail(r.data);setDetailFailed("");}else{setDetail(null);setDetailFailed(r.error);}
  })();
  return()=>{live=false;};
 },[selectedId,selectedVersion,route,stamp]);
 const checks=useInsuranceList(screen==="M20-S01"&&selected?"eligibility/"+selected.id:null,"limit=50",stamp);
 const payers=useInsuranceList("payers","limit=100",stamp);
 const patientName=usePatientNames(rows.map(r=>String(r.patient_ref??"")));
 const allergyStatus=usePatientAllergyStatus(selected?.patient_ref?String(selected.patient_ref):null,lang);
 const payerName=(id:unknown)=>String(payers.rows.find(p=>p.id===id)?.name??(lang==="fr"?"Payeur non lu":"Payer not read"));
 const run:Run=async(path,body,confirmText)=>{
  if(busy)return {saved:false,refusal:null};
  if(confirmText){
   const ok=await ask({title:current[lang],message:confirmText,tone:"danger"});
   if(!ok)return {saved:false,refusal:null};
  }
  setBusy(true);setNotice("");setBad(false);setFindings([]);
  try{
   const response=await api<Row>("POST",path,{body});
   if(!response.ok){const refusal=insuranceRefusal(response.error,lang);setNotice(refusal);setBad(true);return {saved:false,refusal};}
   // A 2xx is a save even when the answer has no body; the notice is shown first and the refresh can fail on its own.
   const data:Record<string,unknown>=response.data&&typeof response.data==="object"?response.data:{};
   if(Array.isArray(data.findings))setFindings(data.findings as Row[]);
   setNotice(t.success+(data.status?" "+t.status+(lang==="fr"?" : ":": ")+name(data.status):"")+(data.outcome?" · "+name(data.outcome):""));
   try{await refresh();}catch{/* the list shows its own read failure */}
   setStamp(s=>s+1);
   return {saved:true,refusal:null};
  }finally{setBusy(false);}
 };
 const x:FormContext={lang,t,busy,run,stamp,patientName,payerName,day,money};
 const first=pending[screen];
 const d=DRAWN_WORDS[lang],page=DRAWN_PAGE[screen];
 const [search,setSearch]=useState("");
 const inScreen=rows.filter(r=>!filters[screen].length||filters[screen].includes(String(r.status)));
 const q=search.trim().toLowerCase();
 const visible=inScreen.filter(r=>(!filter||String(r.status)===filter)&&(!q||[patientName(r.patient_ref),payerName(r.payer_id),String(r.member_ref??""),String(r.id??"")].join(" ").toLowerCase().includes(q)));
 const amountOf=(r:Row)=>Number(r.total_minor??r.estimate_minor??0)||0;
 const curOf=(l:Row[])=>Object.entries(l.reduce((m,r)=>({...m,[String(r.currency??"")]:(m[String(r.currency??"")]??0)+1}),{} as Record<string,number>)).sort((a,b)=>b[1]-a[1])[0]?.[0]??"";
 const cur=curOf(rows),inCur=rows.filter(r=>String(r.currency??"")===cur);
 const sumOf=(l:Row[])=>l.reduce((s,r)=>s+amountOf(r),0);
 const group=(l:Row[],key:(r:Row)=>string,val:(r:Row)=>number):Point[]=>[...l.reduce((m,r)=>m.set(key(r),(m.get(key(r))??0)+val(r)),new Map<string,number>())].filter(x=>x[1]).sort((a,b)=>b[1]-a[1]);
 const sorted=[...visible].sort((a,b)=>Number(first.includes(String(b.status)))-Number(first.includes(String(a.status))));
 const waiting=rows.filter(r=>first.includes(String(r.status))).length;
 const status=String(selected?.status??"");
 const full=detail&&detail.id===selected?.id?detail:null;
 const adjudications=((full?.adjudications as Row[]|undefined)??[]);
 const appeals=((full?.appeals as Row[]|undefined)??[]);
 const step=(label:string,icon:Step["icon"],path:string,confirm?:string):Step=>({label,icon,path,body:{expectedVersion:Number(selected?.version??0)},confirm});
 const steps:Step[]=!selected?[]:
  screen==="M20-S02"&&status==="DRAFT"?[step(t.submitAuth,"send","auth-submit/"+selected.id,t.confirmSubmit)]:
  screen==="M20-S03"?[...(status==="APPROVED"?[step(t.expire,"expire","auth-close/"+selected.id+"/expire")]:[]),...(status==="DRAFT"||status==="APPROVED"?[step(t.cancel,"cancel","auth-close/"+selected.id+"/cancel",t.confirmCancel)]:[])]:
  screen==="M20-S04"?[...(status==="DRAFT"?[step(t.validate,"check","claim-validate/"+selected.id)]:[]),...(status==="DRAFT"||status==="VALIDATED"?[step(t.cancel,"cancel","claim-cancel/"+selected.id,t.confirmCancel)]:[])]:
  screen==="M20-S05"&&status==="VALIDATED"?[step(t.submitClaim,"send","claim-submit/"+selected.id,t.confirmSubmit)]:[];
 // A later failed read keeps the forms (and what was typed in them) on screen; the list says it failed.
 const usable=state==="ready"||state==="error";
 return <section className={styles.root}>
  <div className={styles.head} data-module-id="M20" data-screen-id={screen} data-title={current[lang]}>
   <div className={drawn.head} data-drawn-head><span className={drawn.mark} aria-hidden="true">{page==="cover"?<ShieldCheck/>:<FileBadge/>}</span>
    <div><h1>{page==="cover"?d.cover:d.claims}</h1><p>{page==="cover"?d.coverSub:d.claimsSub}</p></div></div>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  {/* The role menu already lists these pages; the strip is only for a page opened outside the menu frame. */}
  <OutsideShell><nav className={styles.nav} aria-label={lang==="fr"?"Tâches d’assurance":"Insurance tasks"}>
   {insuranceStrip.map(s=><Link key={s.id} href={screenPath(s.id)} aria-current={s.id===screen?"page":undefined}>{s[lang]}</Link>)}
  </nav></OutsideShell>
  <p className={drawn.note+" "+drawn.warnNote}><AlertTriangle aria-hidden="true"/><span>{d.restricted}</span></p>
  {/* Tabs of the drawn page: the workflow pages it holds. Kept because the drawn sidebar opens only the first one; without them the others cannot be reached. */}
  <nav className={drawn.tabs} aria-label={page==="cover"?d.cover:d.claims}>{screens.filter(s=>DRAWN_PAGE[s.id]===page).map(s=><Link key={s.id} href={screenPath(s.id)} aria-current={s.id===screen?"page":undefined}>{d.tabs[s.id]}</Link>)}</nav>
  {page==="claims"&&state==="ready"&&<ul className={drawn.kpis} aria-label={d.claims}>
   {([[d.drafts,String(rows.filter(r=>r.status==="DRAFT").length),""],[d.withInsurers,money(sumOf(inCur.filter(r=>r.status==="SUBMITTED"||r.status==="APPEALED")),cur),"warn"],
     [d.denied,String(rows.filter(r=>r.status==="ADJUDICATED"&&Number(r.approved_minor??0)<Number(r.total_minor??0)).length),"urg"],[d.settled,money(sumOf(inCur.filter(r=>r.status==="SETTLED")),cur),"ok"]] as [string,string,string][])
    .map(([label,value,tone])=><li key={label} className={drawn.kpi+(tone?" "+drawn[tone]:"")}><span className={drawn.kpiIcon} aria-hidden="true"><FileBadge/></span><div><small className={drawn.small}>{label}</small><b className={drawn.kpiValue}>{value}</b></div></li>)}
  </ul>}
  <div className={styles.head}><h2>{t.work}{state==="ready"&&first.length>0?" · "+t.waiting+(lang==="fr"?" : ":": ")+waiting:""}</h2><PanelAction onClick={()=>{if(!busy){void refresh();setStamp(s=>s+1);}}} icon={RefreshCw}>{t.refresh}</PanelAction></div>
  {state==="loading"&&<StateMessage kind="loading" message={t.loading}/>}
  {state==="signin"&&<StateMessage kind="login" message={t.signin} action={<PanelAction href={screenPath("G-S01")} icon={LogIn}>{lang==="fr"?"Se connecter":"Sign in"}</PanelAction>}/>}
  {state==="forbidden"&&<div role="alert"><StateMessage kind="denied" message={t.forbidden}/></div>}
  {state==="error"&&<StateMessage kind="error" title={t.unavailable} message={failure?insuranceRefusal(failure,lang):t.unavailable}/>}
  {notice&&usable&&<p className={styles.notice} role={bad?"alert":"status"} aria-live="polite">{notice}</p>}
  {usable&&<DList id={"m20-"+screen} lang={lang} label={t.work} query={search} onQuery={setSearch} shown={visible.length} total={inScreen.length}
   chips={filters[screen].length>0?[{key:"",label:t.all,count:inScreen.length},...filters[screen].map(st=>({key:st,label:name(st),count:inScreen.filter(r=>String(r.status)===st).length}))]:undefined}
   chip={filter} onChip={setFilter}>
   {state!=="ready"?null:!visible.length?<StateMessage kind="empty" message={t.empty}/>:<div className="list-rows-wrap"><table className="list-rows">
    <caption className="visually-hidden">{t.work}</caption>
    <thead><tr>{route==="claims"&&<th scope="col">{d.claim}</th>}<th scope="col">{t.patient}</th><th scope="col">{d.insurer}</th>
     {route==="coverages"?<><th scope="col">{d.card}</th><th scope="col">{d.validTo}</th></>:<th scope="col">{route==="claims"?d.amount:d.estimate}</th>}
     <th scope="col">{d.state}</th><th scope="col">{t.created}</th><th scope="col">{t.record}</th></tr></thead>
    <tbody>{sorted.map(row=><tr key={row.id}>
     {route==="claims"&&<td data-primary><b>{String(row.id).slice(0,8).toUpperCase()}</b></td>}
     <td><Who name={patientName(row.patient_ref)}/></td><td>{payerName(row.payer_id)}</td>
     {route==="coverages"?<><td>{String(row.member_ref??"—")}</td><td>{row.coverage_to?day(row.coverage_to):"—"}</td></>:<td>{money(row.total_minor??row.estimate_minor,row.currency)}</td>}
     <td><StatePill text={name(row.status)} tone={STATE_TONE(String(row.status))}/>{row.overdue?<strong> · {t.overdue}</strong>:null}</td>
     <td>{row.created_at?showTime(String(row.created_at),{seconds:true}):"—"}</td>
     <td><button type="button" className="button-open" aria-haspopup="dialog" onClick={()=>{setSelectedId(row.id);setFindings([]);}}><FolderOpen size={18} aria-hidden="true"/>{t.open}</button></td></tr>)}</tbody>
   </table></div>}
  </DList>}
  {state==="ready"&&route==="coverages"&&<DGrid>
   <DCard id="m20-by-insurer" title={d.byInsurerCount} sub={d.number}><DBars lang={lang} list={group(rows,r=>payerName(r.payer_id),()=>1)} show={v=>String(v)}/></DCard>
   <DCard id="m20-cover-state" title={d.coverState} sub={d.number}><DBars lang={lang} list={group(rows,r=>name(r.status),()=>1)} show={v=>String(v)}/></DCard>
  </DGrid>}
  {state==="ready"&&route==="claims"&&<DGrid>
   <DCard id="m20-claims-state" title={d.byState} sub={d.amount}><DBars lang={lang} list={group(inCur,r=>name(r.status),amountOf)} show={v=>money(v,cur)}/></DCard>
   <DCard id="m20-claims-insurer" title={d.byInsurer} sub={d.share}><DRing lang={lang} list={group(inCur,r=>payerName(r.payer_id),amountOf)} label={d.byInsurer} show={v=>money(v,cur)} short={money(sumOf(inCur),cur)} unit=""/></DCard>
  </DGrid>}
  {usable&&<div className={styles.panel}>
   {!selected&&screen!=="M20-S02"&&screen!=="M20-S04"&&<p>{screen==="M20-S01"?t.selectCover:t.selectRecord}</p>}
   {!selected&&findings.length>0&&<div role="alert"><h3>{t.findings}</h3><ul>{findings.map((f,i)=><li key={i}>{name(f.kind)} · {String(f.codeSystem)} / {String(f.code)}</li>)}</ul></div>}
   {screen==="M20-S01"&&<>
    <CoverageForm x={x}/>
    <p className={styles.notice}><Link href={screenPath("M20-S07")}>{lang==="fr"?"Les assureurs et leurs règles se paramètrent sur la page Assureurs et régimes d'assurance.":"Payers and their rules are set up on the Insurance payers and plans page."}</Link></p></>}
   {screen==="M20-S02"&&<AuthorizationForm x={x}/>}
   {screen==="M20-S04"&&<>
    <ClaimForm x={x}/></>}
  </div>}
  {/* The chosen record (its detail, checks, next steps and forms) opens in front of the list, not below it. */}
  <InFrontDialog open={usable&&selected!==null} onClose={()=>{setSelectedId("");setFindings([]);}} lang={lang} busy={busy} size="wide" icon={FolderOpen}
   title={t.detail} description={selected?`${payerName(selected.payer_id)} · ${name(selected.status)}`:undefined}>
   {selected&&<>
    {bridge}
    {notice&&<p className={styles.notice} role={bad?"alert":"status"} aria-live="polite">{notice}</p>}
    {Boolean(selected.patient_ref)&&<PatientBanner name={patientName(selected.patient_ref)} identifier={String(selected.patient_ref).slice(0,8)} demographics={`${payerName(selected.payer_id)} · ${name(selected.status)}`} allergy={allergyStatus} lang={lang}/>}
    {detailFailed&&<p role="alert">{insuranceRefusal(detailFailed,lang)}</p>}
    <InsuranceRecord x={x} record={full??selected}/>
    {screen==="M20-S01"&&<div className={styles.details}><h3>{t.history}</h3>
    {!checks.ready?<ListNote read={checks} empty={t.empty}/>:!checks.rows.length?<p role="status">{t.empty}</p>:
     <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.decision}</th><th scope="col">{t.confirmedFrom}</th><th scope="col">{t.confirmedTo}</th><th scope="col">{t.validUntil}</th><th scope="col">{t.responseRef}</th><th scope="col">{t.exclusions}</th></tr></thead>
      <tbody>{checks.rows.map(c=><tr key={c.id}><td>{name(c.decision)}</td><td>{day(c.confirmed_from)}</td><td>{day(c.confirmed_to)}</td>
       <td>{c.valid_until?showTime(String(c.valid_until)):"—"}</td><td>{String(c.source_response_ref??"—")}</td><td>{String(c.exclusions??"—")}</td></tr>)}</tbody></table></div>}</div>}
   {findings.length>0&&<div role="alert"><h3>{t.findings}</h3><ul>{findings.map((f,i)=><li key={i}>{name(f.kind)} · {String(f.codeSystem)} / {String(f.code)}</li>)}</ul></div>}
    <StepButtons key={screen+selectedId} x={x} steps={steps}/>
    {screen==="M20-S01"&&status==="ACTIVE"&&<div key={selected.id}><EligibilityForm x={x} coverage={selected}/><EndCoverageForm x={x} coverage={selected}/></div>}
   {screen==="M20-S03"&&status==="SUBMITTED"&&(full?.requestedByMe===true
    ?<p className={styles.notice}>{lang==="fr"?"Vous avez préparé ou envoyé cette demande : la décision du payeur est enregistrée par un autre collègue.":"You prepared or sent this request, so a colleague records the payer's decision."}</p>
    :<AuthorizationDecisionForm key={selected.id} x={x} record={selected}/>)}
    {screen==="M20-S04"&&full&&(status==="DRAFT"||status==="VALIDATED")&&<ReviseClaimForm key={selected.id+String(selected.version)} x={x} claim={selected} versions={(full.versions as Row[]|undefined)??[]}/>}
   {screen==="M20-S05"&&status==="SUBMITTED"&&<div key={selected.id}><AdjudicationForm x={x} claim={selected}/><ConfirmAdjudicationForm x={x} claim={selected} decisions={adjudications}/></div>}
   {screen==="M20-S06"&&status==="ADJUDICATED"&&<div key={selected.id}><AppealForm x={x} claim={selected} decisions={adjudications}/><SettlementForm x={x} claim={selected}/></div>}
   {screen==="M20-S06"&&status==="APPEALED"&&<AppealDecisionForm key={selected.id} x={x} claim={selected} appeals={appeals}/>}
   </>}
  </InFrontDialog>
  {dialog}
 </section>;
}

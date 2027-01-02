"use client";
/**
 * The pharmacy screens M13, used by pharmacists and technicians. All reads and commands go through /api/pharmacy/proxy; the pharmacy service decides
 * every step and alone moves stock.
 */
import {changeBody,DOSE_UNITS} from "../../lib/pharmacy/changed-medicine.mjs";
import {amountWords} from "../../lib/consultation/prescription-paper.mjs";
import {quantityWords} from "../../lib/pharmacy/quantity-words.mjs";
import {SIGN_IN_AGAIN,stayOpen,useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {refusedWith,serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell,useRefusedScreen} from "../app-shell/ShellControls";
import {RefusalState} from "../app-shell/RefusalState";
import {isOutage,ListReadContext,UnreadList,useListReads} from "../app-shell/ListRead";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {isExpired as pastLastDay} from "../../lib/pharmacy/expired-stock.mjs";
import {mayReadAgain} from "../../lib/pharmacy/keep-reading.mjs";
import {useMedicineNames as useDrawnMedicineNames} from "./drawn/data";
import Link from "next/link";
import {useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import {useSearchParams} from "next/navigation";
import {DrugDetailPage,PrescriptionDetailPage} from "./PharmacyDetailPages";
import {BatchExpiryPage,ExpiryListPage,InteractionListPage,OutOfStockPage,StockCountPage} from "./PharmacyStockPages";
import {batchHref,interactionListHref,medicineHref,prescriptionHref,stockViewHref,validBatchRef,validMedicineRef,validOrderRef,validStockView} from "./detail-links";
import type {ReactNode,RefObject} from "react";
import {Barcode,BookOpen,CalendarClock,ClipboardList,PackageX,ShieldAlert,MessageCircleQuestion,PauseCircle,Play,RefreshCw,Repeat,SlidersHorizontal,Truck,Plus,type LucideIcon} from "lucide-react";
import {bff,uuid} from "../../lib/clinical-bff";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {nameOf} from "./drawn/data";
import styles from "./pharmacy.module.css";
import {stashOrder,takeOrder,stashDispense,takeDispense,clearPharmacySelection} from "./task-context";
import {PharmacySettings} from "./PharmacySettings";
import {DrawnHost} from "./drawn/dw-classes";
import {PharmacyTechnician} from "./drawn/dispense";
import {StockRights} from "./drawn/PharmacyDrawnPages";
import {LabelSheet,ManifestSheet,PRINT_TEXT} from "./PharmacyPrints";
import {dispenseInOne} from "../../lib/pharmacy/dispense-in-one.mjs";
import {WITNESS_WORDS} from "../../lib/pharmacy/witness-words.mjs";
import {CheckField,Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {Badge,InFrontDialog,PatientBanner,StateMessage,TabList,TabPanel,useConfirmDialog,useInFrontAwareConfirm} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {InteractionPanel,type InteractionChoice,type InteractionScreen} from "../medication/InteractionPanel";
import {medicationCall} from "../../lib/medication/client";
import {uuidV4 as newCommandId} from "../../lib/uuid";
import {DetailPanel} from "../ui/DetailPanel";
import {RecordLink} from "../record-detail/RecordDetail";
import {recordPath} from "../record-detail/detail-routes.mjs";
import actions from "../shared-pickers/actions.module.css";
import {ArrowRight,Check,CheckCheck,ClipboardCheck,FilePlus,FileText,HandHelping,KeyRound,Lock,LockOpen,MousePointerClick,PackageCheck,PackagePlus,Printer,RotateCw,Search,Send,Settings,ShieldCheck,Tag,TriangleAlert,Undo2,X} from "lucide-react";
import drawn from "./pharmacy-drawn.module.css";
/** The drawing's classes (FINAL-pharmacy-v2): a section of the page, the button bar, the outlined and the navy button. */
const PANEL=styles.panel+" "+drawn.sec,BAR=styles.actions+" "+drawn.bar,PRIMARY=styles.primaryAction+" "+drawn.b+" "+drawn.p,SECONDARY=actions.secondary+" "+drawn.b;
const I={size:20,"aria-hidden":true} as const;
/**
 * Pharmacy screens: dispensing queue, dispensing workbench, release review, handover, exceptions, stock and stock movements.
 * Every action goes through /api/pharmacy/proxy. When dispensing is not switched on (module_not_authorized) or not connected, the screen shows one state and nothing else.
 * No clinical content is built in: controlled-medicine rules, limits, reason codes and checks come only from the hospital's own pharmacy settings.
 * A reservation is never shown as permission to dispense; a lost release answer shows "Outcome unknown" with a status lookup, never a second command.
 */
export type Screen="M13-S01"|"M13-S02"|"M13-S03"|"M13-S04"|"M13-S05"|"M13-S06"|"M13-S07";
type Locale="en"|"fr";
type Row=Record<string,unknown>;
const dict={
 en:{openRecord:"Open record",tryAgain:"Try again",sweepLast:"Overdue-release check last ran",sweepNever:"The overdue-release check has not run yet in this facility.",sweepFailed:"When the overdue-release check last ran could not be read. This does not mean it ran.",sweepOpened:"exceptions opened",sweepEscalated:"escalated",sweepUnconfigured:"timings not set",subNoStock:"No other medicine is in stock to substitute.",pick:"Select",chosen:"Selected record",fieldRequired:"Complete this field.",badQty:"Enter a quantity above zero, with at most four decimals.",orderSection:"Prescription and stock",subSection:"Substitution",prepSection:"Preparation and release",subWaiting:"Substitution waiting for approval",subReject:"Reject substitution",noChecks:"Your hospital has not set this list yet. Ask an authorised person to add it in the pharmacy settings.",checksLegend:"Preparation checks",prescribed:"Prescribed",denial:"Reason for denial",witnessNeeded:"This medicine needs a witness.",evidenceTitle:"Selected exception",recorded:"Recorded details",proposedEvidence:"Evidence of the proposed outcome",newException:"Outcome and evidence",when:"Time",statusReason:"Reason for hold",note:"Decision note (optional)",newMovement:"Stock movement",language:"Language",
  offTitle:"Dispensing is not switched on",offBody:"Your hospital has not switched on dispensing in Medicuria, so nothing can be dispensed here. An administrator switches it on.",
  setupTitle:"Dispensing is not set up yet",setupBody:"Nothing can be prepared or handed over until your hospital sets:",setupLink:"Open pharmacy settings",setupKinds:{PREPARATION_CHECKS:"preparation checks",RECIPIENT_CHECKS:"recipient identity checks"} as Record<string,string>,
  reviewTab:"Release review",settingsTab:"Pharmacy settings",
  names:{"M13-S01":"Dispensing queue","M13-S02":"Dispensing workbench","M13-S03":"Clinical release review","M13-S04":"Dispensing handover","M13-S05":"Dispensing exceptions","M13-S06":"Medication stock and expiry","M13-S07":"Medication receipt return and adjustment"},
  states:{RESERVED:"Stock reserved",RELEASE_REQUESTED:"Release review pending",PREPARED:"Release review pending",CONSUME_PENDING:"Outcome unknown",AUTHORIZED:"Authorized for handover",DENIED:"Release denied",HANDED_OVER:"Handed over",RECONCILED:"Reconciled",RESERVATION_RELEASED:"Reservation released"} as Record<string,string>,
  stages:{verify:"To verify",prepare:"To prepare",check:"Awaiting second check",handover:"Ready to hand over",exception:"Exceptions"},
  stageAction:{verify:"Verify and reserve",prepare:"Prepare",check:"Open second check",handover:"Hand over",exception:"Review exception"},
  stageEmpty:{verify:"No prescription is waiting to be verified.",prepare:"Nothing is waiting to be prepared.",check:"Nothing is waiting for a second check.",handover:"Nothing is ready to hand over.",exception:"No exception needs attention."},
  queueLoading:"Loading the dispensing queue…",queueFailedTitle:"The dispensing queue could not be loaded",queueFailed:"The list could not be read. This does not mean the queue is empty.",queueStale:"The queue could not be refreshed. The list below may be out of date.",queueSearch:"Search by patient or medicine",queueNoMatch:"No prescription in this tab matches your search.",newOrder:"New prescription",nextStep:"Next step",
  patient:"Patient",prescription:"Medicine prescribed",priority:"Priority",reservation:"Dispensing status",select:"Select",empty:"Nothing to show.",retryRead:"Try again",
  discard:"Discard unsaved changes for this record?",reviewLink:"Review release",handoverLink:"Continue to handover",exceptionsLink:"Record an exception",order:"Prescription",quantity:"Quantity",unit:"Unit",location:"Storage location",product:"Medicine",batch:"Batch",expiry:"Expiry",substitution:"Approved substitution (optional)",reserve:"Reserve stock",fefo:"The batch that expires first is chosen for you. Reserving stock is not permission to dispense.",
  subProduct:"Substitute medicine",subReason:"Reason for the substitution",subDose:"Dose of the new medicine, each time",subDoseUnit:"Unit of that dose",subQty:"Quantity of the new medicine to give in all",subPropose:"Propose substitution",subApprove:"Approve substitution",
  prepare:"Record preparation checks",requestRelease:"Request clinical release",releaseReservation:"Release reservation",releaseConfirm:"Release the stock reserved for this dispense?",
  dispense:"Dispense",orderVersion:"Prescription version",safety:"Safety review number",ticketExpiry:"Release request valid until",decision:"Current decision",consume:"Confirm the release",lookup:"Check the release outcome",unknown:"Outcome unknown: do not hand over and do not ask for another release. Check the release outcome or record an exception.",none:"None",
  durable:"Release approved",recipient:"Patient or person collecting",recipientCheck:"Identity check done",instructions:"Instructions given to the patient or person collecting",witness:"Witness (when the medicine requires one)",occurred:"Handover time",handover:"Confirm physical handover",reconcile:"Reconcile",retry:"Send the handover confirmation to the prescriber again",stop:"Stop requested: do not hand over. Handover may have occurred until reconciled; this does not recall medication.",
  kind:"Exception",evidence:"What actually happened (handover or stock difference)",outcome:"Reconciled outcome",pendingStop:"Stop confirmation pending",confirmedStop:"Stop confirmed",retryStop:"Retry stop confirmation",propose:"Submit reconciled outcome",resolve:"Confirm outcome",openDiscrepancy:"Record stock discrepancy",opened:"Opened",escalated:"Escalated",noClose:"Time alone never resolves an exception and never repeats a dispense.",
  stockAll:"All batches",stockExpired:"Expired",stockHeld:"Quarantined or recalled",stockEmpty:"Nothing available",daysLeft:"days left",daysPast:"days past expiry",expiresToday:"Expires today",stockFilter:"Filter batches",
  available:"Available",reserved:"Reserved",onHand:"On hand",status:"Status",openBatch:"Open batch record",ledger:"Stock history",reason:"Reason",quarantine:"Quarantine batch",quarantineRelease:"Release quarantine",recall:"Recall batch",newBatch:"Register batch",expiredState:"Expired",expiredNote:"Batches past their expiry date that still hold stock. They are never dispensed; quarantine or write them off, once approved.",batchNo:"Batch number",
  movementType:"Movement type",source:"Source",reasonCode:"Reason for the movement",approval:"Approval",submit:"Submit stock movement",approve:"Approve",rejectIt:"Reject",types:{RECEIPT:"Receipt",RETURN:"Return",ADJUST_IN:"Adjustment in",ADJUST_OUT:"Adjustment out"} as Record<string,string>,
  invalid:"Check the entered values.",denied:"Action refused: ",ok:"Saved."},
 fr:{openRecord:"Ouvrir le dossier",tryAgain:"Réessayer",sweepLast:"Dernier contrôle des libérations en retard",sweepNever:"Le contrôle des libérations en retard n'a pas encore été exécuté dans cet établissement.",sweepFailed:"La date du dernier contrôle des libérations en retard n'a pas pu être lue. Cela ne signifie pas qu'il a été exécuté.",sweepOpened:"exceptions ouvertes",sweepEscalated:"escaladées",sweepUnconfigured:"délais non définis",subNoStock:"Aucun autre médicament en stock pour la substitution.",pick:"Choisir",chosen:"Dossier choisi",fieldRequired:"Remplissez ce champ.",badQty:"Saisissez une quantité supérieure à zéro, avec quatre décimales au plus.",orderSection:"Prescription et stock",subSection:"Substitution",prepSection:"Préparation et libération",subWaiting:"Substitution en attente d'approbation",subReject:"Rejeter la substitution",noChecks:"Votre établissement n'a pas encore défini cette liste. Demandez à une personne autorisée de l'ajouter dans les paramètres de la pharmacie.",checksLegend:"Contrôles de préparation",prescribed:"Prescrit",denial:"Motif du refus",witnessNeeded:"Ce médicament exige un témoin.",evidenceTitle:"Exception choisie",recorded:"Détails enregistrés",proposedEvidence:"Preuve du résultat proposé",newException:"Résultat et preuve",when:"Heure",statusReason:"Motif du blocage",note:"Note de décision (facultatif)",newMovement:"Mouvement de stock",language:"Langue",
  offTitle:"La dispensation n'est pas activée",offBody:"Votre établissement n'a pas activé la dispensation dans Medicuria : rien ne peut être dispensé ici. Un administrateur l'active.",
  setupTitle:"La dispensation n'est pas encore configurée",setupBody:"Rien ne peut être préparé ni remis tant que votre établissement n'a pas défini :",setupLink:"Ouvrir les paramètres de la pharmacie",setupKinds:{PREPARATION_CHECKS:"les contrôles de préparation",RECIPIENT_CHECKS:"les vérifications d'identité du destinataire"} as Record<string,string>,
  reviewTab:"Revue de libération",settingsTab:"Paramètres de la pharmacie",
  names:{"M13-S01":"File de dispensation","M13-S02":"Poste de dispensation","M13-S03":"Revue clinique de libération","M13-S04":"Remise de la dispensation","M13-S05":"Exceptions de dispensation","M13-S06":"Stock de médicaments et péremption","M13-S07":"Réception, retour et ajustement de médicaments"},
  states:{RESERVED:"Stock réservé",RELEASE_REQUESTED:"Revue de libération en attente",PREPARED:"Revue de libération en attente",CONSUME_PENDING:"Résultat inconnu",AUTHORIZED:"Autorisé pour la remise",DENIED:"Libération refusée",HANDED_OVER:"Remis",RECONCILED:"Rapproché",RESERVATION_RELEASED:"Réservation libérée"} as Record<string,string>,
  stages:{verify:"À vérifier",prepare:"À préparer",check:"En attente du second contrôle",handover:"Prêt à remettre",exception:"Exceptions"},
  stageAction:{verify:"Vérifier et réserver",prepare:"Préparer",check:"Ouvrir le second contrôle",handover:"Remettre",exception:"Examiner l'exception"},
  stageEmpty:{verify:"Aucune prescription n'attend de vérification.",prepare:"Rien n'attend d'être préparé.",check:"Rien n'attend de second contrôle.",handover:"Rien n'est prêt à être remis.",exception:"Aucune exception ne demande d'attention."},
  queueLoading:"Chargement de la file de dispensation…",queueFailedTitle:"La file de dispensation n'a pas pu être chargée",queueFailed:"La liste n'a pas pu être lue. Cela ne signifie pas que la file est vide.",queueStale:"La file n'a pas pu être actualisée. La liste ci-dessous n'est peut-être plus à jour.",queueSearch:"Rechercher par patient ou médicament",queueNoMatch:"Aucune prescription de cet onglet ne correspond à votre recherche.",newOrder:"Nouvelle prescription",nextStep:"Étape suivante",
  patient:"Patient",prescription:"Médicament prescrit",priority:"Priorité",reservation:"État de la dispensation",select:"Sélectionner",empty:"Rien à afficher.",retryRead:"Réessayer",
  discard:"Abandonner les modifications non enregistrées de ce dossier ?",reviewLink:"Revoir la libération",handoverLink:"Continuer vers la remise",exceptionsLink:"Consigner une exception",order:"Prescription",quantity:"Quantité",unit:"Unité",location:"Emplacement de stockage",product:"Médicament",batch:"Lot",expiry:"Péremption",substitution:"Substitution approuvée (facultatif)",reserve:"Réserver le stock",fefo:"Le lot qui périme en premier est choisi pour vous. La réservation n'est pas une autorisation de dispenser.",
  subProduct:"Médicament de substitution",subReason:"Motif de la substitution",subDose:"Dose du nouveau médicament, à chaque prise",subDoseUnit:"Unité de cette dose",subQty:"Quantité totale du nouveau médicament à remettre",subPropose:"Proposer la substitution",subApprove:"Approuver la substitution (autre personne)",
  prepare:"Enregistrer les contrôles de préparation",requestRelease:"Demander la libération clinique",releaseReservation:"Libérer la réservation",releaseConfirm:"Libérer le stock réservé pour cette dispensation ?",
  dispense:"Dispensation",orderVersion:"Version de la prescription",safety:"Numéro de la revue de sécurité",ticketExpiry:"Demande de libération valable jusqu'au",decision:"Décision actuelle",consume:"Confirmer la libération",lookup:"Vérifier le résultat de la libération",unknown:"Résultat inconnu : ne remettez pas et ne demandez pas d'autre libération. Vérifiez le résultat de la libération ou consignez une exception.",none:"Aucune",
  durable:"Libération approuvée",recipient:"Patient ou personne qui retire",recipientCheck:"Vérification d'identité effectuée",instructions:"Instructions données au patient ou à la personne qui retire",witness:"Témoin (si le médicament l'exige)",occurred:"Heure de la remise",handover:"Confirmer la remise physique",reconcile:"Rapprocher",retry:"Renvoyer la confirmation de remise au prescripteur",stop:"Arrêt demandé : ne remettez pas. La remise a pu avoir lieu jusqu'au rapprochement ; ceci ne rappelle pas le médicament.",
  kind:"Exception",evidence:"Ce qui s'est réellement passé (remise ou écart de stock)",outcome:"Résultat rapproché",pendingStop:"Confirmation de l’arrêt en attente",confirmedStop:"Arrêt confirmé",retryStop:"Réessayer la confirmation de l’arrêt",propose:"Soumettre le résultat rapproché",resolve:"Confirmer le résultat",openDiscrepancy:"Enregistrer un écart de stock",opened:"Ouverte",escalated:"Escaladée",noClose:"Le temps seul ne résout jamais une exception et ne répète jamais une dispensation.",
  stockAll:"Tous les lots",stockExpired:"Périmés",stockHeld:"En quarantaine ou rappelés",stockEmpty:"Rien de disponible",daysLeft:"jours restants",daysPast:"jours après la péremption",expiresToday:"Expire aujourd’hui",stockFilter:"Filtrer les lots",
  available:"Disponible",reserved:"Réservé",onHand:"En stock",status:"État",openBatch:"Ouvrir la fiche du lot",ledger:"Historique du stock",reason:"Motif",quarantine:"Mettre le lot en quarantaine",quarantineRelease:"Lever la quarantaine",recall:"Rappeler le lot",newBatch:"Enregistrer un lot",expiredState:"Périmé",expiredNote:"Lots dont la date de péremption est dépassée et qui contiennent encore du stock. Ils ne sont jamais dispensés ; mettez-les en quarantaine ou sortez-les du stock, après approbation.",batchNo:"Numéro de lot",
  movementType:"Type de mouvement",source:"Source",reasonCode:"Motif du mouvement",approval:"Approbation",submit:"Soumettre le mouvement de stock",approve:"Approuver",rejectIt:"Rejeter",types:{RECEIPT:"Réception",RETURN:"Retour",ADJUST_IN:"Ajustement positif",ADJUST_OUT:"Ajustement négatif"} as Record<string,string>,
  invalid:"Vérifiez les valeurs saisies.",denied:"Action refusée : ",ok:"Enregistré."},
};
type T=(typeof dict)["en"];
type Props={t:T;get:<X,>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>,secret?:Record<string,string>)=>Promise<boolean>;busy:boolean;setNotice:(s:string)=>void;notice?:string};
const s=(v:unknown)=>v==null?"":String(v);
const qty=/^[0-9]{1,14}([.][0-9]{1,4})?$/;
// The queue's "not set up" state opens the release screen on its settings tab: one read, in memory only.
let settingsTabHandoff=false;
function openSettingsTab(){settingsTabHandoff=true;}
function takeSettingsTab(){const value=settingsTabHandoff;settingsTabHandoff=false;return value;}
const langOfT=(t:unknown):Locale=>t===(dict.fr as unknown)?"fr":"en";
const label=(t:T,v:unknown)=>t.states[s(v)]??stateLabel(s(v),langOfT(t));
/** Now as a datetime-local value, so the time field shows the browser clock instead of a raw ISO string. */
type Err=Record<string,string>;
type Option={value:string;label:string};
type InputProps={t:T;id:string;label:string;value:string;onChange:(v:string)=>void;required?:boolean;error?:string;hint?:string;type?:string;list?:string[]};
function Input({t,id,label:text,value,onChange,required,error,hint,type,list}:InputProps){
 return <div><Field lang={langOfT(t)} label={text} required={required} error={error} hint={hint}><DateInput id={id} type={type} value={value} list={list?id+"-list":undefined} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></Field>{list&&<datalist id={id+"-list"}>{list.map(v=><option key={v} value={v}/>)}</datalist>}</div>;
}
/** A list to pick from. options null means the list was not read: that is said, never shown as "none". A value outside the list stays selected. */
function Pick({t,id,label:text,value,onChange,options,required,error,hint}:{t:T;id:string;label:string;value:string;onChange:(v:string)=>void;options:Option[]|null;required?:boolean;error?:string;hint?:string}){
 const {reading}=useContext(ListReadContext);
 return <div><Field lang={langOfT(t)} label={text} required={required} error={error} hint={options&&!options.length?t.empty:hint}>
  <select id={id} value={value} onChange={e=>onChange(e.target.value)}><option value="">{t.pick}</option>
   {value&&!options?.some(o=>o.value===value)&&<option value={value}>{t.chosen}</option>}
   {options?.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>{/* With a record chosen, "Loading…" is not said: the line would vanish and move the record's buttons away under the finger. */}
  {!options&&!(value&&reading)&&<UnreadList/>}</div>;
}
function useList(get:Props["get"],route:string){
 const [rows,setRows]=useState<Row[]|null>(null);const epoch=useRef(0);
 const load=useCallback(async()=>{const ticket=++epoch.current;const r=await get<Row[]>(route);if(ticket===epoch.current)setRows(Array.isArray(r)?r:null);},[get,route]);
 useEffect(()=>{setRows(null);void load();return()=>{epoch.current++;};},[load]);
 return [rows,load] as const;
}
/** The list in use for one key of the hospital's pharmacy settings; empty when none is in use, null when it cannot be read. */
function activeCodes(rows:Row[],key:string):string[]|null{
 const body=rows.find(r=>r.status==="ACTIVE"&&r.configKey===key)?.body;
 try{const value=(typeof body==="string"?JSON.parse(body):body) as {codes?:unknown}|undefined;return Array.isArray(value?.codes)?value.codes.map(String):[];}catch{return null;}
}
/** Codes of the hospital's approved configuration; null while unread, empty when none is in use. */
function useCodes(get:Props["get"],kind:string,key:string):string[]|null{
 const [rows]=useList(get,"config/"+kind);
 return rows?activeCodes(rows,key):null;
}
const SETUP_KINDS=["PREPARATION_CHECKS","RECIPIENT_CHECKS"] as const;
/** The hospital lists dispensing cannot work without and that are still empty. Read quietly: a person who may not read the pharmacy settings
 * learns nothing here (null) and is never blocked by this read; the pharmacy service still refuses each step it cannot allow. */
function useMissingSetup():string[]|null{
 const [missing,setMissing]=useState<string[]|null>(null);
 useEffect(()=>{
  let live=true;
  void Promise.all(SETUP_KINDS.map(async kind=>{
   const r=await bff<Row[]>("pharmacy","GET","config/"+kind);
   if(!r.ok||!Array.isArray(r.data))return null;
   const codes=activeCodes(r.data,"DEFAULT");
   return codes===null?null:codes.length?"":kind;
  })).then(found=>{if(live&&found.every(x=>x!==null))setMissing(found.filter(Boolean) as string[]);}).catch(()=>{});
  return()=>{live=false;};
 },[]);
 return missing;
}
const codeText=(t:T,code:unknown)=>stateLabel(s(code),langOfT(t));
/** Plain sentences for the refusals the pharmacy service gives. Wording only: the code and the server's decision are never changed. Any other code keeps the general sentence. */
const REFUSALS:Record<string,[string,string]>={...WITNESS_WORDS,
 batch_recalled:["This batch was recalled. Do not hand it over. Record it as not handed over under Exceptions, then prepare another batch.","Ce lot a été rappelé. Ne le remettez pas. Consignez-le comme non remis dans Exceptions, puis préparez un autre lot."],
 batch_quarantined:["This batch is on hold. Do not hand it over until the hold is lifted, or prepare another batch.","Ce lot est mis en attente. Ne le remettez pas avant la levée de l’attente, ou préparez un autre lot."],
 batch_expired:["This batch has expired. Do not hand it over. Record it as not handed over under Exceptions, then prepare another batch.","Ce lot est périmé. Ne le remettez pas. Consignez-le comme non remis dans Exceptions, puis préparez un autre lot."],
 stop_requested:["The prescriber stopped this order. Do not hand it over. Record what physically happened under exceptions.","Le prescripteur a arrêté cette ordonnance. Ne la remettez pas. Consignez ce qui s’est réellement passé dans les exceptions."],
 release_authorization_required:["The clinical release has not been authorized, so this cannot be handed over. Complete the release review first.","La libération clinique n’est pas autorisée : la remise est impossible. Terminez d’abord la revue de libération."],
 release_ticket_required:["There is no valid release request. Request the clinical release first.","Aucune demande de libération valide. Demandez d’abord la libération clinique."],
 release_ticket_expired:["The release request expired. Nothing was released. Contact the prescribing service for a new release.","La demande de libération a expiré. Rien n’a été libéré. Contactez le service de prescription."],
 ticket_already_issued:["A release request already exists for this dispense. Use the existing one; it cannot be issued twice.","Une demande de libération existe déjà pour cette dispensation. Elle ne peut pas être émise deux fois."],
 release_ticket_invalid:["The release request does not match this dispense. Nothing was released.","La demande de libération ne correspond pas à cette dispensation. Rien n’a été libéré."],
 release_decision_mismatch:["The release decision does not match this dispense. Nothing was released. Report it to the person in charge.","La décision de libération ne correspond pas à cette dispensation. Rien n’a été libéré. Signalez-le au responsable."],
 release_refused:["The clinical release was refused. Nothing was released.","La libération clinique a été refusée. Rien n’a été libéré."],
 interaction_review_required:["The drug interaction review for this prescription is missing or out of date. Complete it on this screen, then request the release again.","La revue des interactions médicamenteuses de cette prescription manque ou n’est plus à jour. Faites-la sur cet écran, puis redemandez la libération."],
 interaction_contraindicated:["An interaction in the hospital’s approved list stops this prescription. Nothing was released. Contact the prescriber.","Une interaction de la liste approuvée de l’hôpital arrête cette prescription. Rien n’a été libéré. Contactez le prescripteur."],
 release_outcome_unknown:["The prescribing service did not answer, so the release outcome is unknown. Do not hand over. Check the outcome (look up the status) before doing anything else.","Le service de prescription n’a pas répondu : le résultat de la libération est inconnu. Ne remettez pas. Vérifiez le résultat (consultation de l’état) avant toute autre action."],
 outcome_unknown_use_status_lookup:["The release outcome is unknown. Do not hand over. Use the status lookup to find out.","Le résultat de la libération est inconnu. Ne remettez pas. Utilisez la consultation de l’état."],
 release_authority_unavailable:["The clinical release service cannot be reached. Nothing was released. Try again shortly.","Le service de libération clinique est injoignable. Rien n’a été libéré. Réessayez bientôt."],
 patient_deceased:["This patient is recorded as deceased. Nothing is released or handed over.","Ce patient est enregistré comme décédé. Rien n’est délivré ni remis."],
 order_not_active:["The prescription is no longer active (stopped, cancelled or changed). Nothing can be dispensed from it.","La prescription n’est plus active (arrêtée, annulée ou modifiée). Rien ne peut en être dispensé."],
 stale_order_version:["The prescription changed. Reload the queue and check before continuing.","La prescription a changé. Rechargez la file et vérifiez avant de continuer."],
 invalid_transition:["This step is not allowed at the dispense's current stage. Reload it and check its state.","Cette étape n’est pas permise à ce stade de la dispensation. Rechargez-la et vérifiez son état."],
 substitution_dose_required:["The dose and the quantity of the new medicine are missing. Propose the change again with both.","La dose et la quantité du nouveau médicament manquent. Proposez de nouveau le changement avec les deux."],
 controlled_by_name:["This medicine is always controlled. It cannot be written as not controlled.","Ce médicament est toujours contrôlé. Il ne peut pas être noté comme non contrôlé."],
 substitution_same_product:["The substitute must be a different product from the prescribed one.","Le produit de substitution doit différer du produit prescrit."],
 substitution_required:["This product is not the prescribed one. Reserve it only through an approved substitution.","Ce produit n’est pas celui qui est prescrit. Ne le réservez que par une substitution approuvée."],
 substitution_not_approved:["The substitution is not approved yet. A different person must approve it first.","La substitution n’est pas encore approuvée. Une autre personne doit l’approuver d’abord."],
 substitution_not_applicable:["That substitution does not apply to this prescription or product.","Cette substitution ne s’applique pas à cette prescription ou à ce produit."],
 approver_must_be_independent:["The person who proposed this cannot approve it. Ask a different authorised person.","La personne qui l’a proposé ne peut pas l’approuver. Demandez à une autre personne autorisée."],
 reviewer_must_be_independent:["The person who proposed this cannot review it. Ask a different authorised person.","La personne qui l’a proposé ne peut pas le revoir. Demandez à une autre personne autorisée."],
 second_person_request_waiting:["This was already asked. It waits for another person.","Cela a déjà été demandé. Une autre personne doit décider."],
 controlled_needs_two_people:["A controlled medicine always needs a second person. Ask a different authorised person.","Un médicament contrôlé exige toujours une seconde personne. Demandez à une autre personne autorisée."],
 resolver_must_be_independent:["The person who proposed this outcome cannot confirm it. Ask a different authorised person.","La personne qui a proposé ce résultat ne peut pas le confirmer. Demandez à une autre personne autorisée."],
 reconciler_must_be_independent:["The person who handed this over cannot reconcile it. Ask a different authorised person.","La personne qui a effectué la remise ne peut pas la rapprocher. Demandez à une autre personne autorisée."],
 release_approver_must_be_independent:["The person who prepared this medicine cannot check it. Ask a different authorised person.","La personne qui a préparé ce médicament ne peut pas le contrôler. Demandez à une autre personne autorisée."],
 already_handed_over:["This dispense was already handed over.","Cette dispensation a déjà été remise."],
 unresolved_exception:["There is an open exception on this dispense. Resolve it first.","Une exception est ouverte pour cette dispensation. Résolvez-la d’abord."],
 outcome_not_applicable:["That outcome does not fit this dispense's state.","Ce résultat ne correspond pas à l’état de la dispensation."],
 physical_outcome_required:["State what physically happened (handed over or not handed over).","Indiquez ce qui s’est réellement passé (remis ou non remis)."],
 handover_quantity_mismatch:["The quantity handed over must equal the quantity reserved.","La quantité remise doit être égale à la quantité réservée."],
 instructions_acknowledgement_required:["Confirm that the instructions were given to the recipient.","Confirmez que les instructions ont été données au destinataire."],
 preparation_checks_incomplete:["Not every preparation check is ticked. Complete all of them.","Tous les contrôles de préparation ne sont pas cochés. Complétez-les tous."],
 preparation_checks_not_configured:["Preparation checks are not set up. An authorised person must add them under pharmacy settings.","Les contrôles de préparation ne sont pas définis. Une personne autorisée doit les ajouter dans les paramètres de la pharmacie."],
 recipient_checks_not_configured:["Recipient checks are not set up. An authorised person must add them under pharmacy settings.","Les contrôles du destinataire ne sont pas définis. Une personne autorisée doit les ajouter dans les paramètres de la pharmacie."],
 recipient_check_not_configured:["That recipient check is not in the hospital's list. Choose one from the list.","Ce contrôle du destinataire n’est pas dans la liste de l’établissement. Choisissez-en un dans la liste."],
 product_control_not_configured:["Controlled-medicine rules for this product are not set. An authorised person must set them under pharmacy settings before it can be dispensed.","Les règles de médicament contrôlé de ce produit ne sont pas définies. Une personne autorisée doit les définir dans les paramètres de la pharmacie avant toute dispensation."],
 reason_not_configured:["That reason is not in the hospital's list. Choose one from the list.","Ce motif n’est pas dans la liste de l’établissement. Choisissez-en un dans la liste."],
 movement_reasons_not_configured:["Stock movement reasons are not set up. An authorised person must add them under pharmacy settings.","Les motifs de mouvement de stock ne sont pas définis. Une personne autorisée doit les ajouter dans les paramètres de la pharmacie."],
 dispense_limit_exceeded:["This would dispense more than the prescription allows. Reduce the quantity.","Cela dépasserait la quantité prescrite. Réduisez la quantité."],
 order_quantity_exceeded:["This would dispense more than the prescription allows. Reduce the quantity.","Cela dépasserait la quantité prescrite. Réduisez la quantité."],
 insufficient_unreserved_stock:["Not enough unreserved stock for this quantity.","Stock non réservé insuffisant pour cette quantité."],
 no_eligible_stock:["No eligible stock (in date, not quarantined or recalled) for this product at this location.","Aucun stock admissible (non périmé, ni en quarantaine ni rappelé) pour ce produit à cet emplacement."],
 fefo_batch_insufficient:["The earliest-expiring eligible batch does not hold enough. Reserve a smaller quantity.","Le lot admissible qui périme en premier n’en contient pas assez. Réservez une quantité moindre."],
 unit_mismatch:["The unit does not match the prescription.","L’unité ne correspond pas à la prescription."],
 invalid_quantity:["Enter a quantity above zero.","Saisissez une quantité supérieure à zéro."],
 invalid_text:["A text field is missing or too short or too long. Check the entries.","Un champ de texte est manquant, trop court ou trop long. Vérifiez les saisies."],
 invalid_code:["One of the codes entered is not in the hospital's list.","Un des codes saisis n’est pas dans la liste de l’établissement."],
 duplicate_record:["This record already exists.","Cet enregistrement existe déjà."],
 idempotency_collision:["This request was already used for different content. Reload and try again.","Cette demande a déjà servi pour un autre contenu. Rechargez et réessayez."],
 permission_denied:["Your role does not allow this action. Ask a colleague who has it.","Votre rôle ne permet pas cette action. Demandez à un collègue qui en a le droit."],
};
const refusalText=(error:string,lang:string)=>{const m=Object.hasOwn(REFUSALS,error)?REFUSALS[error]:null;return m?m[lang==="fr"?1:0]:serverMessage(error,lang);};
const unique=(values:string[])=>[...new Set(values.filter(Boolean))];
/** Free-form recorded details as readable text, never as raw JSON. */
function details(v:unknown):string{
 if(typeof v==="string"){try{const parsed=JSON.parse(v);return parsed&&typeof parsed==="object"?details(parsed):v;}catch{return v;}}
 if(!v||typeof v!=="object")return s(v)||"—";
 return Object.entries(v as Row).filter(([k])=>k==="note"||k==="evidence").map(([,x])=>s(x)).join(" · ")||"—";
}
/** Medicine names for the product references pharmacy rows carry: the one read of the medicines list shared with the drawn pages (drawn/data). */
let pharmacyResetBound=false;
function ensurePharmacySessionReset(){
 if(pharmacyResetBound||typeof window==="undefined")return;
 pharmacyResetBound=true;
 window.addEventListener("medicuria:session-reset",clearPharmacySelection);
}
function useMedicineNames(t:T){
 useEffect(ensurePharmacySessionReset,[]);
 return useDrawnMedicineNames(langOfT(t));
}
function useDispenseOptions(t:T,get:Props["get"]){
 const [rows,load]=useList(get,"dispenses");
 const patientName=usePatientNames(rows?.map(r=>s(r.patientRef))??[]);const med=useMedicineNames(t);
 const options=rows?.map(r=>({value:s(r.dispenseId).toLowerCase(),label:[patientName(r.patientRef),med(r.productCode),s(r.quantity)+" "+s(r.unit),label(t,r.status)].join(" · ")}))??null;
 return [options,load] as const;
}
/** One pharmacy list: each row is its own strip with a small gap (globals.css .list-rows); below 768 each row is a labelled card.
 * The first column names the row (patient, exception or product) and stands out; `action` marks the last column as the row's way in. */
function Table({head,rows,pick,selected,idKey,empty,action=false}:{head:string[];rows:ReactNode[][]|undefined;pick?:(i:number)=>void;selected?:number;idKey?:string;empty:string;action?:boolean}){
 if(!rows)return <UnreadList/>;
 if(!rows.length)return <StateMessage kind="empty" message={empty}/>;
 return <div className={"list-rows-wrap "+styles.listWrap}><table className="list-rows"><thead><tr>{pick&&<th scope="col">{idKey}</th>}{head.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={i} data-handed={selected===i||undefined}>{pick&&<td data-action=""><button type="button" className="button-open" aria-pressed={selected===i} onClick={()=>pick(i)}><MousePointerClick {...I}/>{idKey}</button></td>}{r.map((c,j)=><td key={j} data-label={head[j]||undefined} data-primary={j===0?"":undefined} data-action={action&&j===r.length-1?"":undefined}>{c}</td>)}</tr>)}</tbody></table></div>;
}
/**
 * The pharmacy screens M13. It picks the page from the address, sends every command under a key that is kept until a definite answer, and clears
 * everything on screen when another person signs in.
 */
export function PharmacyWorkbench({screen,records=true,approves=true,technician=false}:{screen:Screen;/** May decide on stock (pharmacy.stock.approve); the service decides again. */approves?:boolean;/** May register batches and record movements (pharmacy.stock.propose). */records?:boolean;/** A technician: the steps only a pharmacist may take are not offered. */technician?:boolean}){
 const stockRights=useContext(StockRights);
 useFacilityProfile();
 // The drawing's two record pages open inside the screens the pharmacist already has: ?order= on the queue, ?medicine= on stock.
 const address=useSearchParams();
 const orderParam=address?.get("order")?.toLowerCase()??"",medicineParam=address?.get("medicine")??"";
 // The stock pages of the drawing open the same way: ?view=expiry|out|count and ?batch= on stock, ?view=interactions on the release review.
 const viewParam=address?.get("view")??"",batchParam=address?.get("batch")?.toLowerCase()??"";
 const detail:"order"|"medicine"|"batch"|"expiry"|"out"|"count"|"interactions"|null=screen==="M13-S01"&&validOrderRef(orderParam)?"order"
  :screen==="M13-S06"&&validMedicineRef(medicineParam)?"medicine":screen==="M13-S06"&&validBatchRef(batchParam)?"batch"
  :screen==="M13-S06"&&validStockView(viewParam)?viewParam:screen==="M13-S03"&&viewParam==="interactions"?"interactions":null;
 const [lang,setLang]=useShellLanguage();const t=dict[lang] as T;
 const requestScope=useRef(screen),admissionDenied=useRef(false),pending=useRef(false);requestScope.current=screen;
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState<""|"signin"|"forbidden"|"dark"|"nocell">("");
 const noPanel=useRefusedScreen("M29-S01");
 const [s03Tab,setS03Tab]=useState<"review"|"settings">("review");
 // The component stays mounted when the screen changes, so the tab is chosen again for each screen. The drawn sidebar's Settings
 // (5-pharmacy.html: the pharmacy rules) opens this tab with ?view=settings.
 useEffect(()=>{const handoff=screen==="M13-S03"&&takeSettingsTab();setS03Tab(screen==="M13-S03"&&(handoff||viewParam==="settings")?"settings":"review");},[screen,viewParam]);
 const {value:reads,track,reset}=useListReads(),[attempt,setAttempt]=useState(0);
 useEffect(()=>{admissionDenied.current=false;setBlocked("");setNotice("");return()=>{admissionDenied.current=true;reset();};},[screen,reset]);
 const opened=useRef(false);
 const explain=useCallback((status:number,error:string,action=false)=>{
  // The sign-in ended on an open page: the form and its command ids stay for the same person.
  if(status===401&&opened.current){stayOpen("ready","signin");setNotice(SIGN_IN_AGAIN[lang==="fr"?"fr":"en"]);return;}
  if(status===401||(status===403&&!(action&&(error==="permission_denied"||error.endsWith("_must_be_independent"))))||error==="module_not_authorized"||error==="cell_not_integrated"){admissionDenied.current=true;clearPharmacySelection();}
  if(error==="module_not_authorized"){setBlocked("dark");return;}
  if(error==="cell_not_integrated"){setBlocked("nocell");return;}
  if(status===401){setBlocked("signin");return;}
  if(status===403&&!(action&&(error==="permission_denied"||error.endsWith("_must_be_independent")))){setBlocked("forbidden");return;}
  setNotice(refusedWith(t.denied,error,refusalText(error,lang)));
 },[t.denied,lang]);
 const outages=useRef(new Set<string>());
 const get=useMemo(()=>Object.assign(async<X,>(route:string):Promise<X|null>=>{
  const requested=screen,r=await track(route,bff<X>("pharmacy","GET",route));
  // A slow first answer was asked once more by the client itself (lib/clinical-bff.ts): not again here.
  if(!r.ok&&mayReadAgain(r.status,r.error))outages.current.add(route);else outages.current.delete(route);
  if(requestScope.current!==requested||admissionDenied.current)return null;
  if(r.ok){opened.current=true;return r.data;}
  // An outage is a page state, not a refused action. A new attempt gives every list reader a new `get`, which reads again.
  if(r.error==="cell_not_integrated"||!isOutage({status:r.status,code:r.error}))explain(r.status,r.error);
  return null;
 },{/** The last read of this route met an outage, so the page asks again by itself. */mayRetry:(route:string)=>outages.current.has(route)&&!admissionDenied.current}),[explain,screen,track,attempt]);
 // One command id (Idempotency-Key) per intent: the same route with the same values reuses it after a lost or unanswered reply, so a retry replays instead of acting twice.
 // Success or a definite answer retires it; changed values are a new intent and get a new id.
 const intents=useRef<Record<string,string>>({});
 const post=async(route:string,body:Record<string,unknown>,secret?:Record<string,string>):Promise<boolean>=>{
  if(pending.current||admissionDenied.current)return false;pending.current=true;setBusy(true);setNotice("");
  const intent=route+" "+JSON.stringify(body);
  const idempotencyKey=intents.current[intent]??(intents.current[intent]=uuidV4());
  try{
   const r=await bff<Row>("pharmacy","POST",route,{body:secret?{...body,...secret}:body,idempotencyKey});
   if(r.ok||(r.status!==0&&r.status!==401&&r.status!==502&&r.status!==503&&r.status!==504))delete intents.current[intent];
   if(!r.ok){explain(r.status,r.error,true);return false;}
   if(!r.data||typeof r.data!=="object"){setNotice(t.denied+serverMessage("invalid_response",lang));return false;}
   // A dispense can raise a charge: the cashier's queue on this tab reads again at once (as the MAR does).
   if(typeof window!=="undefined")void import("../../lib/billing-and-cashier/queue-events").then(m=>m.announceQueueChanged()); // this tab and other open billing tabs
   setNotice(r.data.stopConfirmationStatus==="PENDING"?t.pendingStop:t.ok);return true;
  }finally{pending.current=false;setBusy(false);}
 };
 // Another person (or a sign-out): the step screen starts new, so no prescription, patient or typed value of the person before stays in its form.
 const [person,setPerson]=useState(0);
 useForgetOnNewPerson(()=>{intents.current={};opened.current=false;clearPharmacySelection();setNotice("");setAttempt(n=>n+1);setPerson(n=>n+1);});
 const num=screen.slice(4);
 const medicineName=useMedicineNames(t);
 const p:Props={t,get,post,busy,setNotice,notice};
 return <section className={styles.root+(detail?"":" "+drawn.page)} lang={lang} data-testid={"pharmacy-"+screen}>
  <div className={styles.head}>{!detail&&<div><h1>{t.names[screen]}</h1></div>}
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <div aria-live="polite">{notice&&<p className={styles.notice+" "+drawn.w+" "+drawn.n} role="status">{notice}</p>}</div>
  {blocked==="dark"&&<StateMessage kind="unavailable" title={t.offTitle} message={t.offBody}/>}
  {blocked==="nocell"&&<div role="alert"><RefusalState kind="setup"/></div>}
  {blocked==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {blocked==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {!blocked&&reads.failure&&isOutage(reads.failure)&&<div role="alert"><RefusalState status={reads.failure.status} code={reads.failure.code}>
   {num!=="S02"&&<button type="button" disabled={busy||reads.reading} onClick={()=>setAttempt(n=>n+1)}><RotateCw {...I}/>{t.retryRead}</button>}</RefusalState></div>}
  <ListReadContext.Provider value={reads}>{!blocked&&<fieldset key={screen+":"+person} disabled={busy} className={styles.content}>
  {/* The drawers of these pages follow the same rights as on the drawn pages. */detail&&<StockRights.Provider value={{...stockRights,record:records,approve:approves}}><PharmacyTechnician.Provider value={technician}><DrawnHost>
  {detail==="order"&&<PrescriptionDetailPage key={orderParam} orderRef={orderParam} lang={lang} get={get} medicine={medicineName} stateWord={v=>label(t,v)}/>}
  {detail==="medicine"&&<DrugDetailPage records={records} key={medicineParam} medicine={medicineParam} lang={lang} get={get} stateWord={v=>label(t,v)}/>}
  {detail==="batch"&&<BatchExpiryPage records={records} key={batchParam} batchId={batchParam} lang={lang} get={get} medicine={medicineName} stateWord={v=>label(t,v)}/>}
  {detail==="expiry"&&<ExpiryListPage lang={lang} get={get} medicine={medicineName}/>}
  {detail==="out"&&<OutOfStockPage lang={lang} get={get} medicine={medicineName}/>}
  {detail==="count"&&<StockCountPage records={records} approve={approves} lang={lang} get={get} medicine={medicineName}/>}
  {detail==="interactions"&&<InteractionListPage lang={lang}/>}
  </DrawnHost></PharmacyTechnician.Provider></StockRights.Provider>}
  {num==="S01"&&!detail&&<Queue {...p}/>}
  {num==="S02"&&<Workbench {...p}/>}
  {num==="S03"&&!detail&&<>
   <TabList idPrefix="pharmacy-s03" label={t.names["M13-S03"]} active={s03Tab} onChange={setS03Tab} tabs={[{key:"review",label:t.reviewTab},{key:"settings",label:t.settingsTab}]}/>
   <TabPanel idPrefix="pharmacy-s03" tabKey="review" active={s03Tab==="review"}><Release {...p}/></TabPanel>
   <TabPanel idPrefix="pharmacy-s03" tabKey="settings" active={s03Tab==="settings"}><PharmacySettings lang={lang} get={get} post={post} busy={busy} setNotice={setNotice}/>
    {/* This list holds only some of the pharmacy's rules; all of them stand in the control panel. */}
    {!noPanel&&<p data-pharmacy-all-settings=""><Link className="button-secondary" href={screenPath("M29-S01")+"?view=settings&section=clinical&area=pharmacy"}><Settings {...I}/>{lang==="fr"?"Tous les paramètres de la pharmacie":"All pharmacy settings"}</Link></p>}</TabPanel>
  </>}
  {num==="S04"&&<HandoverScreen {...p}/>}
  {num==="S05"&&<Exceptions {...p}/>}
  {num==="S06"&&!detail&&<Stock {...p}/>}
  {num==="S07"&&<Movements {...p}/>}
  </fieldset>}</ListReadContext.Provider>
 </section>;
}
type Stage="verify"|"prepare"|"check"|"handover"|"exception";
const STAGES:readonly Stage[]=["verify","prepare","check","handover","exception"];
/** Where a prescription stands, from the state the pharmacy service reports for its latest dispense. A prescription with no dispense yet is waiting to be verified. */
function stageOf(r:Row):Stage{
 const state=s(r.latestDispenseStatus);
 if(Boolean(r.stopRequested)||state==="CONSUME_PENDING"||state==="DENIED")return "exception";
 if(state==="RESERVED")return "prepare";
 if(state==="HANDED_OVER"&&r.waiting===true)return "verify";
 if(state==="PREPARED"||state==="RELEASE_REQUESTED"||state==="HANDED_OVER")return "check";
 if(state==="AUTHORIZED")return "handover";
 return "verify";
}
const URGENCY=["stat","asap","urgent"];
const urgency=(r:Row)=>{const i=URGENCY.indexOf(s(r.priority).toLowerCase());return i<0?URGENCY.length:i;};
/** When the prescription reached the pharmacy, when the row says so; rows without a time keep the order the pharmacy service sent. */
const waitingSince=(r:Row)=>{const at=Date.parse(s(r.receivedAt)||s(r.authorizedAt)||s(r.createdAt));return Number.isNaN(at)?Number.MAX_SAFE_INTEGER:at;};
/** Most urgent first, then longest waiting. */
const byUrgency=(rows:Row[])=>rows.map((r,i)=>({r,i})).sort((a,b)=>urgency(a.r)-urgency(b.r)||waitingSince(a.r)-waitingSince(b.r)||a.i-b.i).map(x=>x.r);
/** Words of the one-action Dispense form. */
const ONE={
 en:{action:"Dispense",title:"Dispense this prescription",lead:"One form: stock is reserved, the release is requested from the medication service, your checks are recorded and the medicine is handed over. If the service refuses a step, the dispense stops there and you can continue it from this queue.",
  location:"Take stock from",noStock:"No stock of this medicine is available. Open the record to propose a substitution.",checks:"Preparation checks: tick each one you have done",done:"Dispensed and handed over.",
  stopped:"Stopped at",reviewFirst:"Answer the drug interaction check above before dispensing.",steps:{dispenses:"reserving stock","interaction-review":"the drug interaction review",read:"reading the dispense","release-request":"requesting the release",preparation:"recording the preparation checks","release-consumption":"the release decision",handover:"the handover"},
  reasons:{blocked:"An interaction on the hospital's list stops this prescription. It cannot be dispensed.",refused:"The pharmacy service refused this step.",unavailable:"The dispense could not be read. Refresh the queue and try again.",witness_required:"This medicine needs a witness. The witness types their staff ID and PIN; then dispense again.",stop_requested:"The prescriber asked to stop this dispense. Open Dispensing exceptions.",DENIED:"The medication service denied the release. Open Dispensing exceptions.",CONSUME_PENDING:"The release decision is not known yet. Open Dispensing exceptions."}},
 fr:{action:"Dispenser",title:"Dispenser cette prescription",lead:"Un seul formulaire : le stock est réservé, la libération est demandée au service des médicaments, vos contrôles sont enregistrés et le médicament est remis. Si le service refuse une étape, la dispensation s'arrête là et vous pouvez la reprendre depuis cette file.",
  location:"Prendre le stock de",noStock:"Aucun stock de ce médicament n'est disponible. Ouvrez le dossier pour proposer une substitution.",checks:"Contrôles de préparation : cochez chacun de ceux que vous avez faits",done:"Dispensé et remis.",
  stopped:"Arrêt à l'étape",reviewFirst:"Répondez au contrôle des interactions ci-dessus avant de dispenser.",steps:{dispenses:"réservation du stock","interaction-review":"revue des interactions médicamenteuses",read:"lecture de la dispensation","release-request":"demande de libération",preparation:"enregistrement des contrôles de préparation","release-consumption":"décision de libération",handover:"remise"},
  reasons:{blocked:"Une interaction de la liste de l'hôpital arrête cette prescription. Elle ne peut pas être dispensée.",refused:"Le service de pharmacie a refusé cette étape.",unavailable:"La dispensation n'a pas pu être lue. Actualisez la file et réessayez.",witness_required:"Ce médicament exige un témoin. Choisissez le témoin et dispensez à nouveau.",stop_requested:"Le prescripteur a demandé l'arrêt de cette dispensation. Ouvrez les exceptions de dispensation.",DENIED:"Le service des médicaments a refusé la libération. Ouvrez les exceptions de dispensation.",CONSUME_PENDING:"La décision de libération n'est pas encore connue. Ouvrez les exceptions de dispensation."}},
} as const;
/** One form for the whole dispense. It runs the pharmacy service's own steps in order (lib/pharmacy/dispense-in-one.mjs) and stops where the service refuses. */
function DispenseDialog({t,get,post,busy,notice,row,patient,medicine,onClose,onDone}:Props&{row:Row;patient:string;medicine:string;onClose:()=>void;onDone:()=>void}){
 const lang=langOfT(t),w=ONE[lang];
 const [stock]=useList(get,"stock");
 const prep=useCodes(get,"PREPARATION_CHECKS","DEFAULT"),recipientChecks=useCodes(get,"RECIPIENT_CHECKS","DEFAULT");
 const product=s(row.productCode),started=uuid.test(s(row.latestDispenseId))&&["RESERVED","RELEASE_REQUESTED","PREPARED","AUTHORIZED"].includes(s(row.latestDispenseStatus));
 const places=stock?unique(stock.filter(r=>s(r.productCode)===product&&Number(s(r.available)||"0")>0).map(r=>s(r.locationCode))):null;
 const [f,setF]=useState({location:"",recipient:patient,check:"",witness:""});const pin=useRef<HTMLInputElement>(null);
 const [picked,setPicked]=useState<string[]>([]),[ack,setAck]=useState(false),[errors,setErrors]=useState<Err>({}),[stoppedAt,setStoppedAt]=useState("");
 const [dispenseId,setDispenseId]=useState(started?s(row.latestDispenseId):"");
 // The interaction screening of this prescription and what the pharmacist decided about it; recorded with the dispense, before the release is requested.
 const [choice,setChoice]=useState<InteractionChoice>({ready:false}),[screening,setScreening]=useState<InteractionScreen|null>(null),[reviewError,setReviewError]=useState("");
 const reviewCommand=useRef("");
 const needsReview=!["RELEASE_REQUESTED","PREPARED","AUTHORIZED"].includes(s(row.latestDispenseStatus));
 const review=async()=>{
  if(!screening||screening.status==="CLEAR"||screening.pharmacyReview)return true;
  const r=await medicationCall<unknown>("POST","interactionReview/"+s(row.orderRef).toLowerCase(),{commandId:reviewCommand.current||(reviewCommand.current=newCommandId()),ifVersion:screening.orderVersion,
   ...(choice.acknowledgement?{acknowledgement:choice.acknowledgement}:{}),...(choice.overrideReasonCode?{overrideReasonCode:choice.overrideReasonCode}:{})});
  if(r.ok)return true;
  if(r.status!==0&&r.status!==503)reviewCommand.current="";
  setReviewError(refusalText(r.error,lang));return false;
 };
 const set=(k:keyof typeof f)=>(v:string)=>{setErrors(x=>({...x,[k]:""}));setF(x=>({...x,[k]:v}));};
 // A single place with stock is chosen for the pharmacist; several are a choice.
 const location=f.location||(places?.length===1?places[0]:"");
 const prepared=["PREPARED","AUTHORIZED"].includes(s(row.latestDispenseStatus))&&dispenseId!=="";
 const submit=async()=>{
  const found:Err={};
  if(!dispenseId&&!location)found.location=t.fieldRequired;
  if(!prepared&&prep&&prep.some(c=>!picked.includes(c)))found.checks=t.fieldRequired;
  if(!f.recipient.trim())found.recipient=t.fieldRequired;
  if(!f.check)found.check=t.fieldRequired;
  if(!ack)found.ack=t.fieldRequired;
  if(needsReview&&(!screening||screening.blocked||(!screening.pharmacyReview&&!choice.ready)))found.review=screening?.blocked?w.reasons.blocked:w.reviewFirst;
  setErrors(found);setStoppedAt("");setReviewError("");
  if(Object.keys(found).length)return;
  const r=await dispenseInOne({get,post,...(needsReview?{review}:{})},{dispenseId,orderRef:s(row.orderRef).toLowerCase(),productCode:product,quantity:s(row.quantity),unit:s(row.unit),locationCode:location,checks:picked,
   recipientRef:f.recipient.trim(),recipientCheckCode:f.check,instructionsAcknowledged:ack,...(f.witness.trim()?{witness:{witnessStaffId:f.witness.trim(),witnessPin:pin.current?.value??""}}:{})});
  if(pin.current)pin.current.value="";
  if(r.dispenseId)setDispenseId(r.dispenseId);
  if(r.done){onDone();return;}
  if(r.reason==="witness_required")setErrors({witness:t.witnessNeeded});
  setStoppedAt(w.stopped+" "+(w.steps[r.stoppedAt as keyof typeof w.steps]??r.stoppedAt)+". "+(w.reasons[r.reason as keyof typeof w.reasons]??label(t,r.reason)));
 };
 return <InFrontDialog open onClose={onClose} lang={lang} busy={busy} size="wide" icon={HandHelping} title={w.title} description={patient+" · "+medicine+" · "+s(row.quantity)+" "+s(row.unit)}
  dirty={picked.length>0||ack||f.check!==""}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <p>{w.lead}</p>
   <RequiredNote lang={lang}/>
   {!dispenseId&&(places&&!places.length?<StateMessage kind="unavailable" message={w.noStock}/>
    :<Pick t={t} id="pd-loc" label={w.location} required error={errors.location} value={location} onChange={set("location")} options={places?.map(c=>({value:c,label:c}))??null}/>)}
   {!prepared&&<FormSection legend={w.checks} columns={2}>
    {!prep?<UnreadList/>:!prep.length?<p role="status">{t.noChecks}</p>:prep.map(c=><CheckField key={c} id={"pd-k-"+c} lang={lang} label={codeText(t,c)} checked={picked.includes(c)} onChange={on=>{setErrors(x=>({...x,checks:""}));setPicked(x=>on?[...x,c]:x.filter(v=>v!==c));}}/>)}
    {errors.checks&&<p role="alert">{REFUSALS.preparation_checks_incomplete[lang==="fr"?1:0]}</p>}
   </FormSection>}
   {needsReview&&<div className={PANEL}><InteractionPanel embedded orderId={s(row.orderRef).toLowerCase()} orderVersion={Number(row.orderVersion)||0} lang={lang} mode="pharmacy" onChoice={setChoice} onScreen={setScreening}/>
    {errors.review&&<p role="alert">{errors.review}</p>}</div>}
   <FormSection legend={t.names["M13-S04"]} columns={2}>
    <Input t={t} id="pd-r" label={t.recipient} required error={errors.recipient} value={f.recipient} onChange={set("recipient")}/>
    <Pick t={t} id="pd-c" label={t.recipientCheck} required error={errors.check} value={f.check} onChange={set("check")} options={recipientChecks?.map(c=>({value:c,label:codeText(t,c)}))??null} hint={recipientChecks&&!recipientChecks.length?t.noChecks:undefined}/>
    <WitnessFields t={t} id="pd-w" lang={lang} error={errors.witness} value={f.witness} onChange={set("witness")} pin={pin}/>
   </FormSection>
   <CheckField id="pd-a" lang={lang} label={t.instructions} required error={errors.ack} checked={ack} onChange={setAck}/>
   <div aria-live="polite">{stoppedAt&&<p role="alert">{stoppedAt}{reviewError?" "+reviewError:notice?" "+notice:""}</p>}</div>
   <FormActions primary={w.action} icon={<HandHelping {...I}/>} primaryClassName={PRIMARY} disabled={busy||(!dispenseId&&places?.length===0)}
    secondary={<button type="button" className={SECONDARY} disabled={busy} onClick={onClose}><X {...I}/>{lang==="fr"?"Fermer":"Close"}</button>}/>
  </form>
 </InFrontDialog>;
}
/** Prescriptions that wait. When a refresh fails the last list stays, with a warning that it is old. */
function Queue({t,get,post,busy,setNotice,notice}:Props){
 const lang=langOfT(t);
 const [dispensing,setDispensing]=useState<Row|null>(null);
 const [scanOpen,setScanOpen]=useState(false),[scanCode,setScanCode]=useState(""),[scanErr,setScanErr]=useState("");
 const reads=useContext(ListReadContext);
 const [rows,setRows]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 const [query,setQuery]=useState(""),[tab,setTab]=useState<Stage>("verify");
 // A failed refresh keeps the rows already on screen and says the list may be out of date; it is never shown as an empty queue.
 const load=useCallback(async()=>{const r=await get<Row[]>("queue");if(Array.isArray(r)){setRows(r.filter(x=>x.waiting!==false));setFailed(false);}else setFailed(true);},[get]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,!busy);
 const missing=useMissingSetup();
 const patientName=usePatientNames(rows?.map(r=>s(r.patientRef))??[],rows?.length);const med=useMedicineNames(t);
 const q=query.trim().toLowerCase();
 const found=byUrgency(rows??[]).filter(r=>!q||[orderName(r,patientName),med(r.productCode),stateLabel(r.priority,lang)].join(" ").toLowerCase().includes(q));
 const count=(stage:Stage)=>found.filter(r=>stageOf(r)===stage).length;
 const visible=found.filter(r=>stageOf(r)===tab);
 // "Take next prescription": the first prescription waiting to be verified, urgent first, as the drawing takes it.
 const nextUp=byUrgency(rows??[]).find(r=>stageOf(r)==="verify");
 const outage=Boolean(reads.failure&&isOutage(reads.failure));
 const retry=<div className={BAR}><button type="button" onClick={()=>void load()}><RotateCw {...I}/>{t.retryRead}</button></div>;
 const next=(r:Row)=>{
  const stage=stageOf(r),dispense=s(r.latestDispenseId);
  // Every row opens its prescription record on the dispensing workbench; a later stage also offers its own next step.
  const who=orderName(r,patientName);
  // One action for the whole dispense; the step screens stay for exceptions, substitutions and a dispense someone wants to walk by hand.
  const one=stage!=="exception"&&s(r.latestDispenseStatus)!=="HANDED_OVER"?<button key="d" type="button" className={PRIMARY} disabled={busy} onClick={()=>setDispensing(r)} aria-label={ONE[lang].action+": "+who}><HandHelping {...I}/>{ONE[lang].action}</button>:null;
  const record=<Link key="r" className="button-open" href={screenPath("M13-S02")} onClick={()=>stashOrder(r)} aria-label={t.openRecord+": "+who}><FileText {...I}/>{t.openRecord}</Link>;
  const step=(href:string,icon:ReactNode,text:string)=><div key="o" className={BAR}><Link className="button-open" href={href} onClick={()=>stashDispense(dispense)} aria-label={text+": "+who}>{icon}{text}</Link>{record}</div>;
  if(one)return <div key="o" className={BAR}>{one}{record}</div>;
  // Stopped by the doctor before the release: the prescription's own page asks what was done and frees the stock.
  if(uuid.test(s(r.orderStopId)))return <Link key="o" className="button-open" href={prescriptionHref(r.orderRef)??screenPath("M13-S01")} aria-label={t.stageAction.exception+": "+who}><TriangleAlert {...I}/>{t.stageAction.exception}</Link>;
  if(uuid.test(dispense)&&stage==="check")return step(screenPath("M13-S03"),<ShieldCheck {...I}/>,t.stageAction.check);
  if(uuid.test(dispense)&&stage==="exception")return step(screenPath("M13-S05"),<TriangleAlert {...I}/>,t.stageAction.exception);
  return <Link key="o" className="button-open" href={screenPath("M13-S02")} onClick={()=>stashOrder(r)} aria-label={t.stageAction[stage]+": "+who}><ArrowRight {...I}/>{t.stageAction[stage]}</Link>;
 };
 // Dispensing cannot work until the hospital's own lists exist: one state, with what is missing and where to set it, instead of a queue nobody can finish.
 if(missing?.length)return <StateMessage kind="unavailable" title={t.setupTitle} message={t.setupBody+" "+missing.map(k=>t.setupKinds[k]??k).join(", ")+"."}
  action={<div className={BAR}><Link href={screenPath("M13-S03")} onClick={openSettingsTab}><Settings {...I}/>{t.setupLink}</Link></div>}/>;
 if(!rows)return failed?(outage?null:<StateMessage kind="error" title={t.queueFailedTitle} message={t.queueFailed} action={retry}/>):<StateMessage kind="loading" message={t.queueLoading}/>;
 return <>
  {failed&&!outage&&<StateMessage kind="error" message={t.queueStale} action={retry}/>}
  <DrawnBar lang={lang} items={[{icon:Play,en:"Take next prescription",fr:"Prendre l’ordonnance suivante",primary:true,href:nextUp?screenPath("M13-S02"):undefined,onGo:nextUp?()=>stashOrder(nextUp):undefined,off:!nextUp,why:lang==="fr"?"Aucune ordonnance n’attend d’être vérifiée.":"No prescription is waiting to be verified."},
   {icon:Barcode,en:"Scan barcode",fr:"Scanner le code-barres",onClick:()=>setScanOpen(true)}]}/>
  <div className={styles.search}><Field lang={lang} label={t.queueSearch}><input id="pq-search" type="search" value={query} onChange={e=>setQuery(e.target.value)}/></Field></div>
  <TabList idPrefix="pharmacy-queue" label={t.names["M13-S01"]} active={tab} onChange={setTab} tabs={STAGES.map(k=>({key:k,label:t.stages[k],count:count(k),urgent:k==="exception"&&count(k)>0}))}/>
  <TabPanel idPrefix="pharmacy-queue" tabKey={tab} active>
   {!visible.length?<StateMessage kind="empty" message={q?t.queueNoMatch:t.stageEmpty[tab]}/>
    :<Table action head={[t.patient,t.prescription,t.quantity,t.priority,t.reservation,t.nextStep]} empty={t.empty} rows={visible.map(r=>[<DetailLink key="n" href={prescriptionHref(r.orderRef)}>{orderName(r,patientName)}</DetailLink>,<DetailLink key="m" href={medicineHref(r.productCode)}>{med(r.productCode)}</DetailLink>,s(r.quantity)+" "+s(r.unit),
     <Badge key="p" tone={urgency(r)<2?"urgent":urgency(r)===2?"warning":undefined}>{stateLabel(r.priority,lang)}</Badge>,r.latestDispenseStatus?label(t,r.latestDispenseStatus):t.newOrder,next(r)])}/>}
  </TabPanel>
  <DrawnBar lang={lang} items={[{icon:RefreshCw,en:"Check for overdue releases",fr:"Contrôler les libérations en retard",href:screenPath("M13-S05")},
   {icon:FileText,en:"Daily dispensing report",fr:"Rapport quotidien de dispensation"}]}/>
  {dispensing&&<DispenseDialog key={s(dispensing.orderRef)} t={t} get={get} post={post} busy={busy} setNotice={setNotice} notice={notice} row={dispensing} patient={orderName(dispensing,patientName)} medicine={med(dispensing.productCode)}
   onClose={()=>{setDispensing(null);void load();}} onDone={()=>{setDispensing(null);setNotice(ONE[lang].done);void load();}}/>}
  {scanOpen&&<InFrontDialog open onClose={()=>setScanOpen(false)} lang={lang} busy={busy} icon={Barcode} title={lang==="fr"?"Scanner le code-barres":"Scan barcode"} description={lang==="fr"?"Tapez le code de l’étiquette de l’ordonnance, de la dispensation ou du médicament.":"Type the code from the prescription, dispense or medicine label."}>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();const c=scanCode.trim().toLowerCase();if(c.length<4){setScanErr(lang==="fr"?"Tapez un code d’au moins 4 lettres.":"Type a code of at least 4 letters.");return;}
    const hit=(rows??[]).find(r=>s(r.orderRef).toLowerCase().startsWith(c)||s(r.latestDispenseId).toLowerCase().startsWith(c)||s(r.orderRef).slice(0,8).toLowerCase()===c);
    if(hit){setScanOpen(false);location.assign(prescriptionHref(hit.orderRef)??"#");return;}
    const medHit=(rows??[]).find(r=>s(r.productCode).toLowerCase()===c);
    if(medHit){setScanOpen(false);location.assign(medicineHref(medHit.productCode)??"#");return;}
    setScanErr(lang==="fr"?"Aucun élément ne correspond à ce code.":"Nothing matches this code.");}}>
    <Input t={t} id="pq-scan" label={lang==="fr"?"Code-barres ou code":"Barcode or code"} value={scanCode} onChange={v=>{setScanCode(v);setScanErr("");}}/>
    {scanErr&&<p role="alert">{scanErr}</p>}
    <FormActions primary={lang==="fr"?"Rechercher":"Look up"} icon={<Barcode {...I}/>} disabled={busy}/>
   </form>
  </InFrontDialog>}
 </>;
}
/**
 * A bar of the drawing's buttons. A drawn action that a screen of the app already does links there; one with no service yet is shown at
 * its drawn size, disabled, with the drawing's "to be built" tag saying "Not available yet" (owner: "Not available yet" at drawn size).
 */
type Drawn={icon:LucideIcon;en:string;fr:string;href?:string;onGo?:()=>void;onClick?:()=>void;primary?:boolean;off?:boolean;why?:string};
function DrawnBar({lang,items}:{lang:Locale;items:Drawn[]}){
 const notYet=lang==="fr"?"Pas encore disponible":"Not available yet";
 return <div className={drawn.bar+" "+drawn.barDrawn} data-drawn-bar="">{items.map(a=>{const cls=drawn.b+(a.primary?" "+drawn.p:""),text=lang==="fr"?a.fr:a.en,Icon=a.icon;
  return a.href&&!a.off?<Link key={a.en} className={cls} href={a.href} onClick={a.onGo}><Icon aria-hidden="true"/><span>{text}</span></Link>
   :a.onClick&&!a.off?<button key={a.en} type="button" className={cls} onClick={a.onClick}><Icon aria-hidden="true"/><span>{text}</span></button>
   :<span key={a.en} className={drawn.item}><button type="button" className={cls} disabled><Icon aria-hidden="true"/><span>{text}</span></button>{a.off?a.why&&<span className={drawn.why}>{a.why}</span>:<span className={drawn.new}>{notYet}</span>}</span>;})}</div>;
}
/** A name that opens its record page (the drawing's prescription and drug detail pages); plain text when the reference is not valid. */
function DetailLink({href,children}:{href:string|undefined;children:ReactNode}){return href?<Link className={styles.recordLink} href={href}>{children}</Link>:<>{children}</>;}
/** The present name from the patient record, as on the drawn pages. */
const orderName=nameOf;
const emptyOrderDraft=(order="")=>({order,product:"",quantity:"",unit:"",location:"",substitution:"",subProduct:"",subReason:"",subDose:"",subDoseUnit:"",subQty:"",subId:"",dispense:"",checks:""});
/** Prepares a prescription: reserve, partial quantity, substitute, or give the reservation back. */
function Workbench({t,get,post,busy,setNotice}:Props){
 const lang=langOfT(t);
 const {ask,dialog}=useConfirmDialog(lang);
 const [f,setF]=useState(()=>emptyOrderDraft()),[errors,setErrors]=useState<Err>({});
 const [rows,setRows]=useState<Row[]|null>(null),[subs,setSubs]=useState<Row[]|null>(null);
 const orderRead=useRef(0),activeOrder=useRef(""),initialOrder=useRef("");
 const [queue]=useList(get,"queue");
 const [stock]=useList(get,"stock");
 const checks=useCodes(get,"PREPARATION_CHECKS","DEFAULT");
 const patientName=usePatientNames(queue?.map(r=>s(r.patientRef))??[],queue?.length);const med=useMedicineNames(t);
 // Changing prescription removes the previous record's actionable review links.
 const set=(k:keyof typeof f)=>(v:string)=>{
  setErrors(x=>({...x,[k]:""}));
  if(k==="order"){initialOrder.current="";const normalized=v.toLowerCase();if(activeOrder.current===normalized){setF(x=>({...x,order:v}));return;}orderRead.current++;activeOrder.current=normalized;setRows(null);setSubs(null);setErrors({});setF(emptyOrderDraft(v));}
  else setF(x=>({...x,[k]:v}));
 };
 const load=useCallback(async()=>{
  const requested=f.order.toLowerCase();
  if(!uuid.test(requested)||activeOrder.current!==requested)return;
  const ticket=++orderRead.current;setRows(null);setSubs(null);
  const [r,substitutions]=await Promise.all([get<Row[]>("orders/"+requested+"/dispenses"),get<Row[]>("orders/"+requested+"/substitutions")]);
  if(ticket!==orderRead.current||activeOrder.current!==requested)return;
  if(Array.isArray(substitutions))setSubs(substitutions.filter(row=>row&&s(row.orderRef).toLowerCase()===requested));
  if(!r)return;
  // dispensesOf returns orderRef: a mismatched list cannot offer review links.
  if(!Array.isArray(r)||!r.every(row=>row&&s(row.orderRef).toLowerCase()===requested&&uuid.test(s(row.dispenseId)))){setNotice(t.invalid);return;}
  setRows(r);
 },[get,f.order,setNotice,t.invalid]);
 useEffect(()=>()=>{orderRead.current++;},[]);
 useEffect(()=>{
  initialOrder.current ||= takeOrder();
  if(!initialOrder.current||!queue)return;
  const selected=queue.find(row=>s(row.orderRef).toLowerCase()===initialOrder.current);
  initialOrder.current="";
  if(!selected){setNotice(lang==="fr"?"L’ordonnance choisie ne figure plus dans la file.":"The selected prescription is no longer in the queue.");return;}
  const order=s(selected.orderRef).toLowerCase();
  activeOrder.current=order;
  setF({...emptyOrderDraft(order),product:s(selected.productCode),quantity:s(selected.quantity),unit:s(selected.unit)});
 },[queue,lang,setNotice]);
 // A newly chosen or handed-over prescription reads its dispenses and substitutions without a second click.
 useEffect(()=>{void load();},[load]);
 const choose=(value:string)=>{
  set("order")(value);
  const row=queue?.find(r=>s(r.orderRef).toLowerCase()===value);
  if(row)setF(x=>({...x,order:value,product:s(row.productCode),quantity:s(row.quantity),unit:s(row.unit)}));
 };
 const check=(found:Err)=>{setErrors(found);if(Object.keys(found).length){setNotice(t.invalid);return false;}return true;};
 const missing=(keys:(keyof typeof f)[])=>Object.fromEntries(keys.filter(k=>!f[k].trim()).map(k=>[k,t.fieldRequired])) as Err;
 const done=(ok:boolean)=>{if(ok)void load();};
 const reserve=()=>{
  const found=missing(["order","product","quantity","unit","location"]);
  if(f.quantity&&!qty.test(f.quantity))found.quantity=t.badQty;
  if(!check(found)||!uuid.test(f.order))return;
  void post("dispenses",{orderRef:f.order.toLowerCase(),productCode:f.product.trim(),quantity:f.quantity,unit:f.unit.trim(),locationCode:f.location.trim(),substitutionId:f.substitution?f.substitution.toLowerCase():null}).then(done);
 };
 const act=async(path:string,body:Record<string,unknown>={})=>{
  if(!uuid.test(f.dispense)){check({dispense:t.fieldRequired});return;}
  if(path==="reservation-release"){
   const ok=await ask({title:t.releaseReservation,message:t.releaseConfirm+" "+[selected?orderName(selected,patientName):"",med(f.product)].filter(Boolean).join(" · "),confirmLabel:t.releaseReservation,tone:"danger"});
   if(!ok)return;
  }
  void post("dispenses/"+f.dispense.toLowerCase()+"/"+path,body).then(done);
 };
 const propose=()=>{
  const found=missing(["order","subProduct","subReason","subDose","subDoseUnit","subQty"]);if(f.subDose&&!qty.test(f.subDose))found.subDose=t.badQty;if(f.subQty&&!qty.test(f.subQty))found.subQty=t.badQty;if(f.subReason.trim()&&f.subReason.trim().length<3)found.subReason=t.fieldRequired;
  if(!check(found)||!uuid.test(f.order))return;
  void post("orders/"+f.order.toLowerCase()+"/substitutions",changeBody(f.subProduct.trim(),f.subReason,{dose:f.subDose,unit:f.subDoseUnit,quantity:f.subQty})).then(done);
 };
 const decide=(approve:boolean)=>{if(!uuid.test(f.subId)){check({subId:t.fieldRequired});return;}void post("substitutions/"+f.subId.toLowerCase()+"/decision",{approve}).then(done);};
 const selected=queue?.find(r=>s(r.orderRef).toLowerCase()===f.order.toLowerCase());
 const allergyStatus=usePatientAllergyStatus(s(selected?.patientRef)||null,lang);
 const subOptions=(status:string)=>!f.order?[]:subs?.filter(r=>r.status===status).map(r=>({value:s(r.substitutionId),label:s(r.substituteProductCode)+" · "+s(r.reason)}))??null;
 const picked=f.checks.split(/\s+/).filter(Boolean);
 // One primary action per view: reserving stock until a dispense exists for this prescription, then asking for its release.
 const reservedAlready=Boolean(rows?.length);
 return <>
  {selected&&<PatientBanner name={orderName(selected,patientName)} demographics={med(selected.productCode)+" · "+s(selected.quantity)+" "+s(selected.unit)} location={stateLabel(selected.priority,lang)+" · "+(selected.latestDispenseStatus?label(t,selected.latestDispenseStatus):t.none)} allergy={allergyStatus} lang={lang}
   action={<RecordLink href={recordPath("prescription",s(selected.orderRef))} label={lang==="fr"?"Ouvrir la prescription":"Open prescription"}/>}/>}
  <DrawnBar lang={lang} items={[{icon:MessageCircleQuestion,en:"Ask the doctor",fr:"Demander au médecin"},{icon:PauseCircle,en:"Put on hold",fr:"Suspendre"},{icon:FileText,en:"Patient instructions",fr:"Consignes au patient"}]}/>
  <form className={"form-stack "+PANEL} noValidate onSubmit={e=>{e.preventDefault();reserve();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.orderSection} columns={2}>
    <Pick t={t} id="pw-order" label={t.order} required error={errors.order} value={f.order.toLowerCase()} onChange={choose} options={queue?.map(r=>({value:s(r.orderRef).toLowerCase(),label:orderName(r,patientName)+" · "+med(r.productCode)+" · "+s(r.quantity)+" "+s(r.unit)}))??null} hint={selected?t.prescribed+": "+s(selected.quantity)+" "+s(selected.unit):undefined}/>
    <Pick t={t} id="pw-product" label={t.product} required error={errors.product} value={f.product} onChange={set("product")} options={stock?unique([f.product,...stock.map(r=>s(r.productCode))]).map(c=>({value:c,label:med(c)})):null}/>
    <Input t={t} id="pw-qty" label={t.quantity} required error={errors.quantity} value={f.quantity} onChange={set("quantity")} hint={med.packs(f.product,f.quantity)||undefined}/>
    <Input t={t} id="pw-unit" label={t.unit} required error={errors.unit} value={f.unit} onChange={set("unit")}/>
    <Input t={t} id="pw-loc" label={t.location} required error={errors.location} value={f.location} onChange={set("location")} list={unique(stock?.filter(r=>s(r.productCode)===f.product).map(r=>s(r.locationCode))??[])}/>
    <Pick t={t} id="pw-sub" label={t.substitution} value={f.substitution} onChange={set("substitution")} options={subOptions("APPROVED")}/>
   </FormSection>
   <p className="form-note">{t.fefo}</p>
   <FormActions primary={t.reserve} icon={<PackageCheck {...I}/>} primaryClassName={reservedAlready?SECONDARY:PRIMARY} disabled={busy}/>
  </form>
  <form className={"form-stack "+PANEL} noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <FormSection legend={t.subSection} columns={2}>
    <Pick t={t} id="pw-subp" label={t.subProduct} required error={errors.subProduct} value={f.subProduct} onChange={set("subProduct")} options={stock?unique(stock.map(r=>s(r.productCode))).filter(c=>c&&c!==s(selected?.productCode)).map(c=>({value:c,label:med(c)})):null} hint={stock&&!unique(stock.map(r=>s(r.productCode))).some(c=>c&&c!==s(selected?.productCode))?t.subNoStock:undefined}/>
    <Input t={t} id="pw-subd" label={t.subDose} required error={errors.subDose} value={f.subDose} onChange={set("subDose")}/>
    <Pick t={t} id="pw-subu" label={t.subDoseUnit} required error={errors.subDoseUnit} value={f.subDoseUnit} onChange={set("subDoseUnit")} options={DOSE_UNITS.map(u=>({value:u,label:amountWords({value:"1",unitCode:u},lang).replace(/^1\s*/,"")||u}))}/>
    <Input t={t} id="pw-subq" label={t.subQty} required error={errors.subQty} value={f.subQty} onChange={set("subQty")}/>
    <Input t={t} id="pw-subr" label={t.subReason} required error={errors.subReason} value={f.subReason} onChange={set("subReason")}/>
    <Pick t={t} id="pw-subi" label={t.subWaiting} error={errors.subId} value={f.subId} onChange={set("subId")} options={subOptions("PROPOSED")}/>
   </FormSection>
   <FormActions primary={t.subPropose} icon={<Send {...I}/>} primaryClassName={SECONDARY} disabled={busy}
    secondary={<><button type="button" className={SECONDARY} disabled={busy} onClick={()=>decide(true)}><Check {...I}/>{t.subApprove}</button><button type="button" className={SECONDARY} disabled={busy} onClick={()=>decide(false)}><X {...I}/>{t.subReject}</button></>}/>
  </form>
  {f.order&&<Table head={[t.dispense,t.product,t.batch,t.expiry,t.quantity,t.status]} empty={t.empty} rows={rows?.map(r=>[<Link key="review" href={screenPath("M13-S03")} onClick={()=>stashDispense(r.dispenseId)}><ShieldCheck {...I}/>{t.reviewLink}</Link>,med(r.productCode),s(r.batchNo)||"—",s(r.expiryDate)||"—",s(r.quantity)+" "+s(r.unit),label(t,r.status)])}/>}
  {uuid.test(f.order)&&<div className={PANEL}><InteractionPanel key={f.order.toLowerCase()} orderId={f.order.toLowerCase()} orderVersion={Number(selected?.orderVersion)||0} lang={lang} mode="pharmacy" onChoice={()=>{}}/></div>}
  <form className={"form-stack "+PANEL} noValidate onSubmit={e=>{e.preventDefault();act("release-request");}}>
   <FormSection legend={t.prepSection}>
    <Pick t={t} id="pw-disp" label={t.dispense} required error={errors.dispense} value={f.dispense} onChange={set("dispense")} options={!f.order?[]:rows?.map(r=>({value:s(r.dispenseId),label:med(r.productCode)+" · "+s(r.quantity)+" "+s(r.unit)+" · "+label(t,r.status)}))??null}/>
   </FormSection>
   <FormSection legend={t.checksLegend} columns={2}>
    {!checks?<UnreadList/>:!checks.length?<p role="status">{t.noChecks}</p>:checks.map(c=><CheckField key={c} lang={lang} label={codeText(t,c)} checked={picked.includes(c)} onChange={on=>set("checks")((on?[...picked,c]:picked.filter(x=>x!==c)).join(" "))}/>)}
   </FormSection>
   <FormActions primary={t.requestRelease} icon={<Send {...I}/>} primaryClassName={reservedAlready?PRIMARY:SECONDARY} disabled={busy}
    secondary={<><button type="button" className={SECONDARY} disabled={busy} onClick={()=>void act("preparation",{checks:picked})}><ClipboardCheck {...I}/>{t.prepare}</button><button type="button" className={SECONDARY} disabled={busy} onClick={()=>void act("reservation-release")}><Undo2 {...I}/>{t.releaseReservation}</button></>}/>
  </form>
  {dialog}
 </>;
}
function useDispense(get:Props["get"]){
 const [id,setRawId]=useState(""),[d,setD]=useState<Row|null>(null);const epoch=useRef(0),active=useRef("");
 const setId=useCallback((value:string)=>{const normalized=value.toLowerCase();if(active.current===normalized)return;epoch.current++;active.current=normalized;setD(null);setRawId(normalized);},[]);
 useEffect(()=>{const reference=takeDispense();if(reference)setId(reference);},[setId]);
 const load=useCallback(async()=>{const requested=id.toLowerCase();if(!uuid.test(requested)||active.current!==requested)return;const ticket=++epoch.current;setD(null);const r=await get<Row>("dispenses/"+requested);if(ticket===epoch.current&&active.current===requested&&r&&s(r.dispenseId).toLowerCase()===requested)setD(r);},[get,id]);
 useEffect(()=>{void load();return()=>{epoch.current++;};},[load]);
 return {id:id.toLowerCase(),setId,d,load};
}
/** Second check of a prepared dispense: the tickets, the decision and the patient's allergy status before it is released. */
function Release({t,get,post,busy,setNotice}:Props){
 const {id,setId,d,load}=useDispense(get);
 const [options,reload]=useDispenseOptions(t,get);
 const patientName=usePatientNames([d?s(d.patientRef):""]);const med=useMedicineNames(t);
 const allergyStatus=usePatientAllergyStatus(s(d?.patientRef)||null,langOfT(t));
 const tickets=(d?.tickets as Row[]|undefined)??[];const decision=((d?.decision as Row[]|undefined)??[])[0];
 const live=tickets.find(x=>x.status!=="EXPIRED")??tickets[0];
 const act=(path:string)=>{if(!uuid.test(id)){setNotice(t.invalid);return;}void post("dispenses/"+id+"/"+path,{}).then(()=>{void load();void reload();});};
 return <>
  <DrawnBar lang={langOfT(t)} items={[{icon:ShieldAlert,en:"Interaction list",fr:"Liste des interactions",href:interactionListHref()}]}/>
  <div className={"form-stack "+PANEL}><Pick t={t} id="pr-id" label={t.dispense} value={id} onChange={setId} options={options}/></div>
  {d&&<PatientBanner name={patientName(d.patientRef)} demographics={med(d.productCode)+" · "+s(d.quantity)+" "+s(d.unit)} location={label(t,d.status)} allergy={allergyStatus} lang={langOfT(t)}/>}
  {d&&<div className={PANEL}>
   <dl><dt>{t.patient}</dt><dd>{patientName(d.patientRef)}</dd><dt>{t.product}</dt><dd>{med(d.productCode)} · {s(d.quantity)} {s(d.unit)}</dd><dt>{t.batch}</dt><dd>{s(d.batchNo)||"—"} · {t.expiry} {s(d.expiryDate)||"—"}</dd><dt>{t.orderVersion}</dt><dd>{s(d.orderVersion)}</dd><dt>{t.safety}</dt><dd>{live?s(live.safetyRevision):t.none}</dd><dt>{t.ticketExpiry}</dt><dd>{live&&live.expiresAt?showTime(String(live.expiresAt)):t.none}</dd><dt>{t.decision}</dt><dd>{decision?label(t,decision.outcome):label(t,d.status)}</dd>{Boolean(decision?.denialCode)&&<><dt>{t.denial}</dt><dd>{codeText(t,decision?.denialCode)}</dd></>}</dl>
   <div className={BAR}>{["AUTHORIZED","HANDED_OVER"].includes(s(d.status))&&<Link href={screenPath("M13-S04")} onClick={()=>stashDispense(id)}><ArrowRight {...I}/>{t.handoverLink}</Link>}<Link href={screenPath("M13-S05")} onClick={()=>stashDispense(id)}><TriangleAlert {...I}/>{t.exceptionsLink}</Link></div>
   {d.status==="CONSUME_PENDING"&&<p role="alert">{t.unknown}</p>}
   {Boolean(d.stopRequested)&&<p role="alert">{t.stop}</p>}
   <div className={BAR}>
    {d.status==="CONSUME_PENDING"?<button type="button" disabled={busy} onClick={()=>act("status-lookup")}><Search {...I}/>{t.lookup}</button>
     :<button className={PRIMARY} type="button" disabled={busy||d.status!=="PREPARED"} onClick={()=>act("release-consumption")}><KeyRound {...I}/>{t.consume}</button>}</div></div>}
 </>;
}
/** The second person: their own staff ID and PIN. The PIN field is read once and cleared, never kept in state. */
function WitnessFields({t,id,lang,required,error,value,onChange,pin}:{t:T;id:string;lang:string;required?:boolean;error?:string;value:string;onChange:(v:string)=>void;pin:RefObject<HTMLInputElement|null>}){
 const fr=lang==="fr";
 return <><Input t={t} id={id} label={t.witness} required={required} error={error} value={value} onChange={onChange} hint={fr?"Identifiant du personnel : un second infirmier, pharmacien ou médecin.":"Staff ID: a second nurse, pharmacist or doctor."}/>
  <label htmlFor={id+"-pin"}>{fr?"PIN du témoin":"Witness PIN"}<input id={id+"-pin"} ref={pin} type="password" inputMode="numeric" autoComplete="off" data-lpignore="true" data-1p-ignore="" maxLength={256} defaultValue=""/></label></>;
}
/** Hands the medicine to the patient or the person who collects it: identity check, instructions, and a witness for a controlled medicine. */
function HandoverScreen({t,get,post,busy,setNotice}:Props){
 const lang=langOfT(t);
 const {ask,dialog}=useConfirmDialog(lang);
 const {id,setId,d,load}=useDispense(get);
 const [options,reload]=useDispenseOptions(t,get);
 const codes=useCodes(get,"RECIPIENT_CHECKS","DEFAULT");
 const patientName=usePatientNames([d?s(d.patientRef):""]);const med=useMedicineNames(t);
 const [f,setF]=useState({recipient:"",check:"",quantity:"",witness:""});const pin=useRef<HTMLInputElement>(null);const [ack,setAck]=useState(false),[errors,setErrors]=useState<Err>({});
 const set=(k:keyof typeof f)=>(v:string)=>{setErrors(x=>({...x,[k]:""}));setF(x=>({...x,[k]:v}));};
 const [labelOpen,setLabelOpen]=useState(false);
 const allergyStatus=usePatientAllergyStatus(s(d?.patientRef)||null,lang);
 useEffect(()=>{setF({recipient:"",check:"",quantity:s(d?.quantity)||"",witness:""});setAck(false);setErrors({});setLabelOpen(false);},[id,d?.quantity]);
 const decision=((d?.decision as Row[]|undefined)??[])[0];
 const witnessRequired=Boolean(d?.witnessRequired);
 const refresh=()=>{void load();void reload();};
 const confirm=async()=>{
  const found:Err={};
  if(!f.recipient.trim())found.recipient=t.fieldRequired;
  if(!f.check.trim())found.check=t.fieldRequired;
  if(!qty.test(f.quantity))found.quantity=t.badQty;
  if(witnessRequired&&(!f.witness.trim()||!pin.current?.value))found.witness=t.witnessNeeded;
  if(!ack)found.ack=t.fieldRequired;
  setErrors(found);
  if(!uuid.test(id)||Object.keys(found).length){setNotice(t.invalid);return;}
  const ok=await ask({title:t.handover,message:`${patientName(d?.patientRef)} · ${med(d?.productCode)} · ${f.quantity} ${s(d?.unit)}`,confirmLabel:t.handover,tone:"primary"});
  if(!ok)return;
  void post("dispenses/"+id+"/handover",{recipientRef:f.recipient.trim(),recipientCheckCode:f.check.trim(),quantity:f.quantity,instructionsAcknowledged:ack,witnessId:null},witnessRequired?{witnessStaffId:f.witness.trim(),witnessPin:pin.current?.value??""}:undefined).then(refresh);
  if(pin.current)pin.current.value="";
 };
 const switchDispense=async(value:string)=>{
  // Only a form that is on the screen can hold typed text: while the next dispense is still being read there is nothing to drop, so nothing is asked.
  if(d&&(f.recipient||f.check||f.quantity||f.witness||ack)){
   const ok=await ask({title:t.dispense,message:t.discard,tone:"danger"});
   if(!ok)return;
  }
  setId(value);
 };
 return <>
  <div className={"form-stack "+PANEL}><Pick t={t} id="ph-id" label={t.dispense} value={id} options={options} onChange={value=>void switchDispense(value)}/></div>
  {!d&&options&&!options.length&&<StateMessage kind="empty" message={t.stageEmpty.handover+(lang==="fr"?" Ici vous remettez au patient un médicament déjà préparé et contrôlé. Il apparaît dès que la préparation est terminée.":" Here you hand a medicine that is prepared and checked to the patient. It appears as soon as its preparation is finished.")}/>}
  {d&&<PatientBanner name={patientName(d.patientRef)} demographics={med(d.productCode)+" · "+s(d.quantity)+" "+s(d.unit)+" · "+t.batch+" "+(s(d.batchNo)||"—")} location={label(t,d.status)} allergy={allergyStatus} lang={lang}/>}
  {d&&<form className={"form-stack "+PANEL} noValidate onSubmit={e=>{e.preventDefault();void confirm();}}>
   <div className={BAR}><Link href={screenPath("M13-S05")} onClick={()=>stashDispense(id)}><TriangleAlert {...I}/>{t.exceptionsLink}</Link></div>
   <p>{t.durable}: {decision?.outcome==="AUTHORIZED"?t.states.AUTHORIZED:t.none} · {t.status}: {label(t,d.status)}</p>
   {Boolean(d.stopRequested)&&<p role="alert">{t.stop}</p>}
   <RequiredNote lang={lang}/>
   <FormSection legend={t.names["M13-S04"]} columns={2}>
    <Input t={t} id="ph-r" label={t.recipient} required error={errors.recipient} value={f.recipient} onChange={set("recipient")}/>
    <Pick t={t} id="ph-c" label={t.recipientCheck} required error={errors.check} value={f.check} onChange={set("check")} options={codes?.map(c=>({value:c,label:codeText(t,c)}))??null} hint={codes&&!codes.length?t.noChecks:undefined}/>
    <Input t={t} id="ph-q" label={t.quantity} required error={errors.quantity} value={f.quantity} onChange={set("quantity")} hint={t.prescribed+": "+s(d.quantity)+" "+s(d.unit)+(med.packs(d.productCode,f.quantity)?" · "+med.packs(d.productCode,f.quantity):"")}/>
    {witnessRequired&&<WitnessFields t={t} id="ph-w" lang={lang} required error={errors.witness} value={f.witness} onChange={set("witness")} pin={pin}/>}
   </FormSection>
   <CheckField id="ph-a" lang={lang} label={t.instructions} required error={errors.ack} checked={ack} onChange={setAck}/>
   <FormActions primary={t.handover} icon={<HandHelping {...I}/>} primaryClassName={PRIMARY} disabled={busy||d.status!=="AUTHORIZED"||Boolean(d.stopRequested)}
    secondary={<><button type="button" className={SECONDARY} disabled={busy||d.status!=="HANDED_OVER"} onClick={()=>void post("dispenses/"+id+"/reconciliation",{}).then(refresh)}><CheckCheck {...I}/>{t.reconcile}</button>
     <button type="button" className={SECONDARY} disabled={busy||d.status!=="HANDED_OVER"} onClick={()=>void post("dispenses/"+id+"/handover-confirmation",{}).then(refresh)}><RotateCw {...I}/>{t.retry}</button>
     {["AUTHORIZED","HANDED_OVER","RECONCILED"].includes(s(d.status))&&<button type="button" className={SECONDARY} disabled={busy} onClick={()=>setLabelOpen(true)}><Tag {...I}/>{PRINT_TEXT[lang].printLabel}</button>}</>}/></form>}
  {d&&labelOpen&&["AUTHORIZED","HANDED_OVER","RECONCILED"].includes(s(d.status))&&<LabelSheet d={d} lang={lang} patient={patientName(d.patientRef)} medicine={med(d.productCode)} onClose={()=>setLabelOpen(false)}/>}
  {dialog}
 </>;
}
/** Releases without a clear outcome: one person proposes what happened with evidence, then it is resolved. */
function Exceptions({t,get,post,busy,setNotice}:Props){
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);const [outcome,setOutcome]=useState("HANDED_OVER");const [evidence,setEvidence]=useState("");const [disp,setDisp]=useState("");const [errors,setErrors]=useState<Err>({});
 const [options]=useDispenseOptions(t,get);
 useEffect(()=>{const reference=takeDispense();if(reference)setDisp(reference);},[]);
 const [sweep,setSweep]=useState<Row|null|"failed">(null);
 const load=useCallback(async()=>{setRows(await get<Row[]>("exceptions"));setSel(-1);const sw=await get<Row>("exceptions/sweep-status");setSweep(sw??"failed");},[get]);
 useEffect(()=>{void load();},[load]);
 const selected=sel>=0?rows?.[sel]:undefined;
 const id=s(selected?.exceptionId);
 const retryStop=selected?.stopConfirmationStatus==="PENDING";
 const changeDispense=(value:string)=>{setErrors({});if(disp.toLowerCase()!==value.toLowerCase()){setEvidence("");setOutcome("HANDED_OVER");setSel(-1);}setDisp(value);};
 const pickException=(index:number)=>{if(index!==sel){setEvidence("");setOutcome("HANDED_OVER");setErrors({});}setSel(index);};
 const done=(ok:boolean)=>{if(ok){setEvidence("");void load();}};
 const check=(found:Err)=>{setErrors(found);if(Object.keys(found).length){setNotice(t.invalid);return false;}return true;};
 const evidenceError=():Err=>evidence.trim().length<3?{evidence:t.fieldRequired}:{};
 const outcomeForm=<form className={"form-stack "+PANEL} noValidate onSubmit={e=>{e.preventDefault();if(!check(evidenceError()))return;void post("exceptions/"+id+"/proposal",{outcome,evidence:evidence.trim()}).then(done);}}>
   <FormSection legend={t.newException} columns={2}>
    <Field lang={langOfT(t)} label={t.outcome}><select id="pe-o" value={outcome} onChange={e=>setOutcome(e.target.value)}>{["HANDED_OVER","NOT_HANDED_OVER","NO_STOCK_EFFECT"].map(x=><option key={x} value={x}>{stateLabel(x,langOfT(t))}</option>)}</select></Field>
    <Pick t={t} id="pe-d" label={t.dispense} error={errors.disp} value={disp} onChange={changeDispense} options={options}/>
    <Field lang={langOfT(t)} label={t.evidence} required error={errors.evidence} wide><textarea id="pe-e" rows={4} maxLength={1000} value={evidence} onChange={e=>setEvidence(e.target.value)}/></Field>
   </FormSection>
   <FormActions primary={t.propose} icon={<Send {...I}/>} primaryClassName={PRIMARY} disabled={busy||selected?.status!=="OPEN"}
    secondary={<><button type="button" className={SECONDARY} disabled={busy||(selected?.status!=="PROPOSED"&&!retryStop)} onClick={()=>void post("exceptions/"+id+(retryStop?"/retry-stop":"/resolution"),{}).then(done)}><CheckCheck {...I}/>{retryStop?t.retryStop:t.resolve}</button>
     <button type="button" className={SECONDARY} disabled={busy} onClick={()=>{const found=evidenceError();if(!uuid.test(disp))found.disp=t.fieldRequired;if(!check(found))return;void post("exceptions",{dispenseId:disp.toLowerCase(),evidence:evidence.trim()}).then(done);}}><FilePlus {...I}/>{t.openDiscrepancy}</button></>}/>
   <p className="form-note">{t.noClose}</p></form>;
 return <>
  {sweep==="failed"?<StateMessage kind="error" message={t.sweepFailed} action={<button type="button" className={SECONDARY} onClick={()=>void load()}><RotateCw {...I}/>{t.tryAgain}</button>}/>
   :sweep&&<p role="status" className="form-note">{sweep.ran?<>{t.sweepLast}: <time dateTime={s(sweep.lastRunAt)}>{showTime(s(sweep.lastRunAt))}</time>{sweep.configured===false?" · "+t.sweepUnconfigured:" · "+s(sweep.opened)+" "+t.sweepOpened+" · "+s(sweep.escalated)+" "+t.sweepEscalated}</>:t.sweepNever}</p>}
  <Table head={[t.kind,t.status,t.dispense,t.opened,t.escalated,t.outcome]} idKey={t.select} selected={sel} pick={pickException} empty={t.empty} rows={rows?.map(r=>[stateLabel(r.kind,langOfT(t)),r.stopConfirmationStatus==="PENDING"?t.pendingStop:r.stopConfirmationStatus==="CONFIRMED"?t.confirmedStop:stateLabel(r.status,langOfT(t)),options?.find(o=>o.value===s(r.dispenseId).toLowerCase())?.label??"—",r.openedAt?showTime(String(r.openedAt)):"—",r.escalatedAt?showTime(String(r.escalatedAt)):"—",(r.proposedOutcome?stateLabel(r.proposedOutcome,langOfT(t)):"—")])}/>
  {/* A chosen exception opens over the list with its evidence and its outcome form (owner rule 2026-12-09); with none chosen the same form stays below
      the list to open a new discrepancy. */}
  <DetailPanel open={Boolean(selected)} onClose={()=>setSel(-1)} title={selected?t.evidenceTitle+": "+stateLabel(selected.kind,langOfT(t)):t.evidenceTitle} closeLabel={langOfT(t)==="fr"?"Fermer":"Close"}>
   {selected&&<><div className={PANEL}><dl><dt>{t.recorded}</dt><dd>{details(selected.evidence)}</dd><dt>{t.proposedEvidence}</dt><dd>{s(selected.proposedEvidence)||"—"}</dd></dl></div>{outcomeForm}</>}
  </DetailPanel>
  {!selected&&outcomeForm}
 </>;
}
/** An expired batch that still holds stock: from its last day on, on the hospital's day, as the service refuses it. */
const isExpired=(r:Row)=>{return pastLastDay(r,facilityToday())&&Number(s(r.onHand)||s(r.available)||0)>0;};
/** Stock by batch. Taking a batch out of use needs a reason and is confirmed first. */
function Stock({t,get,post,busy,setNotice}:Props){
 // Asked inside the open batch dialog with its own bar (no stacked modal); on the page, the usual dialog.
 const {ask,dialog,bridge}=useInFrontAwareConfirm(langOfT(t));
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);const [batch,setBatch]=useState<Row|null>(null);const [reasonText,setReason]=useState(""),[error,setError]=useState("");const med=useMedicineNames(t);
 const load=useCallback(async()=>{batchRead.current++;setRows(await get<Row[]>("stock"));setSel(-1);setBatch(null);},[get]);
 useEffect(()=>{void load();},[load]);
 const batchRead=useRef(0);useEffect(()=>()=>{batchRead.current++;},[]);
 // A failed batch read is said inside the batch dialog (the page message is behind it), with a retry.
 const [batchFailed,setBatchFailed]=useState(false);
 const open=async(i:number)=>{
  if(reasonText.trim()){
   const ok=await ask({title:t.openBatch,message:t.discard,tone:"danger"});
   if(!ok)return;
  }
  const ticket=++batchRead.current;setBatch(null);setBatchFailed(false);setReason("");setError("");setSel(i);const d=await get<Row>("batches/"+s(rows?.[i]?.batchId));if(ticket===batchRead.current){if(d)setBatch(d);else setBatchFailed(true);}
 };
 const id=sel>=0?s(rows?.[sel]?.batchId):"";
 const done=(ok:boolean)=>{if(ok){setReason("");void load();}};
 const hold=async(path:string)=>{
  if(reasonText.trim().length<3){setError(t.fieldRequired);setNotice(t.invalid);return;}
  setError("");
  const title=path==="recall"?t.recall:t.quarantine;
  const ok=await ask({title,message:`${s(batch?.batchNo)} · ${med(batch?.productCode)} — ${reasonText.trim()}`,confirmLabel:title,tone:"danger"});
  if(!ok)return;
  void post("batches/"+id+"/"+path,{reason:reasonText.trim()}).then(done);
 };
 const expired=rows?.filter(isExpired).length??0;
 const [filter,setFilter]=useState<"all"|"expired"|"held"|"empty">("all"),[listOpen,setListOpen]=useState(false);
 const isHeld=(r:Row)=>["QUARANTINED","RECALLED"].includes(s(r.status).toUpperCase());
 const isEmpty=(r:Row)=>!(Number(s(r.available)||0)>0);
 const counts={all:rows?.length??0,expired,held:rows?.filter(isHeld).length??0,empty:rows?.filter(isEmpty).length??0};
 const test={all:()=>true,expired:isExpired,held:isHeld,empty:isEmpty}[filter];
 // Original row positions that pass the filter, so selection still opens the right batch.
 const all=rows??[];const view=all.map((r,i)=>test(r)?i:-1).filter(i=>i>=0).sort((a,b)=>s(all[a].expiryDate).localeCompare(s(all[b].expiryDate)));
 const expiryNote=(r:Row)=>{const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(s(r.expiryDate));if(!m)return "";const days=Math.round((Date.UTC(+m[1],+m[2]-1,+m[3])-Date.parse(facilityToday()+"T00:00:00Z"))/86400000);return days===0?t.expiresToday:days>0?days+" "+t.daysLeft:(-days)+" "+t.daysPast;};
 return <>
  <DrawnBar lang={langOfT(t)} items={[{icon:CalendarClock,en:"Expiry list",fr:"Liste des péremptions",href:stockViewHref("expiry")},{icon:PackageX,en:"Out of stock",fr:"Ruptures de stock",href:stockViewHref("out")},{icon:ClipboardList,en:"Stock count",fr:"Inventaire",href:stockViewHref("count")}]}/>
  <DrawnBar lang={langOfT(t)} items={[{icon:Truck,en:"Receive delivery",fr:"Réceptionner une livraison",primary:true,href:screenPath("M13-S07")},{icon:SlidersHorizontal,en:"Adjust stock",fr:"Ajuster le stock",href:screenPath("M13-S07")},
   {icon:Repeat,en:"Move between stores",fr:"Transférer entre magasins"},{icon:Plus,en:"Register batch",fr:"Enregistrer un lot",href:screenPath("M13-S07")}]}/>
  {expired>0&&<p role="alert" className={styles.warning+" "+drawn.w+" "+drawn.r}>{expired} · {t.expiredNote}</p>}
  {rows&&rows.length>0&&<TabList idPrefix="pharmacy-stock" label={t.stockFilter} active={filter} onChange={setFilter} tabs={[{key:"all",label:t.stockAll,count:counts.all},{key:"expired",label:t.stockExpired,count:counts.expired,urgent:counts.expired>0},{key:"held",label:t.stockHeld,count:counts.held},{key:"empty",label:t.stockEmpty,count:counts.empty}]}/>}
  {rows&&rows.length>0&&<div className={BAR}><button type="button" className={SECONDARY} disabled={busy} onClick={()=>setListOpen(true)}><Printer {...I}/>{PRINT_TEXT[langOfT(t)].printList}</button></div>}
  {rows&&listOpen&&<ManifestSheet all={rows} view={view.map(i=>rows[i])} lang={langOfT(t)} filterText={{all:t.stockAll,expired:t.stockExpired,held:t.stockHeld,empty:t.stockEmpty}[filter]} med={med} expiryNote={expiryNote} statusText={r=>isExpired(r)?t.expiredState:stateLabel(r.status,langOfT(t))} onClose={()=>setListOpen(false)}/>}
  <Table head={[t.product,t.batch,t.location,t.available,t.reserved,t.expiry,t.status]} idKey={t.openBatch} selected={view.indexOf(sel)} pick={i=>void open(view[i])} empty={t.empty}
   rows={rows?view.map(i=>{const r=rows[i];return [<DetailLink key="m" href={medicineHref(r.productCode)}>{med(r.productCode)}</DetailLink>,s(r.batchNo),s(r.locationCode)||"—",s(r.available)||"0",s(r.reserved)||"0",<span key="e">{s(r.expiryDate)}{expiryNote(r)&&<><br/><span className={isExpired(r)?styles.bad:styles.note}>{expiryNote(r)}</span></>}</span>,<Badge key="s" tone={isExpired(r)||isHeld(r)?"warning":undefined}>{isExpired(r)?t.expiredState:stateLabel(r.status,langOfT(t))}</Badge>];}):undefined}/>
  {/* The chosen batch opens in front of the stock list, not below it. */}
  <InFrontDialog open={sel>=0} onClose={()=>{batchRead.current++;setSel(-1);setBatch(null);setReason("");setError("");}} lang={langOfT(t)} busy={busy} size="wide" icon={PackageCheck}
   title={batch?s(batch.batchNo):s(rows?.[sel]?.batchNo)||t.openBatch} description={batch?med(batch.productCode):rows?.[sel]?med(rows[sel].productCode):undefined} dirty={reasonText.trim()!==""}>
  {bridge}
  {!batch&&(batchFailed
   ?<div role="alert"><StateMessage kind="error" message={langOfT(t)==="fr"?"Le lot n’a pas pu être lu.":"The batch could not be read."} action={<button type="button" className={SECONDARY} onClick={()=>void open(sel)}><RotateCw {...I}/>{t.tryAgain}</button>}/></div>
   :<StateMessage kind="loading" message={langOfT(t)==="fr"?"Lecture du lot…":"Reading the batch…"}/>)}
  {batch&&<div className={PANEL}>
   {batchHref(id)&&<p><DetailLink href={batchHref(id)}>{langOfT(t)==="fr"?"Ouvrir la fiche du lot (péremption et mouvements)":"Open the batch page (expiry and movements)"}</DetailLink></p>}
   <dl><dt>{t.product}</dt><dd>{med(batch.productCode)}</dd><dt>{t.expiry}</dt><dd>{s(batch.expiryDate)}</dd><dt>{t.unit}</dt><dd>{s(batch.unit)}</dd><dt>{t.status}</dt><dd>{stateLabel(batch.status,langOfT(t))}</dd>{Boolean(batch.statusReason)&&<><dt>{t.statusReason}</dt><dd>{s(batch.statusReason)}</dd></>}</dl>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void hold("quarantine");}}>
    <Input t={t} id="ps-r" label={t.reason} required error={error} value={reasonText} onChange={v=>{setError("");setReason(v);}}/>
    <FormActions primary={t.quarantine} icon={<Lock {...I}/>} primaryClassName={PRIMARY} disabled={busy}
     secondary={<><button type="button" className={SECONDARY} disabled={busy} onClick={()=>void post("batches/"+id+"/quarantine-release",{}).then(done)}><LockOpen {...I}/>{t.quarantineRelease}</button>
      <button type="button" className={SECONDARY} disabled={busy} onClick={()=>void hold("recall")}><TriangleAlert {...I}/>{t.recall}</button></>}/></form>
   <h3>{t.ledger}</h3>
   <Table head={[t.movementType,t.location,t.onHand,t.reserved,t.when]} empty={t.empty} rows={((batch.ledger as Row[])??[]).map(r=>[stateLabel(r.entryType,langOfT(t)),s(r.locationCode)||"—",quantityWords(r.onHandDelta,"",langOfT(t)),quantityWords(r.reservedDelta,"",langOfT(t)),r.createdAt?showTime(String(r.createdAt)):"—"])}/></div>}
  </InFrontDialog>
  <DrawnBar lang={langOfT(t)} items={[{icon:FileText,en:"Expiry and recall list",fr:"Liste des péremptions et rappels",href:stockViewHref("expiry")},{icon:BookOpen,en:"Controlled register",fr:"Registre des produits contrôlés",href:screenPath("M13-S07")}]}/>
  {dialog}
 </>;
}
/** Stock movements and new batches. A movement is a proposal; the stock changes when it is approved. */
function Movements({t,get,post,busy,setNotice}:Props){
 const lang=langOfT(t);
 const [rows,setRows]=useState<Row[]|null>(null);const [sel,setSel]=useState(-1);const [note,setNote]=useState(""),[errors,setErrors]=useState<Err>({});
 const [f,setF]=useState({type:"RECEIPT",batch:"",location:"",quantity:"",source:"",reason:"",product:"",batchNo:"",expiry:"",unit:""});
 const set=(k:keyof typeof f)=>(v:string)=>{setErrors(x=>({...x,[k]:""}));setF(x=>({...x,[k]:v,...(k==="type"?{reason:""}:{})}));};
 const load=useCallback(async()=>{setRows(await get<Row[]>("movements"));setSel(-1);},[get]);
 useEffect(()=>{void load();},[load]);
 const [stock,reloadStock]=useList(get,"stock");const med=useMedicineNames(t);
 const reasons=useCodes(get,"MOVEMENT_REASONS",f.type);
 const batches=stock?[...new Map<string,Option>(stock.map((r):[string,Option]=>[s(r.batchId).toLowerCase(),{value:s(r.batchId).toLowerCase(),label:med(r.productCode)+" · "+s(r.batchNo)+" · "+t.expiry+" "+s(r.expiryDate)}])).values()]:null;
 const chosen=sel>=0?rows?.[sel]:undefined;
 const id=s(chosen?.movementId);
 const check=(keys:(keyof typeof f)[])=>{const found=Object.fromEntries(keys.filter(k=>!f[k].trim()).map(k=>[k,t.fieldRequired])) as Err;if(keys.includes("quantity")&&f.quantity&&!qty.test(f.quantity))found.quantity=t.badQty;setErrors(found);if(Object.keys(found).length){setNotice(t.invalid);return false;}return true;};
 const submit=()=>{if(!check(["batch","location","quantity","source","reason"])||!uuid.test(f.batch))return;
  void post("movements",{movementType:f.type,batchId:f.batch.toLowerCase(),locationCode:f.location.trim(),quantity:f.quantity,sourceRef:f.source.trim(),reasonCode:f.reason.trim()}).then(ok=>{if(ok){setF(x=>({...x,quantity:"",source:""}));void load();}});};
 const register=()=>{if(!check(["product","batchNo","expiry","unit"]))return;
  void post("batches",{productCode:f.product.trim(),batchNo:f.batchNo.trim(),expiryDate:f.expiry,unit:f.unit.trim()}).then(ok=>{if(ok){setF(x=>({...x,product:"",batchNo:"",expiry:"",unit:""}));void reloadStock();}});};
 const [witness,setWitness]=useState(""),pin=useRef<HTMLInputElement>(null);
 // The destruction of a controlled medicine: its witness types their own staff ID and PIN, kept nowhere in the page.
 const decide=(approve:boolean)=>void post("movements/"+id+"/decision",{approve,note:note.trim()||null},approve&&chosen?.witnessNeeded===true?{witnessStaffId:witness.trim(),witnessPin:pin.current?.value??""}:undefined).then(ok=>{if(pin.current)pin.current.value="";if(ok){setWitness("");setNote("");void load();void reloadStock();}});
 return <>
  <DrawnBar lang={lang} items={[{icon:FileText,en:"Stock movement report",fr:"Rapport des mouvements de stock"}]}/>
  <form className={"form-stack "+PANEL} noValidate onSubmit={e=>{e.preventDefault();submit();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.newMovement} columns={2}>
    <Field lang={lang} label={t.movementType} required><select id="pm-t" value={f.type} onChange={e=>set("type")(e.target.value)}>{Object.entries(t.types).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>
    <Pick t={t} id="pm-b" label={t.batch} required error={errors.batch} value={f.batch} onChange={set("batch")} options={batches}/>
    <Input t={t} id="pm-l" label={t.location} required error={errors.location} value={f.location} onChange={set("location")} list={unique(stock?.map(r=>s(r.locationCode))??[])}/>
    <Input t={t} id="pm-q" label={t.quantity} required error={errors.quantity} value={f.quantity} onChange={set("quantity")} hint={med.packs(stock?.find(r=>s(r.batchId).toLowerCase()===f.batch)?.productCode,f.quantity)||undefined}/>
    <Input t={t} id="pm-s" label={t.source} required error={errors.source} value={f.source} onChange={set("source")}/>
    <Pick t={t} id="pm-r" label={t.reasonCode} required error={errors.reason} value={f.reason} onChange={set("reason")} options={reasons?.map(c=>({value:c,label:codeText(t,c)}))??null} hint={reasons&&!reasons.length?t.noChecks:undefined}/>
   </FormSection>
   <FormActions primary={t.submit} icon={<Send {...I}/>} primaryClassName={PRIMARY} disabled={busy}/>
  </form>
  <form className={"form-stack "+PANEL} noValidate onSubmit={e=>{e.preventDefault();register();}}>
   <FormSection legend={t.newBatch} columns={2}>
    <Pick t={t} id="pm-p" label={t.product} required error={errors.product} value={f.product} onChange={set("product")} options={stock?unique([...stock.map(r=>s(r.productCode)),...med.ids]).map(c=>({value:c,label:med(c)})).sort((a,b)=>a.label.localeCompare(b.label)):null}/>
    <Input t={t} id="pm-n" label={t.batchNo} required error={errors.batchNo} value={f.batchNo} onChange={set("batchNo")}/>
    <Input t={t} id="pm-e" type="date" label={t.expiry} required error={errors.expiry} value={f.expiry} onChange={set("expiry")}/>
    <Input t={t} id="pm-u" label={t.unit} required error={errors.unit} value={f.unit} onChange={set("unit")}/>
   </FormSection>
   <FormActions primary={t.newBatch} icon={<PackagePlus {...I}/>} primaryClassName={SECONDARY} disabled={busy}/>
  </form>
  <Table head={[t.movementType,t.product,t.batch,t.location,t.quantity,t.source,t.reason,t.approval]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty} rows={rows?.map(r=>[t.types[s(r.movementType)]??s(r.movementType),med(r.productCode),s(r.batchNo)||"—",s(r.locationCode)||"—",s(r.quantity),s(r.sourceRef),codeText(t,r.reasonCode),stateLabel(r.status,langOfT(t))])}/>
  {/* A chosen movement opens over the list with its details and its approval controls (owner rule 2026-12-09); a decision reloads the list and closes it. */}
  <DetailPanel open={Boolean(chosen)} onClose={()=>setSel(-1)} title={chosen?(t.types[s(chosen.movementType)]??s(chosen.movementType))+": "+med(chosen.productCode):t.approval} closeLabel={lang==="fr"?"Fermer":"Close"}>
   {chosen&&<><dl className={PANEL}><dt>{t.movementType}</dt><dd>{t.types[s(chosen.movementType)]??s(chosen.movementType)}</dd><dt>{t.product}</dt><dd>{med(chosen.productCode)}</dd><dt>{t.batch}</dt><dd>{s(chosen.batchNo)||"—"}</dd>
    <dt>{t.location}</dt><dd>{s(chosen.locationCode)||"—"}</dd><dt>{t.quantity}</dt><dd>{s(chosen.quantity)}</dd><dt>{t.source}</dt><dd>{s(chosen.sourceRef)||"—"}</dd><dt>{t.reason}</dt><dd>{codeText(t,chosen.reasonCode)}</dd><dt>{t.approval}</dt><dd>{stateLabel(chosen.status,lang)}</dd></dl>
   <div className="form-stack"><Input t={t} id="pm-note" label={t.note} value={note} onChange={setNote}/>
    {chosen.witnessNeeded===true&&<WitnessFields t={t} id="pm-w" lang={lang} required value={witness} onChange={setWitness} pin={pin}/>}
    <div className={BAR}><button className={SECONDARY} type="button" disabled={busy} onClick={()=>decide(true)}><Check {...I}/>{t.approve}</button><button type="button" className={SECONDARY} disabled={busy} onClick={()=>decide(false)}><X {...I}/>{t.rejectIt}</button></div></div></>}
  </DetailPanel>
 </>;
}

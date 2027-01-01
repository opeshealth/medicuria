"use client";
/**
 * The prescription detail and drug detail pages of the owner's pharmacy drawing (FINAL-pharmacy-v2.html, 13 December 2026, approved),
 * copied block for block: the page card, back button and state tags, the steps, the action bar, two-column fact cards, the medicines
 * table, safety and payment cards, the timeline; and for one medicine its facts, stock, batches, movements, interactions, substitutes,
 * recent dispensing and documents.
 * Every figure comes from the pharmacy service (queue, the order's dispenses, exceptions, substitutions, stock, movements, dispenses)
 * and the approved formulary, read under the pharmacist's own sign-in. What no service gives the pharmacy today (dose, route,
 * frequency, duration, indication, prescriber, weight, payment and cover, price, reorder level, substitute list, dose limit, drug
 * reference text) keeps its drawn place and says "Not available yet"; the drawing's sample text is never shown. Actions open the task
 * screens that already do the work under the service's checks; an action with no service is shown disabled with the same words.
 */
import {shownPatientNumber} from "../../lib/registry/patient-number.mjs";
import {useSearchParams} from "next/navigation";
import Link from "next/link";
import {lazy,Suspense,useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {AlertTriangle,ArrowLeft,Circle,CircleCheck,CircleDashed,FileText,FolderOpen,Hand,Info,MessageCircleQuestion,PauseCircle,Pill,Plus,Printer,Replace,ShieldAlert,ShoppingCart,SlidersHorizontal,Truck,Undo2,Users,type LucideIcon} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {isBatchOf} from "../../lib/pharmacy/medicine-codes.mjs";
import {showTime,useFacilityProfile,facilityToday} from "../../lib/facility-profile";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {allergyGapWords} from "../../lib/allergies/allergy-reading.mjs";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {rowName} from "../../lib/pharmacy/patient-name.mjs";
import {keepReading} from "../../lib/pharmacy/keep-reading.mjs";
import {sellingUnitLabel} from "../../lib/pharmacy/selling-unit.mjs";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {quantityWords} from "../../lib/pharmacy/quantity-words.mjs";
import {addDecimals,showDay,stockForProduct,usableBatch} from "../record-detail/medicine-links.mjs";
import {StateMessage} from "../dashboards/kit";
import {medicationCall} from "../../lib/medication/client";
import {bff} from "../../lib/clinical-bff";
import {call as billingCall} from "../../lib/billing-and-cashier/client";
import {showMoney} from "../../lib/pharmacy/batch-cost";
import type {MedicinePrice} from "../../lib/pharmacy/medicine-list";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {MedicineReferenceForms} from "./MedicineReferenceForms";
import {useMedicineNames} from "./drawn/data";
import {serverMessage} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {DocPreview} from "./drawn/prints";
import {MedicineSupplyPanel,TabBar360,useBatchCosts} from "./drawn/Pharmacy360";
import type {DrawerAsk} from "./drawn/RxDrawers";
import {SUBSTITUTION_VIEW} from "./drawn/route";
import type {InteractionScreen} from "../medication/InteractionPanel";
import {stateLabel} from "../../lib/clinical/server-message";
import {Barcode,Building2,Coins,LayoutDashboard,MapPin,ArrowLeftRight,ShieldCheck} from "lucide-react";
type MedTab="over"|"batches"|"where"|"sup"|"buy"|"moves"|"disp"|"price"|"safety";
/** The medicine page's nine drawn tabs (5-pharmacy.html, Drug detail), on one bar; each holds the page's existing cards. */
const MED_TABS:[MedTab,LucideIcon,[string,string]][]=[["over",LayoutDashboard,["Overview","Aperçu"]],["batches",Barcode,["Batches and expiry","Lots et péremption"]],["where",MapPin,["Stock by location","Stock par emplacement"]],
 ["sup",Building2,["Suppliers","Fournisseurs"]],["buy",FileText,["Orders and receipts","Commandes et réceptions"]],["moves",ArrowLeftRight,["Movements","Mouvements"]],["disp",Pill,["Dispensing","Dispensation"]],["price",Coins,["Price","Prix"]],["safety",ShieldCheck,["Safety and documents","Sécurité et documents"]]];
import type {DocId} from "./drawn/prints-data";
import {stashOrder} from "./task-context";
import {batchHref,interactionListHref,medicineHref,prescriptionHref} from "./detail-links";
import {css} from "./drawn/dw-classes";

/** The drawn drawers of the queue, read only when somebody opens one. */
const PharmacyDrawers=lazy(()=>import("./drawn/RxDrawers"));
type Lang="en"|"fr";
type Row=Record<string,unknown>;
export type PharmacyGet=(<X,>(route:string)=>Promise<X|null>)&{/** The last failure of this route was an outage, not a refusal. */mayRetry?:(route:string)=>boolean};
const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export const PHARMACY_DETAIL_TEXT={
 en:{rxTitle:"Prescription detail",drugTitle:"Drug detail",back:"Back to the queue",backDrug:"Back to Drug Information",notYet:"Not available yet",loading:"Loading…",
  failed:"Part of this page could not be read. This does not mean it is empty.",retry:"Try again",notFound:"This prescription is not in the pharmacy’s list of active orders.",
  steps:{prescribed:"Prescribed",checked:"Checked",reserved:"Reserved",second:"Second check",handed:"Handed over"},
  act:{dispense:"Dispense",check:"Check",handover:"Hand over",label:"Print label",stop:"Stop request",exception:"Review exception",part:"Give part only",subst:"Substitute",hold:"Put on hold",release:"Release reserved stock",
   ask:"Ask the doctor",labelPreview:"Label preview",slip:"Patient instructions",sheet:"Print prescription"},
  stopNote:"The doctor asked to stop this prescription. It cannot be handed over.",
  patient:"Patient",name:"Name",number:"Patient number",ageSex:"Age and sex",weight:"Weight",allergies:"Allergies",noAllergy:"None recorded",
  rx:"Prescription",rxNumber:"Number",version:"version",prescriber:"Prescriber",typePriority:"Type and priority",prescribed:"Prescribed",authorized:"Authorized",validUntil:"Valid until",indication:"Indication",
  medicines:"Medicines",cols:["Medicine","Dose","Route","Frequency","Duration","Ordered","Given","Remaining","In stock","Batch"],exp:"exp",
  sigGap:"Dose, route, frequency and duration do not reach the pharmacy queue today.",
  safety:"Safety checks",allergyFound:"Allergy:",allergyNone:"Allergy: nothing found.",
  interaction:"Interaction: checked when you dispense, against the pairs your hospital has approved. Where none is set up, the dispensing step says so.",
  ixReading:"Interaction: checking…",ixFailed:"Interaction: the check could not be read. Nothing can be released until it is read.",ixOff:"Interaction: not configured in this hospital. Nothing was checked.",ixClear:"Interaction: no pair found.",ixList:"Approved interaction list, version",ixNone:"none",
  medicineCard:"Medicine",batchCount:"Batches",suppliers:"Suppliers",removeHold:"Remove hold",
  dose:"Dose: checked by the hospital’s prescribing rules when the doctor authorizes. No dose limit is stored for the pharmacy.",
  independent:"Independent check: a second person must check this medicine before hand over.",
  pay:"Payment and cover",coverKind:{CREDIT:"Credit",EXEMPTION:"Exemption"} as Record<string,string>,noCover:"No cover",payState:{NOT_CAPTURED:"Not charged yet",UNPRICED:"No price yet",UNPAID:"Not paid",PART_PAID:"Part paid",PAID:"Paid",REVERSED:"Charge reversed"} as Record<string,string>,insurance:"Insurance",payment:"Payment",amount:"Amount",payGap:"The pharmacy receives no payment or cover state today.",
  timeline:"Timeline and history",noEvents:"Nothing recorded yet.",doctorOnly:"Only the doctor authorizes, discontinues or cancels a prescription.",
  askTitle:"Ask the doctor",holdTitle:"Put on hold",unhold:"Remove hold",reasonLbl:"Reason",messageLbl:"Question for the doctor",send:"Send",questionSent:"Question sent to the doctor",holdPlaced:"Prescription on hold",holdReleased:"Hold removed",onHoldNote:"On hold at the pharmacy:",questionReply:"Doctor replied:",noteWord:"Note",
  dispensed:"Dispense",exception:"Exception",substitution:"Substitution",
  priority:{STAT:"Urgent",ASAP:"Urgent",URGENT:"Urgent",ROUTINE:"Normal"} as Record<string,string>,
  status:{verify:"To verify",prepare:"To prepare",release:"Awaiting second check",handover:"Ready to hand over",given:"Handed over",denied:"Denied",stop:"Stop requested",hold:"On hold",unknown:"Outcome unknown"},
  exKind:{STOP_REQUESTED:"Stop requested",UNCONFIRMED_HANDOVER:"Unconfirmed handover",OUTCOME_UNKNOWN:"Outcome unknown",STOCK_DISCREPANCY:"Stock discrepancy"} as Record<string,string>,
  receive:"Receive delivery",adjust:"Adjust stock",register:"Register batch",request:"Request from stores",drugSheet:"Print medicine sheet",
  generic:"Generic name",brand:"Brand",form:"Form",strength:"Strength",code:"Code",group:"Group",formulary:"Formulary",controlled:"Controlled",price:"Price",
  stock:"Stock",available:"Available",reserved:"Reserved",reorder:"Reorder level",state:"State",dosing:"Dosing information",usual:"Usual adult dose",caution:"Caution",
  dosingGap:"Dosing text comes from the hospital’s approved drug reference, which the pharmacy cannot read yet.",
  where:"Stock by location",whereCols:["Location","Batch","On the shelf","Reserved","State"],batches:"Batches and expiry",batchCols:["Batch","Expires","Location","Available","State",""],openBatch:"Open batch",
  movements:"Movements",moveCols:["Date","Movement","Batch","Quantity","Source or person"],
  interactions:"Interactions",pairCols:["With","Severity","Action","Advice"],subCols:["Medicine","Stock","Advice"],severity:{CONTRAINDICATED:"Contraindicated",MAJOR:"Major",MODERATE:"Moderate",MINOR:"Minor"} as Record<string,string>,yesWord:"Yes",noWord:"No",refSource:"Source:",interactionsGap:"Only pairs your hospital approves are checked, at dispensing. No list of pairs per medicine can be read yet.",openIx:"Open the interaction list",
  substitutes:"Substitutes",substitutesGap:"No substitute list is stored. Each substitution is proposed at dispensing and needs approval.",
  recent:"Recent dispensing",recentCols:["Time","Patient","Quantity","By","State"],documents:"Documents",
  docs:["Restock list","Expiry and recall list","Stock movement report","Controlled register"],none:"None.",
  approved:"Approved",controlledYes:"Controlled",controlledNo:"Not controlled",male:"Male",female:"Female",outOfStock:"Out of stock",inStock:"In stock",notInFormulary:"This medicine could not be read from the formulary.",
  batchState:{ACTIVE:"Active",QUARANTINED:"Quarantined",RECALLED:"Recalled",expired:"Expired"} as Record<string,string>,
  moveType:{RECEIPT:"Receipt",RETURN:"Return",ADJUST_IN:"Adjustment in",ADJUST_OUT:"Adjustment out"} as Record<string,string>,
  moveState:{PROPOSED:"waiting",APPROVED:"approved",REJECTED:"rejected"} as Record<string,string>},
 fr:{rxTitle:"Détail de l’ordonnance",drugTitle:"Fiche du médicament",back:"Retour à la file",backDrug:"Retour aux informations sur les médicaments",notYet:"Pas encore disponible",loading:"Chargement…",
  failed:"Une partie de cette page n’a pas pu être lue. Cela ne veut pas dire qu’elle est vide.",retry:"Réessayer",notFound:"Cette ordonnance ne figure pas dans la liste des ordonnances actives de la pharmacie.",
  steps:{prescribed:"Prescrite",checked:"Vérifiée",reserved:"Réservée",second:"Double contrôle",handed:"Remise"},
  act:{dispense:"Dispenser",check:"Vérifier",handover:"Transmettre",label:"Imprimer l’étiquette",stop:"Demande d’arrêt",exception:"Revoir l’exception",part:"Donner une partie",subst:"Substituer",hold:"Suspendre",release:"Libérer le stock réservé",
   ask:"Demander au médecin",labelPreview:"Aperçu de l’étiquette",slip:"Consignes au patient",sheet:"Imprimer l’ordonnance"},
  stopNote:"Le médecin a demandé l’arrêt de cette ordonnance. Elle ne peut pas être remise.",
  patient:"Patient",name:"Nom",number:"Numéro du patient",ageSex:"Âge et sexe",weight:"Poids",allergies:"Allergies",noAllergy:"Aucune enregistrée",
  rx:"Ordonnance",rxNumber:"Numéro",version:"version",prescriber:"Prescripteur",typePriority:"Type et priorité",prescribed:"Prescrite",authorized:"Autorisée",validUntil:"Valable jusqu’au",indication:"Indication",
  medicines:"Médicaments",cols:["Médicament","Dose","Voie","Fréquence","Durée","Prescrit","Donné","Restant","En stock","Lot"],exp:"pér.",
  sigGap:"La dose, la voie, la fréquence et la durée n’arrivent pas encore dans la file de la pharmacie.",
  safety:"Contrôles de sécurité",allergyFound:"Allergie :",allergyNone:"Allergie : rien trouvé.",
  interaction:"Interaction : contrôlée à la dispensation, d’après les paires approuvées par votre hôpital. Si aucune n’est configurée, l’étape de dispensation l’indique.",
  ixReading:"Interaction : contrôle en cours…",ixFailed:"Interaction : le contrôle n’a pas pu être lu. Rien ne peut être libéré avant sa lecture.",ixOff:"Interaction : non configurée dans cet hôpital. Rien n’a été contrôlé.",ixClear:"Interaction : aucune paire trouvée.",ixList:"Liste d’interactions approuvée, version",ixNone:"aucune",
  medicineCard:"Médicament",batchCount:"Lots",suppliers:"Fournisseurs",removeHold:"Lever l’attente",
  dose:"Dose : contrôlée par les règles de prescription de l’hôpital quand le médecin autorise. Aucune dose limite n’est enregistrée pour la pharmacie.",
  independent:"Double contrôle : une deuxième personne doit contrôler ce médicament avant la remise.",
  pay:"Paiement et couverture",coverKind:{CREDIT:"Crédit",EXEMPTION:"Exonération"} as Record<string,string>,noCover:"Aucune prise en charge",payState:{NOT_CAPTURED:"Pas encore facturé",UNPRICED:"Pas encore de prix",UNPAID:"Non payé",PART_PAID:"Payé en partie",PAID:"Payé",REVERSED:"Facturation annulée"} as Record<string,string>,insurance:"Assurance",payment:"Paiement",amount:"Montant",payGap:"La pharmacie ne reçoit encore aucun état de paiement ou de prise en charge.",
  timeline:"Chronologie et historique",noEvents:"Rien d’enregistré pour l’instant.",doctorOnly:"Seul le médecin autorise, arrête ou annule une ordonnance.",
  askTitle:"Demander au médecin",holdTitle:"Mettre en attente",unhold:"Lever l’attente",reasonLbl:"Motif",messageLbl:"Question pour le médecin",send:"Envoyer",questionSent:"Question envoyée au médecin",holdPlaced:"Ordonnance mise en attente",holdReleased:"Attente levée",onHoldNote:"En attente à la pharmacie :",questionReply:"Le médecin a répondu :",noteWord:"Note",
  dispensed:"Dispensation",exception:"Exception",substitution:"Substitution",
  priority:{STAT:"Urgente",ASAP:"Urgente",URGENT:"Urgente",ROUTINE:"Normale"} as Record<string,string>,
  status:{verify:"À vérifier",prepare:"À préparer",release:"En attente de second contrôle",handover:"Prêt à remettre",given:"Remis",denied:"Refusée",stop:"Arrêt demandé",hold:"Suspendue",unknown:"Résultat inconnu"},
  exKind:{STOP_REQUESTED:"Arrêt demandé",UNCONFIRMED_HANDOVER:"Remise non confirmée",OUTCOME_UNKNOWN:"Résultat inconnu",STOCK_DISCREPANCY:"Écart de stock"} as Record<string,string>,
  receive:"Réceptionner la livraison",adjust:"Ajuster le stock",register:"Enregistrer un lot",request:"Demander au magasin",drugSheet:"Imprimer la fiche du médicament",
  generic:"Nom générique",brand:"Marque",form:"Forme",strength:"Dosage",code:"Code",group:"Groupe",formulary:"Formulaire",controlled:"Contrôlé",price:"Prix",
  stock:"Stock",available:"Disponible",reserved:"Réservé",reorder:"Seuil de réapprovisionnement",state:"État",dosing:"Posologie",usual:"Dose adulte habituelle",caution:"Précaution",
  dosingGap:"La posologie vient de la référence médicamenteuse approuvée de l’hôpital, que la pharmacie ne peut pas encore lire.",
  where:"Stock par emplacement",whereCols:["Emplacement","Lot","En rayon","Réservé","État"],batches:"Lots et péremption",batchCols:["Lot","Péremption","Emplacement","Disponible","État",""],openBatch:"Ouvrir le lot",
  movements:"Mouvements",moveCols:["Date","Mouvement","Lot","Quantité","Source ou personne"],
  interactions:"Interactions",pairCols:["Avec","Gravité","Action","Conseil"],subCols:["Médicament","Stock","Conseil"],severity:{CONTRAINDICATED:"Contre-indiquée",MAJOR:"Majeure",MODERATE:"Modérée",MINOR:"Mineure"} as Record<string,string>,yesWord:"Oui",noWord:"Non",refSource:"Source :",interactionsGap:"Seules les paires approuvées par votre hôpital sont contrôlées, à la dispensation. Aucune liste de paires par médicament ne peut encore être lue.",openIx:"Ouvrir la liste des interactions",
  substitutes:"Substituts",substitutesGap:"Aucune liste de substituts n’est enregistrée. Chaque substitution est proposée à la dispensation et doit être approuvée.",
  recent:"Dispensations récentes",recentCols:["Heure","Patient","Quantité","Par","État"],documents:"Documents",
  docs:["Liste de réapprovisionnement","Liste des péremptions et rappels","Rapport des mouvements de stock","Registre des produits contrôlés"],none:"Aucun.",
  approved:"Approuvé",controlledYes:"Contrôlé",controlledNo:"Non contrôlé",male:"Masculin",female:"Féminin",outOfStock:"En rupture",inStock:"En stock",notInFormulary:"Ce médicament n’a pas pu être lu dans le formulaire.",
  batchState:{ACTIVE:"Actif",QUARANTINED:"En quarantaine",RECALLED:"Rappelé",expired:"Périmé"} as Record<string,string>,
  moveType:{RECEIPT:"Réception",RETURN:"Retour",ADJUST_IN:"Ajustement entrant",ADJUST_OUT:"Ajustement sortant"} as Record<string,string>,
  moveState:{PROPOSED:"en attente",APPROVED:"approuvé",REJECTED:"refusé"} as Record<string,string>},
};
export type X=typeof PHARMACY_DETAIL_TEXT.en;

/** The drawing's "to be built" tag, here saying the part has no service yet. */
export const NotYet=({x}:{x:X})=><span className={css.new}>{x.notYet}</span>;
export type Tone="Urgent"|"Normal"|"Pending"|"Given"|"Counselling";
export const Tag=({tone,children}:{tone:Tone;children:ReactNode})=><span className={css.pill+" "+css[tone]}>{children}</span>;
export const Note=({tone,icon:I,children}:{tone:"r"|"k"|"n";icon:LucideIcon;children:ReactNode})=><div className={css.w+" "+css[tone]}><I aria-hidden="true"/><span>{children}</span></div>;
export const Card=({title,children}:{title:ReactNode;children:ReactNode})=><section className={css.sec}><h2><span>{title}</span></h2>{children}</section>;
export const Kv=({items}:{items:[string,ReactNode][]})=><>{items.map(([k,v])=><div key={k} className={css.line}><span className={css.g}>{k}</span><b>{v}</b></div>)}</>;
export const Two=({a,b}:{a:ReactNode;b:ReactNode})=><div className={css.two}><div>{a}</div><div>{b}</div></div>;
export function Table({head,rows,none,caption}:{head:string[];rows:ReactNode[][];none:ReactNode;caption:string}){
 return <div className={css.tWrap}><table className={"list-rows "+css.t+" "+css.tCards} aria-label={caption}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
  <tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j} data-label={head[j]||undefined}><div>{c}</div></td>)}</tr>):<tr><td colSpan={head.length}>{none}</td></tr>}</tbody></table></div>;
}
/**
 * A drawn button: a link to the task screen that does the work; disabled with "Not available yet" when no service does it (`href`
 * missing); or disabled without that note when the step does not apply to the prescription's state (`off`).
 */
export function Btn({icon:I,label,href,onGo,onClick,primary,off,x}:{icon:LucideIcon;label:string;href?:string;onGo?:()=>void;onClick?:()=>void;primary?:boolean;off?:boolean;x:X}){
 const cls=css.b+(primary?" "+css.p:"");
 if(href&&!off)return <Link className={cls} href={href} onClick={onGo}><I aria-hidden="true"/><span>{label}</span></Link>;
 if(onClick&&!off)return <button type="button" className={cls} onClick={onClick}><I aria-hidden="true"/><span>{label}</span></button>;
 return <button type="button" className={cls} disabled title={off?undefined:x.notYet}><I aria-hidden="true"/><span>{label}</span>{!off&&<span className="visually-hidden"> · {x.notYet}</span>}</button>;
}
/** One read of the pharmacy service: null while reading, false when it failed. After an outage it is asked again by itself and stays false until it answers. */
export function useRead<T>(get:PharmacyGet,route:string|null,tick:number):T|null|false{
 const [v,setV]=useState<T|null|false>(null);
 useEffect(()=>{setV(null);if(!route)return;return keepReading<T>(()=>get<T>(route),{mayRetry:()=>get.mayRetry?.(route)??false,onValue:x=>setV(()=>x),onFailed:()=>setV(false)});},[get,route,tick]);
 return v;
}
const list=(v:unknown):Row[]=>Array.isArray(v)?v.filter(r=>r&&typeof r==="object") as Row[]:[];
const dispenseIdOf=(d:Row|undefined)=>{const id=s(d?.dispenseId);return UUID.test(id)?id.toLowerCase():"";};
const qtyText=(v:unknown)=>{const q=v&&typeof v==="object"?(v as Row):null;if(!q)return "";const val=s(q.value),unit=s(q.unitCode);return val?val+(unit?" "+unit:""):"";};
const codeText=(v:unknown)=>{const c=v&&typeof v==="object"?(v as Row):null;const code=s(c?.code);return code?code.replace(/[_.-]+/g," "):"";};
const isUrgent=(p:unknown)=>["STAT","ASAP","URGENT"].includes(s(p).toUpperCase());
const at=(v:unknown,part?:"date"|"time")=>{const t=s(v);if(!t)return "—";try{return showTime(t,part?{part}:{});}catch{return t;}};
export const Retry=({x,lang,onRetry}:{x:X;lang:Lang;onRetry:()=>void})=><StateMessage kind="error" message={x.failed} lang={lang} action={<button type="button" className={css.b} onClick={onRetry}>{x.retry}</button>}/>;

/** Append a pharmacist note on this prescription (never edited afterwards). The dashboard queue aside uses the same endpoint. */
function NoteSaveForm({orderRef,lang,x,onSaved}:{orderRef:string;lang:Lang;x:X;onSaved:()=>void}){
 const [note,setNote]=useState(""),[err,setErr]=useState("");const intents=useRef<Record<string,string>>({});
 return <div className={css.bar}>
  <label className={css.g}>{x.noteWord}<textarea className={css.q} rows={2} style={{minWidth:280}} aria-label={x.noteWord} value={note} onChange={e=>{setNote(e.target.value);setErr("");}}/></label>
  <Btn x={x} icon={FileText} label={x.send} onClick={()=>void (async()=>{if(!note.trim()||note.length>1000)return setErr(x.noteWord);const intent="notes/"+orderRef+" "+note.trim();const key=intents.current[intent]??(intents.current[intent]=uuidV4());const r=await bff<Row>("pharmacy","POST","orders/"+orderRef+"/notes",{body:{note:note.trim()},idempotencyKey:key});if(r.ok||(r.status!==0&&r.status!==502&&r.status!==503&&r.status!==504))delete intents.current[intent];if(!r.ok)return setErr(serverMessage(r.error,lang));setNote("");onSaved();})()}/>
  {err&&<span role="alert">{err}</span>}
 </div>;
}

// ---------------- Prescription detail ----------------
export function PrescriptionDetailPage({orderRef,lang,get,medicine,stateWord}:{orderRef:string;lang:Lang;get:PharmacyGet;medicine:(code:unknown)=>string;stateWord:(status:unknown)=>string}){
 const x=PHARMACY_DETAIL_TEXT[lang];useFacilityProfile();
 const [tick,setTick]=useState(0);const retry=()=>setTick(n=>n+1);
 const queue=useRead<Row[]>(get,"queue",tick);
 const dispenses=useRead<Row[]>(get,"orders/"+orderRef+"/dispenses",tick);
 const exceptions=useRead<Row[]>(get,"exceptions",tick);
 const stock=useRead<Row[]>(get,"stock",tick);
 const substitutions=useRead<Row[]>(get,"orders/"+orderRef+"/substitutions",tick);
 const orderNotes=useRead<Row[]>(get,"orders/"+orderRef+"/notes",tick);
 const orderQuestions=useRead<Row[]>(get,"orders/"+orderRef+"/questions",tick);
 const orderHolds=useRead<Row[]>(get,"orders/"+orderRef+"/holds",tick);
 const [care,setCare]=useState<""|"ask"|"hold">(""),[careMsg,setCareMsg]=useState(""),[careCode,setCareCode]=useState("OTHER"),[careErr,setCareErr]=useState(""),[careNotice,setCareNotice]=useState(""),[stopText,setStopText]=useState("");
 const intents=useRef<Record<string,string>>({}); const postCare=async(route:string,body:Record<string,unknown>)=>{const intent=route+" "+JSON.stringify(body);const key=intents.current[intent]??(intents.current[intent]=uuidV4());const r=await bff<Row>("pharmacy","POST",route,{body,idempotencyKey:key});if(r.ok||(r.status!==0&&r.status!==502&&r.status!==503&&r.status!==504))delete intents.current[intent];if(!r.ok){setCareErr(serverMessage(r.error,lang));return false;}setCareErr("");return true;};
 // The drawn drawers open here, on this prescription: give, second check, hand over, stop, hold, question. The order is never lost on the way.
 const [ask,setAsk]=useState<DrawerAsk|null>(null);
 // The interaction check of this prescription against the hospital's approved list (the same read as the dispense drawer).
 const [ix,setIx]=useState<InteractionScreen|null|"failed">(null);
 useEffect(()=>{let live=true;setIx(null);if(!UUID.test(orderRef))return;void medicationCall<InteractionScreen>("GET","interactionScreen/"+orderRef.toLowerCase()).then(r=>{if(live)setIx(r.ok?r.data:"failed");});return()=>{live=false;};},[orderRef,tick]);
 const order=queue?list(queue).find(r=>s(r.orderRef).toLowerCase()===orderRef):undefined;
 const mine=list(dispenses||[]),ids=new Set(mine.map(d=>s(d.dispenseId).toLowerCase()));
 // Payment and cover from M19 (pharmacy-cover read, m19:read). Refused or failed: the card says it is not connected.
 const [cover,setCover]=useState<Row|null>(null);
 // The prescription itself is asked about with its supplies: it is charged when it reaches the pharmacy, or when it is prepared if the hospital chose so.
 const coverKey=s(order?.patientRef).toLowerCase()+"|"+[orderRef.toLowerCase(),...[...ids].sort()].join(",");
 useEffect(()=>{let live=true;setCover(null);const [pt,ds]=coverKey.split("|");if(!UUID.test(pt))return;
  const q:Record<string,string>={patient:pt};const list2=ds?ds.split(",").filter(d=>UUID.test(d)).slice(0,20):[];
  void billingCall<Row>("GET","pharmacy-cover?"+new URLSearchParams([...Object.entries(q),...list2.map(d=>["dispense",d] as [string,string])]).toString()).then(r=>{if(live&&r.ok)setCover(r.data);});return()=>{live=false;};},[coverKey]);

 const ex=list(exceptions||[]).filter(e=>ids.has(s(e.dispenseId).toLowerCase()));
 const latest=mine[0];
 const patientRef=s(order?.patientRef)||null;
 const names=usePatientNames([patientRef]);
 const allergy=usePatientAllergyStatus(patientRef,lang);
 // The prescriber's order (M08) under the pharmacist's own sign-in: dose, route, frequency, duration, indication, prescriber and the recorded weight.
 // A refused read leaves the drawn "Not available yet" places untouched; nothing is inferred from the queue row.
 const [m08,setM08]=useState<Row|null|"failed">(null);
 // The pharmacy role's own M08 read (published PharmacyPrescriptionReads, medication:release:read), used when the full order detail is refused.
 const [rx,setRx]=useState<Row|null>(null);
 useEffect(()=>{let live=true;setRx(null);if(!UUID.test(orderRef))return;void medicationCall<Row>("GET","prescription/"+orderRef.toLowerCase()).then(r=>{if(live&&r.ok&&r.data&&typeof r.data==="object")setRx(r.data);});return()=>{live=false;};},[orderRef]);
 useEffect(()=>{let live=true;if(!UUID.test(orderRef)){setM08("failed");return;}void medicationCall<Row>("GET","detail/"+orderRef.toLowerCase()).then(r=>{if(live)setM08(r.ok&&r.data&&typeof r.data==="object"?r.data:"failed");});return()=>{live=false;};},[orderRef]);
 const staff=useStaffNames();
 // Age and sex from the same registry read that gives the patient names (date of birth or estimated age, administrative sex).
 const [demo,setDemo]=useState<Row|null>(null);
 useEffect(()=>{let live=true;setDemo(null);if(!patientRef||!UUID.test(patientRef))return;void fetch("/api/registry/proxy/read/"+patientRef.toLowerCase(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(async r=>{if(!live||!r.ok)return;const v=await r.json() as Row;if(v&&typeof v==="object")setDemo(v);}).catch(()=>{});return()=>{live=false;};},[patientRef]);
 const [doc,setDoc]=useState<DocId|null>(null);
 const labelDispense=useRead<Row>(get,doc==="label"&&dispenseIdOf(latest)?"dispenses/"+dispenseIdOf(latest):null,tick);
 // A doctor's stop reaches the pharmacy on the dispense (stopRequested) and as a STOP_REQUESTED exception.
 // Before the release it is on the order itself (orderStopId), and the pharmacist settles it in the stop drawer of this page.
 const orderStop=s(order?.orderStopId);
 const stopped=order?.stopRequested===true||UUID.test(orderStop)||mine.some(d=>d.stopRequested===true)||ex.some(e=>e.kind==="STOP_REQUESTED"&&e.status!=="RESOLVED");
 const holds=list(orderHolds||[]);const activeHold=holds.find(h=>s(h.status)==="ACTIVE");
 // A part supply waits for its rest: it stands again at the start, whatever happened to the last part.
 const lastStatus=s(order?.latestDispenseStatus??latest?.status),status=order?.waiting===true&&["HANDED_OVER","RECONCILED"].includes(lastStatus)?"":lastStatus;
 const day=facilityToday();
 const product=s(order?.productCode??latest?.productCode);
 const held=useMemo(()=>stock?stockForProduct(stock,product,day):{batches:[],totals:[]},[stock,product,day]);
 const fefo=held.batches.find(b=>usableBatch(b,day)&&Number(b.available)>0);
 const given=addDecimals(mine.filter(d=>["HANDED_OVER","RECONCILED"].includes(s(d.status))&&!s(d.givenInErrorAt)).map(d=>d.quantity));
 const ordered=s(order?.quantity),unit=s(order?.unit??latest?.unit);
 const remaining=ordered?addDecimals([ordered,"-"+given]):"—";
 const witness=mine.some(d=>d.witnessRequired===true);
 // The drawing's steps, from the state of the latest dispense the pharmacy service reports.
 const second=witness||["PREPARED","RELEASE_REQUESTED"].includes(status);
 const steps=[x.steps.prescribed,x.steps.checked,x.steps.reserved,...(second?[x.steps.second]:[]),x.steps.handed];
 const done=status==="HANDED_OVER"||status==="RECONCILED";
 const reached=!status||status==="RESERVATION_RELEASED"?1:status==="DENIED"?2:status==="AUTHORIZED"?steps.length-1:done?steps.length:3;
 const stage:keyof X["status"]=stopped&&!done?"stop":activeHold&&!done?"hold":!status||status==="RESERVATION_RELEASED"?"verify":status==="RESERVED"?"prepare":status==="AUTHORIZED"?"handover":done?"given":status==="DENIED"?"denied":status==="CONSUME_PENDING"?"unknown":"release";
 const stageTone:Tone=stage==="stop"||stage==="denied"||stage==="unknown"?"Urgent":stage==="handover"||stage==="given"?"Given":stage==="prepare"?"Normal":"Pending";
 const dispenseId=s(latest?.dispenseId),hasDispense=UUID.test(dispenseId);
 // The drawer is chosen by where the prescription stands (PharmacyDrawnPages useQueue): a stop first, then a hold, then the next step.
 // The fallback row serves a prescription that has left the queue: a question or a hold can still be recorded on it.
 const openDrawer=(kind:"act"|"ask"|"hold")=>()=>setAsk(a=>({n:(a?.n??0)+1,kind,order:orderRef,row:{orderRef,latestDispenseId:hasDispense?dispenseId:null,productCode:product,patientRef,holdId:activeHold?.holdId,holdReason:activeHold?.reason,holdStatus:activeHold?"ACTIVE":null}}));
 const act=order?openDrawer("act"):undefined;
 const primary:{icon:LucideIcon;label:string;go?:()=>void}=stage==="stop"?{icon:Hand,label:x.act.stop,go:act}
  :stage==="hold"?{icon:PauseCircle,label:x.removeHold,go:openDrawer("hold")}
  :stage==="handover"?{icon:Hand,label:x.act.handover,go:act}
  :stage==="release"?{icon:Users,label:x.act.check,go:act}
  :stage==="given"?{icon:Printer,label:x.act.label,go:()=>setDoc("label")}
  :stage==="denied"||stage==="unknown"?{icon:AlertTriangle,label:x.act.exception,go:act}
  :{icon:Pill,label:x.act.dispense,go:act};
 const back=<Link className={css.b} href={screenPath("M13-S01")}><ArrowLeft aria-hidden="true"/><span>{x.back}</span></Link>;
 if(queue===null||dispenses===null)return <div className={css.page} data-pharmacy-page="prescription" lang={lang}><h1>{x.rxTitle}</h1><div className={css.bar}>{back}</div><StateMessage kind="loading" message={x.loading} lang={lang}/></div>;
 if(queue===false&&dispenses===false)return <div className={css.page} data-pharmacy-page="prescription" lang={lang}><h1>{x.rxTitle}</h1><div className={css.bar}>{back}</div><Retry x={x} lang={lang} onRetry={retry}/></div>;
 const patientName=order?rowName(order,names,lang):"—";
 const medName=product?medicine(product):"—",medTo=medicineHref(product);
 const events:[string,string,ReactNode][]=[
  ...mine.map((d):[string,string,ReactNode]=>[s(d.reservedAt),at(d.reservedAt),<>{x.dispensed}: {stateWord(d.status)} · {medicine(d.productCode)} × {quantityWords(d.quantity,d.unit,lang)}{d.batchNo?" · "+s(d.batchNo):""}
   {/* A supply of any day opens here: its label, a return, or a mistake. */["HANDED_OVER","RECONCILED"].includes(s(d.status))&&<> <button type="button" className={css.b+" "+css.row} onClick={()=>setAsk(a=>({n:(a?.n??0)+1,kind:"given",row:{...order,...d,patientRef}}))}><FolderOpen aria-hidden="true"/><span>{lang==="fr"?"Ouvrir la remise":"Open the supply"}</span></button></>}</>]),
  ...ex.map((e):[string,string,ReactNode]=>[s(e.openedAt),at(e.openedAt),<>{x.exception}: {x.exKind[s(e.kind)]??s(e.kind)} · {stateWord(e.status)}</>]),
  ...list(substitutions||[]).map((v):[string,string,ReactNode]=>[s(v.requestedAt),at(v.requestedAt),<>{x.substitution}: {medicine(v.substituteProductCode??v.productCode)} · {stateWord(v.status)}</>]),
  ...list(orderNotes||[]).map((n):[string,string,ReactNode]=>[s(n.recordedAt),at(n.recordedAt),<>{x.noteWord}: {s(n.note)}</>]),
  ...list(orderQuestions||[]).map((q):[string,string,ReactNode]=>[s(q.askedAt),at(q.askedAt),<>{x.askTitle}: {s(q.message)}{s(q.replyText)?<> · {x.questionReply} {s(q.replyText)}</>:null}</>]),
  ...holds.map((h):[string,string,ReactNode]=>[s(h.heldAt),at(h.heldAt),<>{x.onHoldNote} {s(h.reason)} · {stateWord(h.status)}</>]),
 ];
 events.sort((a,b)=>a[0].localeCompare(b[0]));
 const priorityWord=x.priority[s(order?.priority).toUpperCase()]??s(order?.priority);
 const m8=m08&&m08!=="failed"?m08:null;
 const doseText=qtyText(m8?.dose)||s(rx?.dose),routeText=routeWords(s((m8?.route as Row|undefined)?.code)||s(rx?.route),lang),freqText=codeText(m8?.frequency)||s(rx?.frequency),durationText=qtyText(m8?.duration)||s(rx?.duration);
 const weightText=qtyText(m8?.weight)||s(rx?.weight);
 const prescriberId=s(m8?.prescriberId)||s(rx?.prescriberId);const prescriberText=prescriberId?staffName(staff,prescriberId,lang):"";
 const versions=list(m8?.versions);
 const authorizedRow=[...versions].filter(v=>s(v.status)==="AUTHORIZED").sort((a,b)=>Number(b.version||0)-Number(a.version||0))[0];
 const prescribedText=s((m8?.fhir as Row|undefined)?.authoredOn)||s(authorizedRow?.recordedAt)||s(rx?.prescribedAt);
 const authorizedText=s(authorizedRow?.recordedAt)||s(rx?.authorizedAt);
 const indicationDiagnosisId=s(m8?.indicationDiagnosisId);const indicationText=s(m8?.indicationText)||s(rx?.indication)||(indicationDiagnosisId?indicationDiagnosisId.slice(0,8).toUpperCase():"");
 const demoSex=s(demo?.administrativeSex);
 const demoAge=(()=>{const dob=s(demo?.dateOfBirth);if(/^\d{4}-\d{2}-\d{2}/.test(dob)){const born=Date.parse(dob),now=Date.parse(day);if(!Number.isNaN(born)&&!Number.isNaN(now))return String(Math.floor((now-born)/31557600000));}return demo?.estimatedAgeYears!=null?String(demo.estimatedAgeYears):"";})();
 const ageSexText=[demoAge?demoAge:(demo?(demoSex==="male"?x.male:demoSex==="female"?x.female:""):""),demoAge&&demoSex?demoSex==="male"?x.male:demoSex==="female"?x.female:"":""].filter(Boolean).join(" · ");
 const rxItems=product?[{medicine:medName,dose:doseText,route:routeText,frequency:freqText,duration:durationText,quantity:ordered?ordered+" "+unit:""}]:[];
 const notYet=(k:string)=><NotYet key={k} x={x}/>;
 return <div className={css.page} data-pharmacy-page="prescription" lang={lang}>
  <h1>{x.rxTitle}</h1>
  <div className={css.bar}>{back}{order&&<span><Tag tone={isUrgent(order.priority)?"Urgent":"Given"}>{priorityWord||"—"}</Tag><Tag tone={stageTone}>{x.status[stage]}</Tag></span>}</div>
  {[queue,dispenses,exceptions,stock,substitutions].some(r=>r===false)&&<Retry x={x} lang={lang} onRetry={retry}/>}
  {!order&&queue!==false&&<Note tone="n" icon={Info}>{x.notFound}</Note>}
  {stopped&&!done&&<Note tone="r" icon={Hand}><b>{x.stopNote}</b></Note>}
  <ol className={css.steps} aria-label={x.rxTitle}>{steps.map((step,i)=><li key={step} className={i<reached?css.on:undefined}>{i<reached?<CircleCheck aria-hidden="true"/>:<Circle aria-hidden="true"/>} {step}</li>)}</ol>
  <div className={css.bar}>
   <Btn x={x} primary icon={primary.icon} label={primary.label} onClick={primary.go} off={!primary.go}/>
   {!done&&<>
    <Btn x={x} icon={CircleDashed} label={x.act.part} onClick={act} off={!act||stage!=="verify"&&stage!=="prepare"}/>
    <Btn x={x} icon={Replace} label={x.act.subst} href={screenPath("M13-S02")+"?view="+SUBSTITUTION_VIEW} onGo={()=>{if(order)stashOrder(order);}} off={!order||stage==="stop"}/>
    <Btn x={x} icon={PauseCircle} label={activeHold?x.unhold:x.act.hold} onClick={openDrawer("hold")} off={stage==="hold"}/>
    {["AUTHORIZED","PREPARED","RELEASE_REQUESTED"].includes(status)&&<Btn x={x} icon={Undo2} label={x.act.release} onClick={act} off={!act}/>}
   </>}
   <Btn x={x} icon={MessageCircleQuestion} label={x.act.ask} onClick={openDrawer("ask")}/>
   {!done&&<Btn x={x} icon={Printer} label={x.act.labelPreview} onClick={()=>setDoc("label")}/>}
   <Btn x={x} icon={FileText} label={x.act.slip} onClick={()=>setDoc("slip")}/>
   <Btn x={x} icon={Printer} label={x.act.sheet} onClick={()=>setDoc("rxsheet")}/>
  </div>
  {careNotice&&<p role="status">{careNotice}</p>}
  {activeHold&&<Note tone="n" icon={PauseCircle}><b>{x.onHoldNote}</b> {s(activeHold.reason)}</Note>}
  {care==="ask"&&<div className={css.bar}>
   <label className={css.g}>{x.reasonLbl}<select className={css.q} aria-label={x.reasonLbl} value={careCode} onChange={e=>setCareCode(e.target.value)}>{[["ALLERGY","Allergy","Allergie"],["INTERACTION","Interaction","Interaction"],["DOSE","Dose","Dose"],["QUANTITY","Quantity","Quantité"],["OTHER","Other","Autre"]].map(([v,en,fr])=><option key={v} value={v}>{lang==="fr"?fr:en}</option>)}</select></label>
   <label className={css.g}>{x.messageLbl}<textarea className={css.q} rows={2} style={{minWidth:280}} aria-label={x.messageLbl} value={careMsg} onChange={e=>{setCareMsg(e.target.value);setCareErr("");}}/></label>
   <Btn x={x} primary icon={MessageCircleQuestion} label={x.send} onClick={()=>void (async()=>{if(careMsg.trim().length<3||careMsg.length>1000)return setCareErr(x.messageLbl);if(await postCare("orders/"+orderRef+"/questions",{reasonCode:careCode,message:careMsg.trim(),dispenseId:hasDispense?dispenseId:null})){setCareNotice(x.questionSent);setCare("");setCareMsg("");retry();}})()}/>
  </div>}
  {care==="hold"&&<div className={css.bar}>
   <label className={css.g}>{x.reasonLbl}<textarea className={css.q} rows={2} style={{minWidth:280}} aria-label={x.reasonLbl} value={careMsg} onChange={e=>{setCareMsg(e.target.value);setCareErr("");}}/></label>
   <Btn x={x} primary icon={PauseCircle} label={activeHold?x.unhold:x.act.hold} onClick={()=>void (async()=>{if(!activeHold&&careMsg.trim().length<3)return setCareErr(x.reasonLbl);if(activeHold&&careMsg.trim().length>0&&careMsg.trim().length<3)return setCareErr(x.reasonLbl);const ok=activeHold?await postCare("holds/"+s(activeHold.holdId).toLowerCase()+"/release",{reason:careMsg.trim()}):await postCare("orders/"+orderRef+"/holds",{reason:careMsg.trim(),dispenseId:hasDispense?dispenseId:null});if(ok){setCareNotice(activeHold?x.holdReleased:x.holdPlaced);setCare("");setCareMsg("");retry();}})()}/>
  </div>}
  {careErr&&<p className={css.g} role="alert">{careErr}</p>}
  <Two a={<Card title={x.patient}><Kv items={[[x.name,patientName],[x.number,patientRef?shownPatientNumber(patientRef):notYet("n")],[x.ageSex,ageSexText||notYet("a")],[x.weight,weightText||notYet("w")],
    [x.allergies,allergy.status==="present"?allergy.summary:allergy.status==="none"?x.noAllergy:allergyGapWords(allergy.why,lang)]]}/></Card>}
   b={<Card title={x.rx}><Kv items={[[x.rxNumber,order?.orderVersion!=null?x.version+" "+s(order.orderVersion):"—"],[x.prescriber,prescriberText||notYet("p")],[x.typePriority,priorityWord||"—"],
    [x.prescribed,prescribedText?at(prescribedText):notYet("d")],[x.authorized,authorizedText?at(authorizedText):notYet("u")],[x.validUntil,notYet("v")],[x.indication,indicationText||notYet("i")]]}/></Card>}/>
  <Card title={x.medicines}>
   <Table caption={x.medicines} head={x.cols} none={x.none} rows={product?[[
    medTo?<Link key="m" className={css.med} href={medTo}>{medName}</Link>:<b key="m">{medName}</b>,doseText||notYet("1"),routeText||notYet("2"),freqText||notYet("3"),durationText||notYet("4"),
    ordered?quantityWords(ordered,unit,lang):"—",given,remaining,stock===false?"—":held.totals.length?held.totals.map(t=>quantityWords(t.available,t.unit,lang)).join(", "):"0",
    fefo?<>{s(fefo.batchNo)}<span className={css.small}>{x.exp} {showDay(fefo.expiryDate)}</span></>:"—"]]:[]}/>
   {!m8&&!rx&&<p className={css.g+" "+css.note}>{x.sigGap} <NotYet x={x}/></p>}
  </Card>
  <Two a={<Card title={x.safety}>
    {allergy.status==="present"?<Note tone="r" icon={AlertTriangle}><b>{x.allergyFound}</b> {allergy.summary}</Note>
     :allergy.status==="none"?<Note tone="k" icon={CircleCheck}><b>{x.allergyNone}</b></Note>:<Note tone="r" icon={AlertTriangle}><b>{allergyGapWords(allergy.why,lang)}</b></Note>}
    {ix===null?<Note tone="n" icon={Info}>{x.ixReading}</Note>:ix==="failed"?<Note tone="r" icon={AlertTriangle}>{x.ixFailed}</Note>:ix.status==="NOT_CONFIGURED"?<Note tone="n" icon={Info}>{x.ixOff}</Note>
     :ix.findings.length?ix.findings.map((f,i)=><Note key={i} tone="r" icon={AlertTriangle}><b>{medName} + {f.with.map(w=>w.medication).join(", ")}</b>: {x.severity[s(f.severity)]??stateLabel(f.severity,lang)}.</Note>):<Note tone="k" icon={CircleCheck}><b>{x.ixClear}</b></Note>}
    {ix&&ix!=="failed"&&ix.contentVersion!=null&&<p className={css.g}>{x.ixList} {ix.contentVersion}.</p>}
    <Note tone="n" icon={Info}>{x.dose} <NotYet x={x}/></Note>
    {witness&&<Note tone="r" icon={Users}>{x.independent}</Note>}
   </Card>}
   b={<Card title={x.pay}><Kv items={[[x.insurance,cover?(cover.coverage&&typeof cover.coverage==="object"?(x.coverKind[s((cover.coverage as Row).kind)]??s((cover.coverage as Row).kind))+" · "+s((cover.coverage as Row).basisRef):x.noCover):notYet("i")],
     [x.payment,cover&&s(cover.paymentState)?(x.payState[s(cover.paymentState)]??s(cover.paymentState)):notYet("p")],[x.amount,cover&&typeof cover.amountMinor==="number"?showMoney(cover.amountMinor,s(cover.currency)):notYet("a")]]}/>
    {!cover&&<p className={css.g+" "+css.note}>{x.payGap} <NotYet x={x}/></p>}</Card>}/>
  <Card title={x.timeline}>{events.length?events.map(([k,when,what],i)=><div key={k+i} className={css.line}><span>{what}</span><span className={css.g}>{when}</span></div>)
   :<p className={css.g}>{x.noEvents}</p>}
   <NoteSaveForm orderRef={orderRef} lang={lang} x={x} onSaved={()=>{setCareNotice(x.noteWord+" · "+x.send);retry();}}/></Card>
  <p className={css.g+" "+css.foot}>{x.doctorOnly}</p>
  {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{dispense:labelDispense&&typeof labelDispense==="object"?labelDispense:(labelDispense===null?null:(latest??null)),dispenses:mine,stock:Array.isArray(stock)?stock:[],med:medicine,person:v=>names(v),today:day,rx:{orderRef,patientLine:[patientName,ageSexText,patientRef?shownPatientNumber(patientRef):""].filter(Boolean).join(" · "),prescriber:prescriberText,allergy:allergy.status==="present"?allergy.summary:allergy.status==="none"?x.noAllergy:allergyGapWords(allergy.why,lang),items:rxItems}}}/>}
  {ask&&<Suspense fallback={null}><PharmacyDrawers ask={ask} onChanged={retry}/></Suspense>}
 </div>;
}

// ---------------- Drug detail ----------------
type Entry=Row&{id?:string;productCode?:string;productDisplayEn?:string;productDisplayFr?:string;formulation?:string;status?:string;versionNo?:number};
/** One medicine: formulary entry, stock by batch, movements and doses given. */
export function DrugDetailPage({medicine:ref,lang,get,stateWord,records=true}:{medicine:string;/** May register batches and record movements; the service decides again. */records?:boolean;lang:Lang;get:PharmacyGet;stateWord:(status:unknown)=>string}){
 const x=PHARMACY_DETAIL_TEXT[lang];const profile=useFacilityProfile();const staff=useStaffNames();
 const [tick,setTick]=useState(0);const retry=()=>setTick(n=>n+1);
 const [entry,setEntry]=useState<Entry|null|false>(null);
 // The formulary entry under the reader's own sign-in, as the medicine record page reads it.
 const readEntry=useCallback(async(signal:AbortSignal):Promise<Entry|false>=>{
  if(!UUID.test(ref))return false;
  try{const r=await fetch("/api/content/proxy/formulary/"+ref.toLowerCase(),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal});
   if(!r.ok)return false;const v=await r.json() as Entry;return v&&typeof v==="object"?v:false;}catch{return false;}
 },[ref]);
 useEffect(()=>{const c=new AbortController();setEntry(null);void readEntry(c.signal).then(v=>{if(!c.signal.aborted)setEntry(v);});return()=>c.abort();},[readEntry,tick]);
 // The medicine's class from the terminology concept (the same read as the medicine record page), and whether the hospital's controlled-medicine rules list it.
 const [concept,setConcept]=useState<Row|null>(null);
 const entryVersion=s((entry as Entry|null)?.productVersionId).toLowerCase(),entryCode=s((entry as Entry|null)?.productCode);
 useEffect(()=>{let live=true;setConcept(null);if(!/^[a-f0-9-]{36}$/.test(entryVersion)||!/^[A-Za-z0-9._-]{1,64}$/.test(entryCode)||entryCode.includes(".."))return;
  void fetch("/api/content/proxy/code-system-versions/"+entryVersion+"/concepts/"+encodeURIComponent(entryCode),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).then(async r=>{if(!live||!r.ok)return;const v=await r.json() as Row;if(v&&typeof v==="object")setConcept(v);}).catch(()=>{});
  return()=>{live=false;};},[entryVersion,entryCode,tick]);
 const controlCfg=useRead<Row[]>(get,"config/PRODUCT_CONTROL",tick);
 const tabParam=useSearchParams()?.get("tab");
 const [medTab,setMedTab]=useState<MedTab>(()=>MED_TABS.some(t=>t[0]===tabParam)?tabParam as MedTab:"over");
 const [doc,setDoc]=useState<DocId|null>(null);
 const stock=useRead<Row[]>(get,"stock",tick),moves=useRead<Row[]>(get,"movements",tick),given=useRead<Row[]>(get,"dispenses",tick);
 const refCode=(s((entry as Entry|null)?.productCode)||(UUID.test(ref)?"":ref)).toUpperCase();
 // Hospital-approved reference and relations (pharmacy medicine reference store, approved by a second person).
 const medRef=useRead<Row>(get,/^[A-Z0-9_.-]{1,80}$/.test(refCode)?"medicines/"+refCode+"/reference":null,tick);
 // The selling price in force, as on the Drug Information list; only for a job that may read prices.
 const mayPrice=useMayRead("medicinePrices"),[prices,setPrices]=useState<MedicinePrice[]>([]);
 useEffect(()=>{if(!mayPrice)return;let live=true;void billingCall<MedicinePrice[]>("GET","medicine-prices").then(r=>{if(live&&r.ok&&Array.isArray(r.data))setPrices(r.data);});return()=>{live=false;};},[mayPrice,tick]);
 const priceCodes=new Set([ref.toUpperCase(),refCode,s((entry as Entry|null)?.id).toUpperCase()].filter(Boolean)),price=prices.find(p=>priceCodes.has(s(p.productCode).toUpperCase()));
 const day=facilityToday();
 const held=useMemo(()=>stock?stockForProduct(list(stock).map(b=>isBatchOf(b,ref)?{...b,productCode:ref}:b),ref,day):{batches:[],totals:[]},[stock,ref,day]);
 const batchIds=new Set(held.batches.map(b=>s(b.batchId)));
 const same=(v:unknown)=>s(v).toUpperCase()===ref.toUpperCase();
 const mv=list(moves||[]).filter(m=>same(m.productCode)||batchIds.has(s(m.batchId)));
 const out=list(given||[]).filter(d=>same(d.productCode)).slice(0,8);
 const names=usePatientNames(out.map(d=>s(d.patientRef)));
 const e=entry||null;
 const refObj=medRef&&typeof medRef==="object"?medRef as Row:null,refRow=refObj?.reference&&typeof refObj.reference==="object"?refObj.reference as Row:null;
 const refText=(v:unknown,k:string)=>Array.isArray(v)?(v.length?v.map(String).join(", "):notYet(k)):s(v)||notYet(k);
 const pairs=list(refObj?.pairs).filter(p=>s(p.status)==="ACTIVE"),subs=list(refObj?.substitutes).filter(p=>s(p.status)==="ACTIVE");
 const medNames=useMedicineNames(lang);const medName=(c:unknown)=>medNames(c);
 const refChoices=[...new Set(list(stock||[]).map(r=>s(r.productCode).toUpperCase()).filter(Boolean))].map(c=>({code:c,name:medName(c)}));
 const name=(lang==="fr"?s(e?.productDisplayFr)||s(e?.productDisplayEn):s(e?.productDisplayEn)||s(e?.productDisplayFr))||s(e?.productCode)||medNames(ref);
 const reservedTotal=addDecimals(held.batches.filter(b=>usableBatch(b,day)).map(b=>b.reserved));
 const available=held.totals.length?held.totals.map(t=>quantityWords(t.available,t.unit,lang)).join(", "):"0";
 const any=held.totals.some(t=>Number(t.available)>0);
 const stockKnown=stock!==null&&stock!==false;
 const batchWord=(b:Row)=>s(b.status)==="ACTIVE"&&!usableBatch(b,day)?x.batchState.expired:x.batchState[s(b.status)]??s(b.status);
 // COLOURS.md: an expired batch or an empty shelf is amber (needs attention); red stays for a recall or another stop.
 const batchTone=(b:Row):Tone=>s(b.status)==="ACTIVE"?(usableBatch(b,day)&&Number(b.available)>0?"Given":"Pending"):s(b.status)==="QUARANTINED"?"Pending":"Urgent";
 const stockScreen=screenPath("M13-S06");
 // Receive delivery, Adjust stock and Register batch open their own forms here, with this medicine's batches only.
 const [ask,setAsk]=useState<DrawerAsk|null>(null);
 const openStock=(kind:"receive"|"adjust"|"register")=>()=>setAsk(a=>({n:(a?.n??0)+1,kind,codes:[...new Set([ref,s(e?.productCode),s(e?.id),...held.batches.map(b=>s(b.productCode))].filter(Boolean))]}));
 // The suppliers of these batches (goods-received lines; the server gives them to the people allowed to read costs, others see a dash).
 const batchNumbers=[...new Set(held.batches.map(b=>s(b.batchNo)).filter(Boolean))];
 const supplierNames=[...new Set(useBatchCosts(batchNumbers,s(e?.productCode)||(UUID.test(ref)?"":ref)).map(c=>s(c.supplierRef)).filter(Boolean))];
 const [ixVersion,setIxVersion]=useState<number|null|undefined>(undefined);
 useEffect(()=>{let live=true;void medicationCall<{contentVersion:number|null}>("GET","interactionList").then(r=>{if(live)setIxVersion(r.ok?r.data.contentVersion:undefined);});return()=>{live=false;};},[tick]);
 const groupText=list(concept?.ancestors).map(a=>s(lang==="fr"?a.displayFr||a.displayEn:a.displayEn||a.displayFr)).filter(Boolean).reverse().join(" › ");
 const restrictions=Array.isArray(e?.restrictions)?e.restrictions.map(v=>s(v)).filter(Boolean):[];
 const cautionText=restrictions.join(", ");
 const controlRow=list(controlCfg||[]).find(r=>s(r.configKey)===s(e?.id).toUpperCase()&&s(r.status)==="ACTIVE")??list(controlCfg||[]).find(r=>s(r.configKey)===s(e?.productCode)&&s(r.status)==="ACTIVE");
 const controlBody=(()=>{if(!controlRow)return undefined;try{return (typeof controlRow.body==="string"?JSON.parse(controlRow.body):controlRow.body) as Row;}catch{return undefined;}})();
 const controlledText=controlRow?(controlBody?.controlled===true?x.controlledYes:x.controlledNo):"";
 const notYet=(k:string)=><NotYet key={k} x={x}/>;
 return <div className={css.page} data-pharmacy-page="medicine" lang={lang}>
  <h1>{x.drugTitle}</h1>
  <div className={css.bar}><Link className={css.b} href={screenPath("M30-S02")}><ArrowLeft aria-hidden="true"/><span>{x.backDrug}</span></Link>{entry!==null&&<b className="name360">{name}</b>}
   {stockKnown&&<span><Tag tone={any?"Given":"Urgent"}>{any?x.inStock:x.outOfStock}</Tag></span>}</div>
  {[stock,moves,given].some(r=>r===false)&&<Retry x={x} lang={lang} onRetry={retry}/>}
  {entry===false&&UUID.test(ref)&&<Note tone="n" icon={Info}>{x.notInFormulary}</Note>}
  <div className={css.bar}>
   {records&&<><Btn x={x} primary icon={Truck} label={x.receive} onClick={openStock("receive")}/>
   <Btn x={x} icon={SlidersHorizontal} label={x.adjust} onClick={openStock("adjust")}/>
   <Btn x={x} icon={Plus} label={x.register} onClick={openStock("register")}/></>}
   <Btn x={x} icon={ShoppingCart} label={x.request} onClick={()=>setAsk(a=>({n:(a?.n??0)+1,kind:"request",code:s(e?.productCode)||ref}))}/>
   <Btn x={x} icon={Printer} label={x.drugSheet} onClick={()=>setDoc("drugsheet")}/>
  </div>
  {!records&&<p className={css.g}>{lang==="fr"?"Le pharmacien et le préparateur en pharmacie réceptionnent les livraisons et ajustent le stock.":"The pharmacist and the pharmacy technician receive deliveries and adjust the stock."}</p>}
  <TabBar360<MedTab> lang={lang} label={["Medicine","Médicament"]} active={medTab} onChange={setMedTab} tabs={MED_TABS}/>
  {medTab==="over"&&<>
  <Two a={<Card title={x.medicineCard}><Kv items={[
    [x.generic,entry===null?x.loading:name],[x.brand,refText(refRow?.brandNames,"b")],[x.form,e?.formulation?sellingUnitLabel(s(e.formulation),lang):"—"],[x.strength,refText(refRow?.strength,"s")],
    [x.code,s(e?.productCode)||(UUID.test(ref)?"—":ref)],[x.group,groupText||notYet("g")],
    [x.formulary,e?(s(e.status)==="APPROVED"?x.approved:stateWord(e.status))+(e.versionNo!=null?", "+x.version+" "+s(e.versionNo):""):"—"],
    [x.controlled,controlledText||(Array.isArray(controlCfg)?(lang==="fr"?"Non classé (Information sur les médicaments, Classer)":"Not classified (Drug Information, Classify)"):"")||(typeof refObj?.controlled==="boolean"?(refObj.controlled?x.yesWord:x.noWord):notYet("c"))],[x.price,price?showMoney(price.amountMinor,price.currency):notYet("p")]]}/></Card>}
   b={<><Card title={x.stock}><Kv items={[[x.available,stockKnown?available:"—"],[x.reserved,stockKnown?reservedTotal:"—"],[x.reorder,refText(refRow?.reorderLevel,"r")],[x.state,stockKnown?(any?x.inStock:x.outOfStock):"—"],
     [x.batchCount,stockKnown?String(batchIds.size):"—"],[x.suppliers,supplierNames.join(", ")||"—"]]}/></Card>
    <Card title={x.dosing}><Kv items={[[x.usual,refText(refRow?.usualAdultDose,"u")],[x.caution,s(refRow?.caution)||cautionText||notYet("c")]]}/>{!refRow&&<p className={css.g+" "+css.note}>{x.dosingGap}</p>}{refRow&&<p className={css.g+" "+css.note}>{x.refSource} {s(refRow.source)}</p>}</Card></>}/>
  </>}
  {medTab==="batches"&&<>
  <Card title={x.batches}><Table caption={x.batches} head={x.batchCols} none={stock===null?x.loading:x.none} rows={held.batches.map(b=>[s(b.batchNo)||"—",showDay(b.expiryDate,profile.values.dateFormat)||"—",s(b.locationCode)||"—",
   b.available==null?"—":quantityWords(b.available,b.unit,lang),<Tag key="t" tone={batchTone(b)}>{batchWord(b)}</Tag>,<Link key="o" className={css.b+" "+css.row} href={batchHref(b.batchId)??stockScreen}><FolderOpen aria-hidden="true"/><span>{x.openBatch}</span></Link>])}/></Card>
  </>}
  {medTab==="where"&&<>
  <Card title={x.where}><Table caption={x.where} head={x.whereCols} none={stock===null?x.loading:x.none} rows={held.batches.map(b=>[s(b.locationCode)||"—",s(b.batchNo)||"—",b.available==null?"—":quantityWords(b.available,b.unit,lang),s(b.reserved)||"0",<Tag key="t" tone={batchTone(b)}>{batchWord(b)}</Tag>])}/></Card>
  </>}
  {(medTab==="sup"||medTab==="buy"||medTab==="price")&&<MedicineSupplyPanel lang={lang} tab={medTab} batchIds={[...batchIds]} moves={moves||[]} batchNos={[...new Set(held.batches.map(b=>s(b.batchNo)).filter(Boolean))]} productCode={s(e?.productCode)||(UUID.test(ref)?"":ref)} onHand={addDecimals(held.batches.map(b=>b.onHand))||""}/>}
  {medTab==="moves"&&<>
  <Card title={x.movements}><Table caption={x.movements} head={x.moveCols} none={moves===null?x.loading:x.none} rows={mv.map(m=>[at(m.proposedAt,"date"),
   <>{x.moveType[s(m.movementType)]??s(m.movementType)}{s(m.status)&&s(m.status)!=="APPROVED"?" ("+(x.moveState[s(m.status)]??s(m.status))+")":""}</>,s(m.batchNo)||"—",s(m.quantity)||"—",s(m.sourceRef)||stateLabel(m.reasonCode,lang)])}/></Card>
  </>}
  {medTab==="disp"&&<>
  <Card title={x.recent}><Table caption={x.recent} head={x.recentCols} none={given===null?x.loading:x.none} rows={out.map(d=>[at(d.handedOverAt??d.reservedAt),prescriptionHref(d.orderRef)?<Link key="p" className={css.med} href={prescriptionHref(d.orderRef)??"#"}>{names(d.patientRef)}</Link>:names(d.patientRef),quantityWords(d.quantity,d.unit,lang),s(d.handedOverBy)?staffName(staff,s(d.handedOverBy),lang):"—",
   <Tag key="s" tone={["HANDED_OVER","RECONCILED"].includes(s(d.status))?"Given":["DENIED","CONSUME_PENDING"].includes(s(d.status))?"Urgent":"Pending"}>{stateWord(d.status)}</Tag>])}/></Card>
  </>}
  {medTab==="safety"&&<>
  <Two a={<Card title={x.interactions}>{ixVersion!==undefined&&<p className={css.g}>{x.ixList} {ixVersion??x.ixNone}</p>}{pairs.length?<Table caption={x.interactions} head={x.pairCols} none={x.none} rows={pairs.map(p=>[medName(p.otherCode),<Tag key="s" tone={s(p.severity)==="MAJOR"?"Urgent":"Pending"}>{x.severity[s(p.severity)]??s(p.severity)}</Tag>,s(p.action)||"—",s(p.advice)||"—"])}/>:<p className={css.g}>{x.interactionsGap}</p>}<div className={css.bar+" "+css.note}><Link className={css.b} href={interactionListHref()}><ShieldAlert aria-hidden="true"/><span>{x.openIx}</span></Link></div></Card>}
   b={<Card title={x.substitutes}>{subs.length?<Table caption={x.substitutes} head={x.subCols} none={x.none} rows={subs.map(p=>[medName(p.otherCode),p.inStock===true?<Tag key="i" tone="Given">{x.inStock}</Tag>:<Tag key="i" tone="Pending">{x.outOfStock}</Tag>,s(p.advice)||"—"])}/>:<p className={css.g}>{x.substitutesGap}</p>}</Card>}/>
  <MedicineReferenceForms lang={lang} productCode={refCode} data={refObj} names={medName} choices={refChoices} onDone={()=>setTick(n=>n+1)}/>
  <Card title={x.documents}><div className={css.bar}>{x.docs.map((docLabel,i)=><Btn key={docLabel} x={x} icon={FileText} label={docLabel} onClick={()=>setDoc((["restock","expiry","moves","controlled"] as DocId[])[i])}/>)}</div></Card>
  </>}
  {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{stock:Array.isArray(stock)?stock:[],moves:Array.isArray(moves)?moves:[],dispenses:Array.isArray(given)?given:[],med:v=>{const c=s(v);return c.toUpperCase()===ref.toUpperCase()?name:(UUID.test(c)?"—":c);},person:v=>names(v),today:day,drug:{code:ref,name,formulation:e?.formulation?sellingUnitLabel(s(e.formulation),lang):"",route:s(e?.route),permittedUse:s(e?.permittedUse),caution:cautionText}}}/>}
  {ask&&<Suspense fallback={null}><PharmacyDrawers ask={ask} onChanged={retry}/></Suspense>}
 </div>;
}

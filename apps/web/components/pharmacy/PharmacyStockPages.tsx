"use client";
/**
 * The stock pages added to the owner's pharmacy drawing (5-pharmacy.html, 13 December 2026, approved): the expiry list, one batch's
 * expiry page, out of stock, the stock count and the interaction list, copied block for block with the same drawn rules as the
 * prescription and drug pages (drawn/pharmacy-drawn-overrides.module.css).
 * Every figure is a real read under the pharmacist's own sign-in: the pharmacy service's stock, batch, movements and queue, and the
 * medication service's list of interaction-list versions. What no service gives yet keeps its drawn place and says "Not available yet":
 * prices and value at risk, supplier, return to supplier, use-first marks, the dispensing of one batch, pharmacy stock counts, and the
 * pairs inside the approved interaction list. The drawing's sample pairs, prices and counts are never shown: they are not clinical data.
 */
import {PAIR_CHANGES,pairChanges,waitingPairs} from "../../lib/facility-configuration/medicine-settings";
import {BatchSupplyTabs,TabBar360} from "./drawn/Pharmacy360";
import type {DrawerAsk} from "./drawn/RxDrawers";
import {SUBSTITUTION_VIEW} from "./drawn/route";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import Link from "next/link";
import {lazy,Suspense,useEffect,useId,useMemo,useRef,useState,type ReactNode} from "react";
import {AlertTriangle,ArrowLeft,ArrowLeftRight,ArrowUpCircle,Coins,FileText,LayoutDashboard,MapPin,Pill,Send,Settings,SlidersHorizontal,X,CalendarClock,ChevronLeft,ChevronRight,ClipboardCheck,ClipboardPlus,Clock,EyeOff,FolderOpen,Info,List,Lock,MessageSquareWarning,Plus,Printer,Replace,ShoppingCart,Tag as TagIcon,Trash2,Truck,Users} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile,facilityToday} from "../../lib/facility-profile";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {rowName} from "../../lib/pharmacy/patient-name.mjs";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {COUNT_REASON_FALLBACK} from "../../lib/pharmacy/settings";
import {medicationCall} from "../../lib/medication/client";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {useSecondPerson} from "./use-second-person";
import {addDecimals,showDay,usableBatch} from "../record-detail/medicine-links.mjs";
import {useExpiryWarningDays} from "../../lib/pharmacy/expiry-warning";
import {bff} from "../../lib/clinical-bff";
import {isBatchOf,medicineKey} from "../../lib/pharmacy/medicine-codes.mjs";
import {getCatalogue,type CatalogueEntry} from "../../lib/stock-requests/api";
import {readBatchCost,showMoney,type BatchCost} from "../../lib/pharmacy/batch-cost";
import {uuidV4} from "../../lib/uuid";
import {DocPreview} from "./drawn/prints";
import {NotConnected} from "./drawn/NotConnected";
import {codesOf,refusalWords} from "./drawn/dispense";
import {FirstDayLink} from "../facility-configuration/FirstDayLink";
import {countScope,type DocId} from "./drawn/prints-data";
import {StateMessage} from "../dashboards/kit";
import {stashOrder} from "./task-context";
import {quantityWords} from "../../lib/pharmacy/quantity-words.mjs";
import {neverReceived,stockValue,type Entry,type MedicinePrice,type NeverReceived} from "../../lib/pharmacy/medicine-list";
import {call as billingCall} from "../../lib/billing-and-cashier/client";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {askClearNumber} from "../../lib/clear-number";
import {batchHref,medicineHref,prescriptionHref,stockViewHref} from "./detail-links";
import {Btn,Card,Kv,Note,NotYet,PHARMACY_DETAIL_TEXT,Retry,Table,Tag,Two,useRead,type PharmacyGet,type Tone} from "./PharmacyDetailPages";
import {css} from "./drawn/dw-classes";

const PharmacyDrawers=lazy(()=>import("./drawn/RxDrawers"));
type Lang="en"|"fr";
type Row=Record<string,unknown>;
const s=(v:unknown)=>v===null||v===undefined?"":String(v);
const list=(v:unknown):Row[]=>Array.isArray(v)?v.filter(r=>r&&typeof r==="object") as Row[]:[];
const at=(v:unknown,part?:"date"|"time")=>{const t=s(v);if(!t)return "—";try{return showTime(t,part?{part}:{});}catch{return t;}};

export const PHARMACY_STOCK_TEXT={
 en:{expiryTitle:"Expiry",batchTitle:"Batch detail",outTitle:"Out of stock",stockTitle:"Stock & Expiry",countTitle:"Stock count",ixTitle:"Interaction list",
  backStock:"Back to Stock & Expiry",backExpiry:"Back to the expiry list",backRelease:"Back to Drug Interactions",
  countChips:["All","Counting","Needs reasons","Waiting approval","Approved","Rejected"],countFilters:"Count states",
  printExpiry:"Print expiry report",expiryList:"Expiry list",stockCount:"Stock count",outOfStock:"Out of stock",needsAttention:"Needs attention",
  tabs:{expired:"Expired",d30:"30 days",d60:"60 days",d90:"90 days",all:"All"},
  valueAtRisk:"Value at risk:",unitsIn:"in",batchesWord:"batches",batchWord:"batch",unpricedNote:(n:number)=>n===1?"1 batch has no price in its unit.":n+" batches have no price in their unit.",atPrice:"at the selling price",
  search:"Search this list",searchPlaceholder:"Search this list...",
  expiryCols:["Medicine","Batch","Expires","Days left","Quantity","Location","Value",""],open:"Open",expired:"Expired",
  page:(a:number,b:number,c:number,d:number)=>`Page ${a} of ${b} · ${c} of ${d}`,previous:"Previous",next:"Next",nothing:"Nothing matches.",
  expiredNote:"Expired. Do not give. Write off or return it.",daysLeftNote:(n:number)=>`${n} days left. Use this batch first or return it.`,
  otherPerson:"You did the first step yourself. Another authorised person must do this one.",holdBatch:"Quarantine or recall",manageBatch:"Manage batch",holdWhy:"Reason (quarantine or recall)",releaseWhy:"Reason for release",quarantineWord:"Quarantine",recallWord:"Recall batch",requestStores:"Request from stores",recalledFinal:"Recalled. It cannot be released or given.",releaseBatch:"Release from quarantine",rts:"Return to supplier",writeOff:"Write off",useFirst:"Move to use first",shelfLabel:"Shelf label",
  medicine:"Medicine",expiry:"Expiry",daysLeft:"Days left",expiredAgo:(n:number)=>`Expired ${n} days ago`,quantity:"Quantity",location:"Location",
  deliveredBySupplier:"Delivered (procurement)",takenInByPharmacy:"Taken in by the pharmacy",
  deliveryGap:(d:string,p:string,g:string,less:boolean)=>`Procurement accepted ${d} of this batch and the pharmacy took in ${p}: ${g} ${less?"missing":"too many"}. Check with the stores.`,
  cameFrom:"Where it came from",supplier:"Supplier",received:"Date received",status:"Status",reason:"Reason",
  waiting:"Waiting for approval",approveReject:"Approve or reject",removeUseFirst:"Remove use first",proposeReturn:"Propose return",fillReturn:"Fill the quantity, supplier, reason code and reason (at least 3 letters).",markedUseFirst:"Marked to be used first",useFirstRemoved:"Use-first mark removed",returnProposed:"Return proposed, waiting for approval",sameGroupNone:"none",reasonCodePh:"Reason code",
  movements:"Movements",moveCols:["Date","Movement","Quantity","Source or person"],
  dispensedTo:"Dispensed to (trace and recall)",dispensedCols:["Time","Patient","Quantity","Given to","By"],
  traceGap:"The pharmacy cannot yet list the dispenses of one batch.",batchUnreadable:"This batch could not be read.",
  outCols:["Medicine","Why","Waiting on it",""],why:{recalled:"Recalled",expired:"Only expired stock",held:"Quarantined",none:"Nothing left",never:"No batch received"},
  nobody:"Nobody",substitute:"Substitute",request:"Request from stores",sameGroup:"Same group in stock:",
  outFoot:"The pharmacy’s rules say who approves a substitute. A medicine that was never received is listed when a prescription waits for it or when it has an approved reorder level.",
  startCount:"Start a count",countMoved:"Stock moved since this count began. Count these lines again before you submit: ",countLead:"Counting is blind: the expected quantity is hidden until the count is submitted. Medicines given while you count are allowed for: count what is on the shelf now, then submit at once.",allStock:"All stock",scopeProduct:"One medicine",counted:"Counted",expected:"Expected",variance:"Difference",submitCount:"Submit the count",giveReasons:"Give reasons and send for approval",approveCount:"Approve count",rejectCount:"Reject count",openCount:"Open",fillCounted:"Enter every counted quantity (0 is allowed).",countStarted:"Count started.",countSaved:"Saved.",decisionSaved:"Decision recorded.",countSheet:"Print count sheet",varianceReport:"Print variance report",chooseScope:"What to count",startTitle:"Start a stock count",allCounts:"All counts",countedBy:"counted by",decideCount:"Approve or reject the adjustment",decision:"Decision",approveWord:"Approve",rejectWord:"Reject",chooseWord:"Choose…",ownCount:"You counted this. A different person approves the adjustment.",decidedBy:"Decided by",batchLabel:"Batch",startButton:"Start count",
  close:"Close",tabList:"Batch",batchTabs:{over:"Overview",where:"Stock by location",buy:"Supplier and receipt",moves:"Movements",disp:"Dispensing",price:"Price"} as Record<string,string>,adjustStock:"Adjust stock",printExpiryRecall:"Print expiry and recall list",batchNumber:"Batch number",reservedWord:"Reserved",onShelf:"On the shelf",whereCols:["Location","Batch","On the shelf","Reserved","State"],useFirstTag:"Use first",reasonShort:"Write a reason of at least 3 letters.",
  pairsWord:"pairs",sevAll:"All",retireListTitle:"Retire the interaction list",retireListWarn:"The check will answer Not configured until a new list is approved.",retireWord:"Retire",proposeRemoval:"Propose removal",pairSearch:"Search this list",act:{BLOCK:"Stops the prescription",OVERRIDE_REQUIRED:"Needs a reason",INFORM:"Informs"} as Record<string,string>,
  countCols:["Count","Scope","Started","Counted by","Batches","Differences","State",""],
  countGap:"Approval applies each difference through an approved stock movement.",reasonCode:"Reason code",narrative:"What happened (5 to 500 letters)",fillReasons:"Choose a reason code for every difference and write what happened (at least 5 letters).",
  proposePair:"Propose a pair",noList:"No approved list: the app answers Not configured and asks for acknowledgement.",
  pairCols:["Pair","Severity","Action","Advice","Source","Version","State",""],
  pairsGap:"No approved pair can be read: with no approved list the app answers Not configured and asks for acknowledgement. The list is checked when the doctor prescribes and when you dispense.",
  versions:"Versions (the whole list is approved as one)",version:"Version",evidence:"evidence",proposedBy:"Proposed by",approvedBy:"approved by",
  noVersion:"No version has been proposed.",anotherApproves:"Another person approves",approveVersion:"Approve this version",retireList:"Retire the list",
  ixFoot:"Versions are proposed and approved here. A different person approves.",pairFirst:"First medicine",pairSecond:"Second medicine",pairSeverity:"Severity",pairAction:"Action",pairCode:"Code",pairEvidence:"Evidence reference (at least 6 letters)",fillPair:"Choose two different medicines, a severity, an action, a code and an evidence reference.",pairProposed:"Proposed as a new version. Another person approves.",removalProposed:"Removal proposed as a new version",versionApproved:"Version approved",listRetired:"List retired",retirePair:"Retire this pair",
  state:{ACTIVE:"Active",PROPOSED:"Draft",RETIRED:"Retired",REJECTED:"Rejected"} as Record<string,string>,
  batchState:{ACTIVE:"Active",QUARANTINED:"Quarantined",RECALLED:"Recalled",expired:"Expired"} as Record<string,string>},
 fr:{expiryTitle:"Péremption",batchTitle:"Fiche du lot",outTitle:"En rupture",stockTitle:"Stock et péremption",countTitle:"Inventaire",ixTitle:"Liste des interactions",
  backStock:"Retour au stock et péremption",backExpiry:"Retour à la liste des péremptions",backRelease:"Retour aux interactions médicamenteuses",
  countChips:["Tous","En cours","Motifs à donner","En attente d’approbation","Approuvés","Refusés"],countFilters:"États des inventaires",
  printExpiry:"Imprimer le rapport des péremptions",expiryList:"Liste des péremptions",stockCount:"Inventaire",outOfStock:"En rupture",needsAttention:"À surveiller",
  tabs:{expired:"Périmés",d30:"30 jours",d60:"60 jours",d90:"90 jours",all:"Tous"},
  valueAtRisk:"Valeur à risque :",unitsIn:"dans",batchesWord:"lots",batchWord:"lot",unpricedNote:(n:number)=>n===1?"1 lot n’a pas de prix dans son unité.":n+" lots n’ont pas de prix dans leur unité.",atPrice:"au prix de vente",
  search:"Chercher dans la liste",searchPlaceholder:"Chercher dans la liste...",
  expiryCols:["Médicament","Lot","Expire le","Jours restants","Quantité","Emplacement","Valeur",""],open:"Ouvrir",expired:"Périmé",
  page:(a:number,b:number,c:number,d:number)=>`Page ${a} sur ${b} · ${c} sur ${d}`,previous:"Précédent",next:"Suivant",nothing:"Aucun résultat.",
  expiredNote:"Périmé. Ne pas donner. Le sortir du stock ou le retourner.",daysLeftNote:(n:number)=>`${n} jours restants. Utiliser ce lot en premier ou le retourner.`,
  otherPerson:"Vous avez fait la première étape vous-même. Une autre personne autorisée doit faire celle-ci.",holdBatch:"Quarantaine ou rappel",manageBatch:"Gérer le lot",holdWhy:"Motif (quarantaine ou rappel)",releaseWhy:"Motif de la levée",quarantineWord:"Quarantaine",recallWord:"Rappeler le lot",requestStores:"Demander au magasin",recalledFinal:"Rappelé. Il ne peut être ni libéré ni remis.",releaseBatch:"Lever la quarantaine",rts:"Retour au fournisseur",writeOff:"Passer en perte",useFirst:"Utiliser en premier",shelfLabel:"Étiquette de rayon",
  medicine:"Médicament",expiry:"Péremption",daysLeft:"Jours restants",expiredAgo:(n:number)=>`Périmé depuis ${n} jours`,quantity:"Quantité",location:"Emplacement",
  deliveredBySupplier:"Livré (achats)",takenInByPharmacy:"Entré à la pharmacie",
  deliveryGap:(d:string,p:string,g:string,less:boolean)=>`Les achats ont accepté ${d} de ce lot et la pharmacie en a entré ${p} : ${g} ${less?"manquants":"en trop"}. Vérifiez avec le magasin.`,
  cameFrom:"Provenance",supplier:"Fournisseur",received:"Date de réception",status:"État",reason:"Motif",
  waiting:"En attente d’approbation",approveReject:"Approuver ou rejeter",removeUseFirst:"Retirer « à utiliser en premier »",proposeReturn:"Proposer le retour",fillReturn:"Remplissez la quantité, le fournisseur, le code motif et le motif (au moins 3 lettres).",markedUseFirst:"Marqué à utiliser en premier",useFirstRemoved:"Marque retirée",returnProposed:"Retour proposé, en attente d’approbation",sameGroupNone:"aucun",reasonCodePh:"Code motif",
  movements:"Mouvements",moveCols:["Date","Mouvement","Quantité","Origine ou personne"],
  dispensedTo:"Dispensé à (traçabilité et rappel)",dispensedCols:["Heure","Patient","Quantité","Remis à","Par"],
  traceGap:"La pharmacie ne peut pas encore lister les dispensations d’un lot.",batchUnreadable:"Ce lot n’a pas pu être lu.",
  outCols:["Médicament","Raison","En attente","" ],why:{recalled:"Rappelé",expired:"Stock périmé seulement",held:"En quarantaine",none:"Plus rien",never:"Aucun lot reçu"},
  nobody:"Personne",substitute:"Substituer",request:"Demander au magasin",sameGroup:"Même groupe en stock :",
  outFoot:"Les règles de la pharmacie disent qui approuve une substitution. Un médicament jamais reçu apparaît si une ordonnance l’attend ou s’il a un seuil de réapprovisionnement approuvé.",
  startCount:"Démarrer un inventaire",countMoved:"Du stock a bougé depuis le début du comptage. Recomptez ces lignes avant d’envoyer : ",countLead:"L’inventaire est à l’aveugle : la quantité attendue reste cachée jusqu’à l’envoi du comptage. Les médicaments remis pendant le comptage sont pris en compte : comptez ce qui est sur l’étagère, puis envoyez aussitôt.",allStock:"Tout le stock",scopeProduct:"Un médicament",counted:"Compté",expected:"Attendu",variance:"Écart",submitCount:"Envoyer le comptage",giveReasons:"Donner les motifs et envoyer pour approbation",approveCount:"Approuver l’inventaire",rejectCount:"Refuser l’inventaire",openCount:"Ouvrir",fillCounted:"Saisissez chaque quantité comptée (0 est admis).",countStarted:"Inventaire démarré.",countSaved:"Enregistré.",decisionSaved:"Décision enregistrée.",countSheet:"Imprimer la feuille de comptage",varianceReport:"Imprimer le rapport des écarts",chooseScope:"Que faut-il compter",startTitle:"Démarrer un inventaire de stock",allCounts:"Tous les inventaires",countedBy:"compté par",decideCount:"Approuver ou rejeter l’ajustement",decision:"Décision",approveWord:"Approuver",rejectWord:"Rejeter",chooseWord:"Choisir…",ownCount:"Vous avez compté ceci. Une autre personne approuve l’ajustement.",decidedBy:"Décidé par",batchLabel:"Lot",startButton:"Démarrer",
  close:"Fermer",tabList:"Lot",batchTabs:{over:"Aperçu",where:"Stock par emplacement",buy:"Fournisseur et réception",moves:"Mouvements",disp:"Dispensation",price:"Prix"} as Record<string,string>,adjustStock:"Ajuster le stock",printExpiryRecall:"Imprimer la liste des péremptions et rappels",batchNumber:"Numéro de lot",reservedWord:"Réservé",onShelf:"En rayon",whereCols:["Emplacement","Lot","En rayon","Réservé","État"],useFirstTag:"À utiliser en premier",reasonShort:"Écrivez un motif d’au moins 3 lettres.",
  pairsWord:"paires",sevAll:"Tous",retireListTitle:"Retirer la liste des interactions",retireListWarn:"Le contrôle répondra Non configuré jusqu’à l’approbation d’une nouvelle liste.",retireWord:"Retirer",proposeRemoval:"Proposer le retrait",pairSearch:"Chercher dans la liste",act:{BLOCK:"Arrête l’ordonnance",OVERRIDE_REQUIRED:"Exige un motif",INFORM:"Informe"} as Record<string,string>,
  countCols:["Inventaire","Périmètre","Commencé","Compté par","Lots","Écarts","État",""],
  countGap:"L’approbation applique chaque écart par un mouvement de stock approuvé.",reasonCode:"Code motif",narrative:"Ce qui s’est passé (5 à 500 lettres)",fillReasons:"Choisissez un code motif pour chaque écart et écrivez ce qui s’est passé (au moins 5 lettres).",
  proposePair:"Proposer une paire",noList:"Aucune liste approuvée : l’application répond Non configuré et demande une prise de connaissance.",
  pairCols:["Paire","Gravité","Action","Conseil","Source","Version","État",""],
  pairsGap:"Aucune paire approuvée ne peut être lue : sans liste approuvée, l’application répond Non configuré. La liste est contrôlée à la prescription et à la dispensation.",
  versions:"Versions (la liste entière est approuvée d’un bloc)",version:"Version",evidence:"référence",proposedBy:"Proposée par",approvedBy:"approuvée par",
  noVersion:"Aucune version n’a été proposée.",anotherApproves:"Une autre personne approuve",approveVersion:"Approuver cette version",retireList:"Retirer la liste",
  ixFoot:"Les versions sont proposées et approuvées ici. Une autre personne approuve.",pairFirst:"Premier médicament",pairSecond:"Second médicament",pairSeverity:"Gravité",pairAction:"Action",pairCode:"Code",pairEvidence:"Référence de la preuve (au moins 6 lettres)",fillPair:"Choisissez deux médicaments différents, une gravité, une action, un code et une référence de preuve.",pairProposed:"Proposé comme nouvelle version. Une autre personne approuve.",removalProposed:"Retrait proposé comme nouvelle version",versionApproved:"Version approuvée",listRetired:"Liste retirée",retirePair:"Retirer cette paire",
  state:{ACTIVE:"Active",PROPOSED:"Brouillon",RETIRED:"Retirée",REJECTED:"Refusée"} as Record<string,string>,
  batchState:{ACTIVE:"Actif",QUARANTINED:"En quarantaine",RECALLED:"Rappelé",expired:"Périmé"} as Record<string,string>},
};
type Y=typeof PHARMACY_STOCK_TEXT.en;

/** Days from the hospital's today to a calendar date (YYYY-MM-DD), or null when either is not a date. */
export function daysUntil(expiry:unknown,today:string):number|null{
 const e=/^(\d{4})-(\d{2})-(\d{2})/.exec(s(expiry)),t=/^(\d{4})-(\d{2})-(\d{2})/.exec(today);
 if(!e||!t)return null;
 return Math.round((Date.UTC(+e[1],+e[2]-1,+e[3])-Date.UTC(+t[1],+t[2]-1,+t[3]))/86400000);
}
export type BatchTotal={batchId:string;productCode:string;batchNo:string;expiryDate:string;unit:string;status:string;onHand:string;available:string;/** Set aside for prescriptions; absent when nothing is. */reserved?:string;locations:string[];useFirst?:boolean};
/** The stock read lists one row per batch and location: one row per batch, quantities added exactly. */
export function batchTotals(rows:unknown):BatchTotal[]{
 const by=new Map<string,{b:BatchTotal;h:unknown[];a:unknown[];r:unknown[]}>();
 for(const r of list(rows)){
  const id=s(r.batchId).toLowerCase();if(!id)continue;
  let e=by.get(id);
  if(!e){e={b:{batchId:id,productCode:s(r.productCode),batchNo:s(r.batchNo),expiryDate:s(r.expiryDate),unit:s(r.unit),status:s(r.status),onHand:"0",available:"0",locations:[]},h:[],a:[],r:[]};by.set(id,e);}
  e.h.push(r.onHand);e.a.push(r.available);e.r.push(r.reserved);
  if(r.useFirst===true)e.b.useFirst=true;
  const loc=s(r.locationCode);if(loc&&!e.b.locations.includes(loc))e.b.locations.push(loc);
 }
 return [...by.values()].map(({b,h,a,r})=>{const reserved=addDecimals(r.filter(x=>s(x)))||"0";return {...b,onHand:addDecimals(h)||"0",available:addDecimals(a)||"0",...(positive(reserved)?{reserved}:{})};});
}
const positive=(v:string)=>/^\d+(\.\d+)?$/.test(v)&&Number(v)>0;
export type ExpiryWindow="expired"|"d30"|"d60"|"d90"|"all";
export const EXPIRY_WINDOWS:readonly ExpiryWindow[]=["expired","d30","d60","d90","all"];
/** The drawing's windows: expired, then within 30, 60 or 90 days, or every batch that still holds stock. */
export function inWindow(w:ExpiryWindow,days:number|null):boolean{
 if(w==="all")return true;
 if(days===null)return false;
 if(w==="expired")return days<=0; // the pharmacy service gives nothing of a batch on its last day
 return days>0&&days<=(w==="d30"?30:w==="d60"?60:90);
}
/** Said under a quantity when a part of it is set aside for prescriptions, so the stock list (free) and the expiry list (all) explain each other. */
export const reservedWords=(b:{reserved?:unknown;available?:unknown;onHand?:unknown},unit:unknown,lang:Lang)=>positive(s(b.reserved))?(lang==="fr"?"Total : ":"Total: ")+quantityWords(b.onHand,unit,lang)+(lang==="fr"?" · Réservé : ":" · Reserved: ")+quantityWords(b.reserved,"",lang)+(lang==="fr"?" · Libre : ":" · Free: ")+quantityWords(b.available,"",lang):"";
/** Units per unit of measure, e.g. "120 tablet, 4 vial". */
const unitsText=(rows:BatchTotal[],lang:Lang)=>{const m=new Map<string,string[]>();for(const r of rows)m.set(r.unit,[...(m.get(r.unit)??[]),r.onHand]);return [...m].map(([u,v])=>quantityWords(addDecimals(v),u,lang)).join(", ")||"0";};

function Back({href,label}:{href:string;label:string}){return <Link className={css.b} href={href}><ArrowLeft aria-hidden="true"/><span>{label}</span></Link>;}
function Search({y,value,onChange}:{y:Y;value:string;onChange:(v:string)=>void}){
 return <input className={css.q} type="search" aria-label={y.search} placeholder={y.searchPlaceholder} value={value} onChange={e=>onChange(e.target.value)}/>;
}
function Pager({y,page,pages,shown,total,go}:{y:Y;page:number;pages:number;shown:number;total:number;go:(n:number)=>void}){
 if(pages<=1)return null;
 return <div className={css.bar+" "+css.pager}>
  <button type="button" className={css.b} disabled={page<1} onClick={()=>go(page-1)}><ChevronLeft aria-hidden="true"/><span>{y.previous}</span></button>
  <span className={css.g}>{y.page(page+1,pages,shown,total)}</span>
  <button type="button" className={css.b} disabled={page>=pages-1} onClick={()=>go(page+1)}><span>{y.next}</span><ChevronRight aria-hidden="true"/></button></div>;
}
/** The drawing's drawer (#veil, #box) for the forms of these pages: Close, Escape and the shaded area close it, and the keyboard stays inside. */
function SideDrawer({y,title,err,onClose,children}:{y:Y;title:string;err?:string;onClose:()=>void;children:ReactNode}){
 const box=useRef<HTMLDivElement>(null),close=useRef(onClose),id=useId();close.current=onClose;
 useEffect(()=>{
  const before=document.activeElement as HTMLElement|null,find=()=>[...(box.current?.querySelectorAll<HTMLElement>("button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled),a[href]")??[])];
  find()[1]?.focus();
  const key=(e:KeyboardEvent)=>{
   if(e.key==="Escape")return close.current();
   const f=find();if(e.key!=="Tab"||!f.length)return;
   if(e.shiftKey&&document.activeElement===f[0]){e.preventDefault();f[f.length-1].focus();}
   else if(!e.shiftKey&&document.activeElement===f[f.length-1]){e.preventDefault();f[0].focus();}
  };
  addEventListener("keydown",key);return()=>{removeEventListener("keydown",key);before?.focus?.();};
 },[]);
 return <div className={css.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}><div ref={box} className={css.box} role="dialog" aria-modal="true" aria-labelledby={id}>
  <button type="button" className={css.b} style={{float:"right"}} onClick={onClose}><X aria-hidden="true"/> {y.close}</button><h2 id={id}>{title}</h2>{children}<div className={css.err} role="alert">{err}</div></div></div>;
}
const batchWord=(y:Y,status:string,usable:boolean)=>status==="ACTIVE"&&!usable?y.batchState.expired:y.batchState[status]??status;
const batchTone=(status:string,usable:boolean):Tone=>status==="ACTIVE"?(usable?"Given":"Pending"):status==="QUARANTINED"?"Pending":"Urgent";

// ---------------- Expiry list ----------------
export function ExpiryListPage({lang,get,medicine}:{lang:Lang;get:PharmacyGet;medicine:(code:unknown)=>string}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];const profile=useFacilityProfile();
 const [tick,setTick]=useState(0);
 const stock=useRead<Row[]>(get,"stock",tick);
 const [tab,setTab]=useState<ExpiryWindow>("d90"),[q,setQ]=useState(""),[page,setPage]=useState(0);
 const [doc,setDoc]=useState<DocId|null>(null);
 const today=facilityToday();
 const held=useMemo(()=>batchTotals(stock||[]).filter(b=>positive(b.onHand)).map(b=>({...b,days:daysUntil(b.expiryDate,today)})),[stock,today]);
 const inTab=(w:ExpiryWindow)=>held.filter(b=>inWindow(w,b.days));
 const rows=inTab(tab).filter(b=>!q||(medicine(b.productCode)+" "+b.batchNo).toLowerCase().includes(q.toLowerCase()))
  .sort((a,b)=>(a.days??99999)-(b.days??99999));
 // The same selling prices as the Drug Information page; without the right to read them nothing is asked and the value is a dash.
 const mayPrice=useMayRead("medicinePrices"),[prices,setPrices]=useState<MedicinePrice[]|null>(null);
 useEffect(()=>{if(!mayPrice)return;let live=true;void billingCall<MedicinePrice[]>("GET","medicine-prices").then(r=>{if(live)setPrices(r.ok&&Array.isArray(r.data)?r.data:null);});return()=>{live=false;};},[mayPrice,tick]);
 const all=inTab(tab),worth=prices?stockValue(all,prices,medicine):null,money=(m:number,c:string)=>showMoney(m,c),PER=12,pages=Math.max(1,Math.ceil(rows.length/PER)),p=Math.min(page,pages-1);
 return <div className={css.page} data-pharmacy-page="expiry" lang={lang}>
  <h1>{y.expiryTitle}</h1>
  <div className={css.bar}><Back href={screenPath("M13-S06")} label={y.backStock}/><Btn x={x} icon={Printer} label={y.printExpiry} onClick={()=>setDoc("expiry")}/></div>
  {stock===false&&<Retry x={x} lang={lang} onRetry={()=>setTick(n=>n+1)}/>}
  <div className={css.bar} role="tablist" aria-label={y.expiryTitle}>{EXPIRY_WINDOWS.map(w=><button key={w} type="button" role="tab" aria-selected={tab===w} className={css.b+(tab===w?" "+css.p:"")} onClick={()=>{setTab(w);setPage(0);}}>{y.tabs[w]}{stock?" ("+inTab(w).length+")":""}</button>)}</div>
  {stock===null?<StateMessage kind="loading" message={x.loading} lang={lang}/>:<>
   <Note tone="r" icon={CalendarClock}><b>{y.valueAtRisk} {worth&&worth.total.size?[...worth.total].map(([c,m])=>money(m,c)).join(" + ")+" "+y.atPrice:"—"}</b> · {unitsText(all,lang)} {y.unitsIn} {all.length} {all.length===1?y.batchWord:y.batchesWord}.{worth&&worth.unpriced>0?" "+y.unpricedNote(worth.unpriced):""}</Note>
   <div className={css.bar}><Search y={y} value={q} onChange={v=>{setQ(v);setPage(0);}}/></div>
   <Table caption={y.expiryTitle} head={y.expiryCols} none={y.nothing} rows={rows.slice(p*PER,p*PER+PER).map(b=>{const m=medicineHref(b.productCode),open=batchHref(b.batchId);return [
    m?<Link key="m" className={css.med} href={m}>{medicine(b.productCode)}</Link>:<b key="m">{medicine(b.productCode)}</b>,b.batchNo||"—",showDay(b.expiryDate,profile.values.dateFormat)||"—",
    b.days===null?"—":b.days<=0?<Tag key="d" tone="Pending">{y.expired}</Tag>:String(b.days),reservedWords(b,b.unit,lang)?<span key="q">{quantityWords(b.onHand,b.unit,lang)}<br/><small className={css.g}>{reservedWords(b,b.unit,lang)}</small></span>:quantityWords(b.onHand,b.unit,lang),b.locations.map(l=>stateLabel(l,lang)).join(", ")||"—",worth?.of.has(b.batchId)?money(worth.of.get(b.batchId)!.minor,worth.of.get(b.batchId)!.currency):"—",
    open?<span key="o"><Link className={css.b+" "+css.row} href={open}><FolderOpen aria-hidden="true"/><span>{y.open}</span></Link>{b.useFirst&&<> <Tag tone="Normal">{y.useFirstTag}</Tag></>}</span>:"—"];})}/>
   <Pager y={y} page={p} pages={pages} shown={rows.length} total={all.length} go={setPage}/>
   {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{stock:Array.isArray(stock)?stock:[],med:medicine,person:()=> "—",today}}/>}
  </>}
 </div>;
}

// ---------------- One batch's expiry page ----------------
/** Cost and margin of a batch from the goods-received line that delivered it (operations M21 batch-cost). null while loading or unavailable. */
function useBatchCost(batchNo:string,productCode:string,tick:number):BatchCost|null{
 // The cost is for the head of pharmacy and finance: another job does not ask, and the page says the price is not shown.
 const may=useMayRead("billing"),[v,setV]=useState<BatchCost|null>(null);
 useEffect(()=>{let live=true;setV(null);if(!batchNo||!may)return;readBatchCost(batchNo,productCode).then(r=>{if(live)setV(r);}).catch(()=>{if(live)setV(null);});return()=>{live=false;};},[batchNo,productCode,tick,may]);
 return v;
}
type BatchTab="over"|"where"|"buy"|"moves"|"disp"|"price";
/** The six drawn tabs of a batch (5-pharmacy.html, Batch detail). */
const BATCH_TABS:[BatchTab,typeof MapPin][]=[["over",LayoutDashboard],["where",MapPin],["buy",FileText],["moves",ArrowLeftRight],["disp",Pill],["price",Coins]];
/** The name of a medicine by its code, and a typed quantity of it in packs. */
type MedicineWords=((code:unknown)=>string)&{packs:(code:unknown,quantity:unknown)=>string};
/** One batch: quantity, expiry, movements, who received it, and the steps to hold it back, use it first or remove it. */
/** The movements of a batch whose code says nothing in French by itself. */
const ENTRY_WORDS:Record<string,readonly [string,string]>={COUNTER_SALE:["Counter sale","Vente au comptoir"],SALE_RETURN:["Return of a counter sale","Retour d’une vente au comptoir"],DEPT_SUPPLY:["Supplied to a department","Remis à un service"],DEPT_RETURN:["Returned by a department","Rendu par un service"]};
export function BatchExpiryPage({batchId,lang,get,medicine,stateWord,records=true}:{/** May record movements; the service decides again. */records?:boolean;batchId:string;lang:Lang;get:PharmacyGet;medicine:MedicineWords;stateWord:(v:unknown)=>string}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];const profile=useFacilityProfile();
 const [tick,setTick]=useState(0);const retry=()=>setTick(n=>n+1);
 const soonDays=useExpiryWarningDays();
 const batch=useRead<Row>(get,"batches/"+batchId,tick),moves=useRead<Row[]>(get,"movements",tick),batchDisp=useRead<Row[]>(get,"batches/"+batchId+"/dispenses",tick),stockAll=useRead<Row[]>(get,"stock",tick);
 const [doc,setDoc]=useState<DocId|null>(null),[ask,setAsk]=useState<DrawerAsk|null>(null);
 const [tab,setTab]=useState<BatchTab>("over"),[panel,setPanel]=useState<""|"manage"|"return">(""),[manWhy,setManWhy]=useState(""),[supQty,setSupQty]=useState(""),[supplier,setSupplier]=useState(""),[supLoc,setSupLoc]=useState(""),[supCode,setSupCode]=useState(""),[supWhy,setSupWhy]=useState(""),[formErr,setFormErr]=useState(""),[formNotice,setFormNotice]=useState("");
 const adjOutCfg=useRead<Row[]>(get,"config/MOVEMENT_REASONS",tick);
 const intents=useRef<Record<string,string>>({});
 const postBatch=async(route:string,body:Record<string,unknown>)=>{const intent=route+" "+JSON.stringify(body);const key=intents.current[intent]??(intents.current[intent]=uuidV4());const r=await bff<Row>("pharmacy","POST",route,{body,idempotencyKey:key});if(r.ok||(r.status!==0&&r.status!==502&&r.status!==503&&r.status!==504))delete intents.current[intent];if(!r.ok){setFormErr(r.error==="approver_must_be_independent"?y.otherPerson:refusalWords(r.error,lang));return false;}setFormErr("");return true;};
 const staff=useStaffNames(),who=(id:unknown)=>s(id)?staffName(staff,s(id),lang):"—";
 const patientNames=usePatientNames(list(batchDisp||[]).map(d=>s(d.patientRef)));
 const today=facilityToday();
 const cost=useBatchCost(batch&&typeof batch==="object"?s((batch as Row).batchNo):"",batch&&typeof batch==="object"?s((batch as Row).productCode):"",tick);
 const back=<Back href={stockViewHref("expiry")} label={y.backExpiry}/>;
 if(batch===null)return <div className={css.page} data-pharmacy-page="batch" lang={lang}><h1>{y.batchTitle}</h1><div className={css.bar}>{back}</div><StateMessage kind="loading" message={x.loading} lang={lang}/></div>;
 if(batch===false)return <div className={css.page} data-pharmacy-page="batch" lang={lang}><h1>{y.batchTitle}</h1><div className={css.bar}>{back}</div><Note tone="n" icon={Info}>{y.batchUnreadable}</Note><Retry x={x} lang={lang} onRetry={retry}/></div>;
 const status=s(batch.status),usable=usableBatch(batch,today),n=daysUntil(batch.expiryDate,today);
 const balances=list(batch.balances),qty=addDecimals(balances.map(b=>b.onHand))||"0",unit=s(batch.unit);
 const place=(code:unknown)=>stateLabel(code,lang),locations=[...new Set(balances.map(b=>s(b.locationCode)).filter(Boolean))].map(place).join(", ")||"—";
 const mine=list(moves||[]).filter(m=>s(m.batchId).toLowerCase()===batchId);
 const receipt=mine.find(m=>s(m.movementType)==="RECEIPT"&&s(m.status)==="APPROVED");
 const wait=mine.filter(m=>s(m.status)==="PROPOSED");
 // What procurement accepted of this batch beside what the pharmacy took in. Units written differently are shown and not judged; a receipt that
 // still waits for approval is not a difference yet.
 const delivered=cost&&cost.received&&typeof cost.quantityAccepted==="number"?cost.quantityAccepted:null,takenIn=addDecimals(mine.filter(m=>s(m.movementType)==="RECEIPT"&&s(m.status)==="APPROVED").map(m=>m.quantity))||"0";
 const boughtUnit=s(cost?.unit),sameUnit=!boughtUnit||!unit||boughtUnit.toLowerCase()===unit.toLowerCase();
 const deliveryGap=delivered!==null&&Array.isArray(moves)&&sameUnit&&!wait.some(m=>s(m.movementType)==="RECEIPT")?delivered-Number(takenIn):0;
 const ledger=list(batch.ledger);
 const name=medicine(batch.productCode),medTo=medicineHref(batch.productCode);
 const hasStock=positive(qty);
 const notYet=(k:string)=><NotYet key={k} x={x}/>;
 const money=(minor:unknown,cur:unknown)=>typeof minor==="number"?showMoney(minor,s(cur)):null;
 const atRisk=cost&&typeof cost.tariffPriceMinor==="number"&&/^[0-9]+(\.[0-9]+)?$/.test(qty)?money(Math.round(Number(qty)*cost.tariffPriceMinor),cost.tariffCurrency):null;
 // Reason first, then the command: a hold, a recall, a release and the use-first mark all ask for the same 3 letters.
 const act=(route:string,body:Record<string,unknown>,said:string)=>()=>{if(manWhy.trim().length<3)return setFormErr(y.reasonShort);
  void postBatch("batches/"+batchId+"/"+route,body).then(ok=>{if(ok){setFormNotice(said);setPanel("");setManWhy("");setTick(n=>n+1);}});};
 const adjust=()=>{setPanel("");setAsk(a=>({n:(a?.n??0)+1,kind:"adjust",codes:[s(batch.productCode)],batch:batchId}));};
 const show=(p:"manage"|"return")=>()=>{setFormErr("");setFormNotice("");setPanel(p);};
 return <div className={css.page} data-pharmacy-page="batch" lang={lang}><div className="ph360">
  <h1>{y.batchTitle}</h1>
  <div className={css.bar}>{medTo?<Back href={medTo} label={lang==="fr"?"Retour au médicament":"Back to the medicine"}/>:back}<b className="name360">{y.batchLabel} {s(batch.batchNo)||"—"}</b>
   <span><Tag tone={batchTone(status,usable)}>{batchWord(y,status,usable)}</Tag>{batch.useFirst===true&&<> <Tag tone="Normal">{y.useFirstTag}</Tag></>}</span></div>
  {moves===false&&<Retry x={x} lang={lang} onRetry={retry}/>}
  {n!==null&&n<=0?<Note tone="r" icon={AlertTriangle}><b>{y.expiredNote}</b></Note>:n!==null&&soonDays!==null&&n<=soonDays?<Note tone="r" icon={Clock}><b>{y.daysLeftNote(n)}</b></Note>:null}
  <div className={css.bar}>
   <Btn x={x} primary icon={Settings} label={y.manageBatch} onClick={show("manage")}/>
   {records&&<Btn x={x} icon={SlidersHorizontal} label={y.adjustStock} onClick={adjust}/>}
   <Btn x={x} icon={Printer} label={y.printExpiryRecall} onClick={()=>setDoc("expiry")}/>
  </div>
  {deliveryGap!==0&&<Note tone="r" icon={AlertTriangle}><b>{y.deliveryGap(String(delivered),takenIn,String(Math.abs(deliveryGap)),deliveryGap>0)}</b></Note>}
  {formNotice&&<p role="status">{formNotice}</p>}
  <TabBar360<BatchTab> lang={lang} label={["Batch","Lot"]} active={tab} onChange={setTab} tabs={BATCH_TABS.map(([k,I])=>[k,I,[PHARMACY_STOCK_TEXT.en.batchTabs[k],PHARMACY_STOCK_TEXT.fr.batchTabs[k]]])}/>
  {tab==="over"&&<>
  <Two a={<Card title={y.batchLabel}><Kv items={[
    [y.medicine,medTo?<Link className={css.med} href={medTo}>{name}</Link>:name],[y.batchNumber,s(batch.batchNo)||"—"],[y.expiry,showDay(batch.expiryDate,profile.values.dateFormat)||"—"],
    [y.daysLeft,n===null?"—":n<0?y.expiredAgo(-n):String(n)],[y.onShelf,quantityWords(qty,unit,lang)],[y.reservedWord,quantityWords(addDecimals(balances.map(b=>b.reserved))||"0",unit,lang)],[y.location,locations],[y.valueAtRisk.replace(/ ?:$/,""),atRisk??notYet("v")]]}/></Card>}
   b={<Card title={y.cameFrom}><Kv items={[[y.supplier,cost&&cost.received&&s(cost.supplierRef)?s(cost.supplierRef):notYet("s")],[y.received,receipt?at(receipt.decidedAt??receipt.proposedAt,"date"):cost&&cost.received&&s(cost.receivedAt)?at(cost.receivedAt,"date"):notYet("r")],
    ...(delivered!==null?[[y.deliveredBySupplier,delivered+(boughtUnit?" "+boughtUnit:"")] as [string,ReactNode],[y.takenInByPharmacy,takenIn+(unit?" "+unit:"")] as [string,ReactNode]]:[]),
    [y.status,batchWord(y,status,usable)],...(s(batch.statusReason)?[[y.reason,s(batch.statusReason)] as [string,ReactNode]]:[])]}/>
    {wait.length>0&&<Card title={y.waiting}>{wait.map(m=><div key={s(m.movementId)} className={css.line}><span>{x.moveType[s(m.movementType)]??s(m.movementType)} × {quantityWords(m.quantity,unit,lang)} · {s(m.reasonCode)?stateLabel(m.reasonCode,lang):s(m.sourceRef)||"—"}<br/><span className={css.g}>{y.proposedBy} {who(m.proposedBy)}</span></span>
     <span><Link className={css.b+" "+css.row} href={["RETURN","ADJUST_OUT"].includes(s(m.movementType))?screenPath("M13-S07"):screenPath("M13-S06")+"?view=stock&tab=movements"}><Users aria-hidden="true"/><span>{y.approveReject}</span></Link></span></div>)}</Card>}</Card>}/>
  </>}
  {tab==="where"&&<Card title={y.batchTabs.where}><Table caption={y.batchTabs.where} head={y.whereCols} none={x.none} rows={balances.map(b=>[s(b.locationCode)?place(b.locationCode):"—",s(batch.batchNo)||"—",quantityWords(s(b.onHand)||"0",unit,lang),quantityWords(s(b.reserved)||"0",unit,lang),<Tag key="t" tone={batchTone(status,usable)}>{batchWord(y,status,usable)}</Tag>])}/></Card>}
  {(tab==="buy"||tab==="price")&&<><BatchSupplyTabs tab={tab} lang={lang} batchId={batchId} moves={moves||[]} batchNo={s(batch.batchNo)} productCode={s(batch.productCode)} onHand={qty}/>
   {!(cost&&cost.received&&typeof cost.tariffPriceMinor==="number")&&<NotConnected lang={lang} parts={[["Supplier and receipt","Fournisseur et réception"],["Price","Prix"]]} reason={["Procurement orders and goods received notes do not yet record which batch they delivered, and no service gives the purchase cost or margin of a medicine.","Les bons de commande et de réception n’enregistrent pas encore le lot livré, et aucun service ne donne le coût d’achat ni la marge d’un médicament."]}/>}
  </>}
  {tab==="moves"&&<Card title={y.movements}><Table caption={y.movements} head={y.moveCols} none={x.none} rows={ledger.map(l=>[at(l.createdAt,"date"),ENTRY_WORDS[s(l.entryType)]?.[lang==="fr"?1:0]??stateWord(l.entryType),quantityWords(s(l.onHandDelta)||"0",unit,lang),who(l.actorId)])}/></Card>}
  {tab==="disp"&&Array.isArray(batchDisp)&&batchDisp.length>0&&<div className={css.bar}><Btn x={x} icon={Printer} label={lang==="fr"?"Imprimer la liste d’appel":"Print the call list"} onClick={()=>setDoc("calllist")}/></div>}
  {tab==="disp"&&<Card title={y.dispensedTo}>{batchDisp===false?<p className={css.g+" "+css.note}>{y.traceGap} <NotYet x={x}/></p>:<Table caption={y.dispensedTo} head={y.dispensedCols} none={x.none} rows={list(batchDisp||[]).map(d=>[at(d.handedOverAt??d.reservedAt),prescriptionHref(d.orderRef)?<Link key="p" className={css.med} href={prescriptionHref(d.orderRef)??"#"}>{patientNames(d.patientRef)}</Link>:/* Sold without a prescription: there is no patient. */s(d.status)==="COUNTER_SALE"?(lang==="fr"?"Vente au comptoir":"Counter sale"):patientNames(d.patientRef),quantityWords(d.quantity,d.unit,lang),(s(d.status)==="COUNTER_SALE"?[s(d.recipientName),s(d.recipientPhone)].filter(Boolean).join(" · "):s(d.recipientRef))||"—",s(d.handedOverBy)?who(d.handedOverBy):"—"])}/>}</Card>}
  {doc&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{batch:{...batch,locationCode:balances.length===1?s(balances[0].locationCode):locations},dispenses:Array.isArray(batchDisp)?batchDisp:[],stock:Array.isArray(stockAll)?stockAll:[],med:medicine,person:v=>patientNames(v),today}}/>}
  {panel==="manage"&&<SideDrawer y={y} title={y.manageBatch+" · "+(s(batch.batchNo)||"—")} err={formErr} onClose={()=>setPanel("")}>
   {status==="RECALLED"?<Note tone="r" icon={AlertTriangle}><b>{y.recalledFinal}</b></Note>:(records||status==="QUARANTINED")&&<>
    <label className={css.f}>{status==="QUARANTINED"?y.releaseWhy:y.reason}<textarea rows={3} value={manWhy} onChange={e=>{setManWhy(e.target.value);setFormErr("");}}/></label>
    <div className={css.bar}>
     {status==="QUARANTINED"?<Btn x={x} primary icon={Lock} label={y.releaseBatch} onClick={act("quarantine-release",{reason:manWhy.trim()},y.releaseBatch)/* the release reason is kept by the server (ReleaseQuarantine.reason) */}/>
      :<Btn x={x} primary icon={Lock} label={y.quarantineWord} onClick={act("quarantine",{reason:manWhy.trim()},y.batchState.QUARANTINED)}/>}
     {records&&<Btn x={x} icon={AlertTriangle} label={y.recallWord} onClick={act("recall",{reason:manWhy.trim()},y.batchState.RECALLED)}/>}
     {status==="ACTIVE"&&(batch.useFirst===true
      ?<Btn x={x} icon={ArrowUpCircle} label={y.removeUseFirst} onClick={()=>void postBatch("batches/"+batchId+"/use-first",{useFirst:false,reason:manWhy.trim()}).then(ok=>{if(ok){setFormNotice(y.useFirstRemoved);setPanel("");setTick(n=>n+1);}})}/>
      :<Btn x={x} icon={ArrowUpCircle} label={y.useFirst} off={!usable} onClick={act("use-first",{useFirst:true,reason:manWhy.trim()},y.markedUseFirst)}/>)}
    </div></>}
   <div className={css.bar}>
    {records&&status!=="RECALLED"&&<Btn x={x} icon={Truck} label={y.rts} onClick={show("return")} off={!hasStock}/>}
    {records&&<Btn x={x} icon={MessageSquareWarning} label={lang==="fr"?"Enregistrer une réclamation":"Record a claim"} onClick={()=>{setPanel("");setAsk(a=>({n:(a?.n??0)+1,kind:"claim",batch:{batchId,batchNo:batch.batchNo,productCode:batch.productCode},supplier:s(cost?.supplierRef)}));}}/>}
    {records&&<Btn x={x} icon={Trash2} label={y.writeOff} onClick={adjust} off={!hasStock}/>}
    <Btn x={x} icon={TagIcon} label={y.shelfLabel} onClick={()=>{setPanel("");setDoc("shelf");}}/>
    <Btn x={x} icon={ShoppingCart} label={y.requestStores} onClick={()=>{setPanel("");setAsk(a=>({n:(a?.n??0)+1,kind:"request",code:s(batch.productCode)}));}}/>
   </div>
  </SideDrawer>}
  {panel==="return"&&<SideDrawer y={y} title={y.rts} err={formErr} onClose={()=>setPanel("")}>
   <div className={css.bar}><label className={css.g}>{y.quantity}<input className={css.q} inputMode="decimal" aria-label={y.quantity} value={supQty} placeholder={qty} onChange={e=>setSupQty(e.target.value)}/><span aria-live="polite">{medicine.packs(batch.productCode,supQty)}</span></label>
   <label className={css.g}>{y.location}<select className={css.q} aria-label={y.location} value={supLoc||s(balances[0]?.locationCode)} onChange={e=>setSupLoc(e.target.value)}>{balances.map(b=><option key={s(b.locationCode)} value={s(b.locationCode)}>{place(b.locationCode)}</option>)}</select></label>
   <label className={css.g}>{y.supplier}<input className={css.q} aria-label={y.supplier} value={supplier} onChange={e=>setSupplier(e.target.value)}/></label>
   <label className={css.g}>{y.reasonCodePh}<select className={css.q} aria-label={y.reasonCodePh} value={supCode} onChange={e=>setSupCode(e.target.value)}><option value="">{y.reasonCodePh}…</option>{(()=>{const active=list(adjOutCfg||[]).find(r=>s(r.status)==="ACTIVE"&&s(r.configKey)==="ADJUST_OUT");try{const b=active?(typeof active.body==="string"?JSON.parse(active.body):active.body) as Row:null;return Array.isArray(b?.codes)?(b.codes as unknown[]).map(c=>String(c)):[];}catch{return[];}})().map(c=><option key={c} value={c}>{stateLabel(c,lang)}</option>)}</select></label></div>
   {/* A new hospital has no reasons yet: the empty list is explained. */codesOf(adjOutCfg||null,"ADJUST_OUT")?.length===0&&<><Note tone="r" icon={AlertTriangle}>{refusalWords("movement_reasons_not_configured",lang)}</Note><FirstDayLink lang={lang}/></>}
   <label className={css.g} style={{display:"block"}}>{y.reason}<textarea className={css.q} style={{width:"100%"}} rows={2} aria-label={y.reason} value={supWhy} onChange={e=>setSupWhy(e.target.value)}/></label>
   <div className={css.bar}><Btn x={x} primary icon={Truck} label={y.proposeReturn} onClick={()=>void (async()=>{const unclear=askClearNumber(supQty,lang==="fr");if(unclear)return setFormErr(unclear);const qv=(supQty||qty).trim(),loc=supLoc||s(balances[0]?.locationCode);if(!/^[0-9]+(\.[0-9]+)?$/.test(qv)||Number(qv)<=0||!supplier.trim()||!supCode||supWhy.trim().length<3||!loc)return setFormErr(y.fillReturn);if(await postBatch("batches/"+batchId+"/return-to-supplier",{quantity:qv,locationCode:loc,supplierRef:supplier.trim(),reasonCode:supCode,reason:supWhy.trim()})){setFormNotice(y.returnProposed);setPanel("");setTick(n=>n+1);}})()}/></div>
  </SideDrawer>}
  {ask&&<Suspense fallback={null}><PharmacyDrawers ask={ask} onChanged={retry}/></Suspense>}
 </div></div>;
}

// ---------------- Out of stock ----------------
type OutRow={code:string;why:keyof Y["why"];waiting:Row[]};
/** Medicines with nothing usable: from the stock read, plus medicines never received that a prescription waits for or that have a reorder level (never). */
export function outOfStock(stock:unknown,queue:unknown,today:string,never:NeverReceived[]=[]):OutRow[]{
 const by=new Map<string,Row[]>();
 for(const r of list(stock)){if(!s(r.productCode))continue;const k=medicineKey(r);by.set(k,[...(by.get(k)??[]),r]);}
 const waiting=list(queue).filter(r=>r.waiting===true||(r.waiting!==false&&!["HANDED_OVER","RECONCILED"].includes(s(r.latestDispenseStatus))));
 const waitFor=(k:string)=>waiting.filter(r=>s(r.productCode).toUpperCase()===k);
 const out:OutRow[]=[];
 for(const rows of by.values()){
  if(rows.some(b=>usableBatch(b,today)&&positive(s(b.available))))continue;
  const why:OutRow["why"]=rows.some(b=>s(b.status)==="RECALLED")?"recalled":rows.some(b=>s(b.status)==="ACTIVE"&&!usableBatch(b,today)&&positive(s(b.onHand)))?"expired"
   :rows.some(b=>s(b.status)==="QUARANTINED"&&positive(s(b.onHand)))?"held":"none";
  out.push({code:s(rows[0].productCode),why,waiting:waiting.filter(r=>isBatchOf(rows[0],r.productCode))});
 }
 for(const r of waiting){const k=s(r.productCode).toUpperCase();if(k&&!list(stock).some(b=>isBatchOf(b,k))&&!out.some(o=>o.code.toUpperCase()===k))out.push({code:s(r.productCode),why:"never",waiting:waitFor(k)});}
 for(const m of never)if(!out.some(o=>m.names.includes(o.code.toUpperCase())))out.push({code:m.code,why:"never",waiting:[]});
 return out;
}
/** Said when a list the page needs for the medicines never received could not be read. */
export const LEVELS_NOT_READ:[string,string]=["The reorder levels could not be read: a medicine that was never received may be missing here.","Les seuils de réapprovisionnement n’ont pas pu être lus : un médicament jamais reçu peut manquer ici."];
/** Medicines that are asked for and not in stock, with others of the same group from the approved catalogue. */
export function OutOfStockPage({lang,get,medicine}:{lang:Lang;get:PharmacyGet;medicine:((code:unknown)=>string)&{entries?:Omit<Entry,"form">[];state?:string}}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];useFacilityProfile();
 const [catalogue,setCatalogue]=useState<CatalogueEntry[]|null>(null);
 useEffect(()=>{let live=true;void getCatalogue().then(c=>{if(live)setCatalogue(c);}).catch(()=>{if(live)setCatalogue([]);});return()=>{live=false;};},[]);
 const sameGroup=(code:string):string[]=>{if(!catalogue?.length)return[];const name=medicine(code).toLowerCase();const self=catalogue.find(c=>c.title.toLowerCase().includes(name)||name.includes(c.title.toLowerCase()));if(!self)return[];return catalogue.filter(c=>c.stockClass===self.stockClass&&c.available>0&&c.stockItemId!==self.stockItemId).map(c=>c.title);}
 const [tick,setTick]=useState(0),[ask,setAsk]=useState<DrawerAsk|null>(null);
 const stock=useRead<Row[]>(get,"stock",tick),queue=useRead<Row[]>(get,"queue",tick);
 const today=facilityToday();
 const refs=useRead<Row>(get,"medicine-reference/active",tick),entries=medicine.entries;
 const never=useMemo(()=>stock&&refs&&entries?neverReceived(entries,list(stock),list(refs.references),today):[],[stock,refs,entries,today]);
 const rows=useMemo(()=>stock&&queue!==null?outOfStock(stock,queue||[],today,never):[],[stock,queue,today,never]);
 const waiters=rows.flatMap(r=>r.waiting.map(w=>s(w.patientRef))),names=usePatientNames(waiters,waiters.length);
 const [q,setQ]=useState("");
 const shown=rows.filter(r=>!q||medicine(r.code).toLowerCase().includes(q.toLowerCase()));
 const person=(w:Row)=>rowName(w,names,lang);
 return <div className={css.page} data-pharmacy-page="out-of-stock" lang={lang}>
  {/* Drawn as the Out of stock tab of Stock & Expiry: the two list buttons, then the tabs Needs attention and Out of stock. */}
  <h1>{y.stockTitle}</h1>
  <div className={css.bar}>
   <Link className={css.b} href={stockViewHref("expiry")}><CalendarClock aria-hidden="true"/><span>{y.expiryList}</span></Link>
   <Link className={css.b} href={stockViewHref("count")}><ClipboardCheck aria-hidden="true"/><span>{y.stockCount}</span></Link></div>
  <nav className={css.bar} aria-label={y.outTitle}><Link className={css.b} href={screenPath("M13-S06")}>{y.needsAttention}</Link>
   <Link className={css.b+" "+css.p} href={stockViewHref("out")} aria-current="page">{y.outOfStock}{stock&&queue!==null?" ("+rows.length+")":""}</Link></nav>
  {(stock===false||queue===false)&&<Retry x={x} lang={lang} onRetry={()=>setTick(n=>n+1)}/>}
  {stock===null||queue===null?<StateMessage kind="loading" message={x.loading} lang={lang}/>:<>
   {(refs===false||medicine.state==="failed"||medicine.state==="refused")&&<Note tone="r" icon={AlertTriangle}>{LEVELS_NOT_READ[lang==="fr"?1:0]}</Note>}
   <div className={css.bar}><Search y={y} value={q} onChange={setQ}/></div>
   <Table caption={y.outTitle} head={y.outCols} none={y.nothing} rows={shown.map(r=>{const m=medicineHref(r.code);return [
    m?<Link key="m" className={css.med} href={m}>{medicine(r.code)}</Link>:<b key="m">{medicine(r.code)}</b>,y.why[r.why],
    r.waiting.length?<span key="w">{r.waiting.map((w,i)=>{const h=prescriptionHref(w.orderRef);return <span key={i}>{i>0&&<br/>}{h?<Link className={css.med} href={h}>{person(w)}</Link>:<b>{person(w)}</b>} × {quantityWords(w.quantity,w.unit,lang)}</span>;})}</span>:y.nobody,
    <span key="a">{r.waiting.length>0&&<Btn x={x} icon={Replace} label={y.substitute} href={screenPath("M13-S02")+"?view="+SUBSTITUTION_VIEW} onGo={()=>stashOrder(r.waiting[0])}/>} <Btn x={x} icon={ShoppingCart} label={y.request} onClick={()=>setAsk(a=>({n:(a?.n??0)+1,kind:"request",code:r.code}))}/>
     <br/><span className={css.g}>{y.sameGroup} {catalogue===null?x.loading:sameGroup(r.code).length?sameGroup(r.code).join(", "):y.sameGroupNone}</span></span>];})}/>
   <p className={css.g+" "+css.note}>{y.outFoot}</p>
   {ask&&<Suspense fallback={null}><PharmacyDrawers ask={ask} onChanged={()=>setTick(n=>n+1)}/></Suspense>}
  </>}
 </div>;
}

// ---------------- Stock count ----------------
const COUNT_STATUS:Record<string,string>={COUNTING:"Counting",NEEDS_REASONS:"Needs reasons",WAITING_APPROVAL:"Waiting approval",APPROVED:"Approved",REJECTED:"Rejected"};
/** Stock count: start, enter what was counted, give a reason for each difference, decide. The stock changes only through the decision. */
export function StockCountPage({lang,get,medicine,records=true,approve=true}:{/** May count. */records?:boolean;/** May decide on a count. */approve?:boolean;lang:Lang;get:PharmacyGet;medicine:MedicineWords}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];
 const [tick,setTick]=useState(0);
 const counts=useRead<Row[]>(get,"counts",tick);
 const stock=useRead<Row[]>(get,"stock",tick);
 const [chip,setChip]=useState(0),[q,setQ]=useState("");
 const [scope,setScope]=useState("");
 // The drawn drawers: start a count, give the reasons, decide on the adjustment.
 const [panel,setPanel]=useState<""|"start"|"reasons"|"decide">(""),me=useCurrentStaff();
 const [openId,setOpenId]=useState("");const two=useSecondPerson();
 const detail=useRead<Row>(get,openId?"counts/"+openId:null,tick);
 const [values,setValues]=useState<Record<string,string>>({});
 const [reasons,setReasons]=useState<Record<string,string>>({});
 const [narrative,setNarrative]=useState("");
 const reasonCfg=useRead<Row[]>(get,"config/COUNT_REASONS",tick);
 const reasonCodes: {code:string;label:string}[] = (()=>{const active=list(reasonCfg||[]).find(r=>s(r.status)==="ACTIVE"&&s(r.configKey)==="DEFAULT");if(active){try{const b=(typeof active.body==="string"?JSON.parse(active.body):active.body) as Row;if(Array.isArray(b?.codes)&&b.codes.length)return b.codes.map(c=>({code:String(c),label:stateLabel(String(c),lang)}));}catch{}}return COUNT_REASON_FALLBACK.map(([code,en,fr])=>({code,label:lang==="fr"?fr:en}));})();
 const [err,setErr]=useState(""),[notice,setNotice]=useState("");
 const [doc,setDoc]=useState<DocId|null>(null);
 const staff=useStaffNames(),who=(id:unknown)=>s(id)?staffName(staff,s(id),lang):"—";
 const today=facilityToday();
 const intents=useRef<Record<string,string>>({});
 const post=async(route:string,body:Record<string,unknown>)=>{
  const intent=route+" "+JSON.stringify(body);
  const key=intents.current[intent]??(intents.current[intent]=uuidV4());
  const r=await bff<Row>("pharmacy","POST",route,{body,idempotencyKey:key});
  if(r.ok||(r.status!==0&&r.status!==502&&r.status!==503&&r.status!==504))delete intents.current[intent];
  if(!r.ok){setErr(r.error==="approver_must_be_independent"?y.otherPerson:refusalWords(r.error,lang));return null;}
  setErr("");return r.data??{};
 };
 // A place on the page is written in words (Main shelves), never as its code.
 const place=(code:unknown)=>stateLabel(code,lang);
 const products=[...new Set(list(stock||[]).map(r=>s(r.productCode)).filter(Boolean))];
 const shelves=[...new Set(list(stock||[]).flatMap(r=>[s(r.locationCode),...list(r.balances).map(b=>s(b.locationCode))]).filter(Boolean))].sort();
 const rows=list(counts||[]).filter(r=>chip===0||s(r.status)===["COUNTING","NEEDS_REASONS","WAITING_APPROVAL","APPROVED","REJECTED"][chip-1])
  .filter(r=>!q||(countScope(r,medicine,lang)+" "+s(r.countId)).toLowerCase().includes(q.toLowerCase()));
 const statusWord=(st:string)=>lang==="fr"?({"Counting":"En cours","Needs reasons":"Motifs à donner","Waiting approval":"En attente d’approbation","Approved":"Approuvé","Rejected":"Refusé"} as Record<string,string>)[COUNT_STATUS[st]??st]??COUNT_STATUS[st]??st:COUNT_STATUS[st]??st;
 const reasonWord=(c:unknown)=>s(c)?reasonCodes.find(r=>r.code===s(c))?.label??stateLabel(s(c),lang):"—";
 const lineKey=(l:Row)=>s(l.batchId)+"|"+s(l.locationCode);
 const detailRow=detail?detail:null;const lines=list(detailRow?.lines);
 const startCount=async()=>{
  const shelf=scope.startsWith("shelf:")?scope.slice(6):null;
  const made=await post("counts",{productCode:shelf||!scope?null:scope,locationCode:shelf});
  if(!made)return;
  setNotice(y.countStarted);setPanel("");setTick(n=>n+1);
  // The count that was just started opens at once: nobody looks for it in the list.
  const id=s(made.countId).toLowerCase();if(id){setValues({});setReasons({});setNarrative("");setOpenId(id);}
 };
 // The lines whose place changed since the count began (given, received or moved). The service says which, never how much: the count stays blind.
 const movedOf=(d:Row|null)=>list(d?.lines).filter(l=>l.moved===true),movedWords=(l:Row)=>medicine(l.productCode)+" "+s(l.batchNo)+" ("+place(l.locationCode)+")",moved=movedOf(detailRow);
 const submit=async()=>{
  const body={lines:lines.map(l=>({batchId:s(l.batchId),locationCode:s(l.locationCode),countedQuantity:values[lineKey(l)]??"",reasonCode:(reasons[lineKey(l)]||"").trim()||null}))};
  const unclear=body.lines.map(l=>askClearNumber(l.countedQuantity,lang==="fr")).find(Boolean);if(unclear)return setErr(unclear);
  if(body.lines.some(l=>!/^[0-9]+(\.[0-9]+)?$/.test(l.countedQuantity)))return setErr(y.fillCounted);
  // Read once more just before sending: a line that moved since the screen was read is shown first, and the next press sends.
  const now=await bff<Row>("pharmacy","GET","counts/"+openId),fresh=now.ok?movedOf(now.data):[],seen=new Set(moved.map(lineKey));
  if(fresh.some(l=>!seen.has(lineKey(l)))){setTick(n=>n+1);return setErr(y.countMoved+fresh.map(movedWords).join(", "));}
  const sent=await post("counts/"+openId+"/submit",body);
  // Differences need a reason: the form for it is on the page as soon as the count is saved.
  if(sent){setNotice(y.countSaved);setTick(n=>n+1);if(s(sent.status)==="NEEDS_REASONS")setPanel("reasons");}
 };
 const giveReasons=async()=>{
  const diffs=lines.filter(l=>Number(s(l.variance)||0)!==0);
  const body={lines:diffs.map(l=>({batchId:s(l.batchId),locationCode:s(l.locationCode),countedQuantity:s(l.countedOnHand),reasonCode:(reasons[lineKey(l)]||s(l.reasonCode)).trim()||null,reasonNote:narrative.trim()||null}))};
  if(diffs.length&&narrative.trim().length<5||narrative.length>500)return setErr(y.fillReasons);
  if(body.lines.some(l=>!l.reasonCode))return setErr(y.fillReasons);
  if(await post("counts/"+openId+"/reasons",body)){setPanel("");setNotice(y.countSaved);setTick(n=>n+1);}
 };
 const decide=async(approve:boolean)=>{
  if(await post("counts/"+openId+"/decision",{approve,note:null})){setPanel("");setNotice(y.decisionSaved);setTick(n=>n+1);}
 };
 const dstatus=s(detailRow?.status);
 const show=(p:"start"|"reasons"|"decide")=>()=>{setErr("");setNotice("");setPanel(p);};
 // Nobody approves their own count unless the hospital says one person is enough (the service decides): the person who counted reads why instead of a button.
 const mine=two.stock&&!!me&&[detailRow?.startedBy,detailRow?.submittedBy].some(id=>s(id).toLowerCase()===me.toLowerCase());
 return <div className={css.page} data-pharmacy-page="stock-count" lang={lang}>
  <h1>{y.countTitle}</h1>
  {notice&&<p role="status">{notice}</p>}
  {counts===false&&<Retry x={x} lang={lang} onRetry={()=>setTick(n=>n+1)}/>}
  {!openId?<>
  <div className={css.bar}><Back href={screenPath("M13-S06")} label={y.backStock}/>{records&&<Btn x={x} primary icon={ClipboardPlus} label={y.startCount} onClick={show("start")}/>}</div>
  <p className={css.g+" "+css.lead}>{y.countLead} {y.countGap}</p>
  <div className={css.bar}><input className={css.q} type="search" aria-label={y.search} placeholder={y.searchPlaceholder} value={q} onChange={e=>setQ(e.target.value)}/></div>
  <div className={css.bar} role="group" aria-label={y.countFilters}>{y.countChips.map((c,i)=><button key={c} type="button" className={css.b+(chip===i?" "+css.p:"")} aria-pressed={chip===i} onClick={()=>setChip(i)}>{c}{counts?` (${i===0?list(counts).length:list(counts).filter(r=>s(r.status)===["COUNTING","NEEDS_REASONS","WAITING_APPROVAL","APPROVED","REJECTED"][i-1]).length})`:""}</button>)}</div>
  <Table caption={y.countTitle} head={y.countCols} none={counts===null?x.loading:y.nothing} rows={rows.map(r=>[s(r.countId).slice(0,8).toUpperCase(),countScope(r,medicine,lang),at(r.startedAt,"date"),who(r.startedBy),s(r.lineCount),r.differenceCount==null?"—":s(r.differenceCount),
   <Tag key="t" tone={s(r.status)==="APPROVED"?"Given":s(r.status)==="REJECTED"?"Counselling":"Pending"}>{statusWord(s(r.status))}</Tag>,
   <Btn key="o" x={x} icon={FolderOpen} label={y.openCount} onClick={()=>{setErr("");setNotice("");setOpenId(s(r.countId).toLowerCase());setValues({});setReasons({});setNarrative("");}}/>])}/>
  </>:<>
  <div className={css.bar}><button type="button" className={css.b} onClick={()=>{setOpenId("");setErr("");setNotice("");}}><ArrowLeft aria-hidden="true"/><span>{y.allCounts}</span></button>
   {detailRow&&<span><b>{openId.slice(0,8).toUpperCase()}</b> · {countScope(detailRow,medicine,lang)} · {y.countedBy} {who(detailRow.submittedBy??detailRow.startedBy)} · {at(detailRow.startedAt)} <Tag tone={dstatus==="APPROVED"?"Given":dstatus==="REJECTED"?"Counselling":"Pending"}>{statusWord(dstatus)}</Tag></span>}</div>
  {detail===null&&<StateMessage kind="loading" message={x.loading} lang={lang}/>}
  {detail===false&&<Retry x={x} lang={lang} onRetry={()=>setTick(n=>n+1)}/>}
  {detailRow&&<>
   {dstatus==="COUNTING"&&<Note tone="n" icon={EyeOff}>{y.countLead}</Note>}
   {dstatus==="COUNTING"&&moved.length>0&&<Note tone="r" icon={AlertTriangle}>{y.countMoved}{moved.map(movedWords).join(", ")}</Note>}
   <Table caption={y.countTitle} head={dstatus==="COUNTING"?[y.medicine,y.batchLabel,y.location,y.expiry,y.counted]:[y.medicine,y.batchLabel,y.location,y.expiry,y.expected,y.counted,y.variance,y.reason]}
    none={x.none} rows={lines.map(l=>dstatus==="COUNTING"
     ?[medicine(l.productCode),s(l.batchNo),place(l.locationCode),showDay(l.expiryDate),<span key="c"><input className={css.q} inputMode="decimal" aria-label={y.counted+" · "+medicine(l.productCode)+" "+s(l.batchNo)} value={values[lineKey(l)]??""} onChange={e=>setValues(v=>({...v,[lineKey(l)]:e.target.value}))}/>{medicine.packs(l.productCode,values[lineKey(l)])&&<small className={css.g}> {medicine.packs(l.productCode,values[lineKey(l)])}</small>}</span>]
     :[medicine(l.productCode),s(l.batchNo),place(l.locationCode),showDay(l.expiryDate),quantityWords(l.expectedOnHand,"",lang),quantityWords(l.countedOnHand,"",lang),(Number(s(l.variance)||0)>0?"+":"")+quantityWords(l.variance,"",lang),reasonWord(l.reasonCode)])}/>
   {dstatus!=="COUNTING"&&panel===""&&err&&<p className={css.err} role="alert">{err}</p>}
   {dstatus==="COUNTING"&&<div className={css.err} role="alert">{err}</div>}
   {records&&dstatus==="NEEDS_REASONS"&&<div className={css.bar}><Btn x={x} primary icon={Send} label={y.giveReasons} onClick={show("reasons")}/></div>}
   {dstatus==="WAITING_APPROVAL"&&(mine?<Note tone="r" icon={Users}>{y.ownCount}</Note>:!approve?<p className={css.g}>{lang==="fr"?"Le pharmacien approuve.":"The pharmacist approves."}</p>:<div className={css.bar}><Btn x={x} primary icon={ClipboardCheck} label={y.decideCount} onClick={show("decide")}/></div>)}
   {s(detailRow.decidedBy)&&<p className={css.g}>{y.decidedBy} {who(detailRow.decidedBy)} · {statusWord(dstatus)}</p>}
   <div className={css.bar}>
    {records&&dstatus==="COUNTING"&&<Btn x={x} primary icon={Send} label={y.submitCount} onClick={()=>void submit()}/>}
    <Btn x={x} icon={Printer} label={y.countSheet} onClick={()=>setDoc("countsheet")}/>
    {dstatus!=="COUNTING"&&<Btn x={x} icon={Printer} label={y.varianceReport} onClick={()=>setDoc("variance")}/>}
   </div></>}
  </>}
  {panel==="start"&&<SideDrawer y={y} title={y.startTitle} err={err} onClose={()=>setPanel("")}>
   <label className={css.f}>{y.chooseScope}<select value={scope} onChange={e=>setScope(e.target.value)}><option value="">{y.allStock}</option>{shelves.map(l=><option key={"shelf:"+l} value={"shelf:"+l}>{(lang==="fr"?"Rayon : ":"Shelf: ")+place(l)}</option>)}{products.map(p=><option key={p} value={p}>{medicine(p)}</option>)}</select></label>
   <div className={css.bar}><Btn x={x} primary icon={ClipboardCheck} label={y.startButton} onClick={()=>void startCount()}/></div></SideDrawer>}
  {panel==="reasons"&&detailRow&&<SideDrawer y={y} title={y.giveReasons} err={err} onClose={()=>setPanel("")}>
   {lines.filter(l=>Number(s(l.variance)||0)!==0).map(l=><label key={lineKey(l)} className={css.f}>{medicine(l.productCode)} · {s(l.batchNo)} · {y.expected} {quantityWords(l.expectedOnHand,"",lang)}, {y.counted} {quantityWords(l.countedOnHand,"",lang)}
    <select value={reasons[lineKey(l)]??s(l.reasonCode)} onChange={e=>setReasons(v=>({...v,[lineKey(l)]:e.target.value}))}><option value="">{y.chooseWord}</option>{reasonCodes.map(c=><option key={c.code} value={c.code}>{c.label}</option>)}</select></label>)}
   <label className={css.f}>{y.narrative}<textarea rows={3} maxLength={500} value={narrative} onChange={e=>setNarrative(e.target.value)}/></label>
   <div className={css.bar}><Btn x={x} primary icon={Send} label={y.giveReasons} onClick={()=>void giveReasons()}/></div></SideDrawer>}
  {panel==="decide"&&detailRow&&<SideDrawer y={y} title={y.decideCount} err={err} onClose={()=>setPanel("")}>
   <Table caption={y.variance} head={[y.medicine,y.batchLabel,y.expected,y.counted,y.variance,y.reason]} none={x.none} rows={lines.filter(l=>Number(s(l.variance)||0)!==0).map(l=>[medicine(l.productCode),s(l.batchNo),quantityWords(l.expectedOnHand,"",lang),quantityWords(l.countedOnHand,"",lang),quantityWords(l.variance,"",lang),reasonWord(l.reasonCode)])}/>
   {/* One press decides, as for every other approval of the pharmacy. */}
   <div className={css.bar}><Btn x={x} primary icon={ClipboardCheck} label={y.approveWord} onClick={()=>void decide(true)}/><Btn x={x} icon={X} label={y.rejectWord} onClick={()=>void decide(false)}/></div></SideDrawer>}
  {doc&&detail&&typeof detail==="object"&&<DocPreview docId={doc} lang={lang} onClose={()=>setDoc(null)} data={{count:detail as Row,med:medicine,person:v=>who(v),today}}/>}
 </div>;
}

// ---------------- Interaction list ----------------
type Version={kind:string;version:number;status:string;evidenceRef:string;proposedBy:string;proposedByMe?:boolean;ownProposalAllowed?:boolean;approvedBy:string|null;payload?:Row};
/**
 * The approved list of medicine pairs that must not or should not go together, its versions and the proposals to change it. A list that could not be
 * read is said and blocks new proposals.
 */
export function InteractionListPage({lang}:{lang:Lang}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];
 const [rows,setRows]=useState<Version[]|null>(null),[error,setError]=useState(""),[tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setRows(null);setError("");
  void medicationCall<{items:Version[]}>("GET","configList").then(r=>{if(!live)return;if(r.ok)setRows((r.data.items??[]).filter(v=>v.kind==="M08_INTERACTION_CONTENT"));else{setRows([]);setError(serverMessage(r.error,lang));}});
  return()=>{live=false;};},[tick,lang]);
 const staff=useStaffNames(),who=(id:string|null)=>id?staffName(staff,id,lang):"—";
 const active=rows?.find(v=>v.status==="ACTIVE"),draft=rows?.some(v=>v.status!=="ACTIVE"&&v.status!=="REJECTED"&&v.status!=="RETIRED");
 // The ACTIVE pairs themselves (display read): formulary entry ids resolved to names from the approved formulary list.
 type Pair={a:string[];b:string[];severity:string;code:string;action:string};
 const [pairs,setPairs]=useState<Pair[]|null>(null),[pairNames,setPairNames]=useState<Record<string,string>>({}),[namesUnread,setNamesUnread]=useState(false),[pairsUnread,setPairsUnread]=useState(false);
 // The reasons of the list in force go with every new version: a version without them would take them away.
 const [reasons,setReasons]=useState<string[]>([]);
 const fr=lang==="fr",listUnread=pairsUnread&&(rows===null||!!active||!!error);// with no approved version there is no list to read
 useEffect(()=>{let live=true;setPairs(null);setPairsUnread(false);
  void medicationCall<{status:string;contentVersion:number|null;pairs:Pair[];overrideReasonCodes?:string[]}>("GET","interactionList").then(r=>{if(!live)return;setPairs(r.ok?(r.data.pairs??[]):[]);setReasons(r.ok?(r.data.overrideReasonCodes??[]):[]);setPairsUnread(!r.ok);});
  return()=>{live=false;};},[tick]);
 useEffect(()=>{let live=true;
  const unread=()=>{if(live)setNamesUnread(true);};setNamesUnread(false);
  void (async()=>{try{
   const map:Record<string,string>={};
   for(let page=0;page<50;page++){
    const r=await fetch("/api/content/proxy/formulary?size=100&page="+page,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
    const body=r.ok?await r.json() as {items?:Row[];total?:number}:null;
    if(!body||!Array.isArray(body.items)){unread();return;}
    for(const e of body.items){const nm=s(e.productDisplayEn)||s(e.productDisplayFr)||s(e.productCode);if(nm)map[s(e.id).toLowerCase()]=nm+(e.formulation?" · "+s(e.formulation):"");}
    if(body.items.length<100||(typeof body.total==="number"&&Object.keys(map).length>=body.total))break;
   }
   if(live)setPairNames(map);
  }catch{unread();}})();
  return()=>{live=false;};},[tick]);
 const entryName=(id:string)=>pairNames[id.toLowerCase()]||(fr?(namesUnread?"Nom non lu":"Médicament sans nom"):namesUnread?"Name not read":"Medicine without a name");
 const [showPropose,setShowPropose]=useState(false),[pairA,setPairA]=useState(""),[pairB,setPairB]=useState(""),[pairSev,setPairSev]=useState("MAJOR"),[pairAct,setPairAct]=useState("INFORM"),[pairCode,setPairCode]=useState(""),[pairEv,setPairEv]=useState(""),[ixNotice,setIxNotice]=useState("");
 const entryIds=Object.keys(pairNames);
 const [retireTarget,setRetireTarget]=useState<Pair|null>(null);
 // Search, state and severity chips, pages; the confirmation before a version is approved or the list is retired; the error line of the drawer.
 const me=useCurrentStaff(),[q,setQ]=useState(""),[chip,setChip]=useState(""),[page,setPage]=useState(0),[confirm,setConfirm]=useState<{v:Version;approve:boolean}|null>(null),[ixErr,setIxErr]=useState("");
 const pairText=(p:Pair)=>[...(p.a??[]),...(p.b??[])].map(entryName).join(" + ");
 /** Nobody approves pairs they cannot read: the waiting pairs, the list in force and the names must all be here. */
 const canRead=(v:Version)=>!!waitingPairs(v.payload)&&pairs!==null&&!listUnread&&!namesUnread&&entryIds.length>0;
 const found=(pairs??[]).filter(p=>!q||(pairText(p)+" "+(x.severity[p.severity]??p.severity)+" "+p.code).toLowerCase().includes(q.toLowerCase()));
 const SEVERITIES=["CONTRAINDICATED","MAJOR","MODERATE","MINOR"],shownPairs=found.filter(p=>!chip||p.severity===chip);
 const PER=10,pages=Math.max(1,Math.ceil(shownPairs.length/PER)),pg=Math.min(page,pages-1);
 const closeDrawer=()=>{setShowPropose(false);setRetireTarget(null);setConfirm(null);setIxErr("");};
 const proposePairs=async(next:Pair[])=>{const r=await medicationCall("POST","configPropose",{kind:"M08_INTERACTION_CONTENT",payload:{pairs:next,overrideReasonCodes:reasons},evidenceRef:pairEv.trim()});if(r.ok){setIxNotice(y.pairProposed);closeDrawer();setTick(n=>n+1);}else setIxErr(serverMessage(r.error,lang));};
 const submitPropose=()=>{if(!pairA||!pairB||pairA===pairB||!/^[A-Z][A-Z0-9_]{2,63}$/.test(pairCode.trim())||pairEv.trim().length<6||(pairs??[]).some(p=>p.a.includes(pairA)&&p.b.includes(pairB)||p.a.includes(pairB)&&p.b.includes(pairA))){setIxErr(y.fillPair);return;}void proposePairs([...(pairs??[]),{a:[pairA],b:[pairB],severity:pairSev,code:pairCode.trim(),action:pairAct}]);};
 const retirePair=(p:Pair)=>{if(pairEv.trim().length<6){setIxErr(y.pairEvidence);return;}void (async()=>{const r=await medicationCall("POST","configPropose",{kind:"M08_INTERACTION_CONTENT",payload:{pairs:(pairs??[]).filter(q=>!(q.a.join()===p.a.join()&&q.b.join()===p.b.join())),overrideReasonCodes:reasons},evidenceRef:pairEv.trim()});if(!r.ok){setIxErr(serverMessage(r.error,lang));return;}closeDrawer();setIxNotice(y.removalProposed);setTick(n=>n+1);})();};
 const decideVersion=async(v:Version,approve:boolean)=>{const subject="interactions-"+v.version;const r=approve?await medicationCall("POST","configApprove/"+subject,{}):await medicationCall("POST","configRetire/"+subject,{});if(!r.ok){setIxErr(serverMessage(r.error,lang));return;}closeDrawer();setIxNotice(approve?y.versionApproved:y.listRetired);setTick(n=>n+1);};
 return <div className={css.page} data-pharmacy-page="interactions" lang={lang}>
  <h1>{y.ixTitle}</h1>
  <div className={css.bar}><Back href={screenPath("M08-S04")} label={y.backRelease}/><Btn x={x} primary icon={Plus} label={y.proposePair} onClick={()=>{setIxErr("");setIxNotice("");setShowPropose(true);}} off={!!draft||pairs===null||listUnread}/></div>
  {ixNotice&&<p role="status">{ixNotice}</p>}
  {(showPropose||retireTarget)&&<SideDrawer y={y} title={retireTarget?y.retirePair:y.proposePair} err={ixErr} onClose={closeDrawer}>
   {!retireTarget&&<><label className={css.f}>{y.pairFirst}<select className={css.q} aria-label={y.pairFirst} value={pairA} onChange={e=>setPairA(e.target.value)}><option value="">{y.pairFirst}…</option>{entryIds.map(id=><option key={id} value={id}>{entryName(id)}</option>)}</select></label>
   <label className={css.f}>{y.pairSecond}<select className={css.q} aria-label={y.pairSecond} value={pairB} onChange={e=>setPairB(e.target.value)}><option value="">{y.pairSecond}…</option>{entryIds.map(id=><option key={id} value={id}>{entryName(id)}</option>)}</select></label>
   <label className={css.f}>{y.pairSeverity}<select className={css.q} aria-label={y.pairSeverity} value={pairSev} onChange={e=>setPairSev(e.target.value)}>{SEVERITIES.map(v=><option key={v} value={v}>{x.severity[v]}</option>)}</select></label>
   <label className={css.f}>{y.pairAction}<select className={css.q} aria-label={y.pairAction} value={pairAct} onChange={e=>setPairAct(e.target.value)}>{["BLOCK","OVERRIDE_REQUIRED","INFORM"].map(v=><option key={v} value={v}>{y.act[v]}</option>)}</select></label>
   <label className={css.f}>{y.pairCode}<input className={css.q} aria-label={y.pairCode} value={pairCode} onChange={e=>setPairCode(e.target.value)}/></label></>}
   {retireTarget&&<p><b>{[...retireTarget.a,...retireTarget.b].map(entryName).join(" + ")}</b></p>}
   <label className={css.f}>{y.pairEvidence}<input className={css.q} aria-label={y.pairEvidence} value={pairEv} onChange={e=>setPairEv(e.target.value)}/></label>
   <div className={css.bar}>{retireTarget?<Btn x={x} primary icon={List} label={y.proposeRemoval} onClick={()=>retirePair(retireTarget)}/>:<Btn x={x} primary icon={Plus} label={y.proposePair} onClick={submitPropose}/>}</div>
   <p className={css.g}>{y.anotherApproves}.</p>
  </SideDrawer>}
  {confirm&&<SideDrawer y={y} title={confirm.approve?y.approveVersion+" · "+y.version+" "+confirm.v.version:y.retireListTitle} err={ixErr} onClose={closeDrawer}>
   {!confirm.approve&&<Note tone="r" icon={AlertTriangle}>{y.retireListWarn}</Note>}
   <p>{y.version} {confirm.v.version} · {y.evidence} {confirm.v.evidenceRef||"—"}</p>
   {confirm.approve&&(canRead(confirm.v)?<Table caption={y.pairsWord} head={[fr?"Changement":"Change",fr?"Paire":"Pair",fr?"Gravité":"Severity",fr?"Effet":"What happens"]} none={x.none} rows={pairChanges(pairs??[],waitingPairs(confirm.v.payload)??[]).map(c=>[PAIR_CHANGES[c.change][fr?1:0],pairText(c.pair),x.severity[c.pair.severity]??c.pair.severity,y.act[c.pair.action]??c.pair.action])}/>
    :<Note tone="r" icon={AlertTriangle}>{fr?"Les paires de cette version, la liste en vigueur ou les noms des médicaments ne sont pas lus : elle ne peut pas être approuvée.":"The pairs of this version, the list in force or the medicine names are not read, so it cannot be approved."}</Note>)}
   <div className={css.bar}><Btn x={x} primary icon={confirm.approve?ClipboardCheck:List} label={confirm.approve?y.approveWord:y.retireWord} off={confirm.approve&&!canRead(confirm.v)} onClick={()=>void decideVersion(confirm.v,confirm.approve)}/></div>
  </SideDrawer>}
  {error&&<StateMessage kind="error" message={error} lang={lang} action={<button type="button" className={css.b} onClick={()=>setTick(n=>n+1)}>{x.retry}</button>}/>}
  {rows===null?<StateMessage kind="loading" message={x.loading} lang={lang}/>:<>
   {!error&&!active&&<Note tone="r" icon={AlertTriangle}>{y.noList}</Note>}
   {(listUnread||namesUnread)&&<Note tone="r" icon={AlertTriangle}><span role="alert">{listUnread?(fr?"Les paires de la liste approuvée n’ont pas pu être lues. Aucune proposition n’est possible tant qu’elles ne sont pas affichées.":"The pairs of the approved list could not be read. Nothing can be proposed until they are shown."):fr?"Les noms des médicaments n’ont pas pu être lus. N’approuvez et ne retirez aucune liste avant que les noms s’affichent.":"The medicine names could not be read. Do not approve or retire a list until the names are shown."}</span> <button type="button" className={css.b} onClick={()=>setTick(n=>n+1)}>{x.retry}</button></Note>}
   <div className={css.bar}><Search y={y} value={q} onChange={v=>{setQ(v);setPage(0);}}/>
    {["",...SEVERITIES].map(c=><button key={c||"all"} type="button" className={css.b+(chip===c?" "+css.p:"")} aria-pressed={chip===c} onClick={()=>{setChip(c);setPage(0);}}>{c?x.severity[c]:y.sevAll}{pairs?` (${c?found.filter(p=>p.severity===c).length:found.length})`:""}</button>)}</div>
   <Table caption={y.ixTitle} head={y.pairCols} none={pairs===null?x.loading:listUnread?(fr?"Non lu":"Not read"):q||chip?y.nothing:x.none} rows={shownPairs.slice(pg*PER,pg*PER+PER).map(p=>[pairText(p),
    <Tag key="s" tone={p.severity==="CONTRAINDICATED"||p.severity==="MAJOR"?"Urgent":p.severity==="MODERATE"?"Pending":"Normal"}>{x.severity[p.severity]??p.severity}</Tag>,
    y.act[p.action]??p.action,p.code,active?active.evidenceRef||"—":"—",active?y.version+" "+active.version:"—",
    <Tag key="t" tone="Given">{y.state.ACTIVE}</Tag>,<Btn key="r" x={x} icon={List} label={y.retirePair} off={!!draft} onClick={()=>{setIxErr("");setIxNotice("");setRetireTarget(p);}}/>])}/>
   <Pager y={y} page={pg} pages={pages} shown={shownPairs.length} total={(pairs??[]).length} go={setPage}/>
   {pairs!==null&&pairs.length===0&&<p className={css.g+" "+css.note}>{y.pairsGap}</p>}
   <Card title={y.versions}>{rows.length?rows.map(v=><div key={v.version} className={css.line}>
    <span><b>{y.version} {v.version}</b> · {y.state[v.status]??(v.status==="DRAFT"?y.state.PROPOSED:stateLabel(v.status,lang))}{v.status==="ACTIVE"&&pairs?" · "+pairs.length+" "+y.pairsWord:""} · {y.evidence} {v.evidenceRef||"—"}<br/><span className={css.g}>{y.proposedBy} {who(v.proposedBy)}{v.approvedBy?" · "+y.approvedBy+" "+who(v.approvedBy):""}</span></span>
    <span>{v.status==="ACTIVE"?<Btn x={x} icon={List} label={y.retireList} onClick={()=>{setIxErr("");setConfirm({v,approve:false});}}/>
     :v.status!=="RETIRED"&&v.status!=="REJECTED"?(v.ownProposalAllowed!==true&&(v.proposedByMe===true||me&&v.proposedBy.toLowerCase()===me.toLowerCase())?<span className={css.g}>{y.anotherApproves}</span>:<Btn x={x} primary icon={Users} label={y.approveVersion} onClick={()=>{setIxErr("");setConfirm({v,approve:true});}}/>):null}</span></div>)
    :<p className={css.g}>{y.noVersion}</p>}</Card>
   <p className={css.g+" "+css.foot}>{y.ixFoot}</p>
  </>}
 </div>;
}

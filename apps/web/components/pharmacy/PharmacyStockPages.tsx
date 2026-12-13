"use client";
/**
 * The stock pages added to the owner's pharmacy drawing (5-pharmacy.html, 13 December 2026, approved): the expiry list, one batch's
 * expiry page, out of stock, the stock count and the interaction list, copied block for block with the same drawn rules as the
 * prescription and drug pages (pharmacy-detail.module.css).
 * Every figure is a real read under the pharmacist's own sign-in: the pharmacy service's stock, batch, movements and queue, and the
 * medication service's list of interaction-list versions. What no service gives yet keeps its drawn place and says "Not available yet":
 * prices and value at risk, supplier, return to supplier, use-first marks, the dispensing of one batch, pharmacy stock counts, and the
 * pairs inside the approved interaction list. The drawing's sample pairs, prices and counts are never shown: they are not clinical data.
 */
import Link from "next/link";
import {useEffect,useMemo,useState,type ReactNode} from "react";
import {AlertTriangle,ArrowLeft,ArrowUpCircle,CalendarClock,ChevronLeft,ChevronRight,ClipboardCheck,ClipboardPlus,Clock,FolderOpen,Info,List,Lock,Plus,Printer,Replace,ShoppingCart,Tag as TagIcon,Trash2,Truck,Users} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile,facilityToday} from "../../lib/facility-profile";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {serverMessage} from "../../lib/clinical/server-message";
import {medicationCall} from "../../lib/medication/client";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {addDecimals,showDay,usableBatch} from "../record-detail/medicine-links.mjs";
import {StateMessage} from "../dashboards/kit";
import {stashOrder} from "./task-context";
import {batchHref,medicineHref,prescriptionHref,stockViewHref} from "./detail-links";
import {Btn,Card,Kv,Note,NotYet,PHARMACY_DETAIL_TEXT,Retry,Table,Tag,Two,useRead,type PharmacyGet,type Tone} from "./PharmacyDetailPages";
import css from "./pharmacy-detail.module.css";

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
  valueAtRisk:"Value at risk:",unitsIn:"in",batchesWord:"batches",pricesGap:"Prices are not stored for the pharmacy yet.",
  search:"Search this list",searchPlaceholder:"Search this list...",
  expiryCols:["Medicine","Batch","Expires","Days left","Quantity","Location","Value",""],open:"Open",expired:"Expired",
  page:(a:number,b:number,c:number,d:number)=>`Page ${a} of ${b} · ${c} of ${d}`,previous:"Previous",next:"Next",nothing:"Nothing matches.",
  expiredNote:"Expired. Do not give. Write off or return it.",daysLeftNote:(n:number)=>`${n} days left. Use this batch first or return it.`,
  holdBatch:"Quarantine or recall",releaseBatch:"Release from quarantine",rts:"Return to supplier",writeOff:"Write off",useFirst:"Move to use first",shelfLabel:"Shelf label",
  medicine:"Medicine",expiry:"Expiry",daysLeft:"Days left",expiredAgo:(n:number)=>`Expired ${n} days ago`,quantity:"Quantity",location:"Location",
  cameFrom:"Where it came from",supplier:"Supplier",received:"Date received",status:"Status",reason:"Reason",batchWord:"batch",
  waiting:"Waiting for a second person",approveReject:"Approve or reject",
  movements:"Movements",moveCols:["Date","Movement","Quantity","Source or person"],
  dispensedTo:"Dispensed to (trace and recall)",dispensedCols:["Time","Patient","Quantity","Given to","By"],
  traceGap:"The pharmacy cannot yet list the dispenses of one batch.",batchUnreadable:"This batch could not be read.",
  outCols:["Medicine","Why","Waiting on it",""],why:{recalled:"Recalled",expired:"Only expired stock",held:"Quarantined",none:"Nothing left",never:"No batch received"},
  nobody:"Nobody",substitute:"Substitute",request:"Request from stores",sameGroup:"Same group in stock:",
  outFoot:"A substitute needs a second person. A medicine that was never received is listed only when a prescription waits for it.",
  startCount:"Start a count",countLead:"Counting is blind: the expected quantity is hidden until the count is submitted.",
  countCols:["Count","Scope","Started","Counted by","Batches","Differences","State",""],
  countGap:"Stock counts are kept for stores items only, not for pharmacy medicines.",
  proposePair:"Propose a pair",noList:"No approved list: the app answers Not configured and asks for acknowledgement.",
  pairCols:["Pair","Severity","Action","Advice","Source","Version","State",""],
  pairsGap:"The approved list is checked when the doctor prescribes and when you dispense, but its pairs, advice and sources cannot be read here yet.",
  versions:"Versions (the whole list is approved as one)",version:"Version",evidence:"evidence",proposedBy:"Proposed by",approvedBy:"approved by",
  noVersion:"No version has been proposed.",anotherApproves:"Another person approves",approveVersion:"Approve this version",retireList:"Retire the list",
  ixFoot:"Versions are proposed and approved in Medication settings. A different person approves.",
  state:{ACTIVE:"Active",PROPOSED:"Draft",RETIRED:"Retired",REJECTED:"Rejected"} as Record<string,string>,
  batchState:{ACTIVE:"Active",QUARANTINED:"Quarantined",RECALLED:"Recalled",expired:"Expired"} as Record<string,string>},
 fr:{expiryTitle:"Péremptions",batchTitle:"Fiche du lot",outTitle:"Ruptures de stock",stockTitle:"Stock et péremptions",countTitle:"Inventaire",ixTitle:"Liste des interactions",
  backStock:"Retour au stock et péremptions",backExpiry:"Retour à la liste des péremptions",backRelease:"Retour aux interactions médicamenteuses",
  countChips:["Tous","En cours","Motifs à donner","En attente d’approbation","Approuvés","Refusés"],countFilters:"États des inventaires",
  printExpiry:"Imprimer le rapport des péremptions",expiryList:"Liste des péremptions",stockCount:"Inventaire",outOfStock:"Ruptures de stock",needsAttention:"À traiter",
  tabs:{expired:"Périmés",d30:"30 jours",d60:"60 jours",d90:"90 jours",all:"Tous"},
  valueAtRisk:"Valeur à risque :",unitsIn:"dans",batchesWord:"lots",pricesGap:"Les prix ne sont pas encore enregistrés pour la pharmacie.",
  search:"Rechercher dans cette liste",searchPlaceholder:"Rechercher dans cette liste...",
  expiryCols:["Médicament","Lot","Expire le","Jours restants","Quantité","Emplacement","Valeur",""],open:"Ouvrir",expired:"Périmé",
  page:(a:number,b:number,c:number,d:number)=>`Page ${a} sur ${b} · ${c} sur ${d}`,previous:"Précédent",next:"Suivant",nothing:"Aucun résultat.",
  expiredNote:"Périmé. Ne pas donner. Le sortir du stock ou le retourner.",daysLeftNote:(n:number)=>`${n} jours restants. Utiliser ce lot en premier ou le retourner.`,
  holdBatch:"Quarantaine ou rappel",releaseBatch:"Lever la quarantaine",rts:"Retourner au fournisseur",writeOff:"Sortir du stock",useFirst:"Utiliser en premier",shelfLabel:"Étiquette de rayon",
  medicine:"Médicament",expiry:"Péremption",daysLeft:"Jours restants",expiredAgo:(n:number)=>`Périmé depuis ${n} jours`,quantity:"Quantité",location:"Emplacement",
  cameFrom:"Provenance",supplier:"Fournisseur",received:"Date de réception",status:"État",reason:"Motif",batchWord:"lot",
  waiting:"En attente d’une deuxième personne",approveReject:"Approuver ou refuser",
  movements:"Mouvements",moveCols:["Date","Mouvement","Quantité","Origine ou personne"],
  dispensedTo:"Dispensé à (traçabilité et rappel)",dispensedCols:["Heure","Patient","Quantité","Remis à","Par"],
  traceGap:"La pharmacie ne peut pas encore lister les dispensations d’un lot.",batchUnreadable:"Ce lot n’a pas pu être lu.",
  outCols:["Médicament","Raison","En attente","" ],why:{recalled:"Rappelé",expired:"Stock périmé seulement",held:"En quarantaine",none:"Plus rien",never:"Aucun lot reçu"},
  nobody:"Personne",substitute:"Substituer",request:"Demander au magasin",sameGroup:"Même groupe en stock :",
  outFoot:"Une substitution demande une deuxième personne. Un médicament jamais reçu n’apparaît que si une ordonnance l’attend.",
  startCount:"Démarrer un inventaire",countLead:"L’inventaire est à l’aveugle : la quantité attendue reste cachée jusqu’à l’envoi du comptage.",
  countCols:["Inventaire","Périmètre","Commencé","Compté par","Lots","Écarts","État",""],
  countGap:"Les inventaires ne sont tenus que pour les articles du magasin, pas pour les médicaments de la pharmacie.",
  proposePair:"Proposer une paire",noList:"Aucune liste approuvée : l’application répond Non configuré et demande une prise de connaissance.",
  pairCols:["Paire","Gravité","Action","Conseil","Source","Version","État",""],
  pairsGap:"La liste approuvée est contrôlée à la prescription et à la dispensation, mais ses paires, conseils et sources ne peuvent pas encore être lus ici.",
  versions:"Versions (la liste entière est approuvée d’un bloc)",version:"Version",evidence:"référence",proposedBy:"Proposée par",approvedBy:"approuvée par",
  noVersion:"Aucune version n’a été proposée.",anotherApproves:"Une autre personne approuve",approveVersion:"Approuver cette version",retireList:"Retirer la liste",
  ixFoot:"Les versions sont proposées et approuvées dans les paramètres des médicaments. Une autre personne approuve.",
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
export type BatchTotal={batchId:string;productCode:string;batchNo:string;expiryDate:string;unit:string;status:string;onHand:string;available:string;locations:string[]};
/** The stock read lists one row per batch and location: one row per batch, quantities added exactly. */
export function batchTotals(rows:unknown):BatchTotal[]{
 const by=new Map<string,{b:BatchTotal;h:unknown[];a:unknown[]}>();
 for(const r of list(rows)){
  const id=s(r.batchId).toLowerCase();if(!id)continue;
  let e=by.get(id);
  if(!e){e={b:{batchId:id,productCode:s(r.productCode),batchNo:s(r.batchNo),expiryDate:s(r.expiryDate),unit:s(r.unit),status:s(r.status),onHand:"0",available:"0",locations:[]},h:[],a:[]};by.set(id,e);}
  e.h.push(r.onHand);e.a.push(r.available);
  const loc=s(r.locationCode);if(loc&&!e.b.locations.includes(loc))e.b.locations.push(loc);
 }
 return [...by.values()].map(({b,h,a})=>({...b,onHand:addDecimals(h)||"0",available:addDecimals(a)||"0"}));
}
const positive=(v:string)=>/^\d+(\.\d+)?$/.test(v)&&Number(v)>0;
export type ExpiryWindow="expired"|"d30"|"d60"|"d90"|"all";
export const EXPIRY_WINDOWS:readonly ExpiryWindow[]=["expired","d30","d60","d90","all"];
/** The drawing's windows: expired, then within 30, 60 or 90 days, or every batch that still holds stock. */
export function inWindow(w:ExpiryWindow,days:number|null):boolean{
 if(w==="all")return true;
 if(days===null)return false;
 if(w==="expired")return days<0;
 return days>=0&&days<=(w==="d30"?30:w==="d60"?60:90);
}
/** Units per unit of measure, e.g. "120 tablet, 4 vial". */
const unitsText=(rows:BatchTotal[])=>{const m=new Map<string,string[]>();for(const r of rows)m.set(r.unit,[...(m.get(r.unit)??[]),r.onHand]);return [...m].map(([u,v])=>addDecimals(v)+(u?" "+u:"")).join(", ")||"0";};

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
const batchWord=(y:Y,status:string,usable:boolean)=>status==="ACTIVE"&&!usable?y.batchState.expired:y.batchState[status]??status;
const batchTone=(status:string,usable:boolean):Tone=>status==="ACTIVE"&&usable?"Given":status==="QUARANTINED"?"Pending":"Urgent";

// ---------------- Expiry list ----------------
export function ExpiryListPage({lang,get,medicine}:{lang:Lang;get:PharmacyGet;medicine:(code:unknown)=>string}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];const profile=useFacilityProfile();
 const [tick,setTick]=useState(0);
 const stock=useRead<Row[]>(get,"stock",tick);
 const [tab,setTab]=useState<ExpiryWindow>("d90"),[q,setQ]=useState(""),[page,setPage]=useState(0);
 const today=facilityToday();
 const held=useMemo(()=>batchTotals(stock||[]).filter(b=>positive(b.onHand)).map(b=>({...b,days:daysUntil(b.expiryDate,today)})),[stock,today]);
 const inTab=(w:ExpiryWindow)=>held.filter(b=>inWindow(w,b.days));
 const rows=inTab(tab).filter(b=>!q||(medicine(b.productCode)+" "+b.batchNo).toLowerCase().includes(q.toLowerCase()))
  .sort((a,b)=>(a.days??99999)-(b.days??99999));
 const all=inTab(tab),PER=12,pages=Math.max(1,Math.ceil(rows.length/PER)),p=Math.min(page,pages-1);
 return <div className={css.page} data-pharmacy-page="expiry" lang={lang}>
  <h1>{y.expiryTitle}</h1>
  <div className={css.bar}><Back href={screenPath("M13-S06")} label={y.backStock}/><Btn x={x} icon={Printer} label={y.printExpiry}/><NotYet x={x}/></div>
  {stock===false&&<Retry x={x} lang={lang} onRetry={()=>setTick(n=>n+1)}/>}
  <div className={css.bar} role="tablist" aria-label={y.expiryTitle}>{EXPIRY_WINDOWS.map(w=><button key={w} type="button" role="tab" aria-selected={tab===w} className={css.b+(tab===w?" "+css.p:"")} onClick={()=>{setTab(w);setPage(0);}}>{y.tabs[w]}{stock?" ("+inTab(w).length+")":""}</button>)}</div>
  {stock===null?<StateMessage kind="loading" message={x.loading} lang={lang}/>:<>
   <Note tone="r" icon={CalendarClock}><b>{y.valueAtRisk} <NotYet x={x}/></b> · {unitsText(all)} {y.unitsIn} {all.length} {y.batchesWord}. {y.pricesGap}</Note>
   <div className={css.bar}><Search y={y} value={q} onChange={v=>{setQ(v);setPage(0);}}/></div>
   <Table caption={y.expiryTitle} head={y.expiryCols} none={y.nothing} rows={rows.slice(p*PER,p*PER+PER).map(b=>{const m=medicineHref(b.productCode),open=batchHref(b.batchId);return [
    m?<Link key="m" className={css.med} href={m}>{medicine(b.productCode)}</Link>:<b key="m">{medicine(b.productCode)}</b>,b.batchNo||"—",showDay(b.expiryDate,profile.values.dateFormat)||"—",
    b.days===null?"—":b.days<0?<Tag key="d" tone="Urgent">{y.expired}</Tag>:String(b.days),b.onHand+(b.unit?" "+b.unit:""),b.locations.join(", ")||"—",<NotYet key="v" x={x}/>,
    open?<Link key="o" className={css.b+" "+css.row} href={open}><FolderOpen aria-hidden="true"/><span>{y.open}</span></Link>:"—"];})}/>
   <Pager y={y} page={p} pages={pages} shown={rows.length} total={all.length} go={setPage}/>
  </>}
 </div>;
}

// ---------------- One batch's expiry page ----------------
export function BatchExpiryPage({batchId,lang,get,medicine,stateWord}:{batchId:string;lang:Lang;get:PharmacyGet;medicine:(code:unknown)=>string;stateWord:(v:unknown)=>string}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];const profile=useFacilityProfile();
 const [tick,setTick]=useState(0);const retry=()=>setTick(n=>n+1);
 const batch=useRead<Row>(get,"batches/"+batchId,tick),moves=useRead<Row[]>(get,"movements",tick);
 const staff=useStaffNames(),who=(id:unknown)=>s(id)?staffName(staff,s(id),lang):"—";
 const today=facilityToday();
 const back=<Back href={stockViewHref("expiry")} label={y.backExpiry}/>;
 if(batch===null)return <div className={css.page} data-pharmacy-page="batch" lang={lang}><h1>{y.batchTitle}</h1><div className={css.bar}>{back}</div><StateMessage kind="loading" message={x.loading} lang={lang}/></div>;
 if(batch===false)return <div className={css.page} data-pharmacy-page="batch" lang={lang}><h1>{y.batchTitle}</h1><div className={css.bar}>{back}</div><Note tone="n" icon={Info}>{y.batchUnreadable}</Note><Retry x={x} lang={lang} onRetry={retry}/></div>;
 const status=s(batch.status),usable=usableBatch(batch,today),n=daysUntil(batch.expiryDate,today);
 const balances=list(batch.balances),qty=addDecimals(balances.map(b=>b.onHand))||"0",unit=s(batch.unit);
 const locations=[...new Set(balances.map(b=>s(b.locationCode)).filter(Boolean))].join(", ")||"—";
 const mine=list(moves||[]).filter(m=>s(m.batchId).toLowerCase()===batchId);
 const receipt=mine.find(m=>s(m.movementType)==="RECEIPT"&&s(m.status)==="APPROVED");
 const wait=mine.filter(m=>s(m.status)==="PROPOSED");
 const ledger=list(batch.ledger);
 const name=medicine(batch.productCode),medTo=medicineHref(batch.productCode);
 const hasStock=positive(qty);
 const notYet=(k:string)=><NotYet key={k} x={x}/>;
 return <div className={css.page} data-pharmacy-page="batch" lang={lang}>
  <h1>{y.batchTitle}</h1>
  <div className={css.bar}>{back}<span><Tag tone={batchTone(status,usable)}>{batchWord(y,status,usable)}</Tag></span></div>
  {moves===false&&<Retry x={x} lang={lang} onRetry={retry}/>}
  {n!==null&&n<0?<Note tone="r" icon={AlertTriangle}><b>{y.expiredNote}</b></Note>:n!==null&&n<=90?<Note tone="r" icon={Clock}><b>{y.daysLeftNote(n)}</b></Note>:null}
  <div className={css.bar}>
   {status!=="RECALLED"&&<Btn x={x} primary icon={Lock} label={status==="QUARANTINED"?y.releaseBatch:y.holdBatch} href={screenPath("M13-S06")}/>}
   <Btn x={x} icon={Truck} label={y.rts}/>
   <Btn x={x} icon={Trash2} label={y.writeOff} href={screenPath("M13-S07")} off={!hasStock}/>
   <Btn x={x} icon={ArrowUpCircle} label={y.useFirst}/>
   <Btn x={x} icon={TagIcon} label={y.shelfLabel}/>
   <Btn x={x} icon={Printer} label={y.printExpiry}/>
  </div>
  <Two a={<Card title={name+" · "+y.batchWord+" "+(s(batch.batchNo)||"—")}><Kv items={[
    [y.medicine,medTo?<Link className={css.med} href={medTo}>{name}</Link>:name],[y.expiry,showDay(batch.expiryDate,profile.values.dateFormat)||"—"],
    [y.daysLeft,n===null?"—":n<0?y.expiredAgo(-n):String(n)],[y.quantity,qty+(unit?" "+unit:"")],[y.location,locations],[y.valueAtRisk.replace(/ ?:$/,""),notYet("v")]]}/></Card>}
   b={<Card title={y.cameFrom}><Kv items={[[y.supplier,notYet("s")],[y.received,receipt?at(receipt.decidedAt??receipt.proposedAt,"date"):notYet("r")],
    [y.status,batchWord(y,status,usable)],...(s(batch.statusReason)?[[y.reason,s(batch.statusReason)] as [string,ReactNode]]:[])]}/>
    {wait.length>0&&<Card title={y.waiting}>{wait.map(m=><div key={s(m.movementId)} className={css.line}><span>{x.moveType[s(m.movementType)]??s(m.movementType)} × {s(m.quantity)} · {s(m.reasonCode)||s(m.sourceRef)||"—"}<br/><span className={css.g}>{y.proposedBy} {who(m.proposedBy)}</span></span>
     <span><Link className={css.b+" "+css.row} href={screenPath("M13-S07")}><Users aria-hidden="true"/><span>{y.approveReject}</span></Link></span></div>)}</Card>}</Card>}/>
  <Card title={y.movements}><Table caption={y.movements} head={y.moveCols} none={x.none} rows={ledger.map(l=>[at(l.createdAt,"date"),stateWord(l.entryType),s(l.onHandDelta)||"0",who(l.actorId)])}/></Card>
  <Card title={y.dispensedTo}><Table caption={y.dispensedTo} head={y.dispensedCols} none={<NotYet x={x}/>} rows={[]}/><p className={css.g+" "+css.note}>{y.traceGap} <NotYet x={x}/></p></Card>
 </div>;
}

// ---------------- Out of stock ----------------
type OutRow={code:string;why:keyof Y["why"];waiting:Row[]};
/** Medicines with nothing usable: from the stock read, plus medicines a prescription waits for that the pharmacy has never received. */
export function outOfStock(stock:unknown,queue:unknown,today:string):OutRow[]{
 const by=new Map<string,Row[]>();
 for(const r of list(stock)){const k=s(r.productCode).toUpperCase();if(k)by.set(k,[...(by.get(k)??[]),r]);}
 const waiting=list(queue).filter(r=>!["HANDED_OVER","RECONCILED"].includes(s(r.latestDispenseStatus)));
 const waitFor=(k:string)=>waiting.filter(r=>s(r.productCode).toUpperCase()===k);
 const out:OutRow[]=[];
 for(const [k,rows] of by){
  if(rows.some(b=>usableBatch(b,today)&&positive(s(b.available))))continue;
  const why:OutRow["why"]=rows.some(b=>s(b.status)==="RECALLED")?"recalled":rows.some(b=>s(b.status)==="ACTIVE"&&!usableBatch(b,today)&&positive(s(b.onHand)))?"expired"
   :rows.some(b=>s(b.status)==="QUARANTINED"&&positive(s(b.onHand)))?"held":"none";
  out.push({code:s(rows[0].productCode),why,waiting:waitFor(k)});
 }
 for(const r of waiting){const k=s(r.productCode).toUpperCase();if(k&&!by.has(k)&&!out.some(o=>o.code.toUpperCase()===k))out.push({code:s(r.productCode),why:"never",waiting:waitFor(k)});}
 return out;
}
export function OutOfStockPage({lang,get,medicine}:{lang:Lang;get:PharmacyGet;medicine:(code:unknown)=>string}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];useFacilityProfile();
 const [tick,setTick]=useState(0);
 const stock=useRead<Row[]>(get,"stock",tick),queue=useRead<Row[]>(get,"queue",tick);
 const today=facilityToday();
 const rows=useMemo(()=>stock&&queue!==null?outOfStock(stock,queue||[],today):[],[stock,queue,today]);
 const names=usePatientNames(rows.flatMap(r=>r.waiting.map(w=>s(w.patientRef))));
 const [q,setQ]=useState("");
 const shown=rows.filter(r=>!q||medicine(r.code).toLowerCase().includes(q.toLowerCase()));
 const person=(w:Row)=>{const l=s(w.patientLabel);return l&&!/^[0-9a-f-]{36}$/i.test(l)?l:names(w.patientRef);};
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
   <div className={css.bar}><Search y={y} value={q} onChange={setQ}/></div>
   <Table caption={y.outTitle} head={y.outCols} none={y.nothing} rows={shown.map(r=>{const m=medicineHref(r.code);return [
    m?<Link key="m" className={css.med} href={m}>{medicine(r.code)}</Link>:<b key="m">{medicine(r.code)}</b>,y.why[r.why],
    r.waiting.length?<span key="w">{r.waiting.map((w,i)=>{const h=prescriptionHref(w.orderRef);return <span key={i}>{i>0&&<br/>}{h?<Link className={css.med} href={h}>{person(w)}</Link>:<b>{person(w)}</b>} × {s(w.quantity)} {s(w.unit)}</span>;})}</span>:y.nobody,
    <span key="a">{r.waiting.length>0&&<Btn x={x} icon={Replace} label={y.substitute} href={screenPath("M13-S02")} onGo={()=>stashOrder(r.waiting[0])}/>} <Btn x={x} icon={ShoppingCart} label={y.request}/>
     <br/><span className={css.g}>{y.sameGroup} <NotYet x={x}/></span></span>];})}/>
   <p className={css.g+" "+css.note}>{y.outFoot}</p>
  </>}
 </div>;
}

// ---------------- Stock count ----------------
export function StockCountPage({lang}:{lang:Lang}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];
 return <div className={css.page} data-pharmacy-page="stock-count" lang={lang}>
  <h1>{y.countTitle}</h1>
  <div className={css.bar}><Back href={screenPath("M13-S06")} label={y.backStock}/><Btn x={x} primary icon={ClipboardPlus} label={y.startCount}/><NotYet x={x}/></div>
  <p className={css.g+" "+css.lead}>{y.countLead} {y.countGap}</p>
  <div className={css.bar}><input className={css.q} type="search" aria-label={y.search} placeholder={y.searchPlaceholder} disabled/></div>
  <div className={css.bar} role="group" aria-label={y.countFilters}>{y.countChips.map((c,i)=><button key={c} type="button" className={css.b+(i===0?" "+css.p:"")} aria-pressed={i===0} disabled>{c}</button>)}</div>
  <Table caption={y.countTitle} head={y.countCols} none={<NotYet x={x}/>} rows={[]}/>
 </div>;
}

// ---------------- Interaction list ----------------
type Version={kind:string;version:number;status:string;evidenceRef:string;proposedBy:string;approvedBy:string|null};
export function InteractionListPage({lang}:{lang:Lang}){
 const x=PHARMACY_DETAIL_TEXT[lang],y=PHARMACY_STOCK_TEXT[lang];
 const [rows,setRows]=useState<Version[]|null>(null),[error,setError]=useState(""),[tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setRows(null);setError("");
  void medicationCall<{items:Version[]}>("GET","configList").then(r=>{if(!live)return;if(r.ok)setRows((r.data.items??[]).filter(v=>v.kind==="M08_INTERACTION_CONTENT"));else{setRows([]);setError(serverMessage(r.error,lang));}});
  return()=>{live=false;};},[tick,lang]);
 const staff=useStaffNames(),who=(id:string|null)=>id?staffName(staff,id,lang):"—";
 const active=rows?.find(v=>v.status==="ACTIVE"),draft=rows?.some(v=>v.status!=="ACTIVE"&&v.status!=="RETIRED"&&v.status!=="REJECTED");
 const settings=screenPath("M08-S04");
 return <div className={css.page} data-pharmacy-page="interactions" lang={lang}>
  <h1>{y.ixTitle}</h1>
  <div className={css.bar}><Back href={screenPath("M08-S04")} label={y.backRelease}/><Btn x={x} primary icon={Plus} label={y.proposePair} href={settings} off={!!draft}/></div>
  {error&&<StateMessage kind="error" message={error} lang={lang} action={<button type="button" className={css.b} onClick={()=>setTick(n=>n+1)}>{x.retry}</button>}/>}
  {rows===null?<StateMessage kind="loading" message={x.loading} lang={lang}/>:<>
   {!error&&!active&&<Note tone="r" icon={AlertTriangle}>{y.noList}</Note>}
   <Table caption={y.ixTitle} head={y.pairCols} none={<NotYet x={x}/>} rows={[]}/>
   <p className={css.g+" "+css.note}>{y.pairsGap}</p>
   <Card title={y.versions}>{rows.length?rows.map(v=><div key={v.version} className={css.line}>
    <span><b>{y.version} {v.version}</b> · {y.state[v.status]??v.status} · {y.evidence} {v.evidenceRef||"—"}<br/><span className={css.g}>{y.proposedBy} {who(v.proposedBy)}{v.approvedBy?" · "+y.approvedBy+" "+who(v.approvedBy):""}</span></span>
    <span>{v.status==="ACTIVE"?<Link className={css.b+" "+css.row} href={settings}><List aria-hidden="true"/><span>{y.retireList}</span></Link>
     :v.status!=="RETIRED"&&v.status!=="REJECTED"?<Link className={css.b+" "+css.row} href={settings}><Users aria-hidden="true"/><span>{y.approveVersion}</span></Link>:null}</span></div>)
    :<p className={css.g}>{y.noVersion}</p>}</Card>
   <p className={css.g+" "+css.foot}>{y.ixFoot}</p>
  </>}
 </div>;
}

"use client";
/**
 * The drawn "Drug Information" list with every medicine of the hospital (owner, 22 December 2026: the pharmacy sees all its medicines and prints or
 * exports them on the letterhead). The drawn columns stay; code, pack and class stand under the name, and stock, nearest expiry, price and state follow.
 * Search, counts and pages are the drawing's own list. Medicines come from the formulary, stock and reorder levels from the pharmacy service, prices from
 * billing's narrow read of medicine prices, asked only for a person who holds that right. Nothing is computed here but sums of the batches read.
 */
import {useCallback,useEffect,useMemo,useState,type ReactNode} from "react";
import {ListOutput} from "../../print/ListOutput";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {amountOf} from "../../../lib/list-output";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {call as billingCall} from "../../../lib/billing-and-cashier/client";
import {facilityToday} from "../../../lib/facility-profile";
import {sellingUnitLabel} from "../../../lib/pharmacy/selling-unit.mjs";
import {dispensePrices,inPick,medicineRows,medicineTable,quantityText,searchText,type Amount,type MedicinePick,type MedicinePrice,type MedicineRow} from "../../../lib/pharmacy/medicine-list";
import {ShieldCheck,ShoppingBasket} from "lucide-react";
import {B,Drawer,List,Tag,css,rowsOf,useRead,useSay,type Modal,type Row,type Rows} from "./kit";
import {SoldMark,useSoldMarks} from "./CounterSaleMark";
import {stockState,word,type MedicineNames} from "./data";
import {useExpiryWarningDays} from "../../../lib/pharmacy/expiry-warning";

const T={
 en:{title:"Hospital medicines",ask:"Print or export the medicine list",which:"Which medicines",all:"All medicines",found:"Only the medicines found on this page",stock:"In stock",expiry:"Expired or expiring soon",expiredOnly:"Expired only",controlled:"Controlled",unclassified:"Not classified",not:"Not controlled",classify:"Classify",change:"Change",waiting:"waiting for approval",reorder:"At or below the reorder level",
  plain:"Stock without prices",prices:"Stock with prices",noun:"medicines",file:"medicines",noPrices:"Prices are not offered: your job does not read medicine prices.",priceFail:"Prices could not be read. Reload the page to try again.",priceWait:"Prices are still being read.",
  noRefs:"The approved medicine reference could not be read: class, strength and some reorder levels are missing.",wait:"The medicines and their stock are still being read or could not be read.",loose:"Not on the medicines list"},
 fr:{title:"Médicaments de l’hôpital",ask:"Imprimer ou exporter la liste des médicaments",which:"Quels médicaments",all:"Tous les médicaments",found:"Seulement les médicaments trouvés sur cette page",stock:"En stock",expiry:"Périmés ou bientôt périmés",expiredOnly:"Périmés seulement",controlled:"Contrôlés",unclassified:"Non classés",not:"Non contrôlé",classify:"Classer",change:"Modifier",waiting:"en attente d’approbation",reorder:"Au seuil de réappro ou en dessous",
  plain:"Stock sans prix",prices:"Stock avec prix",noun:"médicaments",file:"medicaments",noPrices:"Les prix ne sont pas proposés : votre fonction ne lit pas les prix des médicaments.",priceFail:"Les prix n’ont pas pu être lus. Rechargez la page pour réessayer.",priceWait:"Les prix sont en cours de lecture.",
  noRefs:"La référence approuvée des médicaments n’a pas pu être lue : la classe, le dosage et certains seuils manquent.",wait:"Les médicaments et leur stock sont en cours de lecture ou n’ont pas pu être lus.",loose:"Absent de la liste des médicaments"},
};
const PICKS=["stock","expiry","expiredOnly","reorder","controlled","unclassified"] as const;
const OF_CONTROL=new Set<string>(["controlled","unclassified"]);
/** The pharmacy's own rule for a batch that expires soon (stockState), so the list and the batch pages never disagree. */
const expiresSoon=(day:string)=>stockState({status:"ACTIVE",expiryDate:day,available:"1"})==="Expiring";
/** YYYY-MM-DD as DD/MM/YYYY: an expiry is a day of the calendar, not a moment. */
const dayWords=(iso:string)=>iso.split("-").reverse().join("/");

/** The pharmacy's own drawer. It takes the focus when its content object changes, so the object stays the same while a choice is made. */
function Panel({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
 const [m]=useState<Modal>(()=>({title,body:null}));
 return <Drawer m={Object.assign(m,{title,body:children})} onClose={onClose} err=""/>;
}
/** The price of every dispensed medicine; null while reading, "refused" without the right, "failed" when it could not be read whole. */
function usePrices(lang:"en"|"fr"):Map<string,Amount>|null|"refused"|"failed"{
 const may=useMayRead("medicinePrices");const [items,setItems]=useState<MedicinePrice[]|null|"refused"|"failed">(null);
 useEffect(()=>{if(!may)return;let live=true;
  void billingCall<MedicinePrice[]>("GET","medicine-prices").then(r=>{if(live)setItems(r.ok?(Array.isArray(r.data)?r.data:"failed"):r.kind==="forbidden"?"refused":"failed");});
  return()=>{live=false;};},[may]);
 return useMemo(()=>!may?"refused":Array.isArray(items)?dispensePrices(items,(m,c)=>amountOf(m,c,lang)):items,[may,items,lang]);
}

/** All medicines with quantity, price, control class and reference facts. A price or class that could not be read is not shown as "none". */
export function MedicineList({med,open,dose,caution,classify,mark,sold,tick=0}:{/** Shows which medicines are sold without a prescription; absent for a person who may not read the marks. Grows after a mark. */sold?:number;med:MedicineNames;/** Opens the classification of a medicine; absent for a job that may not propose one. */classify?:(id:string)=>void;/** Opens the mark "sold without a prescription"; absent for a job that does not mark. */mark?:(id:string)=>void;/** Grows after a saved classification, so the list is read again. */tick?:number;/** Opens the medicine's page by its code or entry id. */open:(ref:string)=>void;dose:(ref:string)=>ReactNode;caution:(ref:string)=>ReactNode}){
 const {lang,say}=useSay();const t=T[lang];
 const marks=useSoldMarks(sold??0);
 const stockRead=useRead<Row[]>("stock"),refsRead=useRead<Row>("medicine-reference/active"),prices=usePrices(lang);
 const rulesRead=useRead<Row[]>("config/PRODUCT_CONTROL",tick),rules=rowsOf(rulesRead);
 const stock=rowsOf(stockRead),priceMap=prices instanceof Map?prices:null;
 const references=useMemo(()=>refsRead&&refsRead!=="failed"&&Array.isArray(refsRead.references)?refsRead.references as Row[]:[],[refsRead]);
 const soonDays=useExpiryWarningDays(),known=med.entries.length>0||med.state==="ready";
 // `med` is made anew at every draw; its entries and state are not.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const rows=useMemo(()=>known?medicineRows({entries:med.entries.map(e=>({...e,form:med.detailOf(e.id)?.formulation??""})),batches:stock??[],references,prices:priceMap,today:facilityToday(),expiresSoon,nameOf:c=>med(c),rules}):null,[known,med.entries,med.state,stock,references,priceMap,lang,rules,soonDays]);
 const listed:Rows<MedicineRow>=rows??(med.state==="reading"?null:"failed");
 const [found,setFound]=useState<{rows:MedicineRow[];said:string}>({rows:[],said:""});
 const onShown=useCallback((shown:MedicineRow[],q:string,chip:string)=>setFound({rows:shown,said:[q,chip==="All"?"":T[lang][chip as (typeof PICKS)[number]]].filter(Boolean).join(" · ")}),[lang]);
 const of=(k:MedicinePick)=>k==="found"?found.rows:(rows??[]).filter(r=>inPick(r,k));
 const noRules=rulesRead==="failed"?say("The classification could not be read","Classement impossible à lire"):say("Reading the classification…","Lecture du classement…");
 const ready=rows!==null&&med.state==="ready"&&stock!==null;
 const unread=stockRead==="failed"?say("Stock could not be read","Stock impossible à lire"):say("Reading the stock…","Lecture du stock…");
 const sum=(r:MedicineRow,q:Record<string,number>)=>quantityText(q,r.units.length>1,lang);
 return <>
  <div className={css.bar}><PrintListLink list="pharmacy-medicines" className={css.b} label={["All printable lists of medicines","Toutes les listes de médicaments"]}/><ListOutput lang={lang} title={t.title} ask={t.ask} which={t.which} noun={t.noun} fileName={t.file} documentKind="MEDICINE_LIST" disabled={!ready&&t.wait}
   choices={(["all",...(found.said?["found"]:[]),...PICKS.filter(k=>rules||!OF_CONTROL.has(k))] as MedicinePick[]).map(k=>({key:k,label:t[k],count:of(k).length,said:k==="found"?found.said:k==="all"?"":t[k]}))} first={found.said?"found":"all"}
   columns={[{key:"plain",label:t.plain},...(priceMap?[{key:"prices",label:t.prices}]:[])]}
   notes={prices==="refused"?[t.noPrices]:prices==="failed"?[t.priceFail]:prices===null?[t.priceWait]:[]} problem={refsRead==="failed"?t.noRefs:undefined}
   table={(choice,columns,file)=>medicineTable({rows:of(choice as MedicinePick),priced:columns==="prices",file,lang,word:x=>word(lang,x),form:x=>sellingUnitLabel(x,lang),day:dayWords})}
   look={{button:css.b,primary:css.p,label:css.f,input:"",hint:css.g,error:css.err,acts:css.bar}}
   panel={p=><Panel {...p}/>}/></div>
  <List rows={listed} per={10} keyOf={m=>m.id+(m.listed?"":"|loose")} label={say("Drug Information","Information sur les médicaments")} search={m=>searchText(m)+" "+m.name} empty={say("Nothing matches.","Rien ne correspond.")} open={m=>open(m.ref)} onShown={onShown}
   chips={PICKS.map(k=>({key:k,text:t[k],off:OF_CONTROL.has(k)?(rules?undefined:noRules):stock===null?unread:undefined}))} chipOf={m=>PICKS.filter(k=>inPick(m,k))}
   cols={[{head:say("Medicine","Médicament"),cell:m=><><button type="button" className={css.blue} style={{fontWeight:700,textDecoration:"underline"}} onClick={()=>open(m.ref)}>{m.name}</button><br/><small className={css.g}>{m.listed?[sellingUnitLabel(m.form,lang),m.medicineClass].filter(Boolean).join(" · "):t.loose}</small></>,sort:m=>m.name},
    {head:say("Usual adult dose","Dose adulte habituelle"),cell:m=>dose(m.ref)},{head:say("Caution","Précaution"),cell:m=>caution(m.id)},
    {head:say("Available","Disponible"),cell:m=>stock===null?<span title={unread}>—</span>:<>{sum(m,m.available)}<br/><small className={css.g}>{say("total ","total ")+sum(m,m.total)}</small></>,sort:m=>Object.values(m.available).reduce((a,b)=>a+b,0)},
    {head:say("Nearest expiry","Péremption proche"),cell:m=>stock===null?<span title={unread}>—</span>:<>{m.nearest?dayWords(m.nearest):"—"}{Object.values(m.expired).some(x=>x>0)&&<><br/><small className={css.g}>{say("expired: ","périmé : ")+sum(m,m.expired)}</small></>}</>,sort:m=>m.nearest||"9999"},
    ...(priceMap?[{head:say("Price","Prix"),cell:(m:MedicineRow)=>m.price?.text??"—",sort:(m:MedicineRow)=>Number(m.price?.amount??-1)}]:[]),
    {head:say("State","État"),cell:m=>stock===null?<span title={unread}>—</span>:<Tag tone={m.state} text={m.expiredOnly?say("Expired only","Périmé seulement"):word(lang,m.state)}/>,sort:m=>m.state},
    {head:say("Controlled","Contrôlé"),cell:m=>!rules?<span title={noRules}>—</span>:!m.control?"—":<>{m.control.state==="controlled"?<b>{say("Controlled","Contrôlé")}</b>:m.control.state==="not"?t.not:say("Not classified","Non classé")}{m.control.waiting&&<><br/><small className={css.g}>{t.waiting}</small></>}{classify&&<><br/><B icon={ShieldCheck} onClick={()=>classify(m.id)}>{m.control.state==="none"?t.classify:t.change}</B></>}</>,sort:m=>m.control?.state??""},
    ...(sold!==undefined?[{head:say("Counter sale","Vente au comptoir"),cell:(m:MedicineRow)=>!m.listed||m.control?.state==="controlled"?"—":<><SoldMark id={m.id} marks={marks}/>{mark&&<><br/><B icon={ShoppingBasket} onClick={()=>mark(m.id)}>{say("Without a prescription","Sans ordonnance")}</B></>}</>}]:[])]}/>
 </>;
}

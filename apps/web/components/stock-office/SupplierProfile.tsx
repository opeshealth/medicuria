"use client";
/**
 * The supplier's profile in the drawn tabs of the 360 view (7-stock-office.html, PAGES.Supplier): business information and performance,
 * contacts, products with their last price, quotations, deliveries and batches, what is still to come, orders and contracts, balance and
 * payments, invoices paid and unpaid, payment receipts, returns and claims, documents. Every row leads to its record. Every figure is one the
 * buying or stores service sent; a part that could not be read says so. The money tabs are for the jobs that buy, approve or match invoices,
 * as drawn; the service checks each read again.
 */
import {useState,type ReactNode} from "react";
import {Building2,Coins,Contact,FileCheck,FilePlus,Files,FileText,History,Package,Plus,Printer,ReceiptText,ScrollText,Truck,Undo2,type LucideIcon} from "lucide-react";
import {Dw7} from "../drawn/Dw7";
import {Card,Chips,GoButton,Line,Tabs,drawnCss as css,pillClass,type Lang} from "../drawn-work/DrawnWork";
import {call} from "../../lib/facility-configuration/api";
import {amountText,useCurrencyNames} from "../../lib/currency-names";
import {facilityDayOf,facilityToday,useFacilityProfile} from "../../lib/facility-profile";
import {useCapabilities} from "../ui/ActionButton";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {StockFormButton} from "./StockDrawnForms";
import {codeWord,dueDay,matchStateOf,stockDay} from "./stock-words";
import {unreadWords,type Asked,listRows} from "./stock-lists";
import {stepHref} from "./open-step";
import {RecordPaymentButton} from "./PurchaseActions";
import {Facts,PaidPill,PurchaseList,To,cutNote,part,rowsOf,str,useAsked,type Row} from "./PurchaseList";
import {creditWords,ofSupplier,paidState,payWay,recordHref,stillComing,stoppedWord,supplierChangeWaiting,supplierFacts} from "./purchase-words";

const BUY="M21/procurement/office/",OFFICE="M22/stores/office/";
/** The jobs that see money on a supplier: buyers, approvers and those who match invoices. */
export const MONEY_RIGHTS=["m21:match","m21:approve","m21:order"] as const;
type Key="info"|"contacts"|"products"|"quotes"|"history"|"expected"|"orders"|"money"|"invoices"|"receipts"|"claims"|"docs";
const TABS:[Key,LucideIcon,string,string,boolean?][]=[["info",Building2,"Business information","Informations sur l’entreprise"],["contacts",Contact,"Contacts","Contacts"],
 ["products",Package,"Products supplied","Produits fournis"],["quotes",FileText,"Quotations","Devis"],["history",History,"Supply history","Historique des livraisons"],["expected",Truck,"Expected next","Attendu ensuite"],
 ["orders",FileCheck,"Purchase orders","Bons de commande"],["money",Coins,"Balance and payments","Solde et paiements",true],["invoices",ScrollText,"Invoices","Factures",true],
 ["receipts",ReceiptText,"Receipts","Reçus",true],["claims",Undo2,"Returns and claims","Retours et réclamations"],["docs",Files,"Documents","Documents"]];
/** What the stores service says is owed, one line per currency. */
type Balance={currency?:string;invoicedMinor?:unknown;creditedMinor?:unknown;paidMinor?:unknown;owedMinor?:unknown;statementMinor?:unknown;statementAt?:unknown;differenceMinor?:unknown};

/** While the rights are on their way the money is not read: it waits, and is never taken for "nothing is owed". */
const NOT_ASKED=<T,>()=>new Promise<T>(()=>undefined);

export function SupplierProfile({supplierId,row,lang,onSaved}:{supplierId:string;row:Row;lang:Lang;onSaved:()=>void}){
 useCurrencyNames();useFacilityProfile();
 const fr=lang==="fr",say=(en:string,f:string)=>fr?f:en,name=str(row.title);
 const day=(v:unknown)=>stockDay(v,lang,facilityDayOf),cash=(m:unknown,c:unknown)=>amountText(m,c,lang);
 const may=useCapabilities("operations",[...MONEY_RIGHTS,"m21:qualify","m21:create"]),money=MONEY_RIGHTS.some(p=>may.can(p)===true);
 const staff=useStaffNames(),who=(id:unknown)=>str(id)?colleague(staff,str(id))?.displayName||say("A member of staff","Un membre du personnel"):"";
 const tabs=TABS.filter(t=>money||!t[4]),[at,setAt]=useState<Key>("info"),tab=tabs.some(t=>t[0]===at)?at:"info",[owing,setOwing]=useState("all");
 const id=supplierId.toLowerCase();
 // One read each: a refused or lost read empties its own tab only.
 const [supplied]=useAsked(()=>call<{products?:unknown;quotations?:unknown;batches?:unknown}>(BUY+"suppliers/"+supplierId+"/supplied"),[id]);
 const [orders]=useAsked(()=>listRows(BUY+"orders?limit=200").then(r=>ofSupplier(r,id)),[id]);
 const [received]=useAsked(()=>listRows(BUY+"receipts?limit=200").then(r=>ofSupplier(r,id)),[id]);
 const [invoices,loadInvoices]=useAsked(()=>money?listRows(BUY+"invoices?limit=200").then(r=>ofSupplier(r,id)):NOT_ASKED<Row[]>(),[id,money]);
 const [balance,loadBalance]=useAsked<{balances?:Balance[]}>(()=>money?call(OFFICE+"supplier-balance?supplierId="+supplierId):NOT_ASKED<{balances?:Balance[]}>(),[id,money],{});
 const [payments,loadPayments]=useAsked<Row[]>(()=>money?call(BUY+"supplier-payments?limit=200&supplierRef="+supplierId):NOT_ASKED<Row[]>(),[id,money]);
 const [allBack]=useAsked(()=>call<Row[]>(BUY+"supplier-returns-credit?limit=200").then(rowsOf),[]);
 const [allClaims]=useAsked(()=>call<Row[]>(OFFICE+"complaints?limit=200").then(rowsOf),[]);
 const [allContracts]=useAsked(()=>call<Row[]>(BUY+"contracts?limit=200").then(rowsOf),[]);
 const [papers,loadPapers]=useAsked<Row[]>(()=>call(BUY+"supplier-documents?limit=200&supplierRef="+supplierId),[id]);
 const [forms]=useAsked<Row[]>(()=>call("M21/procurement/forms?limit=200&subjectId="+supplierId),[id,row]);
 const [scores]=useAsked(()=>call<{items?:Row[]}>(OFFICE+"supplier-scores?limit=200").then(r=>rowsOf(r.items)),[]);
 const [works]=useAsked(()=>call<Row[]>(BUY+"supplier-performance?limit=200").then(rowsOf),[]);
 const score=part(scores,v=>v.filter(x=>str(x.supplierId).toLowerCase()===id)),work=part(works,v=>ofSupplier(v,id));
 // A supplier outside a full list has figures that were not read: this is said, and is not "not rated".
 const unrated=(!score?.value?.length&&cutNote(scores,lang))||(!work?.value?.length&&cutNote(works,lang))||undefined;
 // These three lists hold every supplier, 200 rows at most: a full one is said, so nobody takes it for the whole past.
 const sentBack=part(allBack,v=>ofSupplier(v,id)),contracts=part(allContracts,v=>ofSupplier(v,id,"supplierId")),claims=part(allClaims,v=>v.filter(c=>name&&str(c.supplierName).trim().toLowerCase()===name.trim().toLowerCase()));
 const latest=(a:Asked<Row[]>|undefined)=>(a?.value?.length??0)>=200?say("Only the latest records were searched. Older ones are on the full list.","Seuls les enregistrements les plus récents ont été cherchés. Les plus anciens sont dans la liste complète."):undefined;
 const {facts,recordedBy,signedBy}=supplierFacts(rowsOf(forms?.value)),sc=score?.value?.[0],wk=work?.value?.[0];
 const paid=()=>{loadInvoices();loadBalance();loadPayments();};
 const percent=(v:unknown)=>str(v)?str(v)+" %":!sc&&cutNote(scores,lang)?"—":say("Not rated","Non noté");
 const list=(key:string,title:[string,string],got:Asked<Row[]>|undefined,cols:[string,string][],cells:(r:Row)=>ReactNode[],none:[string,string],more:{numeric?:number[];actions?:ReactNode;note?:string}={})=>
  <PurchaseList key={key} id={"supplier-"+key} title={say(...title)} lang={lang} got={got} cols={cols.map(c=>say(...c))} cells={cells} none={say(...none)} {...more}/>;
 const invoiceCells=(r:Row)=>[<To key="i" href={recordHref.invoice(r.itemId)}>{str(r.invoiceRef)}</To>,day(r.recordedAt),<To key="o" href={recordHref.order(r.itemId)}>{str(r.purchaseRef)||"—"}</To>,cash(r.amountMinor,r.currency),cash(r.paidMinor,r.currency),
  cash(paidState(r).left,r.currency),<span key="s" className={css.actions}><PaidPill row={r} lang={lang}/>{matchStateOf(r)!=="MATCHED"&&<small className={css.sub}>{codeWord(matchStateOf(r),lang)}</small>}</span>,
  <RecordPaymentButton key="p" invoiceRef={str(r.invoiceRef)} currency={str(r.currency).trim()} leftMinor={paidState(r).left??0} lang={lang} onSaved={paid}/>];
 const unpaid=(r:Row)=>(paidState(r).left??0)>0;
 const newDocument=<StockFormButton page="suppliers" id="supdoc" lang={lang} label={say("Add or renew document","Ajouter ou renouveler un document")} row={row} refText={name} onSaved={()=>{loadPapers();onSaved();}}/>;
 const statement=money?<GoButton href={recordHref.statement(supplierId)} icon={Printer} label={say("Statement (print)","Relevé (imprimer)")}/>:null;
 const contractList=list("contracts",["Contracts","Contrats"],contracts,[["Contract","Contrat"],["Period","Période"],["Ceiling","Plafond"],["State","État"]],
  r=>[<To key="c" href={stepHref("/workforce/procurement/contracts","show",str(r.contractId))}>{str(r.contractRef)}</To>,day(r.validFrom)+" → "+day(r.effectiveUntil||r.validUntil),cash(r.ceilingMinor,r.currency),codeWord(r.state,lang)],["No contract","Aucun contrat"],
  {note:latest(allContracts),actions:may.can("m21:qualify")!==false&&<GoButton href={stepHref("/workforce/procurement/contracts","new",supplierId)} icon={FilePlus} label={say("New contract","Nouveau contrat")}/>});
 const body:Record<Key,()=>ReactNode>={
  info:()=><><Card id="supplier-info" title={say("Business information","Informations sur l’entreprise")}>
    {forms?.why&&<Line>{unreadWords(forms.why,fr)}</Line>}{cutNote(forms,lang)&&<Line>{cutNote(forms,lang)}</Line>}
    <Facts rows={[[say("Legal name","Raison sociale"),name],[say("Status","État"),codeWord(row.status,lang)],[say("Supplier category","Catégorie de fournisseur"),fr?str(sc?.categoryFr)||str(row.categoryNameFr):str(sc?.categoryEn)||str(row.categoryNameEn)],[say("What they supply","Ce qu’il fournit"),facts.supplies],
     [say("Tax number (NIU)","Numéro fiscal (NIU)"),facts.taxNumber],[say("Address","Adresse"),facts.address],[say("Registration valid until","Immatriculation valable jusqu’au"),facts.registrationValidUntil?day(facts.registrationValidUntil):""],
     [say("Registered by","Enregistré par"),who(recordedBy)],[say("Approved by","Approuvé par"),who(signedBy)]]}/></Card>
   <Card id="supplier-performance" title={say("Performance","Performance")}>{(score?.why||work?.why)&&<Line>{unreadWords(score?.why??work?.why??null,fr)}</Line>}{unrated&&<Line>{unrated}</Line>}
    <Facts rows={[[say("Score","Note"),percent(sc?.scorePercent)],[say("Delivered on time","Livré à temps"),percent(sc?.onTimePercent)],[say("Accepted at inspection","Accepté au contrôle"),percent(sc?.qualityPercent)],
     [say("Units received / accepted","Unités reçues / acceptées"),wk?str(wk.received)+" / "+str(wk.accepted):""],[say("Lines with a quality problem","Lignes avec un problème de qualité"),str(wk?.qualityIssues)],[say("Returns","Retours"),str(wk?.returns)]]}/></Card></>,
  contacts:()=><Card id="supplier-contacts" title={say("Contacts","Contacts")} actions={<StockFormButton page="suppliers" id="supedit" lang={lang} label={say("Edit details","Modifier la fiche")} row={row} refText={name} onSaved={onSaved}/>}>
    <Facts rows={[[say("Contact person","Personne à contacter"),facts.contact],[say("Telephone","Téléphone"),facts.phone||str(row.phone)],[say("Email","E-mail"),facts.email||str(row.email)],[say("Address","Adresse"),facts.address]]}/></Card>,
  products:()=>list("products",["Every product supplied","Tous les produits fournis"],part(supplied,v=>rowsOf(v.products)),[["Item","Article"],["Last order","Dernière commande"],["Date","Date"],["Quantity","Quantité"],["Last pack price","Dernier prix du conditionnement"],["Times ordered","Fois commandé"]],
   r=>[str(r.stockItemId)?<To key="i" href={recordHref.item(r.stockItemId)}>{str(r.description)}</To>:str(r.description),<To key="o" href={recordHref.order(r.itemId)}>{str(r.purchaseRef)}</To>,day(r.orderedAt),(str(r.lastQuantity)+" "+str(r.unit)).trim(),cash(r.lastPriceMinor,r.currency),str(r.orders)],
   ["Nothing ordered yet","Rien de commandé pour l’instant"],{numeric:[4,5]}),
  quotes:()=>list("quotations",["Quotations","Devis"],part(supplied,v=>rowsOf(v.quotations)),[["Quotation","Devis"],["For","Pour"],["Received","Reçu le"],["Amount","Montant"],["Valid until","Valable jusqu’au"],["State","État"]],
   r=>[<To key="q" href={recordHref.quotation(r.itemId)}>{str(r.quoteRef)}</To>,str(r.title)||"—",day(r.recordedAt),cash(r.amountMinor,r.currency),day(r.validUntil),r.ordered===true?say("Ordered","Commandé"):r.expired===true?say("Out of date","Expiré"):say("Valid","Valable")],
   ["No quotation","Aucun devis"],{numeric:[3]}),
  history:()=><>{list("deliveries",["Goods received notes","Bons de réception"],received,[["Note","Bon"],["Order","Commande"],["Date","Date"],["Lines","Lignes"],["Accepted","Accepté"],["Refused","Refusé"]],
    r=>[<To key="r" href={recordHref.receipt(r.itemId,r.receiptRef)}>{str(r.receiptRef)}</To>,<To key="o" href={recordHref.order(r.itemId)}>{str(r.purchaseRef)}</To>,day(r.receivedAt),str(r.lines),str(r.accepted),str(r.refused)],["No delivery yet","Aucune livraison"],{numeric:[3,4,5]})}
   {list("batches",["Batches from this supplier","Lots de ce fournisseur"],part(supplied,v=>rowsOf(v.batches)),[["Batch","Lot"],["Item","Article"],["Expiry","Péremption"],["Accepted","Accepté"],["Delivery","Livraison"]],
    r=>[<To key="l" href={recordHref.batch(r.lot)}>{str(r.lot)}</To>,str(r.description),str(r.expiryDate)?day(r.expiryDate):"—",str(r.accepted),<To key="r" href={recordHref.receipt(r.itemId,r.receiptRef)}>{day(r.receivedAt)}</To>],["No batch","Aucun lot"],{numeric:[3]})}</>,
  expected:()=>list("expected",["Next expected supplies","Prochaines livraisons attendues"],part(orders,v=>v.filter(stillComing)),[["Order","Commande"],["Goods","Articles"],["Due","Prévue le"],["State","État"]],
   r=>{const due=dueDay(r),late=!!due&&due<facilityToday();return [<To key="o" href={recordHref.order(r.itemId)}>{str(r.purchaseRef)}</To>,str(r.title)||"—",due?day(due):say("No day agreed","Aucun jour convenu"),
    <span key="s" className={pillClass(late?"urgent":"waiting")}>{late?say("Late","En retard"):str(r.firstReceivedAt)?say("Part received","Reçu en partie"):say("On its way","En route")}</span>];},["Nothing expected","Rien d’attendu"]),
  orders:()=><>{list("orders",["Purchase orders","Bons de commande"],orders,[["Order","Commande"],["Goods","Articles"],["Date","Date"],["Due","Prévue le"],["Value","Valeur"],["State","État"]],
    r=>[<To key="o" href={recordHref.order(r.itemId)}>{str(r.purchaseRef)}</To>,str(r.title)||"—",day(r.orderedAt),dueDay(r)?day(dueDay(r)):"—",cash(r.amountMinor,r.currency),stoppedWord(r,fr)||codeWord(r.status||r.state,lang)],["No order","Aucune commande"],
    {numeric:[4],actions:may.can("m21:create")!==false&&<GoButton href={stepHref("/workforce/procurement/purchase-requisitions","new")} icon={Plus} label={say("New requisition","Nouvelle demande d’achat")}/>})}{contractList}</>,
  money:()=><><Card id="supplier-balance" title={say("Balance and statement reconciliation","Rapprochement du solde et du relevé")} actions={<>{statement}<StockFormButton page="suppliers" id="rcenter" lang={lang} label={say("Enter statement total","Saisir le total du relevé")} row={row} refText={name} onSaved={loadBalance}/></>}>
    {!balance||balance.why?<Line>{unreadWords(balance?.why??null,fr)}</Line>:!balance.value?.balances?.length?<Line>{say("No invoice yet: nothing is owed.","Aucune facture : rien n’est dû.")}</Line>
     :balance.value.balances.map(b=><Facts key={str(b.currency)} rows={[[say("Invoiced","Facturé"),cash(b.invoicedMinor,b.currency)],[say("Credit notes","Avoirs"),cash(b.creditedMinor,b.currency)],[say("Paid","Payé"),cash(b.paidMinor,b.currency)],[say("Balance we owe","Solde dû"),<b key="b">{cash(b.owedMinor,b.currency)}</b>],
      [say("Supplier statement","Relevé du fournisseur"),b.statementMinor===null||b.statementMinor===undefined?say("Not entered","Non saisi"):cash(b.statementMinor,b.currency)],[say("Difference","Écart"),b.differenceMinor===null||b.differenceMinor===undefined?"—":cash(b.differenceMinor,b.currency)]]}/>)}</Card>
   {list("payments",["Payments","Paiements"],payments,[["Payment","Paiement"],["Date","Date"],["Invoice","Facture"],["How","Moyen"],["Amount","Montant"]],
    r=>[str(r.paymentRef),day(r.paidOn),str(r.invoiceRef),payWay(r.method,fr),cash(r.amountMinor,r.currency)],["No payment recorded","Aucun paiement enregistré"],{numeric:[4],note:cutNote(payments,lang)})}</>,
  invoices:()=><><Chips label={say("Invoices","Factures")} active={owing} onChange={setOwing} items={[["all","All","Toutes"],["unpaid","To pay","À payer"],["paid","Paid","Payées"]].map(([k,en,f])=>({key:k,label:say(en,f),count:invoices?.value?.filter(r=>k==="all"||(k==="unpaid")===unpaid(r)).length}))}/>
   {list("invoices",["Invoices","Factures"],part(invoices,v=>v.filter(r=>owing==="all"||(owing==="unpaid")===unpaid(r))),[["Invoice","Facture"],["Date","Date"],["Order","Commande"],["Amount","Montant"],["Paid","Payé"],["To pay","À payer"],["State","État"],["",""]],invoiceCells,["No invoice","Aucune facture"],
    {note:creditWords(sentBack?.value,fr),numeric:[3,4,5],actions:may.can("m21:order")!==false&&<GoButton href={stepHref("/workforce/procurement/invoice-matching","new")} icon={FilePlus} label={say("Enter supplier invoice","Saisir la facture du fournisseur")}/>})}</>,
  receipts:()=>list("receipts",["Payment receipts","Reçus de paiement"],part(payments,v=>v.filter(r=>str(r.receiptRef))),[["Receipt","Reçu"],["Payment","Paiement"],["Invoice","Facture"],["Date","Date"],["Amount","Montant"]],
   r=>[str(r.receiptRef),str(r.paymentRef),str(r.invoiceRef),day(r.paidOn),cash(r.amountMinor,r.currency)],["No receipt","Aucun reçu"],{numeric:[4],note:cutNote(payments,lang)}),
  claims:()=><>{list("returns",["Returns to this supplier","Retours à ce fournisseur"],sentBack,[["Return","Retour"],["Order","Commande"],["Date","Date"],["Quantity","Quantité"],["Reason","Motif"],["Credit note","Avoir"]],
    r=>[<To key="r" href={stepHref("/workforce/stores/supplier-returns","show",str(r.returnId))}>{str(r.returnRef)}</To>,<To key="o" href={recordHref.order(r.itemId)}>{str(r.purchaseRef)}</To>,day(r.returnedAt),str(r.quantity),codeWord(r.reasonCode,lang),str(r.creditNoteRef)||codeWord(r.creditState,lang)],["No return","Aucun retour"],
    {note:latest(allBack),numeric:[3],actions:<GoButton href={stepHref("/workforce/stores/supplier-returns","new")} icon={Truck} label={say("Return to supplier","Retour au fournisseur")}/>})}
   {list("claims",["Quality claims","Réclamations qualité"],claims,[["Claim","Réclamation"],["Item","Article"],["Batch","Lot"],["What was seen","Ce qui a été constaté"],["State","État"]],
    r=>[<To key="c" href={recordHref.complaint(r.complaintId)}>{str(r.recordNo)||day(r.createdAt)}</To>,str(r.itemTitle),str(r.lot)||"—",str(r.description),codeWord(r.status,lang)],["No claim","Aucune réclamation"],
    {note:latest(allClaims),actions:<GoButton href={stepHref("/workforce/stores/quality-complaints","new")} icon={Plus} label={say("Report a product","Signaler un produit")}/>})}</>,
  docs:()=><>{list("documents",["Documents","Documents"],papers,[["Document","Document"],["Reference","Référence"],["Valid until","Valable jusqu’au"],["State","État"]],
    r=>[str(r.title)||codeWord(r.kind,lang),str(r.documentRef),day(r.validUntil),<span key="s" className={pillClass(str(r.state)==="VALID"?"done":"waiting")}>{codeWord(r.state,lang)}</span>],["No document on file","Aucun document"],{note:cutNote(papers,lang),actions:<>{statement}{newDocument}</>})}{contractList}</>,
 };
 // A change that waits is said with its new values: the person who asked knows it is not lost, the person who confirms sees what they confirm.
 const waiting=supplierChangeWaiting(rowsOf(forms?.value)),CHANGED:Record<string,string>={contact:say("Contact person","Personne à contacter"),phone:say("Telephone","Téléphone"),email:say("Email","E-mail"),address:say("Address","Adresse"),
  taxNumber:say("Tax number (NIU)","Numéro fiscal (NIU)"),supplies:say("What they supply","Ce qu’il fournit"),categoryId:say("Supplier category","Catégorie de fournisseur")};
 const changes=waiting?Object.entries(waiting.to).filter(([k])=>CHANGED[k]).map(([k,v])=>CHANGED[k]+(k==="categoryId"?"":say(": "," : ")+v)):[];
 return <Dw7><section aria-label={say("Supplier profile","Fiche fournisseur")}>
  {waiting&&<p role="status" data-change-waiting="">{say("A change of the details waits to be confirmed. Until then the earlier details stay. ","Une modification de la fiche attend d’être confirmée. D’ici là, les anciennes informations restent. ")+changes.join(" · ")}{who(waiting.by)&&say(" · Asked by "," · Demandé par ")+who(waiting.by)+"."}</p>}
  <Tabs label={say("Supplier profile","Fiche fournisseur")} active={tab} onChange={k=>setAt(k as Key)} items={tabs.map(([key,icon,en,f])=>({key,icon,label:say(en,f)}))}/>
  <div className="g360" data-supplier-tab={tab}>{body[tab]()}</div>
 </section></Dw7>;
}

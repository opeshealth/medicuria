/**
 * One page of the director's workspace (drawing 12). Supplies: items below their level, purchase orders, and one order opened.
 */
import {Clock,Eye,Plus,Printer,Send} from "lucide-react";
import {Btn,Card,Crumb,DocTable,Empty,Head,Kv,NcTable,NotConnected,Pill,Row,Table,Timeline} from "../../dashboards/dw/dw";
import {whatOf} from "../../../lib/audit/activity";
import {departmentName} from "../../../lib/service-names";
import {showTime} from "../../../lib/facility-profile";
import {Busy} from "../../statistics/ui";
import {PAGE,type DRow,AttachmentsCard,dmy,listOf,useRead} from "./shared";
import type {Director} from "./context";

/** Supplier contracts that end within 30 days. Only a contract that needs a decision is shown: with none, or none readable, there is no card. */
function ContractsEnding({w}:{w:Director}){
 const {tr,amt,printList}=w;
 const read=useRead("/api/operations/proxy/M21/procurement/office/contracts?limit=100",true,listOf);
 const rows=Array.isArray(read)?read.filter(x=>x.state==="ENDING_SOON"):[];
 if(!rows.length)return null;
 return <Card title={tr("Contracts ending soon","Contrats bientôt terminés")} id="su-con" extra={printList(tr("Contracts ending soon","Contrats bientôt terminés"),[tr("Supplier","Fournisseur"),tr("Contract","Contrat"),tr("Ends on","Se termine le"),tr("Ceiling","Plafond")],
  rows.map(x=>[String(x.supplierTitle??"—"),String(x.contractRef??""),dmy(x.effectiveUntil??x.validUntil),x.ceilingMinor==null?"—":amt(x.ceilingMinor,x.currency)]))}>
  <Table cols={[tr("Supplier","Fournisseur"),tr("Ends on","Se termine le"),tr("Ceiling","Plafond")]}
   rows={rows.map(x=>({key:String(x.contractId),cells:[<><b>{String(x.supplierTitle??"—")}</b><small>{String(x.contractRef??"")}</small></>,
    <span key="d" className="tnum">{dmy(x.effectiveUntil??x.validUntil)}</span>,<span key="c" className="tnum">{x.ceilingMinor==null?"—":amt(x.ceilingMinor,x.currency)}</span>]}))}/></Card>;
}

export function suppliesPage(w:Director){
 const {sv,orders,inbox,key,tr,L,stageLabel,askedBy,go,form_,doc,amt,personName,tick,more,belowPar,giveAction,listBar,approvalCols,buyTitle}=w;
 /* An order exists only once a purchase is approved: the ones that still wait are read from the approvals, stand first, and are decided there. */
 const waiting=inbox&&typeof inbox==="object"?inbox.items.filter(x=>x.kind==="REQUISITION"):[];
 const waitRows=sv("su",waiting,x=>buyTitle(x.title));
 const suRows=sv("su",Array.isArray(orders)?orders:[],x=>String(x.purchaseRef??x.supplierTitle??""));
 const suOne=key&&Array.isArray(orders)?orders.find(x=>String(x.itemId)===key)??null:null;
 const ORDER_WORDS:Record<string,[string,string,"ok"|"warn"|"urg"|"off"]>={ORDERED:["Ordered","Commandé","warn"],APPROVED:["Approved","Approuvé","ok"],
  RECEIVED:["Received","Reçu","ok"],PARTIALLY_RECEIVED:["Partly received","Reçu en partie","warn"],INVOICED:["Invoiced","Facturé","ok"],
  MATCHED:["Invoice checked","Facture vérifiée","ok"],PAID:["Paid","Payé","ok"],CLOSED:["Closed","Clos","off"],CANCELLED:["Cancelled","Annulé","off"],
  REJECTED:["Refused","Refusé","urg"],
  ORDER_APPROVAL:["Approved","Approuvé","ok"],ORDER_REJECTION:["Refused","Refusé","urg"],ORDER_CANCEL:["Cancelled","Annulé","off"]};
 /** The state of a purchase in words: a refusal or a cancellation outweighs the step it stood at. */
 const orderCode=(x:DRow)=>x.decision==="ORDER_REJECTION"||x.decision==="ORDER_CANCEL"?String(x.decision):String(x.orderState??x.state??"");
 const orderWord=(x:DRow)=>{const w=ORDER_WORDS[orderCode(x)];return w?tr(w[0],w[1]):whatOf(orderCode(x),L);};
 const orderPill=(x:DRow)=><Pill tone={ORDER_WORDS[orderCode(x)]?.[2]??"warn"}>{orderWord(x)}</Pill>;
 /** What the order also carries, only when it is there. */
 const facts=(x:DRow):[string,string][]=>[...(x.costCentre?[[tr("Cost centre","Centre de coût"),String(x.costCentre)] as [string,string]]:[]),
  ...(x.dueDeliveryOn?[[tr("Delivery due","Livraison prévue"),dmy(x.dueDeliveryOn)] as [string,string]]:[])];
 const lowCols=[tr("Item","Article"),tr("Left","Reste"),tr("Level","Seuil"),""];
 const suName=suOne?buyTitle(suOne.purchaseRef??suOne.title??tr("Purchase","Achat")):tr("Purchase","Achat");
 return key?<>
  <Crumb items={[{label:PAGE.supplies[L],go:()=>go("supplies")}]} current={suName}/>
  <Head icon={PAGE.supplies.icon} title={suName} sub={suOne?buyTitle(suOne.supplierTitle??suOne.title):""}>{suOne&&orderPill(suOne)}
   <Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!suOne}
    onClick={()=>suOne
     &&doc(tr("Purchase","Achat"),
      <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
       rows={[[tr("Request","Demande"),String(suOne.purchaseRef??"")],[tr("Supplier","Fournisseur"),String(suOne.supplierTitle??"—")],
        [tr("Amount","Montant"),amt(suOne.orderAmountMinor??suOne.amountMinor,suOne.currency)],[tr("Asked by","Par"),personName(suOne.askedBy)],
        ...facts(suOne),[tr("State","État"),orderWord(suOne)]]}/>)}/></Head>
  <div className="home2">
   <div>
    <Card title={tr("Request","Demande")} id="su-req">
     {orders===null?<Busy/>
      :suOne
      ?<Kv rows={[[tr("Request","Demande"),buyTitle(suOne.title??suOne.purchaseRef)],[tr("Supplier","Fournisseur"),String(suOne.supplierTitle??"—")],
       [tr("Amount","Montant"),<span key="a" className="tnum">{amt(suOne.orderAmountMinor??suOne.amountMinor,suOne.currency)}</span>],
       [tr("Asked by","Par"),personName(suOne.askedBy)],...facts(suOne),[tr("State","État"),<span key="s">{orderPill(suOne)}</span>]]}/>
      :!Array.isArray(orders)?<NotConnected title={tr("Not read","Non lu")} why={tr("The purchases could not be read.","Les achats n’ont pas pu être lus.")}/>
      :<Empty>{tr("This purchase is not in the list read.","Cet achat n’est pas dans la liste lue.")}</Empty>}
    </Card>
   </div>
   <div>
    <Card title={tr("History","Historique")} id="su-h">
     <Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")}
      items={suOne
       ?[...(suOne.createdAt?[{key:"c",what:tr("Asked","Demandé"),meta:personName(suOne.askedBy)+" · "+showTime(String(suOne.createdAt))}]:[]),
        ...(suOne.orderedAt?[{key:"o",what:tr("Ordered","Commandé"),meta:showTime(String(suOne.orderedAt))}]:[]),
        ...(suOne.decision?[{key:"d",what:orderWord({state:suOne.decision}),meta:String(suOne.purchaseRef??"")}]:[])]
       :[]}/>
    </Card>
    <AttachmentsCard reg="director-supplies" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/>
    <Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></div>
  </div>
 </>
  :<>
   <Head icon={PAGE.supplies.icon} title={PAGE.supplies[L]} sub={tr("What is short and what was ordered.","Ce qui manque et ce qui est commandé.")}>
    {more("supplies")}</Head>
   <Card title={tr("Below the agreed level","Sous le seuil")} id="su-low" extra={w.printList(tr("Below the agreed level","Sous le seuil"),[tr("Item","Article"),tr("Cupboard","Armoire"),tr("Left","Reste"),tr("Level","Seuil")],
    (Array.isArray(belowPar)?belowPar:[]).map(r=>[String(r.title??r.sku??""),departmentName(String(r.unitCode??""),L)??"",String(r.cupboardQuantity??"—"),String(r.parQuantity??"—")]))}>
    {belowPar===null?<Busy/>:Array.isArray(belowPar)?(belowPar.length===0?<Empty>{"none" in belowPar&&belowPar.none===true?tr("No level is set for a ward cupboard yet. The stores set them.","Aucun seuil n’est encore défini pour une armoire de service. Le magasin les définit.")
     :tr("Nothing below the agreed level.","Rien sous le seuil.")}</Empty>
     :<Table cols={lowCols}
      rows={belowPar.map(r=>({key:String(r.parId),
       cells:[<><b>{String(r.title??r.sku??"")}</b><small>{tr("Cupboard: ","Armoire : ")}{departmentName(String(r.unitCode??""),L)}</small></>,
        <span key="l" className="tnum">{String(r.cupboardQuantity??"—")}</span>,<span key="p" className="tnum">{String(r.parQuantity??"—")}</span>,
        <Btn key="a" icon={Send} label={tr("Ask stores","Demander au magasin")}
         onClick={()=>giveAction(tr("Restock: ","Réapprovisionner : ")+String(r.title??r.sku??"")
          +(r.unitCode?" · "+(departmentName(String(r.unitCode),L)??""):""))}/>]}))}/>)
     :<NcTable cols={lowCols} why={tr("The items below the agreed level could not be read.","Les articles sous le seuil n’ont pas pu être lus.")}/>}</Card>
   {/* "Print list": the purchases as they are shown (searched, sorted), those that wait first, through the one print preview (doc). */}
   <Card title={tr("Purchases","Achats")} id="su-buy" extra={<Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!(waitRows.length+suRows.length)}
    onClick={()=>doc(tr("Purchases","Achats"),<DocTable head={approvalCols.slice(0,4)}
     rows={[...waitRows.map(x=>[buyTitle(x.title),x.amountMinor==null?"—":amt(x.amountMinor,x.currency),askedBy(x),stageLabel(x.stage)]),
      ...suRows.map(r=>[[buyTitle(r.title??r.purchaseRef),r.supplierTitle].filter(Boolean).map(String).join(" · "),amt(r.orderAmountMinor??r.amountMinor,r.currency),personName(r.askedBy),orderWord(r)])]}/>)}/>}>
    {Array.isArray(orders)&&orders.length+waiting.length>0&&listBar("su",suRows.length+waitRows.length,orders.length+waiting.length)}
    {waitRows.length>0&&<Table cols={approvalCols}
     rows={waitRows.map(x=>({key:"w"+String(x.id),
      cells:[<><b>{buyTitle(x.title)}</b><small>{tr("Waits for a decision","Attend une décision")}</small></>,
       <span key="a" className="tnum">{x.amountMinor==null?"—":amt(x.amountMinor,x.currency)}</span>,askedBy(x),<Pill key="s" tone="warn" icon={Clock}>{stageLabel(x.stage)}</Pill>,
       <Btn key="o" icon={Eye} label={tr("Review","Examiner")} onClick={()=>go("approvals",String(x.id))}/>]}))}/>}
    {inbox!==null&&(typeof inbox!=="object"||inbox.unavailable.includes("M21"))&&<p className="note">
     {tr("The purchases that wait for a decision could not be read.","Les achats qui attendent une décision n’ont pas pu être lus.")}</p>}
    {orders===null?<Busy/>
     :!Array.isArray(orders)?<NcTable cols={approvalCols} why={tr("The purchases could not be read.","Les achats n’ont pas pu être lus.")}/>
     :orders.length===0?waiting.length>0?null:<Empty>{tr("No purchase order.","Aucun bon de commande.")}</Empty>:suRows.length===0?waitRows.length>0?null:<Empty>{tr("Nothing matches.","Rien ne correspond.")}</Empty>
     :<Table cols={approvalCols}
      rows={suRows.slice(0,50).map((r,i)=>({key:String(r.itemId??i),
       cells:[<><b>{buyTitle(r.title??r.purchaseRef)}</b><small>{[r.purchaseRef,r.supplierTitle].filter(Boolean).map(String).join(" · ")}</small></>,
        <span key="a" className="tnum">{amt(r.orderAmountMinor??r.amountMinor,r.currency)}</span>,personName(r.askedBy),<span key="s">{orderPill(r)}</span>,
        r.itemId?<Btn key="o" icon={Eye} label={tr("Review","Examiner")} onClick={()=>go("supplies",String(r.itemId))}/>:""]}))}/>}
    {suRows.length>50&&<p className="fnote">
     {tr("The first 50 are shown. Search to find another.","Les 50 premiers sont affichés. Cherchez pour en trouver un autre.")}</p>}</Card>
   <ContractsEnding w={w}/>
  </>;
}

/**
 * One page of the director's workspace (drawing 12). Money: the figures of the period, the daily closings, budgets, suppliers, and one closing opened.
 */
import {belowZero} from "../../../lib/status-colours";
import {Banknote,Clock,Download,Eye,Landmark,Printer,Truck,type LucideIcon} from "lucide-react";
import {Bars,Btn,Card,Crumb,DocTable,Empty,Grid,Head,Kpis,Kv,NcTable,NotConnected,Pill,Row,Table,type Kpi} from "../../dashboards/dw/dw";
import {exportCsv} from "../../hr/people/lists";
import {FigureTable} from "../../statistics/FigureTable";
import {Busy} from "../../statistics/ui";
import {chargeKind} from "../../../lib/billing-and-cashier/charge-kind";
import {PAGE,num,moneyOf,currencyDigits,type Closing,type DRow,dmy,receivedOf,summaryFigure,nOf,closingsByDay,cashBankFigure,perCurrency} from "./shared";
import type {Director} from "./context";

export function moneyPage(w:Director){
 const {perRows,noFigure,tr,key,closings,budgets,L,dayMethods,m,go,doc,financeDoc,financeReady,budgetUse,orUnrecorded,personName,
  closeSpan,zone,t,more,printList,periodItem,periodBar,retryBar,period,choice,dialog,periodSum,amt,cashBank,
  debts,areaState,waitFor}=w;
 /* A charge carries its kind of service and no department: the bars say what the records can say. One scale is one currency. */
 const byKind=perRows.filter(r=>r.indicatorKey==="finance.charges_posted_amount"&&r.status==="OBSERVED"&&!!r.dims.service&&Object.keys(r.dims).length===2);
 const kindCodes=[...new Set(byKind.map(r=>r.dims.currency))];
 const kindBars=(code:string)=>byKind.filter(r=>r.dims.currency===code).map(r=>[chargeKind(r.dims.service,L),
  num(r)??0] as [string,number]).sort((a,b)=>b[1]-a[1]);
 const ncKpi=(label:string,icon:LucideIcon,read:unknown):Kpi=>({label,icon,...noFigure(read)});
 const closingCols=[tr("Day","Jour"),tr("Received","Encaissé"),tr("Paid out","Décaissé"),tr("Moved to bank or safe","Mis en banque ou au coffre"),tr("Net","Solde"),""];
 /* An older service ignores the period and sends its latest hundred: what lies outside the period is left out here, and a cut list says so. */
 const allClosings=Array.isArray(closings)?closingsByDay(closings,zone).filter(c=>!closeSpan||c.day>=closeSpan.from&&c.day<=closeSpan.to):[];
 const cutShort=Array.isArray(closings)&&closings.length>=100&&!closings[0]?.closingDay;
 const dayClosings=key?allClosings.filter(c=>c.day===key):[];
 const dayShifts=dayClosings.flatMap(c=>c.shifts);
 const till=(c:Closing):[string,string][]=>[[tr("Cash received","Espèces reçues"),orUnrecorded(c.received,c.currency)],
  [tr("Paid out (refunds and bills)","Décaissé (remboursements et factures)"),orUnrecorded(c.paidOut,c.currency)],[tr("Net","Solde"),orUnrecorded(c.net,c.currency)],
  [tr("Moved to the bank or the safe","Mis en banque ou au coffre"),orUnrecorded(c.moved,c.currency)],[tr("Difference at count","Écart de caisse"),m(c.variance,c.currency)]];
 const shiftCols=[tr("Till closing","Clôture de caisse"),tr("Cashier","Caissier"),tr("Closed by","Clôturée par"),tr("Difference","Écart"),tr("Reason","Motif")];
 const shiftRows=dayShifts.map(x=>[x.shiftNumber==null?"—":String(x.shiftNumber),personName(x.cashierId),personName(x.closedBy),m(nOf(x.varianceMinor),x.currency),
  String(x.varianceReason??"")||"—"]);
 const debtsRead=debts&&typeof debts==="object"?debts:null;
 const financeDebt=debtsRead?.finance?perCurrency(debtsRead.finance,"toPayMinor",L)??tr("nothing to pay","rien à payer"):tr("could not be read","non lu");
 const percents=budgetUse.map(b=>[b.name,Math.round(100*b.used/nOf(b.row.limitMinor))] as [string,number]);
 const METHOD:Record<string,[string,string]>={CASH:["Cash","Espèces"],MOBILE_MONEY:["Mobile money","Mobile money"],CARD:["Card","Carte"],
  BANK_TRANSFER:["Bank transfer","Virement bancaire"],OTHER:["Other","Autre"]};
 const methodCols=[tr("Way of payment","Mode de paiement"),tr("Received","Encaissé"),tr("Paid back","Remboursé")];
 const read3=dayMethods&&typeof dayMethods==="object"?dayMethods:null;
 const methodRows=(read3?.items??[]).map(x=>{const a=METHOD[String(x.method)]??METHOD.OTHER;
  return [tr(a[0],a[1]),m(nOf(x.receivedMinor),x.currency),m(nOf(x.paidBackMinor),x.currency)];});
 const insurerRows=(read3?.insurers
  ??[]).flatMap(x=>[[tr("Billed to insurers","Facturé aux assureurs"),m(nOf(x.billedMinor),x.currency)],
   [tr("Paid by insurers","Payé par les assureurs"),m(nOf(x.settledMinor),x.currency)]] as [string,string][]);
 const methodCard=<Card title={tr("By way of payment","Par mode de paiement")} id="mo-method">
  {dayMethods===null?<Busy/>:!read3?<NotConnected title={tr("Not read","Non lu")} why={tr("The payments of this day could not be read.","Les paiements de ce jour n’ont pas pu être lus.")}/>
   :methodRows.length+insurerRows.length===0?<Empty>{tr("No payment on this day.","Aucun paiement ce jour.")}</Empty>
   :<>
    {methodRows.length>0&&<Table cols={methodCols}
     rows={methodRows.map((r,i)=>({key:String(i),cells:[r[0],<span key="r" className="tnum">{r[1]}</span>,<span key="b" className="tnum">{r[2]}</span>]}))}/>}
    {insurerRows.length>0&&<Kv rows={insurerRows.map(([a,b])=>[a,<span key="v" className="tnum">{b}</span>])}/>}
    <p className="fnote">
     {tr("Payments and deposits confirmed on this day, as billing recorded them.","Paiements et acomptes confirmés ce jour, tels que la facturation les a enregistrés.")}
    </p>
  </>}
 </Card>;
 return key?<>
  <Crumb items={[{label:PAGE.money[L],go:()=>go("money")}]} current={dmy(key)}/>
  <Head icon={PAGE.money.icon} title={tr("Closing of ","Clôture du ")+dmy(key)}
   sub={tr("Counted at the till. Who closed each one is shown below.","Compté à la caisse. Qui a clôturé chacune est indiqué ci-dessous.")}>
   {/* Drawn printout "Daily closing" (CLÔTURE JOURNALIÈRE) of this day, from the cashier closings already read below. */}
   <Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!dayClosings.length}
    onClick={()=>doc(tr("Daily closing","Clôture journalière")+" · "+dmy(key),
     <>
      {dayClosings.map(c=><DocTable key={c.currency} head={[tr("Item","Élément"),c.currency]} rows={till(c)}/>)}
      <DocTable head={shiftCols} rows={shiftRows}/>
      {methodRows.length>0&&<DocTable head={methodCols} rows={methodRows}/>}
      {insurerRows.length>0&&<DocTable head={[tr("Insurance","Assurance"),tr("Amount","Montant")]} rows={insurerRows}/>}</>)}/>
  </Head>
  <Card title={tr("Figures","Chiffres")} id="mo-fig">
   {closings===null?<Busy/>
    :!Array.isArray(closings)?<NotConnected title={tr("Not read","Non lu")} why={tr("The cashier’s daily closings could not be read.","Les clôtures journalières de la caisse n’ont pas pu être lues.")}/>
    :dayClosings.length===0?<Empty>{tr("No closing on this day.","Aucune clôture ce jour.")}</Empty>
    :<>
     {dayClosings.map(c=><Kv key={c.currency} rows={till(c).map(([a,b])=>[a,<span key="v" className="tnum">{b}</span>])}/>)}
     <Table cols={shiftCols} rows={dayShifts.map((x,i)=>({key:String(x.shiftId??i),cells:shiftRows[i].map((v,j)=><span key={j} className={j===0||j===3?"tnum":undefined}>{v}</span>)}))}/>
     <p className="fnote">
      {tr("A till closing counts cash only. Every way of payment is below.",
       "Une clôture de caisse ne compte que les espèces. Tous les modes de paiement sont ci-dessous.")}
     </p>
   </>}
  </Card>
  {methodCard}</>
  :<>
   <Head icon={PAGE.money.icon} title={PAGE.money[L]}
    sub={(closeSpan?dmy(closeSpan.from)+" – "+dmy(closeSpan.to)+". ":"")
     +tr("Balances, debts and budgets are those of today. Read only here.","Soldes, dettes et budgets sont ceux d’aujourd’hui. Lecture seule.")}>
    <Btn icon={Printer} label={tr("Monthly finance summary","Synthèse financière")} onClick={financeDoc} disabled={!financeReady}/>
    {more("money",[periodItem,...(allClosings.length?[{key:"csv",icon:Download,label:tr("Export the closings","Exporter les clôtures"),
     onClick:()=>exportCsv("closings",[closingCols.slice(0,5),...allClosings.map(c=>[dmy(c.day),orUnrecorded(c.received,c.currency),orUnrecorded(c.paidOut,c.currency),
      orUnrecorded(c.moved,c.currency),orUnrecorded(c.net,c.currency)])])}]:[])])}</Head>
   {periodBar}{retryBar(period)}
   <Kpis items={[
    /* The four drawn tiles, in drawn order. Revenue and Owed by insurers come from billing (M19) through GET governance/money-summary;
       their dialogs also give the invoiced amount and what patients owe from the statistics service. */
    (f=>({label:choice.preset==="thisMonth"?tr("Revenue this month","Recettes du mois"):tr("Revenue this period","Recettes de la période"),icon:Banknote,
     ...(f?{value:f,tone:"ok" as const,
      go:()=>dialog(tr("Revenue","Recettes"),
       <>{(periodSum as DRow[]).map(x=><Kv key={String(x.currency)}
        rows={([["revenueMinor",tr("Payments of bills","Paiements de factures")],["depositsMinor",tr("Deposits received","Acomptes reçus")],
         ["receivedMinor",tr("Total received","Total reçu")],
         ["insurersPaidMinor",tr("Paid by insurers","Payé par les assureurs")],["paidBackMinor",tr("Paid back to patients","Remboursé aux patients")],
         ["invoicedMinor",tr("Invoiced","Facturé")]] as const).map(([f,label])=>[label,
          <span key="v" className="tnum">{orUnrecorded(f==="receivedMinor"?receivedOf(x):x[f] as number|undefined,x.currency)}</span>])}/>)}
        <p className="fnote">{tr("The revenue figure is what patients paid on their bills. Total received adds the deposits, as the cashier and finance count it. The other lines are not added.",
         "Le chiffre des recettes est ce que les patients ont payé sur leurs factures. Le total reçu y ajoute les acomptes, comme à la caisse et à la finance. Les autres lignes n’y sont pas ajoutées.")}</p></>)}
      :noFigure(periodSum))}))(summaryFigure(periodSum,
      "revenueMinor",L)) as Kpi,
    (cashBankFigure(cashBank,L)
     ?{label:tr("Cash and bank","Caisse et banque"),value:cashBankFigure(cashBank,L)!,icon:Landmark,
      go:()=>dialog(tr("Cash and bank","Caisse et banque"),
       <><Row>{printList(tr("Cash and bank","Caisse et banque"),[tr("Account","Compte"),tr("Code","Code"),tr("Balance","Solde")],
         (cashBank as DRow[]).map(x=>[String(x.name??""),String(x.accountCode??""),amt(x.balanceMinor,x.currency)]))}</Row>
       <Table cols={[tr("Account","Compte"),tr("Balance","Solde")]}
        rows={(cashBank as DRow[]).map((x,i)=>({key:String(x.accountCode??i)+String(x.currency??""),
         cells:[<><b>{String(x.name??"")}</b><small className="tnum">{String(x.accountCode??"")}</small></>,
          <span key="b" className={"tnum "+(belowZero(x.balanceMinor)??"")}>{amt(x.balanceMinor,x.currency)}</span>]}))}/></>)}
     :ncKpi(tr("Cash and bank","Caisse et banque"),Landmark,cashBank)),
    (f=>({label:tr("Owed by insurers","Dû par les assureurs"),icon:Clock,...(f?{value:f,tone:"warn" as const,
     go:()=>dialog(tr("Owed by insurers","Dû par les assureurs"),
      <>
       <Table cols={[tr("Currency","Devise"),tr("Owed by insurers","Dû par les assureurs")]}
        rows={(periodSum as DRow[]).map(x=>({key:String(x.currency),
         cells:[String(x.currency),<span key="o" className={"tnum "+(belowZero(x.owedByInsurersMinor)??"")}>{amt(x.owedByInsurersMinor,x.currency)}</span>]}))}/>
       <FigureTable rows={perRows.filter(r=>r.indicatorKey==="finance.outstanding_patient_amount"||r.indicatorKey==="finance.outstanding_payer_amount")}
        caption={tr("Owed","Dû")} showArea={false}/>
    </>)}
     :noFigure(periodSum))}))(summaryFigure(periodSum,
      "owedByInsurersMinor",L)) as Kpi,
    /* Purchasing and finance may both hold the same paper bill: two figures side by side, never one total. */
    (debtsRead
     ?{label:tr("Owed to suppliers","Dû aux fournisseurs"),value:perCurrency(debtsRead.purchasing,"owedMinor",L)??"—",icon:Truck,
      hint:tr("Finance bills to pay: ","Factures à payer (finance) : ")+financeDebt,
      go:()=>dialog(tr("Owed to suppliers","Dû aux fournisseurs"),
       <>
        <Row>{printList(tr("Owed to suppliers","Dû aux fournisseurs"),[tr("Supplier","Fournisseur"),tr("Billed","Facturé"),tr("Paid","Payé"),tr("Credited","Avoirs"),tr("Owed","Dû")],
         debtsRead.suppliers.map(x=>[String(x.supplier??""),...["billedMinor","paidMinor","creditedMinor","owedMinor"].map(f=>amt(x[f],x.currency))]))}</Row>
        <Table cols={[tr("Supplier","Fournisseur"),tr("Billed","Facturé"),tr("Paid","Payé"),tr("Credited","Avoirs"),tr("Owed","Dû")]}
         rows={debtsRead.suppliers.map((x,i)=>({key:String(x.supplierId??i)+String(x.currency),
          cells:[<b key="s">{String(x.supplier??"")}</b>,...["billedMinor","paidMinor","creditedMinor","owedMinor"].map(f=>
           <span key={f} className={"tnum "+(belowZero(x[f])??"")}>{amt(x[f],x.currency)}</span>)]}))}/>
        <Kv rows={[[tr("Bills recorded by finance, to pay","Factures saisies par la finance, à payer"),<span key="f" className="tnum">{financeDebt}</span>]]}/>
        <p className="fnote">{tr("The same bill may be recorded in both places, so the two are not added.",
         "Une même facture peut être saisie aux deux endroits : les deux ne sont pas additionnées.")}</p></>)}
     :ncKpi(tr("Owed to suppliers","Dû aux fournisseurs"),Truck,debts))]}/>
   <Card title={tr("Daily closings","Clôtures journalières")} id="mo-close" extra={printList(tr("Daily closings","Clôtures journalières"),closingCols.slice(0,5),
    allClosings.map(c=>[dmy(c.day),orUnrecorded(c.received,c.currency),orUnrecorded(c.paidOut,c.currency),orUnrecorded(c.moved,c.currency),orUnrecorded(c.net,c.currency)]),closeSpan?dmy(closeSpan.from)+" – "+dmy(closeSpan.to):undefined)}>
    {closings===null?<Busy/>
     :!Array.isArray(closings)
     ?<NcTable cols={closingCols} why={tr("The cashier’s daily closings could not be read.","Les clôtures journalières de la caisse n’ont pas pu être lues.")}/>
     :allClosings.length===0?<Empty>{tr("No till closed in this period.","Aucune caisse clôturée sur cette période.")}</Empty>
     :<Table cols={closingCols}
      rows={allClosings.map(c=>({key:c.day+c.currency,
       cells:[<span key="d" className="tnum">{dmy(c.day)}{c.variance!==0&&<> <Pill tone="warn">{tr("Difference","Écart")}</Pill></>}</span>,
        <span key="r" className="tnum">{orUnrecorded(c.received,c.currency)}</span>,<span key="p" className="tnum">{orUnrecorded(c.paidOut,c.currency)}</span>,
        <span key="b" className="tnum">{orUnrecorded(c.moved,c.currency)}</span>,<span key="n" className="tnum">{orUnrecorded(c.net,c.currency)}</span>,
        <Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("money",c.day)}/>]}))}/>}
    {cutShort&&<p className="fnote">{tr("Only the latest hundred closings could be read: older days may be missing.",
     "Seules les cent dernières clôtures ont pu être lues : des jours plus anciens peuvent manquer.")}</p>}
   </Card>
   <Grid n={2}>
    {areaState(period,"finance").kind!=="hide"&&<Card title={tr("Billed by kind of service","Facturé par type de prestation")} id="mo-dept">
     {waitFor(period,"finance",
      byKind.length===0?<Empty>{tr("Nothing billed in this period.","Rien de facturé sur cette période.")}</Empty>
       :<>{kindCodes.map(code=><Bars key={code} items={kindBars(code)} empty="" fmt={v=>moneyOf(Math.round(v*10**currencyDigits(code)),code,L)}/>)}
        <p className="fnote">{tr("A charge does not carry its department yet.","Un acte ne porte pas encore son service.")}</p></>)}
    </Card>}
    <Card title={tr("Budget used","Budget utilisé")} id="mo-bud">
     {budgets===null?<Busy/>
      :Array.isArray(budgets)?<Bars items={percents} empty={tr("No budget set.","Aucun budget défini.")} fmt={v=>v+" %"}/>
      :<NotConnected title={tr("Not read","Non lu")} why={tr("The budgets could not be read.","Les budgets n’ont pas pu être lus.")}/>}
    </Card>
  </Grid></>;
}

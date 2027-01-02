/**
 * Printouts of the director used by more than one page: a table of figures, and the staff summary (Staff and Reports).
 */
import {DocTable} from "../../dashboards/dw/dw";
import {whatOf} from "../../../lib/audit/activity";
import {departmentName} from "../../../lib/service-names";
import {costCentreName} from "../../../lib/billing-and-cashier/charge-kind";
import {displayValue} from "../../../lib/statistics/table.mjs";
import type {FlatRow} from "../../../lib/statistics/types";
import {type DRow,type SupplierDebts,cashBankFigure,closingsByDay,dmy,expiringTitle,nOf,perCurrency,receivedOf} from "./shared";
import type {DirectorData} from "./data";
import type {DirectorPieces} from "./pieces";

/** The printouts used by more than one page, and what they are filled with. */
export function directorDocuments(w:DirectorData&DirectorPieces){
 const {doc,tr,L,staffFig,staffCount,onDuty,onLeave,vacant,range,zone,perRows,periodSum,cashBank,debts,closings,budgets,amt,orUnrecorded}=w;
 const notRead=tr("Not read","Non lu");
 /** The dates a paper covers, under its title. */
 const covers=range?dmy(range.from)+" – "+dmy(range.to):undefined;
/** The totals of the period and, for the whole hospital, the same figures by ward and by clinic. The title says which dates it covers. */
 const figureDoc=(title:string,rows:FlatRow[])=>{
  const split=rows.filter(r=>r.status==="OBSERVED"&&Object.keys(r.dims).length===1&&(!!r.dims.ward||!!r.dims.clinic));
  doc(title,<><DocTable head={[tr("Item","Élément"),tr("Value","Valeur")]}
   rows={rows.filter(r=>r.breakdown===""&&r.status!=="NOT_CAPTURED").map(r=>[r.indicator,displayValue(r,L)])}/>
   {split.length>0&&<DocTable head={[tr("Ward or clinic","Unité ou consultation"),tr("Item","Élément"),tr("Value","Valeur")]}
    rows={split.map(r=>[departmentName(r.dims.ward??r.dims.clinic,L)??"",r.indicator,displayValue(r,L)])}/>}</>,covers);};
 /** Budgets with the part used: what was ordered less what was given back, against the limit. */
 const budgetUse=Array.isArray(budgets)?budgets.filter(b=>nOf(b.limitMinor)>0).map(b=>({row:b,name:costCentreName(b.costCentre,L),
  used:nOf(b.committedMinor)-nOf(b.releasedMinor)})):[];
 const debtsRead=debts&&typeof debts==="object"?debts as SupplierDebts:null;
 /**
  * Finance summary (drawn print, from Money and from Reports): the money of the period and the balances of today, line by line in each currency.
  * The statistics alone carry no amount without a currency, so the paper is filled from the services that hold the money. What was not read says so.
  */
 const financeDoc=()=>{
  const days=Array.isArray(closings)?closingsByDay(closings,zone):[],codes=[...new Set(days.map(d=>d.currency))];
  const sum=(code:string,f:"received"|"paidOut"|"moved")=>days.filter(d=>d.currency===code).reduce<number|null>((n,d)=>n===null||d[f]===null?null:n+d[f],0);
  const missing=(what:string)=><p className="note">{what+tr(": "," : ")+notRead+"."}</p>;
  doc(tr("Finance summary","Synthèse financière"),<>
   {Array.isArray(periodSum)?<DocTable head={[tr("Money of the period","Argent de la période"),...periodSum.map(x=>String(x.currency))]}
    rows={([["revenueMinor",tr("Payments of bills","Paiements de factures")],["depositsMinor",tr("Deposits received","Acomptes reçus")],
     ["receivedMinor",tr("Total received","Total reçu")],
     ["insurersPaidMinor",tr("Paid by insurers","Payé par les assureurs")],["paidBackMinor",tr("Paid back to patients","Remboursé aux patients")],
     ["invoicedMinor",tr("Invoiced","Facturé")],["owedByInsurersMinor",tr("Owed by insurers today","Dû par les assureurs aujourd’hui")]] as const)
     .map(([f,label])=>[label,...periodSum.map(x=>orUnrecorded(f==="receivedMinor"?receivedOf(x):x[f] as number|undefined,x.currency))])}/>:missing(tr("Money of the period","Argent de la période"))}
   {Array.isArray(cashBank)?<DocTable head={[tr("Cash and bank today","Caisse et banque aujourd’hui"),tr("Balance","Solde")]}
    rows={[...cashBank.map(x=>[String(x.name??x.accountCode??""),amt(x.balanceMinor,x.currency)]),[tr("Total","Total"),cashBankFigure(cashBank,L)??"—"]]}/>
    :missing(tr("Cash and bank","Caisse et banque"))}
   {debtsRead?<DocTable head={[tr("Owed to suppliers today","Dû aux fournisseurs aujourd’hui"),tr("Amount","Montant")]}
    rows={[...debtsRead.suppliers.filter(x=>nOf(x.owedMinor)!==0).map(x=>[String(x.supplier??""),amt(x.owedMinor,x.currency)]),
     [tr("Total of purchasing","Total des achats"),perCurrency(debtsRead.purchasing,"owedMinor",L)??"—"],
     [tr("Bills recorded by finance, to pay","Factures saisies par la finance, à payer"),debtsRead.finance?perCurrency(debtsRead.finance,"toPayMinor",L)??"—":notRead]]}/>
    :missing(tr("Owed to suppliers","Dû aux fournisseurs"))}
   {Array.isArray(closings)?<DocTable head={[tr("Daily closings","Clôtures journalières"),tr("Received","Encaissé"),tr("Paid out","Décaissé"),
    tr("Moved to bank or safe","Mis en banque ou au coffre")]}
    rows={[...days.map(d=>[dmy(d.day),orUnrecorded(d.received,d.currency),orUnrecorded(d.paidOut,d.currency),orUnrecorded(d.moved,d.currency)]),
     ...codes.map(c=>[tr("Total","Total"),...(["received","paidOut","moved"] as const).map(f=>orUnrecorded(sum(c,f),c))])]}/>
    :missing(tr("Daily closings","Clôtures journalières"))}
   {Array.isArray(budgets)?budgetUse.length>0&&<DocTable head={[tr("Budget","Budget"),tr("Used","Utilisé"),tr("Limit","Plafond")]}
    rows={budgetUse.map(b=>[b.name,amt(b.used,b.row.currency),amt(b.row.limitMinor,b.row.currency)])}/>:missing(tr("Budgets","Budgets"))}
   <DocTable head={[tr("Number of documents","Nombre de documents"),tr("Value","Valeur")]}
    rows={perRows.filter(r=>r.breakdown===""&&r.area==="finance"&&r.status!=="NOT_CAPTURED").map(r=>[r.indicator,displayValue(r,L)])}/>
  </>,covers);};
 const financeReady=[periodSum,cashBank,debts,closings,budgets].every(v=>v!==null);
 /* Staff summary (drawn print): the HR figures read for this screen (M24 through the HR api); a figure not read prints "Not read", never zero. */
 /* Lateness and unjustified absence this month (M24 staff-figures); absent while the running HR service is older. A figure without clock records is said so, never zero. */
 const att=staffFig&&typeof staffFig==="object"&&staffFig.attendanceThisMonth&&typeof staffFig.attendanceThisMonth==="object"?staffFig.attendanceThisMonth as DRow:null;
 const attRows=(x:DRow):[string,string][]=>{const clock=(v:unknown)=>typeof v==="number"?String(v):tr("Attendance not recorded","Présence non enregistrée");return [
  [tr("Unjustified absences","Absences injustifiées"),String(nOf(x.unjustifiedAbsences))],
  [tr("Absences waiting for a decision","Absences à examiner"),String(nOf(x.absencesToDecide))],
  [tr("Late arrivals","Arrivées en retard"),clock(x.lateArrivals)],[tr("Staff who came late","Personnes arrivées en retard"),clock(x.lateStaff)],
  [tr("Shifts without a clock record","Postes sans pointage"),clock(x.shiftsWithoutClockRecord)]];};
 const staffSummary=()=>{const n=(v:unknown)=>typeof v==="number"?String(v):v==="unplanned"?tr("No posts planned yet","Aucun poste planifié pour l’instant"):notRead;
  const f=staffFig&&typeof staffFig==="object"?staffFig:null;
  const abs=(f?.absenceThisMonth??null) as DRow|null;
  doc(tr("Staff summary","Synthèse du personnel"),<>
   <DocTable head={[tr("Item","Élément"),tr("Value","Valeur")]}
    rows={[[tr("Employed, active file","Employés, dossier actif"),n(staffCount)],[tr("On duty now (clocked in)","En service (pointés présents)"),n(onDuty)],[tr("On leave today","En congé"),n(onLeave)],
     [tr("Posts vacant","Postes vacants"),n(vacant)],
     [tr("Staff on leave this month","Personnes en congé ce mois"),abs?String(abs.staff??0):notRead],
     [tr("Days of leave this month","Jours de congé ce mois"),abs?String(abs.days??0):notRead],...(att?attRows(att):[])]}/>
   {f
    ?<DocTable head={[tr("Department","Service"),tr("Active","Actifs")]}
     rows={(f.byDepartment as DRow[]).map(x=>[departmentName(String(x.name??x.code),L)??"",String(x.active??0)])}/>
    :<p className="note">{tr("Staff by department could not be read.","Le personnel par service n’a pas pu être lu.")}</p>}
   {f&&(f.expiring as DRow[]).length>0&&<DocTable head={[expiringTitle(f,tr),tr("Count","Nombre"),tr("First","Premier")]}
    rows={(f.expiring as DRow[]).map(x=>[whatOf(String(x.kind),L),String(x.count??0),dmy(x.firstOn)])}/>}
  </>);};
 const staffReady=[staffCount,onDuty,onLeave,vacant,staffFig].every(v=>v!==null);
 return {covers,financeDoc,financeReady,budgetUse,figureDoc,notRead,att,attRows,staffSummary,staffReady};
}
export type DirectorDocuments=ReturnType<typeof directorDocuments>;

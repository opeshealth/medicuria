// Printouts of 11-payroll.html built from what hr-payroll-core returned, printed on the hospital letterhead by DualPreview.
// Totals come from the service (declaration-return, journal); nothing is calculated here except laying out the rows.
import type {PreviewContent} from "../../drawn-support/DualPreview";
import {showMoney} from "../../../lib/hr/client";
import type {Lang} from "../../../lib/hr/i18n";
import {itemName} from "../../../lib/hr/pay-items";
import {numberName,shownNumber,type Numbered} from "../../../lib/hr/staff-number";

const L=(lang:Lang,en:string,fr:string)=>lang==="fr"?fr:en;
const M=(lang:Lang,v:unknown,c?:string)=>v===null||v===undefined||v===""?"—":`${showMoney(String(v),lang)}${c?" "+c.trim():""}`;
const month=(d:unknown)=>String(d??"").slice(0,7);

export type ReturnData={run:{id:string;currency:string;periodStart:string;periodEnd:string;employerCode:string;staffCount:number};kind:"CNPS"|"TAX";codes:string[];
 lines:{staffNumber:string;signInId?:string|null;familyName:string;givenName?:string;gross:string;code:string;itemKind:string;amount:string}[];totals:{code:string;itemKind:string;amount:string}[];
 rates?:{pensionEmployeeBp:number|null;pensionEmployerBp:number|null;familyEmployerBp:number|null;accidentEmployerBp:number|null;ceiling:number|null}};
export type JournalData={run:{currency:string;periodStart:string;periodEnd:string};lines:{account:string;label:string;debit:string;credit:string}[];debit:string;credit:string};
export type GradeRow={code:string;nameEn:string;nameFr:string;baseAmount:string;stepAmount:string;maxStep:number;status:string};
export type AdvanceRow={staffNumber:string;signInId?:string|null;familyName:string;givenName?:string;kind:string;totalAmount:string;monthlyAmount:string;leftAmount:string;status:string;reference?:string|null};

/** CNPS monthly return and the DIPE (Déclaration d'impôts sur les personnels employés): one row per person, one column per counted code. */
export function returnDoc(lang:Lang,d:ReturnData):PreviewContent{
 const c=d.run.currency;
 const people=new Map<string,{no:string;name:string;gross:string;by:Record<string,string>}>();
 for(const x of d.lines){const p=people.get(x.staffNumber)??{no:shownNumber(x),name:`${x.familyName} ${x.givenName??""}`.trim(),gross:x.gross,by:{}};p.by[x.code]=x.amount;people.set(x.staffNumber,p);}
 const codes=d.codes.filter(k=>d.totals.some(t=>t.code===k));
 const title=d.kind==="CNPS"?L(lang,"CNPS monthly return","Déclaration mensuelle CNPS"):L(lang,"DIPE, tax on staff pay","DIPE, déclaration des impôts sur salaires");
 const rows=[...people.values()].map(p=>[p.no,p.name,M(lang,p.gross),...codes.map(k=>M(lang,p.by[k]))]);
 rows.push(["",L(lang,"Total","Total"),"",...codes.map(k=>M(lang,d.totals.find(t=>t.code===k)?.amount,c))]);
 const r=d.rates;
 // The rates are those of the approved pay rules this run was worked out with. A rule that is not one plain percentage has no single rate to print.
 const elsewhere=L(lang,"see the pay rules","voir les règles de paie");
 const pct=(bp:number|null|undefined)=>bp===null||bp===undefined?elsewhere:`${bp/100} %`;
 return {title:`${title} · ${month(d.run.periodStart)}`,list:true,landscape:true,sections:[{heading:L(lang,"Employer","Employeur"),rows:[
   [L(lang,"Employer code","Code employeur"),d.run.employerCode],[L(lang,"Month","Mois"),month(d.run.periodStart)],[L(lang,"Staff","Effectif"),String(d.run.staffCount)],
   ...(r?[[L(lang,"Pension, employee / employer","Pension, salarié / employeur"),`${pct(r.pensionEmployeeBp)} / ${pct(r.pensionEmployerBp)}`],
    [L(lang,"Family allowances","Prestations familiales"),pct(r.familyEmployerBp)],[L(lang,"Work accident","Accidents du travail"),pct(r.accidentEmployerBp)],
    [L(lang,"Monthly ceiling","Plafond mensuel"),r.ceiling!==null?M(lang,r.ceiling,c):r.pensionEmployeeBp===null&&r.pensionEmployerBp===null?elsewhere:L(lang,"none","aucun")]] as [string,string][]:[])]}],
  table:{columns:[numberName(d.lines,lang),L(lang,"Name","Nom"),L(lang,"Gross","Brut"),...codes.map(k=>itemName(lang,k))],rows}};
}
export function journalDoc(lang:Lang,j:JournalData):PreviewContent{
 const name:Record<string,[string,string]>={GROSS:["Gross salaries","Rémunérations brutes"],EMPLOYER_CHARGES:["Employer social charges","Charges sociales patronales"],
  NET:["Owed to staff","Personnel, rémunérations dues"],CNPS:["CNPS","CNPS"],TAX:["Taxes withheld","Impôts retenus"]};
 const c=j.run.currency;
 return {title:`${L(lang,"Pay accounting entry","Écriture comptable de paie")} · ${month(j.run.periodStart)}`,table:{columns:[L(lang,"Account","Compte"),L(lang,"Label","Libellé"),L(lang,"Debit","Débit"),L(lang,"Credit","Crédit")],
  rows:[...j.lines.map(x=>[x.account,name[x.label]?L(lang,...name[x.label]):x.label,M(lang,x.debit,c),M(lang,x.credit,c)]),["",L(lang,"Total","Total"),M(lang,j.debit,c),M(lang,j.credit,c)]]}};
}
export function gridDoc(lang:Lang,grades:GradeRow[]):PreviewContent{
 return {title:L(lang,"Salary grid","Grille salariale"),table:{columns:[L(lang,"Grade","Grade"),L(lang,"Name","Nom"),L(lang,"Base","Base"),L(lang,"Per step","Par échelon"),L(lang,"Highest step","Échelon maximal")],
  rows:grades.filter(g=>g.status==="APPROVED").map(g=>[g.code,L(lang,g.nameEn,g.nameFr),M(lang,g.baseAmount),M(lang,g.stepAmount),String(g.maxStep)])}};
}
export function loansDoc(lang:Lang,rows:AdvanceRow[]):PreviewContent{
 const live=rows.filter(a=>a.status==="APPROVED"&&Number(a.leftAmount)>0);
 return {title:L(lang,"Advances outstanding","Encours des avances"),table:{columns:[numberName(live,lang),L(lang,"Name","Nom"),L(lang,"Kind","Type"),L(lang,"Total","Total"),L(lang,"Each month","Par mois"),L(lang,"Left","Reste"),L(lang,"Reference","Référence")],
  rows:live.map(a=>[shownNumber(a),`${a.familyName} ${a.givenName??""}`.trim(),a.kind,M(lang,a.totalAmount),M(lang,a.monthlyAmount),M(lang,a.leftAmount),a.reference??"—"])}};
}
/** Salary certificate (attestation de salaire): identity and the last approved months, as the service returned them. */
export function certDoc(lang:Lang,p:Numbered&{name:string;position?:string;hireDate?:string},months:{period:string;gross:string;net:string;currency:string}[]):PreviewContent{
 return {title:L(lang,"Salary certificate","Attestation de salaire"),sections:[
  {heading:L(lang,"Employee","Employé"),rows:[[L(lang,"Name","Nom"),p.name],[numberName(p,lang),shownNumber(p)],[L(lang,"Position","Poste"),p.position??"—"],[L(lang,"Hired on","Date d’embauche"),p.hireDate??"—"]]},
  {heading:L(lang,"Pay received","Salaires perçus"),amounts:[L(lang,"Month","Mois"),L(lang,"Amount","Montant")],rows:months.map(m=>[m.period,`${L(lang,"gross","brut")} ${M(lang,m.gross,m.currency)} · ${L(lang,"net","net")} ${M(lang,m.net,m.currency)}`] as [string,string])},
  {heading:L(lang,"Statement","Déclaration"),rows:[[L(lang,"We certify that the person above is employed by this hospital and received the pay shown.","Nous certifions que la personne ci-dessus est employée par cet hôpital et a perçu les salaires indiqués."),""]]}]};
}

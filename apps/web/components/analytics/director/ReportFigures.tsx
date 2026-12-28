"use client";
/**
 * The figures of the director's Reports: the money and the activity of the chosen period beside the same number of days before, one chart, and
 * the same numbers in a table that prints and exports. Money comes from the hospital's money summary, activity from the statistics.
 */
import {useMemo} from "react";
import {Activity,Banknote,BedDouble,FileText,Siren,Stethoscope,type LucideIcon} from "lucide-react";
import {Bars,Card} from "../../dashboards/dw/dw";
import {Busy,useStat} from "../../statistics/ui";
import {useAreaData} from "../../statistics/useAreaData";
import {flatRows,displayValue} from "../../../lib/statistics/table.mjs";
import type {FlatRow,StatArea} from "../../../lib/statistics/types";
import {departmentName} from "../../../lib/service-names";
import {before,change} from "../../../lib/office-reports/figures";
import {Figures,SheetCard,periodWords,type Figure,type Sheet} from "../../office-reports/OfficeReports";
import {OW} from "../../office-reports/words";
import {AREAS,addDays,bucketsOf,dayStart,listOf,num,receivedOf,rowOf,useRead,type DRow} from "./shared";
import type {Director} from "./context";

const MONEY=[["revenueMinor","Payments of bills","Paiements de factures"],["depositsMinor","Deposits received","Acomptes reçus"],["receivedMinor","Total received","Total reçu"],["insurersPaidMinor","Paid by insurers","Payé par les assureurs"],
 ["paidBackMinor","Paid back to patients","Remboursé aux patients"],["invoicedMinor","Invoiced","Facturé"]] as const;

export function ReportFigures({w}:{w:Director}){
 const {tr,L,range,zone,period,perRows,periodSum,areaState,retryBar,m}=w,{facility}=useStat(),o=OW[L];
 const prev=range?before(range):null;
 const old=useAreaData(AREAS,prev,zone),oldRows=useMemo(()=>flatRows(old.responses,facility,L) as FlatRow[],[old.responses,facility,L]);
 const oldSum=useRead(prev&&zone?"/api/operations/proxy/governance/money-summary?from="+encodeURIComponent(dayStart(prev.from,zone))+"&to="+encodeURIComponent(dayStart(addDays(prev.to,1),zone)):"",!!prev&&!!zone,listOf);
 if(!range)return null;
 const words=periodWords(range,L),cols=[tr("Figure","Chiffre"),o.inPeriod,o.wasBefore,tr("Change","Évolution")];
 const move=(now:number|null,was:number|null)=>{const c=now===null||was===null?null:change(now,was);return !c||c.pct===null?"—":(c.pct>0?"+":"")+c.pct+" %";};
 /* A currency nothing was received in is left out of an answer: that is zero only when the answer itself was read. */
 const money=Array.isArray(periodSum)?periodSum as DRow[]:[],amount=(rows:unknown,c:string,f:string):number|null=>{if(!Array.isArray(rows))return null;const x=(rows as DRow[]).find(r=>String(r.currency)===c);
  /* Bills and deposits together, as the cashier counts; unknown when the service does not give the deposits. */
  if(x&&f==="receivedMinor")return receivedOf(x);
  return x?typeof x[f]==="number"?x[f] as number:null:0;};
 const act:{a:StatArea;k:string;label:string;icon:LucideIcon}[]=[{a:"outpatient",k:"outpatient.consultations_completed",label:tr("Outpatients","Consultants"),icon:Stethoscope},{a:"triage",k:"triage.emergency_registrations",label:tr("Emergencies","Urgences"),icon:Siren},
  {a:"inpatient",k:"inpatient.admissions",label:tr("Admissions","Admissions"),icon:BedDouble},{a:"surgery",k:"surgery.cases_completed",label:tr("Operations","Interventions"),icon:Activity}];
 const seen=act.filter(x=>areaState(period,x.a).kind!=="hide");
 const figures:Figure[]=[
  ...(periodSum===null?[{icon:Banknote,label:tr("Total received","Total reçu"),value:"…"}]:!Array.isArray(periodSum)?[{icon:Banknote,label:tr("Total received","Total reçu"),value:"—",sub:tr("Could not be read","N’a pas pu être lu")}]
   :money.flatMap(x=>{const c=String(x.currency),show=(n:number)=>m(n,c);return ([["receivedMinor",tr("Total received","Total reçu"),Banknote],["invoicedMinor",tr("Invoiced","Facturé"),FileText]] as const).map(([f,label,icon])=>{const now=amount(periodSum,c,f);
    return {icon,label:label+(money.length>1?" · "+c:""),value:now===null?"—":show(now),now:now??undefined,was:now===null?null:amount(oldSum,c,f),show,tone:f==="receivedMinor"?"ok" as const:undefined};});})),
  ...seen.map(x=>{const st=areaState(period,x.a),r=rowOf(perRows,x.k),now=num(r);
   return {icon:x.icon,label:x.label,value:st.kind==="loading"?"…":st.kind==="fail"?"—":r?displayValue(r,L):"—",now:now??undefined,was:now===null||areaState(old,x.a).kind!=="ready"?null:num(rowOf(oldRows,x.k)),sub:st.kind==="fail"?st.text:undefined};})];
 const rows=[...money.flatMap(x=>{const c=String(x.currency);return MONEY.map(([f,en,fr])=>{const now=amount(periodSum,c,f),was=amount(oldSum,c,f);return [tr(en,fr)+(money.length>1?" · "+c:""),now===null?"—":m(now,c),was===null?"—":m(was,c),move(now,was)];});}),
  ...seen.flatMap(x=>{const r=rowOf(perRows,x.k),b=rowOf(oldRows,x.k);return r?[[x.label,displayValue(r,L),b?displayValue(b,L):"—",move(num(r),num(b))]]:[];})];
 const sheet:Sheet={title:tr("Figures of the period","Chiffres de la période"),cols,rows};
 const clinics=bucketsOf(perRows,"outpatient.consultations_completed","clinic").map(r=>[departmentName(r.dims.clinic,L)??r.dims.clinic,num(r)??0] as [string,number]).sort((a,b)=>b[1]-a[1]);
 const clinicSheet:Sheet={title:tr("Consultations by department","Consultations par service"),cols:[tr("Department","Service"),tr("Consultations","Consultations")],rows:clinics.map(([k,v])=>[k,String(v)])};
 const waiting=period.states.some(s=>s.phase==="loading")||periodSum===null;
 return <section aria-label={sheet.title}>{retryBar(period)}
  <Figures items={figures} lang={L}/>
  <SheetCard sheet={sheet} period={words} lang={L} empty={waiting?o.loading:undefined}/>
  {areaState(period,"outpatient").kind==="ready"&&<div className="grid2"><Card title={clinicSheet.title} id="rp-clinics"><Bars items={clinics.slice(0,10)} empty={o.nothing}/></Card><SheetCard sheet={{...clinicSheet,title:tr("Consultations by department, in numbers","Consultations par service, en chiffres")}} period={words} lang={L}/></div>}
  {areaState(period,"outpatient").kind==="loading"&&<Busy/>}
 </section>;
}

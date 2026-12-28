/**
 * One page of the director's workspace (drawing 12). Hospital activity: consultations, wards, waiting times and sex of the patients in the period.
 */
import {Activity,BedDouble,Printer,Siren,Stethoscope,type LucideIcon} from "lucide-react";
import {Bars,Btn,Card,Empty,Grid,Head,Kpis} from "../../dashboards/dw/dw";
import {departmentName} from "../../../lib/service-names";
import type {StatArea} from "../../../lib/statistics/types";
import {FigureTable} from "../../statistics/FigureTable";
import {PAGE,rowOf,num,bucketsOf,dmy} from "./shared";
import type {Director} from "./context";

export function activityPage(w:Director){
 const {tr,perRows,wardList,L,choice,range,figureDoc,more,periodItem,periodBar,retryBar,period,shown,kpi,dialog,areaState,waitFor}=w;
 const tiles:{a:StatArea;k:string;label:string;icon:LucideIcon}[]=[
  {a:"outpatient",k:"outpatient.consultations_completed",label:tr("Outpatients","Consultants"),icon:Stethoscope},
  {a:"triage",k:"triage.emergency_registrations",label:tr("Emergencies","Urgences"),icon:Siren},
  {a:"inpatient",k:"inpatient.admissions",label:tr("Admissions","Admissions"),icon:BedDouble},
  {a:"surgery",k:"surgery.cases_completed",label:tr("Operations","Interventions"),icon:Activity}];
 const wards=bucketsOf(perRows,"inpatient.bed_occupancy_rate","ward").map(r=>[departmentName((wardList instanceof Map?wardList.get(r.dims.ward):undefined)??r.dims.ward,L)
  ??r.dims.ward,
  num(r)??0] as [string,number]);
 const waits=([["outpatient.wait_mean_minutes",tr("Consultation","Consultation")],
  ["triage.emergency_wait_mean_minutes",tr("Emergency","Urgences")]] as const).flatMap(([k,l])=>{
   const v=num(rowOf(perRows,k));return v===null?[]:[[l,Math.round(v)] as [string,number]];});
 const sexRows=bucketsOf(perRows,"outpatient.registrations","sex"),sexAll=sexRows.reduce((n,r)=>n+(num(r)??0),0);
 const sexes=sexAll===0?[]
  :sexRows.map(r=>[r.dims.sex==="male"?tr("Male","Hommes"):r.dims.sex==="female"?tr("Female","Femmes"):tr("Not recorded","Non renseigné"),
   Math.round(100*(num(r)??0)/sexAll)] as [string,number]);
 const noPeriod=tr("No figure for this period.","Aucun chiffre pour cette période.");
 return <>
  <Head icon={Activity} title={PAGE.activity[L]} sub={choice.preset==="thisMonth"||!range?tr("This month.","Ce mois."):dmy(range.from)+" – "+dmy(range.to)}>
   <Btn icon={Printer} label={tr("Activity report","Rapport d’activité")} onClick={()=>figureDoc(tr("Activity report","Rapport d’activité"),perRows)}
    disabled={!perRows.length}/>
   {more("activity",[periodItem])}</Head>
  {periodBar}{retryBar(period)}
  {/* Without the right to the statistics every tile and card is left out: the page then says why it is empty. */}
  {tiles.every(x=>areaState(period,x.a).kind==="hide")&&<Empty>{tr("The hospital’s figures are not open to your job. Ask the administrator.","Les chiffres de l’hôpital ne sont pas ouverts à votre poste. Adressez-vous à l’administrateur.")}</Empty>}
  <Kpis items={shown(tiles.map(x=>{const k=kpi(period,perRows,x.a,x.k,x.label,x.icon);if(!k)return null;const rows=perRows.filter(r=>r.area===x.a);
   return {...k,
    go:()=>dialog(x.label,rows.some(r=>r.status!=="NOT_CAPTURED")?<FigureTable rows={rows} caption={x.label} showArea={false}/>:<Empty>{noPeriod}</Empty>)};}))}/>
  <Grid n={3}>
   {areaState(period,"inpatient").kind!=="hide"&&<Card title={tr("Bed occupancy by ward","Occupation des lits")} id="ac-wards">
    {waitFor(period,"inpatient",<Bars items={wards} empty={noPeriod} fmt={v=>v+" %"}/>)}</Card>}
   {areaState(period,"outpatient").kind!=="hide"&&<Card title={tr("Average wait (minutes)","Attente moyenne (minutes)")} id="ac-wait">
    {waitFor(period,"outpatient",
     <><Bars items={waits} empty={noPeriod}/>
      <p className="fnote">
       {tr("Waits at reception, the laboratory and the pharmacy are not measured yet.",
        "L’attente à l’accueil, au laboratoire et à la pharmacie n’est pas encore mesurée.")}
    </p></>)}
   </Card>}
   {areaState(period,"outpatient").kind!=="hide"&&<Card title={tr("Patients by sex","Patients par sexe")} id="ac-sex">
    {waitFor(period,"outpatient",<Bars items={sexes} empty={noPeriod} fmt={v=>v+" %"}/>)}</Card>}
 </Grid></>;
}

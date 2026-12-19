"use client";
/**
 * Reports extras (3-nurse.html, Reports): the "Priority given" chart from the signed triage cases and the
 * hospital's acuity labels, the Orders and Samples charts from the medication worklist and the laboratory
 * orders, and the shift report print/export. Printing uses the universal letterhead sheet (NursePrintSheet);
 * export is a CSV of the same figures the dashboard already counted — nothing is fetched for the export
 * that is not already on the page, and a figure with no read behind it stays "—".
 */
import {useEffect,useMemo,useState} from "react";
import {FileSpreadsheet,Printer} from "lucide-react";
import {medicationCall} from "../../../lib/medication/client";
import {bff} from "../../../lib/clinical-bff";
import {nursingCall} from "../../../lib/nursing/client";
import {stateLabel} from "../../../lib/clinical/server-message";
import {useSignedCases} from "../../triage/SignedPatients";
import {Bars,Ring,type ChartRow} from "./NurseCharts";
import {ChartCard} from "../../nursing/NurseKit";
import {useNurseSheet} from "../../nursing/NursePrintSheet";
import {MORE_TEXT} from "./NurseMorePages";

type Lang="en"|"fr";
type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
const list=(v:unknown):Json[]=>Array.isArray(v)?v.filter((x):x is Json=>!!x&&typeof x==="object"):[];
type Label={code:string;labelEn:string;labelFr:string};

/** "Priority given": signed triage cases by the priority the service recorded, named by the acuity labels. */
export function PriorityGivenChart({lang}:{lang:Lang}){
 const w=MORE_TEXT[lang];
 const signed=useSignedCases(true);
 const [labels,setLabels]=useState<Label[]|null>(null);
 const [labelsFailed,setLabelsFailed]=useState(false);
 useEffect(()=>{let live=true;
  void fetch("/api/clinical/triage/acuity-labels",{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}})
   .then(async r=>{if(!live)return;if(r.status!==200){setLabelsFailed(true);return;}const v=await r.json() as {active?:{labels?:Label[]}|null};setLabels(Array.isArray(v.active?.labels)?v.active.labels:null);if(!Array.isArray(v.active?.labels))setLabelsFailed(true);})
   .catch(()=>{if(live)setLabelsFailed(true);});
  return()=>{live=false;};},[]);
 const rows:ChartRow[]=useMemo(()=>{
  if(signed.read?.state!=="ready")return [];
  const counts=new Map<string,number>();
  for(const r of signed.read.rows){
   const code=r.priorityCode??(r.emergency?"EMERGENCY":null);
   if(!code)continue;
   const lab=labels?.find(l=>l.code===code);
   const label=lab?(lang==="fr"?lab.labelFr:lab.labelEn):code;
   counts.set(label,(counts.get(label)??0)+1);
  }
  return [...counts.entries()].sort((a,b)=>b[1]-a[1]) as ChartRow[];
 },[signed.read,labels,lang]);
 if(signed.read===null||labels===null&&!labelsFailed)return <p role="status">{w.figureNotYet}</p>;
 if(signed.read.state!=="ready"||labelsFailed)return <p role="status">{w.notConnected}</p>;
 return <Bars rows={rows} empty={w.figureNotYet}/>;
}

/** "Orders" and "Samples" charts of the Orders and samples tab, from the two lists the nurse already reads. */
export function OrdersSamplesCharts({lang,titleOrders,titleSamples,empty}:{lang:Lang;titleOrders:string;titleSamples:string;empty:string}){
 const [orders,setOrders]=useState<ChartRow[]|null>(null);
 const [samples,setSamples]=useState<ChartRow[]|null>(null);
 useEffect(()=>{let live=true;
  void medicationCall<{items:Json[]}>("GET","worklist").then(r=>{
   if(!live)return;
   if(!r.ok||!Array.isArray(r.data.items)){setOrders([]);return;}
   const counts=new Map<string,number>();
   for(const x of r.data.items){const k=stateLabel(str(x.status),lang);counts.set(k,(counts.get(k)??0)+1);}
   setOrders([...counts.entries()].sort((a,b)=>b[1]-a[1]) as ChartRow[]);});
  void bff<{orders?:unknown}>("lab","GET","orders").then(r=>{
   if(!live)return;
   if(!r.ok){setSamples([]);return;}
   const counts=new Map<string,number>();
   for(const x of list(r.data.orders)){const k=stateLabel(str(x.status),lang);counts.set(k,(counts.get(k)??0)+1);}
   setSamples([...counts.entries()].sort((a,b)=>b[1]-a[1]) as ChartRow[]);});
  return()=>{live=false;};},[lang]);
 return <>
  <ChartCard title={titleOrders}>{orders===null?<p role="status">{empty}</p>:<Ring rows={orders} label={titleOrders} empty={empty}/>}</ChartCard>
  <ChartCard title={titleSamples}>{samples===null?<p role="status">{empty}</p>:<Bars rows={samples} empty={empty}/>}</ChartCard>
 </>;
}

export type ShiftRow={label:string;value:string|number};
/** Print shift report (letterhead sheet) and Export to Excel (CSV of the same rows), from figures already counted. */
export function ShiftReportActions({lang,rows}:{lang:Lang;rows:ShiftRow[]}){
 const w=MORE_TEXT[lang];
 const sheet=useNurseSheet(lang);
 const [msg,setMsg]=useState("");
 const exported=()=>{
  const cell=(v:string|number)=>{const s=String(v);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s;};
  const csv=[["label","value"],...rows.map(r=>[r.label,String(r.value)])].map(r=>r.map(cell).join(",")).join("\n");
  const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download="shift-report.csv";document.body.append(a);a.click();a.remove();
  URL.revokeObjectURL(url);
  setMsg(w.exportExcel);
 };
 return <span>
  <button type="button" className="button-secondary" onClick={()=>sheet.print(w.reports)} data-nurse-shift-print="">
   <Printer aria-hidden="true"/>{w.printShift}</button>{" "}
  <button type="button" className="button-secondary" onClick={exported} data-nurse-shift-export="">
   <FileSpreadsheet aria-hidden="true"/>{w.exportExcel}</button>
  <span role="status" aria-live="polite" className="visually-hidden">{msg}</span>
  {sheet.sheet(w.reports,<table><tbody>{rows.map(r=><tr key={r.label}><th scope="row">{r.label}</th><td>{r.value}</td></tr>)}</tbody></table>)}
 </span>;
}

/** 3-nurse.html Reports > Ward "Care plans": the facility's care plans counted by status (GET care-plan-counts, counts only). A failed read says so. */
export function CarePlansChart({lang,label,empty,failed}:{lang:Lang;label:string;empty:string;failed:string}){
 const [rows,setRows]=useState<ChartRow[]|null|"failed">(null);
 useEffect(()=>{let live=true;
  void nursingCall("GET","care-plan-counts").then(r=>{
   if(!live)return;
   const v=r.ok?(r.data as {counts?:unknown}).counts:null;
   if(!Array.isArray(v)){setRows("failed");return;}
   setRows(v.filter((x):x is Json=>!!x&&typeof x==="object").map(x=>[stateLabel(str(x.status),lang),Number(x.count)||0] as ChartRow).filter(x=>(x[1] as number)>0));});
  return()=>{live=false;};},[lang]);
 if(rows===null)return <p role="status">{empty}</p>;
 if(rows==="failed")return <p role="status">{failed}</p>;
 return <Ring rows={rows} label={label} empty={empty}/>;
}

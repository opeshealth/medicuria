"use client";
// Department activity of the dashboard: one row per ward and one row per clinic, the key indicators across, and the hospital total of each indicator.
// Nothing is added up here: every cell is a figure the service sent, shown with displayValue, so a figure that is missing, not applicable or
// undefined is a word and never a zero. A ward the service did not report an indicator for shows a dash that says so.
import {useMemo} from "react";
import {displayValue,noteLabel} from "../../lib/statistics/table.mjs";
import type {FlatRow,StatArea} from "../../lib/statistics/types";
import type {AreaState} from "./useAreaData";
import {Busy,Fail,areaName,fmtDay,styles,useStat} from "./ui";
import type {Key} from "./i18n";

/** A column: the indicator it shows (the first of `keys` the service reports by ward or clinic) and its short heading. */
type Column={keys:string[];short:Key};
type Part={area:StatArea;dim:"ward"|"clinic";title:Key;unit:Key;all:Key;none:Key;columns:Column[]};
const PARTS:Part[]=[
 {area:"inpatient",dim:"ward",title:"dash.wards",unit:"dash.ward",all:"dash.allWards",none:"dash.noWards",columns:[
  {keys:["inpatient.opening_census"],short:"dash.colStart"},
  {keys:["inpatient.admissions"],short:"dash.colAdmissions"},
  {keys:["inpatient.transfers_in"],short:"dash.colIn"},
  {keys:["inpatient.transfers_out"],short:"dash.colOut"},
  {keys:["inpatient.exits"],short:"dash.colExits"},
  {keys:["inpatient.deaths"],short:"dash.colDeaths"},
  // The census at the end of the period; on a day that has not ended, the inpatients present now.
  {keys:["inpatient.closing_census","inpatient.current_inpatients"],short:"dash.colEnd"},
  {keys:["inpatient.occupied_bed_days"],short:"dash.colOccupied"},
  {keys:["inpatient.available_bed_days"],short:"dash.colAvailable"},
  {keys:["inpatient.bed_occupancy_rate"],short:"dash.colOccupancy"}
 ]},
 {area:"outpatient",dim:"clinic",title:"dash.clinics",unit:"dash.clinic",all:"dash.allClinics",none:"dash.noClinics",columns:[
  {keys:["outpatient.visits_queued"],short:"dash.colQueued"},
  {keys:["outpatient.consultations_started"],short:"dash.colStarted"},
  {keys:["outpatient.consultations_completed"],short:"dash.colCompleted"},
  {keys:["outpatient.removed_before_consultation"],short:"dash.colRemoved"}
 ]}
];

/** One figure. A missing figure is a dash and never a zero. */
function Cell({row,label}:{row:FlatRow|undefined;label:string}){
 const {t,lang}=useStat();
 if(!row)return <td role="cell" data-label={label} data-num><span className={styles.cellBody}><span aria-hidden="true">—</span><span className="visually-hidden">{t("dash.noCell")}</span></span></td>;
 const share=row.status==="OBSERVED"&&row.numerator!==""&&row.denominator!==""?t("dash.ratio",{n:row.numerator,d:row.denominator}):"";
 return <td role="cell" data-label={label} data-num title={share||undefined}><span className={styles.cellBody}>
  {displayValue(row,lang)}
  {share&&<span className={styles.helper}>{share}</span>}
  {row.note&&<span className={styles.helper}>{noteLabel(row.note,lang)}</span>}
 </span></td>;
}

/**
 * One table of wards or clinics. Stacked into labelled rows until its own frame is wide enough (statistics.module.css), so the roles are
 * written out: a table whose rows are laid out as blocks keeps being read as a table with its headers.
 */
function CrossTable({rows,part,filter="",byName=false,onOpen}:{rows:FlatRow[];part:Part;filter?:string;byName?:boolean;onOpen?:(name:string)=>void}){
 const {t,lang,today}=useStat();
 const model=useMemo(()=>{
  const dim=part.dim;
  const units=rows.filter(r=>r.area===part.area&&r.status!=="NOT_CAPTURED"&&Object.keys(r.dims).length===1&&r.dims[dim]!==undefined);
  const names=[...new Set(units.map(r=>r.dims[dim]))].sort((a,b)=>a.localeCompare(b,lang,{numeric:true}));
  const columns=part.columns.map(c=>{
   const own=(k:string)=>units.filter(r=>r.indicatorKey===k);
   const key=c.keys.find(k=>own(k).some(r=>r.status==="OBSERVED"))??c.keys.find(k=>own(k).length>0)??c.keys[0];
   const total=rows.find(r=>r.indicatorKey===key&&r.breakdown==="");
   const cells=new Map(own(key).map(r=>[r.dims[dim],r]));
   return {key,total,cells,label:(total??own(key)[0])?.indicator||t(c.short),short:t(c.short)};
  });
  return {names,columns};
 },[rows,part,lang,t]);
 // A ward stays in the table when all its figures are zero or not applicable: it is a real ward. Only a hospital without any is said in words.
 if(model.names.length===0)return <p className={styles.quiet}>{t(part.none)}</p>;
 const unit=t(part.unit);
 return <div className={styles.crossWrap}>
  <table role="table" className={`${styles.figures} ${styles.cross}`}>
   <caption className="visually-hidden">{t("dash.depCaption",{what:t(part.title),day:fmtDay(today)})}</caption>
   <thead role="rowgroup"><tr role="row">
    <th role="columnheader" scope="col">{unit}</th>
    {model.columns.map(c=><th key={c.key} role="columnheader" scope="col" data-num title={c.label}><span aria-hidden="true">{c.short}</span><span className="visually-hidden">{c.label}</span></th>)}
   </tr></thead>
   <tbody role="rowgroup">
    {(f=>{const l=f?model.names.filter(n=>n.toLowerCase().includes(f)):model.names;return byName?[...l].sort((a,b)=>a.localeCompare(b)):l;})(filter.trim().toLowerCase()).map(name=><tr key={name} role="row">
     <th role="rowheader" scope="row" data-label={unit}>{onOpen?<a href={"?key="+encodeURIComponent(name)} onClick={e=>{e.preventDefault();onOpen(name);}}>{name}</a>:name}</th>
     {model.columns.map(c=><Cell key={c.key} row={c.cells.get(name)??(c.total?.status==="NOT_CAPTURED"?c.total:undefined)} label={c.label}/>)}
    </tr>)}
    <tr role="row" data-total>
     <th role="rowheader" scope="row" data-label={unit}>{t(part.all)}</th>
     {model.columns.map(c=><Cell key={c.key} row={c.total} label={c.label}/>)}
    </tr>
   </tbody>
  </table>
 </div>;
}

/** The two tables, each under its heading and each with its own state: being read, could not be read (with "Try again"), none, or the figures. */
/** filter and byName: the optional drawn list bar ("Search this list", "Sort: By name") over the wards and clinics already read.
 * onOpen (optional): the ward or clinic name becomes a button that opens its own page (director Departments). */
export function DepartmentActivity({rows,states,onRetry,filter,byName,onOpen}:{rows:FlatRow[];states:AreaState[];onRetry:(area:StatArea)=>void;filter?:string;byName?:boolean;onOpen?:(name:string)=>void}){
 const {t}=useStat();
 return <>{PARTS.map(part=>{
  const s=states.find(x=>x.area===part.area);
  return <div key={part.dim}>
   <h3>{t(part.title)}</h3>
   {!s||s.phase==="loading"?<Busy/>:s.phase==="failed"?<Fail failure={s.failure} what={areaName(t,s.area)} onRetry={()=>onRetry(part.area)}/>:<CrossTable rows={rows} part={part} filter={filter} byName={byName} onOpen={onOpen}/>}
  </div>;
 })}</>;
}

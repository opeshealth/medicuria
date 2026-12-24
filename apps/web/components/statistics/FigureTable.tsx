"use client";
// The figures of flat rows on screen. The cells come from displayValue and statusLabel, so a figure that is missing, not applicable,
// undefined or not captured is always a word. A blank numerator or denominator is a dash. A total entered from a paper register, and a
// facility total that lacks wards that have not sent theirs, say so under their status.
// A figure of a clinical area links to the patient records behind it; that screen asks for a reason and decides who may see them.
import {ListChecks} from "lucide-react";
import {useMemo} from "react";
import {Badge,Button} from "../dashboards/kit";
import {isRecordsArea,recordsHref} from "../../lib/statistics/records.mjs";
import {displayValue,noteLabel,reasonLabel,statusLabel} from "../../lib/statistics/table.mjs";
import type {FlatRow} from "../../lib/statistics/types";
import {trRec} from "./i18n-records";
import {areaName,breakdownWords,styles,useStat} from "./ui";

/** Rows of the same indicator together, in the order the indicators first appear; the total of each indicator first. */
export function groupedRows(rows:FlatRow[]):FlatRow[]{
 const groups=new Map<string,FlatRow[]>();
 for(const r of rows){
  if(r.status==="NOT_CAPTURED")continue;
  const key=r.area+"|"+r.indicatorKey;
  const g=groups.get(key);
  if(g)g.push(r);else groups.set(key,[r]);
 }
 return [...groups.values()].flatMap(g=>[...g.filter(r=>r.breakdown===""),...g.filter(r=>r.breakdown!=="")]);
}
const dash=(text:string)=>text===""?"—":text;

/** Figures in groups, each with its source; those with patient records behind them are links. */
export function FigureTable({rows,caption,showArea}:{rows:FlatRow[];caption:string;showArea?:boolean}){
 const {t,lang}=useStat();
 const shown=useMemo(()=>groupedRows(rows),[rows]);
 const linked=shown.some(r=>isRecordsArea(r.area));
 // Stacked into labelled rows until its frame is wide enough (statistics.module.css): the roles are written out so that a row laid out as a block
 // is still read as a table row with its headers. The caption names the table for a screen reader; the section heading says it on screen.
 return <div className={styles.figureWrap}>
  <table role="table" className={styles.figures}>
   <caption className="visually-hidden">{caption}</caption>
   <thead role="rowgroup"><tr role="row">
    {showArea&&<th role="columnheader" scope="col">{t("fig.area")}</th>}
    <th role="columnheader" scope="col">{t("fig.indicator")}</th><th role="columnheader" scope="col">{t("fig.breakdown")}</th><th role="columnheader" scope="col" data-num>{t("fig.value")}</th>
    <th role="columnheader" scope="col" data-num>{t("fig.numerator")}</th><th role="columnheader" scope="col" data-num>{t("fig.denominator")}</th><th role="columnheader" scope="col">{t("fig.status")}</th>
    {linked&&<th role="columnheader" scope="col">{trRec(lang,"rec.column")}</th>}
   </tr></thead>
   <tbody role="rowgroup">{shown.map((r,i)=><tr key={i} role="row" data-total={r.breakdown===""||undefined}>
    {showArea&&<td role="cell" data-label={t("fig.area")}>{areaName(t,r.area)}</td>}
    <th role="rowheader" scope="row" data-label={t("fig.indicator")}>{r.indicator}</th>
    <td role="cell" data-label={t("fig.breakdown")}>{breakdownWords(t,r.dims)}</td>
    <td role="cell" data-label={t("fig.value")} data-num>{displayValue(r,lang)}</td>
    <td role="cell" data-label={t("fig.numerator")} data-num>{dash(r.numerator)}</td>
    <td role="cell" data-label={t("fig.denominator")} data-num>{dash(r.denominator)}</td>
    <td role="cell" data-label={t("fig.status")}><div className={styles.statusCell}><Badge tone={r.status==="OBSERVED"&&!String(r.note).startsWith("PARTIAL_WARDS")?"good":"warning"}>{statusLabel(r.status,lang)}</Badge>
     {r.note&&<span className={styles.helper}>{noteLabel(r.note,lang)}</span>}</div></td>
    {linked&&<td role="cell" data-label={trRec(lang,"rec.column")}>{isRecordsArea(r.area)?<Button variant="quiet" icon={ListChecks} href={recordsHref(r)}
     aria-label={trRec(lang,"rec.viewNamed",{figure:r.indicator+" · "+breakdownWords(t,r.dims)})}>{trRec(lang,"rec.view")}</Button>:"—"}</td>}
   </tr>)}</tbody>
  </table>
 </div>;
}

/** The indicators the services cannot produce, each with the reason. They are listed apart so they are never read as figures. */
export function NotCapturedList({rows,showArea}:{rows:FlatRow[];showArea?:boolean}){
 const {t,lang}=useStat();
 const absent=rows.filter(r=>r.status==="NOT_CAPTURED");
 if(absent.length===0)return <p className={styles.quiet}>{t("nc.none")}</p>;
 return <ul className={styles.plainList}>{absent.map((r,i)=><li key={i}>
  <strong>{r.indicator}</strong>{showArea&&<span className={styles.helper}> · {areaName(t,r.area)}</span>}
  <span className={styles.helper}>{reasonLabel(r.note,lang)}</span>
 </li>)}</ul>;
}

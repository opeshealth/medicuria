"use client";
/** Small display parts of the statistics screens: one figure with its state, the bar chart and the "data up to" line. Presentation only. A hidden or
 * missing figure is written in words and never drawn as zero. */
import {Badge,fmtTime,styles,toneFor,useAn} from "./ui";
import {enumLabel} from "../../lib/analytics/i18n";
import {showValue} from "../../lib/analytics/client";
import type {ValueRow} from "../../lib/analytics/client";

export const MIN_CELL=5;
type Shown={state:string;unit:string;value:string|number|null;numerator:string|number|null;stale?:boolean;unknownCount?:number};

/** A figure with its state, never a bare number: suppressed and no-data are words, unknown is never zero. */
export function Figure({row}:{row:Shown}){
 const {t,lang}=useAn();
 const text=showValue(row,lang);
 return <span>
  <strong className={styles.mono}>{text}</strong>{" "}
  <Badge tone={toneFor(row.state)}>{enumLabel(lang,"state",row.state)}</Badge>
  {row.stale&&<>{" "}<Badge tone="warn">{t("db.stale")}</Badge></>}
  <span className={styles.note}>
   {row.state==="INCOMPLETE"?t("explain.INCOMPLETE",{n:row.unknownCount??0}):row.state==="SUPPRESSED"?t("explain.SUPPRESSED",{n:MIN_CELL}):row.state==="NO_DATA"?t("explain.NO_DATA"):""}
   {row.stale&&row.state!=="NO_DATA"?" "+t("explain.stale"):""}
  </span>
 </span>;
}
export function metricName(lang:string,r:{nameEn?:string;nameFr?:string;metricKey?:string;metric_key?:string}):string{
 return (lang==="fr"?r.nameFr:r.nameEn)??r.nameEn??r.metricKey??"";
}
export function Watermark({iso}:{iso:string|null|undefined}){
 const {t,lang}=useAn();
 return <span>{iso?fmtTime(lang,iso):t("db.neverReported")}</span>;
}
export type Bar={key:string;label:string;value:number;text:string;warn?:boolean};
/** Flat horizontal bars from zero. Every bar carries its label and its figure as text, so the picture is never the only source. */
export function BarChart({title,bars}:{title:string;bars:Bar[]}){
 const {lang}=useAn();
 const max=bars.reduce((m,b)=>Math.max(m,Math.abs(b.value)),0)||1;
 const top=max.toLocaleString(lang==="fr"?"fr-FR":"en-GB");
 return <figure className={styles.chart}>
  <figcaption>{title}</figcaption>
  <ul className={styles.bars}>{bars.map(b=><li key={b.key}>
   <span>{b.label}</span>
   <span className={styles.barTrack} aria-hidden="true"><span data-warn={b.warn||undefined} style={{inlineSize:`${Math.max(1,Math.round((Math.abs(b.value)/max)*100))}%`}}/></span>
   <strong className={styles.mono}>{b.text}</strong>
  </li>)}</ul>
  <p className={styles.note}>{lang==="fr"?`Échelle des barres : de 0 à ${top}`:`Bar scale: 0 to ${top}`}</p>
 </figure>;
}
export type {ValueRow};

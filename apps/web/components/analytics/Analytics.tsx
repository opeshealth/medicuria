"use client";
/** Clinical and financial figures of the hospital over a period: chart, table, print and export. A figure that is not known breaks the line and
   is never drawn as zero. */
import {facilityToday} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import {Download,RefreshCw} from "lucide-react";
import {SheetActions} from "./SheetPreview";
import {valuesSheet} from "./sheets";
import {useEffect,useState} from "react";
import {ActionButton,ActionError,AnFrame,Badge,Empty,Field,FailureView,Loading,Pager,dimLabel,fmtDay,fmtTime,styles,toneFor,useAn,useLoad} from "./ui";
import {Figure,metricName} from "./parts";
import {DocumentQrCode} from "../print-marks/DocumentQrCode";
import {call,seriesPoints,showValue} from "../../lib/analytics/client";
import type {Failure,Page,ValueRow} from "../../lib/analytics/client";
import {enumLabel} from "../../lib/analytics/i18n";

type Def={id:string;metricKey:string;nameEn:string;nameFr:string;domain:string;unit:string;status:string};
type Agg={metricKey:string;state:string;minFacilities:number;items:{dimension:string;currency:string|null;state:string;value:string|null;facilities:number|null}[]};

const r1=(n:number)=>Math.round(n*10)/10;   // drawing coordinates only, never a displayed value
/** A day before today at the hospital (YYYY-MM-DD). */
const daysAgo=(n:number)=>new Date(Date.parse(facilityToday()+"T00:00:00Z")-n*86400000).toISOString().slice(0,10);
function Chart({points,label,empty,describedBy}:{points:{label:string;y:number|null;state:string}[];label:string;empty:string;describedBy:string}){
 const known=points.filter(p=>p.y!==null) as {label:string;y:number;state:string}[];
 if(points.length===0||known.length===0)return <p className={styles.hint}>{empty}</p>;
 const W=520,H=180,L=56,P=24;
 const ys=known.map(p=>p.y),lo=Math.min(0,...ys),hi=Math.max(...ys,lo+1);
 const x=(i:number)=>L+(points.length===1?(W-L-P)/2:i*(W-L-P)/(points.length-1));
 const y=(v:number)=>H-P-((v-lo)/(hi-lo))*(H-2*P);
 // Unknown points break the line instead of being drawn as zero.
 let d="",pen=false;
 points.forEach((p,i)=>{ if(p.y===null){pen=false;return;} d+=`${pen?"L":"M"}${r1(x(i))} ${r1(y(p.y))} `;pen=true; });
 // The figures behind the line are in the table below the chart, which is its text alternative.
 return <svg className={styles.line} role="img" aria-label={label} aria-describedby={describedBy} viewBox={`0 0 ${W} ${H}`}>
  <line className={styles.axis} x1={L} y1={P} x2={L} y2={H-P}/>
  <line className={styles.axis} x1={L} y1={H-P} x2={W-P} y2={H-P}/>
  <text x={L-6} y={y(hi)+4} textAnchor="end">{r1(hi)}</text>
  <text x={L-6} y={y(lo)+4} textAnchor="end">{r1(lo)}</text>
  <text x={L} y={H-4} textAnchor="start">{fmtDay(points[0].label)}</text>
  {points.length>1&&<text x={W-P} y={H-4} textAnchor="end">{fmtDay(points[points.length-1].label)}</text>}
  <path d={d.trim()} fill="none" stroke="currentColor" strokeWidth="2"/>
  {points.map((p,i)=>p.y===null?<text key={i} x={x(i)} y={H-P-6} textAnchor="middle">?</text>:
   <circle key={i} cx={x(i)} cy={y(p.y)} r="3.5" fill="currentColor"/>)}
 </svg>;
}

function Body({domain}:{domain:"CLINICAL"|"FINANCIAL"}){
 const {t,lang}=useAn();
 const [from,setFrom]=useState(daysAgo(90));
 const [to,setTo]=useState(daysAgo(0));
 const [metricKey,setMetricKey]=useState("");
 const [page,setPage]=useState(0);
 const [currency,setCurrency]=useState("");
 const [aggFail,setAggFail]=useState<Failure|null>(null);
 const [agg,setAgg]=useState<Agg|null>(null);
 const size=25;
 const defs=useLoad<Page<Def>>(s=>call("GET","metrics",{query:{domain,status:"APPROVED",size:100},signal:s}),[domain]);
 const vals=useLoad<Page<ValueRow>>(s=>metricKey?call("GET","metric-values",{query:{domain,metricKey,from,to,page,size},signal:s}):
  Promise.resolve({ok:true as const,status:200,data:{items:[],page:0,size,total:0}}),[domain,metricKey,from,to,page]);
 const list=defs.data?.items??[];
 useEffect(()=>{
  if(!metricKey&&list.length>0)setMetricKey(list[0].metricKey);
 },[list,metricKey]);
 const selected=list.find(x=>x.metricKey===metricKey);
 const rows=vals.data?.items??[];
 const currencies=[...new Set(rows.map(r=>(r.currency??"").trim()).filter(Boolean))];
 const activeCur=domain==="FINANCIAL"?(currency||currencies[0]||""):"";
 const shown=domain==="FINANCIAL"?rows.filter(r=>(r.currency??"").trim()===activeCur):rows;
 const pts=seriesPoints(shown,domain==="FINANCIAL"?activeCur:null);
 const loadAgg=async()=>{
  setAggFail(null);setAgg(null);
  const r=await call<Agg>("GET","cell-aggregates",{query:{metricKey,from,to}});
  if(r.ok)setAgg(r.data);else setAggFail(r);
 };
 // Preview, print and export cover the whole period: every page of the values is read, not only the one on screen.
 const allRows=async()=>{
  const all:ValueRow[]=[];
  for(let p=0;p<40;p++){
   const r=await call<Page<ValueRow>>("GET","metric-values",{query:{domain,metricKey,from,to,page:p,size:100}});
   if(!r.ok)return null;
   all.push(...r.data.items);
   if(all.length>=r.data.total||r.data.items.length===0)break;
  }
  const rowsOf=domain==="FINANCIAL"?all.filter(r=>(r.currency??"").trim()===activeCur):all;
  return valuesSheet(lang,domain,selected?metricName(lang,selected):metricKey,from,to,rowsOf,activeCur);
 };
 if(defs.phase==="loading"&&!defs.data)return <Loading/>;
 if(defs.phase==="failed"||!defs.data)return <FailureView failure={defs.failure!} onRetry={defs.reload}/>;
 const name=selected?metricName(lang,selected):"";
 return <>
  <section className={styles.panel} aria-labelledby="filters-h">
   <h2 id="filters-h">{t("an.metric")}</h2>
   {list.length===0?<Empty message="an.noMetrics" hint={false}/>:
   <div className={styles.filters}>
    <Field id="an-metric" label={t("an.metric")}>
     <select id="an-metric" className={styles.input} value={metricKey} onChange={e=>{setMetricKey(e.target.value);setPage(0);setAgg(null);setAggFail(null);}}>
      <option value="">{t("an.pickMetric")}</option>
      {list.map(m=><option key={m.id} value={m.metricKey}>{metricName(lang,m)}</option>)}
     </select>
    </Field>
    <Field id="an-from" label={t("an.from")}><DateInput id="an-from" type="date" className={styles.input} value={from} max={to} onChange={e=>{setFrom(e.target.value);setPage(0);}}/></Field>
    <Field id="an-to" label={t("an.to")}><DateInput id="an-to" type="date" className={styles.input} value={to} min={from} onChange={e=>{setTo(e.target.value);setPage(0);}}/></Field>
    {domain==="FINANCIAL"&&currencies.length>1&&<Field id="an-cur" label={t("an.currency")}>
     <select id="an-cur" className={styles.input} value={activeCur} onChange={e=>setCurrency(e.target.value)}>
      {currencies.map(c=><option key={c} value={c}>{c}</option>)}
     </select></Field>}
    <button type="button" className="button-secondary" onClick={vals.reload}><RefreshCw aria-hidden="true"/>{t("common.refresh")}</button>
   </div>}
  </section>
  {metricKey&&<>
   {vals.phase==="loading"&&!vals.data?<Loading/>:vals.phase==="failed"?<FailureView failure={vals.failure!} onRetry={vals.reload}/>:
   rows.length===0?<Empty/>:<>
    <section className={styles.panel} aria-labelledby="series-h">
     <div className={styles.split}>
      <div>
       <h2 id="series-h">{t("an.series")}: {name}</h2>
       {domain==="FINANCIAL"&&activeCur&&<p><Badge tone="info">{activeCur}</Badge></p>}
      </div>
      <div className={styles.actions}>
       <SheetActions build={allRows}/>
       <DocumentQrCode templateId={metricKey} title={name||metricKey} reference={`${from}_${to}`} mode="report" locale={lang} compact/>
      </div>
     </div>
     <Chart points={pts} label={t("an.chartLabel",{metric:name,n:pts.length})} empty={t("an.chartEmpty")} describedBy="table-h"/>
     <p className={styles.hint}>{t("an.suppressedNote")}</p>
    </section>
    <section className={styles.panel} aria-labelledby="table-h">
     <h2 id="table-h">{t("an.table")}</h2>
     <div className={styles.tableWrap}><table className={styles.table}>
      <caption className={styles.hint}>{name}</caption>
      <thead><tr><th>{t("common.from")}</th><th>{t("common.to")}</th><th>{t("an.dimension")}</th>{domain==="FINANCIAL"&&<th>{t("an.currency")}</th>}
       <th>{t("an.metric")}</th><th>{t("an.cohort")}</th><th>{t("an.unknown")}</th><th>{t("an.source")}</th></tr></thead>
      <tbody>{shown.map(r=><tr key={r.id}>
       <td>{fmtDay(r.periodStart)}</td><td>{fmtDay(r.periodEnd)}</td><td>{dimLabel(lang,r.dimensionKey)}</td>{domain==="FINANCIAL"&&<td>{(r.currency??"").trim()}</td>}
       <td><Figure row={r}/></td><td>{r.state==="SUPPRESSED"?"—":r.cohortSize}</td><td>{r.unknownCount??"—"}</td><td>{r.sourceWatermark?fmtTime(lang,r.sourceWatermark):"—"}</td>
      </tr>)}</tbody>
     </table></div>
     <ul className={styles.cards}>{shown.map(r=><li key={r.id} className={styles.card}>
      <strong>{fmtDay(r.periodStart)} → {fmtDay(r.periodEnd)}</strong>
      <dl><dt>{t("an.dimension")}</dt><dd>{dimLabel(lang,r.dimensionKey)}</dd>
       {domain==="FINANCIAL"&&<><dt>{t("an.currency")}</dt><dd>{(r.currency??"").trim()}</dd></>}
       <dt>{t("an.metric")}</dt><dd><Figure row={r}/></dd>
       <dt>{t("an.unknown")}</dt><dd>{r.unknownCount??"—"}</dd></dl>
     </li>)}</ul>
     <Pager page={page} size={size} total={vals.data?.total??0} onPage={setPage}/>
    </section>
   </>}
   <section className={styles.panel} aria-labelledby="agg-h">
    <h2 id="agg-h">{t("an.cellAggregate")}</h2>
    <p className={styles.hint}>{t("an.cellNote")}</p>
    <ActionButton icon={Download} label={t("an.cellLoad")} tone="secondary" onClick={loadAgg}/>
    <ActionError failure={aggFail}/>
    {agg&&(agg.items.length===0?<Empty hint={false}/>:<ul className={styles.list}>
     {agg.items.map((i,k)=><li key={k}>
      {i.dimension} {i.currency?`(${i.currency.trim()}) `:""}
      {i.state==="OK"?<><strong className={styles.mono}>{showValue({state:i.state,unit:selected?.unit??"COUNT",value:i.value,numerator:i.value},lang)}</strong> · {t("an.facilities",{n:i.facilities??0})}</>:
       <Badge tone="warn">{t("an.cellHidden")}</Badge>}
      {" "}<Badge tone={toneFor(i.state)}>{enumLabel(lang,"state",i.state)}</Badge>
     </li>)}
    </ul>)}
   </section>
  </>}
 </>;
}
export default function Analytics({domain}:{domain:"CLINICAL"|"FINANCIAL"}){
 const clin=domain==="CLINICAL";
 return <AnFrame active={clin?"clinical":"financial"} intro={clin?"an.clinicalIntro":"an.financialIntro"}><Body domain={domain}/></AnFrame>;
}

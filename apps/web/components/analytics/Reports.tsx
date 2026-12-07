"use client";
import {BookmarkPlus,Download,Eye,Play,Printer,RefreshCw,Trash2} from "lucide-react";
import {useEffect,useState} from "react";
import {ActionButton,ActionError,AnFrame,Badge,Empty,Field,FailureView,Loading,Notice,Pager,dimLabel,fmtDay,fmtTime,humanize,styles,toneFor,useAn,useLoad} from "./ui";
import {Figure} from "./parts";
import {DocumentQrCode} from "../print-marks/DocumentQrCode";
import Governance from "./Governance";
import FeedSources from "./FeedSources";
import {call,newKey} from "../../lib/analytics/client";
import type {Failure,Page} from "../../lib/analytics/client";
import {enumLabel,errorKey} from "../../lib/analytics/i18n";

type Report={id:string;reportKey:string;versionNo:number;nameEn:string;nameFr:string;metricKeys:string[];maxPeriodDays:number;requiredPermission:string;status:string};
type Run={id:string;reportKey:string;reportVersion:number;nameEn:string;nameFr:string;periodStart:string;periodEnd:string;trigger:string;status:string;errorCode:string|null;createdAt:string;finishedAt:string|null;result?:Result|null};
type Section={metricKey:string;metricVersion?:number;domain?:string;state:string;rows:{dimensionKey:string;currency:string|null;state:string;numerator:string|null;denominator:string|null;value:string|null;cohortSize:number;unknownCount:number;stale:boolean}[]};
type Result={sections:Section[];periodStart:string;periodEnd:string};
type ReportPreset={id:string;name:string;reportId:string;from:string;to:string};
const PRESET_KEY="medicuria.m28.reportPresets.v1";
const csvCell=(v:string|number|null|undefined)=>{
 const s=String(v??"");
 return /[",\r\n]/.test(s)?`"${s.replaceAll('"','""')}"`:s;
};

function Body(){
 const {t,lang}=useAn();
 const [page,setPage]=useState(0);
 const [sel,setSel]=useState<string>("");
 const [from,setFrom]=useState("");
 const [to,setTo]=useState("");
 const [open,setOpen]=useState<string>("");
 const [fail,setFail]=useState<Failure|null>(null);
 const [note,setNote]=useState<string|null>(null);
 const [busy,setBusy]=useState(false);
 const [presetName,setPresetName]=useState("");
 const [presets,setPresets]=useState<ReportPreset[]>([]);
 useEffect(()=>{
  try{
   const raw=window.localStorage.getItem(PRESET_KEY);
   if(raw){
    const parsed=JSON.parse(raw) as unknown;
    if(Array.isArray(parsed))setPresets(parsed.filter((p):p is ReportPreset=>Boolean(p&&typeof p.id==="string"&&typeof p.name==="string"&&typeof p.reportId==="string")));
   }
  }catch{/* storage unavailable */}
 },[]);
 const savePresets=(next:ReportPreset[])=>{
  setPresets(next);
  try{window.localStorage.setItem(PRESET_KEY,JSON.stringify(next));}catch{/* storage unavailable */}
 };
 const reps=useLoad<Page<Report>>(s=>call("GET","reports",{query:{status:"APPROVED",size:100},signal:s}),[]);
 const runs=useLoad<Page<Run>>(s=>call("GET","runs",{query:{page,size:10},signal:s}),[page]);
 const detail=useLoad<Run|null>(s=>open?call<Run>("GET",`runs/${open}`,{signal:s}):Promise.resolve({ok:true as const,status:200,data:null}),[open]);
 const report=reps.data?.items.find(r=>r.id===sel);
 const days=from&&to?Math.round((Date.parse(to)-Date.parse(from))/86400000)+1:0;
 const reason=!report?t("disabled.select"):!from||!to||days<1?t("disabled.input"):days>report.maxPeriodDays?t("err.invalid_period"):null;
 const run=async()=>{
  if(!report)return;setBusy(true);setFail(null);setNote(null);
  const r=await call<Run>("POST",`reports/${report.id}/runs`,{body:{periodStart:from,periodEnd:to},key:newKey()});
  setBusy(false);
  if(r.ok){setNote(t("rp.requested")+" "+t("rp.queuedNote"));runs.reload();setOpen(r.data.id);}else setFail(r);
 };
 const process=async()=>{
  setBusy(true);setFail(null);setNote(null);
  const r=await call("POST","runs/process",{query:{limit:10},key:newKey()});
  setBusy(false);
  if(r.ok){runs.reload();detail.reload();}else setFail(r);
 };
 if(reps.phase==="loading"&&!reps.data)return <Loading/>;
 if(reps.phase==="failed"||!reps.data)return <FailureView failure={reps.failure!} onRetry={reps.reload}/>;
 const nm=(x:{nameEn:string;nameFr:string})=>lang==="fr"?x.nameFr:x.nameEn;
 const downloadCsv=(runData:Run)=>{
  const lines=[["report_key","period_start","period_end","metric_key","dimension","currency","value","cohort_size","state"].map(csvCell).join(",")];
  for(const sec of runData.result?.sections??[]){
   for(const row of sec.rows){
    lines.push([
     runData.reportKey,
     runData.periodStart,
     runData.periodEnd,
     sec.metricKey,
     dimLabel(lang,row.dimensionKey),
     row.currency??"",
     row.state==="SUPPRESSED"?"":(row.value??""),
     row.state==="SUPPRESSED"?"":row.cohortSize,
     row.state
    ].map(csvCell).join(","));
   }
  }
  const blob=new Blob(["\uFEFF"+lines.join("\r\n")],{type:"text/csv;charset=utf-8;"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download=`${runData.reportKey}-${runData.periodStart.slice(0,10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
 };
 return <>
  <section className={styles.panel} aria-labelledby="cat-h">
   <h2 id="cat-h">{t("rp.catalogue")}</h2>
   {reps.data.items.length===0?<Empty message="rp.noReports" hint={false}/>:
   <ul className={styles.hub}>{reps.data.items.map(r=><li key={r.id} className={styles.card}>
    <h3>{nm(r)}</h3>
    <p className={styles.hint}>{t("common.version")} {r.versionNo} · {t("rp.maxDays",{n:r.maxPeriodDays})}</p>
    <p className={styles.hint}>{t("rp.metrics")}: {r.metricKeys.map(humanize).join(", ")}</p>
    <p className={styles.hint}>{t("rp.requires",{perm:r.requiredPermission})}</p>
    <button type="button" className={`${styles.btn} ${sel===r.id?"":styles.btnSecondary}`} aria-pressed={sel===r.id} onClick={()=>{
     setSel(r.id);
     if(!from||!to){
      const end=new Date();
      const span=Math.min(30,Math.max(1,r.maxPeriodDays));
      const start=new Date(end.getTime()-(span-1)*86400000);
      setFrom(start.toISOString().slice(0,10));
      setTo(end.toISOString().slice(0,10));
     }
    }}><Play aria-hidden="true"/>{t("rp.run")}</button>
   </li>)}</ul>}
  </section>
  <section className={styles.panel} aria-labelledby="run-h">
   <h2 id="run-h">{t("rp.run")}{report?`: ${nm(report)}`:""}</h2>
   <div className={styles.formGrid}>
    <Field id="rp-from" label={t("rp.periodStart")}><input id="rp-from" type="date" className={styles.input} value={from} max={to||undefined} onChange={e=>setFrom(e.target.value)}/></Field>
    <Field id="rp-to" label={t("rp.periodEnd")}><input id="rp-to" type="date" className={styles.input} value={to} min={from||undefined} onChange={e=>setTo(e.target.value)}/></Field>
   </div>
   <div className={styles.presetBar}>
    <div className={styles.presetCreate}>
     <Field id="rp-preset" label={lang==="fr"?"Enregistrer un filtre prédéfini":"Save filter preset"}>
      <input id="rp-preset" className={styles.input} value={presetName} onChange={e=>setPresetName(e.target.value)} placeholder={lang==="fr"?"Ex. : Mensuel service":"e.g. Monthly census"} maxLength={60}/>
     </Field>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} disabled={!sel||!from||!to||!presetName.trim()} onClick={()=>{
      savePresets([{id:String(Date.now()),name:presetName.trim(),reportId:sel,from,to},...presets.slice(0,11)]);
      setPresetName("");
     }}><BookmarkPlus size={16} aria-hidden="true"/>{lang==="fr"?"Enregistrer le préréglage":"Save preset"}</button>
    </div>
    {presets.length>0&&<div className={styles.presetList} role="list" aria-label={lang==="fr"?"Préréglages enregistrés":"Saved presets"}>
     {presets.map(p=><div key={p.id} role="listitem" className={styles.presetItem}>
      <button type="button" className={styles.presetLoad} onClick={()=>{setSel(p.reportId);setFrom(p.from);setTo(p.to);}}>{p.name} ({p.from} → {p.to})</button>
      <button type="button" className={styles.presetDel} aria-label={lang==="fr"?"Supprimer le préréglage":"Delete preset"} onClick={()=>savePresets(presets.filter(x=>x.id!==p.id))}><Trash2 size={15} aria-hidden="true"/></button>
     </div>)}
    </div>}
   </div>
   <div className={styles.actions}>
    <ActionButton icon={Play} label={t("rp.run")} reason={reason} busy={busy} onClick={run}/>
    <ActionButton icon={RefreshCw} label={t("rp.process")} tone="secondary" busy={busy} onClick={process}/>
   </div>
   <ActionError failure={fail}/>
   {note&&<Notice>{note}</Notice>}
  </section>
  <section className={styles.panel} aria-labelledby="hist-h">
   <h2 id="hist-h">{t("rp.history")}</h2>
   {runs.phase==="loading"&&!runs.data?<Loading/>:runs.phase==="failed"||!runs.data?<FailureView failure={runs.failure!} onRetry={runs.reload}/>:
    runs.data.items.length===0?<Empty message="rp.noRuns" hint={false}/>:<>
    <div className={styles.tableWrap}><table className={styles.table}>
     <thead><tr><th>{t("rp.catalogue")}</th><th>{t("common.from")}</th><th>{t("common.to")}</th><th>{t("common.status")}</th><th>{t("common.updated")}</th><th>{t("common.actions")}</th></tr></thead>
     <tbody>{runs.data.items.map(r=><tr key={r.id} className={open===r.id?styles.sel:undefined}>
      <td>{nm(r)} <span className={styles.hint}>v{r.reportVersion}</span></td><td>{fmtDay(r.periodStart)}</td><td>{fmtDay(r.periodEnd)}</td>
      <td><Badge tone={toneFor(r.status)}>{enumLabel(lang,"run",r.status)}</Badge>{r.errorCode&&<span className={styles.hint}> {t(errorKey(r.errorCode),{code:""})}</span>}</td>
      <td>{fmtTime(lang,r.finishedAt??r.createdAt)}</td>
      <td><button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>setOpen(r.id)}><Eye aria-hidden="true"/>{t("common.details")}</button></td>
     </tr>)}</tbody>
    </table></div>
    <ul className={styles.cards}>{runs.data.items.map(r=><li key={r.id} className={styles.card}>
     <strong>{nm(r)}</strong>
     <dl><dt>{t("common.from")}</dt><dd>{fmtDay(r.periodStart)} → {fmtDay(r.periodEnd)}</dd><dt>{t("common.status")}</dt><dd>{enumLabel(lang,"run",r.status)}</dd></dl>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>setOpen(r.id)}><Eye aria-hidden="true"/>{t("common.details")}</button>
    </li>)}</ul>
    <Pager page={page} size={10} total={runs.data.total} onPage={setPage}/>
   </>}
  </section>
  <section className={styles.panel} aria-labelledby="res-h" aria-live="polite">
   <div className={styles.actions} style={{marginTop:0,justifyContent:"space-between"}}>
    <h2 id="res-h">{t("rp.result")}</h2>
    {detail.data&&detail.data.status==="SUCCEEDED"&&<div className={styles.actions} style={{marginTop:0}}>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>downloadCsv(detail.data!)}><Download aria-hidden="true"/>{lang==="fr"?"Exporter CSV":"Download CSV"}</button>
     <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>window.print()}><Printer aria-hidden="true"/>{lang==="fr"?"Imprimer le rapport / PDF":"Print report / PDF"}</button>
    </div>}
   </div>
   {!open?<p className={styles.hint}>{t("rp.pick")}</p>:detail.phase==="loading"&&!detail.data?<Loading/>:detail.phase==="failed"?<FailureView failure={detail.failure!} onRetry={detail.reload}/>:
    !detail.data?<Empty/>:detail.data.status!=="SUCCEEDED"?<p><Badge tone={toneFor(detail.data.status)}>{enumLabel(lang,"run",detail.data.status)}</Badge> {detail.data.status==="QUEUED"?t("rp.queuedNote"):""}</p>:<>
     <div style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",alignItems:"flex-start",gap:16,marginBottom:12}}>
      <div>
       <strong>{nm(detail.data)}</strong>
       <p className={styles.hint}>{fmtDay(detail.data.periodStart)} → {fmtDay(detail.data.periodEnd)} · v{detail.data.reportVersion}</p>
      </div>
      <DocumentQrCode templateId={detail.data.reportKey} title={nm(detail.data)} reference={detail.data.id} mode="report" locale={lang} compact/>
     </div>
     {(detail.data.result?.sections??[]).map(s=>{
      const chartRows=s.rows.filter(r=>r.state!=="SUPPRESSED"&&r.value!==null&&Number.isFinite(Number(r.value))).slice(0,10);
      const secMax=chartRows.reduce((m,r)=>Math.max(m,Math.abs(Number(r.value))),1);
      return <div key={s.metricKey}>
       <h3>{humanize(s.metricKey)} <span className={styles.hint}>v{s.metricVersion??"—"}</span> <Badge tone={toneFor(s.state==="AVAILABLE"?"OK":"INCOMPLETE")}>{enumLabel(lang,"state",s.state)}</Badge></h3>
       {chartRows.length>1&&<div className={styles.chartCard} style={{marginBottom:12}}>
        <svg className={styles.chartSvg} viewBox={`0 0 640 ${chartRows.length*30+10}`} role="img" aria-label={humanize(s.metricKey)}>
         {chartRows.map((x,idx)=>{
          const v=Number(x.value);
          const w=Math.max(4,Math.round((Math.abs(v)/secMax)*300));
          const lbl=dimLabel(lang,x.dimensionKey);
          const shortLbl=lbl.length>28?lbl.slice(0,26)+"…":lbl;
          return <g key={idx} transform={`translate(0,${idx*30+5})`}>
           <text x={0} y={16} fontSize="12" fill="currentColor">{shortLbl}</text>
           <rect x={220} y={4} width={300} height={16} rx={4} fill="var(--surface)" stroke="var(--border)"/>
           <rect x={220} y={4} width={w} height={16} rx={4} fill="var(--action,#1664D4)"/>
           <text x={532} y={16} fontSize="12" fontWeight="700" fill="var(--navy)">{x.value}{x.currency?` ${x.currency}`:""}</text>
          </g>;
         })}
        </svg>
       </div>}
       {s.rows.length>0&&<div className={styles.tableWrap}><table className={styles.table}>
        <thead><tr><th>{t("an.dimension")}</th><th>{t("an.currency")}</th><th>{t("an.metric")}</th><th>{t("an.cohort")}</th></tr></thead>
        <tbody>{s.rows.map((x,i)=><tr key={i}><td>{dimLabel(lang,x.dimensionKey)}</td><td>{(x.currency??"").trim()||"—"}</td>
         <td><Figure row={{...x,unit:x.denominator!==null?"PERCENT":"COUNT"}}/></td><td>{x.state==="SUPPRESSED"?"—":x.cohortSize}</td></tr>)}</tbody>
       </table></div>}
      </div>;
     })}
    </>}
  </section>
 </>;
}
export default function Reports(){
 return <AnFrame active="reports" title="rp.title" intro="rp.intro"><Body/><Governance/><FeedSources/></AnFrame>;
}

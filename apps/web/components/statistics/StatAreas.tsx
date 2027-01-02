"use client";
// Reporting areas (M28-S22): the figures of one of the twelve reporting areas for a period, on screen, on paper and as a file.
import {ClipboardPen} from "lucide-react";
import {useMemo,useState} from "react";
import {Button} from "../dashboards/kit";
import {REPORTING_AREAS,reportingArea,reportingAreaName} from "../../lib/statistics/areas.mjs";
import {flatRows} from "../../lib/statistics/table.mjs";
import type {FlatRow} from "../../lib/statistics/types";
import {areaSubjects,shortDigest} from "./download";
import {earliestCutoff} from "./documents";
import type {StatDoc} from "./documents";
import {FigureTable,NotCapturedList} from "./FigureTable";
import {PeriodPicker,chosenRange} from "./PeriodPicker";
import type {PeriodChoice} from "./PeriodPicker";
import {DocActions} from "./StatPrint";
import {PrintListLink} from "../print-lists/PrintListLink";
import {useAreaData} from "./useAreaData";
import {Announce,Busy,Fail,Nothing,PageHead,Section,StatProvider,an,areaName,fmtTime,periodWords,screenHref,styles,useStat} from "./ui";

/** Figures of one reporting area for a chosen period. */
function Body(){
 const {t,lang,today,zone,facility}=useStat();
 const [areaId,setAreaId]=useState<string>(REPORTING_AREAS[0].id);
 const [choice,setChoice]=useState<PeriodChoice>({preset:"today",from:"",to:""});
 const reporting=reportingArea(areaId)??REPORTING_AREAS[0];
 const range=chosenRange(choice,today);
 const data=useAreaData(reporting.areas,range,zone);
 const rows=useMemo<FlatRow[]>(()=>flatRows(data.responses,facility,lang),[data.responses,facility,lang]);
 const title=reportingAreaName(reporting,lang);
 const cutoff=earliestCutoff(rows);
 // The same rows feed the table below, the printout and both files.
 const doc=useMemo<StatDoc|null>(()=>!range||data.loading||rows.length===0?null:{title,name:reporting.id,periodStart:range.from,periodEnd:range.to,cutoff,
  status:t("doc.unsigned"),revision:t("doc.noRevision"),rows,subjects:areaSubjects(rows)},[range?.from,range?.to,data.loading,rows,title,reporting.id,cutoff,t]);
 const many=reporting.areas.length>1;
 const notSent=[...new Set(data.outstanding.map(o=>o.ward))];
 return <>
  <PageHead title="title.areas" intro="intro.areas">{reporting.areas.includes("mortality")&&<PrintListLink list="hospital-mortality" label={["Mortality report","Rapport de mortalité"]}/>}<DocActions doc={doc}/></PageHead>
  <Announce>{!range?"":data.loading?t("state.loading"):rows.length===0?t("state.noFigures"):data.failed.length>0?t("state.someUnread",{n:data.failed.length}):t("state.figuresReady",{n:rows.length})}</Announce>
  <Section id="areas-choice" title={t("areas.choose")}>
   <div className={an.filters}>
    <div className={`${an.field} ${styles.fieldBody}`}>
     <label htmlFor="areas-area">{t("areas.area")}</label>
     <select id="areas-area" className={an.input} value={reporting.id} onChange={e=>setAreaId(e.target.value)}>
      {REPORTING_AREAS.map(a=><option key={a.id} value={a.id}>{reportingAreaName(a,lang)}</option>)}
     </select>
    </div>
   </div>
   <PeriodPicker id="areas-period" value={choice} onChange={setChoice}/>
  </Section>
  {!range?(today?<Nothing message="period.choose"/>:<Busy/>):<>
   <Section id="areas-figures" title={title}>
    {data.failed.map(s=><Fail key={s.area} failure={s.failure} what={areaName(t,s.area)} onRetry={()=>data.retry(s.area)}/>)}
    {data.failed.length>0&&data.responses.length>0&&<p className={styles.helper}>{t("areas.partial")}</p>}
    {data.paperFailure&&<Fail failure={data.paperFailure} what={t("att.paperUnread")} onRetry={data.refreshPaper}/>}
    {!data.loading&&notSent.length>0&&<div className={styles.marks}>
     <span>{t("areas.notSubmitted",{wards:notSent.join(", ")})}</span>
     <Button variant="quiet" icon={ClipboardPen} href={screenHref("M28-S23")}>{t("areas.enterTotals")}</Button>
    </div>}
    {data.loading?<Busy/>:data.responses.length===0?null:rows.some(r=>r.status!=="NOT_CAPTURED")?
     <FigureTable rows={rows} caption={t("areas.caption",{area:title,period:periodWords(range.from,range.to)})} showArea={many}/>:<Nothing message="areas.noFigures"/>}
    {!data.loading&&data.responses.length>0&&<footer className={styles.tableNote}>
     <span>{t("doc.period")}{t("common.colon")}{periodWords(range.from,range.to)}</span>
     <span>{t("doc.cutoff")}{t("common.colon")}{cutoff?fmtTime(lang,cutoff):t("doc.cutoffUnknown")}</span>
     <span>{t("doc.reference")}{t("common.colon")}<span className={styles.digest}>{shortDigest(rows)}</span></span>
    </footer>}
   </Section>
   {!data.loading&&data.responses.length>0&&<Section id="areas-nc" title={t("nc.titleLong")}>
    <NotCapturedList rows={rows} showArea={many}/>
   </Section>}
  </>}
 </>;
}
export function StatAreas(){return <StatProvider screen="M28-S22"><Body/></StatProvider>;}

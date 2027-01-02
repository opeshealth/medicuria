"use client";
// Preparing a report: choose the type and the period, read the areas the report needs, see how complete they are, then save the draft.
// The draft stores the rows that are on screen, their digest, the template and the areas read. It is prepared on the hospital's form in force for
// its period (read from the service); with none assigned, the monthly activity report uses the draft layout and says so.
import {DateInput} from "../ui/DateInput";
import {Download,ExternalLink,RefreshCw,Save} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {Button,CheckField,Field} from "../dashboards/kit";
import {REPORTING_AREAS,reportingArea,reportingAreaName} from "../../lib/statistics/areas.mjs";
import {flatRows} from "../../lib/statistics/table.mjs";
import {activeTemplate,createReport} from "../../lib/statistics/reports";
import type {StatReportType} from "../../lib/statistics/reports";
import type {Failure} from "../../lib/statistics/client";
import type {FlatRow,StatArea} from "../../lib/statistics/types";
import {shortDigest} from "./download";
import {earliestCutoff,preparedOn,reportContent,rmaDocument} from "./documents";
import {FigureTable} from "./FigureTable";
import {RmaLayout,RmaNote,RmaSections} from "./StatPrint";
import {rt} from "./i18n-reports";
import {lastCompleted,periodOf,rangeError,MAX_DAYS} from "./periods";
import type {Frequency,Range} from "./periods";
import {facilityCurrencyCode,useFacilityProfile} from "../../lib/facility-profile";
import {useAreaData} from "./useAreaData";
import {ALL_AREAS,ActionAlert,Alert,Busy,Fail,Section,areaName,failKey,isOff,periodWords,styles,typeName,useLoad,useStat} from "./ui";
import type {Key} from "./i18n";

/** The report types of the service, used until its own list has been read (the names then come from the service). */
export const TYPE_KEYS=["RMA_MONTHLY","MANAGEMENT_MONTHLY","DAILY_CENSUS","DEPARTMENT_STATEMENT","MAPE_WEEKLY","DATA_QUALITY","QUARTERLY","ANNUAL","PROGRAMME_RETURN"] as const;
const FREQUENCIES:Record<string,Frequency[]>={RMA_MONTHLY:["MONTHLY"],MANAGEMENT_MONTHLY:["MONTHLY"],DAILY_CENSUS:["DAILY"],DEPARTMENT_STATEMENT:["DAILY","WEEKLY","MONTHLY"],MAPE_WEEKLY:["WEEKLY"],
 DATA_QUALITY:["MONTHLY"],QUARTERLY:["QUARTERLY"],ANNUAL:["ANNUAL"],PROGRAMME_RETURN:[]};
const KNOWN=new Set<string>(["DAILY","WEEKLY","MONTHLY","QUARTERLY","ANNUAL"]);
export type Preset={reportType:string;from:string;to:string};
type Spec={reportType:string;range:Range;areas:StatArea[];department:string};

function frequenciesOf(type:string,types:StatReportType[]|null|undefined):Frequency[]{
 const own=types?.find(x=>x.key===type)?.frequencies;
 return Array.isArray(own)?own.filter((f):f is Frequency=>KNOWN.has(f)):FREQUENCIES[type]??[];
}
/** The endpoint areas a report type is built from. */
function areasFor(type:string,department:string):StatArea[]{
 if(type==="DAILY_CENSUS")return ["inpatient"];
 if(type==="MAPE_WEEKLY"||type==="PROGRAMME_RETURN")return ["programmes"];
 if(type==="DEPARTMENT_STATEMENT")return [...(reportingArea(department)?.areas??[])];
 return [...ALL_AREAS];
}

/** Prepares a report: kind, period and form, then the figures are read. An area that could not be read is named and not counted as zero. */
export function PrepareReport({types,preset,onCreated,onOpen}:{types:StatReportType[]|null|undefined;preset:Preset|null;onCreated:(id:string)=>void;onOpen:(id:string)=>void}){
 const {t,lang,today,zone,facility}=useStat();
 const keys=types&&types.length>0?types.map(x=>x.key):[...TYPE_KEYS];
 const [reportType,setReportType]=useState<string>("RMA_MONTHLY");
 const [frequency,setFrequency]=useState<Frequency>("MONTHLY");
 const [day,setDay]=useState("");
 const [adHoc,setAdHoc]=useState<Range>({from:"",to:""});
 const [department,setDepartment]=useState<string>(REPORTING_AREAS[0].id);
 const [spec,setSpec]=useState<Spec|null>(null);
 const [allowMissing,setAllowMissing]=useState(false);
 const [busy,setBusy]=useState(false);
 const [fail,setFail]=useState<Failure|null>(null);
 const options=frequenciesOf(reportType,types);
 const fixed=options.length>0;
 const active=fixed?(options.includes(frequency)?frequency:options[options.length-1]):null;
 const choose=(type:string,from?:string,to?:string):Range|null=>{
  const list=frequenciesOf(type,types);
  // A period handed over from the calendar picks the frequency it fits; otherwise the last period that has ended.
  const f=list.find(x=>from&&to&&periodOf(x,from).to===to&&periodOf(x,from).from===from)??list[list.length-1];
  setReportType(type);setSpec(null);setFail(null);setAllowMissing(false);
  if(f){setFrequency(f);setDay(from??(today?lastCompleted(f,today).from:""));}
  const free=from&&to?{from,to}:today?lastCompleted("MONTHLY",today):{from:"",to:""};
  if(!f){setAdHoc(free);return rangeError(free)?null:free;}
  const start=from??(today?lastCompleted(f,today).from:"");
  return start?periodOf(f,start):null;
 };
 useEffect(()=>{
  if(preset){
   // "Prepare" on a due report already names the report and its period: the figures are read at once, and only Save is left to press.
   const asked=choose(preset.reportType,preset.from,preset.to);
   if(asked&&today&&asked.from<=today)setSpec({reportType:preset.reportType,range:asked,areas:areasFor(preset.reportType,department),department});
  }
  else if(today&&!day&&!adHoc.from)choose(reportType);
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[preset,today]);
 const range:Range|null=active?(day?periodOf(active,day):null):(rangeError(adHoc)?null:adHoc);
 const future=range&&today?range.from>today:false;
 const edit=(change:()=>void)=>{change();setSpec(null);setFail(null);setAllowMissing(false);};

 const data=useAreaData(spec?.areas??[],spec?.range??null,zone);
 const rows=useMemo<FlatRow[]>(()=>flatRows(data.responses,facility,lang),[data.responses,facility,lang]);
 const off=data.failed.filter(s=>isOff(s.failure));
 const broken=data.failed.filter(s=>!isOff(s.failure));
 // The form in force for the period, read with the figures. A failed read blocks saving: the report would be recorded on the wrong form.
 const form=useLoad(s=>spec?activeTemplate(spec.reportType,spec.range.from,{signal:s}):new Promise<never>(()=>{}),[spec],false);
 const on=useMemo(()=>spec&&form.phase==="ready"?preparedOn(spec.reportType,form.data??null):null,[spec,form.phase,form.data]);
 // Amounts of the layout are in the currency of the hospital (its setting); the screen is drawn again when the setting has been read.
 useFacilityProfile();const currency=facilityCurrencyCode();
 const rma=useMemo(()=>on?.layout&&!data.loading&&rows.length>0?rmaDocument(rows,lang,on.layout,currency):null,[on,data.loading,rows,lang,currency]);
 const formWords=form.data?form.data.formName+" · "+form.data.revision:"";
 const loaded=spec!==null&&!data.loading;
 const canSave=loaded&&on!==null&&!on.unusable&&data.responses.length>0&&(broken.length===0||allowMissing);
 const save=async()=>{
  if(!spec||!canSave||!on)return;
  setBusy(true);setFail(null);
  const r=await createReport({reportType:spec.reportType,periodStart:spec.range.from,periodEnd:spec.range.to,...on.send,
   cutoffAt:earliestCutoff(rows)||new Date().toISOString(),
   content:reportContent(rows,data.responses,on.stored,{missingAreas:data.failed.map(s=>s.area),withQuality:spec.reportType==="DATA_QUALITY"})});
  setBusy(false);
  if(r.ok)onCreated(r.data.id);
  else{setFail(r);if(r.code==="template_not_in_force")form.reload();}
 };
 const existing=fail?.code==="report_exists"?fail.details[0]:undefined;

 return <Section id="prep-h" title={t("prep.title")}>
  <div className="form-section" data-columns={2}>
   <Field label={t("prep.type")} lang={lang} required>
    <select id="prep-type" value={reportType} onChange={e=>choose(e.target.value)}>
     {keys.map(k=><option key={k} value={k}>{typeName(t,lang,k,types)}</option>)}
    </select>
   </Field>
   {reportType==="DEPARTMENT_STATEMENT"&&<Field label={t("areas.area")} lang={lang} required>
    <select value={department} onChange={e=>edit(()=>setDepartment(e.target.value))}>
     {REPORTING_AREAS.map(a=><option key={a.id} value={a.id}>{reportingAreaName(a,lang)}</option>)}
    </select>
   </Field>}
   {fixed&&options.length>1&&<Field label={t("prep.frequency")} lang={lang} required>
    <select value={active??""} onChange={e=>edit(()=>setFrequency(e.target.value as Frequency))}>
     {options.map(f=><option key={f} value={f}>{t(("freq."+f) as Key)}</option>)}
    </select>
   </Field>}
   {fixed?<Field label={t("prep.day")} lang={lang} required hint={t(("prep.fit."+active) as Key)}>
    <DateInput type="date" value={day} max={today||undefined} onChange={e=>edit(()=>setDay(e.target.value))}/>
   </Field>:<>
    <Field label={t("period.from")} lang={lang} required><DateInput type="date" value={adHoc.from} max={adHoc.to||today||undefined} onChange={e=>edit(()=>setAdHoc({...adHoc,from:e.target.value}))}/></Field>
    <Field label={t("period.to")} lang={lang} required hint={t("period.tooLong",{n:MAX_DAYS})}><DateInput type="date" value={adHoc.to} min={adHoc.from||undefined} max={today||undefined} onChange={e=>edit(()=>setAdHoc({...adHoc,to:e.target.value}))}/></Field>
   </>}
  </div>
  <p role="status">{range?t("prep.period",{period:periodWords(range.from,range.to)}):t("prep.choosePeriod")}{range&&today&&range.to>=today&&!future?" "+t("prep.running"):""}</p>
  {future&&<p className="field-error">{t("prep.future")}</p>}
  <div className={styles.rowActions}>
   <Button variant={spec?"secondary":"primary"} icon={Download} disabled={!range||future||data.loading&&spec!==null}
    onClick={()=>{if(range){setFail(null);setAllowMissing(false);setSpec({reportType,range,areas:areasFor(reportType,department),department});data.reload();}}}>{t(spec?"prep.loadAgain":"prep.load")}</Button>
  </div>

  {spec&&<div className={styles.completeness} aria-live="polite">
   <h3>{t("prep.completeness")}</h3>
   {data.loading&&<Busy/>}
   <ul className={styles.rowList}>{data.states.map(s=><li key={s.area}>
    <div><strong>{areaName(t,s.area)}</strong></div>
    {s.phase==="loading"?<span className={styles.helper}>{t("state.loading")}</span>:s.phase==="ready"?<span>{t("prep.loaded")}</span>:
     <span className={styles.marks}><span>{isOff(s.failure)?t("err.moduleOff"):t("prep.failed")+" "+t(failKey(s.failure))}</span>
      {!isOff(s.failure)&&<Button variant="quiet" icon={RefreshCw} aria-label={t("common.retryNamed",{name:areaName(t,s.area)})} onClick={()=>data.retry(s.area)}>{t("common.retry")}</Button>}</span>}
   </li>)}</ul>
   {loaded&&<>
    {data.paperFailure&&<Fail failure={data.paperFailure} what={t("att.paperUnread")} onRetry={data.refreshPaper}/>}
    <dl className={styles.facts}>
     <div><dt>{t("prep.areasLoaded")}</dt><dd>{t("prep.ofAreas",{n:data.responses.length,total:data.states.length})}</dd></div>
     <div><dt>{t("prep.areasFailed")}</dt><dd>{broken.length===0?t("prep.none"):broken.map(s=>areaName(t,s.area)).join(", ")}</dd></div>
     <div><dt>{t("prep.areasOff")}</dt><dd>{off.length===0?t("prep.none"):off.map(s=>areaName(t,s.area)).join(", ")}</dd></div>
     <div><dt>{t("prep.notCaptured")}</dt><dd>{t("prep.indicators",{n:rows.filter(r=>r.status==="NOT_CAPTURED").length})}</dd></div>
     <div><dt>{t("prep.missing")}</dt><dd>{t("prep.figures",{n:rows.filter(r=>r.status==="MISSING").length})}</dd></div>
     <div><dt>{t("doc.reference")}</dt><dd className={styles.digest}>{rows.length>0?shortDigest(rows):"—"}</dd></div>
    </dl>
    {broken.length>0&&<CheckField lang={lang} checked={allowMissing} onChange={setAllowMissing}
     label={t(broken.length===1?"prep.allowMissingOne":"prep.allowMissing",{areas:broken.map(s=>areaName(t,s.area)).join(", ")})}/>}
    {data.responses.length===0&&<p className="field-error">{t("prep.nothingLoaded")}</p>}
    <div className={styles.rowActions}>
     <Button variant="primary" icon={Save} busy={busy} disabled={!canSave} onClick={save}>{t("prep.save")}</Button>
     {broken.length>0&&!allowMissing&&<span className={styles.helper}>{t("prep.blocked")}</span>}
    </div>
    {form.phase==="failed"&&<Fail failure={form.failure!} onRetry={form.reload} what={rt(lang,"form.activeUnread")}/>}
    {on?.unusable&&<Alert>{rt(lang,"form.activeUnusable",{form:formWords})}</Alert>}
    <ActionAlert failure={fail}>
     {fail?.code==="template_not_in_force"&&<span>{rt(lang,"form.changed")} </span>}
     {existing&&<Button variant="quiet" icon={ExternalLink} onClick={()=>onOpen(existing)}>{t("prep.openExisting")}</Button>}
    </ActionAlert>
    {on&&on.layout&&<p className={styles.helper}>{on.send.templateId?rt(lang,"form.preparedOn",{form:formWords}):rt(lang,"form.draftInUse")}</p>}
    {rma&&<RmaLayout.Provider value={on?.send.templateId?on.layout:null}><RmaNote/><h3>{rma.title}</h3><div className={styles.rma}><RmaSections rma={rma}/></div></RmaLayout.Provider>}
    {rows.some(r=>r.status!=="NOT_CAPTURED")&&<FigureTable rows={rows} caption={t("prep.figuresCaption",{report:typeName(t,lang,spec.reportType,types),period:periodWords(spec.range.from,spec.range.to)})}
     showArea={spec.areas.length>1}/>}
   </>}
  </div>}
 </Section>;
}

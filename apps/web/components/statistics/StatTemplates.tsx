"use client";
// Report forms: the versions of the official form of each report type, adding a version from a layout file, and choosing the month from which
// a version is in force. A version is never changed or deleted; a change is a new version. Reports already prepared keep their form.
// The service decides who may add and activate (m28:stat_template_manage); a refusal is said plainly and the controls are withdrawn.
import {CalendarCheck,Eye,RefreshCw,Upload,X} from "lucide-react";
import {useMemo,useRef,useState} from "react";
import type {ChangeEvent} from "react";
import {Badge,Button,Field,useConfirmDialog} from "../dashboards/kit";
import type {Tone} from "../dashboards/kit";
import {MAX_LAYOUT_BYTES,activeVersion,layoutCells,problemWords,readLayout,stateWords,usableLayout,versionList} from "../../lib/statistics/report-forms.mjs";
import {activateTemplate,createTemplate,getTemplate,listReportTypes,listTemplates} from "../../lib/statistics/reports";
import type {StatTemplate} from "../../lib/statistics/reports";
import type {Failure} from "../../lib/statistics/client";
import type {RmaTemplate} from "../../lib/statistics/types";
import {TYPE_KEYS} from "./PrepareReport";
import {rt} from "./i18n-reports";
import type {RKey} from "./i18n-reports";
import {ActionAlert,Alert,Busy,Done,Fail,Section,StatProvider,an,fmtTime,styles,typeName,useLoad,useStat} from "./ui";

type Problem={code:"empty"|"too_large"|"not_json"|"shape";at?:string;message?:string;bytes?:number};
type Chosen={name:string;layout:RmaTemplate;bytes:number};
const TONES:Record<string,Tone|undefined>={ACTIVE:"good",SCHEDULED:"info",DRAFT:"warning"};

/** "2026-10" as the month in words, in the language of the screen. */
function monthWords(lang:string,month:string):string{
 if(!/^\d{4}-\d{2}$/.test(month))return month;
 const [y,m]=month.split("-").map(Number);
 return new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(Date.UTC(y,m-1,1)));
}

/** A layout as a reader checks it: its title, whether it is the official form, its counts, and each section with its rows and DHIS2 elements. */
function LayoutPreview({layout,heading}:{layout:RmaTemplate;heading:string}){
 const {lang}=useStat();
 const r=(key:RKey,vars?:Record<string,string|number>)=>rt(lang,key,vars);
 const say=(b:{en:string;fr:string})=>lang==="fr"?b.fr:b.en;
 const n=layoutCells(layout);
 type Cell={label:string;dhis2?:{dataElement?:string;categoryOptionCombo?:string}};
 const cellsOf=(row:RmaTemplate["sections"][number]["rows"][number]):Cell[]=>{
  const own=row as unknown as {columns?:{label:{en:string;fr:string};dhis2?:Cell["dhis2"]}[];dhis2?:Cell["dhis2"]};
  return Array.isArray(own.columns)?own.columns.map(c=>({label:say(c.label),dhis2:c.dhis2})):[{label:"",dhis2:own.dhis2}];
 };
 return <div className={styles.formPreview}>
  <h3>{heading}</h3>
  <p><strong>{say(layout.title)}</strong> · {r(layout.official?"form.official":"form.notOfficial")}</p>
  {!layout.official&&layout.note&&<p className={styles.rmaNote} role="note">{say(layout.note)}</p>}
  <p className={styles.helper}>{r("form.counts",{sections:n.sections,rows:n.rows,cells:n.cells,mapped:n.mapped})}</p>
  {layout.sections.map(s=><div key={s.id} className={styles.figureWrap}><table className={styles.figures}>
   <caption>{say(s.title)}</caption>
   <thead><tr><th scope="col">{r("form.row")}</th><th scope="col">{r("form.cell")}</th><th scope="col">{r("form.dhis2")}</th></tr></thead>
   <tbody>{s.rows.flatMap(row=>cellsOf(row).map((c,i)=><tr key={row.id+"/"+i}>
    <th scope="row" data-label={r("form.row")}>{say(row.label)}</th>
    <td data-label={r("form.cell")}>{c.label||r("form.singleCell")}</td>
    <td data-label={r("form.dhis2")}>{c.dhis2?.dataElement?c.dhis2.dataElement+(c.dhis2.categoryOptionCombo?" / "+c.dhis2.categoryOptionCombo:""):r("form.noDhis2")}</td>
   </tr>))}</tbody>
  </table></div>)}
 </div>;
}

/** Forms of the official reports: load a version, check it, preview it and put it in force. */
function Body(){
 const {t,lang,today,who}=useStat();
 const r=(key:RKey,vars?:Record<string,string|number>)=>rt(lang,key,vars);
 const {ask,dialog}=useConfirmDialog(lang);
 const types=useLoad(s=>listReportTypes({signal:s}),[],false);
 const [type,setType]=useState("RMA_MONTHLY");
 const list=useLoad(s=>listTemplates(type,{signal:s}),[type],false);
 const versions=useMemo(()=>versionList(list.data) as StatTemplate[],[list.data]);
 const thisMonth=today?today.slice(0,7):"";
 const inForce=thisMonth?activeVersion(versions,type,thisMonth) as StatTemplate|null:null;
 const keys=types.data&&types.data.length>0?types.data.map(x=>x.key):[...TYPE_KEYS];
 const typeWords=typeName(t,lang,type,types.data);

 const [refused,setRefused]=useState(false);
 const [busy,setBusy]=useState(false);
 const [fail,setFail]=useState<Failure|null>(null);
 const [note,setNote]=useState("");
 const [noteError,setNoteError]=useState("");
 const [details,setDetails]=useState<string[]>([]);
 const [file,setFile]=useState<Chosen|null>(null);
 const [problems,setProblems]=useState<Problem[]>([]);
 const [formName,setFormName]=useState("");
 const [tried,setTried]=useState(false);
 const [preview,setPreview]=useState<{heading:string;layout:RmaTemplate}|null>(null);
 const [previewFail,setPreviewFail]=useState<Failure|null>(null);
 const [activating,setActivating]=useState<string|null>(null);
 const [from,setFrom]=useState("");
 const input=useRef<HTMLInputElement>(null);

 const clear=()=>{setFail(null);setNote("");setDetails([]);setNoteError("");};
 const resetUpload=()=>{setFile(null);setProblems([]);setFormName("");setTried(false);if(input.current)input.current.value="";};
 /** A refusal of the service: "not permitted" withdraws the controls; the named refusals are said in words; anything else as a failure. */
 const refusedBy=(f:Failure)=>{
  if(f.kind==="forbidden"){setRefused(true);return;}
  if(f.code==="template_exists"){setNoteError(r("form.exists"));return;}
  if(f.code==="template_too_large"){setNoteError(r("form.tooLargeService"));return;}
  if(f.code==="invalid_template_layout"||f.code==="invalid_template"){setNoteError(r("form.refusedLayout"));setDetails(f.details.slice(0,20));return;}
  if(f.code==="invalid_effective_from"){setNoteError(r("form.badMonth"));return;}
  setFail(f);
 };

 const choose=async(e:ChangeEvent<HTMLInputElement>)=>{
  clear();setNoteError("");setFile(null);setProblems([]);setPreview(null);
  const picked=e.target.files?.[0];
  if(!picked)return;
  // A file larger than the limit is not read at all.
  if(picked.size>MAX_LAYOUT_BYTES){setProblems([{code:"too_large",bytes:picked.size}]);return;}
  let text="";
  try{text=await picked.text();}catch{setProblems([{code:"not_json",message:""}]);return;}
  const checked=readLayout(text) as {ok:true;layout:RmaTemplate;bytes:number}|{ok:false;problems:Problem[]};
  if(!checked.ok){setProblems(checked.problems);return;}
  setFile({name:picked.name,layout:checked.layout,bytes:checked.bytes});
  setPreview({heading:r("form.previewOfFile",{file:picked.name}),layout:checked.layout});
 };
 const upload=async()=>{
  setTried(true);
  if(!file||!formName.trim()||formName.trim().length>160)return;
  clear();setNoteError("");setBusy(true);
  const done=await createTemplate({reportType:type,formName:formName.trim(),revision:file.layout.version,layout:file.layout});
  setBusy(false);
  if(!done.ok){refusedBy(done);return;}
  resetUpload();setPreview(null);setNote(r("form.created",{form:done.data.formName+" · "+done.data.revision}));list.reload();
 };
 const show=async(v:StatTemplate)=>{
  setPreviewFail(null);
  const one=await getTemplate(v.id);
  if(!one.ok){setPreviewFail(one);return;}
  const layout=usableLayout(one.data);
  if(!layout){setPreview(null);setNoteError(r("form.cannotDraw",{form:v.formName+" · "+v.revision}));return;}
  setPreview({heading:r("form.previewOf",{form:v.formName+" · "+v.revision}),layout});
  requestAnimationFrame(()=>document.getElementById("form-preview")?.scrollIntoView({block:"start"}));
 };
 const activate=async(v:StatTemplate)=>{
  if(!/^\d{4}-\d{2}$/.test(from))return;
  const sure=await ask({title:r("form.activateTitle"),confirmLabel:r("form.activate"),tone:"primary",
   message:r("form.activateConfirm",{form:v.formName+" · "+v.revision,report:typeWords,month:monthWords(lang,from)})});
  if(!sure)return;
  clear();setNoteError("");setBusy(true);
  const done=await activateTemplate(v.id,{effectiveFrom:from});
  setBusy(false);
  if(!done.ok){refusedBy(done);return;}
  setActivating(null);setNote(r("form.activated",{form:v.formName+" · "+v.revision,month:monthWords(lang,from)}));list.reload();
 };

 const header=<header className={styles.head}>
  <div className={an.headerText}><h1>{r("form.title")}</h1><p className={an.intro}>{r("form.intro")}</p></div>
 </header>;
 if(list.phase==="failed"&&list.failure?.kind==="forbidden")return <>{header}<p role="alert" className={styles.formRefusal}>{r("form.refused")}</p></>;

 return <>
  {dialog}
  {header}
  {note&&<Done>{note}</Done>}
  {noteError&&<Alert>{noteError}{details.length>0&&<ul>{details.map((d,i)=><li key={i}>{d}</li>)}</ul>}</Alert>}
  <ActionAlert failure={fail}/>

  <Section id="form-list" title={r("form.versions")} aside={<Button variant="quiet" icon={RefreshCw} onClick={list.reload}>{t("common.reload")}</Button>}>
   <div className={an.filters}>
    <div className={an.field}>
     <label htmlFor="form-type">{r("form.reportType")}</label>
     <select id="form-type" className={an.input} value={type} onChange={e=>{setType(e.target.value);setPreview(null);setActivating(null);resetUpload();clear();setNoteError("");}}>
      {keys.map(k=><option key={k} value={k}>{typeName(t,lang,k,types.data)}</option>)}
     </select>
    </div>
   </div>
   {list.phase==="failed"?<Fail failure={list.failure!} onRetry={list.reload}/>:!list.data?<Busy/>:<>
    <p role="status">{inForce?r("form.inForceNow",{form:inForce.formName+" · "+inForce.revision}):
     r(type==="RMA_MONTHLY"?"form.noneInForceRma":"form.noneInForce")}</p>
    {versions.length===0?<p className={styles.quiet}>{r("form.noVersions",{report:typeWords})}</p>:
    <ul className={styles.rowList}>{versions.map(v=><li key={v.id} className={styles.formItem}>
     <div>
      <strong>{v.formName} · {v.revision}</strong>
      <span className={styles.helper}>{r("form.added",{time:fmtTime(lang,v.createdAt),name:who(v.createdBy)})}
       {typeof v.cells==="number"?" · "+r("form.cellsShort",{cells:v.cells,mapped:typeof v.mappedCells==="number"?v.mappedCells:r("form.notKnown")}):""}</span>
      {(v.activations??[]).length>0&&<ul className={styles.formActivations}>{(v.activations??[]).map(a=><li key={a.id}>
       {r("form.fromMonth",{month:monthWords(lang,a.effectiveFrom)})} <span className={styles.helper}>{r("form.recorded",{time:fmtTime(lang,a.activatedAt),name:who(a.activatedBy)})}</span>
      </li>)}</ul>}
     </div>
     <span className={styles.marks}>
      <Badge tone={TONES[v.status??""]}>{r(stateWords(v.status) as RKey)}</Badge>
      <Button variant="quiet" icon={Eye} aria-label={r("form.previewNamed",{form:v.formName+" · "+v.revision})} onClick={()=>show(v)}>{r("form.preview")}</Button>
      {!refused&&activating!==v.id&&<Button icon={CalendarCheck} onClick={()=>{clear();setNoteError("");setActivating(v.id);setFrom(thisMonth);}}>{r("form.activate")}</Button>}
     </span>
     {!refused&&activating===v.id&&<div className={styles.inlineForm}>
      <Field label={r("form.fromLabel")} lang={lang} required hint={r("form.fromHint")} error={from&&!/^\d{4}-\d{2}$/.test(from)?r("form.badMonth"):null}>
       <input type="month" value={from} min="2000-01" max="2100-12" onChange={e=>setFrom(e.target.value)}/>
      </Field>
      <div className={styles.rowActions}>
       <Button variant="primary" icon={CalendarCheck} busy={busy} disabled={!/^\d{4}-\d{2}$/.test(from)} onClick={()=>activate(v)}>{r("form.activate")}</Button>
       <Button variant="quiet" icon={X} onClick={()=>setActivating(null)}>{t("common.cancel")}</Button>
      </div>
     </div>}
    </li>)}</ul>}
    {previewFail&&<Fail failure={previewFail} what={r("form.previewUnread")}/>}
   </>}
  </Section>

  {refused?<Section id="form-add" title={r("form.add")}><p role="alert" className={styles.formRefusal}>{r("form.refused")}</p></Section>:
  <Section id="form-add" title={r("form.add")}>
   <p>{r("form.addExplain",{report:typeWords})}</p>
   <div className="form-section" data-columns={2}>
    <Field label={r("form.file")} lang={lang} required hint={r("form.fileHint",{kb:Math.round(MAX_LAYOUT_BYTES/1024)})}
     error={problems.length>0?r("form.fileProblems",{n:problems.length}):tried&&!file?r("form.fileRequired"):null}>
     <input ref={input} type="file" accept="application/json,.json" onChange={choose}/>
    </Field>
    <Field label={r("form.name")} lang={lang} required hint={r("form.nameHint")} error={tried&&!formName.trim()?r("form.nameRequired"):null}>
     <input value={formName} maxLength={160} onChange={e=>setFormName(e.target.value)}/>
    </Field>
   </div>
   {problems.length>0&&<div role="alert" className={styles.formProblems}>
    <p><strong>{r("form.notSent")}</strong></p>
    <ul>{problems.slice(0,30).map((p,i)=><li key={i}>{problemWords(p,lang)}</li>)}</ul>
    {problems.length>30&&<p>{r("form.moreProblems",{n:problems.length-30})}</p>}
   </div>}
   {file&&<p className={styles.helper}>{r("form.fileReady",{file:file.name,revision:file.layout.version,kb:Math.max(1,Math.round(file.bytes/1024))})}</p>}
   <div className={styles.rowActions}>
    <Button variant="primary" icon={Upload} busy={busy} disabled={!file} onClick={upload}>{r("form.upload")}</Button>
    {(file||problems.length>0)&&<Button variant="quiet" icon={X} onClick={()=>{resetUpload();setPreview(null);}}>{r("form.clearFile")}</Button>}
   </div>
  </Section>}

  {preview&&<Section id="form-preview" title={r("form.previewTitle")} aside={<Button variant="quiet" icon={X} onClick={()=>setPreview(null)}>{t("common.close")}</Button>}>
   <LayoutPreview layout={preview.layout} heading={preview.heading}/>
  </Section>}
  <p className={styles.helper}>{r("form.keepNote")}</p>
 </>;
}

export function StatTemplates(){return <StatProvider screen="M28-S27"><Body/></StatProvider>;}

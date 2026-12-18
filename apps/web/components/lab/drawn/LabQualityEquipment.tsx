"use client";
/**
 * The drawn Quality Control and Equipment pages (6-laboratory.html): QC runs recorded against the registered
 * analyzers with the drawn control chart from the runs themselves, and the analyzer register with its machine
 * log, fault reports, maintenance and return to service. Every read and command is the laboratory service's own
 * (V512: qc-runs, analyzers, analyzers/{id}/fault|service|return) through the same /api/lab/proxy connection;
 * the outcome of a control with value, target and tolerance is derived by the service, never here.
 */
import {useCallback,useEffect,useMemo,useState} from "react";
import {ClipboardCheck,Plus,Wrench,Undo2,TriangleAlert} from "lucide-react";
import {useLab,rows,s,when,type Row} from "../lab-kit";
import {useStaffNames} from "../../notes/use-staff-names";
import {plainCode} from "../lab-text";
import type {LabPageText} from "../lab-pages-text";
import {DrawnRow,DrawnTable,EmptyLine,Tiles,cols,isToday,sameWeekFrom,nowLocal,fromLocal,CODE_OK,NUMERIC} from "../lab-drawn-bits";
import {pages as css} from "../lab-classes";

const outcomeTone=(o:string)=>o==="PASSED"?css.ok:o==="FAILED"?css.bad:css.warn;
function OutcomePill({t,o}:{t:LabPageText;o:string}){
 const word=o==="PASSED"?t.qcPassed:o==="FAILED"?t.qcFailed:o==="WARNING"?t.qcWarning:plainCode(o);
 return o?<span className={css.pill+" "+outcomeTone(o)}>{word}</span>:<span className={css.pill}>{t.qcNoRunToday}</span>;
}

// ---------------- Quality control ----------------
type QcForm={analyzer:string;level:string;lot:string;measured:string;target:string;tolerance:string;unit:string;outcome:string;at:string;note:string};
const qcEmptyForm=(analyzer=""):QcForm=>({analyzer,level:"LEVEL_1",lot:"",measured:"",target:"",tolerance:"",unit:"",outcome:"",at:nowLocal(),note:""});

export function QualityControl({t}:{t:LabPageText}){
 const {lang,get,post,busy,t:lt}=useLab();
 const [runs,setRuns]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 const [analyzers,setAnalyzers]=useState<Row[]>([]);
 const [form,setForm]=useState<QcForm|null>(null),[err,setErr]=useState(""),[saved,setSaved]=useState(false);
 const [chartFor,setChartFor]=useState("");
 const load=useCallback(async()=>{
  const [r,a]=await Promise.all([get<{runs:Row[]}>("qc-runs"),get<{analyzers:Row[]}>("analyzers",true)]);
  if(r&&Array.isArray(r.runs)){setRuns(r.runs);setFailed(false);}else setFailed(true);
  if(a)setAnalyzers(rows(a.analyzers));
 },[get]);
 useEffect(()=>{void load();},[load]);
 const staff=useStaffNames();
 const staffName=(id:unknown)=>staff.people.find(p=>p.practitionerId.toLowerCase()===s(id).toLowerCase())?.displayName??"—";
 const codeOf=(a:Row)=>s(a.analyzerCode)||s(a.display);
 const nameOf=(code:string)=>s(analyzers.find(a=>s(a.analyzerCode)===code)?.display)||code;
 const todayRuns=(runs??[]).filter(r=>isToday(r.recordedAt));
 const tiles:[string,string][]=[
  [runs?String(todayRuns.length):"—",t.qcTiles[0]],
  [runs?String(analyzers.filter(a=>!todayRuns.some(r=>s(r.analyzerCode)===s(a.analyzerCode)&&r.outcome==="PASSED")).length):"—",t.qcTiles[1]],
  [runs?String((runs??[]).filter(r=>r.outcome==="FAILED"&&isToday(r.recordedAt)).length):"—",t.qcTiles[2]],
  [runs?String((runs??[]).filter(r=>r.outcome==="WARNING"&&sameWeekFrom(r.recordedAt)).length):"—",t.qcTiles[3]],
 ];
 // One drawn row per analyzer that has runs or is registered; newest run first within each analyzer.
 const codes=[...new Set([...analyzers.map(codeOf),...(runs??[]).map(r=>s(r.analyzerCode))].filter(Boolean))];
 const lastRun=(code:string)=>(runs??[]).find(r=>s(r.analyzerCode)===code);
 const openForm=(code:string)=>{setForm(qcEmptyForm(code));setErr("");setSaved(false);};
 const submit=()=>{
  if(!form)return;
  const measured=form.measured.trim(),target=form.target.trim(),tolerance=form.tolerance.trim();
  const trio=Boolean(measured&&target&&tolerance);
  if(!CODE_OK.test(form.analyzer.trim())||!CODE_OK.test(form.level)||!fromLocal(form.at)
   ||(measured&&!NUMERIC.test(measured))||(target&&!NUMERIC.test(target))||(tolerance&&!NUMERIC.test(tolerance))
   ||Boolean(measured)!=Boolean(target)||(!trio&&!form.outcome)){
   setErr(t.qcErrNeed);return;
  }
  if(trio&&form.outcome){
   const derived=Math.abs(Number(measured)-Number(target))<=Number(tolerance)?"PASSED":"FAILED";
   if(derived!==form.outcome){setErr(t.qcErrNeed);return;}
  }
  setErr("");
  void post("qc-runs",{analyzerCode:form.analyzer.trim(),controlLevel:form.level,
   ...(form.lot.trim()?{controlLot:form.lot.trim()}:{}),
   ...(measured?{measuredValue:measured}:{}),...(target?{targetValue:target}:{}),...(tolerance?{tolerance}:{}),
   ...(form.unit.trim()?{unit:form.unit.trim()}:{}),...(trio||form.outcome?{qcOutcome:form.outcome||undefined}:{}),
   observedAt:fromLocal(form.at),...(form.note.trim()?{note:form.note.trim()}:{}),
  }).then(ok=>{if(ok){setSaved(true);setForm(null);void load();}});
 };
 const set=(k:keyof QcForm)=>(e:{target:{value:string}})=>setForm(f=>f?{...f,[k]:e.target.value}:f);
 const field=(id:string,label:string,node:React.ReactNode)=><div key={id}><label htmlFor={id}>{label}</label>{node}</div>;
 const input=(id:string,value:string,onChange:(e:{target:{value:string}})=>void,extra:Record<string,unknown>={})=>
  <input id={id} className={css.input} value={value} autoComplete="off" spellCheck={false} onChange={onChange} {...extra}/>;
 const chartRuns=(runs??[]).filter(r=>s(r.analyzerCode)===chartFor&&NUMERIC.test(s(r.measuredValue))).slice(0,20).reverse();
 const chart=useMemo(()=>{
  const pts=chartRuns.map(r=>({m:Number(r.measuredValue),tg:r.targetValue==null?null:Number(r.targetValue),tol:r.tolerance==null?null:Number(r.tolerance)}));
  if(pts.length<2)return null;
  const vals=pts.flatMap(p=>[p.m,p.tg??p.m,p.tol!=null&&p.tg!=null?p.tg+p.tol:p.m,p.tol!=null&&p.tg!=null?p.tg-p.tol:p.m]);
  let lo=Math.min(...vals),hi=Math.max(...vals);if(hi===lo){hi+=1;lo-=1;}
  const pad=(hi-lo)*0.15;hi+=pad;lo-=pad;
  const X=(i:number)=>20+i*(460/Math.max(1,pts.length-1)),Y=(v:number)=>170-((v-lo)/(hi-lo))*140;
  const polyline=pts.map((p,i)=>`${X(i)},${Y(p.m)}`).join(" ");
  const target=pts[pts.length-1].tg;
  return <svg className={css.chart} viewBox="0 0 500 200" role="img" aria-label={t.qcChart+": "+nameOf(chartFor)}>
   {[40,100,160].map(y=><line key={y} x1="0" x2="500" y1={y} y2={y} className={css.chartBand}/>)}
   {target!=null&&<><line x1="0" x2="500" y1={Y(target)} y2={Y(target)} className={css.chartTarget}/>
    <text x="6" y={Math.max(12,Y(target)-6)} className={css.chartText}>{t.qcTargetLine} {target}</text></>}
   <polyline points={polyline} className={css.chartLine}/>
   {pts.map((p,i)=><circle key={i} cx={X(i)} cy={Y(p.m)} r="3.5" className={css.chartPt}/>)}
  </svg>;
 },[chartRuns,chartFor,t,nameOf]);
 return <div className={css.page}>
  <Tiles values={tiles}/>
  {!runs?<EmptyLine>{failed?lt.listFailedTitle:lt.loading}</EmptyLine>
   :codes.length?<div>{codes.map(code=>{const last=lastRun(code),reg=analyzers.find(a=>s(a.analyzerCode)===code);
    return <DrawnRow key={code} c="240px 1fr 100px 100px 260px" children={[
     <b key="n">{reg?s(reg.display):nameOf(code)}<small>{code}{reg?.qcFailed===true?" · "+t.qcFailed:""}</small></b>,
     <span key="l">{last?`${plainCode(s(last.controlLevel),lang)}${s(last.controlLot)?" · "+s(last.controlLot):""}${s(last.measuredValue)?" · "+s(last.measuredValue)+(s(last.unit)?" "+s(last.unit):""):""}`:<span className={css.muted}>{t.qcNoRunToday}</span>}</span>,
     <span key="w">{last?when(last.recordedAt):"—"}</span>,
     <OutcomePill key="o" t={t} o={last?s(last.outcome):""}/>,
     <span key="a" className={css.bar} style={{margin:0}}>
      <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>openForm(code)}><ClipboardCheck aria-hidden="true"/>{t.qcRecord}</button>
      <button type="button" className={css.chip} aria-pressed={chartFor===code} onClick={()=>setChartFor(chartFor===code?"":code)}>{t.qcChart}</button>
     </span>]} />;})}</div>
   :<EmptyLine>{t.noRows}</EmptyLine>}
  {failed&&runs&&<EmptyLine>{lt.refreshFailed}</EmptyLine>}
  {saved&&<p className={css.okNote} role="status">{t.qcSaved}</p>}
  {form&&<div className={css.formBox} aria-label={t.qcRecord}>
   <h3 className={css.secTitle}>{t.qcRecord}</h3>
   <div className={css.formGrid}>
    {field("qc-an",t.qcAnalyzer,analyzers.length
      ? <select id="qc-an" className={css.input} value={form.analyzer} onChange={set("analyzer")}>
          <option value="">{lang==="fr"?"Choisir…":"Choose…"}</option>
          {analyzers.map(a=><option key={s(a.analyzerId)||s(a.analyzerCode)} value={s(a.analyzerCode)}>{s(a.display)} ({s(a.analyzerCode)})</option>)}
         </select>
      : input("qc-an",form.analyzer,set("analyzer")))}
    {field("qc-lv",t.qcLevel,<select id="qc-lv" className={css.input} value={form.level} onChange={set("level")}>
      <option value="LEVEL_1">{t.qcLevel1}</option><option value="LEVEL_2">{t.qcLevel2}</option></select>)}
    {field("qc-lot",t.qcLot,input("qc-lot",form.lot,set("lot")))}
    {field("qc-meas",t.qcMeasured,input("qc-meas",form.measured,set("measured"),{inputMode:"decimal"}))}
    {field("qc-tg",t.qcTarget,input("qc-tg",form.target,set("target"),{inputMode:"decimal"}))}
    {field("qc-tol",t.qcTolerance,input("qc-tol",form.tolerance,set("tolerance"),{inputMode:"decimal"}))}
    {field("qc-unit",t.qcUnit,input("qc-unit",form.unit,set("unit")))}
    {field("qc-out",t.qcOutcome,<select id="qc-out" className={css.input} value={form.outcome} onChange={set("outcome")}>
      <option value="">{t.qcOutcomeAuto}</option><option value="PASSED">{t.qcPassed}</option><option value="WARNING">{t.qcWarning}</option><option value="FAILED">{t.qcFailed}</option></select>)}
    {field("qc-at",t.qcObservedAt,input("qc-at",form.at,set("at"),{type:"datetime-local"}))}
    {field("qc-note",t.qcNote,input("qc-note",form.note,set("note")))}
   </div>
   <p className={css.hint}>{t.qcStopNote}</p>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={submit}><ClipboardCheck aria-hidden="true"/>{t.qcSave}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setForm(null)}>{t.cancel}</button>
   </div>
  </div>}
  {chartFor&&<div className={css.formBox} aria-label={t.qcChart}>
   <h3 className={css.secTitle}>{t.qcChart} — {nameOf(chartFor)}</h3>
   {chart??<EmptyLine>{t.qcChartFew}</EmptyLine>}
   <p className={css.hint}>{t.qcChartNote}</p>
  </div>}
  {runs&&runs.length>0&&<div>
   <h3 className={css.secTitle}>{t.qcRuns} ({runs.length})</h3>
   <DrawnTable label={t.qcRuns} head={[t.qcAnalyzer,t.qcLevel,t.qcLot,t.qcMeasured,t.qcTarget,t.qcOutcome,t.qcObservedAt,t.eqRecordedBy]}>
    {runs.slice(0,30).map(r=><tr key={s(r.qcRunId)}>
     <td><b>{nameOf(s(r.analyzerCode))}</b></td><td>{plainCode(s(r.controlLevel),lang)}</td><td>{s(r.controlLot)||"—"}</td>
     <td>{s(r.measuredValue)||"—"}{s(r.unit)?" "+s(r.unit):""}</td><td>{s(r.targetValue)||"—"}</td>
     <td><OutcomePill t={t} o={s(r.outcome)}/></td><td>{when(r.observedAt)}</td>
     <td>{r.recordedBy?staffName(r.recordedBy):"—"}</td></tr>)}
   </DrawnTable>
  </div>}
 </div>;
}

// ---------------- Equipment ----------------
type EqAction={kind:"fault"|"service"|"return";analyzer:Row}|null;
export function Equipment({t}:{t:LabPageText}){
 const {lang,get,post,busy,confirm,t:lt}=useLab();
 const [list,setList]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 const [logFor,setLogFor]=useState(""),[action,setAction]=useState<EqAction>(null);
 const [registering,setRegistering]=useState(false);
 const [rf,setRf]=useState({code:"",display:"",location:"",next:""});
 const [af,setAf]=useState({usable:"no",what:"",note:"",next:""});
 const [err,setErr]=useState("");
 const staff=useStaffNames();
 const staffName=(id:unknown)=>staff.people.find(p=>p.practitionerId.toLowerCase()===s(id).toLowerCase())?.displayName??"—";
 const load=useCallback(async()=>{
  const r=await get<{analyzers:Row[]}>("analyzers");
  if(r&&Array.isArray(r.analyzers)){setList(r.analyzers);setFailed(false);}else setFailed(true);
 },[get]);
 useEffect(()=>{void load();},[load]);
 const rowsNow=list??[];
 const count=(status:string)=>rowsNow.filter(a=>s(a.status)===status).length;
 const maintenanceToday=rowsNow.filter(a=>rows(a.events).some(e=>e.eventKind==="MAINTENANCE_DONE"&&isToday(e.performedAt))).length;
 const tiles:[string,string][]=[
  [list?String(count("ONLINE")):"—",t.eqTiles[0]],[list?String(count("IN_USE")):"—",t.eqTiles[1]],
  [list?String(count("OUT_OF_SERVICE")):"—",t.eqTiles[2]],[list?String(maintenanceToday):"—",t.eqMaintenanceToday]];
 const statusWord=(a:Row)=>t.eqStatus[s(a.status)]??plainCode(s(a.status),lang);
 const statusTone=(a:Row)=>s(a.status)==="OUT_OF_SERVICE"||a.qcFailed===true?css.bad:s(a.status)==="ONLINE"?css.ok:css.warn;
 const eventWord=(k:string)=>k==="FAULT_REPORTED"?t.eqEventFault:k==="MAINTENANCE_DONE"?t.eqEventService:k==="RETURNED_TO_SERVICE"?t.eqEventReturn:plainCode(k,lang);
 const openAction=(kind:NonNullable<EqAction>["kind"],analyzer:Row)=>{setAction({kind,analyzer});setAf({usable:"no",what:"",note:"",next:""});setErr("");};
 const submitRegister=()=>{
  if(!CODE_OK.test(rf.code.trim())||!rf.display.trim()||rf.display.trim().length>200){setErr(lt.errors?.invalid_equipment??t.setErrForm);return;}
  setErr("");
  void post("analyzers",{analyzerCode:rf.code.trim(),display:rf.display.trim(),
   ...(rf.location.trim()?{location:rf.location.trim()}:{}),...(rf.next?{nextServiceOn:rf.next}:{})})
   .then(ok=>{if(ok){setRegistering(false);setRf({code:"",display:"",location:"",next:""});void load();}});
 };
 const submitAction=async()=>{
  if(!action)return;
  const a=action.analyzer,id=s(a.analyzerId).toLowerCase();
  if(!/^[0-9a-f-]{36}$/.test(id))return;
  const note=(af.what.trim()||af.note.trim());
  if(action.kind==="fault"&&!af.what.trim()){setErr(t.eqWhat);return;}
  const title=action.kind==="fault"?t.eqFault:t.eqService;
  const msg=action.kind==="fault"?t.eqConfirmFault+" "+s(a.display):action.kind==="service"?t.eqConfirmService+" "+s(a.display):t.eqConfirmReturn+" "+s(a.display);
  if(!await confirm({title,message:msg,confirmLabel:title,tone:action.kind==="fault"?"danger":"primary"}))return;
  setErr("");
  const body=action.kind==="fault"?{usable:af.usable==="yes",...(note?{note}:{})}
   :action.kind==="service"?{...(note?{note}:{}),...(af.next?{nextServiceOn:af.next}:{})}
   :{...(note?{note}:{})};
  const route=action.kind==="fault"?"fault":action.kind==="service"?"service":"return";
  if(await post("analyzers/"+id+"/"+route,body)){setAction(null);void load();}
 };
 const input=(id:string,label:string,value:string,onChange:(e:{target:{value:string}})=>void,extra:Record<string,unknown>={})=>
  <div key={id}><label htmlFor={id}>{label}</label><input id={id} className={css.input} value={value} autoComplete="off" spellCheck={false} onChange={onChange} {...extra}/></div>;
 return <div className={css.page}>
  <Tiles values={tiles}/>
  <div className={css.bar}><span className={css.spacer}/>
   <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>{setRegistering(r=>!r);setErr("");}}><Plus aria-hidden="true"/>{t.eqRegister}</button></div>
  {registering&&<div className={css.formBox} aria-label={t.eqRegister}>
   <h3 className={css.secTitle}>{t.eqRegister}</h3>
   <div className={css.formGrid}>
    {input("eq-code",t.eqCode,rf.code,e=>setRf(x=>({...x,code:e.target.value})))}
    {input("eq-display",t.eqDisplay,rf.display,e=>setRf(x=>({...x,display:e.target.value})))}
    {input("eq-loc",t.eqLocation,rf.location,e=>setRf(x=>({...x,location:e.target.value})))}
    {input("eq-next",t.eqNextService,rf.next,e=>setRf(x=>({...x,next:e.target.value})),{type:"date"})}
   </div>
   <p className={css.hint}>{t.eqRegisteredNote}</p>
   {err&&registering&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={submitRegister}><Plus aria-hidden="true"/>{t.eqSave}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setRegistering(false)}>{t.cancel}</button>
   </div>
  </div>}
  {!list?<EmptyLine>{failed?lt.listFailedTitle:lt.loading}</EmptyLine>
   :rowsNow.length?<div>{rowsNow.map(a=>{
    const id=s(a.analyzerId);
    return <div key={id||s(a.analyzerCode)}>
     <DrawnRow c="40px 1fr 150px 120px 190px 340px" children={[
      <span key="i" aria-hidden="true"><Wrench/></span>,
      <b key="n">{s(a.display)}<small>{s(a.locationText)||s(a.analyzerCode)}</small></b>,
      <span key="c">{s(a.analyzerCode)}</span>,
      <span key="s" className={css.pill+" "+statusTone(a)}>{statusWord(a)}{a.qcFailed===true?" · "+t.qcFailed.toLowerCase():""}</span>,
      <span key="nx">{a.nextServiceOn?`${t.eqNextServiceShort} ${s(a.nextServiceOn)}`:`${t.qcLastRun}: ${a.lastQcAt?when(a.lastQcAt):"—"}`}</span>,
      <span key="a" className={css.bar} style={{margin:0}}>
       <button type="button" className={css.chip} disabled={busy} aria-pressed={logFor===id} onClick={()=>setLogFor(logFor===id?"":id)}>{t.eqLog}</button>
       <button type="button" className={css.chip} disabled={busy} onClick={()=>openAction("fault",a)}><TriangleAlert aria-hidden="true"/>{t.eqFault}</button>
       <button type="button" className={css.chip} disabled={busy} onClick={()=>openAction("service",a)}><Wrench aria-hidden="true"/>{t.eqService}</button>
       <button type="button" className={css.chip} disabled={busy} onClick={()=>openAction("return",a)}><Undo2 aria-hidden="true"/>{t.eqReturn}</button>
      </span>]}/>
     {logFor===id&&<div className={css.formBox} aria-label={t.eqEvents+" — "+s(a.display)}>
      <h3 className={css.secTitle}>{t.eqEvents} — {s(a.display)}</h3>
      {rows(a.events).length?rows(a.events).map(e=><div key={s(e.eventId)} className={css.m}>
       <b>{eventWord(s(e.eventKind))}</b><small>{when(e.performedAt)} · {t.eqRecordedBy} {e.performedBy?staffName(e.performedBy):"—"}{e.usable!=null?" · "+(e.usable===true?t.eqUsableYes:t.eqUsableNo):""}</small>
       {s(e.note)&&<small>{s(e.note)}</small>}</div>)
       :<EmptyLine>{t.eqNoEvents}</EmptyLine>}
      <p className={css.hint}>{t.qcLastRun}: {a.lastQcOutcome?when(a.lastQcAt):"—"}{a.lastQcOutcome?" · "+(s(a.lastQcOutcome)==="PASSED"?t.qcPassed:s(a.lastQcOutcome)==="FAILED"?t.qcFailed:s(a.lastQcOutcome)==="WARNING"?t.qcWarning:a.lastQcOutcome):""}</p>
     </div>}
    </div>;})}</div>
   :<EmptyLine>{t.eqNoAnalyzers}</EmptyLine>}
  {failed&&list&&<EmptyLine>{lt.refreshFailed}</EmptyLine>}
  {action&&<div className={css.formBox} aria-label={action.kind==="fault"?t.eqFault:action.kind==="service"?t.eqService:t.eqReturn}>
   <h3 className={css.secTitle}>{action.kind==="fault"?t.eqFault:action.kind==="service"?t.eqService:t.eqReturn} — {s(action.analyzer.display)}</h3>
   <div className={css.formGrid}>
    {action.kind==="fault"&&input("eq-what",t.eqWhat,af.what,e=>setAf(x=>({...x,what:e.target.value})))}
    {action.kind==="fault"&&<div><label htmlFor="eq-usable">{t.eqUsable}</label>
     <select id="eq-usable" className={css.input} value={af.usable} onChange={e=>setAf(x=>({...x,usable:e.target.value}))}>
      <option value="no">{t.eqUsableNo}</option><option value="yes">{t.eqUsableYes}</option></select></div>}
    {action.kind==="service"&&input("eq-next2",t.eqNextService,af.next,e=>setAf(x=>({...x,next:e.target.value})),{type:"date"})}
    {action.kind!=="fault"&&input("eq-note",t.eqNote,af.note,e=>setAf(x=>({...x,note:e.target.value})))}
   </div>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar} style={{marginTop:12}}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void submitAction()}>
     {action.kind==="fault"?<TriangleAlert aria-hidden="true"/>:action.kind==="service"?<Wrench aria-hidden="true"/>:<Undo2 aria-hidden="true"/>}
     {action.kind==="fault"?t.eqSend:t.eqSave}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setAction(null)}>{t.cancel}</button>
   </div>
  </div>}
 </div>;
}



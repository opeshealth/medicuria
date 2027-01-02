"use client";
/**
 * The drawn Quality Control and Equipment pages (6-laboratory.html): QC runs recorded against the registered
 * analyzers with the drawn control chart from the runs themselves, and the analyzer register with its machine
 * log, fault reports, maintenance and return to service. Every read and command is the laboratory service's own
 * (V512: qc-runs, analyzers, analyzers/{id}/fault|service|return) through the same /api/lab/proxy connection;
 * the outcome of a control with value, target and tolerance is derived by the service, never here.
 */
import {DateInput} from "../../ui/DateInput";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {CalendarCheck,ClipboardCheck,ClipboardList,Dna,FlaskConical,Microscope,Monitor,Plus,Refrigerator,TestTube,Wrench,Undo2,TriangleAlert} from "lucide-react";
import {useLab,rows,s,when,type Row,whenDay} from "../lab-kit";
import {staffName as registeredName} from "../../notes/use-staff-names";
import {useStaffNames} from "../lab-kit";
import {plainCode} from "../lab-text";
import {LAB_PAGE_ROUTES,type LabPageText} from "../lab-pages-text";
import {DrawnRow,DrawnTable,EmptyLine,ReadLine,StaleLine,Tiles,isToday,sameWeekFrom,nowLocal,fromLocal,CODE_OK,NUMERIC} from "../lab-drawn-bits";
import {pages as css,f} from "../lab-classes";
import {facilityDayOf,facilityToday,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {SidePanel} from "./SidePanel";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {LabHeadMore,LabMore,type LabMoreItem} from "./LabMore";
import {useLabRights} from "./LabViewer";

/** Today at the hospital; on the UTC day only while the hospital time zone has not been read. */
const onHospitalDay=(v:unknown)=>{const day=v?facilityDayOf(s(v)):null;return day?day===facilityToday():isToday(v);};

const outcomeTone=(o:string)=>o==="PASSED"?css.ok:o==="FAILED"?css.bad:css.warn;
/** The outcome of a run; with no run today the drawn pill is amber "Due". */
function OutcomePill({t,o}:{t:LabPageText;o:string}){
 const word=o==="PASSED"?t.qcPassed:o==="FAILED"?t.qcFailed:o==="WARNING"?t.qcWarning:plainCode(o);
 return o?<span className={css.pill+" "+outcomeTone(o)}>{word}</span>:<span className={css.pill+" "+css.warn}>{t.qcDue}</span>;
}

// ---------------- daily control plan ----------------
/** The words of the daily control plan (GET qc-summary, POST qc-plan). */
const PLAN_WORDS={
 en:{title:"Daily control plan",daily:"Run every day",yes:"Yes",no:"No, taken out of the plan",name:"Name of the control (optional)",target:"Target value (optional)",tolerance:"Tolerance (±, optional)",unit:"Unit (optional)",save:"Save the plan",saved:"Daily control plan saved.",
  need:"Use numbers with a point. A tolerance needs its target value.",now:"In the plan",none:"This control is not in the plan.",
  changed:"The plan of this control changed meanwhile. The values in force are shown: check them, then save again."},
 fr:{title:"Plan des contrôles du jour",daily:"À passer chaque jour",yes:"Oui",no:"Non, retiré du plan",name:"Nom du contrôle (facultatif)",target:"Valeur cible (facultatif)",tolerance:"Tolérance (±, facultatif)",unit:"Unité (facultatif)",save:"Enregistrer le plan",saved:"Plan des contrôles enregistré.",
  need:"Utilisez des nombres avec un point. Une tolérance demande sa valeur cible.",now:"Dans le plan",none:"Ce contrôle n’est pas dans le plan.",
  changed:"Le plan de ce contrôle a changé entre-temps. Les valeurs en vigueur sont affichées : vérifiez-les, puis enregistrez à nouveau."}};
/** Which control each analyser runs every day. The service checks the right, the values and that nobody changed the line in between; a change is a new version. */
function QcPlanPanel({t,plan,analyzers,onClose,onSaved,onFailed}:{t:LabPageText;plan:Row[];analyzers:Row[];onClose:()=>void;onSaved:()=>void;/** Reads the plan again: the version may be an old one. */onFailed:()=>void}){
 const {lang,post,busy,t:lt,notSavedText}=useLab();const w=PLAN_WORDS[lang==="fr"?"fr":"en"];
 const lineOf=(code:string,level:string)=>plan.find(x=>s(x.analyzerCode)===code&&s(x.controlLevel)===level);
 const formOf=(code:string,level:string)=>{const x=lineOf(code,level);return {code,level,daily:x?.daily===false?"no":"yes",name:s(x?.controlName),target:s(x?.targetValue),tolerance:s(x?.tolerance),unit:s(x?.unit)};};
 const [form,setForm]=useState(()=>formOf(s(analyzers[0]?.analyzerCode),"LEVEL_1")),[err,setErr]=useState("");
 const line=lineOf(form.code,form.level),key=form.code+"|"+form.level,version=Number(line?.version??0),seen=useRef({key,version});
 // A colleague's newer line is shown before it can be replaced; a new version is never sent with the values of the old one.
 useEffect(()=>{const before=seen.current;seen.current={key,version};if(before.key===key&&before.version!==version){setForm(formOf(form.code,form.level));setErr(w.changed);}},[key,version]); // eslint-disable-line react-hooks/exhaustive-deps -- only a new version of the same line counts
 const save=async()=>{
  const target=form.target.trim(),tolerance=form.tolerance.trim();
  if(target&&!NUMERIC.test(target)||tolerance&&(!NUMERIC.test(tolerance)||Number(tolerance)<0||!target)||/\s/.test(form.unit.trim())){setErr(w.need);return;}
  setErr("");
  const ok=await post("qc-plan",{analyzerCode:form.code,controlLevel:form.level,daily:form.daily==="yes",expectedVersion:Number(line?.version??0),
   ...(form.name.trim()?{controlName:form.name.trim()}:{}),...(target?{targetValue:target}:{}),...(tolerance?{tolerance}:{}),...(form.unit.trim()?{unit:form.unit.trim()}:{})});
  if(ok)onSaved();else{setErr(notSavedText());onFailed();}
 };
 const box=(id:"name"|"target"|"tolerance"|"unit",max:number,extra:Record<string,unknown>={})=><div><label htmlFor={"qp-"+id}>{w[id]}</label>
  <input id={"qp-"+id} className={css.input} autoComplete="off" maxLength={max} value={form[id]} onChange={e=>{const v=e.target.value;setForm(x=>({...x,[id]:v}));}} {...extra}/></div>;
 return <SidePanel open onClose={onClose} title={w.title} closeLabel={t.close}>
  <div><label htmlFor="qp-an">{t.qcAnalyzer}</label><select id="qp-an" className={css.input} value={form.code} onChange={e=>{setErr("");setForm(formOf(e.target.value,form.level));}}>{analyzers.map(a=><option key={s(a.analyzerCode)} value={s(a.analyzerCode)}>{s(a.display)||s(a.analyzerCode)}</option>)}</select></div>
  <div><label htmlFor="qp-lv">{t.qcLevel}</label><select id="qp-lv" className={css.input} value={form.level} onChange={e=>{setErr("");setForm(formOf(form.code,e.target.value));}}><option value="LEVEL_1">{t.qcLevel1}</option><option value="LEVEL_2">{t.qcLevel2}</option></select></div>
  <p className={css.hint} role="status">{line?.daily===true?w.now:w.none}</p>
  <div><label htmlFor="qp-daily">{w.daily}</label><select id="qp-daily" className={css.input} value={form.daily} onChange={e=>{const v=e.target.value;setForm(x=>({...x,daily:v}));}}><option value="yes">{w.yes}</option><option value="no">{w.no}</option></select></div>
  {box("name",120)}{box("target",31,{inputMode:"decimal"})}{box("tolerance",31,{inputMode:"decimal"})}{box("unit",64)}
  {err&&<p className={css.err} role="alert">{err}</p>}
  <div className={f.acts}><button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy||!form.code} onClick={()=>void save()}><ClipboardCheck aria-hidden="true"/>{w.save}</button>
   <button type="button" className={css.chip} disabled={busy} onClick={onClose}>{t.cancel}</button></div>
 </SidePanel>;
}

// ---------------- Quality control ----------------
type QcForm={analyzer:string;level:string;lot:string;measured:string;target:string;tolerance:string;unit:string;outcome:string;at:string;note:string;action:string};
const qcEmptyForm=(analyzer=""):QcForm=>({analyzer,level:"LEVEL_1",lot:"",measured:"",target:"",tolerance:"",unit:"",outcome:"",at:nowLocal(),note:"",action:""});

export function QualityControl({t}:{t:LabPageText}){
 const may=useLabRights();
 const {lang,get,post,busy,t:lt,notSavedText}=useLab();
 useFacilityProfile();
 const [runs,setRuns]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 const [analyzers,setAnalyzers]=useState<Row[]>([]),[analyzersFailed,setAnalyzersFailed]=useState(false);
 const [form,setForm]=useState<QcForm|null>(null),[err,setErr]=useState(""),[saved,setSaved]=useState(false);
 const [chartFor,setChartFor]=useState("");
 // Today against the hospital's daily control plan (GET qc-summary, hospital day). Without a plan the counts below stay as they were.
 const [plan,setPlan]=useState<Row|null>(null),[planning,setPlanning]=useState(false),[planSaved,setPlanSaved]=useState(false),[planAsked,setPlanAsked]=useState(0);
 const planAgain=()=>setPlanAsked(n=>n+1);// read again when the form opens and after a save that failed: a colleague may have changed the plan
 useEffect(()=>{let live=true;void get<Row>("qc-summary",true).then(r=>{if(live)setPlan(old=>r??old);});return()=>{live=false;};},[get,runs,planSaved,planAsked]);
 // The table of all control runs is not drawn: it opens from More, or at once where the hospital switched it on (GET lab-settings, showControlRunTable).
 const [allRuns,setAllRuns]=useState(false);
 useEffect(()=>{let live=true;void get<Row>("lab-settings",true).then(r=>{if(live&&r?.showControlRunTable===true)setAllRuns(true);});return()=>{live=false;};},[get]);
 const load=useCallback(async()=>{
  const [r,a]=await Promise.all([get<{runs:Row[]}>("qc-runs"),get<{analyzers:Row[]}>("analyzers",true)]);
  if(r&&Array.isArray(r.runs)){setRuns(r.runs);setFailed(false);}else setFailed(true);
  setAnalyzersFailed(!a);if(a)setAnalyzers(rows(a.analyzers));
 },[get]);
 useEffect(()=>{void load();},[load]);
 const staff=useStaffNames();
 // A person who is no longer (or not) in the staff register is named by a reference, never by a dash: the reader sees who did it.
 const staffName=(id:unknown)=>s(id)?registeredName(staff,s(id),lang):"—";
 const codeOf=(a:Row)=>s(a.analyzerCode)||s(a.display);
 const nameOf=(code:string)=>s(analyzers.find(a=>s(a.analyzerCode)===code)?.display)||code;
 const todayRuns=(runs??[]).filter(r=>onHospitalDay(r.recordedAt));
 const tiles:[string,string][]=[
  [plan&&Number(plan.analyzersPlanned)>0?`${s(plan.analyzersDone)} ${lang==="fr"?"sur":"of"} ${s(plan.analyzersPlanned)}`:runs?String(todayRuns.length):"—",t.qcTiles[0]],
  [runs?String(analyzers.filter(a=>!todayRuns.some(r=>s(r.analyzerCode)===s(a.analyzerCode)&&r.outcome==="PASSED")).length):"—",t.qcTiles[1]],
  [runs?String((runs??[]).filter(r=>r.outcome==="FAILED"&&onHospitalDay(r.recordedAt)).length):"—",t.qcTiles[2]],
  [runs?String((runs??[]).filter(r=>r.outcome==="WARNING"&&sameWeekFrom(r.recordedAt)).length):"—",t.qcTiles[3]],
 ];
 // One drawn row per analyzer that has runs or is registered; newest run first within each analyzer.
 const codes=[...new Set([...analyzers.map(codeOf),...(runs??[]).map(r=>s(r.analyzerCode))].filter(Boolean))];
 const lastRun=(code:string)=>(runs??[]).find(r=>s(r.analyzerCode)===code);
 /** The last run of this analyzer, level and lot that has a target and a tolerance. Another lot never lends its target: a new lot has its own. */
 const known=form&&form.lot.trim()?(runs??[]).find(r=>s(r.analyzerCode)===form.analyzer&&s(r.controlLevel)===form.level&&s(r.controlLot)===form.lot.trim()&&NUMERIC.test(s(r.targetValue))&&NUMERIC.test(s(r.tolerance))):undefined;
 const openForm=(code:string)=>{const last=lastRun(code);setForm({...qcEmptyForm(code),lot:s(last?.controlLot)});setErr("");setSaved(false);};
 const submit=()=>{
  if(!form)return;
  const measured=form.measured.trim();
  // A target or tolerance typed here is used as typed; otherwise both come from the last run of the same lot.
  const own=Boolean(form.target.trim()||form.tolerance.trim()),fill=!own&&measured?known:undefined;
  const target=fill?s(fill.targetValue):form.target.trim(),tolerance=fill?s(fill.tolerance):form.tolerance.trim(),unit=form.unit.trim()||(fill?s(fill.unit):"");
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
   ...(unit?{unit}:{}),...(trio||form.outcome?{qcOutcome:form.outcome||undefined}:{}),
   observedAt:fromLocal(form.at),...(form.note.trim()?{note:form.note.trim()}:{}),...(form.action.trim()?{actionTaken:form.action.trim()}:{}),
  }).then(ok=>{if(ok){setSaved(true);setForm(null);void load();}else setErr(notSavedText());});
 };
 const set=(k:keyof QcForm)=>(e:{target:{value:string}})=>setForm(f=>f?{...f,[k]:e.target.value}:f);
 const field=(id:string,label:string,node:ReactNode)=><div key={id}><label htmlFor={id}>{label}</label>{node}</div>;
 const input=(id:string,value:string,onChange:(e:{target:{value:string}})=>void,extra:Record<string,unknown>={})=>
  <DateInput id={id} className={css.input} value={value} autoComplete="off" spellCheck={false} onChange={onChange} {...extra}/>;
 const targetFields=form&&<>
  {field("qc-tg",t.qcTarget,input("qc-tg",form.target,set("target"),{inputMode:"decimal"}))}
  {field("qc-tol",t.qcTolerance,input("qc-tol",form.tolerance,set("tolerance"),{inputMode:"decimal"}))}
  {field("qc-unit",t.qcUnit,input("qc-unit",form.unit,set("unit")))}
  {field("qc-out",t.qcOutcome,<select id="qc-out" className={css.input} value={form.outcome} onChange={set("outcome")}>
    <option value="">{t.qcOutcomeAuto}</option><option value="PASSED">{t.qcPassed}</option><option value="WARNING">{t.qcWarning}</option><option value="FAILED">{t.qcFailed}</option></select>)}
 </>;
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
 const runsWord=lang==="fr"?"Tableau des contrôles":"Table of control runs";
 return <div className={css.page}>
  <LabHeadMore items={[{key:"runs",icon:ClipboardList,label:allRuns?(lang==="fr"?"Masquer : ":"Hide: ")+runsWord:runsWord,onClick:()=>setAllRuns(x=>!x)},
   // Not drawn: the plan is what "Controls run today" counts against. Only the person the service lets change it (canChangePlan) is offered it.
   ...(plan?.canChangePlan===true&&analyzers.length?[{key:"plan",icon:CalendarCheck,label:PLAN_WORDS[lang==="fr"?"fr":"en"].title,onClick:()=>{setPlanSaved(false);planAgain();setPlanning(true);}}]:[])]}/>
  {planning&&<QcPlanPanel t={t} plan={rows(plan?.plan)} analyzers={analyzers} onClose={()=>setPlanning(false)} onFailed={planAgain} onSaved={()=>{setPlanning(false);setSaved(false);setPlanSaved(true);}}/>}
  <div className={css.bar}><span className={css.spacer}/><PrintListLink list="lab-controls" className={css.chip} label={["Print quality controls","Imprimer les contrôles"]}/><PrintListLink list="lab-control-plan" className={css.chip} label={["Print control plan","Imprimer le plan des contrôles"]}/></div>
  <Tiles values={tiles}/>
  {!runs?<ReadLine failed={failed} reload={()=>void load()}/>
   :codes.length?<div>{codes.map(code=>{const last=lastRun(code),ranToday=!!last&&onHospitalDay(last.recordedAt),reg=analyzers.find(a=>s(a.analyzerCode)===code);
    return <DrawnRow key={code} c="240px 1fr 100px 100px 260px" children={[
     <b key="n">{reg?s(reg.display):nameOf(code)}<small>{code}{reg?.qcFailed===true?" · "+t.qcFailed:""}</small></b>,
     <span key="l">{last?`${plainCode(s(last.controlLevel),lang)}${s(last.controlLot)?" · "+s(last.controlLot):""}${s(last.measuredValue)?" · "+s(last.measuredValue)+(s(last.unit)?" "+s(last.unit):""):""}`:<span className={css.muted}>{t.qcNoRunToday}</span>}</span>,
     <span key="w">{ranToday?showTime(s(last?.recordedAt),{part:"time"}):"—"}</span>,
     <OutcomePill key="o" t={t} o={ranToday?s(last?.outcome):""}/>,
     <span key="a" className={css.bar} style={{margin:0}}>
      {may("lab:result_enter")&&<button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>{setPlanSaved(false);openForm(code);}}><ClipboardCheck aria-hidden="true"/>{t.qcRecord}</button>}
      <button type="button" className={css.chip} aria-pressed={chartFor===code} onClick={()=>setChartFor(chartFor===code?"":code)}>{t.qcChart}</button>
     </span>]} />;})}</div>
   :<EmptyLine kind={analyzersFailed?"failed":"empty"} onRetry={analyzersFailed?()=>void load():undefined}>{analyzersFailed?(lang==="fr"?"Les automates n’ont pas pu être lus.":"The analysers could not be read."):<>{t.eqNoAnalyzers} {lang==="fr"?"Un contrôle se rattache à un automate : le personnel du laboratoire l’enregistre d’abord sur la page Équipements.":"A control belongs to an analyser: laboratory staff register it first on the Equipment page."} <a href={LAB_PAGE_ROUTES.equipment}><u>{t.title.equipment}</u></a></>}</EmptyLine>}
  {failed&&runs&&<StaleLine reload={()=>void load()}/>}
  {(saved||planSaved)&&<p className={css.okNote} role="status">{planSaved?PLAN_WORDS[lang==="fr"?"fr":"en"].saved:t.qcSaved}</p>}
  {/* Drawn: a side panel with the level, the lot, the measured value and the target. The target comes from the last run of the same lot and level;
      without one it is asked for here, because the service needs the target with its tolerance, or a stated outcome. */}
  <SidePanel open={!!form} onClose={()=>setForm(null)} title={t.qcRecord} closeLabel={t.close}>{form&&<>
   <div className={css.m}><b>{nameOf(form.analyzer)}</b><small>{form.analyzer}</small></div>
   {field("qc-lv",t.qcLevel,<select id="qc-lv" className={css.input} value={form.level} onChange={set("level")}>
     <option value="LEVEL_1">{t.qcLevel1}</option><option value="LEVEL_2">{t.qcLevel2}</option></select>)}
   {field("qc-lot",t.qcLot,input("qc-lot",form.lot,set("lot")))}
   {field("qc-meas",t.qcMeasured,input("qc-meas",form.measured,set("measured"),{inputMode:"decimal"}))}
   {known?<p className={css.hint}>{t.qcTargetShort} {s(known.targetValue)} ± {s(known.tolerance)}{s(known.unit)?" "+s(known.unit):""} · {t.qcTargetFrom}</p>:targetFields}
   <details><summary>{t.qcMore}</summary>
    {known&&targetFields}
    {field("qc-at",t.qcObservedAt,input("qc-at",form.at,set("at"),{type:"datetime-local"}))}
    {field("qc-note",t.qcNote,input("qc-note",form.note,set("note")))}
    {field("qc-action",lang==="fr"?"Action menée":"Action taken",input("qc-action",form.action,set("action")))}
   </details>
   <div className={css.w+" "+f.wy}><TriangleAlert aria-hidden="true"/><span>{t.qcStopNote}</span></div>
   {err&&<p className={css.err} role="alert">{err}</p>}
   <div className={f.acts}>
    <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={submit}><ClipboardCheck aria-hidden="true"/>{t.qcSave}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setForm(null)}>{t.cancel}</button>
   </div></>}
  </SidePanel>
  {chartFor&&<div className={css.formBox} aria-label={t.qcChart}>
   <h3 className={css.secTitle}>{t.qcChart} — {nameOf(chartFor)}</h3>
   {chart??<EmptyLine inside>{t.qcChartFew}</EmptyLine>}
   <p className={css.hint}>{t.qcChartNote}</p>
  </div>}
  {allRuns&&runs&&<div>
   <h3 className={css.secTitle}>{t.qcRuns} ({runs.length})</h3>
   <DrawnTable label={t.qcRuns} head={[t.qcAnalyzer,t.qcLevel,t.qcLot,t.qcMeasured,t.qcTarget,t.qcOutcome,t.qcObservedAt,t.eqRecordedBy]} note={!runs.length&&<EmptyLine inside>{t.noRows}</EmptyLine>}>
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
/** The drawn icon of each kind of machine, read from the name the hospital gave it. It decides nothing; an unknown name gets the plain analyzer icon. */
const MACHINE_ICONS:[RegExp,typeof Monitor][]=[[/microscop/i,Microscope],[/pcr|genexpert|mol[eé]cul/i,Dna],[/fridge|refrig|r[eé]frig|freez|cong[eé]l/i,Refrigerator],[/immuno/i,TestTube],[/bioch|chem|chim/i,FlaskConical]];
function MachineIcon({name}:{name:string}){const Icon=MACHINE_ICONS.find(([re])=>re.test(name))?.[1]??Monitor;return <Icon aria-hidden="true"/>;}
type EqAction={kind:"fault"|"service"|"return";analyzer:Row}|null;
/** A machine stopped by a control returns when the latest control of every level passes: which levels are missing, and the way out for a level that is not used any more. */
const LEVEL_WORDS={
 en:{still:"The control still fails on",repeat:"Repeat every one of these levels. The analyser returns to use when all of them pass.",pass:"Run a control again: the analyser returns to use when it passes.",unused:"No longer used",title:"Control level no longer used",reason:"Why is this level no longer used?",
  note:"The analyser does not return to use by this alone: a control must pass afterwards.",save:"Save",saved:"Saved. Now run a control: the analyser returns to use when it passes."},
 fr:{still:"Le contrôle échoue encore au",repeat:"Repassez chacun de ces niveaux. L’analyseur reprend le service quand tous sont conformes.",pass:"Repassez un contrôle : l’analyseur reprend le service quand il est conforme.",unused:"N’est plus utilisé",title:"Niveau de contrôle qui n’est plus utilisé",reason:"Pourquoi ce niveau n’est-il plus utilisé ?",
  note:"Cela seul ne remet pas l’analyseur en service : un contrôle doit ensuite être conforme.",save:"Enregistrer",saved:"Enregistré. Passez maintenant un contrôle : l’analyseur reprend le service quand il est conforme."}};
function FailedLevels({a,t,may,onDone}:{a:Row;t:LabPageText;may:boolean;onDone:()=>void}){
 const {lang,post,busy,notSavedText}=useLab(),w=LEVEL_WORDS[lang==="fr"?"fr":"en"];
 const [level,setLevel]=useState(""),[reason,setReason]=useState(""),[err,setErr]=useState(""),[done,setDone]=useState(false);
 const levels=s(a.failedControlLevels).split(",").filter(Boolean),nameOf=(l:string)=>l==="LEVEL_1"?t.qcLevel1:l==="LEVEL_2"?t.qcLevel2:plainCode(l,lang);
 const save=async()=>{
  if(reason.trim().length<3){setErr(w.reason);return;}
  setErr("");
  if(await post("qc-levels/retire",{analyzerCode:s(a.analyzerCode),controlLevel:level,reason:reason.trim()})){setLevel("");setReason("");setDone(true);onDone();}else setErr(notSavedText());
 };
 return <div className={css.formBox}>
  <p role="status">{done?w.saved:levels.length?<><b>{w.still} {levels.map(nameOf).join(", ")}.</b> {w.repeat}</>:w.pass}</p>
  {may&&!level&&levels.length>0&&<div className={css.bar}>{levels.map(l=><button key={l} type="button" className={css.chip} disabled={busy} onClick={()=>{setLevel(l);setErr("");setDone(false);}}><ClipboardList aria-hidden="true"/>{nameOf(l)} : {w.unused}</button>)}</div>}
  {level&&<><h3 className={css.secTitle}>{w.title} — {nameOf(level)}</h3>
   <label htmlFor="eq-level-reason">{w.reason}</label><input id="eq-level-reason" className={css.input} autoComplete="off" maxLength={300} value={reason} onChange={e=>setReason(e.target.value)}/>
   <p className={css.hint}>{w.note}</p>{err&&<p className={css.err} role="alert">{err}</p>}
   <div className={css.bar}><button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void save()}><ClipboardCheck aria-hidden="true"/>{w.save}</button>
    <button type="button" className={css.chip} disabled={busy} onClick={()=>setLevel("")}>{t.cancel}</button></div></>}
 </div>;
}
export function Equipment({t}:{t:LabPageText}){
 // The service asks lab:config_propose to add an analyser and lab:result_enter for a fault, a service or a return.
 const may=useLabRights(),mayAdd=may("lab:config_propose"),mayLog=may("lab:result_enter");
 const {lang,get,post,busy,confirm,t:lt}=useLab();
 useFacilityProfile();
 const [list,setList]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 const [logFor,setLogFor]=useState(""),[action,setAction]=useState<EqAction>(null);
 const [registering,setRegistering]=useState(false);
 const [rf,setRf]=useState({code:"",display:"",location:"",next:""});
 const [af,setAf]=useState({usable:"no",what:"",note:"",next:""});
 const [err,setErr]=useState("");
 const staff=useStaffNames();
 // A person who is no longer (or not) in the staff register is named by a reference, never by a dash: the reader sees who did it.
 const staffName=(id:unknown)=>s(id)?registeredName(staff,s(id),lang):"—";
 // Not drawn: Register analyser, Maintenance done and Return to service. They stand under More; in plain sight where the hospital switched
 // them on (GET lab-settings, showEquipmentAdministration), while no analyser is registered, and Return to service on a stopped machine.
 const [admin,setAdmin]=useState(false);
 useEffect(()=>{let live=true;void get<Row>("lab-settings",true).then(r=>{if(live)setAdmin(r?.showEquipmentAdministration===true);});return()=>{live=false;};},[get]);
 const load=useCallback(async()=>{
  const r=await get<{analyzers:Row[]}>("analyzers");
  if(r&&Array.isArray(r.analyzers)){setList(r.analyzers);setFailed(false);}else setFailed(true);
 },[get]);
 useEffect(()=>{void load();},[load]);
 const rowsNow=list??[];
 const count=(status:string)=>rowsNow.filter(a=>s(a.status)===status).length;
 // Drawn "Maintenance today": machines whose planned service is on the hospital's day, not maintenance already done.
 const dueToday=(a:Row)=>s(a.nextServiceOn).slice(0,10)===facilityToday();
 const maintenanceToday=rowsNow.filter(dueToday).length;
 const tiles:[string,string][]=[
  [list?String(count("ONLINE")):"—",t.eqTiles[0]],[list?String(count("IN_USE")):"—",t.eqTiles[1]],
  [list?String(count("OUT_OF_SERVICE")):"—",t.eqTiles[2]],[list?String(maintenanceToday):"—",t.eqMaintenanceToday]];
 const statusWord=(a:Row)=>t.eqStatus[s(a.status)]??plainCode(s(a.status),lang);
 // Drawn pill beside the state: Normal, or Busy while in use. A machine that is stopped or failed its control says so instead of Normal.
 const loadWord=(a:Row)=>a.qcFailed===true?t.qcFailed:s(a.status)==="ONLINE"?t.eqNormal:s(a.status)==="IN_USE"?t.eqBusy:t.eqStopped;
 const loadTone=(a:Row)=>a.qcFailed!==true&&s(a.status)==="ONLINE"?css.ok:css.bad;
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
  <div key={id}><label htmlFor={id}>{label}</label><DateInput id={id} className={css.input} value={value} autoComplete="off" spellCheck={false} onChange={onChange} {...extra}/></div>;
 const register=()=>{setRegistering(r=>!r);setErr("");},showRegister=mayAdd&&(admin||list?.length===0);
 return <div className={css.page}>
  {showRegister||!mayAdd?null:<LabHeadMore items={[{key:"register",icon:Plus,label:t.eqRegister,disabled:busy,onClick:register}]}/>}
  <Tiles values={tiles}/>
  <div className={css.bar}><span className={css.spacer}/><PrintListLink list="lab-analysers" className={css.chip} label={["Print analysers","Imprimer les automates"]}/>
   {showRegister&&<button type="button" className={css.chip} disabled={busy} onClick={register}><Plus aria-hidden="true"/>{t.eqRegister}</button>}</div>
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
  {!list?<ReadLine failed={failed} reload={()=>void load()}/>
   :rowsNow.length?<div>{rowsNow.map(a=>{
    const id=s(a.analyzerId),stopped=s(a.status)==="OUT_OF_SERVICE";
    const service:LabMoreItem={key:"service",icon:Wrench,label:t.eqService,disabled:busy,onClick:()=>openAction("service",a)},back:LabMoreItem={key:"return",icon:Undo2,label:t.eqReturn,disabled:busy,onClick:()=>openAction("return",a)};
    const plain=mayLog?[...(admin?[service]:[]),...(admin||stopped?[back]:[])]:[],more=mayLog?[service,back].filter(x=>!plain.includes(x)):[];
    return <div key={id||s(a.analyzerCode)}>
     <DrawnRow c="40px 1fr 110px 90px 190px 300px" children={[
      <span key="i"><MachineIcon name={s(a.display)}/></span>,
      <b key="n">{s(a.display)}<small>{[s(a.locationText),s(a.analyzerCode)].filter(Boolean).join(" · ")}</small></b>,
      <span key="c">{statusWord(a)}</span>,
      <span key="s" className={css.pill+" "+loadTone(a)}>{loadWord(a)}</span>,
      <span key="nx">{dueToday(a)?t.eqMaintenanceToday:a.nextServiceOn?`${t.eqNextServiceShort} ${whenDay(a.nextServiceOn)}`:`${t.qcLastRun}: ${a.lastQcAt?when(a.lastQcAt):"—"}`}</span>,
      <span key="a" className={css.bar} style={{margin:0}}>
       <button type="button" className={css.chip} disabled={busy} aria-pressed={logFor===id} onClick={()=>setLogFor(logFor===id?"":id)}>{t.eqLog}</button>
       {mayLog&&<button type="button" className={css.chip} disabled={busy} onClick={()=>openAction("fault",a)}><TriangleAlert aria-hidden="true"/>{t.eqFault}</button>}
       {plain.map(({key,icon:Icon,label,onClick})=><button key={key} type="button" className={css.chip} disabled={busy} onClick={onClick}><Icon aria-hidden="true"/>{label}</button>)}
       {more.length>0&&<LabMore items={more} of={s(a.display)}/>}
      </span>]}/>
     {a.qcFailed===true&&<FailedLevels a={a} t={t} may={mayAdd} onDone={()=>void load()}/>}
     {logFor===id&&<div className={css.formBox} aria-label={t.eqEvents+" — "+s(a.display)}>
      <h3 className={css.secTitle}>{t.eqEvents} — {s(a.display)}</h3>
      {rows(a.events).length?rows(a.events).map(e=><div key={s(e.eventId)} className={css.m}>
       <b>{eventWord(s(e.eventKind))}</b><small>{when(e.performedAt)} · {t.eqRecordedBy} {e.performedBy?staffName(e.performedBy):"—"}{e.usable!=null?" · "+(e.usable===true?t.eqUsableYes:t.eqUsableNo):""}</small>
       {s(e.note)&&<small>{s(e.note)}</small>}</div>)
       :<EmptyLine inside>{t.eqNoEvents}</EmptyLine>}
      <p className={css.hint}>{t.qcLastRun}: {a.lastQcOutcome?when(a.lastQcAt):"—"}{a.lastQcOutcome?" · "+(s(a.lastQcOutcome)==="PASSED"?t.qcPassed:s(a.lastQcOutcome)==="FAILED"?t.qcFailed:s(a.lastQcOutcome)==="WARNING"?t.qcWarning:a.lastQcOutcome):""}</p>
     </div>}
    </div>;})}</div>
   :<EmptyLine>{t.eqNoAnalyzers}</EmptyLine>}
  {failed&&list&&<StaleLine reload={()=>void load()}/>}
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



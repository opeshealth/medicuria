"use client";
/** Laboratory steps that handle the specimen: collection (M11-S03), receipt or rejection (M11-S04), the bench worklist (M11-S05) and result entry (M11-S06). */
import {useCallback,useEffect,useState} from "react";
import {ClipboardCheck,FlaskConical,MousePointerClick,PackageCheck,PackageX,Printer,ScanBarcode,Send,TestTube} from "lucide-react";
import {CheckField,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,Panel,RequiredNote,StateMessage,WorklistTable,type Column} from "../dashboards/kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {reason,uuid} from "../../lib/clinical-bff";
import {printLabel} from "./specimen-label";
import {labLabelPath} from "../../lib/lab/events";
import {recordNumber} from "../../lib/registry/patient-search";
import {showTime} from "../../lib/facility-profile";
import {asCode,labStatus,plainCode} from "./lab-text";
import {PatientLabTask} from "./LabPatientTask";
import {PrintWorklist} from "./LabWorklistPrint";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {BenchList,LabFlow,FlagBadge,LabPatient,ListState,OrderList,StatusBadge,TaskLink,rows,s,useLab,useLabList,useOrders,useOrderTask,usePatientLabel,useTestNames,when,words,type OrderTask,type QueueTab,type Row} from "./lab-kit";
import css from "./lab-workspace.module.css";

const IDENTITY_CHECKS=["NAME","BIRTH_DATE","HOSPITAL_NUMBER","NATIONAL_ID"] as const;
/** The specimen number printed on a label: LAB and ten characters, without the letters and digits that are easily confused. */
const ACCESSION=/^LAB[A-HJ-NP-Z2-9]{10}$/;
/**
 * The read-back is what the person scans (a keyboard-wedge scanner types it) or types from the label they hold. It starts empty and is never
 * filled from the expected number: the laboratory service compares it with the specimen and refuses a mismatch (label_mismatch). The container
 * is named by the person too; nothing is guessed from the specimen type.
 */
const validTime=(iso:string)=>Number.isFinite(Date.parse(iso));
/**
 * Owner's "Scan" button beside the read-back (7-8 Dec design). It readies the field for the hand scanner (a keyboard-wedge scanner types into
 * the focused field); it never fills the expected number or guesses the container, so the read-back still proves the right label is in hand.
 */
function ScanButton({target,lang}:{target:string;lang:"en"|"fr"}){
 return <button type="button" className={css.secondary} onClick={()=>{const el=document.getElementById(target) as HTMLInputElement|null;if(el){el.focus();el.select();}}}>
  <ScanBarcode aria-hidden="true"/>{lang==="fr"?"Scanner le code-barres":"Scan barcode"}</button>;
}

/** Lets the user say which specimen they hold when the order has several; a single specimen is chosen for them. */
function SpecimenChoice({specimens,chosen,choose,extra}:{specimens:Row[];chosen:string;choose:(id:string)=>void;extra?:Column<Row>[]}){
 const {t,lang}=useLab();
 const many=specimens.length>1;
 return <WorklistTable caption={t.specimens} rows={specimens} rowKey={x=>s(x.specimenId)} clinical columns={[
  {key:"accession",label:t.accession,render:x=><span className={css.accession}>{s(x.accessionNo)}</span>},
  {key:"type",label:t.specimenType,render:x=>plainCode(s(x.specimenTypeCode),lang)||"—"},
  ...(extra??[]),
  ...(many?[{key:"choose",label:t.action,render:(x:Row)=><button type="button" className={css.secondary} aria-pressed={chosen===s(x.specimenId)} onClick={()=>choose(s(x.specimenId))}><MousePointerClick aria-hidden="true"/>{t.choose}</button>}]:[]),
 ]}/>;
}

export function Collection(){
 const {t}=useLab();
 const orders=useOrders();
 const task=useOrderTask("M11-S03",true);
 const tabs:QueueTab[]=[{key:"toCollect",label:t.tabs.toCollect,statuses:["ACCEPTED"]},{key:"collectAgain",label:t.tabs.collectAgain,statuses:["RECOLLECT_REQUIRED"]}];
 // Owner request 2026-12-09: the patient (or the button) opens that patient's laboratory page on the next step: call, collect, then the following steps.
 if(!task.orderId)return <OrderList id="lab-collect" tabs={tabs} orders={orders} onOpen={order=>void task.open(s(order.orderId))}
  action={order=><button type="button" className="button-open" onClick={()=>void task.open(s(order.orderId))}><TestTube aria-hidden="true"/>{t.doCollect}</button>}/>;
 return <PatientLabTask task={task} done={()=>void orders.load()}/>;
}
export function CollectionForm({order,task,done}:{order:Row;task:OrderTask;done:()=>void}){
 const {t,lang,post,busy}=useLab();
 const testNames=useTestNames(),patient=usePatientLabel(order.patientId);
 const all=rows(order.specimens),waiting=all.filter(x=>x.status==="AWAITING_COLLECTION");
 const [picked,setPicked]=useState("");
 const chosen=waiting.find(x=>s(x.specimenId)===picked)??(waiting.length===1?waiting[0]:undefined);
 const [checks,setChecks]=useState<string[]>([]),[readback,setReadback]=useState(""),[container,setContainer]=useState(""),[at,setAt]=useState(()=>new Date().toISOString());
 // The sample type is the order's own (governed TEST setting, on the specimen row): shown and confirmed, never chosen from a list here.
 const [typeOk,setTypeOk]=useState(false);
 const sampleType=plainCode(s(chosen?.specimenTypeCode),lang);
 const [errors,setErrors]=useState<Record<string,string>>({});
 const earlierReason=(x:Row)=>plainCode(s(all.find(y=>s(y.specimenId)===s(x.replacesSpecimenId))?.rejectReasonCode),lang);
 const print=()=>{
  if(!chosen){setErrors({form:t.pickSpecimen});return;}
  if(!validTime(at)){setErrors({at:t.needTime});return;}
  const sent=printLabel({accession:s(chosen.accessionNo),patient,recordNo:recordNumber(s(order.patientId)),tests:testNames(order.tests),type:plainCode(s(chosen.specimenTypeCode),lang),
   collectedAt:showTime(new Date(at).toISOString()),lang,recollect:!!chosen.replacesSpecimenId});
  setErrors(sent?{}:{form:t.labelBlocked});
 };
 const submit=async()=>{
  const found:Record<string,string>={};
  if(!chosen)found.form=t.pickSpecimen;
  if(checks.length<2)found.checks=t.needTwo;
  if(!ACCESSION.test(readback))found.readback=t.readbackWrong;
  if(!container.trim())found.container=t.needContainer;
  if(!typeOk)found.type=t.needSampleType;
  if(!validTime(at))found.at=t.needTime;
  setErrors(found);
  if(!chosen||Object.keys(found).length)return;
  if(await post("specimens/"+s(chosen.specimenId)+"/collect",{identifiersVerified:checks,labelReadback:readback,containerCode:container.trim(),collectedAt:new Date(at).toISOString(),...(Number.isSafeInteger(chosen.version)?{expectedVersion:chosen.version as number}:{})})){
   setPicked("");setChecks([]);setReadback("");setContainer("");setTypeOk(false);done();void task.reload();
  }
 };
 const summary=Object.keys(errors).length?[errors.form,errors.checks,errors.at,t.checkFields].filter(Boolean).join(" "):"";
 return <>
  <LabPatient patientId={order.patientId} detail={testNames(order.tests)} place={stateLabel(order.priority,lang)}/>
  {s(order.collectionConstraints)&&<dl className={css.facts}><div><dt>{t.constraints}</dt><dd>{s(order.collectionConstraints)}</dd></div></dl>}
  {!waiting.length?(all.some(x=>x.status==="COLLECTED"&&x.collectedByMe===true)
   // The collector cannot receive their own specimen (self_receipt_refused): no link that would only be refused.
   ?<StateMessage kind="empty" title={t.awaitReceiptTitle} message={t.awaitReceipt}/>
   :<StateMessage kind="empty" message={t.allCollected} action={<TaskLink screen="M11-S04" context={{order:s(order.orderId)}} icon={PackageCheck}>{t.doReceive}</TaskLink>}/>)
  :<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <RequiredNote lang={lang}/>
   <SpecimenChoice specimens={waiting} chosen={s(chosen?.specimenId)} choose={setPicked} extra={[{key:"note",label:t.status,render:x=>x.replacesSpecimenId?t.recollect+(earlierReason(x)?" ("+t.recollectReason+": "+earlierReason(x)+")":""):labStatus(t,lang,x.status)}]}/>
   <FormSection legend={t.identifiers+" *"} columns={2} note={t.identifiersHint}>
    {IDENTITY_CHECKS.map(code=><CheckField key={code} lang={lang} label={t[`ID_${code}`]} checked={checks.includes(code)} onChange={on=>setChecks(x=>on?[...x,code]:x.filter(y=>y!==code))}/>)}
   </FormSection>
   <FormSection legend={t.specimen} columns={2} note={t.collectIntro+" "+t.labelNote}>
    <dl className={css.facts}><div><dt>{t.sampleType}</dt><dd><strong>{sampleType||"—"}</strong> {t.sampleTypeFromOrder}</dd></div></dl>
    <CheckField id="lc-type" lang={lang} required label={t.sampleTypeConfirm+(sampleType?": "+sampleType:"")} checked={typeOk} onChange={setTypeOk} error={errors.type}/>
    <Field label={t.readback} lang={lang} required hint={t.readbackHint} error={errors.readback}>
     <input id="lc-rb" value={readback} maxLength={13} autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} onChange={e=>setReadback(e.target.value.trim().toUpperCase())}/>
    </Field>
    <div className={css.rowActions}><ScanButton target="lc-rb" lang={lang}/></div>
    <Field label={t.container} lang={lang} required hint={t.containerHint} error={errors.container}><input id="lc-cont" value={container} maxLength={64} autoComplete="off" onChange={e=>setContainer(e.target.value)}/></Field>
    <FacilityDateTimeInput id="lc-at" label={t.collectedAt} lang={lang} mode="iso" required value={at} onChange={setAt}/>
   </FormSection>
   <FormError message={summary}/>
   <FormActions primary={t.collect} primaryClassName={css.primary} icon={<TestTube aria-hidden="true"/>} busy={busy}
    secondary={<button type="button" className={css.secondary} disabled={busy} onClick={print}><Printer aria-hidden="true"/>{t.printLabel}</button>}/>
  </form>}
 </>;
}

export function Receipt(){
 const {t}=useLab();
 const orders=useOrders();
 const task=useOrderTask("M11-S04",true);
 const tabs:QueueTab[]=[{key:"toReceive",label:t.tabs.toReceive,statuses:["COLLECTED"]}];
 if(!task.orderId)return <OrderList id="lab-receive" tabs={tabs} orders={orders} onOpen={order=>void task.open(s(order.orderId))}
  action={order=><button type="button" className="button-open" onClick={()=>void task.open(s(order.orderId))}><PackageCheck aria-hidden="true"/>{t.doReceive}</button>}/>;
 return <PatientLabTask task={task} done={()=>void orders.load()}/>;
}
export function ReceiptForm({order,task,done}:{order:Row;task:OrderTask;done:()=>void}){
 const {t,lang,get,post,busy,confirm}=useLab();
 const testNames=useTestNames(),patient=usePatientLabel(order.patientId);
 const collected=rows(order.specimens).filter(x=>x.status==="COLLECTED");
 const [picked,setPicked]=useState("");
 const chosen=collected.find(x=>s(x.specimenId)===picked)??(collected.length===1?collected[0]:undefined);
 const [readback,setReadback]=useState(""),[fine,setFine]=useState(false),[why,setWhy]=useState(""),[note,setNote]=useState("");
 const [errors,setErrors]=useState<Record<string,string>>({});
 // Rejection reasons are the hospital's own list, from the laboratory settings.
 const [reasons,setReasons]=useState<Row[]|null>(null),[reasonsFailed,setReasonsFailed]=useState(false);
 const loadReasons=useCallback(async()=>{
  const r=await get<{versions:Row[]}>("config/REJECTION_REASON",true);
  if(r){setReasons(rows(r.versions).filter(v=>v.status==="ACTIVE"));setReasonsFailed(false);}else setReasonsFailed(true);
 },[get]);
 useEffect(()=>{void loadReasons();},[loadReasons]);
 const after=()=>{setPicked("");setReadback("");setFine(false);setWhy("");setNote("");setErrors({});done();void task.reload();};
 const receive=async()=>{
  const found:Record<string,string>={};
  if(!chosen)found.form=t.pickSpecimen;
  if(!ACCESSION.test(readback))found.readback=t.readbackWrong;
  if(!fine)found.fine=t.needCondition;
  setErrors(found);
  if(!chosen||Object.keys(found).length)return;
  if(await post("specimens/"+s(chosen.specimenId)+"/receive",{labelReadback:readback,conditionAcceptable:true,...(Number.isSafeInteger(chosen.version)?{expectedVersion:chosen.version as number}:{})}))after();
 };
 const reject=async()=>{
  const found:Record<string,string>={};
  if(!chosen)found.form=t.pickSpecimen;
  if(!reason.test(why))found.why=t.needRejectReason;
  setErrors(found);
  if(!chosen||Object.keys(found).length)return;
  const shown=s(reasons?.find(r=>s(r.reasonCode)===why)?.display)||plainCode(why,lang);
  if(!await confirm({title:t.reject,message:`${patient} · ${t.accession} ${s(chosen.accessionNo)} · ${shown}`,confirmLabel:t.reject,tone:"danger"}))return;
  if(await post("specimens/"+s(chosen.specimenId)+"/reject",{reasonCode:why,...(note.trim()?{note:note.trim()}:{}),...(Number.isSafeInteger(chosen.version)?{expectedVersion:chosen.version as number}:{})}))after();
 };
 return <>
  <LabPatient patientId={order.patientId} detail={testNames(order.tests)} place={stateLabel(order.priority,lang)}/>
  {labLabelPath(s(order.orderId))&&<p><a className={css.secondary} href={labLabelPath(s(order.orderId))} target="_blank" rel="noopener" title={t.labelOpens}><Printer aria-hidden="true"/>{t.labelForm}</a></p>}
  {!collected.length?<StateMessage kind="empty" message={t.allReceived} action={<TaskLink screen="M11-S06" context={{order:s(order.orderId)}} icon={FlaskConical}>{t.doEnter}</TaskLink>}/>
  :<>
   <SpecimenChoice specimens={collected} chosen={s(chosen?.specimenId)} choose={setPicked} extra={[{key:"collected",label:t.collected,render:x=>when(x.collectedAt)}]}/>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void receive();}}>
    <RequiredNote lang={lang}/>
    <FormSection legend={t.receiveSection}>
     <Field label={t.readback} lang={lang} required hint={t.readbackHint} error={errors.readback}>
      <input id="lp-rb" value={readback} maxLength={13} autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false} onChange={e=>setReadback(e.target.value.trim().toUpperCase())}/>
     </Field>
     <div className={css.rowActions}><ScanButton target="lp-rb" lang={lang}/></div>
     <CheckField id="lp-ok" lang={lang} required label={t.condition} checked={fine} onChange={setFine} error={errors.fine}/>
    </FormSection>
    <FormError message={errors.form}/>
    <FormActions primary={t.receive} primaryClassName={css.primary} icon={<PackageCheck aria-hidden="true"/>} busy={busy}/>
   </form>
   <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void reject();}}>
    <FormSection legend={t.rejectSection} columns={2}>
     {!reasons?<ListState failed={reasonsFailed} reload={()=>void loadReasons()}/>:!reasons.length?<StateMessage kind="empty" message={t.noReasons}/>:<>
      <Field label={t.rejectReason} lang={lang} required error={errors.why}><select id="lp-why" value={why} onChange={e=>setWhy(e.target.value)}><option value="">{t.choose}</option>{reasons.map(r=><option key={s(r.configId)} value={s(r.reasonCode)}>{s(r.display)||plainCode(s(r.reasonCode),lang)}</option>)}</select></Field>
      <Field label={t.rejectNote} lang={lang}><input id="lp-note" value={note} maxLength={300} onChange={e=>setNote(e.target.value)}/></Field>
      <div className="form-actions"><button type="submit" className={css.danger} disabled={busy}><PackageX aria-hidden="true"/>{t.reject}</button></div>
     </>}
    </FormSection>
   </form>
  </>}
 </>;
}

/** M11-S05: the received specimens. Opening a row carries the order and the specimen into result entry. */
export function BenchWorklist(){
 const {t}=useLab();
 const list=useLabList("worklist","specimens");
 // The drawn "Print worklist": the bench list as the service returned it, on the universal letterhead.
 return <div className={css.stack}><BenchList id="lab-bench" drawn tools={<PrintWorklist list={list}/>} after={<LabFlow step={3}/>} list={list} action={row=><TaskLink open screen="M11-S06" context={{order:s(row.orderId),specimen:s(row.specimenId)}} icon={FlaskConical}>{row.orderStatus==="RECEIVED"?t.doEnter:t.openResults}</TaskLink>}/></div>;
}

/** M11-S06: opened from a row it shows that order's results grid; opened on its own it shows the specimens waiting, to pick one. */
export function Entry(){
 const {t}=useLab();
 const list=useLabList("worklist","specimens");
 const task=useOrderTask("M11-S06",true);
 if(!task.orderId)return <Panel title={t.waitingSpecimens}><BenchList id="lab-entry" list={list}
  onOpen={row=>void task.open(s(row.orderId),s(row.specimenId))}
  action={row=><button type="button" className="button-open" onClick={()=>void task.open(s(row.orderId),s(row.specimenId))}><FlaskConical aria-hidden="true"/>{row.orderStatus==="RECEIVED"?t.doEnter:t.openResults}</button>}/></Panel>;
 return <PatientLabTask task={task} screen="M11-S06" done={()=>void list.load()}/>;
}
type Draft={kind:string;value:string;unit:string};
type Line={key:string;test:string;analyte:string;current?:Row;returned:boolean};
const shownValue=(r:Row)=>s(r.valueNumeric??r.valueText);
/** The hospital's active reference ranges, by test and analyte. Only used to show the range and to offer its unit. */
function useRanges(){
 const {get}=useLab();
 const [ranges,setRanges]=useState<Record<string,Row>>({});
 useEffect(()=>{
  let live=true;
  void get<{versions:Row[]}>("config/REFERENCE_INTERVAL",true).then(r=>{
   if(live&&r)setRanges(Object.fromEntries(rows(r.versions).filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode)+"|"+s(v.analyteCode),v])));
  });
  return()=>{live=false;};
 },[get]);
 return ranges;
}
export function EntryForm({order,task,done}:{order:Row;task:OrderTask;done:()=>void}){
 const {t,lang,post,busy,get}=useLab();
 // The drawn analyzer choice (V512): a registered analyzer whose control failed (or which is out of service) is refused by
 // the laboratory service; "no analyzer" stays the manual path and never invents a machine.
 const [analyzers,setAnalyzers]=useState<Row[]|null>(null),[analyzerCode,setAnalyzerCode]=useState("");
 useEffect(()=>{let live=true;void get<{analyzers:Row[]}>("analyzers",true).then(r=>{if(live)setAnalyzers(r?rows(r.analyzers):[]);});return()=>{live=false;};},[get]);
 const chosenAnalyzer=analyzers?.find(x=>s(x.analyzerCode)===analyzerCode);
 const testNames=useTestNames(),ranges=useRanges(),staff=useCurrentStaff();
 const orderId=s(order.orderId),specimens=rows(order.specimens),received=specimens.filter(x=>x.status==="RECEIVED");
 // The specimen handed over with the task is kept only when it belongs to this order.
 const [specimen,setSpecimen]=useState(()=>specimens.some(x=>s(x.specimenId)===task.specimenId)?task.specimenId:s(received[0]?.specimenId));
 const [drafts,setDrafts]=useState<Record<string,Draft>>({}),[method,setMethod]=useState(""),[at,setAt]=useState(()=>new Date().toISOString());
 const [errors,setErrors]=useState<Record<string,string>>({});
 const lines:Line[]=rows(order.panels).flatMap(panel=>words(panel.requiredAnalytes).map(analyte=>{
  const test=s(panel.testCode),mine=task.results.filter(r=>s(r.specimenId)===specimen&&s(r.testCode)===test&&s(r.analyteCode)===analyte);
  const current=[...mine].reverse().find(r=>r.status==="ENTERED"||r.status==="VERIFIED");
  return {key:test+"|"+analyte,test,analyte,current,returned:!current&&mine.some(r=>r.status==="RETURNED")};
 }));
 const saved=(line:Line):Draft=>line.current
  ?{kind:s(line.current.valueKind)||"QUANTITY",value:shownValue(line.current),unit:s(line.current.unit)}
  :{kind:"QUANTITY",value:"",unit:s(ranges[line.key]?.unit)};
 const draftOf=(line:Line):Draft=>drafts[line.key]??saved(line);
 const change=(line:Line,part:Partial<Draft>)=>{setDrafts(x=>({...x,[line.key]:{...draftOf(line),...part}}));setErrors({});};
 const changed=(line:Line)=>{const d=draftOf(line),was=saved(line);return line.current?.status!=="VERIFIED"&&d.value.trim()!==""&&(!line.current||d.kind!==was.kind||d.value.trim()!==was.value||d.unit.trim()!==was.unit);};
 const range=(line:Line)=>{
  const from=line.current&&(line.current.referenceLower!=null||line.current.referenceUpper!=null)?{low:line.current.referenceLower,high:line.current.referenceUpper,unit:line.current.unit}
   :ranges[line.key]?{low:ranges[line.key].lowerBound,high:ranges[line.key].upperBound,unit:ranges[line.key].unit}:null;
  return from?s(from.low??"…")+" – "+s(from.high??"…")+(s(from.unit)?" "+s(from.unit):""):t.rangeNotSet;
 };
 const submit=async()=>{
  const todo=lines.filter(changed),found:Record<string,string>={};
  if(!todo.length)found.form=t.nothingToSubmit;
  if(!Number.isFinite(Date.parse(at)))found.at=t.needTime;
  for(const line of todo)if(draftOf(line).kind==="QUANTITY"&&!draftOf(line).unit.trim())found[line.key]=t.needUnit;
  setErrors(found);
  if(Object.keys(found).length)return;
  for(const line of todo){
   const d=draftOf(line);
   const body={testCode:line.test,analyteCode:line.analyte,valueKind:d.kind,value:d.kind==="NOT_PERFORMED"?asCode(d.value):d.value.trim(),observedAt:new Date(at).toISOString(),...(d.kind==="QUANTITY"?{unit:d.unit.trim()}:{}),...(method.trim()?{methodCode:method.trim()}:{}),...(analyzerCode?{analyzerCode}:{})};
   const ok=line.current?await post("results/"+s(line.current.resultId)+"/supersede",body):await post("specimens/"+specimen+"/results",body);
   if(!ok)break;
   setDrafts(x=>{const rest={...x};delete rest[line.key];return rest;});
  }
  done();void task.reload();
 };
 const label=(line:Line,what:string)=>`${what}: ${testNames(line.test)}, ${line.analyte}`;
 const columns:Column<Line>[]=[
  {key:"test",label:t.test,render:line=>testNames(line.test)},
  {key:"analyte",label:t.analyte,render:line=>line.analyte},
  {key:"kind",label:t.resultType,render:line=>line.current?.status==="VERIFIED"?t.kinds[draftOf(line).kind]??"—"
   :<select className={css.cellInput} aria-label={label(line,t.resultType)} value={draftOf(line).kind} onChange={e=>change(line,{kind:e.target.value})}>{Object.entries(t.kinds).map(([code,name])=><option key={code} value={code}>{name}</option>)}</select>},
  {key:"value",label:t.value,render:line=>line.current?.status==="VERIFIED"?<span className={css.value}>{shownValue(line.current)}</span>
   :<span className={css.cell}><input className={css.cellInput} aria-label={label(line,t.value)} value={draftOf(line).value} autoComplete="off" spellCheck={false} inputMode={draftOf(line).kind==="QUANTITY"?"decimal":undefined}
     placeholder={draftOf(line).kind==="NOT_PERFORMED"?t.notDoneHint:undefined} onChange={e=>change(line,{value:e.target.value})}/></span>},
  {key:"unit",label:t.unit,render:line=>line.current?.status==="VERIFIED"||draftOf(line).kind!=="QUANTITY"?s(line.current?.unit)||"—"
   :<span className={css.cell}><input className={css.cellInput} aria-label={label(line,t.unit)} aria-invalid={errors[line.key]?true:undefined} value={draftOf(line).unit} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>change(line,{unit:e.target.value})}/>
     {errors[line.key]&&<span className={css.cellError}>{errors[line.key]}</span>}</span>},
  {key:"range",label:t.range,render:range},
  {key:"flag",label:t.flag,render:line=>line.current?<FlagBadge code={line.current.interpretation}/>:"—"},
  {key:"status",label:t.status,render:line=>line.current?<><StatusBadge code={line.current.status}/>{s(line.current.sourceSystem)&&<span className={css.waited}>{t.fromAnalyser} {s(line.current.sourceSystem)}</span>}</>:line.returned?<StatusBadge code="RETURNED"/>:t.notEntered},
 ];
 const accession=s(specimens.find(x=>s(x.specimenId)===specimen)?.accessionNo);
 // Results this person entered are verified by someone else (separation_of_duties): no "Verify" link that would only be refused.
 const enteredNow=task.results.filter(r=>r.status==="ENTERED"),selfEntered=!!staff&&enteredNow.length>0&&enteredNow.every(r=>s(r.enteredBy).toLowerCase()===staff.toLowerCase());
 return <>
  <LabPatient patientId={order.patientId} detail={testNames(order.tests)} place={[accession&&t.accession+" "+accession,stateLabel(order.priority,lang)].filter(Boolean).join(" · ")}/>
  {!lines.length?<StateMessage kind="unavailable" message={t.noPanel}/>
  :!uuid.test(specimen)?<StateMessage kind="unavailable" message={t.noReceived} action={<TaskLink screen="M11-S04" context={{order:orderId}} icon={PackageCheck}>{t.doReceive}</TaskLink>}/>
  :<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   <RequiredNote lang={lang}/>
   {received.length>1&&<FormSection legend={t.specimen}><Field label={t.specimen} lang={lang} required><select id="le-spec" value={specimen} onChange={e=>{setSpecimen(e.target.value);setDrafts({});setErrors({});setMethod("");setAt(new Date().toISOString());}}>{received.map(x=><option key={s(x.specimenId)} value={s(x.specimenId)}>{s(x.accessionNo)+" · "+plainCode(s(x.specimenTypeCode),lang)}</option>)}</select></Field></FormSection>}
   <WorklistTable caption={t.results} columns={columns} rows={lines} rowKey={line=>line.key} clinical/>
   {lines.some(line=>line.current?.status==="VERIFIED")&&<p className={css.helper}>{t.verifiedLocked}</p>}
   <FormSection legend={t.measurement} columns={2}>
    <FacilityDateTimeInput id="le-at" label={t.observedAt} lang={lang} mode="iso" required value={at} onChange={setAt}/>
    <Field label={t.method} lang={lang}><input id="le-meth" value={method} maxLength={64} autoComplete="off" onChange={e=>setMethod(e.target.value)}/></Field>
     <Field label={t.analyzer} lang={lang} hint={chosenAnalyzer?.qcFailed===true?t.analyzerQcFailed:chosenAnalyzer?.status==="OUT_OF_SERVICE"?t.analyzerOut:undefined}>
      <select id="le-an" value={analyzerCode} onChange={e=>setAnalyzerCode(e.target.value)}>
       <option value="">{t.noAnalyzer}</option>
       {(analyzers??[]).map(x=><option key={s(x.analyzerId)} value={s(x.analyzerCode)}>{s(x.display)} · {s(x.analyzerCode)}{x.qcFailed===true?" — "+t.analyzerQcFailed:x.status==="OUT_OF_SERVICE"?" — "+t.analyzerOut:""}</option>)}
      </select>
     </Field>
   </FormSection>
   <FormError message={[errors.form,errors.at,Object.keys(errors).some(k=>k.includes("|"))?t.checkFields:""].filter(Boolean).join(" ")}/>
   <FormActions primary={t.submitResults} primaryClassName={css.primary} icon={<Send aria-hidden="true"/>} busy={busy}
    secondary={(order.status==="PROCESSED"||order.status==="VERIFIED")&&!selfEntered?<TaskLink screen="M11-S07" context={{order:orderId}} icon={ClipboardCheck}>{t.doVerify}</TaskLink>:undefined}/>
  </form>}
 </>;
}

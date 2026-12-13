"use client";
/**
 * Laboratory screens M11-S01 to M11-S09: request, collect the specimen, receive or reject it, bench worklist, enter results, verify and release,
 * acknowledge critical results, report and amendment. Every read and action goes through the /api/lab/proxy BFF, which answers
 * 503 module_not_authorized until the module is switched on and 503 cell_not_integrated until the laboratory service is connected; the page then
 * says so instead of looking connected. No clinical content is built in: tests, reference ranges, critical limits, rejection reasons and timers
 * come only from the hospital's laboratory settings, and a result that matches no range is shown as not checked, never as normal.
 */
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {useSearchParams} from "next/navigation";
import {announceQueueChanged} from "../../lib/billing-and-cashier/queue-events";
import Link from "next/link";
import {Check,CircleAlert,CircleCheck,ClipboardCheck,Eye,FileText,FlaskConical,PackageCheck,Phone,Plus,RotateCw,ScanBarcode,Send,Settings,TestTube,X} from "lucide-react";
import {CheckField,Field,FormActions,FormError,FormSection,RequiredNote,StateMessage,WorklistTable,useConfirmDialog} from "../dashboards/kit";
import {DetailPanel} from "../ui/DetailPanel";
import {uuidV4} from "../../lib/uuid";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile} from "../../lib/facility-profile";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {bff,reason,uuid} from "../../lib/clinical-bff";
import {takePatientHandoff} from "../encounters/patient-handoff";
import {PatientContextBar} from "../encounters/PatientContext";
import {useActivePatient} from "../../lib/patient-context/use-active-patient";
import {PatientLabTask} from "./LabPatientTask";
import {ExpectedResultWorklist} from "./ExpectedResultWorklist";
import {LabSettings} from "./LabSettings";
import {clearLabTask,takeLabTask,type LabTask} from "./lab-workflow";
import {LAB_TEXT,asCode,plainCode,type Lang} from "./lab-text";
import {LabContext,LabFlow,LabPatient,ListState,OrderList,PriorityBadge,StatusBadge,TaskLink,rows,s,useLab,useOrderTask,useOrders,usePatientLabel,useTestNames,when,words,type Lab,type LabIcon,type QueueTab,type Row} from "./lab-kit";
import {BenchWorklist,Collection,Entry,Receipt} from "./LabSpecimenSteps";
import {Critical,ReportScreen,Verification} from "./LabResultSteps";
import {LabDrawnPage} from "./LabDrawnPages";
import {LAB_PAGE_TEXT,type LabPage} from "./lab-pages-text";
import {RecordLink} from "../record-detail/RecordDetail";
import {DETAIL_TEXT} from "../record-detail/record-detail-text";
import {recordPath} from "../record-detail/detail-routes.mjs";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import css from "./lab-workspace.module.css";

export type Screen=LabTask;
type Blocked=""|"off"|"setup"|"signin"|"denied";
type Notice={kind:"saved"|"problem";text:string}|null;
const PRIORITIES=["ROUTINE","URGENT","ASAP","STAT"] as const;
/** The owner's laboratory drawing: which drawn page each screen is (its line under the title) and where it stands on the six-step flow. */
const DRAWN:Record<Screen,{sub:"samples"|"bench"|"results";step:number}>={
 "M11-S01":{sub:"samples",step:1},"M11-S02":{sub:"samples",step:0},"M11-S03":{sub:"samples",step:1},"M11-S04":{sub:"samples",step:2},
 "M11-S05":{sub:"bench",step:3},"M11-S06":{sub:"bench",step:3},"M11-S07":{sub:"results",step:4},"M11-S08":{sub:"results",step:4},"M11-S09":{sub:"results",step:5},
};

/** `view="settings"` mounts the laboratory settings on their own, for an administrator page.
 * `page` mounts one of the drawing's other laboratory pages (test catalog, quality control, equipment, reagents, reports, team, settings,
 * stock requests) in the same frame: same connection, refusal states and messages; no flow steps, as drawn. */
export function LabWorkbench({screen="M11-S01",view:given,page}:{screen?:Screen;view?:"settings";page?:LabPage}){
 // The menu opens the settings at ?view=settings (audit W5-10); the page itself has no Settings button, so it never repeats the sidebar.
 const address=useSearchParams();
 const view:"settings"|undefined=given??(address?.get("view")==="settings"?"settings":undefined);
 useFacilityProfile();
 const [lang,setLang]=useShellLanguage();const t=LAB_TEXT[lang];
 const [notice,setNotice]=useState<Notice>(null),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState<Blocked>("");
 const [settings,setSettings]=useState(view==="settings");
 const pending=useRef(false);
 const {ask,dialog}=useConfirmDialog(lang);
 useEffect(()=>{setNotice(null);setSettings(view==="settings");},[screen,view]);
 const refuse=useCallback((status:number,error:string)=>{
  if(error==="module_not_authorized"){setBlocked("off");return true;}
  if(error==="cell_not_integrated"){setBlocked("setup");return true;}
  if(status===401){clearLabTask();setBlocked("signin");return true;}
  if(status===403&&error==="permission_denied"){clearLabTask();setBlocked("denied");return true;}
  return false;
 },[]);
 const get=useCallback(async<X,>(route:string,optional=false):Promise<X|null>=>{
  const r=await bff<X>("lab","GET",route);
  if(r.ok)return r.data;
  if(!(optional&&r.status===403))refuse(r.status,r.error);
  return null;
 },[refuse]);
 // One command id per user intent (route + body): a retry after a lost answer reuses it, so the service cannot act twice. A definite answer frees it.
 const commands=useRef<Record<string,string>>({});
 const post=useCallback(async(route:string,body:Record<string,unknown>={}):Promise<boolean>=>{
  if(pending.current)return false;
  pending.current=true;setBusy(true);setNotice(null);
  const intent=route+" "+JSON.stringify(body),commandId=commands.current[intent]??=uuidV4();
  try{
   const r=await bff<unknown>("lab","POST",route,{body:{commandId,...body},idempotencyKey:commandId});
   if(r.ok||(r.status>0&&r.status<500))delete commands.current[intent];
   if(r.ok){setNotice({kind:"saved",text:t.saved});return true;}
   if(!refuse(r.status,r.error))setNotice({kind:"problem",text:t.notSaved+" "+(t.errors[r.error]??serverMessage(r.error,lang))});
   return false;
  }finally{pending.current=false;setBusy(false);}
 },[refuse,t,lang]);
 // While an action is being saved, leaving the page is held back so the answer is not lost.
 useEffect(()=>{
  const hold=(event:MouseEvent)=>{if(pending.current&&(event.target as Element)?.closest?.("a[href]")){event.preventDefault();event.stopPropagation();}};
  const unload=(event:BeforeUnloadEvent)=>{if(pending.current){event.preventDefault();event.returnValue="";}};
  document.addEventListener("click",hold,true);window.addEventListener("beforeunload",unload);
  return()=>{document.removeEventListener("click",hold,true);window.removeEventListener("beforeunload",unload);};
 },[]);
 const openSettings=useCallback(()=>{setNotice(null);setSettings(true);},[]);
 const lab=useMemo<Lab>(()=>({lang,t,busy,get,post,confirm:ask,openSettings}),[lang,t,busy,get,post,ask,openSettings]);
 const onOrders=!page&&screen==="M11-S01";
 // The drawn Results page stands on the "Validate" step of the six-step flow, like the verification screen; the other drawn pages show no flow.
 // On Samples (M11-S01) and Worklist (M11-S05) the drawing puts the flow under the chip row, so those lists show it there.
 const flowStep=settings?null:page==="results"?DRAWN["M11-S07"].step:page||screen==="M11-S01"||screen==="M11-S05"?null:DRAWN[screen].step;
 return <LabContext.Provider value={lab}>
  <section className={css.root} lang={lang} data-testid={"lab-"+(page??screen)} data-real-screen-id={page?undefined:screen} data-lab-page={page}>
   <header className={css.head}><div className={css.drawnHead}><h1>{page?LAB_PAGE_TEXT[lang].title[page]:settings?t.settingsTitle:t.names[screen]}</h1><p className={css.drawnSub}>{page?LAB_PAGE_TEXT[lang].sub[page]:t.drawnSub[settings?"settings":DRAWN[screen].sub]}</p></div>
    <div className={css.headActions}>
     <OutsideShell><label className={css.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Lang)}><option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell>
    </div>
   </header>
   {!page&&!settings&&screen==="M11-S08"&&<p className={css.drawnWarn} role="note"><Phone aria-hidden="true"/><span>{t.criticalTell}</span></p>}
   {flowStep!==null&&<ol className={css.drawnSteps} aria-label={t.flowLabel}>{t.flowSteps.map((name,i)=>{const step=flowStep;
    return <li key={name} data-state={i<step?"done":i===step?"now":undefined} aria-current={i===step?"step":undefined}>{name}{i<step&&<span className="visually-hidden"> ({t.flowDone})</span>}</li>;})}</ol>}
   <div className={css.messages} aria-live="polite">{notice&&<p className={css.message} data-kind={notice.kind} role="status">{notice.kind==="saved"?<CircleCheck aria-hidden="true"/>:<CircleAlert aria-hidden="true"/>}{notice.text}</p>}</div>
   {blocked&&<div role="alert"><StateMessage kind={blocked==="signin"?"login":blocked==="denied"?"denied":"unavailable"} title={t.blocked[blocked][0]} message={t.blocked[blocked][1]}
    action={<button type="button" className={css.secondary} onClick={()=>{setBlocked("");setNotice(null);}}><RotateCw aria-hidden="true"/>{t.retry}</button>}/></div>}
   {!blocked&&<fieldset className={css.work} disabled={busy} aria-busy={busy}>
    {page?<LabDrawnPage page={page}/>:settings?<LabSettings lang={lang} get={get} post={post} busy={busy} confirm={ask}/>:<>
     {onOrders&&<><Orders/><ExpectedResultWorklist lang={lang}/></>}
     {screen==="M11-S02"&&<Request/>}
     {screen==="M11-S03"&&<Collection/>}
     {screen==="M11-S04"&&<Receipt/>}
     {screen==="M11-S05"&&<BenchWorklist/>}
     {screen==="M11-S06"&&<Entry/>}
     {screen==="M11-S07"&&<Verification/>}
     {screen==="M11-S08"&&<Critical/>}
     {screen==="M11-S09"&&<ReportScreen/>}
    </>}
   </fieldset>}
  </section>
  {dialog}
 </LabContext.Provider>;
}

/** The one next step of an order, by where it stands. */
const NEXT_STEP:Record<string,{screen:LabTask;label:"doCollect"|"doReceive"|"doEnter"|"doVerify"|"doReport";icon:LabIcon}>={
 ACCEPTED:{screen:"M11-S03",label:"doCollect",icon:TestTube},RECOLLECT_REQUIRED:{screen:"M11-S03",label:"doCollect",icon:TestTube},
 COLLECTED:{screen:"M11-S04",label:"doReceive",icon:PackageCheck},RECEIVED:{screen:"M11-S06",label:"doEnter",icon:FlaskConical},
 PROCESSED:{screen:"M11-S07",label:"doVerify",icon:ClipboardCheck},VERIFIED:{screen:"M11-S09",label:"doReport",icon:FileText},
};
/** True when the hospital has no active reference range or no active critical limit. Unknown (unread) is not reported as missing. */
function useRangesMissing(){
 const {get}=useLab();
 const [missing,setMissing]=useState(false);
 useEffect(()=>{
  let live=true;
  void Promise.all(["REFERENCE_INTERVAL","CRITICAL_LIMIT"].map(kind=>get<{versions:Row[]}>("config/"+kind,true))).then(found=>{
   if(live)setMissing(found.every(Boolean)&&found.some(r=>!rows(r?.versions).some(v=>v.status==="ACTIVE")));
  });
  return()=>{live=false;};
 },[get]);
 return missing;
}
function Orders(){
 const {t,lang,post,busy,openSettings}=useLab();
 const orders=useOrders();
 const rangesMissing=useRangesMissing();
 const [onlyPatient,setOnlyPatient]=useState(""),[openId,setOpenId]=useState("");
 const onlyName=usePatientLabel(onlyPatient);
 // Owner request 2026-12-09: clicking a patient opens that patient's laboratory page here, on the order's next step (call, collect, receive,
 // results, verify), with no search. The M11-S01 hand-over stays with the details panel below, so this task does not take it.
 const work=useOrderTask("M11-S01",true,false);
 // A patient handed over from the chart narrows the list to that patient; the reference is taken out of the address at once.
 useEffect(()=>{
  const params=new URLSearchParams(window.location.search);
  const fromAddress=(params.get("patientId")??"").trim().toLowerCase();
  if(params.has("patientId")){
   params.delete("patientId");
   const rest=params.toString();
   window.history.replaceState(window.history.state,"",window.location.pathname+(rest?"?"+rest:"")+window.location.hash);
  }
  const patient=uuid.test(fromAddress)?fromAddress:takePatientHandoff()??"";
  if(patient)setOnlyPatient(patient);
  const handed=takeLabTask("M11-S01");
  if(handed)setOpenId(handed.order);
 },[]);
 const tabs:QueueTab[]=[
  // The drawn Samples chips: All (everything before the bench), New requests, To collect, To receive, Received; then the app's own steps.
  {key:"all",label:t.tabs.all,statuses:["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED","COLLECTED"]},
  {key:"requested",label:t.tabs.requested,statuses:["REQUESTED"]},
  {key:"toCollect",label:t.tabs.toCollect,statuses:["ACCEPTED","RECOLLECT_REQUIRED"]},
  {key:"inTransit",label:t.tabs.inTransit,statuses:["COLLECTED"]},
  {key:"received",label:t.tabs.received,statuses:["RECEIVED","PROCESSED","VERIFIED"]},
  {key:"entered",label:t.tabs.entered,statuses:["PROCESSED"]},
  {key:"verified",label:t.tabs.verified,statuses:["VERIFIED"]},
  {key:"cancelled",label:t.tabs.cancelled,statuses:["CANCELLED"]},
 ];
 const accept=async(order:Row)=>{if(await post("orders/"+s(order.orderId)+"/accept",{...(Number.isSafeInteger(order.version)?{expectedVersion:order.version as number}:{})}))void orders.load();};
 const action=(order:Row)=>{
  const id=s(order.orderId),next=NEXT_STEP[s(order.status)];
  return <>
   {order.status==="REQUESTED"&&<button type="button" className={css.secondary} disabled={busy} onClick={()=>void accept(order)}><Check aria-hidden="true"/>{t.accept}</button>}
   {next&&<TaskLink open screen={next.screen} context={{order:id}} icon={next.icon}>{t[next.label]}</TaskLink>}
   <button type="button" className={css.quiet} aria-haspopup="dialog" onClick={()=>setOpenId(id)}><Eye aria-hidden="true"/>{t.details}</button>
   <RecordLink href={recordPath("labOrder",id)} label={DETAIL_TEXT[lang].openRecord}/>
  </>;
 };
 return <>
  {rangesMissing&&<div className={css.notice} role="note"><p>{t.rangesMissing}</p><button type="button" className={css.secondary} onClick={openSettings}><Settings aria-hidden="true"/>{t.settingsTitle}</button></div>}
  {onlyPatient&&<div className={css.notice} role="status"><p>{t.onlyPatient} {onlyName}</p><button type="button" className={css.secondary} onClick={()=>setOnlyPatient("")}><X aria-hidden="true"/>{t.allPatients}</button></div>}
  {work.orderId?<PatientLabTask task={work} done={()=>void orders.load()}/>:<>
   {/* The drawn Samples toolbar. Register sample opens the existing laboratory request (a walk-in or paper request); Scan keeps its drawn
       place but has no read by specimen number yet, so it cannot be pressed and says so. */}
   <OrderList id="lab-orders" tools={<>
    <button type="button" className={css.secondary} disabled title={t.bar.scanNotBuilt}><ScanBarcode aria-hidden="true"/>{t.bar.scan}</button>
    <Link className={css.primary} href={screenPath("M11-S02")}><Plus aria-hidden="true"/>{t.bar.register}</Link></>} after={<LabFlow step={DRAWN["M11-S01"].step}/>} tabs={tabs} orders={orders} only={onlyPatient||undefined} action={action} onOpen={order=>{setOpenId("");void work.open(s(order.orderId));}}/>
   {/* The order details open over the list, at the top of the screen, never below a long list (owner rule 2026-12-09). */}
   <DetailPanel open={!!openId} onClose={()=>setOpenId("")} title={t.orderDetails} closeLabel={t.closeDetails}>
    {openId&&<OrderDetails key={openId} orderId={openId} close={()=>setOpenId("")} changed={()=>void orders.load()}/>}
   </DetailPanel>
  </>}
 </>;
}
function OrderDetails({orderId,close,changed}:{orderId:string;close:()=>void;changed:()=>void}){
 const {t,lang,get,post,busy,confirm}=useLab();
 const testNames=useTestNames();
 const [order,setOrder]=useState<Row|null>(null),[failed,setFailed]=useState(false),[why,setWhy]=useState(""),[error,setError]=useState("");
 const load=useCallback(async()=>{
  const found=await get<Row>("orders/"+orderId);
  if(found&&s(found.orderId)===orderId){setOrder(found);setFailed(false);}else setFailed(true);
 },[get,orderId]);
 useEffect(()=>{void load();},[load]);
 const patient=usePatientLabel(order?.patientId);
 const cancel=async()=>{
  const code=asCode(why);
  if(!reason.test(code)){setError(t.needReason);return;}
  setError("");
  if(!order||!await confirm({title:t.cancelOrder,message:`${patient} · ${testNames(order.tests)} · ${why.trim()}`,confirmLabel:t.cancelConfirm,cancelLabel:t.keepOrder,tone:"danger"}))return;
  if(await post("orders/"+orderId+"/cancel",{reasonCode:code,...(Number.isSafeInteger(order.version)?{expectedVersion:order.version as number}:{})})){changed();close();}
 };
 const specimens=rows(order?.specimens);
 return <>
  {!order?<ListState failed={failed} reload={()=>void load()}/>:<>
   <LabPatient patientId={order.patientId} detail={testNames(order.tests)} place={stateLabel(order.priority,lang)}/>
   <dl className={css.facts}>
    <div><dt>{t.status}</dt><dd><StatusBadge code={order.status}/></dd></div>
    <div><dt>{t.priority}</dt><dd><PriorityBadge code={order.priority}/></dd></div>
    <div><dt>{t.requested}</dt><dd>{when(order.requestedAt)}</dd></div>
    {s(order.indication)&&<div><dt>{t.indication}</dt><dd>{s(order.indication)}</dd></div>}
    {s(order.collectionConstraints)&&<div><dt>{t.constraints}</dt><dd>{s(order.collectionConstraints)}</dd></div>}
   </dl>
   {specimens.length?<WorklistTable caption={t.specimens} rows={specimens} rowKey={x=>s(x.specimenId)} clinical columns={[
     {key:"accession",label:t.accession,render:x=><span className={css.accession}>{s(x.accessionNo)}</span>},
     {key:"type",label:t.specimenType,render:x=>plainCode(s(x.specimenTypeCode),lang)||"—"},
     {key:"status",label:t.status,render:x=><StatusBadge code={x.status}/>}]}/>
    :<StateMessage kind="empty" message={t.noSpecimens}/>}
   {["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED","COLLECTED"].includes(s(order.status))&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void cancel();}}>
    <FormSection legend={t.cancelOrder}>
     <Field label={t.cancelReason} lang={lang} required hint={t.reasonHint} error={error}><input value={why} maxLength={64} autoComplete="off" onChange={e=>setWhy(e.target.value)}/></Field>
     <div className="form-actions"><button type="submit" className={css.danger} disabled={busy}><X aria-hidden="true"/>{t.cancelOrder}</button></div>
    </FormSection>
   </form>}
  </>}
 </>;
}

function Request(){
 const {t,lang,get,post,busy,confirm}=useLab();
 const blank={priority:"ROUTINE",tests:[] as string[],indication:"",constraints:""};
 // The patient and visit come with the user from the chart or the visit through the shared patient context (memory only, never the address);
 // the picker shows only when the page was opened without a patient, or after "Change patient".
 const active=useActivePatient();
 const [form,setF]=useState(blank),[errors,setErrors]=useState<{patient?:string;encounter?:string;tests?:string}>({}),[testQuery,setTestQuery]=useState("");
 const f={...form,patient:active.patient,encounter:active.encounter};
 const [catalog,setCatalog]=useState<Row[]|null>(null),[catalogFailed,setCatalogFailed]=useState(false);
 const loadCatalog=useCallback(async()=>{
  const r=await get<{versions:Row[]}>("config/TEST");
  if(r){setCatalog(rows(r.versions).filter(v=>v.status==="ACTIVE"&&words(v.requiredAnalytes).length>0));setCatalogFailed(false);}else setCatalogFailed(true);
 },[get]);
 useEffect(()=>{void loadCatalog();},[loadCatalog]);
 const patient=usePatientLabel(f.patient);
 const name=(c:Row)=>s(c.display)||plainCode(s(c.testCode),lang);
 const needle=testQuery.trim().toLowerCase();
 const shown=(catalog??[]).filter(c=>!needle||(name(c)+" "+plainCode(s(c.specimenTypeCode),lang)).toLowerCase().includes(needle));
 const submit=async()=>{
  const found={patient:uuid.test(f.patient)?undefined:t.needPatient,encounter:uuid.test(f.encounter)?undefined:t.needEncounter,tests:f.tests.length?undefined:t.needTest};
  setErrors(found);
  if(found.patient||found.encounter||found.tests)return;
  const chosen=(catalog??[]).filter(c=>f.tests.includes(s(c.testCode))).map(name).join(", ");
  if(!await confirm({title:t.send,message:`${t.sendConfirm} ${patient} · ${chosen} · ${stateLabel(f.priority,lang)}`,confirmLabel:t.send,tone:"primary"}))return;
  if(await post("orders",{patientId:f.patient.toLowerCase(),encounterId:f.encounter.toLowerCase(),priority:f.priority,tests:f.tests,...(f.indication.trim()?{indication:f.indication.trim()}:{}),...(f.constraints.trim()?{collectionConstraints:f.constraints.trim()}:{})})){setF(blank);setTestQuery("");announceQueueChanged();}
 };
 const summary=[errors.patient,errors.encounter,errors.tests].filter(Boolean).join(" ");
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
  <RequiredNote lang={lang}/>
  {active.seeded&&<PatientContextBar idPrefix="lr" lang={lang} patient={f.patient} encounter={f.encounter} disabled={busy} onChange={next=>{active.setVisit(next);setErrors({});}}/>}
  <p className={css.helper}>{t.requester}</p>
  <FormSection legend={t.testsWanted+" *"} columns={2}>
   {!catalog?<ListState failed={catalogFailed} reload={()=>void loadCatalog()}/>:!catalog.length?<StateMessage kind="empty" message={t.noCatalogue}/>:<>
    <Field label={t.filterTests} lang={lang} hint={t.filterTestsHint} wide><input id="lr-search" type="search" value={testQuery} autoComplete="off" spellCheck={false} onChange={e=>setTestQuery(e.target.value)}/></Field>
    {!shown.length&&<StateMessage kind="empty" message={t.noMatch}/>}
    {shown.map(c=>{const code=s(c.testCode);return <CheckField key={s(c.configId)} lang={lang} label={name(c)+(s(c.specimenTypeCode)?" · "+plainCode(s(c.specimenTypeCode),lang):"")} checked={f.tests.includes(code)} onChange={on=>setF(x=>({...x,tests:on?[...x.tests,code]:x.tests.filter(y=>y!==code)}))}/>;})}
   </>}
  </FormSection>
  <FormSection legend={t.requestDetails} columns={2}>
   <Field label={t.priority} lang={lang} required><select id="lr-pri" value={f.priority} onChange={e=>setF(x=>({...x,priority:e.target.value}))}>{PRIORITIES.map(x=><option key={x} value={x}>{stateLabel(x,lang)}</option>)}</select></Field>
   <Field label={t.indicationOptional} lang={lang}><input id="lr-ind" maxLength={300} value={f.indication} onChange={e=>setF(x=>({...x,indication:e.target.value}))}/></Field>
   <Field label={t.constraintsOptional} lang={lang}><input id="lr-con" maxLength={300} value={f.constraints} onChange={e=>setF(x=>({...x,constraints:e.target.value}))}/></Field>
  </FormSection>
  <FormError message={summary}/>
  <FormActions primary={t.send} primaryClassName={css.primary} icon={<Send aria-hidden="true"/>} busy={busy} disabled={!catalog?.length}/>
 </form>;
}

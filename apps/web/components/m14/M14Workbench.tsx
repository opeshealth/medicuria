"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {OperativeSummary} from "../signing/OperativeSummary";
import {RefusalState} from "../app-shell/RefusalState";
import workstationCatalog from "../../lib/app-shell/catalog.json";
import {useCallback,useEffect,useRef,useState} from "react";
import {Ban,CalendarCheck,CalendarPlus,Check,CheckCheck,ClipboardCheck,FolderOpen,Play,RefreshCw,Send,ShieldAlert,ShieldCheck,X} from "lucide-react";
import type {FormEvent,ReactNode} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {STRINGS,SBAR,LATERALITY,PRIORITY,STATES,activeOf,configLabel,errorKind,errorText,itemsForPhase,missingConfig,pendingItems,toInstant,validBookingInput}
 from "../../lib/m14/m14";
import type {CaseRow,ConfigRow,Details,Locale,Row,ScreenId} from "../../lib/m14/m14";

/**
 * M14 surgery workbench for screens M14-S01..S06. Built at the product owner's direction (source unknown, Issue #71; awaiting independent review).
 * Every call is a same-origin request through the operations proxy; the server decides authorisation and every clinical gate and the UI
 * only shows what the server returns. Nothing clinical is pre-filled: checklist items, fields, criteria, rooms, destinations and procedures
 * come from approved facility configuration, and a screen whose configuration is missing is disabled with an explicit message.
 */
type Phase="loading"|"ready"|"forbidden"|"unauth"|"unavailable";
type Confirm={title:string;body:string;run:()=>Promise<void>};
const base="/api/operations/proxy/M14/";
const surgeryModule=workstationCatalog.groups.flatMap(group=>group.modules).find(module=>module.id==="M14")!;
function csrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.slice("__Host-synq_ops_csrf=".length)):"";
}
async function call<T>(path:string,body?:unknown):Promise<T>{
 const res=await fetch(base+path,{method:body===undefined?"GET":"POST",credentials:"same-origin",cache:"no-store",
  headers:{Accept:"application/json",...(body===undefined?{}:{"Content-Type":"application/json","x-synq-ops-csrf":csrf()})},
  ...(body===undefined?{}:{body:JSON.stringify(body)})});
 let value:unknown=null;
 try{value=await res.json();}catch{/* handled below */}
 if(!res.ok){
  const code=value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"operations_unavailable";
  throw Object.assign(new Error(code),{status:res.status});
 }
 return value as T;
}
function Field({label,children}:{label:string;children:ReactNode}){return <label className={styles.opsField}><span>{label}</span>{children}</label>;}
function Table({head,rows,empty}:{head:string[];rows:ReactNode[][];empty:string}){
 if(rows.length===0)return <p>{empty}</p>;
 return <div className={styles.opsTableWrap} role="region" aria-label={head.filter(Boolean).join(", ")} tabIndex={0}>
  <table className={styles.opsTable}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}
const s=(v:unknown)=>v===null||v===undefined||v===""?"—":String(v);
const when=(v:unknown)=>typeof v==="string"&&!Number.isNaN(new Date(v).getTime())?showTime(v):"—";

export function M14Workbench({screen,locale:initial}:{screen:ScreenId;locale?:Locale}){
 useFacilityProfile();
 const [locale,setLocale]=useShellLanguage(initial);const t=STRINGS[locale];
 const [phase,setPhase]=useState<Phase>("loading");const [refusalCode,setRefusalCode]=useState("");
 const [config,setConfig]=useState<ConfigRow[]>([]);
 const [status,setStatus]=useState<Record<string,number>|null>(null);
 const [cases,setCases]=useState<CaseRow[]>([]);
 const [filter,setFilter]=useState("");
 const [selected,setSelected]=useState("");
 const [details,setDetails]=useState<Details|null>(null);
 const [notice,setNotice]=useState<{kind:"ok"|"error";text:string}|null>(null);
 const [confirm,setConfirm]=useState<Confirm|null>(null);
 const [busy,setBusy]=useState(false);
 // M14-S06 only. receiverOnly: the account may acknowledge handovers but has no access to the theatre record.
 const [incoming,setIncoming]=useState<Row[]>([]);
 const [receivers,setReceivers]=useState<Row[]>([]);
 const [receiverOnly,setReceiverOnly]=useState(false);
 const confirmRef=useRef<HTMLButtonElement>(null);

 const fail=useCallback((e:unknown)=>{
  const k=errorKind(e);
  if(k==="forbidden")setNotice({kind:"error",text:t.forbidden});
  else if(k==="unauthenticated")setPhase("unauth");
  else setNotice({kind:"error",text:e instanceof Error&&e.message!=="operations_unavailable"?errorText(e.message,locale):t.unavailable});
 },[locale,t]);
 const loadAll=useCallback(async()=>{
  setPhase("loading");
  const optional=(path:string)=>call<Row[]>(path).catch((e:unknown)=>{if(errorKind(e)==="forbidden")return null;throw e;});
  let mine:Row[]|null=null;
  try{
   if(screen==="M14-S06"){
    const [inbox,staff]=await Promise.all([optional("handovers/incoming"),optional("handovers/receivers")]);
    mine=inbox;setIncoming(inbox??[]);setReceivers(staff??[]);
   }
   const [c,st,list]=await Promise.all([call<ConfigRow[]>("config"),call<Record<string,number>>("config/status"),
    call<CaseRow[]>("cases?limit=100"+(filter?"&state="+filter:""))]);
   setConfig(c);setStatus(st);setCases(list);setReceiverOnly(false);setPhase("ready");
  }catch(e){const k=errorKind(e);
   if(k==="forbidden"&&mine){setReceiverOnly(true);setPhase("ready");return;}
   setRefusalCode(e instanceof Error?e.message:"");setPhase(k==="forbidden"?"forbidden":k==="unauthenticated"?"unauth":"unavailable");}
 },[filter,screen]);
 const loadDetails=useCallback(async(id:string)=>{
  if(!id){setDetails(null);return;}
  try{setDetails(await call<Details>("cases/"+id));}catch(e){setDetails(null);fail(e);}
 },[fail]);
 useEffect(()=>{loadAll();},[loadAll]);
 useEffect(()=>{loadDetails(selected);},[selected,loadDetails]);
 useEffect(()=>{if(confirm)confirmRef.current?.focus();},[confirm]);

 const caseRow=details?details.case as unknown as CaseRow:null;
 const missing=receiverOnly?[]:missingConfig(screen,status);
 const disabled=busy||missing.length>0;
 const act=async(path:string,body:Record<string,unknown>,after?:()=>void)=>{
  setBusy(true);setNotice(null);
  try{
   await call(path,{...body,commandId:crypto.randomUUID()});
   setNotice({kind:"ok",text:t.done});after?.();
   await loadAll();await loadDetails(selected);
  }catch(e){fail(e);}finally{setBusy(false);setConfirm(null);}
 };
 const form=(handler:(f:FormData,reset:()=>void)=>void)=>(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const el=e.currentTarget;handler(new FormData(el),()=>el.reset());
 };
 const ask=(title:string,body:string,run:()=>Promise<void>)=>setConfirm({title,body,run});
 const V=caseRow?Number(caseRow.version):0;

 const caseSelect=(states?:string[])=><Field label={t.selectCase}>
  <select value={selected} onChange={e=>setSelected(e.target.value)} required>
   <option value="">{t.select}</option>
   {cases.filter(c=>!states||states.includes(c.state)).map(c=><option key={c.caseId} value={c.caseId}>
    {c.procedureCode} · {c.patientRef} · {stateLabel(c.state,locale)} · {c.scheduledStart?when(c.scheduledStart):"—"}</option>)}
  </select></Field>;
 // checklist block for one phase: items come ONLY from approved configuration
 const checklist=(ph:"SIGN_IN"|"TIME_OUT"|"SIGN_OUT")=>{
  if(!details)return null;
  const all=itemsForPhase(config,ph),todo=pendingItems(config,details.checklist,ph);
  const st=details.phaseStatus[ph];
  return <section aria-labelledby={"ph-"+ph}>
   <h5 id={"ph-"+ph}>{t["phase"+ph]} — {t.phaseStatus}: {t["status"+st]||st}</h5>
   {all.length===0&&<p role="alert">{t.statusNOT_CONFIGURED}</p>}
   <Table empty={t.none} head={[t.item,t.result,t.note,""]} rows={details.checklist.filter(r=>r.phase===ph).map(r=>[s(r.itemCode),s(r.result),s(r.note),when(r.recordedAt)])}/>
   {todo.length>0&&<form onSubmit={form((f,reset)=>act("cases/"+selected+"/checklist",{phase:ph,itemCode:f.get("item"),result:f.get("result"),note:f.get("note")||undefined},reset))}>
    <Field label={t.item}><select name="item" required>{todo.map(c=><option key={c.code} value={c.code}>{configLabel(c,locale)}</option>)}</select></Field>
    <Field label={t.result}><select name="result"><option value="CONFIRMED">{t.confirmed}</option><option value="NOT_APPLICABLE">{t.notApplicable}</option></select></Field>
    <Field label={t.note}><input name="note" type="text" maxLength={500} autoComplete="off"/></Field>
    <button className={"button "+styles.opsPrimary} type="submit" disabled={disabled}><Check aria-hidden="true"/>{t.record}</button></form>}
  </section>;
 };

 const workstationTitle=surgeryModule.screens.find(task=>task.id===screen)?.[locale]??surgeryModule[locale];
 const heading=<h1 id="m14-h" data-screen-id={screen}>{workstationTitle}</h1>;
 const stateFrame=(children:ReactNode)=><section className={styles.opsPanel} lang={locale} aria-labelledby="m14-h" data-real-screen-id={screen} data-workstation-state={phase}>{heading}{children}</section>;
 if(phase==="loading")return stateFrame(<p role="status">{t.loading}</p>);
 if(phase==="forbidden")return stateFrame(<div role="alert"><RefusalState kind="role"/></div>);
 if(phase==="unauth")return stateFrame(<div role="alert"><RefusalState kind="signin"/></div>);
 if(phase==="unavailable")return stateFrame(<div><div role="alert"><RefusalState code={refusalCode}/></div><button className="button" type="button" onClick={loadAll}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>);

 const procs=activeOf(config,"PROCEDURE"),rooms=activeOf(config,"ROOM");
 const proofs=(details?.consentProofs||[]).filter(p=>!p.revokedAt&&new Date(String(p.validFrom)).getTime()<=Date.now()&&Date.now()<new Date(String(p.validUntil)).getTime());
 const approvedConsentExc=(details?.exceptions||[]).filter(x=>x.scope==="CONSENT"&&x.approvedBy);

 return <section className={styles.opsPanel} lang={locale} aria-labelledby="m14-h" data-real-screen-id={screen} data-workstation-state={phase}>
  <div className={styles.opsHeader}>{heading}
   <label className={styles.opsField}><span>{t.lang}</span>
    <select value={locale} onChange={e=>setLocale(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label>
   <button className="button" type="button" onClick={loadAll}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  <p className={styles.caption}>{t.banner}</p>
  {missing.length>0&&<div role="alert" className={styles.opsAlert}><p>{t.notConfigured}</p><ul>{missing.map(m=><li key={m}>{m.replace("CHECKLIST_","CHECKLIST ")}</li>)}</ul></div>}
  <div role="status" aria-live="polite">{notice&&<p className={notice.kind==="error"?styles.opsAlert:styles.caption}>{notice.text}</p>}</div>

  {screen==="M14-S02"&&<form onSubmit={form((f,reset)=>{
    const input={patientRef:String(f.get("patientRef")||""),procedureCode:String(f.get("procedureCode")||""),laterality:String(f.get("laterality")||""),surgeonId:String(f.get("surgeonId")||""),priority:String(f.get("priority")||"")};
    if(!validBookingInput(input)){setNotice({kind:"error",text:errorText("invalid_booking",locale)});return;}
    act("cases",{...input,resourceNeeds:f.get("resourceNeeds")||undefined},reset);})}>
   <Field label={t.patientRef}><input name="patientRef" type="text" required maxLength={160} autoComplete="off"/></Field>
   <Field label={t.procedure}><select name="procedureCode" required><option value="">{t.select}</option>{procs.map(c=><option key={c.code} value={c.code}>{configLabel(c,locale)}</option>)}</select></Field>
   <Field label={t.laterality}><select name="laterality" required>{LATERALITY.map(l=><option key={l} value={l}>{l}</option>)}</select></Field>
   <Field label={t.surgeon}><input name="surgeonId" type="text" required pattern="[0-9a-fA-F\-]{36}" autoComplete="off"/></Field>
   <Field label={t.priority}><select name="priority">{PRIORITY.map(p=><option key={p} value={p}>{p}</option>)}</select></Field>
   <Field label={t.resources}><textarea name="resourceNeeds" maxLength={2000} rows={3}/></Field>
   <button className={"button "+styles.opsPrimary} type="submit" disabled={disabled}><CalendarPlus aria-hidden="true"/>{t.submitBooking}</button></form>}

  {screen==="M14-S01"&&<>
   <Field label={t.state}><select value={filter} onChange={e=>setFilter(e.target.value)}><option value="">—</option>{STATES.map(x=><option key={x} value={x}>{x}</option>)}</select></Field>
   {cases.length===0?<p>{t.noCases}</p>:<Table empty={t.none} head={[t.procedure,t.patientRef,t.laterality,t.room,t.start,t.priority,t.state,t.phaseSIGN_IN,""]}
    rows={cases.map(c=>[c.procedureCode,c.patientRef,c.laterality,s(c.roomCode),when(c.scheduledStart),c.priority,c.state,t["status"+c.signIn]||c.signIn,
     <button className="button" key={c.caseId} type="button" onClick={()=>setSelected(c.caseId)} aria-pressed={selected===c.caseId}><FolderOpen aria-hidden="true"/>{t.openCase}</button>])}/>}
   {caseRow&&details&&<section aria-label={t.case}>
    <h5>{t.case}: {s(caseRow.procedureCode)} · {stateLabel(caseRow.state,locale)} · v{V}</h5>
    {caseRow.state==="PROPOSED"&&<form onSubmit={form((f)=>{
      const a=toInstant(String(f.get("start")||"")),b=toInstant(String(f.get("end")||""));
      if(!a||!b||b<=a){setNotice({kind:"error",text:errorText("invalid_time",locale)});return;}
      act("cases/"+selected+"/schedule",{roomCode:f.get("room"),scheduledStart:a,scheduledEnd:b,expectedVersion:V});})}>
     <Field label={t.room}><select name="room" required><option value="">{t.select}</option>{rooms.map(c=><option key={c.code} value={c.code}>{configLabel(c,locale)}</option>)}</select></Field>
     <Field label={t.start}><input name="start" type="datetime-local" required/></Field>
     <Field label={t.end}><input name="end" type="datetime-local" required/></Field>
     <button className={"button "+styles.opsPrimary} type="submit" disabled={disabled}><CalendarCheck aria-hidden="true"/>{t.schedule}</button></form>}
    {["PROPOSED","BOOKED","PRE_OP_VERIFIED"].includes(String(caseRow.state))&&<form onSubmit={form((f,reset)=>{
      const reason=String(f.get("reason")||"").trim();if(!reason)return;
      ask(t.cancelTitle,t.cancelBody,()=>act("cases/"+selected+"/cancel",{reason,expectedVersion:V},reset));})}>
     <Field label={t.cancelReason}><input name="reason" type="text" required maxLength={500} autoComplete="off"/></Field>
     <button className="button" type="submit" disabled={busy}><Ban aria-hidden="true"/>{t.cancelCase}</button></form>}
    <h5>{t.audit}</h5>
    <Table empty={t.none} head={["Action",t.state,t.version,"By",""]} rows={details.audit.map(a=>[s(a.action),s(a.toState),s(a.version),s(a.actorId),when(a.occurredAt)])}/>
   </section>}
  </>}

  {screen==="M14-S03"&&<>
   {caseSelect(["BOOKED","PRE_OP_VERIFIED"])}
   {caseRow&&details&&<>
    <p>{t.laterality}: {stateLabel(caseRow.laterality,locale)} · {t.state}: {stateLabel(caseRow.state,locale)}</p>
    {caseRow.state==="BOOKED"&&<>
     {checklist("SIGN_IN")}
     <form onSubmit={form((f,reset)=>{
       const proof=String(f.get("proof")||""),exc=String(f.get("exc")||"");
       ask(t.readinessTitle,t.readinessBody,()=>act("cases/"+selected+"/readiness",{identityConfirmed:f.get("identity")==="on",confirmedLaterality:f.get("site"),
        ...(proof?{consentProofId:proof}:{}),...(exc?{consentExceptionId:exc}:{}),investigationsNote:f.get("inv")||undefined,equipmentNote:f.get("eq")||undefined,expectedVersion:V},reset));})}>
      <label className={styles.opsField}><span><input name="identity" type="checkbox" required/> {t.identity}</span></label>
      <Field label={t.confirmedSite}><select name="site">{LATERALITY.map(l=><option key={l} value={l}>{l}</option>)}</select></Field>
      {proofs.length===0&&<p role="status">{t.noProof}</p>}
      <Field label={t.consentProof}><select name="proof"><option value="">—</option>{proofs.map(p=><option key={String(p.proofId)} value={String(p.proofId)}>{s(p.externalRef)}</option>)}</select></Field>
      {approvedConsentExc.length>0&&<Field label={t.useException}><select name="exc"><option value="">—</option>{approvedConsentExc.map(x=><option key={String(x.exceptionId)} value={String(x.exceptionId)}>{s(x.reasonCode)}</option>)}</select></Field>}
      <Field label={t.investigations}><input name="inv" type="text" maxLength={1000} autoComplete="off"/></Field>
      <Field label={t.equipment}><input name="eq" type="text" maxLength={1000} autoComplete="off"/></Field>
      <button className={"button "+styles.opsPrimary} type="submit" disabled={disabled}><ClipboardCheck aria-hidden="true"/>{t.confirmReadiness}</button></form></>}
    {caseRow.priority==="EMERGENCY"&&["BOOKED","PRE_OP_VERIFIED"].includes(String(caseRow.state))&&<section aria-labelledby="m14-exc">
     <h5 id="m14-exc">{t.emergency}</h5>
     <Table empty={t.none} head={[t.exceptionScope,t.phase,t.reason,t.rationale,t.state,""]} rows={details.exceptions.map(x=>[s(x.scope),s(x.phase),s(x.reasonCode),s(x.rationale),x.approvedBy?t.exceptionApproved:t.exceptionPending,
      x.approvedBy?"":<button className="button" key={String(x.exceptionId)} type="button" disabled={busy} onClick={()=>act("cases/"+selected+"/exception-approvals",{exceptionId:String(x.exceptionId)})}><ShieldCheck aria-hidden="true"/>{t.approveException}</button>])}/>
     <form onSubmit={form((f,reset)=>act("cases/"+selected+"/exceptions",{scope:f.get("scope"),...(f.get("scope")==="CHECKLIST"?{phase:f.get("phase")}:{}),reasonCode:f.get("reason"),rationale:f.get("why")},reset))}>
      <Field label={t.exceptionScope}><select name="scope"><option value="CONSENT">{t.scopeCONSENT}</option><option value="CHECKLIST">{t.scopeCHECKLIST}</option></select></Field>
      <Field label={t.phase}><select name="phase"><option value="SIGN_IN">{t.phaseSIGN_IN}</option><option value="TIME_OUT">{t.phaseTIME_OUT}</option><option value="SIGN_OUT">{t.phaseSIGN_OUT}</option></select></Field>
      <Field label={t.reason}><select name="reason" required><option value="">{t.select}</option>{activeOf(config,"EMERGENCY_REASON").map(c=><option key={c.code} value={c.code}>{configLabel(c,locale)}</option>)}</select></Field>
      <Field label={t.rationale}><textarea name="why" required maxLength={1000} rows={2}/></Field>
      <button className={"button "+styles.opsPrimary} type="submit" disabled={busy}><ShieldAlert aria-hidden="true"/>{t.recordException}</button></form></section>}
    {caseRow.state==="PRE_OP_VERIFIED"&&<>
     {checklist("TIME_OUT")}
     <button className={"button "+styles.opsPrimary} type="button" disabled={disabled} onClick={()=>ask(t.startTitle,t.startBody,()=>act("cases/"+selected+"/start",{expectedVersion:V}))}><Play aria-hidden="true"/>{t.startProcedure}</button></>}
   </>}</>}

  {screen==="M14-S04"&&<>
   {caseSelect(["BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"])}
   {caseRow&&details&&<>
    <Table empty={t.none} head={[t.entryKind,t.field,t.value,t.observedAt,"By",t.correctionOf]} rows={details.anaesthesia.map(a=>[s(a.entryKind),s(a.fieldCode),s(a.value),when(a.observedAt),s(a.clinicianId),s(a.correctsEntryId)])}/>
    <form onSubmit={form((f,reset)=>{
      const at=toInstant(String(f.get("at")||""));if(!at){setNotice({kind:"error",text:errorText("invalid_time",locale)});return;}
      act("cases/"+selected+"/anaesthesia",{entryKind:f.get("kind"),fieldCode:f.get("field"),value:f.get("value"),observedAt:at,correctsEntryId:f.get("corr")||undefined},reset);})}>
     <Field label={t.entryKind}><select name="kind"><option value="ASSESSMENT">{t.ASSESSMENT}</option><option value="RECORD">{t.RECORD}</option></select></Field>
     <Field label={t.field}><select name="field" required><option value="">{t.select}</option>{activeOf(config,"MONITORING_FIELD").map(c=><option key={c.code} value={c.code}>{configLabel(c,locale)}</option>)}</select></Field>
     <Field label={t.value}><input name="value" type="text" required maxLength={500} autoComplete="off"/></Field>
     <Field label={t.observedAt}><input name="at" type="datetime-local" required/></Field>
     <Field label={t.correctionOf}><select name="corr"><option value="">—</option>{details.anaesthesia.map(a=><option key={String(a.entryId)} value={String(a.entryId)}>{s(a.fieldCode)} · {when(a.observedAt)}</option>)}</select></Field>
     <button className={"button "+styles.opsPrimary} type="submit" disabled={disabled}><Check aria-hidden="true"/>{t.recordAnaesthesia}</button></form></>}</>}

  {screen==="M14-S05"&&<>
   {caseSelect(["IN_PROCEDURE","RECOVERY","COMPLETED"])}
   {caseRow&&details&&<>
    <h5>{t.intraop}</h5>
    <Table empty={t.none} head={["Type",t.staffId,t.countItem,t.value,t.before,t.after,t.note,""]} rows={details.intraop.map(e=>[s(e.eventKind),s(e.staffId),s(e.itemCode),s(e.value),s(e.countBefore),s(e.countAfter),s(e.note),when(e.recordedAt)])}/>
    {caseRow.state==="IN_PROCEDURE"&&<>
     <form onSubmit={form((f,reset)=>{
       const k=String(f.get("kind"));
       const body:Record<string,unknown>={eventKind:k};
       if(k==="TEAM_MEMBER"){body.staffId=f.get("staff");body.value=f.get("value");}
       else if(k==="COUNT"){body.itemCode=f.get("item");body.countBefore=Number(f.get("before"));body.countAfter=Number(f.get("after"));body.note=f.get("note")||undefined;}
       else{body.value=f.get("value");body.note=f.get("note")||undefined;}
       act("cases/"+selected+"/intraop",body,reset);})}>
      <Field label="Type"><select name="kind"><option value="TEAM_MEMBER">{t.team}</option><option value="COUNT">{t.count}</option><option value="SPECIMEN">{t.specimen}</option><option value="EVENT">{t.event}</option></select></Field>
      <Field label={t.staffId}><input name="staff" type="text" pattern="[0-9a-fA-F\-]{36}" autoComplete="off"/></Field>
      <Field label={t.countItem}><select name="item"><option value="">—</option>{activeOf(config,"COUNT_ITEM").map(c=><option key={c.code} value={c.code}>{configLabel(c,locale)}</option>)}</select></Field>
      <Field label={t.before}><input name="before" type="number" min={0} step={1}/></Field>
      <Field label={t.after}><input name="after" type="number" min={0} step={1}/></Field>
      <Field label={t.value+" ("+t.role+" / "+t.label+" / "+t.description+")"}><input name="value" type="text" maxLength={500} autoComplete="off"/></Field>
      <Field label={t.note}><input name="note" type="text" maxLength={500} autoComplete="off"/></Field>
      <button className={"button "+styles.opsPrimary} type="submit" disabled={disabled}><Check aria-hidden="true"/>{t.recordEvent}</button></form>
     {checklist("SIGN_OUT")}
     <form onSubmit={form((f,reset)=>{
       const at=toInstant(String(f.get("at")||""));if(!at){setNotice({kind:"error",text:errorText("invalid_time",locale)});return;}
       ask(t.outcomeTitle,t.outcomeBody,()=>act("cases/"+selected+"/outcome",{completedAt:at,summary:f.get("summary"),expectedVersion:V},reset));})}>
      <h5>{t.outcome}</h5>
      <Field label={t.completedAt}><input name="at" type="datetime-local" required/></Field>
      <Field label={t.summary}><textarea name="summary" required maxLength={2000} rows={3}/></Field>
      <button className={"button "+styles.opsPrimary} type="submit" disabled={disabled}><ClipboardCheck aria-hidden="true"/>{t.recordOutcome}</button></form></>}
    {details.outcome&&<p>{t.outcome}: {when(details.outcome.completedAt)} — {s(details.outcome.summary)}</p>}
    {details.outcome&&<OperativeSummary key={selected} caseId={selected}/>}</>}</>}

  {screen==="M14-S06"&&incoming.length===0&&receiverOnly&&<p>{t.noIncoming}</p>}
  {screen==="M14-S06"&&incoming.length>0&&<section aria-labelledby="m14-in"><h5 id="m14-in">{t.incoming}</h5>
   {incoming.map(h=><form key={String(h.requestId)} onSubmit={form((f,reset)=>ask(t.acceptTitle,t.acceptBody,()=>act("cases/"+String(h.caseId)+"/handover/acknowledge",
     {requestId:h.requestId,identityConfirmed:f.get("identity")==="on",readBack:f.get("readBack"),expectedVersion:Number(h.version)},reset)))}>
    <p>{s(h.patientRef)} · {s(h.procedureCode)} · {stateLabel(h.laterality,locale)} · {s(h.destinationCode)} · {s(h.receiverName)} · {when(h.submittedAt)}</p>
    <dl>{SBAR.map(p=><div key={p}><dt>{t[p]}</dt><dd>{s(h[p])}</dd></div>)}</dl>
    <label className={styles.opsField}><span><input name="identity" type="checkbox" required/> {t.receiptIdentity}</span></label>
    <Field label={t.readBack}><textarea name="readBack" required maxLength={1000} rows={3}/></Field>
    <button className={"button "+styles.opsPrimary} type="submit" disabled={busy}><CheckCheck aria-hidden="true"/>{t.completeHandover}</button></form>)}</section>}
  {screen==="M14-S06"&&!receiverOnly&&<>
   {caseSelect(["RECOVERY","COMPLETED"])}
   {caseRow&&details&&<>
    <h5>{t.recovery}</h5>
    <Table empty={t.none} head={[t.criterion,t.result,t.observation,"By",""]} rows={details.recovery.map(r=>[s(r.criterionCode),r.met?t.met:t.notMet,s(r.observation),s(r.assessedBy),when(r.assessedAt)])}/>
    {caseRow.state==="RECOVERY"&&<>
     <form onSubmit={form((f,reset)=>act("cases/"+selected+"/recovery",{criterionCode:f.get("crit"),met:f.get("met")==="true",observation:f.get("obs")||undefined},reset))}>
      <Field label={t.criterion}><select name="crit" required><option value="">{t.select}</option>{activeOf(config,"RECOVERY_CRITERION").map(c=><option key={c.code} value={c.code}>{configLabel(c,locale)}</option>)}</select></Field>
      <Field label={t.result}><select name="met"><option value="true">{t.met}</option><option value="false">{t.notMet}</option></select></Field>
      <Field label={t.observation}><input name="obs" type="text" maxLength={500} autoComplete="off"/></Field>
      <button className={"button "+styles.opsPrimary} type="submit" disabled={disabled}><ClipboardCheck aria-hidden="true"/>{t.assess}</button></form>
     {details.canRequestHandover&&<form onSubmit={form((f,reset)=>ask(t.handoverTitle,t.handoverBody,()=>act("cases/"+selected+"/handover",
       {destinationCode:f.get("dest"),receiverName:f.get("receiver"),receiverId:f.get("rid"),...Object.fromEntries(SBAR.map(p=>[p,f.get(p)])),
        ...(details.handoverRequest?{previousRequestId:details.handoverRequest.requestId,reassignReason:f.get("reassign")}:{}),expectedVersion:V},reset)))}>
      <h5>{details.handoverRequest?t.reassign:t.handover}</h5>
      <Field label={t.destination}><select name="dest" required><option value="">{t.select}</option>{activeOf(config,"DESTINATION").map(c=><option key={c.code} value={c.code}>{configLabel(c,locale)}</option>)}</select></Field>
      <Field label={t.receiver}><input name="receiver" type="text" required maxLength={200} autoComplete="off"/></Field>
      {receivers.length===0&&<p role="alert">{t.noReceivers}</p>}
      <Field label={t.receiverId}><select name="rid" required><option value="">{t.select}</option>{receivers.map(r=><option key={String(r.receiverId)} value={String(r.receiverId)}>{s(r.receiverId)} ({t.shiftUntil} {when(r.shiftUntil)})</option>)}</select></Field>
      {SBAR.map(p=><Field key={p} label={t[p]}><textarea name={p} required maxLength={1000} rows={2}/></Field>)}
      {details.handoverRequest&&<Field label={t.reassignReason}><input name="reassign" type="text" required minLength={8} maxLength={500} autoComplete="off"/></Field>}
      <button className="button" type="submit" disabled={disabled||receivers.length===0}><Send aria-hidden="true"/>{details.handoverRequest?t.reassign:t.requestHandover}</button></form>}
     {details.handoverRequest&&<section><h5>{t.awaitingReceipt}</h5><p>{s(details.handoverRequest.destinationCode)} · {s(details.handoverRequest.receiverName)} · {when(details.handoverRequest.submittedAt)}</p>
      {details.handoverRequest.receiverOnShift!==true&&<p role="alert">{t.receiverUnavailable}</p>}</section>}</>}
    {details.handoverHistory.length>1&&<Table empty={t.none} head={[t.version,t.receiver,t.destination,t.reassignReason,""]} rows={details.handoverHistory.map(h=>[s(h.revision),s(h.receiverName),s(h.destinationCode),s(h.reassignReason),when(h.submittedAt)])}/>}
    {details.handover&&<p>{t.handover}: {s(details.handover.destinationCode)} · {s(details.handover.receiverName)} · {when(details.handover.completedAt)} · {details.handover.acknowledgedBy?s(details.handover.acknowledgedBy):t.legacyReceipt}</p>}
    {details.handover?.readBack!=null&&<p>{t.readBack}: {s(details.handover.readBack)}</p>}</>}</>}

  {confirm&&<div role="alertdialog" aria-modal="true" aria-labelledby="m14-ct" aria-describedby="m14-cb" className={styles.opsAlert}>
   <strong id="m14-ct">{confirm.title}</strong><p id="m14-cb">{confirm.body}</p>
   <button className={"button "+styles.opsPrimary} type="button" ref={confirmRef} disabled={busy} onClick={()=>{void confirm.run();}}><Check aria-hidden="true"/>{busy?t.busy:t.confirm}</button>{" "}
   <button className="button" type="button" disabled={busy} onClick={()=>setConfirm(null)}><X aria-hidden="true"/>{t.cancel}</button></div>}
 </section>;
}

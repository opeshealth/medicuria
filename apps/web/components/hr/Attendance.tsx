"use client";
import {FormSection,RequiredNote,CheckField} from "../dashboards/kit/Form";
import {CalendarDays,CalendarPlus,Check,Clock,MessageSquareWarning,Pencil,Plus,Send,Undo2,Wallet,X} from "lucide-react";
import {StaffPicker} from "./StaffPicker";
import {WorkforceAttendance} from "./WorkforceAttendance";
import {useRef,useState} from "react";
import {call,newKey,UUID_RE} from "../../lib/hr/client";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel} from "../../lib/hr/i18n";
import {ActionButton,ActionError,Badge,Empty,FailureView,Field,fmtDay,fmtTime,HrFrame,Loading,Notice,Pager,staffWho,styles,toneFor,useHr,useLoad} from "./ui";

type Tab="attendance"|"leave"|"balances";

function Inner(){
 const {t,lang}=useHr();
 const [tab,setTab]=useState<Tab>("attendance");
 const [status,setStatus]=useState("CAPTURED");const [page,setPage]=useState(0);const [from,setFrom]=useState("");const [to,setTo]=useState("");
 const [lpage,setLpage]=useState(0);const [lstatus,setLstatus]=useState("SUBMITTED");
 const [cap,setCap]=useState({staff:"",date:new Date().toISOString().slice(0,10),inn:"",out:""});
 const [fix,setFix]=useState<{id:string;version:number;mode:"dispute"|"correct"|"return"}|null>(null);const [fixNote,setFixNote]=useState("");const [fixIn,setFixIn]=useState("");const [fixOut,setFixOut]=useState("");
 const [lv,setLv]=useState({staff:"",type:"",from:"",to:""});
 const [bal,setBal]=useState("");
 const [lt,setLt]=useState({code:"",paid:true,accrual:"1.25",max:"30"});const [hol,setHol]=useState({date:"",name:""});
 const [lrej,setLrej]=useState<{id:string;version:number}|null>(null);const [lnote,setLnote]=useState("");
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const k1=useRef(newKey());const k2=useRef(newKey());
 const capturePending=useRef(false);
 const att=useLoad<Page<any>>(s=>call("GET","attendance",{signal:s,query:{status:status||undefined,from:from||undefined,to:to||undefined,page,size:25}}),[status,from,to,page,done]);
 const overlaps=useLoad<any>(s=>call("GET","attendance/overlaps",{signal:s}),[done]);
 const leaves=useLoad<Page<any>>(s=>call("GET","leave-requests",{signal:s,query:{status:lstatus||undefined,page:lpage,size:25}}),[lstatus,lpage,done]);
 const policy=useLoad<any>(s=>call("GET","leave-policy",{signal:s}),[done]);
 const balances=useLoad<any[]>(s=>UUID_RE.test(bal)?call("GET",`leave-balances/${bal}`,{signal:s}):Promise.resolve({ok:true,status:200,data:[]}),[bal]);

 async function run<T>(fn:()=>Promise<Result<T>>,ok?:()=>void){
  if(busy||capturePending.current)return;setBusy(true);setFailure(null);setDone(null);
  const r=await fn();setBusy(false);
  if(!r.ok){setFailure(r);return;}
  ok?.();
 }
 const iso=(local:string)=>new Date(local).toISOString();
 const capReason=!UUID_RE.test(cap.staff)||!cap.date||!cap.inn?t("disabled.input"):cap.out&&cap.out<=cap.inn?t("disabled.input"):null;
 const leaveReason=!UUID_RE.test(lv.staff)||!UUID_RE.test(lv.type)||!lv.from||!lv.to||lv.to<lv.from?t("disabled.input"):null;
 const pick=(x:any)=>{
  if(busy||capturePending.current)return;
  if(x.id!==cap.staff){k1.current=newKey();k2.current=newKey();}
  setCap(c=>({...c,staff:x.id}));setLv(c=>({...c,staff:x.id}));setBal(x.id);
 };
 async function capture(){
  if(busy||capturePending.current||capReason)return;
  capturePending.current=true;setBusy(true);setFailure(null);setDone(null);
  try{
   const submitted={staffId:cap.staff,workDate:cap.date,clockIn:iso(cap.inn),clockOut:cap.out?iso(cap.out):null,source:"MANUAL",importRef:null};
   const result=await call<Record<string,unknown>>("POST","attendance",{key:k1.current,body:submitted});
   if(!result.ok){setFailure(result);return;}
   const row=result.data;
   const sameInstant=(value:unknown,expected:string)=>typeof value==="string"&&Number.isFinite(Date.parse(value))&&Date.parse(value)===Date.parse(expected);
   // TimeService.capture returns the actual persisted row, including its submitted scope.
   if(!row||typeof row!=="object"||typeof row.id!=="string"||!UUID_RE.test(row.id)
    ||row.staffId!==submitted.staffId||row.workDate!==submitted.workDate
    ||!sameInstant(row.clockIn,submitted.clockIn)
    ||(submitted.clockOut===null?row.clockOut!==null:!sameInstant(row.clockOut,submitted.clockOut))
    ||row.source!=="MANUAL"||row.status!=="CAPTURED"
    ||typeof row.version!=="number"||!Number.isSafeInteger(row.version)||row.version<1){
    setFailure({ok:false,kind:"unavailable",status:0,code:"hr_unavailable",details:[]});return;
   }
   k1.current=newKey();setCap(current=>({...current,inn:"",out:""}));setDone(t("at.capture"));
  }catch{
   setFailure({ok:false,kind:"unavailable",status:0,code:"hr_unavailable",details:[]});
  }finally{capturePending.current=false;setBusy(false);}
 }

 return <>
  <WorkforceAttendance lang={lang}/>
  <div role="tablist" aria-label={t("at.title")} className={styles.tabs}>
   {([["attendance","at.tab.attendance",Clock],["leave","at.tab.leave",CalendarDays],["balances","at.tab.balances",Wallet]] as const).map(([id,kk,Icon])=>
    <button key={id} role="tab" id={`at-tab-${id}`} aria-selected={tab===id} aria-controls={`at-panel-${id}`} type="button" disabled={busy} className={styles.tab} onClick={()=>{if(!capturePending.current)setTab(id);}}><Icon aria-hidden="true" className="icon-md"/>{t(kk)}</button>)}
  </div>
  <ActionError failure={failure} onReload={()=>{setFailure(null);att.reload();}}/>
  {done&&<Notice>{done}</Notice>}

  <section className={styles.panel} aria-label={t("common.staff")}>
   <StaffPicker id="at-sq" label={t("common.staff")} status="ACTIVE" value={cap.staff} disabled={busy} onPick={pick}/>
  </section>

  {tab==="attendance"&&<div className={styles.cols} role="tabpanel" id="at-panel-attendance" aria-labelledby="at-tab-attendance">
   <section className={styles.panel} aria-label={t("at.tab.attendance")}>
    <div className={styles.filters}>
     <Field id="af-s" label={t("common.status")}><select id="af-s" className={styles.input} value={status} onChange={e=>{setStatus(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option>{["CAPTURED","DISPUTED","CORRECTED","APPROVED"].map(x=><option key={x} value={x}>{enumLabel(lang,"att",x)}</option>)}</select></Field>
     <Field id="af-f" label={t("common.from")}><input id="af-f" type="date" className={styles.input} value={from} onChange={e=>{setFrom(e.target.value);setPage(0);}}/></Field>
     <Field id="af-t" label={t("common.to")}><input id="af-t" type="date" className={styles.input} value={to} onChange={e=>{setTo(e.target.value);setPage(0);}}/></Field>
    </div>
    {att.phase!=="failed"&&overlaps.phase==="failed"&&overlaps.failure&&<FailureView failure={overlaps.failure} onRetry={overlaps.reload}/>}
    {overlaps.data?.total>0&&overlaps.phase!=="failed"&&<section aria-label={t("at.overlaps")} style={{marginTop:12}}>
     <h3>{t("at.overlaps")} ({overlaps.data.total})</h3><p className={styles.hint}>{t("at.overlapHelp")}</p>
     <ul className={styles.list}>{overlaps.data.items.map((x:any)=><li key={x.firstId+x.secondId} className={styles.card}>
      <strong>{x.familyName}</strong> <span className={styles.mono}>{x.staffNumber}</span> · {t("at.minutes",{n:x.sharedMinutes})}
      <div>{fmtTime(lang,x.firstIn)} → {fmtTime(lang,x.firstOut)}</div><div>{fmtTime(lang,x.secondIn)} → {fmtTime(lang,x.secondOut)}</div></li>)}</ul></section>}
    <div aria-busy={att.phase==="loading"} style={{marginTop:12}}>
     {att.phase==="loading"&&!att.data&&<Loading/>}
     {att.phase==="failed"&&att.failure&&<FailureView failure={att.failure} onRetry={att.reload}/>}
     {att.data&&att.data.items.length===0&&att.phase!=="failed"&&<Empty/>}
     {att.data&&att.data.items.length>0&&att.phase!=="failed"&&<>
      <ul className={styles.list}>{att.data.items.map((x:any)=><li key={x.id} className={styles.card}>
       <Badge tone={toneFor(x.status)}>{enumLabel(lang,"att",x.status)}</Badge> <strong>{x.familyName}</strong> <span className={styles.mono}>{x.staffNumber}</span> · {fmtDay(x.workDate)}
       <div>{fmtTime(lang,x.clockIn)} → {x.clockOut?fmtTime(lang,x.clockOut):"…"}</div>{x.correctsId&&<div className={styles.hint}>{t("at.original")}</div>}{x.note&&<div className={styles.hint}>{x.note}</div>}
       <div className={styles.hint}>{t("at.capturedBy")}: <span>{staffWho(t,x.capturedBy)}</span> · {t("at.approver")}: <span>{staffWho(t,x.decidedBy)??t("pa.auth.pending")}</span>{x.decidedAt?` · ${fmtTime(lang,x.decidedAt)}`:""}</div>
       <div className={styles.actions}>
        <ActionButton icon={Check} label={t("at.approveRec")} busy={busy} reason={x.status==="CAPTURED"?null:t("disabled.status",{status:enumLabel(lang,"att",x.status)})} onClick={()=>void run(()=>call("POST",`attendance/${x.id}/decision`,{body:{expectedVersion:x.version,approve:true}}),()=>setDone(t("at.approveRec")))}/>
        <ActionButton icon={Undo2} label={t("at.return")} tone="secondary" busy={busy} reason={x.status==="CAPTURED"?null:t("disabled.status",{status:enumLabel(lang,"att",x.status)})} onClick={()=>{setFix({id:x.id,version:x.version,mode:"return"});setFixNote("");}}/>
        <ActionButton icon={MessageSquareWarning} label={t("at.dispute")} tone="secondary" reason={x.status==="CAPTURED"?null:t("disabled.status",{status:enumLabel(lang,"att",x.status)})} onClick={()=>{setFix({id:x.id,version:x.version,mode:"dispute"});setFixNote("");}}/>
        <ActionButton icon={Pencil} label={t("at.correct")} tone="secondary" reason={["CAPTURED","DISPUTED"].includes(x.status)?null:t("disabled.status",{status:enumLabel(lang,"att",x.status)})} onClick={()=>{setFix({id:x.id,version:x.version,mode:"correct"});setFixNote("");setFixIn("");setFixOut("");}}/>
       </div></li>)}</ul>
      <Pager page={att.data.page} size={att.data.size} total={att.data.total} onPage={setPage}/></>}
    </div>
    {fix&&<div className={styles.formGrid} style={{marginTop:12}}>
     <Field id="fx-n" required label={t("at.noteReq")} wide><input id="fx-n" className={styles.input} autoFocus maxLength={300} value={fixNote} onChange={e=>setFixNote(e.target.value)}/></Field>
     {fix.mode==="correct"&&<><Field id="fx-i" required label={t("at.in")}><input id="fx-i" type="datetime-local" className={styles.input} value={fixIn} onChange={e=>setFixIn(e.target.value)}/></Field>
      <Field id="fx-o" required label={t("at.out")}><input id="fx-o" type="datetime-local" className={styles.input} value={fixOut} onChange={e=>setFixOut(e.target.value)}/></Field></>}
     <div className={styles.actions}>
      <ActionButton icon={fix.mode==="return"?Undo2:fix.mode==="dispute"?MessageSquareWarning:Pencil} label={fix.mode==="return"?t("at.return"):fix.mode==="dispute"?t("at.dispute"):t("at.correct")} busy={busy} reason={!fixNote.trim()?t("err.reason_required"):fix.mode==="correct"&&(!fixIn||!fixOut||fixOut<=fixIn)?t("disabled.input"):null}
       onClick={()=>void run(()=>fix.mode==="return"?call("POST",`attendance/${fix.id}/decision`,{body:{expectedVersion:fix.version,approve:false,note:fixNote.trim()}}):fix.mode==="dispute"?call("POST",`attendance/${fix.id}/dispute`,{body:{expectedVersion:fix.version,note:fixNote.trim()}}):call("POST",`attendance/${fix.id}/correction`,{body:{expectedVersion:fix.version,clockIn:iso(fixIn),clockOut:iso(fixOut),note:fixNote.trim()}}),()=>{setFix(null);setDone(t("common.updated"));})}/>
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>setFix(null)}><X aria-hidden="true" className="icon-md"/>{t("common.cancel")}</button></div></div>}
   </section>
   <section className={styles.panel} aria-label={t("at.capture")}>
    {!cap.staff&&<p className={styles.hint}>{t("at.pickStaff")}</p>}
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("at.capture")} columns={2}>
     <Field id="ca-d" required label={t("common.date")}><input id="ca-d" disabled={busy} type="date" className={styles.input} value={cap.date} onChange={e=>{if(capturePending.current)return;setCap({...cap,date:e.target.value});k1.current=newKey();}}/></Field>
     <Field id="ca-i" required label={t("at.in")}><input id="ca-i" disabled={busy} type="datetime-local" className={styles.input} value={cap.inn} onChange={e=>{if(capturePending.current)return;setCap({...cap,inn:e.target.value});k1.current=newKey();}}/></Field>
     <Field id="ca-o" label={t("at.out")}><input id="ca-o" disabled={busy} type="datetime-local" className={styles.input} value={cap.out} onChange={e=>{if(capturePending.current)return;setCap({...cap,out:e.target.value});k1.current=newKey();}}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton icon={Clock} label={t("at.capture")} reason={capReason} busy={busy}
     onClick={()=>void capture()}/></div></form>
   </section>
  </div>}

  {tab==="leave"&&<div className={styles.cols} role="tabpanel" id="at-panel-leave" aria-labelledby="at-tab-leave">
   <section className={styles.panel} aria-label={t("at.tab.leave")}>
    <Field id="lf-s" label={t("common.status")}><select id="lf-s" className={styles.input} value={lstatus} onChange={e=>{setLstatus(e.target.value);setLpage(0);}}>
     <option value="">{t("common.any")}</option>{["SUBMITTED","APPROVED","REJECTED","CANCELLED"].map(x=><option key={x} value={x}>{enumLabel(lang,"leave",x)}</option>)}</select></Field>
    <div aria-busy={leaves.phase==="loading"} style={{marginTop:12}}>
     {leaves.phase==="loading"&&!leaves.data&&<Loading/>}
     {leaves.phase==="failed"&&leaves.failure&&<FailureView failure={leaves.failure} onRetry={leaves.reload}/>}
     {leaves.data&&leaves.data.items.length===0&&leaves.phase!=="failed"&&<Empty/>}
     {leaves.data&&leaves.data.items.length>0&&leaves.phase!=="failed"&&<>
      <ul className={styles.list}>{leaves.data.items.map((x:any)=><li key={x.id} className={styles.card}>
       <Badge tone={toneFor(x.status)}>{enumLabel(lang,"leave",x.status)}</Badge> <strong>{x.familyName}</strong> · {x.leaveType}{x.paid?"":" ("+t("at.paid")+": "+t("common.none")+")"}
       <div>{fmtDay(x.fromDate)} → {fmtDay(x.toDate)} · {t("at.days",{n:x.days})}</div>{x.decisionNote&&<div className={styles.hint}>{x.decisionNote}</div>}
       <div className={styles.actions}>
        <ActionButton icon={Check} label={t("common.approve")} busy={busy} reason={x.status==="SUBMITTED"?null:t("disabled.status",{status:enumLabel(lang,"leave",x.status)})} onClick={()=>void run(()=>call("POST",`leave-requests/${x.id}/decision`,{body:{expectedVersion:x.version,approve:true}}),()=>setDone(t("common.approve")))}/>
        <ActionButton icon={X} label={t("common.reject")} tone="secondary" reason={x.status==="SUBMITTED"?null:t("disabled.status",{status:enumLabel(lang,"leave",x.status)})} onClick={()=>{setLrej({id:x.id,version:x.version});setLnote("");}}/>
       </div></li>)}</ul>
      <Pager page={leaves.data.page} size={leaves.data.size} total={leaves.data.total} onPage={setLpage}/></>}
    </div>
    {lrej&&<div className={styles.formGrid} style={{marginTop:12}}>
     <Field id="lr-n" required label={t("common.reason")} wide><input id="lr-n" className={styles.input} autoFocus maxLength={300} value={lnote} onChange={e=>setLnote(e.target.value)}/></Field>
     <div className={styles.actions}><ActionButton icon={X} label={t("common.reject")} tone="danger" busy={busy} reason={lnote.trim()?null:t("err.reason_required")}
      onClick={()=>void run(()=>call("POST",`leave-requests/${lrej.id}/decision`,{body:{expectedVersion:lrej.version,approve:false,note:lnote.trim()}}),()=>{setLrej(null);setDone(t("common.reject"));})}/>
      <button type="button" className={`${styles.btn} ${styles.btnSecondary}`} onClick={()=>setLrej(null)}><X aria-hidden="true" className="icon-md"/>{t("common.cancel")}</button></div></div>}
   </section>
   <section className={styles.panel} aria-label={t("at.leaveNew")}>
    {!lv.staff&&<p className={styles.hint}>{t("at.pickStaff")}</p>}
    {policy.phase==="failed"&&policy.failure&&<FailureView failure={policy.failure} onRetry={policy.reload}/>}
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("at.leaveNew")} columns={2}>
     <Field id="lv-t" required label={t("at.leaveType")} wide><select id="lv-t" className={styles.input} value={lv.type} onChange={e=>{setLv({...lv,type:e.target.value});k2.current=newKey();}}>
      <option value="">—</option>{(policy.data?.leaveTypes??[]).map((x:any)=><option key={x.id} value={x.id}>{x.code}</option>)}</select></Field>
     <Field id="lv-f" required label={t("at.leaveFrom")}><input id="lv-f" type="date" className={styles.input} value={lv.from} onChange={e=>{setLv({...lv,from:e.target.value});k2.current=newKey();}}/></Field>
     <Field id="lv-e" required label={t("at.leaveTo")}><input id="lv-e" type="date" className={styles.input} value={lv.to} onChange={e=>{setLv({...lv,to:e.target.value});k2.current=newKey();}}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton icon={Send} label={t("at.leaveRequest")} reason={leaveReason} busy={busy}
     onClick={()=>void run(()=>call("POST","leave-requests",{key:k2.current,body:{staffId:lv.staff,leaveTypeId:lv.type,fromDate:lv.from,toDate:lv.to}}),()=>{k2.current=newKey();setDone(t("at.leaveRequest"));})}/></div></form>
   </section>
  </div>}

  {tab==="balances"&&<div className={styles.cols} role="tabpanel" id="at-panel-balances" aria-labelledby="at-tab-balances">
   <section className={styles.panel} aria-label={t("at.lookup")}>
    <h2>{t("at.lookup")}</h2>
    {!bal?<p>{t("at.pickStaff")}</p>:balances.phase==="loading"?<Loading/>:balances.phase==="failed"&&balances.failure?<FailureView failure={balances.failure} onRetry={balances.reload}/>:balances.data&&balances.data.length>0?<dl className={styles.kv}>{balances.data.map((b:any)=><div key={b.leaveType} style={{display:"contents"}}><dt>{b.leaveType}{b.paid?"":" ("+t("at.paid")+": "+t("common.none")+")"}</dt><dd>{b.balance}</dd></div>)}</dl>:<p>{t("common.none")}</p>}
    <h3>{t("at.holidays")}</h3>
    {policy.phase==="failed"&&policy.failure&&<FailureView failure={policy.failure} onRetry={policy.reload}/>}
    <ul className={styles.list}>{(policy.data?.holidays??[]).map((h:any)=><li key={h.holidayDate} className={styles.card}>{fmtDay(h.holidayDate)} · {h.name}</li>)}</ul>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("at.addHoliday")} columns={2}>
     <Field id="hd-d" required label={t("common.date")}><input id="hd-d" type="date" className={styles.input} value={hol.date} onChange={e=>setHol({...hol,date:e.target.value})}/></Field>
     <Field id="hd-n" required label={t("at.holidayName")}><input id="hd-n" className={styles.input} maxLength={120} value={hol.name} onChange={e=>setHol({...hol,name:e.target.value})}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton icon={CalendarPlus} label={t("at.addHoliday")} busy={busy} reason={hol.date&&hol.name.trim()?null:t("disabled.input")} onClick={()=>void run(()=>call("POST","holidays",{body:{date:hol.date,name:hol.name.trim()}}),()=>{setHol({date:"",name:""});setDone(t("at.addHoliday"));})}/></div></form>
   </section>
   <section className={styles.panel} aria-label={t("at.types")}>
    <h2>{t("at.types")}</h2>
    <ul className={styles.list}>{(policy.data?.leaveTypes??[]).map((x:any)=><li key={x.id} className={styles.card}><strong>{x.code}</strong> · {t("at.paid")}: {x.paid?t("common.approve"):t("common.none")} · {t("at.accrual")} {x.accrualPerMonth} · {t("at.max")} {x.maxBalance}</li>)}</ul>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("at.addType")} columns={2}>
     <Field id="lt-c" required label={t("at.code")}><input id="lt-c" className={styles.input} value={lt.code} maxLength={32} onChange={e=>setLt({...lt,code:e.target.value.trim().toUpperCase()})}/></Field>
     <CheckField label={t("at.paid")} lang={lang} checked={lt.paid} onChange={paid=>setLt({...lt,paid})}/>
     <Field id="lt-a" required label={t("at.accrual")}><input id="lt-a" inputMode="decimal" className={styles.input} value={lt.accrual} onChange={e=>setLt({...lt,accrual:e.target.value.trim()})}/></Field>
     <Field id="lt-m" required label={t("at.max")}><input id="lt-m" inputMode="decimal" className={styles.input} value={lt.max} onChange={e=>setLt({...lt,max:e.target.value.trim()})}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton icon={Plus} label={t("at.addType")} busy={busy} reason={/^[A-Z0-9_-]{1,32}$/.test(lt.code)&&/^\d{1,4}(\.\d{1,4})?$/.test(lt.accrual)&&/^\d{1,6}(\.\d{1,2})?$/.test(lt.max)?null:t("disabled.input")}
     onClick={()=>void run(()=>call("POST","leave-types",{body:{code:lt.code,paid:lt.paid,accrualPerMonth:lt.accrual,maxBalance:lt.max}}),()=>{setLt({...lt,code:""});setDone(t("at.addType"));})}/></div></form>
   </section>
  </div>}
 </>;
}
export function Attendance(){return <HrFrame active="attendance" title="at.title" intro="at.intro"><Inner/></HrFrame>;}

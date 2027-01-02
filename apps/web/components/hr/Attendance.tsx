"use client";
/** Attendance, leave requests and leave balances. An approved record is not changed any more, and nobody decides their own leave.
 * The forms of the page (record attendance, new leave request, add a holiday, add a leave type) open in front, from the buttons of the page head. */
import {facilityToday} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import {facilityInputToIso,FacilityDateTimeInput} from "../dashboards/kit/SafetyControls";
import {FormSection,RequiredNote,CheckField} from "../dashboards/kit/Form";
import {InFrontDialog,TabList,TabPanel} from "../dashboards/kit";
import {CalendarPlus,CalendarX,Check,Clock,MessageSquareWarning,Pencil,Plus,Send,Undo2,X} from "lucide-react";
import {useMayReadAny} from "../../lib/app-shell/viewer-access";
import {PrintListLink} from "../print-lists/PrintListLink";
import {StaffPicker} from "./StaffPicker";
import type {StaffHit} from "./StaffPicker";
import {WorkforceAttendance} from "./WorkforceAttendance";
import {AttendanceImport} from "./AttendanceImport";
import {useRef,useState} from "react";
import {leaveWords} from "../../lib/hr/leave-words";
import {leaveFigure} from "../../lib/hr/hire-date";
import {call,newKey,UUID_RE} from "../../lib/hr/client";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel} from "../../lib/hr/i18n";
import {ActionButton,M24,ActionError,Badge,Empty,FailureView,Field,fmtDay,fmtTime,HrFrame,HrHeadActions,Loading,Notice,Pager,styles,toneFor,useHr,useLoad,useStatusCounts} from "./ui";

type Tab="attendance"|"leave"|"balances";
const ATT_STATUSES=["CAPTURED","DISPUTED","CORRECTED","APPROVED"] as const;
const LEAVE_STATUSES=["SUBMITTED","APPROVED","REJECTED","CANCELLED"] as const;

function Inner(){
 const {t,lang,who,caps}=useHr();const mayRead=useMayReadAny();
 const [tab,setTab]=useState<Tab>("attendance");
 /** The form open in front of the page: record attendance, a new leave request, a public holiday or a leave type. */
 const [form,setForm]=useState<null|"capture"|"leave"|"holiday"|"type">(null);
 /** The person the forms are for: named in the head of the form, so nobody records for the wrong person. */
 const [picked,setPicked]=useState<StaffHit|null>(null);
 const mayCapture=caps.can(M24.attendanceCapture)!==false,mayAsk=caps.can(M24.leaveRequest)!==false,mayPolicy=caps.can(M24.leaveDecide)!==false;
 const open=(next:"capture"|"leave"|"holiday"|"type")=>{setFailure(null);setDone(null);setForm(next);};
 const [status,setStatus]=useState("CAPTURED");const [page,setPage]=useState(0);const [from,setFrom]=useState("");const [to,setTo]=useState("");
 const [lpage,setLpage]=useState(0);const [lstatus,setLstatus]=useState("SUBMITTED");
 const [cap,setCap]=useState({staff:"",date:facilityToday(),inn:"",out:""});
 const forWhom=picked&&picked.id===cap.staff?`${picked.familyName}, ${picked.givenName}`:undefined;
 const [fix,setFix]=useState<{id:string;version:number;mode:"dispute"|"correct"|"return"}|null>(null);const [fixNote,setFixNote]=useState("");const [fixIn,setFixIn]=useState("");const [fixOut,setFixOut]=useState("");
 const [lv,setLv]=useState({staff:"",type:"",from:"",to:""});
 const [bal,setBal]=useState("");
 const [lt,setLt]=useState({code:"",paid:true,accrual:"",max:"30"});const [hol,setHol]=useState({date:"",name:""});
 const [lend,setLend]=useState<{id:string;version:number;name:string;to:string}|null>(null);const [lendDay,setLendDay]=useState("");
 const [lrej,setLrej]=useState<{id:string;version:number}|null>(null);const [lnote,setLnote]=useState("");
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const k1=useRef(newKey());const k2=useRef(newKey());
 const capturePending=useRef(false);
 const att=useLoad<Page<any>>(s=>call("GET","attendance",{signal:s,query:{status:status||undefined,from:from||undefined,to:to||undefined,page,size:25}}),[status,from,to,page,done],true);
 const attCounts=useStatusCounts("attendance",ATT_STATUSES,{from:from||undefined,to:to||undefined},[from,to,done]);
 const overlaps=useLoad<any>(s=>call("GET","attendance/overlaps",{signal:s}),[done],true);
 const leaves=useLoad<Page<any>>(s=>call("GET","leave-requests",{signal:s,query:{status:lstatus||undefined,page:lpage,size:25}}),[lstatus,lpage,done],true);
 const leaveCounts=useStatusCounts("leave-requests",LEAVE_STATUSES,{},[done]);
 const policy=useLoad<any>(s=>call("GET","leave-policy",{signal:s}),[done]);
 const balances=useLoad<any[]>(s=>UUID_RE.test(bal)?call("GET",`leave-balances/${bal}`,{signal:s}):Promise.resolve({ok:true,status:200,data:[]}),[bal]);

 async function run<T>(fn:()=>Promise<Result<T>>,ok?:()=>void){
  if(busy||capturePending.current)return;setBusy(true);setFailure(null);setDone(null);
  const r=await fn();setBusy(false);
  if(!r.ok){setFailure(r);return;}
  ok?.();
 }
 const iso=(local:string)=>new Date(facilityInputToIso(local)).toISOString();
 const capReason=!UUID_RE.test(cap.staff)||!cap.date||!cap.inn?t("disabled.input"):cap.out&&cap.out<=cap.inn?t("disabled.input"):null;
 const leaveReason=!UUID_RE.test(lv.staff)||!UUID_RE.test(lv.type)||!lv.from||!lv.to||lv.to<lv.from?t("disabled.input"):null;
 /** Chooses the person for the three forms of the page. Another person is another intent, so the command keys are renewed. */
 const pick=(x:any)=>{
  if(busy||capturePending.current)return;
  if(x.id!==cap.staff){k1.current=newKey();k2.current=newKey();}
  setCap(c=>({...c,staff:x.id}));setLv(c=>({...c,staff:x.id}));setBal(x.id);setPicked(x);
 };
 /** Records hours by hand. The answer must repeat what was sent (person, day, times); otherwise the page does not call it saved. */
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
    // Sent, but the answer is not the one expected: it may be saved, and the kept key makes the next press the same command.
    setFailure({ok:false,kind:"unavailable",status:0,code:"hr_answer_lost",details:[]});return;
   }
   k1.current=newKey();setCap(current=>({...current,inn:"",out:""}));setDone(t("at.capture"));
  }catch{
   setFailure({ok:false,kind:"unavailable",status:0,code:"hr_unavailable",details:[]});
  }finally{capturePending.current=false;setBusy(false);}
 }

 return <>
  <WorkforceAttendance lang={lang}/>
  <TabList idPrefix="at" label={t("nav.attendance")} active={tab} onChange={x=>{if(!busy&&!capturePending.current)setTab(x);}}
   tabs={[{key:"attendance",label:t("at.tab.attendance"),count:attCounts.CAPTURED},{key:"leave",label:t("at.tab.leave"),count:leaveCounts.SUBMITTED},{key:"balances",label:t("at.tab.balances")}]}/>
  {/* Page actions: in the page head, right of the title, for the tab that is open. Each form opens in front; none stands under or beside a list. */}
  <HrHeadActions>
   {tab==="attendance"&&mayRead("hrAttendance")&&<PrintListLink list="attendance-list" label={["Print attendance","Imprimer les présences"]}/>}
   {tab==="leave"&&mayRead("hrLeave")&&<PrintListLink list="leave-list" label={["Print leave","Imprimer les congés"]}/>}
   {tab==="attendance"&&mayCapture&&<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>open("capture")}><Clock aria-hidden="true"/><span>{t("at.capture")}</span></button>}
   {tab==="leave"&&mayAsk&&<button type="button" className="button-primary" aria-haspopup="dialog" onClick={()=>open("leave")}><Send aria-hidden="true"/><span>{t("at.leaveNew")}</span></button>}
   {tab==="balances"&&mayPolicy&&<button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>open("holiday")}><CalendarPlus aria-hidden="true"/><span>{t("at.addHoliday")}</span></button>}
   {tab==="balances"&&mayPolicy&&<button type="button" className="button-secondary" aria-haspopup="dialog" onClick={()=>open("type")}><Plus aria-hidden="true"/><span>{t("at.addType")}</span></button>}
  </HrHeadActions>
  {!form&&<ActionError failure={failure} onReload={()=>{setFailure(null);att.reload();}}/>}
  {done&&!form&&<Notice>{done}</Notice>}

  {/* The balances are read for one person: chosen here. The forms ask for the person themselves. */}
  {tab==="balances"&&!form&&<section className={styles.panel} aria-label={t("common.staff")}>
   <StaffPicker id="at-sq" label={t("common.staff")} status="ACTIVE" value={cap.staff} disabled={busy} onPick={pick}/>
  </section>}

  <TabPanel idPrefix="at" tabKey="attendance" active={tab==="attendance"}><div className={styles.cols}>
   <section className={styles.panel} aria-label={t("at.tab.attendance")}>
    <div className={styles.filters}>
     <Field id="af-f" label={t("common.from")}><DateInput id="af-f" type="date" value={from} onChange={e=>{setFrom(e.target.value);setPage(0);}}/></Field>
     <Field id="af-t" label={t("common.to")}><DateInput id="af-t" type="date" value={to} onChange={e=>{setTo(e.target.value);setPage(0);}}/></Field>
    </div>
    <TabList idPrefix="at-status" label={t("common.status")} active={status} onChange={x=>{setStatus(x);setPage(0);}}
     tabs={[{key:"",label:t("common.any")},...ATT_STATUSES.map(x=>({key:x as string,label:enumLabel(lang,"att",x),count:attCounts[x],urgent:x==="DISPUTED"&&(attCounts[x]??0)>0}))]}/>
    {att.phase!=="failed"&&overlaps.phase==="failed"&&overlaps.failure&&overlaps.failure.kind!=="forbidden"&&<FailureView failure={overlaps.failure} onRetry={overlaps.reload}/>}
    {overlaps.data?.total>0&&overlaps.phase!=="failed"&&<section aria-label={t("at.overlaps")} className={styles.formGrid}>
     <h3>{t("at.overlaps")} ({overlaps.data.total})</h3><p className={styles.hint}>{t("at.overlapHelp")}</p>
     <ul className={styles.list}>{overlaps.data.items.map((x:any)=><li key={x.firstId+x.secondId} className={styles.card}>
      <strong>{x.familyName}</strong> <span className={styles.mono}>{x.staffNumber}</span> · {t("at.minutes",{n:x.sharedMinutes})}
      <div>{fmtTime(lang,x.firstIn)} → {fmtTime(lang,x.firstOut)}</div><div>{fmtTime(lang,x.secondIn)} → {fmtTime(lang,x.secondOut)}</div></li>)}</ul></section>}
    <div aria-busy={att.phase==="loading"}>
     {att.phase==="loading"&&!att.data&&<Loading/>}
     {att.phase==="failed"&&att.failure&&<FailureView failure={att.failure} onRetry={att.reload}/>}
     {att.data&&att.data.items.length===0&&att.phase!=="failed"&&<Empty/>}
     {att.data&&att.data.items.length>0&&att.phase!=="failed"&&<>
      <ul className={styles.list}>{att.data.items.map((x:any)=><li key={x.id} className={styles.card}>
       <Badge tone={toneFor(x.status)}>{enumLabel(lang,"att",x.status)}</Badge> <strong>{x.familyName}</strong> <span className={styles.mono}>{x.staffNumber}</span> · {fmtDay(x.workDate)}
       <div>{fmtTime(lang,x.clockIn)} → {x.clockOut?fmtTime(lang,x.clockOut):"…"}</div>{x.correctsId&&<div className={styles.hint}>{t("at.original")}</div>}{x.note&&<div className={styles.hint}>{x.note}</div>}
       <div className={styles.hint}>{t("at.capturedBy")}: <span>{who(x.capturedBy)}</span> · {t("at.approver")}: <span>{who(x.decidedBy)??t("pa.auth.pending")}</span>{x.decidedAt?` · ${fmtTime(lang,x.decidedAt)}`:""}</div>
       <div className={styles.actions}>
        <ActionButton need={M24.attendanceReview} icon={Check} label={t("at.approveRec")} confirmFor={`${x.familyName} · ${fmtDay(x.workDate)}`} busy={busy} reason={x.status==="CAPTURED"?null:t("disabled.status",{status:enumLabel(lang,"att",x.status)})} onClick={()=>void run(()=>call("POST",`attendance/${x.id}/decision`,{body:{expectedVersion:x.version,approve:true}}),()=>setDone(t("at.approveRec")))}/>
        <ActionButton need={M24.attendanceReview} icon={Undo2} label={t("at.return")} busy={busy} reason={x.status==="CAPTURED"?null:t("disabled.status",{status:enumLabel(lang,"att",x.status)})} onClick={()=>{setFix({id:x.id,version:x.version,mode:"return"});setFixNote("");}}/>
        <ActionButton need={M24.attendanceCapture} icon={MessageSquareWarning} label={t("at.dispute")} reason={x.status==="CAPTURED"?null:t("disabled.status",{status:enumLabel(lang,"att",x.status)})} onClick={()=>{setFix({id:x.id,version:x.version,mode:"dispute"});setFixNote("");}}/>
        <ActionButton need={M24.attendanceCapture} icon={Pencil} label={t("at.correct")} reason={["CAPTURED","DISPUTED"].includes(x.status)?null:t("disabled.status",{status:enumLabel(lang,"att",x.status)})} onClick={()=>{setFix({id:x.id,version:x.version,mode:"correct"});setFixNote("");setFixIn("");setFixOut("");}}/>
       </div></li>)}</ul>
      <Pager page={att.data.page} size={att.data.size} total={att.data.total} onPage={setPage}/></>}
    </div>
    {fix&&<div className={styles.formGrid}>
     <Field id="fx-n" required label={t("at.noteReq")} wide><input id="fx-n" autoFocus maxLength={300} value={fixNote} onChange={e=>setFixNote(e.target.value)}/></Field>
     {fix.mode==="correct"&&<><Field id="fx-i" required label={t("at.in")}><FacilityDateTimeInput id="fx-i" required lang={lang} value={fixIn} onChange={setFixIn}/></Field>
      <Field id="fx-o" required label={t("at.out")}><FacilityDateTimeInput id="fx-o" required lang={lang} value={fixOut} onChange={setFixOut}/></Field></>}
     <div className={styles.actions}>
      <ActionButton need={fix.mode==="return"?M24.attendanceReview:M24.attendanceCapture} icon={fix.mode==="return"?Undo2:fix.mode==="dispute"?MessageSquareWarning:Pencil} label={fix.mode==="return"?t("at.return"):fix.mode==="dispute"?t("at.dispute"):t("at.correct")} busy={busy} reason={!fixNote.trim()?t("err.reason_required"):fix.mode==="correct"&&(!fixIn||!fixOut||fixOut<=fixIn)?t("disabled.input"):null}
       onClick={()=>void run(()=>fix.mode==="return"?call("POST",`attendance/${fix.id}/decision`,{body:{expectedVersion:fix.version,approve:false,note:fixNote.trim()}}):fix.mode==="dispute"?call("POST",`attendance/${fix.id}/dispute`,{body:{expectedVersion:fix.version,note:fixNote.trim()}}):call("POST",`attendance/${fix.id}/correction`,{body:{expectedVersion:fix.version,clockIn:iso(fixIn),clockOut:iso(fixOut),note:fixNote.trim()}}),()=>{setFix(null);setDone(t("common.updated"));})}/>
      <button type="button" className="button-secondary" onClick={()=>setFix(null)}><X aria-hidden="true" className="icon-md"/>{t("common.cancel")}</button></div></div>}
   </section>
  </div>
  <AttendanceImport/></TabPanel>
  {/* Record attendance: stays open after a save, with the times emptied, for the next person of the list. */}
  <InFrontDialog open={form==="capture"} onClose={()=>setForm(null)} title={t("at.capture")} description={forWhom} icon={Clock} lang={lang} busy={busy} saved={!!done}>
   {form==="capture"&&<><ActionError failure={failure}/>{done&&<Notice>{done}</Notice>}
    <StaffPicker id="at-sq" label={t("common.staff")} status="ACTIVE" required value={cap.staff} disabled={busy} onPick={pick}/>
    {!cap.staff&&<p className={styles.hint}>{t("at.pickStaff")}</p>}</>}
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("at.capture")} columns={2}>
     <Field id="ca-d" required label={t("common.date")}><DateInput id="ca-d" disabled={busy} type="date" value={cap.date} onChange={e=>{if(capturePending.current)return;setCap({...cap,date:e.target.value});k1.current=newKey();}}/></Field>
     <Field id="ca-i" required label={t("at.in")}><FacilityDateTimeInput id="ca-i" disabled={busy} required lang={lang} value={cap.inn} onChange={val=>{if(capturePending.current)return;setCap({...cap,inn:val});k1.current=newKey();}}/></Field>
     <Field id="ca-o" label={t("at.out")}><FacilityDateTimeInput id="ca-o" disabled={busy} lang={lang} value={cap.out} onChange={val=>{if(capturePending.current)return;setCap({...cap,out:val});k1.current=newKey();}}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.attendanceCapture} icon={Clock} tone="primary" label={t("at.capture")} reason={capReason} busy={busy}
     onClick={()=>void capture()}/></div></form>
  </InFrontDialog>

  <TabPanel idPrefix="at" tabKey="leave" active={tab==="leave"}><div className={styles.cols}>
   <section className={styles.panel} aria-label={t("at.tab.leave")}>
    {/* A fixed rule, never a setting (AGENTS 5): the leave service refuses a decision by the person the leave is for. */}
    <p role="note"><strong>{t("lv.selfRule")}</strong></p>
    <TabList idPrefix="lv-status" label={t("common.status")} active={lstatus} onChange={x=>{setLstatus(x);setLpage(0);}}
     tabs={[{key:"",label:t("common.any")},...LEAVE_STATUSES.map(x=>({key:x as string,label:enumLabel(lang,"leave",x),count:leaveCounts[x]}))]}/>
    <div aria-busy={leaves.phase==="loading"}>
     {leaves.phase==="loading"&&!leaves.data&&<Loading/>}
     {leaves.phase==="failed"&&leaves.failure&&<FailureView failure={leaves.failure} onRetry={leaves.reload}/>}
     {leaves.data&&leaves.data.items.length===0&&leaves.phase!=="failed"&&<Empty/>}
     {leaves.data&&leaves.data.items.length>0&&leaves.phase!=="failed"&&<>
      <ul className={styles.list}>{leaves.data.items.map((x:any)=><li key={x.id} className={styles.card}>
       <Badge tone={toneFor(x.status)}>{enumLabel(lang,"leave",x.status)}</Badge> <strong>{x.familyName}</strong> · {leaveWords(x.leaveType,lang)}{x.paid?"":" ("+t("at.paid")+": "+t("common.none")+")"}
       <div>{fmtDay(x.fromDate)} → {fmtDay(x.toDate)} · {t("at.days",{n:x.days})}</div>{x.shortNotice===true&&<div className={styles.hint}>{t("at.shortNotice")}</div>}{x.decisionNote&&<div className={styles.hint}>{x.decisionNote}</div>}{x.endReason&&<div className={styles.hint}>{t("at.endedEarly")}: {x.endReason}</div>}
       <div className={styles.actions}>
        {x.canDecide!==false&&<ActionButton icon={Check} label={t("common.approve")} confirmFor={`${x.familyName} · ${fmtDay(x.fromDate)} → ${fmtDay(x.toDate)}`} busy={busy} reason={x.status==="SUBMITTED"?null:t("disabled.status",{status:enumLabel(lang,"leave",x.status)})} onClick={()=>void run(()=>call("POST",`leave-requests/${x.id}/decision`,{body:{expectedVersion:x.version,approve:true}}),()=>setDone(t("common.approve")))}/>}
        {x.canDecide!==false&&<ActionButton icon={X} label={t("common.reject")} reason={x.status==="SUBMITTED"?null:t("disabled.status",{status:enumLabel(lang,"leave",x.status)})} onClick={()=>{setLend(null);setLrej({id:x.id,version:x.version});setLnote("");}}/>}
        {x.canEnd===true&&<ActionButton icon={CalendarX} label={t("at.endLeave")} onClick={()=>{setLrej(null);setLend({id:x.id,version:x.version,name:x.familyName,to:x.toDate});setLendDay("");setLnote("");}}/>}
       </div></li>)}</ul>
      <Pager page={leaves.data.page} size={leaves.data.size} total={leaves.data.total} onPage={setLpage}/></>}
    </div>
    {lend&&<div className={styles.formGrid}>
     <Field id="le-d" label={`${t("at.lastDay")} · ${lend.name}`} hint={t("at.lastDayHint")}><DateInput id="le-d" type="date" autoFocus max={lend.to} value={lendDay} onChange={e=>setLendDay(e.target.value)}/></Field>
     <Field id="le-n" required label={t("common.reason")} wide><input id="le-n" maxLength={300} value={lnote} onChange={e=>setLnote(e.target.value)}/></Field>
     <div className={styles.actions}><ActionButton icon={CalendarX} label={t("at.endLeave")} tone="danger" busy={busy} reason={lnote.trim()?null:t("err.reason_required")}
      onClick={()=>void run(()=>call("POST",`leave-requests/${lend.id}/end`,{body:{expectedVersion:lend.version,lastDay:lendDay||null,reason:lnote.trim()}}),()=>{setLend(null);setDone(t("at.endLeave"));})}/>
      <button type="button" className="button-secondary" onClick={()=>setLend(null)}><X aria-hidden="true" className="icon-md"/>{t("common.cancel")}</button></div></div>}
    {lrej&&<div className={styles.formGrid}>
     <Field id="lr-n" required label={t("common.reason")} wide><input id="lr-n" autoFocus maxLength={300} value={lnote} onChange={e=>setLnote(e.target.value)}/></Field>
     <div className={styles.actions}><ActionButton icon={X} label={t("common.reject")} tone="danger" busy={busy} reason={lnote.trim()?null:t("err.reason_required")}
      onClick={()=>void run(()=>call("POST",`leave-requests/${lrej.id}/decision`,{body:{expectedVersion:lrej.version,approve:false,note:lnote.trim()}}),()=>{setLrej(null);setDone(t("common.reject"));})}/>
      <button type="button" className="button-secondary" onClick={()=>setLrej(null)}><X aria-hidden="true" className="icon-md"/>{t("common.cancel")}</button></div></div>}
   </section>
  </div></TabPanel>
  <InFrontDialog open={form==="leave"} onClose={()=>setForm(null)} title={t("at.leaveNew")} description={forWhom} icon={Send} lang={lang} busy={busy}>
   {form==="leave"&&<><ActionError failure={failure}/>
    <StaffPicker id="at-sq" label={t("common.staff")} status="ACTIVE" required value={cap.staff} disabled={busy} onPick={pick}/>
    {!lv.staff&&<p className={styles.hint}>{t("at.pickStaff")}</p>}</>}
    {policy.phase==="failed"&&policy.failure&&<FailureView failure={policy.failure} onRetry={policy.reload}/>}
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("at.leaveNew")} columns={2}>
     <Field id="lv-t" required label={t("at.leaveType")} wide><select id="lv-t" value={lv.type} onChange={e=>{setLv({...lv,type:e.target.value});k2.current=newKey();}}>
      <option value="">—</option>{(policy.data?.leaveTypes??[]).map((x:any)=><option key={x.id} value={x.id}>{leaveWords(x.code,lang)}</option>)}</select></Field>
     <Field id="lv-f" required label={t("at.leaveFrom")}><DateInput id="lv-f" type="date" value={lv.from} onChange={e=>{setLv({...lv,from:e.target.value});k2.current=newKey();}}/></Field>
     <Field id="lv-e" required label={t("at.leaveTo")}><DateInput id="lv-e" type="date" value={lv.to} onChange={e=>{setLv({...lv,to:e.target.value});k2.current=newKey();}}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.leaveRequest} icon={Send} label={t("at.leaveRequest")} reason={leaveReason} busy={busy}
     onClick={()=>void run(()=>call("POST","leave-requests",{key:k2.current,body:{staffId:lv.staff,leaveTypeId:lv.type,fromDate:lv.from,toDate:lv.to}}),()=>{k2.current=newKey();setLv(c=>({...c,from:"",to:""}));setForm(null);setDone(t("at.leaveRequest"));})}/></div></form>
  </InFrontDialog>

  <TabPanel idPrefix="at" tabKey="balances" active={tab==="balances"}><div className={styles.cols}>
   <section className={styles.panel} aria-label={t("at.lookup")}>
    <h2>{t("at.lookup")}</h2>
    {!bal?<p>{t("at.pickStaff")}</p>:balances.phase==="loading"?<Loading/>:balances.phase==="failed"&&balances.failure?<FailureView failure={balances.failure} onRetry={balances.reload}/>:balances.data&&balances.data.length>0?<dl className={styles.kv}>{balances.data.map((b:any)=><div key={b.leaveType}><dt>{leaveWords(b.leaveType,lang)}{b.paid?"":" ("+t("at.paid")+": "+t("common.none")+")"}</dt><dd>{leaveFigure(b.balance,lang==="fr")}</dd></div>)}</dl>:<p>{t("common.none")}</p>}
    <h3>{t("at.holidays")}</h3>
    {policy.phase==="failed"&&policy.failure&&<FailureView failure={policy.failure} onRetry={policy.reload}/>}
    <ul className={styles.list}>{(policy.data?.holidays??[]).map((h:any)=><li key={h.holidayDate} className={styles.card}>{fmtDay(h.holidayDate)} · {h.name}</li>)}</ul>
   </section>
   <section className={styles.panel} aria-label={t("at.types")}>
    <h2>{t("at.types")}</h2>
    <ul className={styles.list}>{(policy.data?.leaveTypes??[]).map((x:any)=><li key={x.id} className={styles.card}><strong>{x.code}</strong> · {t("at.paid")}: {x.paid?(lang==="fr"?"Oui":"Yes"):(lang==="fr"?"Non":"No")} · {t("at.accrual")} {x.accrualPerMonth} · {t("at.max")} {x.maxBalance}</li>)}</ul>
   </section>
  </div></TabPanel>
  <InFrontDialog open={form==="holiday"} onClose={()=>setForm(null)} title={t("at.addHoliday")} icon={CalendarPlus} lang={lang} busy={busy}>
   {form==="holiday"&&<ActionError failure={failure}/>}
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("at.addHoliday")} columns={2}>
     <Field id="hd-d" required label={t("common.date")}><DateInput id="hd-d" type="date" value={hol.date} onChange={e=>setHol({...hol,date:e.target.value})}/></Field>
     <Field id="hd-n" required label={t("at.holidayName")}><input id="hd-n" maxLength={120} value={hol.name} onChange={e=>setHol({...hol,name:e.target.value})}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.leaveDecide} icon={CalendarPlus} label={t("at.addHoliday")} busy={busy} reason={hol.date&&hol.name.trim()?null:t("disabled.input")} onClick={()=>void run(()=>call("POST","holidays",{body:{date:hol.date,name:hol.name.trim()}}),()=>{setHol({date:"",name:""});setForm(null);setDone(t("at.addHoliday"));})}/></div></form>
  </InFrontDialog>
  <InFrontDialog open={form==="type"} onClose={()=>setForm(null)} title={t("at.addType")} icon={Plus} lang={lang} busy={busy}>
   {form==="type"&&<ActionError failure={failure}/>}
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("at.addType")} columns={2}>
     <Field id="lt-c" required label={t("at.code")}><input id="lt-c" value={lt.code} maxLength={32} onChange={e=>setLt({...lt,code:e.target.value.trim().toUpperCase()})}/></Field>
     <CheckField label={t("at.paid")} lang={lang} checked={lt.paid} onChange={paid=>setLt({...lt,paid})}/>
     <Field id="lt-a" required={!lt.paid} hint={lt.paid?t("at.accrualHint"):undefined} label={t("at.accrual")}><input id="lt-a" inputMode="decimal" value={lt.accrual} onChange={e=>setLt({...lt,accrual:e.target.value.trim()})}/></Field>
     <Field id="lt-m" required label={t("at.max")}><input id="lt-m" inputMode="decimal" value={lt.max} onChange={e=>setLt({...lt,max:e.target.value.trim()})}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.leaveDecide} icon={Plus} label={t("at.addType")} busy={busy} reason={/^[A-Z0-9_-]{1,32}$/.test(lt.code)&&(lt.paid&&!lt.accrual||/^\d{1,4}(\.\d{1,4})?$/.test(lt.accrual))&&/^\d{1,6}(\.\d{1,2})?$/.test(lt.max)?null:t("disabled.input")}
     onClick={()=>void run(()=>call("POST","leave-types",{body:{code:lt.code,paid:lt.paid,...(lt.accrual?{accrualPerMonth:lt.accrual}:{}),maxBalance:lt.max}}),()=>{setLt({...lt,code:""});setForm(null);setDone(t("at.addType"));})}/></div></form>
  </InFrontDialog>
 </>;
}
export function Attendance(){return <HrFrame screen="M24-S04" intro="at.intro"><Inner/></HrFrame>;}

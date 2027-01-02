"use client";
/** Duty rosters: draft, submit and publish. A published roster is replaced by a new version, not changed. */
import {DateInput} from "../ui/DateInput";
import {ArrowRightLeft,CalendarCheck,CalendarDays,CalendarPlus,Copy,FolderOpen,ListChecks,Pencil,Plus,Save,Send,ShieldCheck,Trash2,X} from "lucide-react";
import {StaffPicker} from "./StaffPicker";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {SettingProposals} from "../operations/SettingProposals";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {useFacilityNumber} from "../../lib/settings/use-facility-codes";
import {useRef,useState} from "react";
import {call,newKey,UUID_RE} from "../../lib/hr/client";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel,safetyLabel} from "../../lib/hr/i18n";
import {DetailPanel} from "../ui/DetailPanel";
import {InFrontDialog} from "../dashboards/kit";
import {SwapAsk,SwapList,useSwapAskReason} from "./Swaps";
import {DwBar,DwCard,DwChips,DwEmpty,DwField,DwNote,DwPages,DwPill,DwRoot,DwRow,DwSelect,DwTable,DwTools,DwWho,pillTone} from "./dw/Dw";
import {PrintListButton} from "./HrPrint";
import {facilityDayOf} from "../../lib/facility-profile";
import {ActionButton,M24,ActionError,FailureView,fmtDay,fmtTime,HrFrame,HrHeadActions,Loading,Notice,toneFor,useHr,useLoad,useStatusCounts} from "./ui";
import {PrintListLink} from "../print-lists/PrintListLink";
import {departmentName} from "../../lib/service-names";

const STATUSES=["DRAFT","SUBMITTED","PUBLISHED","SUPERSEDED","REJECTED"] as const;

function Inner(){
 const {t,lang,caps}=useHr();
 const seesStaff=useMayRead("hrStaff"); // the printed duty roster is read with the right to the staff files
 // The forms are offered to those who make rosters only; the service checks again.
 const makes=caps.phase!=="loading"&&caps.can(M24.rosterManage)!==false;
 const [dept,setDept]=useState("");const [status,setStatus]=useState("");const [page,setPage]=useState(0);
 const [sel,setSel]=useState<string|null>(null);
 /** The form open in front of the lists: a new roster, a shift template, or the minimum cover of a department. */
 const [form,setForm]=useState<null|"new"|"addTemplate"|"coverage">(null);
 const [nr,setNr]=useState({dept:"",start:"",end:""});
 const [sh,setSh]=useState({template:"",staff:"",date:"",ot:false});
 const [tp,setTp]=useState({code:"",start:"07:00",minutes:null as string|null});const suggested=useFacilityNumber("/api/hr/proxy/facility-settings","shift_template_minutes"),minutes=tp.minutes??(suggested===null?"":String(suggested));const [cov,setCov]=useState({dept:"",template:"",min:"1"});
 const [note,setNote]=useState("");const [rejecting,setRejecting]=useState(false);
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const [chk,setChk]=useState<any>(null);const [swapTick,setSwapTick]=useState(0);const [swapFor,setSwapFor]=useState<any>(null);const swapReason=useSwapAskReason();
 const key=useRef(newKey());
 const org=useLoad<any>(s=>call("GET","organisation",{signal:s}),[]);
 const tpls=useLoad<any[]>(s=>call("GET","shift-templates",{signal:s}),[done]);
 const list=useLoad<Page<any>>(s=>call("GET","rosters",{signal:s,query:{departmentId:dept||undefined,status:status||undefined,page,size:25}}),[dept,status,page,done],true);
 const counts=useStatusCounts("rosters",STATUSES,{departmentId:dept||undefined},[dept,done]);
 const detail=useLoad<any>(s=>sel?call("GET",`rosters/${sel}`,{signal:s}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[sel,done]);
 const r=sel?detail.data:undefined;
 const deptName=(code:string)=>departmentName((org.data?.departments??[]).find((d:any)=>d.code===code)?.name||code,lang);
 // one roster comes with the id of its department, a line of the list with its code
 const deptOf=(x:any):string=>departmentName((org.data?.departments??[]).find((d:any)=>d.id===x.departmentId||d.code===x.departmentCode)?.name??list.data?.items.find((i:any)=>i.id===x.id)?.departmentName??x.departmentCode,lang)??t("common.department");
 const rosterName=r?`${deptOf(r)} · ${fmtDay(r.periodStart)} → ${fmtDay(r.periodEnd)}`:undefined;

 async function run<T>(fn:()=>Promise<Result<T>>,ok?:(d:T)=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);setChk(null);   // an earlier check does not describe a changed roster
  const res=await fn();setBusy(false);
  if(!res.ok){setFailure(res);if(res.code==="stale_version")detail.reload();return;}
  ok?.(res.data);
 }
 const why=(allowed:string[]):string|null=>!r?t("disabled.select"):allowed.includes(r.status)?null:t("disabled.status",{status:enumLabel(lang,"roster",r.status)});
 const newReason=!UUID_RE.test(nr.dept)||!nr.start||!nr.end||nr.end<nr.start?t("disabled.input"):null;
 const shiftReason=why(["DRAFT"])??(!UUID_RE.test(sh.template)||!sh.date||(sh.staff!==""&&!UUID_RE.test(sh.staff))?t("disabled.input"):null);

 // Refused the rosters means refused everything on this page (same rule in the service): said once, without empty cards and forms.
 if(list.phase==="failed"&&list.failure?.status===403)return <DwCard title={t("ro.list")}><FailureView failure={list.failure} onRetry={list.reload}/></DwCard>;

 return <>
 {/* Page actions: in the page head, right of the title. The main one is filled, the others outlined. */}
 <HrHeadActions>
  {seesStaff&&<PrintListLink list="duty-roster" className="button-secondary b" label={["Print duty roster","Imprimer le planning"]}/>}
  {makes&&<button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("new");}}><CalendarPlus aria-hidden="true"/><span>{t("ro.new")}</span></button>}
  {makes&&<button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("addTemplate");}}><Plus aria-hidden="true"/><span>{t("ro.addTemplate")}</span></button>}
  {makes&&<button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("coverage");}}><ShieldCheck aria-hidden="true"/><span>{t("ro.coverage")}</span></button>}
 </HrHeadActions>
 <SwapList version={swapTick}/>
 <div className="cx-grid2">
  <DwCard title={t("ro.list")}>
   <DwChips label={t("common.status")} value={status} onChange={x=>{setStatus(x);setPage(0);}}
    chips={[{key:"",label:t("common.any")},...STATUSES.map(x=>({key:x as string,label:enumLabel(lang,"roster",x),count:counts[x]}))]}/>
   <DwBar filters={<DwSelect label={t("common.department")} value={dept} onChange={v=>{setDept(v);setPage(0);}}>
    <option value="">{t("common.any")}</option>{(org.data?.departments??[]).map((d:any)=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</DwSelect>}
    count={list.data?`${list.data.items.length} / ${list.data.total}`:undefined}/>
   <div aria-busy={list.phase==="loading"}>
    {list.phase==="loading"&&!list.data&&<Loading/>}
    {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
    {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<DwEmpty>{t("state.empty")}</DwEmpty>}
    {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
     <DwTable label={t("ro.list")} keys={list.data.items.map((x:any)=>x.id)} cols={[t("common.department"),t("common.date"),t("common.status"),t("common.actions")]}
      rows={list.data.items.map((x:any)=>[
       <b>{deptName(x.departmentCode)}</b>,
       <>{fmtDay(x.periodStart)} → {fmtDay(x.periodEnd)}<small>{t("ro.revision",{n:x.revision})}</small></>,
       <DwPill tone={pillTone(toneFor(x.status))}>{enumLabel(lang,"roster",x.status)}</DwPill>,
       <button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setSel(x.id);setChk(null);setFailure(null);setRejecting(false);setSwapFor(null);}}><FolderOpen aria-hidden="true"/><span>{lang==="fr"?"Ouvrir le planning":"Open roster"}</span></button>])}/>
     <DwPages page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage} previous={t("common.previous")} next={t("common.next")}/></>}
   </div>
  </DwCard>
  <DwCard title={t("ro.templates")}>
   {makes&&org.phase==="failed"&&org.failure&&<FailureView failure={org.failure} onRetry={org.reload}/>}
   {tpls.phase==="loading"&&!tpls.data&&<Loading/>}
   {tpls.phase==="failed"&&tpls.failure&&<FailureView failure={tpls.failure} onRetry={tpls.reload}/>}
   {tpls.phase==="ready"&&tpls.data?.length===0&&<DwEmpty>{t("common.noneYet")}</DwEmpty>}
   {(tpls.data??[]).length>0&&<DwTable label={t("ro.templates")} keys={(tpls.data??[]).map((x:any)=>x.id)} cols={[t("ro.templateCode"),t("pr.colTime"),t("ro.minutes")]}
    rows={(tpls.data??[]).map((x:any)=>[<b>{x.code}</b>,String(x.startTime).slice(0,5),String(x.durationMinutes)])}/>}
  </DwCard>
 </div>
 {/* The forms of the page open in front of the lists, from the buttons of the page head: none stands under a list. */}
 <InFrontDialog open={makes&&form==="new"} onClose={()=>setForm(null)} title={t("ro.new")} icon={CalendarPlus} lang={lang} busy={busy}>
  {form==="new"&&<ActionError failure={failure}/>}
  <form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
    <DwField required label={t("common.department")}><select value={nr.dept} onChange={e=>{setNr({...nr,dept:e.target.value});key.current=newKey();}}>
     <option value="">-</option>{(org.data?.departments??[]).map((d:any)=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></DwField>
    <DwField required label={t("ro.periodStart")}><DateInput type="date" value={nr.start} onChange={e=>{setNr({...nr,start:e.target.value});key.current=newKey();}}/></DwField>
    <DwField required label={t("ro.periodEnd")}><DateInput type="date" value={nr.end} onChange={e=>{setNr({...nr,end:e.target.value});key.current=newKey();}}/></DwField>
    <DwRow><ActionButton need={M24.rosterManage} icon={CalendarPlus} tone="primary" label={t("ro.create")} reason={newReason} busy={busy}
     onClick={()=>void run<any>(()=>call("POST","rosters",{key:key.current,body:{departmentId:nr.dept,periodStart:nr.start,periodEnd:nr.end}}),d=>{key.current=newKey();setForm(null);setSel(d.id);setDone(t("ro.create"));})}/></DwRow>
  </form>
 </InFrontDialog>
 <InFrontDialog open={makes&&form==="addTemplate"} onClose={()=>setForm(null)} title={t("ro.addTemplate")} icon={Plus} lang={lang} busy={busy}>
  {form==="addTemplate"&&<ActionError failure={failure}/>}
  <form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
    <DwField required label={t("ro.templateCode")}><input value={tp.code} maxLength={32} onChange={e=>setTp({...tp,code:e.target.value.trim().toUpperCase()})}/></DwField>
    <DwField required label={t("ro.start")}><DateInput type="time" value={tp.start} onChange={e=>setTp({...tp,start:e.target.value.trim()})}/></DwField>
    <DwField required label={t("ro.minutes")}><input inputMode="numeric" value={minutes} onChange={e=>setTp({...tp,minutes:e.target.value.trim()})}/></DwField>
    <DwRow><ActionButton need={M24.rosterManage} icon={Plus} tone="primary" label={t("ro.addTemplate")} busy={busy} reason={/^[A-Z0-9_-]{1,32}$/.test(tp.code)&&/^\d{2}:\d{2}$/.test(tp.start)&&/^\d{2,3}$/.test(minutes)?null:t("disabled.input")}
     onClick={()=>void run(()=>call("POST","shift-templates",{body:{code:tp.code,startTime:tp.start,durationMinutes:Number(minutes)}}),()=>{setTp({...tp,code:""});setForm(null);setDone(t("ro.addTemplate"));})}/></DwRow>
  </form>
 </InFrontDialog>
 <InFrontDialog open={makes&&form==="coverage"} onClose={()=>setForm(null)} title={t("ro.coverage")} icon={ShieldCheck} lang={lang} busy={busy}>
  {form==="coverage"&&<ActionError failure={failure}/>}
  <form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
    <DwField required label={t("common.department")}><select value={cov.dept} onChange={e=>setCov({...cov,dept:e.target.value})}><option value="">-</option>{(org.data?.departments??[]).map((d:any)=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></DwField>
    <DwField required label={t("ro.template")}><select value={cov.template} onChange={e=>setCov({...cov,template:e.target.value})}><option value="">-</option>{(tpls.data??[]).filter((x:any)=>!x.retired).map((x:any)=><option key={x.id} value={x.id}>{x.code}</option>)}</select></DwField>
    <DwField required label={t("ro.minStaff")}><input inputMode="numeric" value={cov.min} onChange={e=>setCov({...cov,min:e.target.value.trim()})}/></DwField>
    <DwRow><ActionButton need={M24.rosterManage} icon={Save} tone="primary" label={t("ro.setCoverage")} busy={busy} reason={UUID_RE.test(cov.dept)&&UUID_RE.test(cov.template)&&/^\d{1,3}$/.test(cov.min)?null:t("disabled.input")}
     onClick={()=>void run(()=>call("POST","coverage",{body:{departmentId:cov.dept,templateId:cov.template,minStaff:Number(cov.min)}}),()=>{setForm(null);setDone(t("ro.setCoverage"));})}/></DwRow>
  </form>
 </InFrontDialog>
 {!sel&&!form&&(failure||done)&&<div>
  <ActionError failure={failure} onReload={()=>{detail.reload();setFailure(null);}}/>
  {done&&<Notice>{done}</Notice>}
 </div>}
 {/* The chosen roster opens in front of the list, not below it. */}
 <DetailPanel open={!!sel} onClose={()=>{setSel(null);setRejecting(false);setChk(null);setSwapFor(null);}} title={rosterName??t("ro.list")} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
  <DwRoot n={9}>
   <ActionError failure={failure} onReload={()=>{detail.reload();setFailure(null);}}/>
   {done&&<Notice>{done}</Notice>}
   <section aria-label={t("ro.shifts")} aria-live="polite">
    {sel&&detail.phase==="loading"&&!r&&<Loading/>}
    {sel&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
    {r&&<>
     <div className="ch"><h2><DwPill tone={pillTone(toneFor(r.status))}>{enumLabel(lang,"roster",r.status)}</DwPill> {fmtDay(r.periodStart)} → {fmtDay(r.periodEnd)} · {t("ro.revision",{n:r.revision})}</h2></div>
     <DwTools>
      <ActionButton icon={ListChecks} label={t("ro.check")} reason={r?null:t("disabled.select")} busy={busy} onClick={()=>void run<any>(()=>call("GET",`rosters/${r.id}/check`),d=>setChk(d))}/>
      <ActionButton need={M24.rosterManage} icon={Send} tone="primary" label={t("ro.submit")} confirmFor={rosterName} reason={why(["DRAFT"])} busy={busy} onClick={()=>void run(()=>call("POST",`rosters/${r.id}/submit`,{body:{expectedVersion:r.version}}),()=>setDone(t("ro.submit")))}/>
      {/* Drawing 9 "Copy last week": the server copies last week's published shifts into this draft (POST rosters/{id}/copy-last-week). */}
      <ActionButton need={M24.rosterManage} icon={Copy} label={t("ro.copyWeek")} reason={why(["DRAFT"])} busy={busy} onClick={()=>void run(()=>call("POST",`rosters/${r.id}/copy-last-week`,{body:{expectedVersion:r.version}}),()=>setDone(t("ro.copied")))}/>
      {/* The person who made the roster does not publish it, unless the hospital chose one person (singlePersonAllowed, stamped on the roster): the server and the database refuse it too (roster_reviewer_independent); createdByMe comes from GET rosters/{id}. */}
      <ActionButton need={M24.rosterReview} icon={CalendarCheck} label={t("ro.publish")} confirmFor={rosterName} reason={why(["SUBMITTED"])??(r.createdByMe===true&&r.singlePersonAllowed!==true?t("ro.selfSubmitted"):null)} busy={busy} onClick={()=>void run(()=>call("POST",`rosters/${r.id}/review`,{body:{expectedVersion:r.version,approve:true}}),()=>setDone(t("ro.publish")))}/>
      <ActionButton need={M24.rosterReview} icon={X} label={t("common.reject")} tone="danger" reason={why(["SUBMITTED"])} onClick={()=>setRejecting(true)}/>
      <ActionButton need={M24.rosterManage} icon={Pencil} label={t("ro.revise")} reason={why(["PUBLISHED","REJECTED"])} busy={busy} onClick={()=>void run<any>(()=>call("POST",`rosters/${r.id}/revise`,{body:{expectedVersion:r.version}}),d=>{setSel(d.id);setDone(t("ro.revise"));})}/>
      <PrintListButton title={`${t("pr.roster")} ${rosterName??""}`} columns={[t("common.date"),t("pr.colShift"),t("pr.colTime"),t("pr.colStaff")]}
       load={()=>(r.shifts??[]).map((x:any)=>[fmtDay(facilityDayOf(x.startsAt)??String(x.startsAt).slice(0,10)),x.templateCode,`${fmtTime(lang,x.startsAt)} - ${fmtTime(lang,x.endsAt)}`,x.staffId?`${x.familyName} ${x.staffNumber}`:t("ro.vacancy")])}/>
     </DwTools>
     {rejecting&&<form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
      <DwField required label={t("ro.reviewNote")}><input autoFocus maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></DwField>
      <DwRow><ActionButton need={M24.rosterReview} icon={X} label={t("common.reject")} tone="danger" busy={busy} reason={note.trim()?null:t("err.reason_required")}
       onClick={()=>void run(()=>call("POST",`rosters/${r.id}/review`,{body:{expectedVersion:r.version,approve:false,note:note.trim()}}),()=>{setRejecting(false);setNote("");setDone(t("common.reject"));})}/>
       <button type="button" className="button-secondary b" onClick={()=>setRejecting(false)}><X aria-hidden="true"/><span>{t("common.cancel")}</span></button></DwRow></form>}
     {chk&&<DwNote tone={chk.ok?"ok":"warn"}>
      <div><strong>{chk.ok?t("ro.ok"):t("ro.problems")}</strong> · {t("ro.vacancies",{n:chk.vacancies})}
      {chk.problems.length>0&&<ul>{chk.problems.map((p:string)=><li key={p}>{safetyLabel(lang,p.replace(/:[0-9a-f-]{36}.*$/,""))}</li>)}</ul>}</div></DwNote>}
     {/* Drawing 9 "Cover warning": days and shifts below the department minimum, counted by the server check (GET rosters/{id}/check, field cover). */}
     {chk&&Array.isArray(chk.cover)&&chk.cover.length>0&&<DwCard title={t("ro.coverage")}>
      <DwTable label={t("ro.coverage")} keys={chk.cover.map((c:any)=>`${c.day}|${c.templateCode}`)} cols={[t("ro.day"),t("ro.shift"),t("ro.onDuty"),t("ro.minimum")]}
       rows={chk.cover.map((c:any)=>[fmtDay(c.day),c.templateCode,String(c.onDuty),String(c.minimum)])}/></DwCard>}
     <h3>{t("ro.shifts")}</h3>
     {(r.shifts??[]).length===0?<DwEmpty>{t("state.empty")}</DwEmpty>:<DwTable label={t("ro.shifts")} keys={r.shifts.map((x:any)=>x.id)} cols={[t("pr.colShift"),t("pr.colTime"),t("pr.colStaff"),t("common.actions")]}
      rows={r.shifts.map((x:any)=>[
       <b>{x.templateCode}</b>,
       `${fmtTime(lang,x.startsAt)} → ${fmtTime(lang,x.endsAt)}`,
       <>{x.staffId?<DwWho name={x.familyName} sub={x.staffNumber}/>:<DwPill tone="warn">{t("ro.vacancy")}</DwPill>}{x.overtime&&<DwPill tone={x.overtimeAuthorizedBy?"ok":"urg"}>{t("ro.overtime")}</DwPill>}</>,
       <DwRow>
        <ActionButton need={M24.overtimeAuthorize} icon={ShieldCheck} label={t("ro.authorize")} confirmFor={`${x.familyName??t("ro.vacancy")} · ${fmtTime(lang,x.startsAt)}`} busy={busy} reason={!x.overtime?t("disabled.input"):x.overtimeAuthorizedBy?t("ro.ok"):why(["DRAFT","SUBMITTED"])} onClick={()=>void run(()=>call("POST",`shifts/${x.id}/overtime-authorization`,{body:{}}),()=>setDone(t("ro.authorize")))}/>
        <ActionButton need={M24.rosterManage} icon={Trash2} tone="danger" label={t("ro.remove")} confirmFor={`${x.familyName??t("ro.vacancy")} · ${fmtTime(lang,x.startsAt)}`} busy={busy} reason={why(["DRAFT"])} onClick={()=>void run(()=>call("POST",`shifts/${x.id}/remove`,{body:{}}),()=>setDone(t("ro.remove")))}/>
        {x.staffId&&["DRAFT","SUBMITTED","PUBLISHED"].includes(r.status)&&<ActionButton icon={ArrowRightLeft} label={t("sw.request")} reason={swapReason} onClick={()=>setSwapFor(x)}/>}
       </DwRow>])}/>}
     {swapFor&&<SwapAsk key={swapFor.id} shift={swapFor} onClose={()=>setSwapFor(null)} onSent={()=>{setSwapFor(null);setSwapTick(n=>n+1);setDone(t("sw.sent"));}}/>}
     {makes&&<form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
      <h3>{t("ro.addShift")}</h3>
      <DwField required label={t("ro.template")}><select value={sh.template} onChange={e=>setSh({...sh,template:e.target.value})}><option value="">-</option>{(tpls.data??[]).filter((x:any)=>!x.retired).map((x:any)=><option key={x.id} value={x.id}>{x.code}</option>)}</select></DwField>
      <DwField required label={t("common.date")}><DateInput type="date" value={sh.date} onChange={e=>setSh({...sh,date:e.target.value})}/></DwField>
      <StaffPicker key={sel} id="as-q" label={t("ro.staffOpt")} status="ACTIVE" value={sh.staff} onQuery={()=>setSh(x=>({...x,staff:""}))} onPick={x=>setSh(v=>({...v,staff:x.id}))}/>
      <DwField label={t("ro.isOvertime")}><input type="checkbox" checked={sh.ot} onChange={e=>setSh({...sh,ot:e.target.checked})}/></DwField>
      <DwRow><ActionButton need={M24.rosterManage} icon={CalendarPlus} label={t("ro.add")} reason={shiftReason} busy={busy}
       onClick={()=>void run(()=>call("POST",`rosters/${r.id}/shifts`,{body:{templateId:sh.template,staffId:sh.staff||null,date:sh.date,overtime:sh.ot}}),()=>setDone(t("ro.add")))}/></DwRow>
     </form>}
    </>}
   </section>
  </DwRoot>
 </DetailPanel>
 </>;
}
// Drawing 9 leave settings: the self-approval rule is shown as a fixed line, never a toggle (AGENTS 5); the leave service refuses it on the server.
function Settings(){const {t,lang}=useHr();const may=useMayRead("hrRosters");if(!may)return null;return <><p role="note"><strong>{t("lv.selfRule")}</strong></p><ModuleSettingsPanel base="/api/hr/proxy/facility-settings" lang={lang}/><SettingProposals base="/api/hr/proxy/facility-settings" lang={lang}/></>;}
export function Roster({lead}:{lead?:{en:string;fr:string}}={}){return <HrFrame screen="M24-S03" intro="ro.intro" lead={lead} drawn={9} icon={CalendarDays}><Inner/><Settings/></HrFrame>;}

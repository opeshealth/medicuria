"use client";
import {FormSection,RequiredNote,CheckField} from "../dashboards/kit/Form";
import {TabList,TabPanel} from "../dashboards/kit";
import {CalendarCheck,CalendarPlus,ListChecks,Pencil,Plus,Save,Send,ShieldCheck,Trash2,X} from "lucide-react";
import {StaffPicker} from "./StaffPicker";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {SettingProposals} from "../operations/SettingProposals";
import {useFacilityNumber} from "../../lib/settings/use-facility-codes";
import {useRef,useState} from "react";
import {call,newKey,UUID_RE} from "../../lib/hr/client";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel,safetyLabel} from "../../lib/hr/i18n";
import {DetailPanel} from "../ui/DetailPanel";
import {ActionButton,M24,ActionError,Badge,Empty,FailureView,Field,fmtDay,fmtTime,HrFrame,Loading,Notice,Pager,styles,toneFor,useHr,useLoad,useStatusCounts} from "./ui";

const STATUSES=["DRAFT","SUBMITTED","PUBLISHED","SUPERSEDED","REJECTED"] as const;

function Inner(){
 const {t,lang}=useHr();
 const [dept,setDept]=useState("");const [status,setStatus]=useState("");const [page,setPage]=useState(0);
 const [sel,setSel]=useState<string|null>(null);
 const [nr,setNr]=useState({dept:"",start:"",end:""});
 const [sh,setSh]=useState({template:"",staff:"",date:"",ot:false});
 const [tp,setTp]=useState({code:"",start:"07:00",minutes:null as string|null});const suggested=useFacilityNumber("/api/hr/proxy/facility-settings","shift_template_minutes"),minutes=tp.minutes??(suggested===null?"":String(suggested));const [cov,setCov]=useState({dept:"",template:"",min:"1"});
 const [note,setNote]=useState("");const [rejecting,setRejecting]=useState(false);
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const [chk,setChk]=useState<any>(null);
 const key=useRef(newKey());
 const org=useLoad<any>(s=>call("GET","organisation",{signal:s}),[]);
 const tpls=useLoad<any[]>(s=>call("GET","shift-templates",{signal:s}),[done]);
 const list=useLoad<Page<any>>(s=>call("GET","rosters",{signal:s,query:{departmentId:dept||undefined,status:status||undefined,page,size:25}}),[dept,status,page,done],true);
 const counts=useStatusCounts("rosters",STATUSES,{departmentId:dept||undefined},[dept,done]);
 const detail=useLoad<any>(s=>sel?call("GET",`rosters/${sel}`,{signal:s}):Promise.resolve({ok:false,kind:"notfound",status:0,code:"none",details:[]} as Failure),[sel,done]);
 const r=sel?detail.data:undefined;
 const deptName=(code:string)=>(org.data?.departments??[]).find((d:any)=>d.code===code)?.name||code;
 const rosterName=r?`${deptName(r.departmentCode)} · ${fmtDay(r.periodStart)} → ${fmtDay(r.periodEnd)}`:undefined;

 async function run<T>(fn:()=>Promise<Result<T>>,ok?:(d:T)=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);
  const res=await fn();setBusy(false);
  if(!res.ok){setFailure(res);if(res.code==="stale_version")detail.reload();return;}
  ok?.(res.data);
 }
 const why=(allowed:string[]):string|null=>!r?t("disabled.select"):allowed.includes(r.status)?null:t("disabled.status",{status:enumLabel(lang,"roster",r.status)});
 const newReason=!UUID_RE.test(nr.dept)||!nr.start||!nr.end||nr.end<nr.start?t("disabled.input"):null;
 const shiftReason=why(["DRAFT"])??(!UUID_RE.test(sh.template)||!sh.date||(sh.staff!==""&&!UUID_RE.test(sh.staff))?t("disabled.input"):null);

 return <>
 <div className={styles.cols}>
  <div>
   <section className={styles.panel} aria-label={t("ro.list")}>
    <h2>{t("ro.list")}</h2>
    <div className={styles.filters}>
     <Field id="rl-d" label={t("common.department")}><select id="rl-d" value={dept} onChange={e=>{setDept(e.target.value);setPage(0);}}>
      <option value="">{t("common.any")}</option>{(org.data?.departments??[]).map((d:any)=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></Field>
    </div>
    <TabList idPrefix="ro-status" label={t("common.status")} active={status} onChange={x=>{setStatus(x);setPage(0);}}
     tabs={[{key:"",label:t("common.any")},...STATUSES.map(x=>({key:x as string,label:enumLabel(lang,"roster",x),count:counts[x]}))]}/>
    <TabPanel idPrefix="ro-status" tabKey={status} active>
    <div aria-busy={list.phase==="loading"}>
     {list.phase==="loading"&&!list.data&&<Loading/>}
     {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
     {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
     {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
      <ul className={styles.list}>{list.data.items.map((x:any)=><li key={x.id}>
       <button type="button" className={styles.row} aria-haspopup="dialog" onClick={()=>{setSel(x.id);setChk(null);setFailure(null);setRejecting(false);}}>
        <span><Badge tone={toneFor(x.status)}>{enumLabel(lang,"roster",x.status)}</Badge> <strong>{deptName(x.departmentCode)}</strong> · {fmtDay(x.periodStart)} → {fmtDay(x.periodEnd)}</span>
        <span className={styles.hint}>{t("ro.revision",{n:x.revision})}</span></button></li>)}</ul>
      <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
    </div>
    </TabPanel>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("ro.new")} columns={2}>
     <Field id="rn-d" required label={t("common.department")} wide><select id="rn-d" value={nr.dept} onChange={e=>{setNr({...nr,dept:e.target.value});key.current=newKey();}}>
      <option value="">—</option>{(org.data?.departments??[]).map((d:any)=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></Field>
     <Field id="rn-s" required label={t("ro.periodStart")}><input id="rn-s" type="date" value={nr.start} onChange={e=>{setNr({...nr,start:e.target.value});key.current=newKey();}}/></Field>
     <Field id="rn-e" required label={t("ro.periodEnd")}><input id="rn-e" type="date" value={nr.end} onChange={e=>{setNr({...nr,end:e.target.value});key.current=newKey();}}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.rosterManage} icon={CalendarPlus} label={t("ro.create")} reason={newReason} busy={busy}
     onClick={()=>void run<any>(()=>call("POST","rosters",{key:key.current,body:{departmentId:nr.dept,periodStart:nr.start,periodEnd:nr.end}}),d=>{key.current=newKey();setSel(d.id);setDone(t("ro.create"));})}/></div></form>
   </section>
   <section className={styles.panel} aria-label={t("ro.templates")}>
    <h2>{t("ro.templates")}</h2>
    {org.phase==="failed"&&org.failure&&<FailureView failure={org.failure} onRetry={org.reload}/>}
    {tpls.phase==="loading"&&!tpls.data&&<Loading/>}
    {tpls.phase==="failed"&&tpls.failure&&<FailureView failure={tpls.failure} onRetry={tpls.reload}/>}
    {tpls.phase==="ready"&&tpls.data?.length===0&&<Empty message="common.noneYet"/>}
    <ul className={styles.list}>{(tpls.data??[]).map((x:any)=><li key={x.id} className={styles.card}><span className={styles.mono}>{x.code}</span> {String(x.startTime).slice(0,5)} · {x.durationMinutes} min</li>)}</ul>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("ro.addTemplate")} columns={2}>
     <Field id="tp-c" required label={t("ro.templateCode")}><input id="tp-c" value={tp.code} maxLength={32} onChange={e=>setTp({...tp,code:e.target.value.trim().toUpperCase()})}/></Field>
     <Field id="tp-s" required label={t("ro.start")}><input id="tp-s" type="time" value={tp.start} onChange={e=>setTp({...tp,start:e.target.value.trim()})}/></Field>
     <Field id="tp-m" required label={t("ro.minutes")}><input id="tp-m" inputMode="numeric" value={minutes} onChange={e=>setTp({...tp,minutes:e.target.value.trim()})}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.rosterManage} icon={Plus} label={t("ro.addTemplate")} busy={busy} reason={/^[A-Z0-9_-]{1,32}$/.test(tp.code)&&/^\d{2}:\d{2}$/.test(tp.start)&&/^\d{2,3}$/.test(minutes)?null:t("disabled.input")}
     onClick={()=>void run(()=>call("POST","shift-templates",{body:{code:tp.code,startTime:tp.start,durationMinutes:Number(minutes)}}),()=>{setTp({...tp,code:""});setDone(t("ro.addTemplate"));})}/></div></form>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("ro.coverage")} columns={2}>
     <Field id="cv-d" required label={t("common.department")}><select id="cv-d" value={cov.dept} onChange={e=>setCov({...cov,dept:e.target.value})}><option value="">—</option>{(org.data?.departments??[]).map((d:any)=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></Field>
     <Field id="cv-t" required label={t("ro.template")}><select id="cv-t" value={cov.template} onChange={e=>setCov({...cov,template:e.target.value})}><option value="">—</option>{(tpls.data??[]).map((x:any)=><option key={x.id} value={x.id}>{x.code}</option>)}</select></Field>
     <Field id="cv-m" required label={t("ro.minStaff")}><input id="cv-m" inputMode="numeric" value={cov.min} onChange={e=>setCov({...cov,min:e.target.value.trim()})}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.rosterManage} icon={Save} label={t("ro.setCoverage")} busy={busy} reason={UUID_RE.test(cov.dept)&&UUID_RE.test(cov.template)&&/^\d{1,3}$/.test(cov.min)?null:t("disabled.input")}
     onClick={()=>void run(()=>call("POST","coverage",{body:{departmentId:cov.dept,templateId:cov.template,minStaff:Number(cov.min)}}),()=>setDone(t("ro.setCoverage")))}/></div></form>
   </section>
  </div>

  {!sel&&(failure||done)&&<div>
   <ActionError failure={failure} onReload={()=>{detail.reload();setFailure(null);}}/>
   {done&&<Notice>{done}</Notice>}
  </div>}
 </div>
 {/* The chosen roster opens in front of the list, not below it. */}
 <DetailPanel open={!!sel} onClose={()=>{setSel(null);setRejecting(false);setChk(null);}} title={rosterName??t("ro.list")} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
  <div className={styles.cols}><div>
   <ActionError failure={failure} onReload={()=>{detail.reload();setFailure(null);}}/>
   {done&&<Notice>{done}</Notice>}
   <section className={styles.panel} aria-label={t("ro.shifts")} aria-live="polite">
    {sel&&detail.phase==="loading"&&!r&&<Loading/>}
    {sel&&detail.phase==="failed"&&detail.failure&&<FailureView failure={detail.failure} onRetry={detail.reload}/>}
    {r&&<>
     <h2><Badge tone={toneFor(r.status)}>{enumLabel(lang,"roster",r.status)}</Badge> {fmtDay(r.periodStart)} → {fmtDay(r.periodEnd)} · {t("ro.revision",{n:r.revision})}</h2>
     <div className={styles.actions}>
      <ActionButton icon={ListChecks} label={t("ro.check")} reason={r?null:t("disabled.select")} busy={busy} onClick={()=>void run<any>(()=>call("GET",`rosters/${r.id}/check`),d=>setChk(d))}/>
      <ActionButton need={M24.rosterManage} icon={Send} tone="primary" label={t("ro.submit")} confirmFor={rosterName} reason={why(["DRAFT"])} busy={busy} onClick={()=>void run(()=>call("POST",`rosters/${r.id}/submit`,{body:{expectedVersion:r.version}}),()=>setDone(t("ro.submit")))}/>
      <ActionButton need={M24.rosterReview} icon={CalendarCheck} label={t("ro.publish")} confirmFor={rosterName} reason={why(["SUBMITTED"])} busy={busy} onClick={()=>void run(()=>call("POST",`rosters/${r.id}/review`,{body:{expectedVersion:r.version,approve:true}}),()=>setDone(t("ro.publish")))}/>
      <ActionButton need={M24.rosterReview} icon={X} label={t("common.reject")} tone="danger" reason={why(["SUBMITTED"])} onClick={()=>setRejecting(true)}/>
      <ActionButton need={M24.rosterManage} icon={Pencil} label={t("ro.revise")} reason={why(["PUBLISHED"])} busy={busy} onClick={()=>void run<any>(()=>call("POST",`rosters/${r.id}/revise`,{body:{expectedVersion:r.version}}),d=>{setSel(d.id);setDone(t("ro.revise"));})}/>
     </div>
     {rejecting&&<div className={styles.formGrid}>
      <Field id="rr-n" required label={t("ro.reviewNote")} wide><input id="rr-n" autoFocus maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></Field>
      <div className={styles.actions}><ActionButton need={M24.rosterReview} icon={X} label={t("common.reject")} tone="danger" busy={busy} reason={note.trim()?null:t("err.reason_required")}
       onClick={()=>void run(()=>call("POST",`rosters/${r.id}/review`,{body:{expectedVersion:r.version,approve:false,note:note.trim()}}),()=>{setRejecting(false);setNote("");setDone(t("common.reject"));})}/>
       <button type="button" className="button-secondary" onClick={()=>setRejecting(false)}><X aria-hidden="true" className="icon-md"/>{t("common.cancel")}</button></div></div>}
     {chk&&<div className={`${styles.banner} ${chk.ok?styles.bannerOk:styles.bannerWarn}`} role="status">
      <strong>{chk.ok?t("ro.ok"):t("ro.problems")}</strong> · {t("ro.vacancies",{n:chk.vacancies})}
      {chk.problems.length>0&&<ul>{chk.problems.map((p:string)=><li key={p}>{safetyLabel(lang,p.replace(/:[0-9a-f-]{36}.*$/,""))}</li>)}</ul>}</div>}
     <h3>{t("ro.shifts")}</h3>
     {(r.shifts??[]).length===0?<Empty/>:<ul className={styles.list}>{r.shifts.map((x:any)=><li key={x.id} className={styles.card}>
      <strong>{x.templateCode}</strong> · {fmtTime(lang,x.startsAt)} → {fmtTime(lang,x.endsAt)}
      <div>{x.staffId?<>{x.familyName} <span className={styles.mono}>{x.staffNumber}</span></>:<Badge tone="warn">{t("ro.vacancy")}</Badge>}{x.overtime&&<> <Badge tone={x.overtimeAuthorizedBy?"ok":"danger"}>{t("ro.overtime")}</Badge></>}</div>
      <div className={styles.actions}>
       <ActionButton need={M24.overtimeAuthorize} icon={ShieldCheck} label={t("ro.authorize")} confirmFor={`${x.familyName??t("ro.vacancy")} · ${fmtTime(lang,x.startsAt)}`} busy={busy} reason={!x.overtime?t("disabled.input"):x.overtimeAuthorizedBy?t("ro.ok"):why(["DRAFT","SUBMITTED"])} onClick={()=>void run(()=>call("POST",`shifts/${x.id}/overtime-authorization`,{body:{}}),()=>setDone(t("ro.authorize")))}/>
       <ActionButton need={M24.rosterManage} icon={Trash2} tone="danger" label={t("ro.remove")} confirmFor={`${x.familyName??t("ro.vacancy")} · ${fmtTime(lang,x.startsAt)}`} busy={busy} reason={why(["DRAFT"])} onClick={()=>void run(()=>call("POST",`shifts/${x.id}/remove`,{body:{}}),()=>setDone(t("ro.remove")))}/>
      </div></li>)}</ul>}
     <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("ro.addShift")} columns={2}>
      <Field id="as-t" required label={t("ro.template")}><select id="as-t" value={sh.template} onChange={e=>setSh({...sh,template:e.target.value})}><option value="">—</option>{(tpls.data??[]).map((x:any)=><option key={x.id} value={x.id}>{x.code}</option>)}</select></Field>
      <Field id="as-d" required label={t("common.date")}><input id="as-d" type="date" value={sh.date} onChange={e=>setSh({...sh,date:e.target.value})}/></Field>
      <StaffPicker key={sel} id="as-q" label={t("ro.staffOpt")} status="ACTIVE" value={sh.staff} onQuery={()=>setSh(x=>({...x,staff:""}))} onPick={x=>setSh(v=>({...v,staff:x.id}))}/>
      <CheckField label={t("ro.isOvertime")} lang={lang} checked={sh.ot} onChange={ot=>setSh({...sh,ot})}/>
     </FormSection>
     <div className={styles.actions}><ActionButton need={M24.rosterManage} icon={CalendarPlus} label={t("ro.add")} reason={shiftReason} busy={busy}
      onClick={()=>void run(()=>call("POST",`rosters/${r.id}/shifts`,{body:{templateId:sh.template,staffId:sh.staff||null,date:sh.date,overtime:sh.ot}}),()=>setDone(t("ro.add")))}/></div></form>
    </>}
   </section>
  </div></div>
 </DetailPanel>
 </>;
}
function Settings(){const {lang}=useHr();return <><ModuleSettingsPanel base="/api/hr/proxy/facility-settings" lang={lang}/><SettingProposals base="/api/hr/proxy/facility-settings" lang={lang}/></>;}
export function Roster({lead}:{lead?:{en:string;fr:string}}={}){return <HrFrame screen="M24-S03" intro="ro.intro" lead={lead}><Inner/><Settings/></HrFrame>;}

"use client";
/** Shift swaps on the roster page (9-hr.html): ask for one, and decide those waiting. Calls the HR service through lib/hr/client; the roster changes
 * only when another person approves. */
import {Check,Send,X} from "lucide-react";
import {useRef,useState} from "react";
import {call,newKey,UUID_RE} from "../../lib/hr/client";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel,safetyLabel} from "../../lib/hr/i18n";
import {notAllowedReason} from "../ui/ActionButton";
import {StaffPicker} from "./StaffPicker";
import {PrintListButton} from "./HrPrint";
import {DwBar,DwCard,DwChips,DwEmpty,DwField,DwNote,DwPages,DwPill,DwRow,DwTable,DwTools,DwWho,pillTone} from "./dw/Dw";
import {facilityDayOf} from "../../lib/facility-profile";
import {ActionButton,ActionError,FailureView,fmtDay,fmtTime,Loading,M24,Notice,toneFor,useHr,useLoad} from "./ui";

const SWAP_STATUSES=["REQUESTED","APPROVED","REJECTED"] as const;
const REASON_MIN=5,REASON_MAX=300;

/** Why the "ask a colleague" action is unavailable to this role, or null. */
export function useSwapAskReason():string|null{
 const {lang,caps}=useHr();
 return caps.can(M24.leaveRequest)===false&&caps.can(M24.rosterManage)===false?notAllowedReason(lang):null;
}

/** "Request a swap" (9-hr drawing): one named shift, one colleague, one reason. Nothing moves until a different person decides. */
export function SwapAsk({shift,onSent,onClose}:{shift:{id:string;staffId:string;templateCode:string;startsAt:string};onSent:()=>void;onClose:()=>void}){
 const {t}=useHr();
 const [colleague,setColleague]=useState("");const [reason,setReason]=useState("");
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);
 const key=useRef(newKey());
 const input=!UUID_RE.test(colleague)||colleague===shift.staffId||reason.trim().length<REASON_MIN||reason.trim().length>REASON_MAX?t("disabled.input"):null;
 /** Sends the request with a key renewed only after a success, so a retry asks once. */
 async function send(){
  if(busy)return;setBusy(true);setFailure(null);
  const res:Result<unknown>=await call("POST","roster-swaps",{key:key.current,body:{staffId:shift.staffId,shiftId:shift.id,colleagueStaffId:colleague,reason:reason.trim()}});
  setBusy(false);
  if(!res.ok){setFailure(res);return;}
  key.current=newKey();onSent();
 }
 return <form className="cx-form" noValidate onSubmit={e=>e.preventDefault()} aria-label={t("sw.request")}>
  <h3>{t("sw.request")}: {shift.templateCode} · {fmtTime("en",shift.startsAt)}</h3>
  <ActionError failure={failure}/>
  <StaffPicker id={`sw-c-${shift.id}`} required label={t("sw.colleague")} status="ACTIVE" value={colleague} onQuery={()=>setColleague("")} onPick={x=>{setColleague(x.id);key.current=newKey();}}/>
  <DwField required label={t("sw.reason")} hint={`${REASON_MIN}-${REASON_MAX}`}><textarea rows={3} maxLength={REASON_MAX} value={reason} onChange={e=>{setReason(e.target.value);key.current=newKey();}}/></DwField>
  <DwRow>
   <ActionButton tone="primary" icon={Send} label={t("sw.send")} busy={busy} reason={input} onClick={()=>void send()}/>
   <button type="button" className="button-secondary b" onClick={onClose}><X aria-hidden="true"/><span>{t("common.cancel")}</span></button>
  </DwRow>
 </form>;
}

/** Swap requests of the facility, newest first, with the independent decision. */
export function SwapList({version}:{version:number}){
 const {t,lang}=useHr();
 const [status,setStatus]=useState<string>("REQUESTED");const [page,setPage]=useState(0);
 const [tick,setTick]=useState(0);
 const [sel,setSel]=useState<string|null>(null);const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);
 const list=useLoad<Page<any>>(s=>call("GET","roster-swaps",{signal:s,query:{status:status||undefined,page,size:10}}),[status,page,tick,version],true);
 /** Approves or refuses a swap; a refusal carries its reason. A request changed meanwhile is read again. */
 async function decide(x:any,approve:boolean){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);
  const res=await call("POST",`roster-swaps/${x.id}/decision`,{body:{expectedVersion:x.version,approve,note:approve?undefined:note.trim()}});
  setBusy(false);
  if(!res.ok){setFailure(res);if(res.code==="stale_version")setTick(n=>n+1);return;}
  setSel(null);setNote("");setDone(t("sw.decided"));setTick(n=>n+1);
 }
 const who=(f:string,g:string,n:string)=>`${f} ${g} (${n})`;
 const picked=list.data?.items.find((x:any)=>x.id===sel);
 return <DwCard title={t("sw.title")}>
  <p className="fnote">{t("sw.intro")}</p>
  <DwTools><PrintListButton title={t("pr.swaps")} columns={[t("common.date"),t("pr.colFrom"),t("pr.colTo"),t("pr.colReason"),t("common.status")]}
   load={async()=>{
    const out:string[][]=[];
    for(let p=0;p<20;p++){
     const res=await call<Page<any>>("GET","roster-swaps",{query:{status:status||undefined,page:p,size:100}});
     if(!res.ok)return res;
     for(const x of res.data.items)out.push([fmtDay(facilityDayOf(x.startsAt)??String(x.startsAt).slice(0,10)),who(x.familyName,x.givenName,x.staffNumber),who(x.colleagueFamilyName,x.colleagueGivenName,x.colleagueStaffNumber),x.reason,enumLabel(lang,"swap",x.status)]);
     if((p+1)*100>=res.data.total)break;
    }
    return out;
   }}/></DwTools>
  <ActionError failure={failure} onReload={()=>{setTick(n=>n+1);setFailure(null);}}/>
  {done&&<Notice>{done}</Notice>}
  <DwChips label={t("sw.status")} value={status} onChange={s=>{setStatus(s);setPage(0);}}
   chips={[{key:"",label:t("common.any")},...SWAP_STATUSES.map(s=>({key:s as string,label:enumLabel(lang,"swap",s)}))]}/>
  <DwBar count={list.data?`${list.data.items.length} / ${list.data.total}`:undefined}/>
  <div aria-busy={list.phase==="loading"}>
   {list.phase==="loading"&&!list.data&&<Loading/>}
   {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
   {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<DwEmpty>{t("sw.none")}</DwEmpty>}
   {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
    <DwTable label={t("sw.title")} keys={list.data.items.map((x:any)=>x.id)} cols={[t("common.date"),t("pr.colFrom"),t("pr.colTo"),t("pr.colReason"),t("common.status"),t("common.actions")]}
     rows={list.data.items.map((x:any)=>[
      <>{fmtDay(facilityDayOf(x.startsAt)??String(x.startsAt).slice(0,10))}<small>{fmtTime(lang,x.startsAt)} → {fmtTime(lang,x.endsAt)}</small></>,
      <DwWho name={`${x.familyName} ${x.givenName}`} sub={x.staffNumber}/>,
      <DwWho name={`${x.colleagueFamilyName} ${x.colleagueGivenName}`} sub={`${x.colleagueStaffNumber} · ${x.colleagueAcceptedAt?(lang==="fr"?"a accepté":"has agreed"):(lang==="fr"?"n’a pas encore répondu":"has not answered yet")}`}/>,
      <>{x.reason}{x.decisionNote&&<small>{t("sw.decisionNote")}: {x.decisionNote}</small>}</>,
      <DwPill tone={pillTone(toneFor(x.status))}>{enumLabel(lang,"swap",x.status)}</DwPill>,
      x.status==="REQUESTED"?<DwRow>
       <ActionButton need={M24.rosterReview} tone="primary" icon={Check} label={t("sw.approve")} confirmFor={t("sw.line",{from:x.familyName,to:x.colleagueFamilyName})} reason={["DRAFT","SUBMITTED","PUBLISHED"].includes(x.rosterStatus)?null:safetyLabel(lang,"ROSTER_REPLACED")} busy={busy} onClick={()=>void decide(x,true)}/>
       <ActionButton need={M24.rosterReview} icon={X} label={t("sw.refuse")} onClick={()=>{setSel(x.id);setNote("");}}/></DwRow>:"-"])}/>
    <DwPages page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage} previous={t("common.previous")} next={t("common.next")}/></>}
  </div>
  {picked&&<form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
   <DwNote tone="warn">{t("sw.line",{from:who(picked.familyName,picked.givenName,picked.staffNumber),to:who(picked.colleagueFamilyName,picked.colleagueGivenName,picked.colleagueStaffNumber)})}</DwNote>
   <DwField required label={t("sw.refuseReason")}><input autoFocus maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></DwField>
   <DwRow>
    <ActionButton need={M24.rosterReview} tone="danger" icon={X} label={t("sw.refuse")} busy={busy} reason={note.trim()?null:t("err.reason_required")} onClick={()=>void decide(picked,false)}/>
    <button type="button" className="button-secondary b" onClick={()=>setSel(null)}><X aria-hidden="true"/><span>{t("common.cancel")}</span></button>
   </DwRow></form>}
 </DwCard>;
}

"use client";
/**
 * authority.workByJobAllowed (V1214): may staff work by their approved job before their registration is recorded. One panel for everybody it concerns:
 * the state in words, who changed it and when, and how many acts still wait for a registration. The switch is drawn only when the clinical service says
 * that the reader may change it (mayChange); the service checks again on every change, so nothing here is a permission.
 */
import {ShieldAlert} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import {Badge,ConfirmDialog,Field,FormError,Panel,StateMessage} from "../dashboards/kit";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {Commands,SigningError,clinical} from "../../lib/signing/client";
import {WORK_BY_JOB_REASONS,WORK_BY_JOB_TEXT,actsToCheck,questions,reasonWord,refusalWord,type WorkByJob} from "../../lib/signing/work-by-job";

/**
 * Hospital setting: whether staff may work by their approved job before their registration is recorded. A change needs a reason and a confirmation.
 */
export function WorkByJobSetting({lang,headingLevel=2}:{lang:"en"|"fr";headingLevel?:2|3}){
 useFacilityProfile(); // times are shown in the hospital's own time zone
 const c=WORK_BY_JOB_TEXT[lang],directory=useStaffDirectory(),commands=useRef(new Commands());
 const [data,setData]=useState<WorkByJob|null>(null),[failed,setFailed]=useState<""|"denied"|"down">("");
 const [reason,setReason]=useState(""),[asking,setAsking]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState(""),[done,setDone]=useState("");
 const load=useCallback(async()=>{
  try{setData(await clinical<WorkByJob>("settings/work-by-job"));setFailed("");}
  catch(e){setData(null);setFailed(e instanceof SigningError&&e.status===403?"denied":"down");}
 },[]);
 useEffect(()=>{void load();},[load]);
 const next=!data?.workByJobAllowed;
 const save=async()=>{
  if(!data)return;
  const body={expectedVersion:data.version,workByJobAllowed:next,reasonCode:reason};
  setBusy(true);setError("");
  try{
   await clinical("settings/work-by-job",{...body,commandId:commands.current.id(JSON.stringify(body))});
   commands.current.answered();setReason("");setDone(next?c.savedOn:c.savedOff);await load();
  }catch(e){
   const code=e instanceof SigningError?e.message:"unavailable";
   setError(refusalWord(code,lang));
   if(code==="conflict"){commands.current.answered();await load();} // somebody else decided meanwhile: show their choice before asking again
  }finally{setBusy(false);setAsking(0);}
 };
 const ask=()=>{setDone("");if(!reason){setError(c.needReason);return;}setError("");setAsking(1);};
 const blocked=next&&data?.mayTurnOn===false;
 return <Panel id="work-by-job-setting" title={c.title} icon={ShieldAlert} headingLevel={headingLevel}>
  {failed?<StateMessage kind={failed==="denied"?"empty":"error"} lang={lang} message={failed==="denied"?c.denied:c.failed} onRetry={failed==="down"?()=>void load():undefined}/>:
   !data?<StateMessage kind="loading" lang={lang} message={c.loading}/>:<>
   <p><Badge tone={data.workByJobAllowed?"warning":"info"}>{data.workByJobAllowed?c.on:c.off}</Badge> {data.workByJobAllowed?c.onMeans:c.offMeans}</p>
   <p>{data.version===0||!data.changedAt?c.never:c.changed.replace("{who}",directory.find(data.changedBy)?.displayName??c.unknown).replace("{when}",showTime(data.changedAt))}
    {data.reasonCode&&<> {c.reason}: {reasonWord(data.reasonCode,lang)}.</>}</p>
   <p>{c.toCheck}: <strong className="tnum">{actsToCheck(data)}</strong></p>
   {data.mayChange===true?blocked?<p role="note">{refusalWord("self_grant_refused",lang)}</p>:<>
     <Field label={c.why} lang={lang} required><select value={reason} disabled={busy} onChange={e=>{setReason(e.target.value);setError("");}}>
      <option value="">{c.choose}</option>{WORK_BY_JOB_REASONS.map(r=><option key={r} value={r}>{reasonWord(r,lang)}</option>)}</select></Field>
     {!next&&<div role="note"><b>{c.stopsTitle}.</b> {c.stops}<ul>{c.stopped.map(x=><li key={x}>{x}</li>)}</ul>{c.stopsBefore}</div>}
     <button type="button" className="button-primary" disabled={busy} onClick={ask}>{next?c.turnOn:c.turnOff}</button>
    </>:<p role="note">{c.whoMay}</p>}
  </>}
  <FormError message={error||null}/>
  <p role="status" aria-live="polite">{done}</p>
  {questions(next,lang).map((q,i,all)=><ConfirmDialog key={i} open={asking===i+1} lang={lang} tone={q.tone} busy={busy} title={q.title} message={q.message} confirmLabel={q.confirm}
   cancelLabel={c.cancel} onConfirm={()=>{if(i+1<all.length)setAsking(i+2);else void save();}} onCancel={()=>setAsking(0)}/>)}
 </Panel>;
}

"use client";
// V494 nurse shift assignments for the ward manager (or a head of department) holding nursing_assignment:manage: assign a nurse to the
// whole ward or one bed for a shift window, see who is assigned now and next, and end an assignment early with a reason. The nurse then
// sees the patients of those beds under "My patients". The server checks the permission; without it the list answers 403 and only a
// message is shown. No patient identifier is put in a URL.
import {CalendarClock,RefreshCw,UserCheck,UserMinus,Users} from "lucide-react";
import {BedMark} from "../ui/BedMark";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {bff} from "../../lib/clinical-bff";
import {serverMessage} from "../../lib/clinical/server-message";
import {minutesToShiftEnd,type ShiftTemplate} from "../../lib/beds/shift-end";
import {call as hrCall} from "../../lib/hr/client";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {uuidV4} from "../../lib/uuid";
import {FacilityDateTimeInput,Field,FormActions,InFrontDialog,StateMessage,formatFacilityDateTime} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {facilityClock,useFacilityProfile} from "../../lib/facility-profile";
import styles from "./nurse-assignments.module.css";

type Lang="en"|"fr";
export type AssignableBed={bedId:string;bed:string};
type Assignment={assignmentId:string;bedId:string|null;bed:string|null;nurseId:string;shiftStart:string;shiftEnd:string;running:boolean};

const TEXT={
 en:{shift:"Shift",action:"Action",nurse:"Nurse",choose:"Choose a nurse",bed:"Beds",wholeWard:"Whole ward",start:"Shift starts",end:"Shift ends",assign:"Assign nurse",assigning:"Assigning…",
  now:"On shift now",next:"Planned",none:"No nurse is assigned to this ward yet.",loading:"Reading the ward's nurse assignments…",
  denied:"Assigning nurses needs the nurse assignment permission (ward manager or head of department).",failed:"The nurse assignments could not be read.",retry:"Try again",
  endEarly:"End assignment",reason:"Reason for ending",confirmEnd:"Confirm end",cancel:"Cancel",staffDown:"The staff list could not be read, so a nurse cannot be chosen.",
  done:"Nurse assigned. The patients of those beds now show under the nurse's \"My patients\".",ended:"Assignment ended.",unknownNurse:"Nurse (not in the staff list)",
  alreadyAssigned:"This nurse is already assigned to the same beds for an overlapping shift.",window:"The shift must end after it starts, last at most 24 hours, not be over, and start within {days}.",days:"{n} days",daysUnread:"the days your hospital allows",
  reasonShort:"Give a reason of at least 3 characters.",to:"to"},
 fr:{shift:"Poste",action:"Action",nurse:"Infirmier ou infirmière",choose:"Choisir un infirmier ou une infirmière",bed:"Lits",wholeWard:"Tout le service",start:"Début du poste",end:"Fin du poste",assign:"Attribuer",assigning:"Attribution…",
  now:"En poste maintenant",next:"Prévu",none:"Aucun infirmier n'est encore attribué à ce service.",loading:"Lecture des attributions du service…",
  denied:"Attribuer les infirmiers demande la permission d'attribution (responsable de service ou chef de service).",failed:"Les attributions n'ont pas pu être lues.",retry:"Réessayer",
  endEarly:"Terminer l'attribution",reason:"Motif de fin",confirmEnd:"Confirmer la fin",cancel:"Annuler",staffDown:"La liste du personnel n'a pas pu être lue ; impossible de choisir un infirmier.",
  done:"Infirmier attribué. Les patients de ces lits apparaissent dans « Mes patients » de l'infirmier.",ended:"Attribution terminée.",unknownNurse:"Infirmier (absent de la liste du personnel)",
  alreadyAssigned:"Cet infirmier est déjà attribué aux mêmes lits sur un poste qui se chevauche.",window:"Le poste doit finir après son début, durer au plus 24 heures, ne pas être terminé et commencer dans {days}.",days:"les {n} jours",daysUnread:"le délai permis par votre hôpital",
  reasonShort:"Indiquez un motif d'au moins 3 caractères.",to:"à"},
} as const;

const iso=(d:Date)=>d.toISOString().replace(/\.\d{3}Z$/,"Z");

/** initialBed: the bed of the row that was pressed. It is chosen beforehand and the nurse list takes the focus, so only the nurse is left to say. */
export function NurseAssignmentsPanel({wardId,beds,lang,onChanged,initialBed=""}:{wardId:string;beds:AssignableBed[];lang:Lang;initialBed?:string;/** Told after an assignment was saved or ended. */onChanged?:()=>void}){
 const t=TEXT[lang];
 const profile=useFacilityProfile();
 const staff=useStaffDirectory();
 const [list,setList]=useState<{phase:"loading"|"ready"|"denied"|"failed";rows:Assignment[]}>({phase:"loading",rows:[]});
 const [round,setRound]=useState(0);
 const [nurse,setNurse]=useState("");const [bed,setBed]=useState(initialBed);
 const [start,setStart]=useState(()=>iso(new Date()));const [end,setEnd]=useState(()=>iso(new Date(Date.now()+12*3600000)));
 // The end proposed is that of the shift running now, from the hospital's list of shifts; 12 hours where the list cannot be read or no shift runs.
 // An end somebody typed is never replaced.
 const endTyped=useRef(false);
 useEffect(()=>{
  const ctl=new AbortController();
  void hrCall<ShiftTemplate[]>("GET","shift-templates",{signal:ctl.signal}).then(r=>{
   if(ctl.signal.aborted||endTyped.current||!r.ok||!Array.isArray(r.data))return;
   const now=Date.now(),left=minutesToShiftEnd(r.data,facilityClock(now));
   if(left!==null)setEnd(iso(new Date((Math.floor(now/60000)+left)*60000)));
  });
  return()=>ctl.abort();
 },[profile.timeZone]);
 const [busy,setBusy]=useState(false);const [notice,setNotice]=useState<{kind:"ok"|"error";text:string}|null>(null);
 const [ending,setEnding]=useState<string|null>(null);const [reason,setReason]=useState("");
 /** Opened for one bed (a press on its row), the panel is itself in front and its form stays in it. On a page, the form opens in front of
  *  the lists from the button of the panel head: none stands under a list. */
 const inFront=!initialBed;const [assigning,setAssigning]=useState(false);
 /** How many days ahead a shift may start: the hospital's setting m04.wards.shiftPlanDays; null while it is not read. */
 const [planDays,setPlanDays]=useState<number|null>(null);
 useEffect(()=>{let live=true;void bff<{shiftPlanDays?:number}>("beds","GET","ward-list-settings").then(r=>{if(live&&r.ok&&Number.isInteger(r.data?.shiftPlanDays))setPlanDays(r.data.shiftPlanDays!);});return()=>{live=false;};},[]);
 // one command id per intent, so a retry after a lost reply replays instead of assigning twice
 const intents=useRef<Record<string,string>>({});

 useEffect(()=>{if(initialBed&&staff.phase==="ready")document.getElementById("na-nurse")?.focus();},[initialBed,staff.phase]);

 const shownWard=useRef("");
 useEffect(()=>{
  // The same ward again (after a step, or on the timer): its rows stay on screen, also when this read fails.
  const again=shownWard.current===wardId;
  let live=true;if(!again)setList({phase:"loading",rows:[]});
  void bff<{assignments:Assignment[]}>("beds","GET","nurse-assignments/"+wardId).then(r=>{
   if(!live)return;
   if(r.ok&&Array.isArray(r.data.assignments)){shownWard.current=wardId;setList({phase:"ready",rows:r.data.assignments});return;}
   const denied=!r.ok&&(r.status===401||r.status===403);
   if(again&&!denied)return;
   shownWard.current="";setList({phase:!r.ok&&r.status===403?"denied":"failed",rows:[]});
  });
  return()=>{live=false;};
 },[wardId,round]);

 const reload=useCallback(()=>setRound(n=>n+1),[]);
 useAutoRefresh(reload,!busy&&ending===null);
 const nurses=staff.entries.filter(e=>e.userRef);
 const nameOf=(id:string)=>staff.find(id)?.displayName??t.unknownNurse;
 const bedName=(a:Assignment)=>a.bedId?(lang==="fr"?"Lit ":"Bed ")+(a.bed??""):t.wholeWard;
 const when=(a:Assignment)=>formatFacilityDateTime(a.shiftStart,lang,profile.timeZone??undefined)+" "+t.to+" "+formatFacilityDateTime(a.shiftEnd,lang,profile.timeZone??undefined);
 const message=(code:string)=>code==="already_assigned"?t.alreadyAssigned:code==="invalid_input"?t.window.replace("{days}",planDays===null?t.daysUnread:planDays===1?(lang==="fr"?"la journée qui suit":"1 day"):t.days.replace("{n}",String(planDays))):code==="invalid_reason"?t.reasonShort:serverMessage(code,lang);
 const running=useMemo(()=>list.rows.filter(a=>a.running),[list.rows]);
 const planned=useMemo(()=>list.rows.filter(a=>!a.running),[list.rows]);

 const assign=async(e:React.FormEvent)=>{
  e.preventDefault();
  if(busy||!nurse||!start||!end)return;
  const intent=[wardId,nurse,bed,start,end].join("|");
  const commandId=(intents.current[intent]??=uuidV4());
  setBusy(true);setNotice(null);
  const r=await bff<{assignmentId:string}>("beds","POST","nurse-assignments/"+wardId,{idempotencyKey:commandId,body:{commandId,nurseId:nurse,bedId:bed||null,shiftStart:start,shiftEnd:end}});
  setBusy(false);
  if(!r.ok){setNotice({kind:"error",text:message(r.error)});return;}
  delete intents.current[intent];setNotice({kind:"ok",text:t.done});setNurse("");setBed(initialBed);setAssigning(false);reload();onChanged?.();
 };
 const finish=async(a:Assignment)=>{
  if(busy)return;
  if(reason.trim().length<3){setNotice({kind:"error",text:t.reasonShort});return;}
  const intent="end|"+a.assignmentId;
  const commandId=(intents.current[intent]??=uuidV4());
  setBusy(true);setNotice(null);
  const r=await bff<{ended:boolean}>("beds","POST","nurse-assignment-end/"+a.assignmentId,{idempotencyKey:commandId,body:{commandId,reason:reason.trim()}});
  setBusy(false);
  if(!r.ok){setNotice({kind:"error",text:message(r.error)});return;}
  delete intents.current[intent];setEnding(null);setReason("");setNotice({kind:"ok",text:t.ended});reload();onChanged?.();
 };

 if(list.phase==="denied")return <StateMessage kind="denied" message={t.denied} lang={lang}/>;
 const row=(a:Assignment)=><tr key={a.assignmentId} data-nurse-assignment>
  <td data-primary><span className={styles.who}><UserCheck aria-hidden="true"/>{nameOf(a.nurseId)}</span></td>
  <td>{bedName(a)}</td>
  <td data-time><span className={styles.when}><CalendarClock aria-hidden="true"/>{when(a)}</span></td>
  {ending===a.assignmentId
   ?<td><span className={styles.endForm}>
     <Field label={t.reason} lang={lang} required><input id={"na-reason-"+a.assignmentId} value={reason} maxLength={300} onChange={e=>setReason(e.target.value)}/></Field>
     <button type="button" className="button-primary" disabled={busy} onClick={()=>void finish(a)}><UserMinus aria-hidden="true"/>{t.confirmEnd}</button>
     <button type="button" className="button-secondary" onClick={()=>{setEnding(null);setReason("");}}>{t.cancel}</button>
    </span></td>
   :<td data-action><button type="button" className={"button-secondary b "+styles.endButton} onClick={()=>{setEnding(a.assignmentId);setReason("");}}><UserMinus aria-hidden="true"/><span>{t.endEarly}</span></button></td>}
 </tr>;
 const table=(rows:Assignment[],label:string)=><div className="list-rows-wrap"><table className="list-rows" aria-label={label}>
  <thead><tr><th scope="col">{t.nurse}</th><th scope="col"><BedMark/>{t.bed}</th><th scope="col">{t.shift}</th><th scope="col"><span className="visually-hidden">{t.action}</span></th></tr></thead>
  <tbody>{rows.map(row)}</tbody></table></div>;

 const form=<form className={styles.form} onSubmit={e=>void assign(e)} aria-label={t.assign}>
   {staff.phase==="failed"?<StateMessage kind="unavailable" message={t.staffDown} lang={lang}/>
    :<Field label={t.nurse} lang={lang} required><select id="na-nurse" value={nurse} onChange={e=>setNurse(e.target.value)} disabled={staff.phase==="loading"}>
      <option value="">{t.choose}</option>{nurses.map(n=><option key={n.userRef} value={n.userRef!}>{n.displayName+" - "+n.role}</option>)}</select></Field>}
   {/* Not required: the first choice, "Whole ward", is the empty value, and a required list made the browser refuse it. */}
   <Field label={t.bed} lang={lang}><select id="na-bed" value={bed} onChange={e=>setBed(e.target.value)}>
    <option value="">{t.wholeWard}</option>{beds.map(b=><option key={b.bedId} value={b.bedId}>{(lang==="fr"?"Lit ":"Bed ")+b.bed}</option>)}</select></Field>
   <FacilityDateTimeInput id="na-start" label={t.start} mode="iso" value={start} onChange={setStart} required lang={lang}/>
   <FacilityDateTimeInput id="na-end" label={t.end} mode="iso" value={end} onChange={v=>{endTyped.current=true;setEnd(v);}} required lang={lang}/>
   <FormActions primary={t.assign} icon={<Users aria-hidden="true"/>} busy={busy} busyLabel={t.assigning} disabled={!nurse||!start||!end||staff.phase!=="ready"}/>
  </form>;
 return <div className="cx-card" data-nurse-assignments>
  {inFront&&list.phase!=="failed"&&<PanelHead actions={<HeadAction primary hook="nurse-assign" label={t.assign} icon={Users} onClick={()=>{setNotice(null);setAssigning(true);}}/>}>{null}</PanelHead>}
  {list.phase==="loading"&&<StateMessage kind="loading" message={t.loading} lang={lang}/>}
  {list.phase==="failed"&&<div className={styles.failed}><StateMessage kind="unavailable" message={t.failed} lang={lang}/><button type="button" className="button-secondary" onClick={reload}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>}
  {list.phase==="ready"&&(list.rows.length===0?<StateMessage kind="empty" message={t.none} lang={lang}/>:<>
   {running.length>0&&<><h3 className={styles.heading}>{t.now}</h3>{table(running,t.now)}</>}
   {planned.length>0&&<><h3 className={styles.heading}>{t.next}</h3>{table(planned,t.next)}</>}
  </>)}
  {notice&&!assigning&&<p role={notice.kind==="error"?"alert":"status"} className={notice.kind==="error"?styles.error:styles.ok}>{notice.text}</p>}
  {list.phase!=="failed"&&(inFront?<InFrontDialog open={assigning} onClose={()=>setAssigning(false)} title={t.assign} icon={Users} lang={lang} busy={busy}>
   {assigning&&notice?.kind==="error"&&<p role="alert" className={styles.error}>{notice.text}</p>}
   {form}
  </InFrontDialog>:form)}
 </div>;
}

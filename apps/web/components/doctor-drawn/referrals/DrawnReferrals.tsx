"use client";
/**
 * The doctor's Referrals page exactly as drawn (2-doctor.html <REF> "refer in one screen: where, how urgent, why, send", in the <DOCX> list
 * standard): the head card with "Refer a patient", the Sent / To answer / Declined / Closed tabs with the top search, the list card ("Search this
 * list", "Showing a–b of n", Patient, Sent to, Reason, Date, Urgency, Where it is, the row action), the two charts, and the two side panels:
 * "Refer {patient}" (patient, send to, how urgent, reason, the unsigned letter) and "Referral · {patient}" (the four steps, the actions of its
 * state, the signed letter). Open and reply stay in the panels; nothing goes to the old M16 screens.
 *
 * Every read and command is M16's own (./referral-api.ts). A drawn action with no backend is on (owner order 14 December 2026): it says nothing was saved, and says why to
 * screen readers. A failed read is said as failed, never as an empty list.
 */
import {useEffect,useId,useRef,useState,type ReactNode,type RefObject} from "react";
import {Building2,CalendarDays,Check,CircleAlert,Info,LayoutGrid,ListChecks,MessageSquare,MousePointerClick,Printer,Send,Bell,TriangleAlert,User,X,ChevronRight,ArrowLeftRight} from "lucide-react";
import d from "../drawing.module.css";
import s from "./referrals.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {NOT_CONNECTED,NotYetForm,type NyForm} from "../results/not-yet";
import {DrawnHead,DrawnTabs,DrawnTools,ThIcon,drawn} from "../../dashboards/doctor/DrawnPage";
import {CountRing,CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore} from "../../dashboards/doctor/DrawnMore";
import {StateMessage} from "../../dashboards/kit";
import {usePatientIdentities,patientLabel,type PatientIdentity} from "../../shared-pickers/pickers";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {staffName,useStaffNames} from "../../notes/use-staff-names";
import {printElement} from "../../consultation/print-document";
import {PrintLetterhead,usePrintLetterhead} from "../../print/Letterhead";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {takeActivePatient} from "../../../lib/patient-context/active-patient";
import {showTime} from "../../../lib/facility-profile";
import {recordNumber} from "../../../lib/registry/patient-search";
import {REFERRAL_REASONS,isReferralReason,referralReasonLabel} from "../../../lib/referrals/reason-codes";
import {uuidV4} from "../../../lib/uuid";
import {uuid,type Row} from "../../../lib/referrals/client";
import {notSavedMessage} from "../../consultation/drawer-commands";
import {useNoteCommands,writeAndSign} from "../documents/note-commands";
import {ACTION_CODES,CLOSED_STATES,DECLINED_STATES,REPLY_WITHIN_HOURS,SENT_STATES,attendanceProof,consentsOf,latestVisit,readHistory,readIssuedProofs,readPatients,
 stageOf,useReferralList,useReferralRun,type Consent} from "./referral-api";
import {WORDS,fill,type Lang,type Words} from "./words";

type Tab="sent"|"answer"|"declined"|"closed";
const PAGE=8;
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const urgentOf=(u:string|null)=>u==="URGENT"||u==="EMERGENCY";
const facilityRef=(f:string)=>f?f.slice(0,8).toUpperCase():"—";

/** A drawn control's not-connected reason for screen readers. */
function Why({id,children}:{id:string;children:string}){return <span id={id} className="visually-hidden">{children}</span>;}

/** Full name in bold and its second line, as drawn (the MRN in lists, sex and age in the letter). */
function Who({who,lang,line}:{who:PatientIdentity|undefined;lang:Lang;line:string}){
 return <span className={s.who}><User className={s.whoIcon} aria-hidden="true"/><span><b>{patientLabel(who?{...who,age:null}:undefined,lang)}</b><small>{line}</small></span></span>;
}
/** "Female · 34 years"; a sex that is not recorded is said so (AGENTS 1). */
function facts(who:PatientIdentity|undefined,lang:Lang):string{
 const sx=String(who?.sex??"").toLowerCase();
 const sex=sx==="female"||sx==="f"?(lang==="fr"?"Féminin":"Female"):sx==="male"||sx==="m"?(lang==="fr"?"Masculin":"Male"):(lang==="fr"?"Non renseigné":"Not recorded");
 return [sex,who?.age!=null?who.age+" "+(lang==="fr"?"ans":"years"):null].filter(Boolean).join(" · ");
}
function UrgencyPill({u,t}:{u:string|null;t:Words}){
 const urgent=urgentOf(u);
 return <span className={cx(d.pill,urgent?d.urg:d.rou,s.urgPill)}>{urgent?<TriangleAlert aria-hidden="true"/>:<Info aria-hidden="true"/>}{u==="EMERGENCY"?t.emergency:urgent?t.urgent:t.routine}</span>;
}
/** The drawn "Where it is": Declined, Cancelled, Closed, or the four steps with a tick on those reached. */
function Track({row,t}:{row:Row;t:Words}){
 if(row.status==="REJECTED")return <span className={cx(d.pill,d.urg)}>{t.declinedPill}</span>;
 if(row.status==="CANCELLED"||row.status==="WITHDRAWN")return <span className={cx(d.pill,s.grey)}>{t.cancelledPill}</span>;
 if(row.status==="CLOSED")return <span className={cx(d.pill,d.ok)}>{t.closedPill}</span>;
 const stage=stageOf(row.status);
 return <ol className={s.track} aria-label={t.where}>{t.steps.map((x,i)=><li key={x} className={cx(d.pill,s.step,i<stage?d.ok:s.stepTodo)}>
  {i<stage&&<Check aria-hidden="true"/>}{x}{i<stage&&<span className="visually-hidden"> ✓</span>}</li>)}</ol>;
}

type Letter={who:PatientIdentity|undefined;patient:string;from:string;to:string;urgency:string|null;reason:string;summary:string;signed:false|{at:string|null}};
/** The drawn referral letter (letterFor): letterhead, title, patient line, From, To, Priority, Reason, Clinical summary, then its state. */
function LetterSheet({l,t,lang,head,sheet}:{l:Letter;t:Words;lang:Lang;head:ReturnType<typeof usePrintLetterhead>;sheet:RefObject<HTMLDivElement|null>}){
 const row=(k:string,v:string)=><p><span className={s.letterLabel}>{k}</span><br/>{v||"—"}</p>;
 return <div className={s.letter} ref={sheet} data-referral-letter="">
  <PrintLetterhead model={head} lang={lang}/>
  <b className={s.letterTitle}>{t.letter}</b>
  <p><b>{patientLabel(l.who?{...l.who,age:null}:undefined,lang)}</b> · {facts(l.who,lang)} · MRN {l.patient?recordNumber(l.patient):"—"}</p>
  {row(t.from,l.from)}{row(t.sentTo,l.to)}{row(t.priority,l.urgency==="EMERGENCY"?t.emergency:urgentOf(l.urgency)?t.urgent:t.routine)}{row(t.reason,l.reason)}{row(t.clinicalSummary,l.summary)}
  <div className={s.letterFoot}>{l.signed?<span className={d.g}>{fill(t.signedSent,{d:l.signed.at?showTime(l.signed.at,{part:"date"}):"—"})}</span>:<span className={cx(d.pill,d.warn)}>{t.notSentYet}</span>}</div>
 </div>;
}

export function DrawnReferrals(){
 const [lang]=useShellLanguage(),t=WORDS[lang as Lang],L=lang as Lang;
 const list=useReferralList();
 const run=useReferralRun(list.scope,L,list.refresh);
 const [tab,setTab]=useState<Tab>("sent"),[top,setTop]=useState(""),[topDraft,setTopDraft]=useState(""),[query,setQuery]=useState(""),[page,setPage]=useState(1);
 const [refer,setRefer]=useState<null|{patient:string;encounter:string;urgency:string}>(null);
 const [opened,setOpened]=useState<null|{id:string;note:string}>(null);
 const [toast,setToast]=useState(""),[reply,setReply]=useState(false);
 useEffect(()=>{if(!toast)return;const tm=setTimeout(()=>setToast(""),2600);return()=>clearTimeout(tm);},[toast]);
 // A patient handed over by another screen (the consultation's Refer, a patient row) opens the new referral at once.
 useEffect(()=>{const handed=takeActivePatient();if(handed&&uuid.test(handed.patient))setRefer({patient:handed.patient.toLowerCase(),encounter:handed.encounter??"",urgency:"ROUTINE"});},[]);
 const rows=list.rows;
 const who=usePatientIdentities(rows.map(r=>r.patient_ref.toLowerCase()));
 const ready=list.phase==="ready";
 const of=(st:readonly string[])=>rows.filter(r=>st.includes(r.status));
 const lists:Record<Tab,Row[]|null>={sent:of(SENT_STATES),answer:null,declined:of(DECLINED_STATES),closed:of(CLOSED_STATES)};
 const nameOf=(id:string)=>patientLabel(who[id.toLowerCase()]?{...who[id.toLowerCase()],age:null}:undefined,L);
 const match=(r:Row,q:string)=>!q||[nameOf(r.patient_ref),recordNumber(r.patient_ref),fill(t.facility,{f:facilityRef(r.recipient_facility)}),referralReasonLabel(r.reason_code,L)].some(x=>x.toLocaleLowerCase(L).includes(q));
 const current=lists[tab];
 const q1=top.trim().toLocaleLowerCase(L),q2=query.trim().toLocaleLowerCase(L);
 const shown=(current??[]).filter(r=>match(r,q1)&&match(r,q2));
 const pages=Math.max(1,Math.ceil(shown.length/PAGE)),pg=Math.min(page,pages),slice=shown.slice((pg-1)*PAGE,pg*PAGE);
 const all=rows.filter(r=>r.status!=="DRAFT");
 const byUrg=(u:string)=>all.filter(r=>(r.urgency??"ROUTINE")===u).length;
 const openRow=(r:Row)=>setOpened({id:r.id,note:""});
 const sel=opened?rows.find(r=>r.id===opened.id)??null:null;

 return <div className={drawnMore.page} data-drawn-referrals="" lang={L}>
  <DrawnHead icon={LayoutGrid} title={t.title} line={t.line} id="dref-title"
   actions={<button type="button" className={"button-primary "+drawn.headAction} onClick={()=>setRefer({patient:"",encounter:"",urgency:"ROUTINE"})}><Send aria-hidden="true"/>{t.refer}</button>}/>
  <div className={s.bar}>
   <DrawnTabs idPrefix="dref" label={t.tabsLabel} active={tab} onChange={v=>{setTab(v);setPage(1);}} tabs={[
    {key:"sent",label:t.sent,icon:Send,count:ready?lists.sent!.length:undefined},{key:"answer",label:t.answer,icon:LayoutGrid},
    {key:"declined",label:t.declined,icon:X,count:ready?lists.declined!.length:undefined},{key:"closed",label:t.closed,icon:LayoutGrid,count:ready?lists.closed!.length:undefined}]}/>
   <input className={cx(drawn.search,s.topSearch)} type="search" value={topDraft} placeholder={t.topSearch} aria-label={t.topSearch}
    onChange={e=>{setTopDraft(e.target.value);if(!e.target.value){setTop("");setPage(1);}}} onKeyDown={e=>{if(e.key==="Enter"){setTop(topDraft);setPage(1);}}}/>
  </div>
  <section className={drawn.card} id={"dref-panel-"+tab} role="tabpanel" aria-labelledby={"dref-tab-"+tab}>
   {current===null?<><NotConnected>{t.answerNotYet}</NotConnected>
    <button type="button" className={cx(d.sm,d.p)} style={{marginTop:8}} onClick={()=>setReply(true)}><MessageSquare aria-hidden="true"/>{replyForm(L).title}</button></>
   :list.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>
   :list.phase==="login"?<StateMessage kind="login" message={t.signin}/>
   :list.phase==="denied"?<StateMessage kind="denied" message={t.readDenied}/>
   :list.phase==="failed"?<StateMessage kind="unavailable" message={t.readFailed} action={<button type="button" className="button-secondary" onClick={list.refresh}>{t.retry}</button>}/>
   :<>
    <DrawnTools query={query} onQuery={v=>{setQuery(v);setPage(1);}} searchLabel={t.search}
     showing={shown.length?fill(t.showing,{a:(pg-1)*PAGE+1,b:Math.min(pg*PAGE,shown.length),n:shown.length}):t.nothingMatches}>
     {pages>1&&<span className={s.pager}>{Array.from({length:pages},(_,i)=><button key={i} type="button" className={cx(d.sm,i+1===pg&&d.p)} aria-label={fill(t.page,{n:i+1})} aria-current={i+1===pg?"page":undefined} onClick={()=>setPage(i+1)}>{i+1}</button>)}</span>}
    </DrawnTools>
    {!shown.length?<p className={drawnMore.none}><ArrowLeftRight aria-hidden="true"/>{q1||q2?t.noneSearch:t.none}</p>:
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.title}</caption>
     <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={Building2}/>{t.sentTo}</th><th scope="col"><ThIcon icon={MessageSquare}/>{t.reason}</th>
      <th scope="col"><ThIcon icon={CalendarDays}/>{t.date}</th><th scope="col"><ThIcon icon={CircleAlert}/>{t.urgency}</th><th scope="col"><ThIcon icon={ListChecks}/>{t.where}</th>
      <th scope="col"><ThIcon icon={MousePointerClick}/><span className="visually-hidden">{t.action}</span></th></tr></thead>
     <tbody>{slice.map(r=>{const p=r.patient_ref.toLowerCase(),reply=r.status==="ATTENDED";return <tr key={r.id} className={s.rowOpen} onClick={()=>openRow(r)}>
      <td data-primary="" data-label={t.patient}><Who who={who[p]} lang={L} line={fill(t.mrn,{n:recordNumber(p)})}/></td>
      <td data-label={t.sentTo}>{fill(t.facility,{f:facilityRef(r.recipient_facility)})}</td>
      <td data-label={t.reason}>{referralReasonLabel(r.reason_code,L)}</td>
      <td data-label={t.date}>{showTime(r.created_at,{part:"date"})}</td>
      <td data-label={t.urgency}><UrgencyPill u={r.urgency} t={t}/></td>
      <td data-label={t.where}><Track row={r} t={t}/></td>
      <td data-action=""><button type="button" className={cx("button-secondary",drawn.rowAction)} aria-haspopup="dialog" onClick={e=>{e.stopPropagation();openRow(r);}}>
       {reply?<ChevronRight aria-hidden="true"/>:<MousePointerClick aria-hidden="true"/>}{reply?t.readReply:t.open}</button></td>
     </tr>;})}</tbody>
    </table></div>}
   </>}
  </section>
  {ready&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={ArrowLeftRight} title={t.sentReceived} data-chart="sent-received">
    <CountRing label={t.sentReceived+" ("+all.length+" "+t.referrals+")"} rows={[{key:"sent",label:t.sent,value:all.length,tone:"navy"}]}/>
    <NotConnected>{t.receivedNotYet}</NotConnected>
   </DrawnChart>
   <DrawnChart icon={TriangleAlert} title={t.byUrgency} data-chart="urgency">
    <CountRows label={t.byUrgency} rows={[...(byUrg("EMERGENCY")?[{key:"emergency",label:t.emergency,value:byUrg("EMERGENCY"),tone:"red" as const}]:[]),
     {key:"urgent",label:t.urgent,value:byUrg("URGENT"),tone:"navy"},{key:"routine",label:t.routine,value:byUrg("ROUTINE"),tone:"blue"}]}/>
   </DrawnChart>
  </DrawnCharts>}
  <NotYetForm open={reply} form={replyForm(L)} patient={null} lang={L} onClose={()=>setReply(false)}/>
  {refer&&<ReferPanel key={refer.patient+"|"+refer.urgency} lang={L} start={refer} run={run} scope={list.scope} onToast={setToast}
   onClose={()=>setRefer(null)} onCreated={(id,note)=>{setRefer(null);setTab("sent");setOpened({id,note});}}/>}
  <DrawnSidePanel open={!!sel} width={1040} closeLabel={t.close} onClose={()=>setOpened(null)} title={sel?fill(t.refTitle,{name:nameOf(sel.patient_ref)}):""}>
   {sel&&opened&&<OpenPanel key={sel.id+"/"+sel.version} row={sel} who={who[sel.patient_ref.toLowerCase()]} lang={L} note={opened.note} run={run} onToast={setToast}
    onNote={note=>setOpened({id:sel.id,note})} onAgain={()=>{setOpened(null);setRefer({patient:sel.patient_ref.toLowerCase(),encounter:"",urgency:sel.urgency??"ROUTINE"});}}/>}
  </DrawnSidePanel>
  <p className={d.toast} role="status" aria-live="polite">{toast}</p>
 </div>;
}

/* ---------------- "Refer {patient}": where, how urgent, why, send ---------------- */
function ReferPanel({lang,start,run,scope,onClose,onCreated,onToast}:{lang:Lang;start:{patient:string;encounter:string;urgency:string};run:ReturnType<typeof useReferralRun>;scope:string;
 onClose:()=>void;onCreated:(id:string,note:string)=>void;onToast:(s:string)=>void}){
 const t=WORDS[lang],me=useCurrentStaff(),staff=useStaffNames(),head=usePrintLetterhead(lang);
 const [patient,setPatient]=useState(start.patient),[urgency,setUrgency]=useState(start.urgency||"ROUTINE"),[code,setCode]=useState(""),[why,setWhy]=useState("");
 const [patients,setPatients]=useState<string[]|null|"failed">(null);
 const [consents,setConsents]=useState<Consent[]|null|"failed">(null),[proof,setProof]=useState("");
 const [visit,setVisit]=useState<string|null|"failed"|"reading">("reading");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const ids=useId(),sheet=useRef<HTMLDivElement>(null);
 const send=useNoteCommands();
 // One summary note per patient, visit and text: a retry continues the same note and never signs a second one.
 const noteFor=useRef(new Map<string,{noteId:string;done:Set<string>}>()),bodyFor=useRef(new Map<string,Record<string,unknown>>());
 useEffect(()=>{let live=true;void readPatients().then(v=>{if(live)setPatients(v??"failed");});return()=>{live=false;};},[]);
 useEffect(()=>{
  let live=true;setConsents(null);setProof("");setVisit("reading");
  if(!uuid.test(patient))return;
  void readIssuedProofs().then(v=>{if(!live)return;const c=v?consentsOf(v,patient):"failed";setConsents(c);if(Array.isArray(c)&&c.length===1)setProof(c[0].proofId);});
  if(start.encounter&&uuid.test(start.encounter)&&patient===start.patient)setVisit(start.encounter.toLowerCase());
  else void latestVisit(patient).then(v=>{if(live)setVisit(v);});
  return()=>{live=false;};
 },[patient,start.encounter,start.patient]);
 const options=[...new Set([...(Array.isArray(patients)?patients:[]),...(uuid.test(patient)?[patient]:[])])];
 const names=usePatientIdentities(options);
 const chosen=Array.isArray(consents)?consents.find(c=>c.proofId===proof)??null:null;
 const reasonWords=(isReferralReason(code)?referralReasonLabel(code,lang)+". ":"")+why.trim();
 const label=(id:string)=>patientLabel(names[id]?{...names[id],age:null}:undefined,lang);
 // Why the request cannot be completed (the drawn Send is on; pressing it says why and that nothing was saved).
 const blocked=!uuid.test(patient)?"":consents==="failed"?t.whyConsentFailed:Array.isArray(consents)&&!consents.length?t.whyConsentNone
  :visit==="failed"?t.whyVisitFailed:visit===null?t.whyNoVisit:!/^[a-f0-9]{64}$/.test(scope)?t.whyNoScope:"";
 const submit=async()=>{
  if(!uuid.test(patient)){onToast(t.toastPatient);return;}
  if(!chosen){onToast(t.toastTo);return;}
  if(!isReferralReason(code)){onToast(t.toastCode);return;}
  if(!why.trim()){onToast(t.toastReason);return;}
  if(blocked){setError(blocked+" "+NOT_CONNECTED[lang]);return;}
  if(typeof visit!=="string"||!uuid.test(visit)||busy)return;
  setBusy(true);setError("");
  try{
   const key=[patient,visit,code,why.trim()].join("|");
   const n=noteFor.current.get(key)??{noteId:uuidV4(),done:new Set<string>()};noteFor.current.set(key,n);
   const body=t.letter+"\n"+t.sentTo+": "+fill(t.facility,{f:facilityRef(chosen.facility)})+"\n"+t.priority+": "+(urgency==="EMERGENCY"?t.emergency:urgency==="URGENT"?t.urgent:t.routine)+"\n\n"+reasonWords;
   const signed=await writeAndSign(send,patient,visit,n.noteId,t.noteTitle,body,n.done);
   if(signed.kind!=="saved"){setError(notSavedMessage(signed,lang));return;}
   // The body (and its reply deadline) is kept, so a retry after a lost answer sends exactly the same request with the same key.
   const bkey=key+"|"+chosen.proofId+"|"+urgency;
   const req=bodyFor.current.get(bkey)??{patientRef:patient,recipientFacility:chosen.facility,reasonCode:code,consentProofId:chosen.proofId,
    summary:{encounterId:visit,noteId:n.noteId},urgency,responseDeadline:new Date(Date.now()+REPLY_WITHIN_HOURS[urgency]*3600000).toISOString(),documents:[]};
   bodyFor.current.set(bkey,req);
   const r=await run("create",req);
   if(!r.ok){setError(r.message);return;}
   const id=typeof r.data.id==="string"&&uuid.test(r.data.id)?r.data.id:"";
   bodyFor.current.delete(bkey);noteFor.current.delete(key);
   if(id)onCreated(id,t.prepared);else{onToast(t.prepared);onClose();}
  }finally{setBusy(false);}
 };
 const letter:Letter={who:names[patient],patient,from:me?staffName(staff,me,lang):"—",to:chosen?fill(t.facility,{f:facilityRef(chosen.facility)}):"",urgency,
  reason:isReferralReason(code)?referralReasonLabel(code,lang):"",summary:why.trim(),signed:false};
 const toWhy=!uuid.test(patient)?t.consentPick:consents==="failed"?t.consentFailed:Array.isArray(consents)&&!consents.length?t.consentNone:"";
 return <DrawnSidePanel open width={1040} closeLabel={t.close} onClose={onClose} title={uuid.test(patient)?fill(t.referTitle,{name:label(patient)}):t.referTitleNone}>
  <div className={s.two}>
   <form className={s.form} noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
    <div className={s.field}><label className={d.label} htmlFor={ids+"p"}><User aria-hidden="true" width={15} height={15}/> {t.patient}</label>
     <select id={ids+"p"} className={d.in} value={patient} onChange={e=>setPatient(e.target.value)} aria-describedby={patients==="failed"?ids+"pw":undefined}>
      <option value="">{t.choose}</option>{options.map(o=><option key={o} value={o}>{label(o)}</option>)}</select>
     {patients==="failed"&&<Why id={ids+"pw"}>{t.patientsFailed}</Why>}</div>
    <div className={s.field}><label className={d.label} htmlFor={ids+"to"}><Building2 aria-hidden="true" width={15} height={15}/> {t.sendTo}</label>
     <select id={ids+"to"} className={d.in} value={proof} aria-describedby={toWhy?ids+"tw":undefined} onChange={e=>setProof(e.target.value)}>
      {!chosen&&<option value="">{toWhy||t.choose}</option>}
      {Array.isArray(consents)&&consents.map(c=><option key={c.proofId} value={c.proofId}>{fill(t.consentOption,{f:facilityRef(c.facility),d:showTime(c.validUntil,{part:"date"})})}</option>)}</select>
     {toWhy&&<Why id={ids+"tw"}>{toWhy}</Why>}</div>
    <span className={d.label} id={ids+"u"}><CircleAlert aria-hidden="true" width={15} height={15}/> {t.howUrgent}</span>
    <div className={s.urgRow} role="group" aria-labelledby={ids+"u"}>{(["ROUTINE","URGENT","EMERGENCY"] as const).map(u=>
     <button key={u} type="button" className={cx(d.sm,u===urgency&&d.p)} aria-pressed={u===urgency} onClick={()=>setUrgency(u)}>{u==="ROUTINE"?t.routine:u==="URGENT"?t.urgent:t.emergency}</button>)}</div>
    <div className={s.field}><label className={d.label} htmlFor={ids+"c"}><MessageSquare aria-hidden="true" width={15} height={15}/> {t.reason}</label>
     <select id={ids+"c"} className={d.in} aria-label={t.reasonCode} value={code} onChange={e=>setCode(e.target.value)} style={{marginBottom:8}}>
      <option value="">{t.chooseReason}</option>{REFERRAL_REASONS.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select>
     <textarea className={cx(d.in,s.why)} aria-label={t.reasonText} value={why} maxLength={4000} onChange={e=>setWhy(e.target.value)}/>
     <p className={s.hint}>{t.fromRecord}</p></div>
    {error&&<p className={cx(d.pill,d.urg,s.alert)} role="alert">{error}</p>}
    <button type="submit" className={cx(d.sm,d.p,s.big)} disabled={busy} aria-describedby={blocked?ids+"sw":undefined} aria-busy={busy||undefined}>
     <Send aria-hidden="true"/>{busy?t.busy:t.signSend}</button>
    {blocked&&<Why id={ids+"sw"}>{blocked}</Why>}
   </form>
   <LetterSheet l={letter} t={t} lang={lang} head={head} sheet={sheet}/>
  </div>
 </DrawnSidePanel>;
}

/* ---------------- "Referral · {patient}": where it is, what can be done, the signed letter ---------------- */
function OpenPanel({row,who,lang,note,run,onNote,onAgain,onToast}:{row:Row;who:PatientIdentity|undefined;lang:Lang;note:string;run:ReturnType<typeof useReferralRun>;
 onNote:(n:string)=>void;onAgain:()=>void;onToast:(s:string)=>void}){
 const t=WORDS[lang],staff=useStaffNames(),head=usePrintLetterhead(lang),ids=useId(),sheet=useRef<HTMLDivElement>(null);
 const [hist,setHist]=useState<{creator:string|null;sentAt:string|null}|null|"failed">(null);
 const [proofs,setProofs]=useState<ReturnType<typeof attendanceProof>|"failed"|"reading">("reading");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const [nc,setNc]=useState(""),[cancelText,setCancelText]=useState(""),[replyText,setReplyText]=useState("");
 useEffect(()=>{let live=true;void readHistory(row.id).then(h=>{if(live)setHist(h??"failed");});
  if(row.status==="TRANSFERRED")void readIssuedProofs(true).then(v=>{if(live)setProofs(v?attendanceProof(v,row):"failed");});
  return()=>{live=false;};},[row]);
 const act=async(route:string,body:Record<string,unknown>,done:string)=>{
  if(busy)return;setBusy(true);setError("");
  try{const r=await run(route,body);if(r.ok){onNote(done);onToast(done);}else setError(r.message);}finally{setBusy(false);}
 };
 const action=(name:string,extra:Record<string,unknown>={})=>({expectedVersion:row.version,proofId:null,...extra});
 const st=row.status,open=SENT_STATES.includes(st),stage=stageOf(st);
 const big=(label:string,onClick:(()=>void)|null,primary=false,icon?:ReactNode,why?:string)=>{const k=ids+"-"+label.toLowerCase().replace(/[^a-z0-9]+/g,"-");return <>
  <button type="button" className={cx(d.sm,primary&&d.p,s.big)} disabled={busy} aria-describedby={why?k:undefined} onClick={onClick??(()=>setNc(NOT_CONNECTED[lang]))}>{icon}{label}</button>
  {why&&<Why id={k}>{why}</Why>}</>;};
 let acts:ReactNode=null;
 if(open&&stage<3){
  acts=<>
   {/* AGENTS 5 / M16: preparing, authorizing and sending are three different people. These two buttons are not in the drawing (see CONFLICTS). */}
   {st==="DRAFT"&&big(t.authorize,()=>void act("action/"+row.id+"/authorize",action("authorize"),t.doneAuthorize),true,<Check aria-hidden="true"/>)}
   {st==="AUTHORIZED"&&big(t.sendReferral,()=>void act("action/"+row.id+"/send",action("send"),t.doneSend),true,<Send aria-hidden="true"/>)}
   {big(t.sendReminder,null,st==="SENT",<Bell aria-hidden="true"/>,t.whyReminder)}
   {big(t.makeUrgent,urgentOf(row.urgency)?null:()=>void act("escalate/"+row.id,{level:"URGENT",reasonCode:ACTION_CODES.urgent},t.doneUrgent),false,undefined,urgentOf(row.urgency)?t.whyAlreadyUrgent:undefined)}
   <label className={d.label} htmlFor={ids+"cr"} style={{marginTop:8}}>{t.cancelReason}</label>
   <textarea id={ids+"cr"} className={d.in} style={{marginBottom:8}} value={cancelText} maxLength={2000} onChange={e=>setCancelText(e.target.value)} aria-describedby={ids+"crw"}/><Why id={ids+"crw"}>{t.whyCancelText}</Why>
   {big(t.cancelReferral,()=>void(st==="SENT"?act("action/"+row.id+"/withdraw",{expectedVersion:row.version,reasonCode:ACTION_CODES.withdraw},t.doneCancel)
    :act("action/"+row.id+"/cancel",action("cancel"),t.doneCancel)))}
  </>;
 }else if(open){
  const attendWhy=st==="ACCEPTED"?t.whyAttendHandover:st==="TRANSFERRED"?(proofs==="failed"?t.whyAttendProofFailed:proofs==="reading"?t.busy:proofs?"":t.whyAttendProof):"";
  acts=st==="ATTENDED"?big(t.readClose,null,true,<Check aria-hidden="true"/>,t.whyClose)
   :big(t.attended,st==="TRANSFERRED"&&typeof proofs==="string"&&proofs!=="failed"&&proofs!=="reading"?()=>void act("action/"+row.id+"/attend",{expectedVersion:row.version,proofId:proofs},t.doneAttended):null,true,<Check aria-hidden="true"/>,attendWhy||undefined);
 }else if(st==="REJECTED"){
  acts=<>{big(t.correctAgain,onAgain,true,<Send aria-hidden="true"/>)}
   {big(t.closeReferral,()=>void act("action/"+row.id+"/withdraw",{expectedVersion:row.version,reasonCode:ACTION_CODES.closeRefused},t.doneClose))}</>;
 }
 const letter:Letter={who,patient:row.patient_ref.toLowerCase(),from:hist&&hist!=="failed"&&hist.creator?staffName(staff,hist.creator,lang):"—",
  to:fill(t.facility,{f:facilityRef(row.recipient_facility)}),urgency:row.urgency,reason:referralReasonLabel(row.reason_code,lang),summary:t.summaryKept,
  signed:stage>=1||st==="REJECTED"||(hist&&hist!=="failed"&&hist.sentAt)?{at:hist&&hist!=="failed"?hist.sentAt:null}:false};
 return <div className={s.two}>
  <div>
   <div style={{marginBottom:12}}><Track row={row} t={t}/></div>
   {note&&<p className={cx(d.pill,d.ok,s.note)} role="status"><Check aria-hidden="true"/>{note}</p>}
   {st==="ATTENDED"&&<div className={s.replyBox}><b>{t.reply}</b><small>{t.whyReplyText}</small>
    <textarea className={d.in} aria-label={t.reply} value={replyText} maxLength={4000} onChange={e=>setReplyText(e.target.value)} style={{marginTop:8}}/></div>}
   {hist==="failed"&&<p className={cx(d.pill,d.warn,s.alert)} role="status">{t.detailFailed}</p>}
   {error&&<p className={cx(d.pill,d.urg,s.alert)} role="alert">{error}</p>}
   {acts}
   {big(t.printLetter,()=>{if(sheet.current)printElement(sheet.current,t.letter,lang);},false,<Printer aria-hidden="true"/>)}
   {big(t.openRecord,null,false,<User aria-hidden="true"/>,t.whyRecord)}
   {nc&&<p className={cx(d.pill,d.warn,s.alert)} role="status" data-not-connected>{nc}</p>}
  </div>
  <LetterSheet l={letter} t={t} lang={lang} head={head} sheet={sheet}/>
 </div>;
}
export default DrawnReferrals;

/** Drawn "Reply to the referring clinician" (2-doctor.html <REF>, To answer): Accept and book, Decline and send back, Ask for more information,
 *  Mark seen and send reply. M16 has no list of referrals sent to this doctor yet, so the reply ends on the not-connected notice. */
function replyForm(lang:Lang):NyForm{
 const fr=lang==="fr";
 const acts=fr?["Accepter et programmer","Refuser et renvoyer","Demander plus d’informations","Marquer vu et envoyer la réponse"]:["Accept and book","Decline and send back","Ask for more information","Mark seen and send reply"];
 return {title:fr?"Répondre au clinicien référent":"Reply to the referring clinician",submit:fr?"Envoyer":"Send",
  fields:[{label:fr?"Réponse":"Answer",kind:"select",options:acts,required:true},{label:fr?"Date du rendez-vous (si accepté)":"Appointment date (if accepting)",kind:"date"},
   {label:fr?"Message (nécessaire pour refuser ou demander)":"Message (needed to decline or ask)",kind:"area"}],
  check:v=>(v[0]===acts[1]||v[0]===acts[2])&&!(v[2]??"").trim()?(fr?"Écrivez d’abord un court message":"Write a short message first"):""};
}

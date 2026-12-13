"use client";
/**
 * The doctor's Clinical documents page exactly as drawn (2-doctor.html <GAP> 6 with <ACT>/<TPL> and the <DOCX> list standard):
 * - the head card, the four "New …" buttons, the All / Draft / Signed tabs, the "Documents" list card (Number, Document, Patient, Date, State,
 *   Open) and the two charts "Signed and draft" and "By kind";
 * - Open: the page becomes the document (Back, title, Edit + Sign + Print for a draft, Amend + Print for a signed one), the printed sheet with
 *   the letterhead, then "Show in French" and, once signed, "Send to patient";
 * - Edit / Amend: the "Details" card (Patient, Text, Preview and sign, Save draft); Sign: the drawn side panel.
 *
 * The documents are the doctor's own clinical notes, read as the clinical documents screen reads them (clinical-core note-index and notes/{id}
 * of each visit): the notes waiting for the doctor's signature and the visits of the doctor's consultations in progress. Writing and signing use
 * the note commands (note.write_draft, note.sign; note.start_amendment, note.update_amendment, note.sign_amendment). A signed note is never
 * written to again (AGENTS 5): Amend makes a new amendment note. The four drawn "New …" templates have no document-template service yet: they
 * are on (owner order 14 December 2026) and say plainly that nothing was saved. A failed read is said as failed, never as "no documents".
 */
import {useCallback,useEffect,useId,useMemo,useRef,useState} from "react";
import {ArrowLeft,CalendarDays,Eye,FileBadge,FileText,Files,Hash,Languages,ListChecks,LogOut,MousePointerClick,PenLine,Printer,Save,Send,Signature,ClipboardList,User,UserRound} from "lucide-react";
import d from "../drawing.module.css";
import s from "./documents.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {NotYetForm,type NyForm} from "../results/not-yet";
import {IssueDocument} from "./IssueDocument";
import {DrawnHead,DrawnTabs,DrawnTools,ThIcon,drawn} from "../../dashboards/doctor/DrawnPage";
import {CountRing,CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore} from "../../dashboards/doctor/DrawnMore";
import {StateMessage} from "../../dashboards/kit";
import {usePatientIdentities,patientLabel,type PatientIdentity} from "../../shared-pickers/pickers";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {staffName,useStaffNames} from "../../notes/use-staff-names";
import {useOwnConsultations} from "../../encounters/OwnConsultations";
import {printElement} from "../../consultation/print-document";
import {PrintLetterhead,usePrintLetterhead} from "../../print/Letterhead";
import {notSavedMessage} from "../../consultation/drawer-commands";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {showTime} from "../../../lib/facility-profile";
import {recordNumber} from "../../../lib/registry/patient-search";
import {sectionLabel} from "../../../lib/clinical-documents/clinical-documents.mjs";
import {uuidV4} from "../../../lib/uuid";
import {base,fetchNote,getJson,useNoteCommands,type NoteDetail} from "./note-commands";
import {SHEET,WORDS,fill,type Lang,type Words} from "./words";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** At most this many visits and notes are read, so a long worklist cannot flood the service (same bound as the clinical documents screen). */
const MAX_VISITS=12,MAX_NOTES=60,PAGE=8;
const DRAFT=new Set(["DRAFT","REVIEW","READY"]),SIGNED=new Set(["SIGNED","AMENDED"]);
const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";

type Doc={key:string;patient:string;encounter:string;note:NoteDetail;at:string|null};
type Visit={patient:string;encounter:string;at:string|null};
type Phase="reading"|"ready"|"partial"|"failed"|"denied"|"login";

/** The doctor's own notes: those waiting for the doctor's signature, and the notes of the doctor's consultations in progress. */
function useMyDocuments(me:string|null,own:{phase:string;own:{patientId:string;encounterId:string;startedAt:string|null}[]|null}){
 const [state,setState]=useState<{phase:Phase;docs:Doc[]}>({phase:"reading",docs:[]});
 const [n,setN]=useState(0);
 const ownKey=own.phase==="ready"?(own.own??[]).map(o=>o.patientId+"/"+o.encounterId+"/"+(o.startedAt??"")).join(","):own.phase;
 useEffect(()=>{
  if(own.phase==="reading")return;
  const controller=new AbortController(),signal=controller.signal;
  void (async()=>{
   const w=await getJson("/api/clinical/notes/awaiting-signature?page=0&size=100",signal);
   if(signal.aborted)return;
   const items=w.status===200&&Array.isArray(obj(w.body).items)?(obj(w.body).items as unknown[]).map(obj):null;
   const visits=new Map<string,Visit>();
   const add=(patient:string,encounter:string,at:string|null)=>{if(!UUID.test(patient)||!UUID.test(encounter))return;const k=patient.toLowerCase()+"/"+encounter.toLowerCase();
    if(!visits.has(k))visits.set(k,{patient:patient.toLowerCase(),encounter:encounter.toLowerCase(),at});};
   for(const i of items??[])if(str(i.kind)==="SIGN")add(str(i.patientId),str(i.encounterId),str(i.since)||null);
   for(const o of own.own??[])add(o.patientId,o.encounterId,o.startedAt);
   if(!items&&own.phase!=="ready"){setState({phase:w.status===401?"login":w.status===403||w.status===404?"denied":"failed",docs:[]});return;}
   let failed=!items||own.phase!=="ready";
   const docs:Doc[]=[];let budget=MAX_NOTES;
   await Promise.all([...visits.values()].slice(0,MAX_VISITS).map(async v=>{
    const r=await getJson(base(v.patient,v.encounter)+"note-index?limit=100",signal);
    const notes=r.status===200?obj(obj(r.body).data).notes:null;
    if(!Array.isArray(notes)){failed=true;return;}
    for(const row of notes.map(obj)){
     const id=str(row.id);
     if(!UUID.test(id)||str(row.status)==="ENTERED_IN_ERROR"||budget<=0)continue;
     budget--;
     const got=await fetchNote(v.patient,v.encounter,id,signal);
     if(!got.note){failed=true;continue;}
     if(me&&got.note.author&&got.note.author.toLowerCase()!==me.toLowerCase())continue;
     docs.push({key:v.encounter+"/"+id.toLowerCase(),patient:v.patient,encounter:v.encounter,note:got.note,at:got.note.signedAt??got.note.updatedAt??got.note.createdAt??v.at});
    }
   }));
   if(signal.aborted)return;
   docs.sort((a,b)=>(Date.parse(b.at??"")||0)-(Date.parse(a.at??"")||0));
   setState({phase:failed?(docs.length?"partial":"failed"):"ready",docs});
  })();
  return()=>controller.abort();
 },[me,ownKey,n,own.phase,own.own]);// eslint-disable-line react-hooks/exhaustive-deps
 return {...state,reload:useCallback(()=>setN(x=>x+1),[])};
}

const isDraft=(n:NoteDetail)=>DRAFT.has(n.status);
/** "Female · 34 years", in the given language; a sex not recorded is said so (AGENTS 1). */
function facts(who:PatientIdentity|undefined,lang:Lang):string{
 const w=SHEET[lang],sx=String(who?.sex??"").toLowerCase();
 return [sx==="female"||sx==="f"?w.female:sx==="male"||sx==="m"?w.male:w.notRecorded,who?.age!=null?who.age+" "+w.years:null].filter(Boolean).join(" · ");
}
/** The note text as written; a note kept only in sections is shown section by section. */
function textOf(n:NoteDetail,lang:Lang):string{
 if(n.body.trim())return n.body;
 return Object.entries(n.sections).filter(([,v])=>v.trim()).map(([k,v])=>sectionLabel(k,lang)+":\n"+v.trim()).join("\n\n");
}
/** The drawn gDocBody(): a short line ending with ":" or an upper-case line is a heading; the rest are paragraphs. */
function Body({text}:{text:string}){
 return <div className={s.body}>{text.split("\n").map((l,i)=>{const x=l.trim();if(!x)return null;
  if(x.length>3&&x===x.toUpperCase()&&/[A-Z]/.test(x))return <div key={i} className={s.bodyHead}>{x}</div>;
  if(x.endsWith(":")&&x.length<40)return <div key={i} className={s.bodyHead}>{x.slice(0,-1).toUpperCase()}</div>;
  return <p key={i}>{l}</p>;})}</div>;
}

export function DrawnClinicalDocuments(){
 const [lang]=useShellLanguage(),L=lang as Lang,t=WORDS[L];
 const me=useCurrentStaff(),staff=useStaffNames(),own=useOwnConsultations(true);
 const mine=useMyDocuments(me,own);
 const who=usePatientIdentities(mine.docs.map(x=>x.patient));
 const send=useNoteCommands();
 const [tab,setTab]=useState<"all"|"draft"|"signed">("all"),[query,setQuery]=useState(""),[page,setPage]=useState(1);
 const [view,setView]=useState<null|{key:string;mode:"view"|"edit"|"amend"}>(null);
 const [opened,setOpened]=useState<null|{doc:Doc;phase:"reading"|"ready"|"denied"|"failed"}>(null);
 const [fr,setFr]=useState(false),[signing,setSigning]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[toast,setToast]=useState("");
 const [text,setText]=useState(""),[pin,setPin]=useState(""),[form,setForm]=useState<DocForm|null>(null),[issue,setIssue]=useState(false);
 const amendId=useRef(new Map<string,string>()),started=useRef(new Set<string>());
 const ids=useId(),sheet=useRef<HTMLDivElement>(null),head=usePrintLetterhead(fr?"fr":L);
 useEffect(()=>{if(!toast)return;const tm=setTimeout(()=>setToast(""),2600);return()=>clearTimeout(tm);},[toast]);

 const kind=(n:NoteDetail,lg:Lang=L)=>(n.title.trim()||SHEET[lg].clinicalNote)+(n.parent?" ("+WORDS[lg].amendment+")":"");
 const name=(p:string)=>patientLabel(who[p]?{...who[p],age:null}:undefined,L);
 const counts={all:mine.docs.length,draft:mine.docs.filter(x=>isDraft(x.note)).length,signed:mine.docs.filter(x=>SIGNED.has(x.note.status)).length};
 const tabbed=mine.docs.filter(x=>tab==="all"||(tab==="draft"?isDraft(x.note):SIGNED.has(x.note.status)));
 const q=query.trim().toLocaleLowerCase(L);
 const shown=q?tabbed.filter(x=>[kind(x.note),name(x.patient),recordNumber(x.patient),x.at?showTime(x.at,{part:"date"}):""].some(v=>v.toLocaleLowerCase(L).includes(q))):tabbed;
 const pages=Math.max(1,Math.ceil(shown.length/PAGE)),pg=Math.min(page,pages),slice=shown.slice((pg-1)*PAGE,pg*PAGE);
 const kinds=useMemo(()=>{const m=new Map<string,number>();for(const x of mine.docs)m.set(kind(x.note),(m.get(kind(x.note))??0)+1);return [...m.entries()];},[mine.docs,L]);// eslint-disable-line react-hooks/exhaustive-deps
 const ready=mine.phase==="ready"||mine.phase==="partial";

 /** Reads the note again, so what is shown is what the service holds now. */
 const reopen=useCallback(async(doc:Doc,mode:"view"|"edit"|"amend"="view")=>{
  setOpened({doc,phase:"reading"});setView({key:doc.key,mode});setError("");
  const got=await fetchNote(doc.patient,doc.encounter,doc.note.id);
  if(got.note){const fresh={...doc,note:got.note};setOpened({doc:fresh,phase:"ready"});if(mode!=="view")setText(textOf(got.note,L));}
  else setOpened({doc,phase:got.status===401||got.status===403||got.status===404?"denied":"failed"});
 },[L]);
 const back=()=>{setView(null);setOpened(null);setSigning(false);setFr(false);setError("");mine.reload();};

 /** Save draft (and Preview and sign): a draft is written over; a signed note gets an amendment note with the new text. */
 const save=async(preview:boolean)=>{
  if(!opened||opened.phase!=="ready"||busy||!view)return;
  if(!text.trim()){setToast(t.toastText);return;}
  const {doc}=opened,n=doc.note;setBusy(true);setError("");
  try{
   let target=n.id,amend=!!n.parent;
   if(view.mode==="amend"){
    // One amendment per signed note and session: a retry continues the same amendment.
    const id=amendId.current.get(n.id)??uuidV4();amendId.current.set(n.id,id);
    if(!started.current.has(id)){
     const o=await send(doc.patient,doc.encounter,"note.start_amendment",{noteId:id,parentId:n.id});
     if(o.kind!=="saved"){setError(notSavedMessage(o,L));return;}
     started.current.add(id);
    }
    target=id;amend=true;
   }
   const o=await send(doc.patient,doc.encounter,amend?"note.update_amendment":"note.write_draft",{noteId:target,body:text.trim().slice(0,8192)});
   if(o.kind!=="saved"){setError(notSavedMessage(o,L));return;}
   if(view.mode==="amend"){started.current.delete(target);amendId.current.delete(n.id);}
   const fresh:Doc={...doc,key:doc.encounter+"/"+target,note:{...n,id:target,parent:amend?(n.parent??n.id):null}};
   if(preview)await reopen(fresh,"view");else{setToast(t.draftSaved);back();}
  }finally{setBusy(false);}
 };
 const sign=async()=>{
  if(!opened||opened.phase!=="ready"||busy)return;
  const {doc}=opened,n=doc.note;setBusy(true);setError("");
  try{
   const o=await send(doc.patient,doc.encounter,n.parent?"note.sign_amendment":"note.sign",{noteId:n.id});
   if(o.kind!=="saved"){setError(notSavedMessage(o,L));return;}
   setSigning(false);setToast(t.signedToast);await reopen(doc,"view");
  }finally{setBusy(false);}
 };

 const charts=ready&&<DrawnCharts label={t.charts}>
  <DrawnChart icon={FileText} title={t.signedDraft} data-chart="signed-draft">
   <CountRing label={t.signedDraft+" ("+counts.all+" "+t.documents+")"} rows={[{key:"draft",label:t.draft,value:counts.draft,tone:"navy"},{key:"signed",label:t.signed,value:counts.signed,tone:"blue"}]}/>
  </DrawnChart>
  <DrawnChart icon={Files} title={t.byKind} data-chart="by-kind">
   {kinds.length?<CountRows label={t.byKind} rows={kinds.map(([k,v],i)=>({key:k,label:k,value:v,tone:i%2?"blue":"navy"}))}/>:<p className={drawnMore.none}>{t.nothingHere}</p>}
  </DrawnChart>
 </DrawnCharts>;
 const toastEl=<p className={d.toast} role="status" aria-live="polite">{toast}</p>;

 /* ---------- one document: view, edit, amend ---------- */
 if(view&&opened){
  const {doc}=opened,n=doc.note,w=SHEET[fr?"fr":L],signedNote=SIGNED.has(n.status),author=!me||!n.author||n.author.toLowerCase()===me.toLowerCase();
  const title=kind(n,fr?"fr":L);
  const editing=view.mode!=="view";
  return <div className={drawnMore.page} data-drawn-documents="open" lang={L}>
   <header className={s.back}>
    <button type="button" className={d.sm} onClick={back}><ArrowLeft aria-hidden="true"/>{t.back}</button>
    <div className={s.backTitle}><span className={s.tile} aria-hidden="true"><FileText/></span>
     <div><h1>{editing?fill(view.mode==="amend"?t.amendTitle:t.editTitle,{x:kind(n).toLocaleLowerCase(L)}):kind(n)}</h1><p>{t.lineShort}</p></div></div>
    {!editing&&opened.phase==="ready"&&<span className={s.acts}>
     {isDraft(n)?<>
      <button type="button" className={d.sm} disabled={busy} aria-describedby={!author?ids+"na":undefined} onClick={()=>{if(!author){setError(t.whyNotAuthor);return;}setText(textOf(n,L));setView({key:doc.key,mode:"edit"});}}><PenLine aria-hidden="true"/>{t.edit}</button>
      <button type="button" className={cx(d.sm,d.p)} disabled={busy} aria-describedby={!author?ids+"na":undefined} onClick={()=>{if(!author){setError(t.whyNotAuthor);return;}setSigning(true);}}><Signature aria-hidden="true"/>{t.sign}</button>
      {!author&&<span id={ids+"na"} className="visually-hidden">{t.whyNotAuthor}</span>}
     </>:signedNote&&<button type="button" className={d.sm} disabled={busy} onClick={()=>{setText(textOf(n,L));setView({key:doc.key,mode:"amend"});}}><PenLine aria-hidden="true"/>{t.amend}</button>}
     <button type="button" className={d.sm} onClick={()=>{if(sheet.current)printElement(sheet.current,title,fr?"fr":L);}}><Printer aria-hidden="true"/>{t.print}</button>
    </span>}
   </header>
   {error&&<p className={cx(d.pill,d.urg,s.alert)} role="alert">{error}</p>}
   {opened.phase==="reading"&&<StateMessage kind="loading" message={t.opening}/>}
   {opened.phase==="denied"&&<StateMessage kind="denied" message={t.openDenied}/>}
   {opened.phase==="failed"&&<StateMessage kind="unavailable" message={t.openFailed} action={<button type="button" className="button-secondary" onClick={()=>void reopen(doc,view.mode)}>{t.retry}</button>}/>}
   {opened.phase==="ready"&&(editing?
    <form className={cx(drawn.card,s.form)} noValidate onSubmit={e=>{e.preventDefault();void save(true);}}>
     <div className={drawn.cardHead}><h2 id={ids+"dt"}><span className={drawn.cardIcon} aria-hidden="true"><ClipboardList/></span>{t.details}</h2></div>
     <div className={s.field}><label className={d.label} htmlFor={ids+"p"}>{t.patientReq}</label>
      <select id={ids+"p"} className={d.in} value={doc.patient} onChange={()=>undefined} aria-describedby={ids+"pw"}><option value={doc.patient}>{name(doc.patient)}</option></select>
      <span id={ids+"pw"} className="visually-hidden">{t.whyPatient}</span></div>
     <div className={s.field}><label className={d.label} htmlFor={ids+"x"}>{t.textReq}</label>
      <textarea id={ids+"x"} className={cx(d.in,s.text)} rows={9} maxLength={8192} required value={text} onChange={e=>setText(e.target.value)}/></div>
     <div className={s.acts}>
      <button type="submit" className={cx(d.sm,d.p)} disabled={busy} aria-busy={busy||undefined}><Eye aria-hidden="true"/>{busy?t.busy:t.previewSign}</button>
      <button type="button" className={d.sm} disabled={busy} onClick={()=>void save(false)}><Save aria-hidden="true"/>{t.saveDraft}</button>
     </div>
    </form>
   :<>
    <div className={s.sheet} ref={sheet} lang={fr?"fr":L} data-doc-sheet="">
     <PrintLetterhead model={head} lang={fr?"fr":L}/>
     <h2 className={s.sheetTitle}>{title}</h2>
     <div className={s.facts}>
      <div className={s.fact}><span>{w.patient}</span><b>{name(doc.patient)}</b></div>
      <div className={s.fact}><span>{w.record}</span><b>{recordNumber(doc.patient)}</b></div>
      <div className={s.fact}><span>{w.sexAge}</span><b>{facts(who[doc.patient],fr?"fr":L)}</b></div>
      <div className={s.fact}><span>{w.date}</span><b>{doc.at?showTime(doc.at,{part:"date"}):"—"}</b></div>
     </div>
     <Body text={textOf(n,fr?"fr":L)}/>
     <div className={s.signs}>
      <div className={s.carer}><div className={s.line}>{w.carer}</div></div>
      <div className={s.signer}>{signedNote?<b>{w.signedE}</b>:<b className={s.draftMark}>{w.draft}</b>}
       <div className={s.line}>{staffName(staff,n.signer??n.author,fr?"fr":L)}</div></div>
     </div>
     <div className={s.foot}><span>{w.confidential}</span><span>{signedNote?fill(w.signedOn,{d:n.signedAt?showTime(n.signedAt):"—"}):w.notValid}</span><span>{w.page}</span></div>
    </div>
    <div className={cx(s.acts,s.under)}>
     <button type="button" className={d.sm} aria-pressed={fr} onClick={()=>setFr(x=>!x)}><Languages aria-hidden="true"/>{fr?t.showEn:t.showFr}</button>
     {signedNote&&<button type="button" className={d.sm} aria-describedby={ids+"sp"} onClick={()=>setForm("sendPatient")}><Send aria-hidden="true"/>{t.sendPatient}</button>}
     {signedNote&&<span id={ids+"sp"} className="visually-hidden">{t.whySend}</span>}
    </div>
   </>)}
   {charts}
   <DrawnSidePanel open={signing} width={480} closeLabel={t.close} onClose={()=>setSigning(false)} title={fill(t.signTitle,{x:kind(n)})}>
    <p className={cx(d.pill,d.warn,s.warn)}><Signature aria-hidden="true"/>{t.signWarn}</p>
    <label className={d.label} htmlFor={ids+"pin"}>{t.pin}</label>
    <input id={ids+"pin"} className={d.in} type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={pin} onChange={e=>setPin(e.target.value)} aria-describedby={ids+"pinw"} style={{marginBottom:12}}/>
    <span id={ids+"pinw"} className="visually-hidden">{t.whyPin}</span>
    {error&&<p className={cx(d.pill,d.urg,s.alert)} role="alert">{error}</p>}
    <div className={s.acts}><button type="button" className={cx(d.sm,d.p)} disabled={busy} aria-busy={busy||undefined} onClick={()=>void sign()}><Signature aria-hidden="true"/>{busy?t.busy:t.signNow}</button></div>
   </DrawnSidePanel>
   {form&&<NotYetForm open form={docForms(L)[form]} patient={name(doc.patient)} lang={L} onClose={()=>setForm(null)}/>}
   {toastEl}
  </div>;
 }

 /* ---------- the list ---------- */
 const newButtons:[string,typeof FileBadge,DocForm][]=[[t.newSick,FileBadge,"sick"],[t.newDischarge,LogOut,"discharge"],[t.newReferral,Send,"referral"],[t.newReport,ClipboardList,"report"]];
 return <div className={drawnMore.page} data-drawn-documents="list" lang={L}>
  <DrawnHead icon={FileText} title={t.title} line={t.line} id="ddoc-title"/>
  <div className={s.newGrid} role="group" aria-label={t.newActions}>
   {newButtons.map(([label,I,k])=><button key={label} type="button" className={cx(d.sm,s.newButton)} aria-describedby={ids+"nw"} onClick={()=>setForm(k)}><I aria-hidden="true"/>{label}</button>)}
   <button type="button" className={cx(d.sm,s.newButton)} aria-describedby={ids+"nw"} onClick={()=>setIssue(true)}><FileText aria-hidden="true"/>{L==="fr"?"Établir un document":"Issue a document"}</button>
   <span id={ids+"nw"} className="visually-hidden">{t.whyNew}</span>
  </div>
  <DrawnTabs idPrefix="ddoc" label={t.tabsLabel} active={tab} onChange={v=>{setTab(v);setPage(1);}} tabs={[
   {key:"all",label:t.all,icon:FileText,count:ready?counts.all:undefined},{key:"draft",label:t.draft,icon:FileText,count:ready?counts.draft:undefined},
   {key:"signed",label:t.signed,icon:FileText,count:ready?counts.signed:undefined}]}/>
  <section className={drawn.card} id={"ddoc-panel-"+tab} role="tabpanel" aria-labelledby={"ddoc-tab-"+tab}>
   <div className={drawn.cardHead}><h2 id={ids+"lh"}><span className={drawn.cardIcon} aria-hidden="true"><FileText/></span>{t.list}</h2></div>
   {mine.phase==="reading"?<StateMessage kind="loading" message={t.reading}/>
   :mine.phase==="login"?<StateMessage kind="login" message={t.signin}/>
   :mine.phase==="denied"?<StateMessage kind="denied" message={t.readDenied}/>
   :mine.phase==="failed"?<StateMessage kind="unavailable" message={t.readFailed} action={<button type="button" className="button-secondary" onClick={mine.reload}>{t.retry}</button>}/>
   :<>
    {mine.phase==="partial"&&<NotConnected>{t.partial}</NotConnected>}
    <DrawnTools query={query} onQuery={v=>{setQuery(v);setPage(1);}} searchLabel={t.search}
     showing={shown.length?fill(t.showing,{a:(pg-1)*PAGE+1,b:Math.min(pg*PAGE,shown.length),n:shown.length}):t.nothingMatches}>
     {pages>1&&<span className={s.pager}>{Array.from({length:pages},(_,i)=><button key={i} type="button" className={cx(d.sm,i+1===pg&&d.p)} aria-current={i+1===pg?"page":undefined} onClick={()=>setPage(i+1)}>{i+1}</button>)}</span>}
    </DrawnTools>
    {!shown.length?<p className={drawnMore.none}>{t.nothingHere}</p>:
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.list}</caption>
     <thead><tr><th scope="col"><ThIcon icon={Hash}/>{t.number}</th><th scope="col"><ThIcon icon={FileText}/>{t.document}</th><th scope="col"><ThIcon icon={User}/>{t.patient}</th>
      <th scope="col"><ThIcon icon={CalendarDays}/>{t.date}</th><th scope="col"><ThIcon icon={ListChecks}/>{t.state}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody>{slice.map(x=><tr key={x.key}>
      <td data-label={t.number}><span aria-describedby={ids+"nn"}>—</span></td>
      <td data-primary="" data-label={t.document}>{kind(x.note)}</td>
      <td data-label={t.patient}><span className={s.who}><UserRound aria-hidden="true"/><span><b>{name(x.patient)}</b><small>{facts(who[x.patient],L)}</small></span></span></td>
      <td data-label={t.date}>{x.at?showTime(x.at,{part:"date"}):"—"}</td>
      <td data-label={t.state}>{isDraft(x.note)?<span className={cx(d.pill,d.warn)}>{t.draft}</span>:<span className={cx(d.pill,d.ok)}>{t.signed}</span>}</td>
      <td data-action=""><button type="button" className={cx("button-primary",drawn.rowAction)} onClick={()=>void reopen(x)}><Eye aria-hidden="true"/>{t.open}</button></td>
     </tr>)}</tbody>
    </table></div>}
    <span id={ids+"nn"} className="visually-hidden">{t.noNumber}</span>
    <NotConnected>{t.limited}</NotConnected>
   </>}
  </section>
  {charts}
  {form&&<NotYetForm open form={docForms(L)[form]} patient={null} lang={L} onClose={()=>setForm(null)}/>}
  <IssueDocument open={issue} lang={L} onClose={()=>setIssue(false)}/>
  {toastEl}
 </div>;
}
export default DrawnClinicalDocuments;

type DocForm="sick"|"discharge"|"referral"|"report"|"sendPatient";
/** The drawn "Write" forms with no document template service yet (sick note, discharge summary, referral letter, medical report) and Send to the patient.
 *  Every field works; the last step says nothing was saved. The patient is chosen in the form (no list is read here). */
function docForms(lang:Lang):Record<DocForm,NyForm>{
 const fr=lang==="fr",patient={label:"Patient *",required:true},sign=fr?"Aperçu et signer":"Preview and sign",draft=fr?"Enregistrer le brouillon":"Save draft";
 return {
  sick:{title:fr?"Nouveau certificat d’arrêt de travail":"New sick certificate",submit:sign,second:draft,
   fields:[patient,{label:fr?"Inapte au travail du":"Unfit for work from",kind:"date",required:true},{label:fr?"Au (inclus)":"To (included)",kind:"date",required:true},
    {label:fr?"Peut faire un travail léger":"May do light work",kind:"select",options:fr?["Non","Oui"]:["No","Yes"]},
    {label:fr?"Texte *":"Text *",kind:"area",required:true}]},
  discharge:{title:fr?"Nouveau résumé de sortie":"New discharge summary",submit:sign,second:draft,
   fields:[patient,{label:fr?"Date d’entrée":"Admitted on",kind:"date",required:true},{label:fr?"Date de sortie":"Discharged on",kind:"date",required:true},
    {label:fr?"Diagnostic":"Diagnosis",required:true},{label:fr?"Traitement reçu":"Treatment given",kind:"area"},{label:fr?"Médicaments à la sortie":"Medicines at discharge",kind:"area"},{label:fr?"Suivi":"Follow-up",kind:"area"}]},
  referral:{title:fr?"Nouvelle lettre de référence":"New referral letter",submit:sign,second:draft,
   fields:[patient,{label:fr?"Envoyé à":"Sent to",required:true},{label:fr?"Motif":"Reason",kind:"area",required:true},{label:fr?"Résumé clinique":"Clinical summary",kind:"area"}]},
  report:{title:fr?"Nouveau rapport médical":"New medical report",submit:sign,second:draft,
   fields:[patient,{label:fr?"Destinataire":"Addressed to",required:true},{label:fr?"Texte":"Text",kind:"area",required:true}]},
  sendPatient:{title:fr?"Envoyer au patient":"Send to the patient",submit:fr?"Envoyer":"Send",
   fields:[{label:fr?"Moyen":"How",kind:"select",options:fr?["Application du patient","SMS","Imprimé remis"]:["Patient app","Text message","Handed in print"],required:true},{label:"Message",kind:"area"}]},
 };
}

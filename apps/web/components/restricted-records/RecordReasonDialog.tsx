"use client";
/**
 * Asks for a reason before a restricted patient record is opened. Shown over any staff page when a service asks for it; the reason is stored first,
 * then the record is read.
 */
import {useEffect,useId,useRef,useState,type FormEvent} from "react";
import {Check,CircleHelp,ClipboardList,FlaskConical,PenLine,RotateCw,Siren,Stethoscope,UserRound,X,type LucideIcon} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {readNamesTogether,rememberedName,type NameRecord} from "../../lib/registry/names-together";
import {closeStalePage,saveReason,useQuestion,useStalePage,type Question} from "../../lib/restricted-records/record-reason-browser";
import {OPEN_REASONS,OTHER,TEXT,type Lang} from "../../lib/restricted-records/words";
import styles from "./restricted-records.module.css";

const ICONS:Record<string,LucideIcon>={TREATING_PATIENT:Stethoscope,EMERGENCY_CARE:Siren,TEST_OR_MEDICINE:FlaskConical,OFFICE_WORK:ClipboardList};

/** The browser's own modal dialog: it stands over any sheet of the page, keeps the keyboard inside and gives the focus back. */
function Sheet({title,onClose,lang,children}:{title:string;onClose:()=>void;lang:Lang;children:React.ReactNode}){
 const box=useRef<HTMLDialogElement>(null),id=useId(),close=useRef(onClose);close.current=onClose;
 useEffect(()=>{
  const d=box.current,before=document.activeElement as HTMLElement|null;
  if(d&&!d.open)d.showModal();
  // First at the window: a sheet of the page under this one must not close on the same key.
  const key=(e:KeyboardEvent)=>{if(e.key!=="Escape")return;e.preventDefault();e.stopImmediatePropagation();close.current();};
  window.addEventListener("keydown",key,true);
  return()=>{window.removeEventListener("keydown",key,true);if(d?.open)d.close();before?.focus?.();};
 },[]);
 return <dialog ref={box} className={styles.sheet} aria-labelledby={id} lang={lang} onCancel={e=>{e.preventDefault();close.current();}}><h2 id={id}><CircleHelp aria-hidden="true"/>{title}</h2>{children}</dialog>;
}
/** Asks why a restricted record is opened. The reason is sent to the service before the record is read. */
function Ask({question,lang}:{question:Question;lang:Lang}){
 const t=TEXT[lang],[own,setOwn]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [name,setName]=useState<string|null>(()=>{const n=rememberedName(question.patient)?.legalName;return typeof n==="string"?n:null;});
 useEffect(()=>{
  const stop=new AbortController();
  void readNamesTogether([question.patient],(answers:Record<string,NameRecord|null|undefined>)=>{const n=answers[question.patient]?.legalName;if(typeof n==="string"&&!stop.signal.aborted)setName(n);},{signal:stop.signal}).catch(()=>{});
  return()=>stop.abort();
 },[question.patient]);
 const send=async(code:string,note:string)=>{
  if(busy)return;
  setBusy(true);setError("");
  if(await saveReason(question,code,note)){question.answer(true);return;}
  setBusy(false);setError(t.failed);
 };
 const typed=(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();
  const note=String(new FormData(e.currentTarget).get("note")??"").trim();
  if(note.length<3){setError(t.short);return;}
  void send(OTHER,note);
 };
 return <Sheet title={t.title} lang={lang} onClose={()=>{if(!busy)question.answer(false);}}>
  <p>{t.body}</p>
  {name&&<p className={styles.patient}><UserRound aria-hidden="true"/><span>{t.patient}: <b>{name}</b></span></p>}
  <div className={styles.reasons}>
   {OPEN_REASONS.map(r=>{const I=ICONS[r.code]??ClipboardList;return <button key={r.code} type="button" className="button-secondary" disabled={busy} onClick={()=>void send(r.code,"")}><I aria-hidden="true"/><span>{r.words[lang]}</span></button>;})}
   {!own&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>setOwn(true)}><PenLine aria-hidden="true"/><span>{t.other}</span></button>}
  </div>
  {own&&<form onSubmit={typed} noValidate><label className={styles.own}><span>{t.otherLabel}</span><textarea name="note" rows={2} maxLength={300} autoFocus/></label>
   <button type="submit" className="button-primary" disabled={busy}><Check aria-hidden="true"/><span>{t.send}</span></button></form>}
  <p role="alert" className={styles.error}>{error}</p>
  <div className={styles.foot}><button type="button" className="button-secondary" disabled={busy} onClick={()=>question.answer(false)}><X aria-hidden="true"/><span>{busy?t.saving:t.notNow}</span></button></div>
 </Sheet>;
}
/** Shown on every page (app/layout.tsx) when a marked record is opened; nothing is drawn otherwise. */
export function RecordReasonDialog(){
 const [lang]=useShellLanguage(),question=useQuestion(),stale=useStalePage();
 if(question)return <Ask key={question.patient} question={question} lang={lang}/>;
 if(!stale)return null;
 const t=TEXT[lang];
 return <Sheet title={t.saved} lang={lang} onClose={closeStalePage}><p>{t.again}</p><div className={styles.foot}>
  <button type="button" className="button-secondary" onClick={closeStalePage}><X aria-hidden="true"/><span>{t.close}</span></button>
  <button type="button" className="button-primary" onClick={()=>window.location.reload()}><RotateCw aria-hidden="true"/><span>{t.readAgain}</span></button></div></Sheet>;
}

"use client";
/**
 * Frame of the drawn HR workspace screens (9-hr.html): language, the drawn role, the permissions the screen's buttons need, and the two
 * dialogs every screen opens (a form, a document preview). Presentation only: the HR service decides every command.
 */
import {facilityToday} from "../../../lib/facility-profile";
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import {DateInput} from "../../ui/DateInput";
import {Check,Printer,X,type LucideIcon} from "lucide-react";
import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from "react";
import type {ReactNode} from "react";
import {Dw9} from "../../drawn/Dw9";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useCapabilities,type Capabilities} from "../../ui/ActionButton";
import {containDialogFocus} from "../../../lib/ui/dialog";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../../print/Letterhead";
import {printElement} from "../../consultation/print-document";
import {errorKey,safetyLabel,translate} from "../../../lib/hr/i18n";
import {newKey,type Failure,type Result} from "../../../lib/hr/client";
import {loadOrg,loadAllStaff,type Org,type StaffRow} from "../../../lib/hr/people/source";
import {personaOf} from "../../../lib/hr/people/routes";
import type {Role} from "../../../lib/hr/people/catalogue";
import {jobChoices,type Lang} from "../../../lib/hr/people/model";
import {M24} from "../ui";
import {Btn} from "./blocks";
import styles from "./people.module.css";
import "../../print/paper-preview.css";

export type FormField={k:string;label:string;type:"text"|"area"|"date"|"time"|"number"|"select"|"staff"|"dept"|"job"|"file";req?:boolean;opts?:[string,string][];hint?:string;
 /** shown but not editable (a value another path owns, such as the grade) */
 readOnly?:boolean;
 /** longest text of an area; empty: the 300 characters the service keeps for a note or a reason */
 max?:number;
 /** the choices of a select that the hospital has set up itself, read when the form opens (null: they could not be read), and what to say when there are none */
 choices?:()=>Promise<[string,string][]|null>;noChoice?:string};
export type FormSpec={title:string;intro?:string;fields:FormField[];ok:string;icon?:LucideIcon;initial?:Record<string,string>;
 /** Sends the command. Absent: the form is drawn in full and its Save is disabled with `notConnected`. */
 run?:(values:Record<string,string>,key:string)=>Promise<Result<unknown>>;notConnected?:string;note?:string;onDone?:()=>void;
 /** A further note that has to be read first, for example a value of this hospital. Null: nothing to say, or it could not be read. */
 noteRead?:()=>Promise<string|null>;
 /** What to say once the service has answered, when "saved" is not the whole truth (for example a change that waits for a second person). */
 said?:(data:unknown)=>string};
export type PreviewSpec={name:string;no:string;title:string;body:ReactNode;paper?:"A4"|"A5"|"80mm"};

type Ctx={lang:Lang;t:(en:string,fr:string)=>string;role:Role;online:boolean;caps:Capabilities;
 openForm:(f:FormSpec)=>void;openPreview:(p:PreviewSpec)=>void;say:(m:string)=>void;/** A failure: it stays until closed. */fail:(m:string)=>void};
const Context=createContext<Ctx|null>(null);
export function usePeople():Ctx{const c=useContext(Context);if(!c)throw new Error("PeopleFrame is missing");return c;}

const PERMS=[M24.staffManage,M24.staffApprove,M24.payrollPrepare,M24.rosterManage,M24.attendanceReview,M24.selfRequestDecide,M24.exposureTreat];
export function PeopleFrame({profile,children}:{profile?:string|null;label?:string;children:ReactNode}){
 const [lang]=useShellLanguage();
 const l:Lang=lang==="fr"?"fr":"en";
 const caps=useCapabilities("hr",PERMS);
 const role=useMemo(()=>personaOf(profile,{staffManage:caps.can(M24.staffManage),staffApprove:caps.can(M24.staffApprove),payrollPrepare:caps.can(M24.payrollPrepare),rosterManage:caps.can(M24.rosterManage),exposureTreat:caps.can(M24.exposureTreat)}),[profile,caps]);
 const [online,setOnline]=useState(true);
 const [form,setForm]=useState<FormSpec|null>(null);
 const [preview,setPreview]=useState<PreviewSpec|null>(null);
 const notice=useSavedNotice(),{say,fail}=notice;
 useEffect(()=>{document.documentElement.lang=l;},[l]);
 useEffect(()=>{setOnline(navigator.onLine);const up=()=>setOnline(true),down=()=>setOnline(false);window.addEventListener("online",up);window.addEventListener("offline",down);return()=>{window.removeEventListener("online",up);window.removeEventListener("offline",down);};},[]);
 const t=useCallback((en:string,fr:string)=>l==="fr"?fr:en,[l]);
 const value=useMemo<Ctx>(()=>({lang:l,t,role,online,caps,openForm:setForm,openPreview:setPreview,say,fail}),[l,t,role,online,caps,say,fail]);
 return <Context.Provider value={value}>
  <section aria-label={t("Human resources","Ressources humaines")} lang={l} data-role={role}>
   <Dw9 className={styles.root}>
    {!online&&<div className={`${styles.banner} ${styles.warn}`} role="status"><b>{t("You are offline.","Vous êtes hors connexion.")}</b> {t("Lists show the last answer; changes cannot be sent.","Les listes montrent la dernière réponse ; les changements ne peuvent pas être envoyés.")}</div>}
    {children}
    {form&&<FormDialog spec={form} onClose={()=>setForm(null)}/>}
    {preview&&<PreviewDialog spec={preview} onClose={()=>setPreview(null)}/>}
    <SavedNotice notice={notice} className={styles.toast}/>
   </Dw9>
  </section>
 </Context.Provider>;
}

function failureText(lang:Lang,f:Failure){
 if(f.code==="local"&&f.details[0])return f.details[0];
 if(f.kind==="notconfigured")return lang==="fr"?"Le service RH n’est pas configuré ici.":"The HR service is not configured here.";
 // the cause the service named (a known code only, never an identifier)
 const causes=f.details.map(d=>[d,safetyLabel(lang,d)] as const).filter(([raw,word])=>raw!==word).map(([,word])=>word);
 return translate(lang,errorKey(f.code))+(causes.length?` ${causes.join(". ")}.`:"");
}

function useChoices(need:{staff:boolean;org:boolean}){
 const [staff,setStaff]=useState<StaffRow[]>([]);const [org,setOrg]=useState<Org|null>(null);
 useEffect(()=>{
  const c=new AbortController();
  if(need.staff)void loadAllStaff({},c.signal).then(r=>{if(r.ok&&!c.signal.aborted)setStaff(r.data);});
  if(need.org)void loadOrg(c.signal).then(r=>{if(r.ok&&!c.signal.aborted)setOrg(r.data);});
  return()=>c.abort();
 },[need.staff,need.org]);
 return {staff,org};
}

/** The one form dialog of the HR pages. Its command key lives as long as the dialog, and the first missing field is named before anything is sent. */
function FormDialog({spec,onClose}:{spec:FormSpec;onClose:()=>void}){
 const {lang,t,say}=usePeople();
 const ref=useRef<HTMLDialogElement>(null);
 const key=useRef(newKey());
 const [values,setValues]=useState<Record<string,string>>(spec.initial??{});
 const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const need=useMemo(()=>({staff:spec.fields.some(f=>f.type==="staff"),org:spec.fields.some(f=>f.type==="dept"||f.type==="job")}),[spec]);
 const {staff,org}=useChoices(need);
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();d?.querySelector<HTMLElement>("input,select,textarea")?.focus();},[]);
 const [read,setRead]=useState<Record<string,[string,string][]|null>>({});
 useEffect(()=>{let on=true;for(const f of spec.fields)if(f.choices)void f.choices().then(c=>{if(!on)return;setRead(x=>({...x,[f.k]:c}));
  // one choice only leaves nothing to choose
  if(c?.length===1)setValues(v=>v[f.k]?v:{...v,[f.k]:c[0][0]});});
  return()=>{on=false;};},[spec]);
 const [noted,setNoted]=useState<string|null>(null);
 useEffect(()=>{let on=true;void spec.noteRead?.().then(x=>{if(on)setNoted(x);});return()=>{on=false;};},[spec]);
 // A job is chosen from the hospital's own positions; a hospital that has set up none yet writes it.
 const jobs=jobChoices(org?.positions??[],values.dept);
 const set=(k:string,v:string)=>setValues(x=>({...x,[k]:v}));
 const missing=spec.fields.find(f=>f.req&&!(values[f.k]??"").trim());
 const reason=spec.run?(missing?t("Fill in: ","À remplir : ")+missing.label:null):(spec.notConnected??t("Not connected: the HR service does not take this yet.","Non connecté : le service RH ne prend pas encore cela en charge."));
 async function submit(e:React.FormEvent){
  e.preventDefault();if(!spec.run||missing||busy)return;
  setBusy(true);setError("");
  const r=await spec.run(values,key.current);
  setBusy(false);
  if(!r.ok){setError(failureText(lang,r));return;}
  key.current=newKey();spec.onDone?.();say(spec.said?.(r.data)??spec.title);onClose();
 }
 const reasonId="hrp-form-reason";
 return <dialog ref={ref} className={styles.dialog} aria-labelledby="hrp-form-title" onKeyDown={containDialogFocus} onClose={onClose} onCancel={e=>{e.preventDefault();onClose();}}>
  <form className="cx-form" onSubmit={e=>void submit(e)} noValidate>
   <div className="ch"><h2 id="hrp-form-title">{spec.title}</h2><Btn label={t("Close","Fermer")} icon={X} onClick={onClose}/></div>
   {spec.intro&&<p className="fnote">{spec.intro}</p>}
   {spec.fields.map(f=><label key={f.k}><span>{f.label}{f.req?" *":""}</span>
    {f.type==="area"?<textarea rows={3} value={values[f.k]??""} onChange={e=>set(f.k,e.target.value)} required={f.req} maxLength={f.max??300}/>:
     f.type==="select"||f.type==="staff"||f.type==="dept"||f.type==="job"&&jobs.length>0?<select value={values[f.k]??""} onChange={e=>set(f.k,e.target.value)} required={f.req}>
      <option value="">—</option>
      {f.type==="select"&&(read[f.k]??f.opts)?.map(o=><option key={o[0]} value={o[0]}>{o[1]}</option>)}
      {f.type==="staff"&&staff.map(s=><option key={s.id} value={s.id}>{s.givenName} {s.familyName} · {s.staffNumber}</option>)}
      {f.type==="job"&&jobs.map(j=><option key={j} value={j}>{j}</option>)}
      {f.type==="dept"&&org?.departments.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
     </select>:
     f.type==="file"?<input type="file" required={f.req} onChange={e=>set(f.k,e.target.files?.[0]?.name??"")}/>:
     <DateInput type={f.type==="date"||f.type==="time"?f.type:f.type==="number"?"number":"text"} inputMode={f.type==="number"?"decimal":undefined} value={values[f.k]??""} onChange={e=>set(f.k,e.target.value)} required={f.req} readOnly={f.readOnly} aria-readonly={f.readOnly||undefined} maxLength={200}/>}
    {f.hint&&<small className="fnote">{f.hint}</small>}
    {f.choices&&read[f.k]===null&&<small className={styles.err} role="alert">{t("The choices could not be read. Close the form and open it again.","Les choix n’ont pas pu être lus. Fermez le formulaire et rouvrez-le.")}</small>}
    {f.choices&&read[f.k]?.length===0&&<small className={styles.err} role="alert">{f.noChoice}</small>}</label>)}
   {spec.note&&<p className="fnote">{spec.note}</p>}
   {noted&&<p className="fnote">{noted}</p>}
   {error&&<p className={styles.err} role="alert">{error}</p>}
   <button type="submit" className="button-primary b wide" disabled={!!reason||busy} aria-describedby={reason?reasonId:undefined}><Check aria-hidden="true"/><span>{spec.ok}</span></button>
   {reason&&<p id={reasonId} className={styles.reason}>{reason}</p>}
  </form>
 </dialog>;
}

function PreviewDialog({spec,onClose}:{spec:PreviewSpec;onClose:()=>void}){
 const {lang,t}=usePeople();
 const ref=useRef<HTMLDialogElement>(null);
 const paperRef=useRef<HTMLElement>(null);
 const model=usePrintLetterhead(lang);
 const [view,setView]=useState<"paper"|"screen">("paper");
 const [size,setSize]=useState<"A4"|"A5"|"80mm">(spec.paper??"A4");
 useEffect(()=>{const d=ref.current;if(d&&!d.open)d.showModal();d?.querySelector<HTMLElement>("button")?.focus();},[]);
 const today=facilityToday();
 return <dialog ref={ref} className={`${styles.dialog} ${styles.wide}`} aria-labelledby="hrp-pv-title" onKeyDown={containDialogFocus} onClose={onClose} onCancel={e=>{e.preventDefault();onClose();}}>
  <div className={styles.pvbar}>
   <b id="hrp-pv-title">{spec.name}</b>
   <label className="fsel">{t("Paper","Papier")}<select value={size} onChange={e=>setSize(e.target.value as typeof size)}><option>A4</option><option>A5</option><option>80mm</option></select></label>
   <button type="button" className="button-primary b" onClick={()=>paperRef.current&&printElement(paperRef.current,spec.name,lang)}><Printer aria-hidden="true"/><span>{t("Print","Imprimer")}</span></button>
   <Btn label={t("Close","Fermer")} icon={X} onClick={onClose}/>
  </div>
  <div className={styles.viewbar} role="group" aria-label={t("View","Vue")}>
   <button type="button" aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{t("Print preview","Aperçu avant impression")}</button>
   <button type="button" aria-pressed={view==="screen"} onClick={()=>setView("screen")}>{t("On screen","À l’écran")}</button>
  </div>
  {/* The paper stays mounted while the screen copy shows, so Print prints the paper either way. */}
  <div className="paper-stage" hidden={view!=="paper"}><article ref={paperRef} data-paper={size==="A5"?"a5":size==="80mm"?"receipt-80mm":"a4"} className={`mc-lh-paper paper-sheet ${styles.paper} ${size==="A5"?styles.paperA5:size==="80mm"?styles.paper80:""}`}>
   <PrintWatermark model={model}/>
   <PrintLetterhead model={model} lang={lang}/>
   <PrintTitle level="h1" lang={lang} title={spec.title} number={spec.no} date={today}/>
   {spec.body}
   <PrintFooter model={model} lang={lang} printedAt={today}/>
  </article></div>
  {view==="screen"&&<div className={styles.screenCopy}><h3>{spec.title}</h3><p className="fnote">{spec.no} · {today}</p>{spec.body}</div>}
 </dialog>;
}

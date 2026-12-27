"use client";
// The print preview of a statistics document, and the three actions of a document: preview and print, export Excel, export CSV.
// The screen table, the printout and both files are made from the same rows. Each printout and each file is recorded before it is handed over.
// A print started from the browser itself (its menu) cannot be held back, so it is recorded as it starts; Ctrl+P goes through the Print button.
import {Download,FileSpreadsheet,Printer,X} from "lucide-react";
import {createContext,useContext,useEffect,useRef,useState} from "react";
import type {MouseEvent} from "react";
import {createPortal} from "react-dom";
import {Button} from "../dashboards/kit";
import {displayValue,noteLabel,reasonLabel,statusLabel} from "../../lib/statistics/table.mjs";
import {printGate,rmaNotes} from "../../lib/statistics/report-forms.mjs";
import {loadIdentity} from "../../lib/statistics/reports";
import type {Identity} from "../../lib/statistics/reports";
import type {RmaDocument,RmaTemplate} from "../../lib/statistics/types";
import {csvText,fileName,recordAll,recordedDownload,shortDigest,workbook} from "./download";
import type {BookWords,FileMeta,OutputSubject,Recorded} from "./download";
import {RMA_TEMPLATE} from "./documents";
import type {StatDoc} from "./documents";
import {groupedRows} from "./FigureTable";
import {rt} from "./i18n-reports";
import {Alert,an,areaName,breakdownWords,failKey,fmtTime,periodWords,styles,useLoad,useStat} from "./ui";
import type {T} from "./ui";
import {PrintFooter,PrintLetterhead,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {printWithRelease} from "../print/print-release";

/** The assigned form the report below it is laid out with; null when it is the draft layout shipped with the software. */
export const RmaLayout=createContext<RmaTemplate|null>(null);

/** Why a document was not handed over: the named refusal when the service gave one, otherwise the general wording. */
function refusal(t:T,r:Recorded):string{
 if(r.ok)return "";
 return r.failure&&failKey(r.failure)!=="err.generic"?t(failKey(r.failure))+" "+t("out.nothingDone"):t("out.refused");
}

/**
 * The note of a layout that is not the official form, in both languages: it must be read whatever the language of the screen.
 * With no form assigned by the hospital, it is the note of the draft layout.
 */
export function RmaNote(){
 const assigned=useContext(RmaLayout);
 if(assigned)return assigned.official||!assigned.note?null:<div className={styles.rmaNote} role="note">
  <p lang="en"><strong>{assigned.note.en}</strong></p>
  <p lang="fr"><strong>{assigned.note.fr}</strong></p>
 </div>;
 if(RMA_TEMPLATE.official)return null;
 return <div className={styles.rmaNote} role="note">
  <p lang="en"><strong>{RMA_TEMPLATE.note.en}</strong></p>
  <p lang="fr"><strong>{RMA_TEMPLATE.note.fr}</strong></p>
 </div>;
}
/**
 * The sections of a report laid over its form: each row with its figures, or the word that says why there is none. A figure that is partial or
 * comes from a paper register carries a letter, and the legend under the sections says what each letter means (on screen and on paper).
 */
export function RmaSections({rma}:{rma:RmaDocument}){
 const {lang}=useStat();
 const notes=rmaNotes(rma);
 const mark=(note:string|undefined)=>note?notes.find(n=>n.note===note):undefined;
 return <>{rma.sections.map(s=><table key={s.id} className={`${an.sheetTable} ${styles.docTable}`}>
  <caption className={styles.docCaption}>{s.title}</caption>
  <tbody>{s.rows.map(r=><tr key={r.id}>
   <th scope="row">{r.label}</th>
   <td>{r.cells.map(c=>{
    const n=mark((c as {note?:string}).note);
    return <span key={c.columnId} className={styles.rmaCell}>{r.cells.length>1&&<span>{c.label}: </span>}<strong>{c.value}</strong>
     {n&&<span className={styles.noteMark}> ({n.mark})<span className="visually-hidden"> {noteLabel(n.note,lang)}</span></span>}</span>;
   })}</td>
  </tr>)}</tbody>
 </table>)}
 {notes.length>0&&<dl className={styles.legend} aria-label={rt(lang,"note.legend")}>
  {notes.map(n=><div key={n.mark}><dt>({n.mark})</dt><dd>{noteLabel(n.note,lang)}</dd></div>)}
 </dl>}</>;
}

/** Recorded first, then saved: the DHIS2 file of a signed report. A refusal saves nothing. */
export async function recordedDhis2File(subjects:OutputSubject[],name:string,text:string):Promise<Recorded>{
 const done=await recordAll("EXPORT_DHIS2",subjects);
 if(!done.ok)return done;
 const url=URL.createObjectURL(new Blob([text],{type:"application/json"}));
 const a=document.createElement("a");
 a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
 return done;
}
/** The heading of each signature of a stored report, and what it says while that step has not been done. */
const SIGN_ROLE={prepared:"sign.prepared",approved:"sign.approved",submitted:"sign.submitted"} as const;
const SIGN_NOT={prepared:"sign.notPrepared",approved:"sign.notApproved",submitted:"sign.notSubmitted"} as const;
/** What the settings say, or that it is not configured, or that the settings could not be read: the three are never mixed up. */
function setting(lang:string,identity:Identity|null,value:string|null|undefined):string{
 return value||rt(lang,identity?"facil.notConfigured":"facil.unread");
}

/** One page of a printed statistic: letterhead, period, figures and time of printing. */
function DocPage({doc,generated,titleId,identity}:{doc:StatDoc;generated:string;titleId?:string;identity:Identity|null}){
 const {t,lang,facility,facilityCode}=useStat();
 const r=(key:Parameters<typeof rt>[1],vars?:Record<string,string|number>)=>rt(lang,key,vars);
 const code=identity?.facilityCode??facilityCode;
 const figures=groupedRows(doc.rows);
 const absent=doc.rows.filter(r=>r.status==="NOT_CAPTURED");
 const manyAreas=new Set(doc.rows.map(r=>r.area)).size>1;
 const head=usePrintLetterhead(lang);
 return <article className={`${an.sheet} ${styles.doc} mc-lh-paper`} lang={lang}>
  {/* Universal letterhead (owner's drawing). The report's own identity block below (facility code, district, region) is unchanged. */}
  <PrintWatermark model={head}/>
  <PrintLetterhead model={head} lang={lang}/>
  <header className={an.sheetHead}>
   <div>
    <strong>{identity?.facilityNameOnReports||facility||t("print.noHospitalName")}</strong>
    <span>{code?t("print.facilityCode",{code}):identity?t("print.noFacilityCode"):r("facil.codeUnread")}</span>
    <span>{r("facil.district")}{t("common.colon")}{setting(lang,identity,identity?.district)}</span>
    <span>{r("facil.region")}{t("common.colon")}{setting(lang,identity,identity?.region)}</span>
    <span>{r("facil.focal")}{t("common.colon")}{setting(lang,identity,identity?.surveillanceFocalPerson)}</span>
    {doc.counted&&<span>{r("count.label")}{t("common.colon")}{doc.counted}</span>}
   </div>
   <span>{t("print.generated",{time:generated})}</span>
  </header>
  <h3 id={titleId} className={an.sheetTitle}>{doc.title}</h3>
  {doc.rma&&<RmaNote/>}
  <dl className={styles.docMeta}>
   <div><dt>{t("doc.period")}</dt><dd>{periodWords(doc.periodStart,doc.periodEnd)}</dd></div>
   <div><dt>{t("doc.cutoff")}</dt><dd>{doc.cutoff?fmtTime(lang,doc.cutoff):t("doc.cutoffUnknown")}</dd></div>
   <div><dt>{t("doc.status")}</dt><dd>{doc.status}</dd></div>
   <div><dt>{t("doc.revision")}</dt><dd>{doc.revision}</dd></div>
   {doc.form&&<div><dt>{r("form.form")}</dt><dd>{doc.form}</dd></div>}
   <div><dt>{t("doc.reference")}</dt><dd className={styles.digest}>{shortDigest(doc.rows)}</dd></div>
  </dl>
  {doc.rma&&<RmaSections rma={doc.rma}/>}
  {figures.length===0?<p>{t("doc.noFigures")}</p>:
  <table className={`${an.sheetTable} ${styles.docTable}`}>
   <caption className={styles.docCaption}>{t("doc.figures")}</caption>
   <thead><tr>
    {manyAreas&&<th scope="col">{t("fig.area")}</th>}
    <th scope="col">{t("fig.indicator")}</th><th scope="col">{t("fig.breakdown")}</th><th scope="col" data-num>{t("fig.value")}</th>
    <th scope="col" data-num>{t("fig.numerator")}</th><th scope="col" data-num>{t("fig.denominator")}</th><th scope="col">{t("fig.status")}</th>
   </tr></thead>
   <tbody>{figures.map((r,i)=><tr key={i}>
    {manyAreas&&<td>{areaName(t,r.area)}</td>}
    <td>{r.indicator}</td><td>{breakdownWords(t,r.dims)}</td><td data-num>{displayValue(r,lang)}</td>
    <td data-num>{r.numerator===""?"—":r.numerator}</td><td data-num>{r.denominator===""?"—":r.denominator}</td><td>{statusLabel(r.status,lang)}{r.note?" · "+noteLabel(r.note,lang):""}</td>
   </tr>)}</tbody>
  </table>}
  <section className={styles.docBlock}>
   <h4>{t("nc.title")}</h4>
   {absent.length===0?<p>{t("nc.none")}</p>:
   <table className={`${an.sheetTable} ${styles.docTable}`}>
    <thead><tr>{manyAreas&&<th scope="col">{t("fig.area")}</th>}<th scope="col">{t("fig.indicator")}</th><th scope="col">{t("nc.reason")}</th></tr></thead>
    <tbody>{absent.map((r,i)=><tr key={i}>{manyAreas&&<td>{areaName(t,r.area)}</td>}<td>{r.indicator}</td><td>{reasonLabel(r.note,lang)}</td></tr>)}</tbody>
   </table>}
  </section>
  <section className={styles.signatures} aria-label={t("print.signatures")}>
   {doc.signatures?doc.signatures.map(s=><div key={s.role} className={styles.signed}>
    <strong>{r(SIGN_ROLE[s.role])}</strong>
    {s.name?<dl>
     <div><dt>{t("print.name")}</dt><dd>{s.name}</dd></div>
     <div><dt>{r("sign.title")}</dt><dd>{setting(lang,identity,s.title)}</dd></div>
     <div><dt>{r("sign.at")}</dt><dd>{fmtTime(lang,s.at)}</dd></div>
    </dl>:<p>{r(SIGN_NOT[s.role])}</p>}
    <span>{t("print.signature")}</span>
   </div>):(["print.preparedBy","print.verifiedBy","print.approvedBy"] as const).map(role=><div key={role} className={styles.signature}>
    <strong>{t(role)}</strong>
    <span>{t("print.name")}</span><span>{t("print.signature")}</span><span>{t("print.date")}</span>
   </div>)}
   <div className={styles.stamp}><span>{t("print.stamp")}</span></div>
  </section>
  <footer className={an.sheetFoot}>
   <p>{t("print.footer",{reference:shortDigest(doc.rows),time:generated})}</p>
  </footer>
  <PrintFooter model={head} lang={lang} printedAt={generated}/>
 </article>;
}

/**
 * The document as it will print (A4), in a modal dialog. Beside the dialog sits a plain copy, hidden on screen: printing shows that copy alone
 * (globals.css, data-m28-print) in normal page flow, with page numbers from the page rule of statistics.module.css.
 * Print records the printout first and then opens the browser's print window. There is no PDF file of its own: the print window saves one.
 */
export function StatPrint({doc,onClose}:{doc:StatDoc;onClose:()=>void}){
 const {t,lang}=useStat();
 const ref=useRef<HTMLDialogElement>(null);
 const [mounted,setMounted]=useState(false);
 const [busy,setBusy]=useState(false);
 const [note,setNote]=useState("");
 const [generated]=useState(()=>fmtTime(lang,new Date().toISOString()));
 const gate=useRef(printGate());
 // A signed report carries the identity written at its signature; everything else prints the settings in force now.
 const settings=useLoad(s=>doc.identity?new Promise<never>(()=>{}):loadIdentity({signal:s}),[doc.identity],false);
 const identity=doc.identity??settings.data??null;
 const waiting=!doc.identity&&settings.phase==="loading";
 useEffect(()=>setMounted(true),[]);
 useEffect(()=>{const d=ref.current;if(mounted&&d&&!d.open)d.showModal();},[mounted]);
 const print=async()=>{
  setBusy(true);setNote("");
  const done=await recordAll("PRINT",doc.subjects);
  setBusy(false);if(done.ok)gate.current.recorded();
  if(done.ok)void printWithRelease({documentKind:"STATISTICS_REPORT",documentRef:""});else setNote(refusal(t,done));
 };
 const latest=useRef({print,subjects:doc.subjects,t,held:busy||waiting});
 latest.current={print,subjects:doc.subjects,t,held:busy||waiting};
 // While the preview is open: Ctrl+P is the Print button (recorded first, refused when the record is refused). A print started from the browser's
 // own menu cannot wait for an answer, so it is recorded as it starts, once, and a refusal is said on the preview afterwards.
 useEffect(()=>{
  const before=()=>{
   if(!gate.current.mustRecord())return;
   void recordAll("PRINT",latest.current.subjects).then(done=>{if(!done.ok)setNote(latest.current.t("out.refused"));});
  };
  const after=()=>gate.current.printed();
  const key=(e:KeyboardEvent)=>{
   if(!(e.ctrlKey||e.metaKey)||e.altKey||e.key.toLowerCase()!=="p")return;
   e.preventDefault();
   if(!latest.current.held)void latest.current.print();
  };
  window.addEventListener("beforeprint",before);window.addEventListener("afterprint",after);window.addEventListener("keydown",key,true);
  return()=>{window.removeEventListener("beforeprint",before);window.removeEventListener("afterprint",after);window.removeEventListener("keydown",key,true);};
 },[]);
 if(!mounted)return null;
 return createPortal(<RmaLayout.Provider value={doc.layout??null}>
  <dialog ref={ref} className={an.preview} aria-labelledby="stat-print-h" onClose={onClose} onClick={e=>{if(e.target===ref.current)ref.current?.close();}}>
   <div className={an.previewBar}>
    <h2 id="stat-print-h">{t("print.previewOf",{title:doc.title})}</h2>
    <span className={an.sheetActions}>
     <Button variant="primary" icon={Printer} busy={busy||waiting} onClick={print}>{t("print.print")}</Button>
     <Button variant="quiet" icon={X} onClick={()=>ref.current?.close()}>{t("common.close")}</Button>
    </span>
    <p className={styles.helper}>{t("print.pdfHint")}</p>
    {note&&<Alert>{note}</Alert>}
   </div>
   <div className={an.previewBody} tabIndex={0} role="region" aria-labelledby="stat-print-h">
    <DocPage doc={doc} generated={generated} titleId="stat-print-t" identity={identity}/>
   </div>
  </dialog>
  <div data-m28-print aria-hidden="true" className={`${an.printCopy} ${styles.printPage}`}><DocPage doc={doc} generated={generated} identity={identity}/></div>
 </RmaLayout.Provider>,document.body);
}

/**
 * Preview and print, Export Excel, Export CSV for one document. `doc` is null while there is nothing to hand over.
 * A file is recorded and then saved; when the record is refused nothing is saved and the reason is shown.
 */
export function DocActions({doc,primary=true}:{doc:StatDoc|null;primary?:boolean}){
 const {t,lang,facility}=useStat();
 const [open,setOpen]=useState(false);
 const [busy,setBusy]=useState(false);
 const [note,setNote]=useState("");
 const trigger=useRef<HTMLElement|null>(null);
 const back=()=>requestAnimationFrame(()=>trigger.current?.focus());
 const words=():BookWords=>({figures:t("book.figures"),notCaptured:t("book.notCaptured"),about:t("book.about"),indicator:t("fig.indicator"),area:t("fig.area"),reason:t("nc.reason"),
  facility:t("book.facility"),period:t("doc.period"),cutoff:t("doc.cutoff"),digest:t("book.digest"),reference:t("doc.reference"),generated:t("book.generated"),title:t("book.title"),status:t("doc.status")});
 const meta=(d:StatDoc):FileMeta=>({title:d.title,facility,period:d.periodStart+" / "+d.periodEnd,cutoff:d.cutoff||t("doc.cutoffUnknown"),
  generated:new Date().toISOString(),status:d.status+" · "+d.revision});
 const save=async(e:MouseEvent<HTMLElement>,kind:"EXPORT_CSV"|"EXPORT_XLSX")=>{
  if(!doc)return;
  trigger.current=e.currentTarget;
  setBusy(true);setNote("");
  const xlsx=kind==="EXPORT_XLSX";
  const done=await recordedDownload(kind,doc.subjects,{name:fileName(doc.name,doc.periodStart,doc.periodEnd,xlsx?"xlsx":"csv"),
   data:xlsx?workbook(doc.rows,meta(doc),words(),lang):csvText(doc.rows,meta(doc),words())});
  setBusy(false);
  if(!done.ok)setNote(refusal(t,done));
  back();
 };
 return <>
  <Button variant={primary?"primary":"secondary"} icon={Printer} disabled={!doc} onClick={e=>{trigger.current=e.currentTarget;setNote("");setOpen(true);}}>{t("out.preview")}</Button>
  <Button icon={FileSpreadsheet} disabled={!doc} busy={busy} onClick={e=>save(e,"EXPORT_XLSX")}>{t("out.excel")}</Button>
  <Button icon={Download} disabled={!doc} busy={busy} onClick={e=>save(e,"EXPORT_CSV")}>{t("out.csv")}</Button>
  {note&&<Alert>{note}</Alert>}
  {open&&doc&&<StatPrint doc={doc} onClose={()=>{setOpen(false);back();}}/>}
 </>;
}

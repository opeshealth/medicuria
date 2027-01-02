"use client";
// The paper of a statistics document, and the three actions of a document: preview and print, export Excel, export CSV.
// The screen table, the printout and both files are made from the same rows. Each printout and each file is recorded before it is handed over: the
// preview asks for that record at each print, and the browser's own print menu prints nothing in its place.
import {Download,FileSpreadsheet,Printer} from "lucide-react";
import {createContext,useContext,useMemo,useRef,useState} from "react";
import type {MouseEvent} from "react";
import {Button} from "../dashboards/kit";
import {displayValue,noteLabel,reasonLabel,statusLabel} from "../../lib/statistics/table.mjs";
import {rmaNotes} from "../../lib/statistics/report-forms.mjs";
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
import {PrintPreview,printDocument} from "../print/PrintPreview";
import type {Cell,PrintDoc,Section,Sign} from "../print/print-doc";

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

/** The draft or form note of a report, in both languages, as words. */
const formNotes=(layout:RmaTemplate|null|undefined):string[]=>layout?layout.official||!layout.note?[]:[layout.note.en,layout.note.fr]
 :RMA_TEMPLATE.official?[]:[RMA_TEMPLATE.note.en,RMA_TEMPLATE.note.fr];

/** The sections of a report laid over its form, as tables: one column for each figure of a row, with the letter of its note and what the letters mean. */
function rmaPaper(rma:RmaDocument,lang:"en"|"fr",t:T):Section[]{
 const notes=rmaNotes(rma),mark=(c:RmaDocument["sections"][number]["rows"][number]["cells"][number]):string=>{
  const n=notes.find(x=>x.note===(c as {note?:string}).note);return c.value+(n?" ("+n.mark+")":"");};
 const tables=rma.sections.map((s):Section=>{
  const names=s.rows[0]?.cells.map(c=>c.label)??[],same=names.length>1&&s.rows.every(r=>r.cells.map(c=>c.label).join("|")===names.join("|"));
  return {type:"table",title:s.title,columns:[t("fig.indicator"),...(same?names:[t("fig.value")]).map(label=>({label,align:"right" as const}))],
   rows:s.rows.map(r=>[r.label,...(same?r.cells.map(mark):[r.cells.map(c=>(r.cells.length>1?c.label+": ":"")+mark(c)).join(" · ")])])};});
 return notes.length?[...tables,{type:"notes",title:rt(lang,"note.legend"),items:notes.map(n=>`(${n.mark}) ${noteLabel(n.note,lang)}`)}]:tables;
}

/** A statistic on paper: the hospital as the health authorities know it, the report over its form, the figures, what is not recorded, who signs. */
export function statPaper({doc,identity,generated,t,lang,facility,facilityCode}:{doc:StatDoc;identity:Identity|null;generated:string;t:T;lang:"en"|"fr";facility:string|null|undefined;facilityCode:string|null|undefined}):PrintDoc{
 const r=(key:Parameters<typeof rt>[1],vars?:Record<string,string|number>)=>rt(lang,key,vars);
 const code=identity?.facilityCode??facilityCode,reference=shortDigest(doc.rows),figures=groupedRows(doc.rows),absent=doc.rows.filter(r=>r.status==="NOT_CAPTURED");
 const manyAreas=new Set(doc.rows.map(r=>r.area)).size>1,area=(x:StatDoc["rows"][number]):Cell[]=>manyAreas?[areaName(t,x.area)]:[],areaHead=manyAreas?[t("fig.area")]:[];
 const signs:Sign[]=doc.signatures?doc.signatures.map(s=>s.name?{label:r(SIGN_ROLE[s.role]),name:s.name,at:setting(lang,identity,s.title)+" · "+fmtTime(lang,s.at)}:{label:r(SIGN_ROLE[s.role]),hint:r(SIGN_NOT[s.role])})
  :(["print.preparedBy","print.verifiedBy","print.approvedBy"] as const).map(role=>({label:t(role)}));
 // Kind "list": figures on plain white, with no seal behind them and no tinted boxes.
 return {kind:"list",title:doc.title,number:reference,period:periodWords(doc.periodStart,doc.periodEnd),warnings:doc.rma?formNotes(doc.layout):[],
  meta:[[t("doc.cutoff"),doc.cutoff?fmtTime(lang,doc.cutoff):t("doc.cutoffUnknown")],[t("doc.status"),doc.status],[t("doc.revision"),doc.revision],...(doc.form?[[r("form.form"),doc.form] as [string,string]]:[])],
  sections:[{type:"facts",rows:[[r("facil.name"),identity?.facilityNameOnReports||facility||t("print.noHospitalName")],[r("facil.code"),code||(identity?t("print.noFacilityCode"):r("facil.codeUnread"))],
    [r("facil.district"),setting(lang,identity,identity?.district)],[r("facil.region"),setting(lang,identity,identity?.region)],
    [r("facil.focal"),setting(lang,identity,identity?.surveillanceFocalPerson)],...(doc.counted?[[r("count.label"),doc.counted] as [string,string]]:[])]},
   ...(doc.rma?rmaPaper(doc.rma,lang,t):[]),
   {type:"table",title:t("doc.figures"),empty:t("doc.noFigures"),columns:[...areaHead,t("fig.indicator"),t("fig.breakdown"),...[t("fig.value"),t("fig.numerator"),t("fig.denominator")].map(label=>({label,align:"right" as const})),t("fig.status")],
    rows:figures.map(r=>[...area(r),r.indicator,breakdownWords(t,r.dims),displayValue(r,lang),r.numerator===""?null:r.numerator,r.denominator===""?null:r.denominator,statusLabel(r.status,lang)+(r.note?" · "+noteLabel(r.note,lang):"")])},
   {type:"table",title:t("nc.title"),empty:t("nc.none"),columns:[...areaHead,t("fig.indicator"),t("nc.reason")],rows:absent.map(r=>[...area(r),r.indicator,reasonLabel(r.note,lang)])}],
  signs:[...signs,{label:t("print.stamp"),hint:" "}],footLines:[t("print.footer",{reference,time:generated})],record:{kind:"STATISTICS_REPORT",title:doc.title},file:fileName(doc.name,doc.periodStart,doc.periodEnd,"csv").replace(".csv","")};
}

/** The document in the one print preview. Each print is recorded by the statistics service first; a refusal is said there and nothing is printed. */
export function StatPrint({doc,onClose}:{doc:StatDoc;onClose:()=>void}){
 const {t,lang,facility,facilityCode}=useStat();
 const [generated]=useState(()=>fmtTime(lang,new Date().toISOString()));
 // A signed report carries the identity written at its signature; everything else prints the settings in force now.
 const settings=useLoad(s=>doc.identity?new Promise<never>(()=>{}):loadIdentity({signal:s}),[doc.identity],false);
 const identity=doc.identity??settings.data??null,waiting=!doc.identity&&settings.phase==="loading";
 // The page draws often: the sheets are laid out again only when a word of them changed.
 const key=waiting?"":JSON.stringify(statPaper({doc,identity,generated,t,lang,facility,facilityCode})),paper=useMemo(()=>key?JSON.parse(key) as PrintDoc:null,[key]);
 const allowed=async()=>{const done=await recordAll("PRINT",doc.subjects);return done.ok?null:refusal(t,done);};
 return <PrintPreview doc={paper} lang={lang} onClose={onClose} beforePrint={allowed} hint={t("print.pdfHint")}/>;
}

/** What a list of a statistics page prints: the rows on screen with the filters chosen, and a warning when some of them could not be read. */
export type ListPaper=Pick<PrintDoc,"title"|"period"|"filters"|"warnings"|"sections">;
/** The Print action of a page that shows a list (reports due, archive, data needing attention). `paper` is null while there is nothing to print. */
export function ListPrint({paper}:{paper:ListPaper|null}){
 const {lang}=useStat();
 return <Button icon={Printer} disabled={!paper} aria-haspopup="dialog" onClick={()=>{if(paper)printDocument({kind:"list",...paper,record:{kind:"STATISTICS_SHEET"}},lang);}}>{lang==="fr"?"Imprimer la liste":"Print list"}</Button>;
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

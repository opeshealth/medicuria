"use client";
/**
 * "Print list" and "Export" of a hospital list (laboratory tests, medicines, store items): one panel asks which rows and which columns; the paper
 * opens in the shared preview on the hospital's letterhead with its page numbers, the date and who printed; the file opens in Excel. The page gives
 * the choices, the columns this person may see and the table itself, so a column that was refused is never offered. The panel, its buttons and its
 * fields are the page's own, so each drawing keeps its look.
 */
import {useEffect,useId,useState,type ReactNode} from "react";
import {createPortal} from "react-dom";
import {Download,Printer} from "lucide-react";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "./Letterhead";
import {printWithRelease} from "./print-release";
import {LabPaperPreview} from "../lab/LabPaperPreview";
import {call as hrCall} from "../../lib/hr/client";
import {showTime,facilityToday} from "../../lib/facility-profile";
import {csvOf,separatorFor,type ListTable} from "../../lib/list-output";
import "../lab/lab-print.css";

const T={
 en:{print:"Print list",export:"Export",which:"Which rows",columns:"What to show",preview:"Preview and print",excel:"Export for Excel",close:"Close",nothing:"Nothing to print in this choice."},
 fr:{print:"Imprimer la liste",export:"Exporter",which:"Quelles lignes",columns:"Que montrer",preview:"Aperçu et impression",excel:"Exporter pour Excel",close:"Fermer",nothing:"Rien à imprimer dans ce choix."},
};
export type OutputPanel=(p:{onClose:()=>void;title:string;closeLabel:string;children:ReactNode})=>ReactNode;
export type OutputLook={button:string;primary:string;label?:string;input:string;hint:string;error?:string;acts:string};
export type OutputChoice={key:string;label:string;count:number;/** What the paper says about the rows; empty for the whole list. */said?:string};
export type OutputColumns={key:string;label:string;/** Added to the title of the paper. */title?:string};

/**
 * The "print or export" panel of a list: which rows, which columns, paper or file. What is missing from the list, and why, is said before printing.
 */
export function ListOutput({lang,title,ask,which,choices,first,columns,prefer,table,fileName,documentKind,noun,notes=[],problem,disabled,panel,look}:{lang:"en"|"fr";title:string;/** The panel's title. */ask:string;which?:string;
 choices:OutputChoice[];/** The choice the panel opens on. */first?:string;columns:OutputColumns[];prefer?:string;table:(choice:string,columns:string,file:boolean)=>ListTable;fileName:string;documentKind:string;/** "tests", "medicines": after the number of rows. */noun:string;
 /** What is not offered, and why. */notes?:string[];/** A read that failed and is missing from the list. */problem?:string;/** The reason nothing can be printed yet. */disabled?:string|false;panel:OutputPanel;look:OutputLook}){
 const t=T[lang],id=useId();
 const [open,setOpen]=useState<""|"print"|"export">(""),[picked,setPicked]=useState("all"),[wanted,setWanted]=useState(prefer??"");
 const [previewAt,setPreviewAt]=useState(""),[printedAt,setPrintedAt]=useState("");
 const model=usePrintLetterhead(lang,!!(previewAt||printedAt));
 // Who printed: the signed-in person's own staff record; left out when there is none.
 const [person,setPerson]=useState("");
 useEffect(()=>{if(!open||person)return;let live=true;
  void hrCall<{linked?:boolean;employment?:{givenName?:string|null;familyName?:string|null}}>("GET","me/profile").then(r=>{
   if(live&&r.ok&&r.data?.linked)setPerson([r.data.employment?.givenName,r.data.employment?.familyName].filter(Boolean).join(" "));});
  return()=>{live=false;};},[open,person]);
 useEffect(()=>{
  if(!printedAt)return;
  document.body.dataset.labPrint="list";
  const done=()=>{delete document.body.dataset.labPrint;setPrintedAt("");};
  window.addEventListener("afterprint",done,{once:true});
  const frame=window.requestAnimationFrame(()=>void printWithRelease({documentKind,documentRef:""}));
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.labPrint;};
 },[printedAt,documentKind]);
 const choice=choices.find(c=>c.key===picked)??choices[0],column=columns.find(c=>c.key===wanted)??columns[0];
 const usable=!disabled&&!!column&&!!choice&&choice.count>0;
 const start=(what:"print"|"export")=>{setPicked(first??"all");setOpen(what);};
 const save=()=>{
  const x=table(choice.key,column.key,true);
  const url=URL.createObjectURL(new Blob([csvOf(x.head,x.rows,separatorFor(lang))],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");a.href=url;a.download=fileName+"-"+facilityToday()+".csv";a.click();URL.revokeObjectURL(url);setOpen("");
 };
 const printButton=<button key="p" type="button" className={look.button+(open==="print"?" "+look.primary:"")} disabled={!usable} onClick={()=>{setOpen("");setPreviewAt(new Date().toISOString());}}><Printer aria-hidden="true"/><span>{t.preview}</span></button>;
 const fileButton=<button key="f" type="button" className={look.button+(open==="export"?" "+look.primary:"")} disabled={!usable} onClick={save}><Download aria-hidden="true"/><span>{t.excel}</span></button>;
 const sheets=()=>{
  const x=table(choice.key,column.key,false),stamp=printedAt||previewAt,name=title+(column.title?" · "+column.title:""),line=choice.count+" "+noun+(choice.said?" · "+choice.said:"");
  const grid=<table><thead><tr>{x.head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead><tbody>{x.rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{j===0&&c?<b>{c}</b>:c}</td>)}</tr>)}</tbody></table>;
  const paper=<><PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/><PrintTitle title={name} lang={lang} date={showTime(stamp,{zone:true})}/>
   <p>{line}</p>{grid}<PrintFooter model={model} lang={lang} printedAt={showTime(stamp,{zone:true})} printedBy={person||null}/></>;
  return <>
   {previewAt&&<LabPaperPreview title={name} lang={lang} paper={paper} onClose={()=>setPreviewAt("")} printDisabled={!!printedAt} onPrint={()=>setPrintedAt(new Date().toISOString())} screen={<><h3>{name}</h3><p>{line}</p>{grid}</>}/>}
   {printedAt&&createPortal(<div className="lab-print-root" lang={lang} aria-hidden="true"><article className="lab-print-sheet mc-lh-paper">{paper}</article></div>,document.body)}
  </>;
 };
 return <>
  <button type="button" className={look.button} aria-haspopup="dialog" disabled={!!disabled} title={disabled||undefined} onClick={()=>start("print")}><Printer aria-hidden="true"/><span>{t.print}</span></button>
  <button type="button" className={look.button} aria-haspopup="dialog" disabled={!!disabled} title={disabled||undefined} onClick={()=>start("export")}><Download aria-hidden="true"/><span>{t.export}</span></button>
  {open&&panel({onClose:()=>setOpen(""),title:ask,closeLabel:t.close,children:<>
   <label className={look.label} htmlFor={id+"w"}>{which??t.which}</label>
   <select id={id+"w"} className={look.input} value={choice?.key??""} onChange={e=>setPicked(e.target.value)}>{choices.map(c=><option key={c.key} value={c.key}>{c.label} ({c.count}){c.key==="found"&&c.said?": "+c.said:""}</option>)}</select>
   <label className={look.label} htmlFor={id+"c"}>{t.columns}</label>
   <select id={id+"c"} className={look.input} value={column?.key??""} disabled={!columns.length} onChange={e=>setWanted(e.target.value)}>{columns.map(c=><option key={c.key} value={c.key}>{c.label}</option>)}</select>
   {notes.map(x=><p key={x} className={look.hint}>{x}</p>)}
   {problem&&<p className={look.error??look.hint} role="alert">{problem}</p>}
   {choice?.count===0&&<p className={look.hint} role="status">{t.nothing}</p>}
   <div className={look.acts}>{open==="export"?[fileButton,printButton]:[printButton,fileButton]}</div></>})}
  {(previewAt||printedAt)&&typeof document!=="undefined"&&choice&&column&&sheets()}
 </>;
}

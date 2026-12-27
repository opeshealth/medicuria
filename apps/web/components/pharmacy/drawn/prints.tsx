"use client";
/**
 * The drawn documents' preview (5-pharmacy.html preview()): a wide box over a paper of the document's size, the universal
 * letterhead for A4/A5 (the drawing's mini head, scaled, for label and 80 mm paper), bilingual titles, the date, the
 * code of the paper and the reference of its record when it has one, the real rows, signature lines on A4/A5, and Print / Close.
 * The document language can be switched in the preview (English/French); the titles stay bilingual as drawn. Printing again in the same session marks DUPLICATA.
 */
import {useRef,useState,type ReactNode} from "react";
import {Printer,X} from "lucide-react";
import {PrintFooter,PrintLetterhead,PrintSigns,PrintTitle,usePrintLetterhead} from "../../print/Letterhead";
import {docMeta,docRecord,docReference,docTable,shelfLines,type DocData,type DocId,type DocTable} from "./prints-data";
import {css} from "./kit";
import {printWithRelease} from "../../print/print-release";
import "../../print/paper-preview.css";
import {facilityToday,showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {colleague,useStaffNames} from "../../notes/use-staff-names";

/** The shelf label's facts, each on its own line as drawn. */
function ShelfFacts({lines}:{lines:string[]}){return <div style={{fontSize:16}}>{lines.map((l,i)=>i===0?<p key={i}><b>{l}</b></p>:<p key={i}>{l}</p>)}</div>;}
/** The rows of a document as drawn: a warning when it is not final, the patient or the totals, the table or tables, the closing line. */
function Content({table}:{table:DocTable}){
 return <>{table.banner&&<div className={css.dup}>{table.banner}</div>}{table.lead&&<p><b>{table.lead}</b></p>}
  <Table head={table.head} rows={table.rows}/>{table.second&&<Table head={table.second.head} rows={table.second.rows}/>}{table.note&&<p>{table.note}</p>}</>;
}
/** How often each paper was printed in this session, by docRecord. */
const copies=new Map<string,number>();
const sizeOf=(paper:string)=>paper==="A4"?"A4":paper==="A5"?"A5":paper==="80mm"?"r80":"label";

function Table({head,rows}:{head:string[];rows:string[][]}){
 return <table className={`list-rows ${css.tbl}`}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead>
  <tbody>{rows.length?rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>):<tr><td colSpan={head.length}>Néant · None</td></tr>}</tbody></table>;
}

/** Preview and print of a pharmacy paper. Every print is recorded, and a second one is marked as a copy. */
export function DocPreview({docId,lang,data:given,onClose}:{docId:DocId;lang:"en"|"fr";data:DocData;onClose:()=>void}){
 useFacilityProfile();const staff=useStaffNames();
 // Every paper: today at the hospital, moments on the hospital's clock, and staff by name (a short reference while the name cannot be read).
 const data:DocData={...given,today:facilityToday()||given.today,clock:(v,part)=>{try{return showTime(String(v),{part,zone:true});}catch{return String(v);}},
  staff:id=>colleague(staff,String(id))?.displayName??""};
 const meta=docMeta(docId);
 const [docLang,setDocLang]=useState<"en"|"fr">(lang);
 const [view,setView]=useState<"paper"|"screen">("paper");
 const [,redraw]=useState(0),printing=useRef(false);
 const model=usePrintLetterhead(docLang);
 const size=sizeOf(meta.paper);
 const table=docTable(docId,data);
 const shelf=docId==="shelf"?shelfLines(data):null;
 const reference=docReference(docId,data),heading=[meta.code,reference&&"N° "+reference,data.today].filter(Boolean).join(" · ");
 const record=docRecord(docId,data),dupKey=docId+"|"+record+"|"+(docId==="shelf"?String(data.batch?.locationCode??""):""),printed=copies.get(dupKey)??0;
 const doPrint=()=>{
  if(printing.current)return;printing.current=true;
  // Counted only when the paper has been printed: counted before, the first paper would already carry the mark.
  const count=()=>{window.removeEventListener("afterprint",count);copies.set(dupKey,(copies.get(dupKey)??0)+1);redraw(n=>n+1);};
  window.addEventListener("afterprint",count);
  setTimeout(()=>void printWithRelease({documentKind:("PHARMACY_"+docId).toUpperCase().replace(/[^A-Z0-9_]/g,"_"),documentRef:record}).finally(()=>{printing.current=false;}),60);
 };
 const body:ReactNode=<>
  {printed>0&&<div className={css.dup}>DUPLICATA · DUPLICATE #{printed}</div>}
  <p><b>{meta.fr.toUpperCase()}</b><br/>{meta.en}</p>
  <p>{heading}</p>
  {shelf?<><p style={{fontSize:22,fontWeight:800}}>{shelf.headline}</p><ShelfFacts lines={shelf.lines}/></>
   :<Content table={table}/>}
 </>;
 return <div role="dialog" aria-modal="true" aria-label={meta.en} className={css.veil} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
  <div className={`${css.box} ${css.wide}`}>
   <div className={css.bar}>
    <button type="button" className={css.b} onClick={()=>setDocLang(docLang==="en"?"fr":"en")} aria-label={docLang==="en"?"Français":"English"}>{docLang==="en"?"Français":"English"}</button>
    <button type="button" className={`${css.b} ${css.p}`} onClick={doPrint}><Printer aria-hidden="true"/><span>{docLang==="fr"?"Imprimer":"Print"}</span></button>
    <button type="button" className={css.b} onClick={onClose}><X aria-hidden="true"/><span>{docLang==="fr"?"Fermer":"Close"}</span></button>
   </div>
   <h2>{docLang==="fr"?meta.fr:meta.en}</h2>
   {/* Two views of the same document (drawing mc-inapp, 17 Dec 2026): Print preview, the paper unchanged, opens first; On screen reads the same content in the app without letterhead, signatures or footer. The paper stays mounted so Print prints it either way. */}
   <div className={css.viewBar} role="group" aria-label={lang==="fr"?"Affichage du document":"Document view"}>
    <button type="button" className={`${css.b} ${view==="screen"?css.p:""}`} aria-pressed={view==="screen"} onClick={()=>setView("screen")}>{lang==="fr"?"À l’écran":"On screen"}</button>
    <button type="button" className={`${css.b} ${view==="paper"?css.p:""}`} aria-pressed={view==="paper"} onClick={()=>setView("paper")}>{lang==="fr"?"Aperçu avant impression":"Print preview"}</button>
   </div>
   {view==="screen"&&<div className={css.screenView} lang={docLang}>
    <h3>{docLang==="fr"?meta.fr:meta.en}</h3>
    <p>{heading}</p>
    {printed>0&&<div className={css.dup}>DUPLICATA · DUPLICATE #{printed}</div>}
    {shelf?<><p style={{fontSize:20,fontWeight:800}}>{shelf.headline}</p><ShelfFacts lines={shelf.lines}/></>
     :<Content table={table}/>}
   </div>}
   <div className={`paper-stage ${css.preview} ${view==="screen"?css.paperOff:""}`}>
    {meta.paper==="100x75"||meta.paper==="80mm"
     ?<article className={`${css.paper} ${css[size]} mc-lh-paper`} lang={docLang}>
        <div className={css.lh}>{model.emblem&&<img src={model.emblem} alt="" style={{width:46,height:46,objectFit:"contain"}}/>}<div><b>{model.name??""}</b><br/>{docLang==="fr"?"Pharmacie":"Pharmacy"}</div></div>
        {body}</article>
     :<article className={`${css.paper} ${css[size]} paper-sheet mc-lh-paper`} data-paper={meta.paper==="A5"?"a5":"a4"} lang={docLang}>
        <PrintLetterhead model={model} paper={meta.paper==="A5"?"a5":"a4"} lang={docLang}/>
        <PrintTitle title={docLang==="fr"?meta.fr:meta.en} paper={meta.paper==="A5"?"a5":"a4"} lang={docLang}/>
        <p>{heading}</p>
        {printed>0&&<div className={css.dup}>DUPLICATA · DUPLICATE #{printed}</div>}
        {shelf?<><p style={{fontSize:22,fontWeight:800}}>{shelf.headline}</p><ShelfFacts lines={shelf.lines}/></>
         :<Content table={table}/>}
        <PrintSigns paper={meta.paper==="A5"?"a5":"a4"} lang={docLang}/>
        <PrintFooter model={model} paper={meta.paper==="A5"?"a5":"a4"} lang={docLang}/>
       </article>}
   </div>
  </div>
 </div>;
}

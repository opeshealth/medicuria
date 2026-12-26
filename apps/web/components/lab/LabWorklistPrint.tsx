"use client";
/**
 * "Print worklist" of the owner's laboratory drawing (Bench worklist page). It opens the drawn document preview (Print preview first, then On screen)
 * of the bench worklist the laboratory service returned, most urgent first, on the universal letterhead and footer (owner's drawing 0-letterhead.html,
 * filled from the M29 and M31 settings). Print uses the browser's own print: while printing, the page holds only the copy rendered directly under
 * <body>. Nothing is looked up, invented or kept.
 */
import {useEffect,useState} from "react";
import {createPortal} from "react-dom";
import {Printer} from "lucide-react";
import {PrintFooter,PrintLetterhead,PrintTitle,PrintWatermark,usePrintLetterhead} from "../print/Letterhead";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {nameAlone} from "../../lib/lab/row-words";
import {showTime} from "../../lib/facility-profile";
import {recordNumber} from "../../lib/registry/patient-search";
import {stateLabel} from "../../lib/clinical/server-message";
import {plainCode} from "./lab-text";
import {LETTERHEAD_TEXT} from "../print/letterhead-model";
import {s,urgentFirst,useLab,useTestNames,type LabList} from "./lab-kit";
import {LabPaperPreview} from "./LabPaperPreview";
import css from "./lab-workspace.module.css";
import "./lab-print.css";
import {printWithRelease} from "../print/print-release";

export function PrintWorklist({list,className}:{list:LabList;className?:string}){
 const {t,lang}=useLab();
 const testNames=useTestNames();
 const all=[...(list.rows??[])].sort(urgentFirst("receivedAt"));
 const patientName=usePatientNames(all.map(row=>s(row.patientId)));
 const [openedAt,setOpenedAt]=useState(""),[printedAt,setPrintedAt]=useState("");
 const model=usePrintLetterhead(lang,!!(openedAt||printedAt));
 useEffect(()=>{
  if(!printedAt)return;
  document.body.dataset.labPrint="worklist";
  const done=()=>{delete document.body.dataset.labPrint;setPrintedAt("");};
  window.addEventListener("afterprint",done,{once:true});
  const frame=window.requestAnimationFrame(()=>void printWithRelease({documentKind:"LAB_WORKLIST",documentRef:""}));
  return()=>{window.cancelAnimationFrame(frame);window.removeEventListener("afterprint",done);delete document.body.dataset.labPrint;};
 },[printedAt]);
 const fr=lang==="fr",title=fr?"LISTE DE TRAVAIL":"BENCH WORKLIST";
 // Drawn sheet (labSheet "work"): Time, Patient, Tests, Priority. The sample number and type stay under the tests, because the bench finds the tube by them.
 const head=[fr?"Heure":"Time",t.patient,fr?"Analyses":"Tests",t.priority];
 const stamp=printedAt||openedAt;
 const table=<table><thead><tr>{head.map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
  <tbody>{all.map(row=><tr key={s(row.specimenId)}><td>{row.requestedAt||row.receivedAt?showTime(s(row.requestedAt??row.receivedAt),{zone:true}):"—"}</td><td>{nameAlone(patientName(row.patientId))} · {recordNumber(s(row.patientId))}</td><td>{testNames(row.testCodes)}<br/><small>{[s(row.accessionNo),plainCode(s(row.specimenTypeCode),lang)].filter(Boolean).join(" · ")}</small></td>
   <td>{s(row.priority)==="STAT"?"STAT":stateLabel(row.priority,lang)}</td></tr>)}</tbody></table>;
 const shown=<p>{t.bar.printed}: {stamp&&showTime(stamp,{zone:true})} · {t.bar.shown}: {all.length}</p>;
 const paper=<>
  <PrintWatermark model={model}/><PrintLetterhead model={model} lang={lang}/><PrintTitle title={title} lang={lang} date={stamp?showTime(stamp,{zone:true}):undefined}/>
  {shown}{table}
  {/* The drawn signature boxes: technician and supervisor. */}
  <div className="mc-lh mc-lh-a4-landscape mc-lh-signs">{[fr?"Technicien":"Technician",fr?"Responsable":"Supervisor"].map(x=><div key={x}><b>{x}</b><span>{LETTERHEAD_TEXT[lang].nameSignDate}</span></div>)}</div>
  <PrintFooter model={model} lang={lang} printedAt={stamp?showTime(stamp,{zone:true}):undefined}/>
 </>;
 return <>
  <button type="button" className={className??css.secondary} disabled={!all.length||!!printedAt} aria-haspopup="dialog" onClick={()=>setOpenedAt(new Date().toISOString())}><Printer aria-hidden="true"/>{t.bar.print}</button>
  {openedAt&&<LabPaperPreview title={t.bar.printTitle} lang={lang} paper={paper} onClose={()=>setOpenedAt("")} printDisabled={!!printedAt||!all.length} onPrint={()=>setPrintedAt(new Date().toISOString())}
   screen={<><h3>{t.bar.printTitle}</h3>{shown}{table}</>}/>}
  {printedAt&&typeof document!=="undefined"&&createPortal(<div className="lab-print-root" lang={lang} aria-hidden="true">
   <article className="lab-print-sheet mc-lh-paper">{paper}</article>
  </div>,document.body)}
 </>;
}

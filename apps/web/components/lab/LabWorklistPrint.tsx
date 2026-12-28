"use client";
/**
 * "Print worklist" of the owner's laboratory drawing (Bench worklist page): the bench worklist the laboratory service returned, most urgent first, in
 * the one print preview (components/print). Nothing is looked up, invented or kept.
 */
import {Printer} from "lucide-react";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {nameAlone} from "../../lib/lab/row-words";
import {showTime} from "../../lib/facility-profile";
import {recordNumber} from "../../lib/registry/patient-search";
import {stateLabel} from "../../lib/clinical/server-message";
import {plainCode} from "./lab-text";
import {s,urgentFirst,useLab,useTestNames,type LabList} from "./lab-kit";
import {printDocument} from "../print/PrintPreview";
import {docFromList} from "../print/print-adapters";
import css from "./lab-workspace.module.css";

export function PrintWorklist({list,className}:{list:LabList;className?:string}){
 const {t,lang}=useLab();
 const testNames=useTestNames();
 const all=[...(list.rows??[])].sort(urgentFirst("receivedAt"));
 const patientName=usePatientNames(all.map(row=>s(row.patientId)));
 const fr=lang==="fr";
 // Drawn sheet (labSheet "work"): Time, Patient, Tests, Priority. The sample number and type stay under the tests, because the bench finds the tube by them.
 const print=()=>printDocument(docFromList({title:fr?"LISTE DE TRAVAIL":"BENCH WORKLIST",count:t.bar.shown+": "+all.length,columns:[fr?"Heure":"Time",t.patient,fr?"Analyses":"Tests",t.priority],
  rows:all.map(row=>{const urgent=s(row.priority)==="STAT",at=row.requestedAt||row.receivedAt;return [at?showTime(s(at),{zone:true}):null,{text:nameAlone(patientName(row.patientId)),note:recordNumber(s(row.patientId))},
   {text:testNames(row.testCodes),note:[s(row.accessionNo),plainCode(s(row.specimenTypeCode),lang)].filter(Boolean).join(" · ")},{text:urgent?"STAT":stateLabel(row.priority,lang),strong:urgent}];}),
  record:{kind:"LAB_WORKLIST"},
  // The drawn signature boxes: technician and supervisor.
  more:{date:showTime(new Date().toISOString(),{zone:true}),signs:[{label:fr?"Technicien":"Technician"},{label:fr?"Responsable":"Supervisor"}]}}),lang);
 return <button type="button" className={className??css.secondary} disabled={!all.length} aria-haspopup="dialog" onClick={print}><Printer aria-hidden="true"/>{t.bar.print}</button>;
}

"use client";
/**
 * For work written on paper while the system was down: adds a line with the sheet number and the real time to a text typed in later. Used inside the
 * forms for notes, orders and results; it sends nothing itself.
 */
import {useId,useState} from "react";
import {Check,FileClock,X} from "lucide-react";
import {FacilityDateTimeInput,facilityInputToIso,facilityNowInput} from "../dashboards/kit";
import {useFacilityProfile} from "../../lib/facility-profile";
import {paperLine,paperProblem,type PaperProblem} from "../../lib/clinical/paper-sheet";

const TEXT={
 en:{open:"Copied from a paper sheet",sheet:"Number of the sheet",at:"Real time written on the sheet",add:"Put it in the text",use:"Use this sheet",close:"Close",
  sheetErr:"Write the number printed at the top of the sheet.",timeErr:"Write the real date and time from the sheet.",futureErr:"The real time cannot be later than now."},
 fr:{open:"Recopié d’une feuille papier",sheet:"Numéro de la feuille",at:"Heure réelle écrite sur la feuille",add:"L’ajouter au texte",use:"Utiliser cette feuille",close:"Fermer",
  sheetErr:"Écrivez le numéro imprimé en haut de la feuille.",timeErr:"Écrivez la date et l’heure réelles de la feuille.",futureErr:"L’heure réelle ne peut pas être après maintenant."}} as const;

/** beside: the line is kept beside the fields (orders, laboratory results) and not written into a text the person sees, so the button says so. */
/** Asks for the number and the real time of a paper sheet and hands back the line that goes on top of the text. Not a form of its own: it stands inside others. */
export function PaperSheetLine({lang,onAdd,disabled,beside}:{lang:"en"|"fr";onAdd:(line:string,realTimeIso:string,sheet:string)=>void;disabled?:boolean;beside?:boolean}){
 const t=TEXT[lang],id=useId(),zone=useFacilityProfile().timeZone||undefined;
 const [open,setOpen]=useState(false),[sheet,setSheet]=useState(""),[at,setAt]=useState(""),[bad,setBad]=useState<PaperProblem|null>(null);
 const add=()=>{const p=paperProblem(sheet,at,facilityNowInput(zone));setBad(p);if(p)return;onAdd(paperLine(sheet,at,lang),facilityInputToIso(at,zone),sheet.trim());setOpen(false);setSheet("");setAt("");};
 if(!open)return <p><button type="button" className="button-secondary" disabled={disabled} onClick={()=>setOpen(true)}><FileClock aria-hidden="true"/>{t.open}</button></p>;
 return <div role="group" aria-label={t.open} data-paper-sheet="">
  <label htmlFor={id+"n"}>{t.sheet}</label><input id={id+"n"} maxLength={60} autoComplete="off" value={sheet} aria-invalid={bad==="sheet"||undefined} aria-describedby={bad==="sheet"?id+"e":undefined} onChange={e=>setSheet(e.target.value)}/>
  <label htmlFor={id+"t"}>{t.at}</label><FacilityDateTimeInput id={id+"t"} lang={lang} value={at} onChange={setAt}/>
  {bad&&<p id={id+"e"} role="alert">{bad==="sheet"?t.sheetErr:bad==="time"?t.timeErr:t.futureErr}</p>}
  <p><button type="button" className="button-primary" disabled={disabled} onClick={add}><Check aria-hidden="true"/>{beside?t.use:t.add}</button> <button type="button" className="button-secondary" onClick={()=>{setOpen(false);setBad(null);}}><X aria-hidden="true"/>{t.close}</button></p>
 </div>;
}

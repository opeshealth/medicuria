"use client";
/**
 * The two drawn nurse forms of 3-nurse.INTEGRATION.md "Forms" that had no screen yet:
 *  - "Report a death to the doctor" / "Signaler un décès au médecin" (Inpatients, 3-death.js addon): Patient, Time found, What you saw, Colleague present, all required; submit "Call the doctor".
 *  - "Ask for a swap" / "Demander un échange" (Team & roster › Cover & swaps): Date, My shift (Morning 07–15, Afternoon 15–23, Night 23–07), Who covers; submit "Send request".
 * Patient choices come from the real inpatient list the page already reads; colleagues are not listed because no roster-swap service exists.
 * Neither form has a hospital service yet: the drawn fields stay, disabled, with "Not connected: <reason>" (DrawnKit FormDialog). Nothing is saved or invented.
 */
import {useState} from "react";
import {FileBadge,Repeat} from "lucide-react";
import {FormDialog,type L} from "../drawn-work/DrawnKit";

const DEATH={
 en:{open:"Report a death to the doctor",title:"Report a death to the doctor",intro:"Only a doctor can confirm a death. This calls the doctor on duty and keeps your observations.",
  patient:"Patient",time:"Time found",saw:"What you saw",colleague:"Colleague present",ok:"Call the doctor",close:"Close",
  why:"no service yet calls the doctor on duty or keeps a death report in the record."},
 fr:{open:"Signaler un décès au médecin",title:"Signaler un décès au médecin",intro:"Seul un médecin peut constater un décès. Ceci appelle le médecin de garde et conserve vos observations.",
  patient:"Patient",time:"Heure de la constatation",saw:"Ce que vous avez observé",colleague:"Collègue présent",ok:"Appeler le médecin",close:"Fermer",
  why:"aucun service n’appelle encore le médecin de garde ni ne conserve un signalement de décès au dossier."},
} as const;

const SWAP={
 en:{open:"Ask for a swap",title:"Ask for a swap",date:"Date",shift:"My shift",cover:"Who covers",ok:"Send request",close:"Close",
  shifts:[["morning","Morning 07–15"],["afternoon","Afternoon 15–23"],["night","Night 23–07"]] as [string,string][],
  why:"swap requests have no service yet, so no colleague can be chosen and nothing is sent to the head of department."},
 fr:{open:"Demander un échange",title:"Demander un échange",date:"Date",shift:"Ma garde",cover:"Remplacé par",ok:"Envoyer la demande",close:"Fermer",
  shifts:[["morning","Matin 07–15"],["afternoon","Après-midi 15–23"],["night","Nuit 23–07"]] as [string,string][],
  why:"les demandes d’échange n’ont pas encore de service : aucun collègue ne peut être choisi et rien n’est envoyé au chef de service."},
} as const;

export type DeathPatient={id:string;label:string};

/** Inpatients: the drawn button over the list and its dialog. */
export function ReportDeathButton({lang,patients}:{lang:L;patients:DeathPatient[]}){
 const [open,setOpen]=useState(false);const t=DEATH[lang];
 return <div className="cx-row end" data-nurse-report-death="">
  <button type="button" className="button-secondary" onClick={()=>setOpen(true)}><FileBadge aria-hidden="true"/><span>{t.open}</span></button>
  {open&&<FormDialog lang={lang} title={t.title} intro={t.intro} ok={t.ok} close={t.close} onClose={()=>setOpen(false)} notConnected={t.why} fields={[
   {name:"p",label:t.patient,type:"select",required:true,options:patients.map(p=>[p.id,p.label])},
   {name:"t",label:t.time,type:"time",required:true},
   {name:"o",label:t.saw,type:"textarea",required:true},
   {name:"c",label:t.colleague,type:"text",required:true},
  ]}/>}
 </div>;
}

/** Team & roster › Cover & swaps: the drawn "Ask for a swap" button and its dialog. */
export function AskSwapButton({lang}:{lang:L}){
 const [open,setOpen]=useState(false);const t=SWAP[lang];
 return <>
  <button type="button" className="button-primary" onClick={()=>setOpen(true)} data-nurse-ask-swap=""><Repeat aria-hidden="true"/><span>{t.open}</span></button>
  {open&&<FormDialog lang={lang} title={t.title} ok={t.ok} close={t.close} onClose={()=>setOpen(false)} notConnected={t.why} fields={[
   {name:"sd",label:t.date,type:"date"},
   {name:"ss",label:t.shift,type:"select",options:t.shifts},
   {name:"sc",label:t.cover,type:"select",options:[]},
  ]}/>}
 </>;
}

"use client";
/** Under an overtime that waits for payment: which jobs hand it to payroll, and what to ask the administrator when nobody else has one of them. */
import {useEffect,useState} from "react";
import {JOB_WORDS} from "../../../lib/facility-configuration/job-words";
import {call} from "../../../lib/hr/client";
import styles from "./people.module.css";

const jobWord=(code:string,lang:"en"|"fr")=>JOB_WORDS[code]?.[lang==="fr"?1:0]??code;
type Payers={jobs:string[];somebodyCan:boolean|null};
export function OvertimePayers({id,lang}:{id:string;lang:"en"|"fr"}){
 const [d,setD]=useState<Payers|null>(null);
 useEffect(()=>{const a=new AbortController();setD(null);
  void call<Payers>("GET",`overtime/${id}/payers`,{signal:a.signal}).then(r=>{if(!a.signal.aborted&&r.ok)setD(r.data);});return()=>a.abort();},[id]);
 if(!d)return null;
 const t=(en:string,fr:string)=>lang==="fr"?fr:en,jobs=d.jobs.map(j=>jobWord(j,lang)).join(t(" or "," ou "));
 return <>
  <p className="fnote">{t(`Handed to payroll by: ${jobs}. Never by the person who worked these hours or the one who approved them.`,
   `Remises à la paie par : ${jobs}. Jamais par la personne qui a fait ces heures ni par celle qui les a approuvées.`)}</p>
  {d.somebodyCan===false&&<div className={`${styles.banner} ${styles.warn}`} role="status"><b>{t("Nobody can hand these hours to payroll now.","Personne ne peut remettre ces heures à la paie pour le moment.")}</b>{" "}
   {t(`No other person has one of these jobs. Ask the administrator to give another person the job ${jobWord("JOB_HR_OFFICER",lang)} or ${jobWord("JOB_PAYROLL_OFFICER",lang)} under Staff accounts.`,
    `Aucune autre personne n’a l’une de ces fonctions. Demandez à l’administrateur de donner la fonction « ${jobWord("JOB_HR_OFFICER",lang)} » ou « ${jobWord("JOB_PAYROLL_OFFICER",lang)} » à une autre personne dans Comptes du personnel.`)}</div>}
 </>;
}

"use client";
// M20-S07 Insurance payers and plans: the payer set-up that used to sit at the foot of eligibility review, on its own page so an
// administrator can reach it from the menu. Same component, same insurance-core endpoints, same maker/activator split.
import Link from "next/link";
import {useState} from "react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {OutsideShell} from "../app-shell/ShellControls";
import {PayerSettings} from "./PayerSettings";
import {insuranceStrip} from "./InsuranceWorkbench";
import styles from "./insurance.module.css";

const text={
 en:{title:"Insurance payers and plans",language:"Language",tasks:"Insurance tasks",
  lead:"Add the insurers and schemes the hospital accepts, the services each one covers, which need prior authorization, and the grounds for an appeal. A new payer starts as a draft; a second person puts it in service."},
 fr:{title:"Assureurs et régimes d'assurance",language:"Langue",tasks:"Tâches d’assurance",
  lead:"Ajoutez les assureurs et régimes acceptés par l'hôpital, les services couverts par chacun, ceux qui demandent un accord préalable et les motifs de recours. Un nouvel assureur commence en brouillon ; une deuxième personne le met en service."},
};

export function PayersAndPlans(){
 const [lang,setLang]=useShellLanguage();const t=text[lang];
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 return <section className={styles.root}>
  <div className={styles.head} data-module-id="M20" data-screen-id="M20-S07" data-title={t.title}>
   <h1>{t.title}</h1>
   <OutsideShell><label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as "en"|"fr")}>
    <option value="en">English</option><option value="fr">Français</option></select></label></OutsideShell></div>
  <OutsideShell><nav className={styles.nav} aria-label={t.tasks}>
   {insuranceStrip.map(s=><Link key={s.id} href={screenPath(s.id)} aria-current={s.id==="M20-S07"?"page":undefined}>{s[lang]}</Link>)}
  </nav></OutsideShell>
  <p>{t.lead}</p>
  {notice&&<p className={styles.notice} role="status" aria-live="polite">{notice}</p>}
  <div className={styles.panel}><PayerSettings lang={lang} busy={busy} setBusy={setBusy} setNotice={setNotice}/></div>
 </section>;
}

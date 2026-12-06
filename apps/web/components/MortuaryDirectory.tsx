"use client";
import {screenPath} from "../lib/app-shell/workforce-routes.mjs";
import Link from "next/link";
import mortuary from "../lib/mortuary-screen-catalog.json";
import styles from "../app/workforce/operations/operations.module.css";
import {OpsLangSwitch,Tx,txt,useOpsLang} from "./OpsLang";

// French link text: the same task names as the mortuary workstation subtitles (MortuaryWorkbench taskLabelsFr).
const primaryActionFr:Record<string,string>={
 "M27-S01":"Ouvrir le dossier de garde",
 "M27-S02":"Enregistrer l’admission",
 "M27-S03":"Enregistrer le transfert de garde",
 "M27-S04":"Autoriser la remise",
 "M27-S05":"Confirmer la remise"
};
export function MortuaryDirectory(){
 const {lang,change}=useOpsLang();
 return <section className={styles.root} id="main" lang={lang}>
  <a href="#mortuary-screens" className={styles.skip}><Tx lang={lang} k="mor.skip"/></a>
  <header className={styles.header}>
   <p className={styles.eyebrow}>Medicuria · {lang==="fr"?"Morgue":"Mortuary"}</p>
   <OpsLangSwitch lang={lang} change={change}/>
   <h1>{lang==="fr"?<span lang="fr">{mortuary.nameFr}</span>:mortuary.name}</h1>
   {lang==="fr"?<p>{mortuary.name}</p>:<p lang="fr">{mortuary.nameFr}</p>}
   <p><Tx lang={lang} k="mor.intro"/></p>
   <p className={styles.warning} role="status"><Tx lang={lang} k="mor.warning"/></p>
  </header>
  <section id="mortuary-screens" className={styles.modules} aria-label={txt(lang,"mor.screensLabel")}>
   {mortuary.screens.map(s=><article key={s.id} className={styles.module}>
    <div className={styles.moduleHead}><span className={styles.moduleId} data-screen-id={s.id}>{lang==="fr"?s.nameFr:s.name}</span></div>
    <h2>{lang==="fr"?<span lang="fr">{s.nameFr}</span>:s.name}</h2>
    {lang==="fr"?<p>{s.name}</p>:<p lang="fr">{s.nameFr}</p>}
    <nav className={styles.screenList}>
     <Link href={screenPath(s.id)}>{lang==="fr"&&primaryActionFr[s.id]?<span lang="fr">{primaryActionFr[s.id]}</span>:s.primaryAction}</Link>
    </nav>
   </article>)}
  </section>
  <p className={styles.footer}><Tx lang={lang} k="mor.footer"/></p>
 </section>;
}

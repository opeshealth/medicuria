"use client";
import Link from "next/link";
import mortuary from "../lib/mortuary-screen-catalog.json";
import styles from "../app/workforce/operations/operations.module.css";
import {OpsLangSwitch,Tx,txt,useOpsLang} from "./OpsLang";

export function MortuaryDirectory(){
 const {lang,change}=useOpsLang();
 return <main className={styles.root} id="main" lang={lang}>
  <a href="#mortuary-screens" className={styles.skip}><Tx lang={lang} k="mor.skip"/></a>
  <header className={styles.header}>
   <p className={styles.eyebrow}>Medicuria · M27</p>
   <OpsLangSwitch lang={lang} change={change}/>
   <h1>{lang==="fr"?<span lang="fr">{mortuary.nameFr}</span>:mortuary.name}</h1>
   {lang==="fr"?<p>{mortuary.name}</p>:<p lang="fr">{mortuary.nameFr}</p>}
   <p><Tx lang={lang} k="mor.intro"/></p>
   <p className={styles.warning} role="status"><Tx lang={lang} k="mor.warning"/></p>
  </header>
  <section id="mortuary-screens" className={styles.modules} aria-label={txt(lang,"mor.screensLabel")}>
   {mortuary.screens.map(s=><article key={s.id} className={styles.module}>
    <div className={styles.moduleHead}><span className={styles.moduleId}>{s.id}</span></div>
    <h2>{lang==="fr"?<span lang="fr">{s.nameFr}</span>:s.name}</h2>
    {lang==="fr"?<p>{s.name}</p>:<p lang="fr">{s.nameFr}</p>}
    <nav className={styles.screenList}>
     <Link href={`/workforce/operations/M27/${s.id}`}>{s.primaryAction}</Link>
    </nav>
   </article>)}
  </section>
  <p className={styles.footer}><Tx lang={lang} k="mor.footer"/></p>
 </main>;
}

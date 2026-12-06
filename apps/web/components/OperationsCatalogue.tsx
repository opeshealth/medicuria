"use client";
import {screenPath,moduleLabel} from "../lib/app-shell/workforce-routes.mjs";
import Link from "next/link";
import catalog from "../lib/operations-screen-catalog.json";
import styles from "../app/workforce/operations/operations.module.css";

/** Fixed 24px outline geometry avoids cross-workspace React type skew. */
const outlines:Record<string,string>={
 M21:"M3 3h2l2 12h12l2-8H6 M9 20h.01 M18 20h.01",
 M22:"m12 2 9 5-9 5-9-5 9-5 M3 7v10l9 5 9-5V7 M12 12v10",
 M23:"M14 7a6 6 0 0 1 8-3l-4 4 2 2 4-4a6 6 0 0 1-8 8L6 24l-5-5 10-10a6 6 0 0 1 3-2",
 M25:"M3 6h12v11H3z M15 10h4l3 4v3h-7 M7 20h.01 M18 20h.01",
 M29:"M4 22V4h12v18 M16 10h4v12 M8 8h.01 M12 8h.01 M8 12h.01 M12 12h.01 M8 16h.01 M12 16h.01",
 M31:"M5 2h9l5 5v15H5z M14 2v5h5 M8 12h8 M8 16h8",
 M37:"M18 8a6 6 0 0 0-12 0c0 8-3 8-3 10h18c0-2-3-2-3-10 M10 22h4"
};
function OperationIcon({id}:{id:string}){
 return <svg viewBox="0 0 24 24" width="24" height="24" fill="none"
  stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
  strokeLinejoin="round" focusable="false" aria-hidden="true">
  <path d={outlines[id]}/>
 </svg>;
}
import {OpsLangSwitch,Tx,txt,useOpsLang} from "./OpsLang";
export function OperationsCatalogue(){
 const {lang,change}=useOpsLang();
 return <section className={styles.root} id="main" lang={lang}>
  <a className={styles.skip} href="#modules"><Tx lang={lang} k="ops.skip"/></a>
  <header className={styles.header}>
   <p className={styles.eyebrow}><Tx lang={lang} k="ops.eyebrow"/></p>
   <OpsLangSwitch lang={lang} change={change}/>
   <h1><Tx lang={lang} k="ops.title"/></h1>
   <p><Tx lang={lang} k="ops.intro"/></p>
   <p className={styles.warning} role="status">
    <Tx lang={lang} k="ops.warning"/>{" "}
    <span lang="fr">Accès soumis à autorisation institutionnelle.</span>
   </p>
  </header>
  <section id="modules" className={styles.modules} aria-label={txt(lang,"ops.modulesLabel")}>
   {catalog.modules.map(module=>{
    return <article className={styles.module} key={module.id}>
     <div className={styles.moduleHead}><OperationIcon id={module.id}/>
      <span data-module-id={module.id} className={styles.moduleId}>{lang==="fr"?moduleLabel(module.id,"fr"):moduleLabel(module.id,"en")}</span></div>
     <h2>{module.title}</h2>
     <p lang="fr" className={styles.fr}>{module.titleFr}</p>
     <p className={styles.counter}><Tx lang={lang} k="ops.screenCount" vars={{n:module.screens.length}}/></p>
     <nav aria-label={module.title+" "+txt(lang,"ops.screenNav")} className={styles.screenList}>
      {module.screens.map(screen=><Link
        href={screenPath(screen.id)}
        key={screen.id}>{lang==="fr"?<span lang="fr">{screen.nameFr}</span>:screen.name}</Link>)}
     </nav>
    </article>;
   })}
  </section>
  <nav aria-label={txt(lang,"ops.mortuaryNavLabel")} className={styles.screenList}><Link href="/workforce/mortuary"><Tx lang={lang} k="ops.mortuaryLink"/> <Tx lang={lang} k="ops.mortuaryNote"/></Link></nav>
  <footer className={styles.footer}><Tx lang={lang} k="ops.footer"/></footer>
 </section>;
}

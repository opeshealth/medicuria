"use client";
import Link from "next/link";
import {useState} from "react";
import catalog from "../../lib/app-shell/catalog.json";
import {useShellLangSync} from "../../lib/app-shell/lang-sync";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import type {ModuleStatus} from "../../lib/app-shell/module-status.mjs";
import {STATUS_HINT,STATUS_LABEL} from "./status-text";
import {isNavigableStatus} from "../../lib/app-shell/navigation-contract.mjs";
import styles from "./app-shell.module.css";

type Lang="en"|"fr";
const T={
 en:{workforce:"Workforce home",platform:"Platform home",intro:"Every hospital module, with what your session can do right now. Status comes from this deployment’s settings and your session; the server still decides each request.",signInNeeded:"You are not signed in",signInBody:"Sign in with your hospital account to use the modules.",signIn:"Sign in",setupNeeded:"Sign-in is not set up on this deployment",setupBody:"An administrator must configure the hospital identity provider before anyone can sign in.",quick:"Quick links",modules:"modules",screens:"screens",open:"Open",legend:"Module status summary",directory:"All screens"},
 fr:{workforce:"Accueil du personnel",platform:"Accueil de la plateforme",intro:"Tous les modules hospitaliers, avec ce que votre session permet maintenant. Le statut provient des paramètres de ce déploiement et de votre session ; le serveur décide toujours de chaque demande.",signInNeeded:"Vous n’êtes pas connecté",signInBody:"Connectez-vous avec votre compte hospitalier pour utiliser les modules.",signIn:"Se connecter",setupNeeded:"La connexion n’est pas configurée sur ce déploiement",setupBody:"Un administrateur doit configurer le fournisseur d’identité hospitalier avant toute connexion.",quick:"Accès rapides",modules:"modules",screens:"écrans",open:"Ouvrir",legend:"Résumé des statuts des modules",directory:"Tous les écrans"},
} as const;
const QUICK=["M01-S01","M01-S02","M03-S01","M04-S04","M02-S01","G-S05","G-S06","G-S11"];

export function ModuleHome({scope,state}:{scope:"workforce"|"platform";state:ShellState}){
 const [lang,setLang]=useState<Lang>("en");
 useShellLangSync(setLang);
 const t=T[lang];
 const groups=scope==="platform"?catalog.groups.filter(g=>g.id==="platform"):catalog.groups.filter(g=>g.id!=="platform").map(g=>({...g,modules:g.modules.filter(m=>m.id!=="M18")}));
 const allScreens=[...catalog.shared.screens,...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens))];
 const counts=new Map<ModuleStatus,number>();
 for(const group of groups)for(const module of group.modules){const s=state.statuses[module.id] as ModuleStatus;counts.set(s,(counts.get(s)||0)+1);}
 return <main className={styles.home} lang={lang} data-shell-home={scope}>
  <h1>{scope==="platform"?t.platform:t.workforce}</h1>
  <p className={styles.lead}>{t.intro}</p>
  {!state.identityReady
   ?<section className={styles.notice} role="status"><h2>{t.setupNeeded}</h2><p>{t.setupBody}</p></section>
   :!state.signedIn&&<section className={styles.notice}><h2>{t.signInNeeded}</h2><p>{t.signInBody}</p><a className={styles.cta} href="/api/operations/auth/start">{t.signIn}</a></section>}
  <ul className={styles.summary} aria-label={t.legend}>
   {[...counts.entries()].map(([status,n])=><li key={status}><span className={styles.badge} data-status={status}>{STATUS_LABEL[lang][status]}</span> {n}</li>)}
  </ul>
  {scope==="workforce"&&<section aria-labelledby="quick-links"><h2 id="quick-links">{t.quick}</h2>
   <ul className={styles.quick}>
    {QUICK.map(id=>{const s=allScreens.find(x=>x.id===id)!;
     const owner=id.startsWith("G-")?null:id.split("-")[0];
     if(owner&&!isNavigableStatus(state.statuses[owner]))return null;
     return <li key={id}><Link href={s.route}>{s[lang]}</Link></li>;})}
    <li><Link href="/workforce/clinical">{t.directory}</Link></li>
   </ul></section>}
  {groups.map(group=><section key={group.id} aria-labelledby={"group-"+group.id}>
   <h2 id={"group-"+group.id}>{group[lang]}</h2>
   <ul className={styles.cards}>
    {group.modules.map(module=>{const status=state.statuses[module.id] as ModuleStatus;return <li key={module.id} className={styles.card} data-module={module.id} data-status={status}>
     <h3>{module[lang]}</h3>
     <p><span className={styles.badge} data-status={status}>{STATUS_LABEL[lang][status]}</span></p>
     <p className={styles.hint}>{STATUS_HINT[lang][status]}</p>
     <p className={styles.hint}>{module.id} · {module.screens.length} {t.screens}</p>
     {isNavigableStatus(status)
      ?<Link href={(scope==="workforce"?module.screens.find(s=>!s.route.startsWith("/portal/")):undefined)?.route||module.screens[0].route} aria-label={t.open+" "+module[lang]}>{t.open}</Link>
      :<p className={styles.hint} aria-disabled="true">{STATUS_LABEL[lang][status]}</p>}
    </li>;})}
   </ul>
  </section>)}
 </main>;
}

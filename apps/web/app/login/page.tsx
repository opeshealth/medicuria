import type {Metadata} from "next";
import Link from "next/link";
import {DEMO_ROLES,demoLoginEnabled} from "../../lib/demo-login.mjs";
import {parseLocale} from "../../lib/m18/documents";
import styles from "./login.module.css";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Sign in · SYNQORIA",robots:{index:false,follow:false}};

const TEXT={
 en:{tagline:"Africa medical intelligence synchronized",heading:"Sign in",intro:"Use your hospital account to open your workspace.",signIn:"Sign in",
  other:"Français",otherLabel:"Passer en français",banner:"Demo environment, synthetic data only",demo:"Demo logins",demoIntro:"Choose a role to sign in as a synthetic user with that role's permissions only.",as:"Sign in as",error:"That demo sign-in could not be completed. Please try again."},
 fr:{tagline:"L'intelligence médicale africaine synchronisée",heading:"Connexion",intro:"Utilisez votre compte hospitalier pour ouvrir votre espace de travail.",signIn:"Se connecter",
  other:"English",otherLabel:"Switch to English",banner:"Environnement de démonstration, données synthétiques uniquement",demo:"Connexions de démonstration",demoIntro:"Choisissez un rôle pour vous connecter en tant qu'utilisateur synthétique avec les seules permissions de ce rôle.",as:"Se connecter en tant que",error:"Cette connexion de démonstration n'a pas abouti. Veuillez réessayer."}
} as const;

export default async function LoginPage({searchParams}:{searchParams:Promise<{lang?:string|string[];error?:string|string[]}>}){
 const params=await searchParams,locale=parseLocale(params.lang),t=TEXT[locale];
 const demo=demoLoginEnabled(process.env);
 return <main className={styles.page} lang={locale}>
  {demo&&<p className={styles.banner} role="note" data-testid="demo-banner">{t.banner}</p>}
  <section className={styles.card} aria-labelledby="login-h">
   <div className={styles.top}>
    <p className={styles.brand}>SYNQORIA</p>
    <Link className={styles.lang} href={"/login?lang="+(locale==="fr"?"en":"fr")} hrefLang={locale==="fr"?"en":"fr"} aria-label={t.otherLabel}>{t.other}</Link>
   </div>
   <p className={styles.tagline}>{t.tagline}</p>
   <h1 id="login-h">{t.heading}</h1>
   <p>{t.intro}</p>
   {params.error&&<p className={styles.error} role="alert">{t.error}</p>}
   {/* A plain anchor: this route redirects the whole page to the identity provider. */}
   <a className={styles.primary} href="/api/operations/auth/start">{t.signIn}</a>
  </section>
  {demo&&<section className={styles.card} aria-labelledby="demo-h" data-testid="demo-panel">
   <h2 id="demo-h">{t.demo}</h2>
   <p>{t.demoIntro}</p>
   <ul className={styles.roles}>
    {DEMO_ROLES.map(role=><li key={role.id}>
     <form method="post" action="/api/operations/auth/demo-start">
      <input type="hidden" name="role" value={role.id}/>
      <button type="submit" className={styles.role} data-demo-role={role.id} aria-label={t.as+" "+role[locale]}>{role[locale]}</button>
     </form>
    </li>)}
   </ul>
  </section>}
 </main>;
}

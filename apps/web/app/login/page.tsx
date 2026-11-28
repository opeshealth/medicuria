import type {Metadata} from "next";
import Link from "next/link";
import {DEMO_ROLES,demoLoginEnabled} from "../../lib/demo-login.mjs";
import {parseLocale} from "../../lib/m18/documents";
import {ArrowRight,ChevronDown,FlaskConical,Pill,ShieldCheck,Stethoscope,ClipboardCheck,Wallet,Settings,type LucideIcon} from "lucide-react";
import styles from "./login.module.css";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Sign in · SYNQORIA",robots:{index:false,follow:false}};

const TEXT={
 en:{tagline:"Africa medical intelligence synchronized",heading:"Sign in",intro:"Use your hospital account to open your workspace.",signIn:"Sign in",
  other:"Français",otherLabel:"Passer en français",banner:"Demo environment, synthetic data only",more:"More accounts",workAccounts:"Work accounts",demo:"Explore your workspace",demoIntro:"Choose a role to sign in as a synthetic user with that role's permissions only.",as:"Sign in as",error:"That demo sign-in could not be completed. Please try again."},
 fr:{tagline:"L'intelligence médicale africaine synchronisée",heading:"Connexion",intro:"Utilisez votre compte hospitalier pour ouvrir votre espace de travail.",signIn:"Se connecter",
  other:"English",otherLabel:"Switch to English",banner:"Environnement de démonstration, données synthétiques uniquement",more:"Autres comptes",workAccounts:"Comptes de travail",demo:"Découvrez votre espace",demoIntro:"Choisissez un rôle pour vous connecter en tant qu'utilisateur synthétique avec les seules permissions de ce rôle.",as:"Se connecter en tant que",error:"Cette connexion de démonstration n'a pas abouti. Veuillez réessayer."}
} as const;

const FEATURED=["doctor","nurse","pharmacist","lab-technician","accountant","it-admin"];
const ICONS:Record<string,LucideIcon>={doctor:Stethoscope,nurse:ClipboardCheck,pharmacist:Pill,"lab-technician":FlaskConical,accountant:Wallet,"it-admin":Settings};

export default async function LoginPage({searchParams}:{searchParams:Promise<{lang?:string|string[];error?:string|string[]}>}){
 const params=await searchParams,locale=parseLocale(params.lang),t=TEXT[locale];
 const demo=demoLoginEnabled(process.env);
 const featured=FEATURED.map(id=>DEMO_ROLES.find(role=>role.id===id)).filter((role):role is (typeof DEMO_ROLES)[number]=>!!role);
 const others=DEMO_ROLES.filter(role=>!FEATURED.includes(role.id));
 const account=(role:(typeof DEMO_ROLES)[number])=>{
  const Icon=ICONS[role.id]??ShieldCheck;
  return <li key={role.id}><form method="post" action="/api/operations/auth/demo-start">
   <input type="hidden" name="role" value={role.id}/>
   <button type="submit" className={styles.role} data-demo-role={role.id} aria-label={t.as+" "+role[locale]}><Icon size={26} aria-hidden="true"/><span>{role[locale]}</span><ArrowRight size={22} aria-hidden="true"/></button>
  </form></li>;
 };
 return <main className={styles.page} lang={locale} data-demo={demo||undefined}>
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
   <a className={styles.primary} href="/api/operations/auth/start">{t.signIn}<ArrowRight size={22} aria-hidden="true"/></a>
  </section>
  {demo&&<section className={styles.card} aria-labelledby="demo-h" data-testid="demo-panel">
   <h2 id="demo-h">{t.demo}</h2>
   <p>{t.demoIntro}</p>
   <h3 className={styles.subheading}>{t.workAccounts}</h3>
   <ul className={styles.roles}>{featured.map(account)}</ul>
   <details className={styles.more}>
    <summary><span>{t.more}</span><ChevronDown size={22} aria-hidden="true"/></summary>
    <ul className={styles.roles}>{others.map(account)}</ul>
   </details>
  </section>}
 </main>;
}

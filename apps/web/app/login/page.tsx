import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import type {Metadata} from "next";
import Link from "next/link";
import {DEMO_ROLES,demoLoginEnabled} from "../../lib/demo-login.mjs";
import {opsConfig,opsDiscovery} from "../../lib/operations-auth";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {LoginLanguagePreference} from "./LoginLanguagePreference";
import {FileText,Languages,LogIn,RefreshCw,ShieldCheck,UserRound} from "lucide-react";
import styles from "./login.module.css";
import {Logo,Seal} from "../../components/brand/Brand";
import {BRAND} from "../../lib/brand/marks.mjs";
import {LoginRolePicker} from "./LoginRolePicker";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Sign in · Medicuria",robots:{index:false,follow:false}};

const TEXT={
 en:{tagline:"Africa medical intelligence synchronized",heading:"Sign in",intro:"Access your hospital clinical workstation or patient health portal with your verified account.",signIn:"Staff sign-in",
  patientSignIn:"Open patient portal",patientInfo:"Patient portal information and forms",heroNote:"You see only what your role allows. Every action is recorded.",
  other:"Français",otherLabel:"Passer en français",demo:"Choose a role",demoIntro:"Pick an everyday role, browse by department, or search all roles.",as:"Sign in as",error:"Sign-in could not be completed. Please start again.",unavailable:"The sign-in service is unavailable. Check again to continue.",retry:"Check again"},
 fr:{tagline:"L'intelligence médicale africaine synchronisée",heading:"Connexion",intro:"Accédez à votre poste hospitalier ou au portail patient avec votre compte vérifié.",signIn:"Connexion du personnel",
  patientSignIn:"Ouvrir le portail patient",patientInfo:"Informations et formulaires du portail patient",heroNote:"Vous ne voyez que ce que votre rôle autorise. Chaque action est enregistrée.",
  other:"English",otherLabel:"Switch to English",demo:"Choisir un rôle",demoIntro:"Choisissez un rôle courant, parcourez les services ou recherchez parmi tous les rôles.",as:"Se connecter en tant que",error:"La connexion n’a pas abouti. Veuillez recommencer.",unavailable:"Le service de connexion est indisponible. Vérifiez sa disponibilité pour continuer.",retry:"Vérifier de nouveau"}
} as const;

export default async function LoginPage({searchParams}:{searchParams:Promise<{lang?:string|string[];error?:string|string[];workspace?:string|string[]}>}){
 const params=await searchParams,locale=await requestLanguage(params.lang),t=TEXT[locale];
 const demo=demoLoginEnabled(process.env);
 const operations=params.workspace==="operations";
 // Workspaces requiring P03 link directly to G-S01. A mixed installation keeps its
 // existing operations login; a staff-only installation uses its verified entry.
 const verifiedStaff=!operations&&!process.env.MEDICURIA_OPS_OIDC_ISSUER&&Boolean(process.env.MEDICURIA_OIDC_ISSUER);
 const loginUrl=(language:"en"|"fr")=>"/login?lang="+language+(operations?"&workspace=operations":"");
 let available=verifiedStaff;
 if(!verifiedStaff){
  try{await opsDiscovery(opsConfig());available=true;}catch{/* Show the retry control if the configured issuer cannot be verified. */}
 }
 const roleEntries=DEMO_ROLES.map(({id,en,fr,portal})=>({id,en,fr,portal}));
 return <main className={styles.page} lang={locale} data-demo={demo||undefined}>
  <LoginLanguagePreference language={locale} explicit={params.lang==="en"||params.lang==="fr"}/>
  <section className={styles.card+" "+styles.hero} aria-labelledby="login-h">
   <Seal className={styles.watermark} size={360} color={BRAND.white} id="login-seal"/>
   <div className={styles.top}>
    <p className={styles.brand}><Logo height={56} reversed descriptor/></p>
    <Link className={styles.lang} data-login-lang href={loginUrl(locale==="fr"?"en":"fr")} hrefLang={locale==="fr"?"en":"fr"} aria-label={t.otherLabel}><Languages aria-hidden="true"/>{t.other}</Link>
   </div>
   <div className={styles.heroBody}>
    <p className={styles.tagline} data-login-tagline>{t.tagline}</p>
    <h1 id="login-h">{t.heading}</h1>
    <p>{t.intro}</p>
    {!available?<><p className={styles.error} role="alert">{t.unavailable}</p>
     <div className={styles.heroActions}><a className={styles.primary} data-login-primary href={loginUrl(locale)}><RefreshCw aria-hidden="true"/>{t.retry}</a></div></>:<>
     {params.error&&<p className={styles.error} role="alert">{t.error}</p>}
     <div className={styles.heroActions}>
      <a className={styles.primary} data-login-primary href={verifiedStaff?screenPath("G-S01"):"/api/operations/auth/start"}><LogIn aria-hidden="true"/>{t.signIn}</a>
      {demo?<form method="post" action="/api/operations/auth/demo-start">
       <input type="hidden" name="role" value="patient"/>
       <button type="submit" className={styles.heroSecondary} data-login-patient><UserRound aria-hidden="true"/>{t.patientSignIn}</button>
      </form>:<Link className={styles.heroSecondary} data-login-patient href={"/portal/patient?lang="+locale}><UserRound aria-hidden="true"/>{t.patientSignIn}</Link>}
     </div>
    </>}
   </div>
   <div className={styles.heroFoot}>
    <p className={styles.heroNote}><ShieldCheck aria-hidden="true"/><span>{t.heroNote}</span></p>
    <Link className={styles.heroFootLink} href={"/portal?lang="+locale}><FileText aria-hidden="true"/>{t.patientInfo}</Link>
   </div>
  </section>
  {demo&&<section className={styles.card+" "+styles.panel} aria-labelledby="demo-h" data-testid="demo-panel">
   <h2 id="demo-h">{t.demo}</h2>
   <p>{t.demoIntro}</p>
   <LoginRolePicker roles={roleEntries} locale={locale} available={available} signInAsLabel={t.as}/>
  </section>}
 </main>;
}

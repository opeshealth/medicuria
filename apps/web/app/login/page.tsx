import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import type {Metadata} from "next";
import Link from "next/link";
import {DEMO_ROLES,demoLoginEnabled} from "../../lib/demo-login.mjs";
import {opsConfig,opsDiscovery} from "../../lib/operations-auth";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {LoginLanguagePreference} from "./LoginLanguagePreference";
import {ArrowRight} from "lucide-react";
import styles from "./login.module.css";
import fit from "./login-fit.module.css";
import {Logo,Seal} from "../../components/brand/Brand";
import {LoginRolePicker} from "./LoginRolePicker";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Sign in · Medicuria",robots:{index:false,follow:false}};

const TEXT={
 en:{tagline:"Africa medical intelligence synchronized",heading:"Sign in",intro:"Use your hospital account to open your workspace.",signIn:"Sign in",
  other:"Français",otherLabel:"Passer en français",more:"More accounts",choose:"Choose a role",workAccounts:"Work accounts",demo:"Staff sign-in",demoIntro:"Search or browse by department. Each role opens only the work it is allowed to do.",as:"Sign in as",error:"Sign-in could not be completed. Please start again.",unavailable:"The sign-in service is unavailable. Check again to continue.",retry:"Check again"},
 fr:{tagline:"L'intelligence médicale africaine synchronisée",heading:"Connexion",intro:"Utilisez votre compte hospitalier pour ouvrir votre espace de travail.",signIn:"Se connecter",
  other:"English",otherLabel:"Switch to English",more:"Autres comptes",choose:"Choisir un rôle",workAccounts:"Comptes de travail",demo:"Connexion du personnel",demoIntro:"Recherchez ou parcourez par service. Chaque rôle n’ouvre que le travail qui lui est permis.",as:"Se connecter en tant que",error:"La connexion n’a pas abouti. Veuillez recommencer.",unavailable:"Le service de connexion est indisponible. Vérifiez sa disponibilité pour continuer.",retry:"Vérifier de nouveau"}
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
 return <main className={styles.page+" "+fit.fit} lang={locale} data-demo={demo||undefined}>
  <LoginLanguagePreference language={locale} explicit={params.lang==="en"||params.lang==="fr"}/>
  <section className={styles.card+" "+fit.panel+" "+fit.hero} aria-labelledby="login-h">
   <Seal className={fit.watermark} size={360} color="#FFFFFF" id="login-seal"/>
   <div className={styles.top}>
    <p className={styles.brand}><Logo height={64} reversed descriptor/></p>
    <Link className={styles.lang} data-login-lang href={loginUrl(locale==="fr"?"en":"fr")} hrefLang={locale==="fr"?"en":"fr"} aria-label={t.otherLabel}>{t.other}</Link>
   </div>
   <p className={styles.tagline} data-login-tagline>{t.tagline}</p>
   <h1 id="login-h">{t.heading}</h1>
   <p>{t.intro}</p>
   {!available?<><p className={styles.error} role="alert">{t.unavailable}</p>
    <a className={styles.primary} data-login-primary href={loginUrl(locale)}>{t.retry}</a></>:<>
    {params.error&&<p className={styles.error} role="alert">{t.error}</p>}
    <a className={styles.primary} data-login-primary href={verifiedStaff?screenPath("G-S01"):"/api/operations/auth/start"}>{t.signIn}<ArrowRight size={22} aria-hidden="true"/></a>
   </>}
  </section>
  {demo&&<section className={styles.card+" "+fit.panel} aria-labelledby="demo-h" data-testid="demo-panel">
   <h2 id="demo-h">{t.demo}</h2>
   <p>{t.demoIntro}</p>
   <LoginRolePicker roles={roleEntries} locale={locale} available={available} signInAsLabel={t.as}/>
  </section>}
 </main>;
}

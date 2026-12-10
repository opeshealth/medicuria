import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {bilingualTitle} from "../../lib/app-shell/page-title";
import Link from "next/link";
import {SIGN_IN_ROLES,demoLoginEnabled} from "../../lib/demo-login.mjs";
import {opsConfig,opsDiscovery} from "../../lib/operations-auth";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {LoginLanguagePreference} from "./LoginLanguagePreference";
import {ArrowRight,FileText,Languages,RefreshCw,ShieldCheck,UserRound} from "lucide-react";
import styles from "./login.module.css";
import {Logo,Seal} from "../../components/brand/Brand";
import {BRAND} from "../../lib/brand/marks.mjs";
import {LoginRolePicker} from "./LoginRolePicker";

export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Sign in · Medicuria","Connexion · Medicuria",{robots:{index:false,follow:false}});

const TEXT={
 en:{
  sealTag:"OFFICIAL SEAL · IHIS",
  tagline:"Africa medical intelligence synchronized",
  heading:"Sign in",
  intro:"Access your hospital clinical workstation or patient health portal with your verified account.",
  signIn:"Staff sign-in",
  patientSignIn:"Open patient portal",
  patientInfo:"Patient portal info & forms",
  heroNote:"Role-scoped, bilingual (EN/FR) session with audit-tracked clinical & billing boundaries.",
  other:"Français",
  otherLabel:"Passer en français",
  demo:"Quick role & workspace access",
  demoIntro:"Select an everyday hospital role, switch department tabs, or search across all accounts.",
  as:"Sign in as",
  error:"Sign-in could not be completed. Please start again.",
  unavailable:"The sign-in service is unavailable. Check again to continue.",
  retry:"Check again",
 },
 fr:{
  sealTag:"SCEAU OFFICIEL · SIH",
  tagline:"L’intelligence médicale africaine synchronisée",
  heading:"Connexion",
  intro:"Accédez à votre poste hospitalier clinique ou au portail patient avec votre compte vérifié.",
  signIn:"Connexion du personnel",
  patientSignIn:"Ouvrir le portail patient",
  patientInfo:"Informations & formulaires du portail patient",
  heroNote:"Session bilingue (FR/EN) limitée au rôle avec traçabilité clinique et financière.",
  other:"English",
  otherLabel:"Switch to English",
  demo:"Accès rapide aux rôles et espaces",
  demoIntro:"Choisissez un rôle hospitalier courant, parcourez les services ou recherchez un compte.",
  as:"Se connecter en tant que",
  error:"La connexion n’a pas abouti. Veuillez recommencer.",
  unavailable:"Le service de connexion est indisponible. Vérifiez sa disponibilité pour continuer.",
  retry:"Vérifier de nouveau",
 },
} as const;

export default async function LoginPage({searchParams}:{searchParams:Promise<{lang?:string|string[];error?:string|string[];workspace?:string|string[]}>}){
 const params=await searchParams,locale=await requestLanguage(params.lang),t=TEXT[locale];
 const demo=demoLoginEnabled(process.env);
 const operations=params.workspace==="operations";
 const verifiedStaff=!operations&&!process.env.MEDICURIA_OPS_OIDC_ISSUER&&Boolean(process.env.MEDICURIA_OIDC_ISSUER);
 const loginUrl=(language:"en"|"fr")=>"/login?lang="+language+(operations?"&workspace=operations":"");
 let available=verifiedStaff;
 if(!verifiedStaff){
  try{await opsDiscovery(opsConfig());available=true;}catch{/* Show retry control when issuer is unreachable. */}
 }
 const roleEntries=SIGN_IN_ROLES.map(({id,en,fr,portal,job,second,like})=>({id,en,fr,portal,job,second,like}));

 return <main className={styles.page} lang={locale} data-demo={demo||undefined}>
  <LoginLanguagePreference language={locale} explicit={params.lang==="en"||params.lang==="fr"}/>
  <div className={styles.shellCard}>
   <section className={styles.hero} aria-labelledby="login-h">
    <div className={styles.top}>
     <div className={styles.sealHeader} data-login-seal-banner>
      <div className={styles.sealHalo}>
       <Seal className={styles.sealEmblem} size={108} color={BRAND.white} id="login-official-seal"/>
      </div>
      <span className={styles.sealCaption}>{t.sealTag}</span>
      <p className={styles.brand}><Logo height={48} reversed descriptor/></p>
     </div>
     <Link className={styles.lang} data-login-lang href={loginUrl(locale==="fr"?"en":"fr")} hrefLang={locale==="fr"?"en":"fr"} aria-label={t.otherLabel}>
      <Languages aria-hidden="true"/>{t.other}
     </Link>
    </div>

    <div className={styles.heroBody}>
     <p className={styles.tagline} data-login-tagline>{t.tagline}</p>
     <h1 id="login-h">{t.heading}</h1>
     <p className={styles.intro}>{t.intro}</p>
     {!available?(
      <>
       <p className={styles.error} role="alert">{t.unavailable}</p>
       <div className={styles.heroActions}>
        <a className={styles.primary} data-login-primary href={loginUrl(locale)}><RefreshCw aria-hidden="true"/>{t.retry}</a>
       </div>
      </>
     ):(
      <>
       {params.error&&<p className={styles.error} role="alert">{t.error}</p>}
       <div className={styles.heroActions}>
        <a className={styles.primary} data-login-primary href={verifiedStaff?screenPath("G-S01"):"/api/operations/auth/start"}>
         {t.signIn}<ArrowRight aria-hidden="true"/>
        </a>
        {demo?(
         <form method="post" action="/api/operations/auth/demo-start">
          <input type="hidden" name="role" value="patient"/>
          <button type="submit" className={styles.heroSecondary} data-login-patient>
           <UserRound aria-hidden="true"/>{t.patientSignIn}
          </button>
         </form>
        ):(
         <Link className={styles.heroSecondary} data-login-patient href={"/portal/patient?lang="+locale}>
          <UserRound aria-hidden="true"/>{t.patientSignIn}
         </Link>
        )}
       </div>
      </>
     )}
    </div>

    <div className={styles.heroFoot}>
     <p className={styles.heroNote}><ShieldCheck aria-hidden="true"/><span>{t.heroNote}</span></p>
     <Link className={styles.heroFootLink} href={"/portal?lang="+locale}><FileText aria-hidden="true"/>{t.patientInfo}</Link>
    </div>
   </section>

   {demo&&<section className={styles.panel} aria-labelledby="demo-h" data-testid="demo-panel">
    <div className={styles.panelHead}>
     <h2 id="demo-h">{t.demo}</h2>
     <p>{t.demoIntro}</p>
    </div>
    <LoginRolePicker roles={roleEntries} locale={locale} available={available} signInAsLabel={t.as}/>
   </section>}
  </div>
 </main>;
}

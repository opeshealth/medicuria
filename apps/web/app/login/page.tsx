import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {bilingualTitle} from "../../lib/app-shell/page-title";
import Link from "next/link";
import {DRAWN_SIGN_IN_GROUPS,demoLoginEnabled} from "../../lib/demo-login.mjs";
import {opsConfig,opsDiscovery} from "../../lib/operations-auth";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {LoginLanguagePreference} from "./LoginLanguagePreference";
import {ArrowRight,ChevronDown,CircleHelp,FileText,Languages,RefreshCw,ShieldCheck,UserRound} from "lucide-react";
import {LoginAnatomy,LoginStatus} from "./LoginAnatomy";
import styles from "./login.module.css";
import {Logo,Seal} from "../../components/brand/Brand";
import {Dw2} from "../../components/drawn/Dw2";
import "../../styles/gate.css";
import {LoginRolePicker} from "./LoginRolePicker";
import {LOGIN_TEXT as TEXT} from "./login-text";

export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Sign in · Medicuria","Connexion · Medicuria",{robots:{index:false,follow:false}});

/**
 * The sign-in gate of the drawings (2-doctor.html, function gate): brand panel on the left, the form panel on the right. The drawing's own
 * class names (gbrand, gform, gseal, gsub, gmsg, glang, gnote, gfoot2, sm) are used as they are, with the drawing's sheet loaded by Dw2.
 * The seal is the default Medicuria seal: the hospital's own seal is a facility setting that only a signed-in session can read.
 */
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
 const roleGroups=DRAWN_SIGN_IN_GROUPS.map(({drawing,en,fr,roles})=>({drawing,en,fr,roles:roles.map(({id,en,fr})=>({id,en,fr}))}));

 return <main className={styles.page} lang={locale} data-demo={demo||undefined}>
  <LoginLanguagePreference language={locale} explicit={params.lang==="en"||params.lang==="fr"}/>
  <Dw2>
   <section id="gate" className="gx" aria-labelledby="login-h" data-login-gate>
    <svg className="gecg" viewBox="0 0 1600 170" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100H360l22-14 20 14h60l18 26 30-108 30 132 22-50h78l30-24 34 24H1600" fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" opacity=".6"/><path className="run" d="M0 100H360l22-14 20 14h60l18 26 30-108 30 132 22-50h78l30-24 34 24H1600" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"/></svg>
    <LoginStatus online={available} onlineText={t.serverOnline} offlineText={t.serverOffline}/>
    <div className="gbrand">
     <div className="gx-top" data-login-seal-banner>
      <Seal className="gseal" size={112} id="login-official-seal"/>
      <p className={styles.brand}><Logo height={48} reversed/></p>
     </div>
     <div>
      <h1 id="login-h" data-login-tagline>{t.tagline}</h1>
      <p>{t.descriptor}</p>
     </div>
     <LoginAnatomy locale={locale} labels={{hr:t.heartRate,bp:t.bloodPressure,temp:t.temperature,breath:t.breathing,only:t.illustration}}/>
     <div className="gfoot2">
      <span>{t.heroNote}</span>
      <span>{t.poweredBy} <b>OPES Health Systems</b></span>
     </div>
    </div>

    <div className="gform">
     <h2>{t.heading}</h2>
     <p className="gsub">{t.intro}</p>
     {!available?(
      <>
       <p id="gmsg" className="gx-msg" role="alert">{t.unavailable}</p>
       <div className="gx-actions">
        <a className="sm p" data-login-primary href={loginUrl(locale)}><RefreshCw aria-hidden="true"/>{t.retry}</a>
       </div>
      </>
     ):(
      <>
       {params.error&&<p id="gmsg" className="gx-msg" role="alert">{t.error}</p>}
       <div className="gx-actions">
        <a className="sm p" data-login-primary href={verifiedStaff?screenPath("G-S01"):"/api/operations/auth/start"}>
         {t.signIn}<ArrowRight aria-hidden="true"/>
        </a>
        {demo?(
         <form method="post" action="/api/operations/auth/demo-start">
          <input type="hidden" name="role" value="patient"/>
          <button type="submit" className="sm alt" data-login-patient>
           <UserRound aria-hidden="true"/>{t.patientSignIn}
          </button>
         </form>
        ):(
         <Link className="sm alt" data-login-patient href={"/portal/patient?lang="+locale}>
          <UserRound aria-hidden="true"/>{t.patientSignIn}
         </Link>
        )}
       </div>
      </>
     )}
     <a className="sm gx-forgot" href={screenPath("G-S02")+"?lang="+locale}><CircleHelp aria-hidden="true"/>{t.forgot}</a>
     <small className="gx-lockout">{t.lockout}</small>
     <ul className="gx-links">
      <li><Link className="gx-link" href={"/portal?lang="+locale}><FileText aria-hidden="true"/>{t.patientInfo}</Link></li>
      {demo&&<li><a className="gx-link" href="#demo-h"><ChevronDown aria-hidden="true"/>{t.demo}</a></li>}
     </ul>
     <div className="glang" role="group" aria-label={t.language}>
      <Languages aria-hidden="true"/>
      {locale==="en"
       ?<a className="sm p" href={loginUrl("en")} lang="en" aria-current="true">{t.english}</a>
       :<a className="sm" href={loginUrl("en")} lang="en" hrefLang="en" aria-label={t.otherLabel} data-login-lang>{t.english}</a>}
      {locale==="fr"
       ?<a className="sm p" href={loginUrl("fr")} lang="fr" aria-current="true">{t.french}</a>
       :<a className="sm" href={loginUrl("fr")} lang="fr" hrefLang="fr" aria-label={t.otherLabel} data-login-lang>{t.french}</a>}
     </div>
     <p className="gnote"><ShieldCheck aria-hidden="true"/>{t.note}</p>
    </div>
   </section>
  </Dw2>

  {demo&&<section className={styles.panel} aria-labelledby="demo-h" data-testid="demo-panel">
   <div className={styles.panelHead}>
    <h2 id="demo-h">{t.demo}</h2>
    <p>{t.demoIntro}</p>
   </div>
   <LoginRolePicker groups={roleGroups} locale={locale} available={available} labels={{select:t.demoSelect,hint:t.demoHint,submit:t.demoSubmit}}/>
  </section>}
 </main>;
}

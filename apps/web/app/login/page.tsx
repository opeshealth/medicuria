/**
 * /login: the sign-in page of the hospital, for every member of staff. It chooses which ways to sign in are offered; the sign-in service decides who
 * gets in.
 */
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {bilingualTitle} from "../../lib/app-shell/page-title";
import Link from "next/link";
import {cookies} from "next/headers";
import {demoLoginEnabled,demoReviewersOnly,signInDepartments} from "../../lib/demo-login.mjs";
import {OPS_COOKIE,opsConfig,opsDiscovery} from "../../lib/operations-auth";
import {readReviewerProof} from "../../lib/app-shell/reviewer-proof.mjs";
import {claimsWithKeptKeys} from "../../lib/issuer-keys.mjs";
import {sessionId} from "../../lib/session-renewal.mjs";
import {signInLanguage} from "../../lib/app-shell/sign-in-language";
import {LoginLanguagePreference} from "./LoginLanguagePreference";
import {ArrowRight,ChevronDown,CircleHelp,FileText,Languages,RefreshCw,ShieldCheck,UserRound} from "lucide-react";
import {LoginAnatomy,LoginStatus} from "./LoginAnatomy";
import styles from "./login.module.css";
import {Seal,WhiteSeal} from "../../components/brand/Brand";
import {readPublicIdentity} from "../../lib/patient-portal/read-public-identity";
import {sealAddress} from "../../lib/patient-portal/seal-address";
import {StaffSignInForm} from "./StaffSignInForm";
import {Dw2} from "../../components/drawn/Dw2";
import "../../styles/gate.css";
import {StaffAppDownload} from "./StaffAppDownload";
import {LoginRolePicker} from "./LoginRolePicker";
import {LOGIN_TEXT as TEXT} from "./login-text";

export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Sign in · Medicuria","Connexion · Medicuria",{robots:{index:false,follow:false}},signInLanguage);

/** Reviewers only (MEDICURIA_DEMO_LOGIN_FOR): the job list is shown to the browser that the start address would accept, and to nobody else. */
async function reviewerHere(){
 try{
  const jar=await cookies(),token=jar.get(OPS_COOKIE.token)?.value,config=opsConfig();
  const session=token?await claimsWithKeptKeys(token,{issuer:config.issuer,audience:config.clientId}):null;
  return !!session&&readReviewerProof(config.clientSecret,jar.get(OPS_COOKIE.reviewer)?.value,sessionId(session))!==null;
 }catch{return false;}
}

/**
 * The sign-in gate of the drawings (2-doctor.html, function gate): brand panel on the left, the form panel on the right. The drawing's own
 * class names (gbrand, gform, gseal, gsub, gmsg, glang, gnote, gfoot2, sm) are used as they are, with the drawing's sheet loaded by Dw2.
 * Name, address, telephone and seal are the hospital's own, from its profile in the facility settings (public identity contract: no patient or
 * staff data). An administrator changes them there; without a profile the page shows Medicuria and its default seal.
 * The two fields are on this page when the sign-in service answers under this same web address; otherwise the button opens the service's page.
 */
export default async function LoginPage({searchParams}:{searchParams:Promise<{lang?:string|string[];error?:string|string[];workspace?:string|string[];switch?:string|string[];ended?:string|string[]}>}){
 const params=await searchParams,locale=await signInLanguage(params.lang),t=TEXT[locale];
 const demo=demoLoginEnabled(process.env)&&(!demoReviewersOnly(process.env)||await reviewerHere());
 const operations=params.workspace==="operations";
 const verifiedStaff=!operations&&!process.env.MEDICURIA_OPS_OIDC_ISSUER&&Boolean(process.env.MEDICURIA_OIDC_ISSUER);
 const loginUrl=(language:"en"|"fr")=>"/login?lang="+language+(operations?"&workspace=operations":"");
 let available=verifiedStaff,fieldsHere=false;
 const check=async()=>{
  if(verifiedStaff)return;
  try{
   const config=opsConfig(),found=await opsDiscovery(config);available=true;
   fieldsHere=!operations&&new URL(found.authorization_endpoint).origin===new URL(config.webOrigin).origin;
  }catch{/* Show retry control when issuer is unreachable. */}
 };
 const [{identity:hospital,display}]=await Promise.all([readPublicIdentity(2000),check()]);
 const contact=[hospital.address,hospital.phone].filter(Boolean).join(" · "),seal=sealAddress(hospital);
 const roleGroups=!demo?[]:signInDepartments({reviewersOnly:demoReviewersOnly(process.env),secondPerson:params.switch==="1"});

 return <main className={styles.page} lang={locale} data-demo={demo||undefined}>
  <LoginLanguagePreference language={locale} explicit={params.lang==="en"||params.lang==="fr"}/>
  <Dw2>
   <section id="gate" className="gx" aria-labelledby="login-h" data-login-gate>
    <svg className="gecg" viewBox="0 0 1600 170" preserveAspectRatio="none" aria-hidden="true"><path d="M0 100H360l22-14 20 14h60l18 26 30-108 30 132 22-50h78l30-24 34 24H1600" fill="none" stroke="currentColor" strokeWidth="1.6" vectorEffect="non-scaling-stroke" opacity=".6"/><path className="run" d="M0 100H360l22-14 20 14h60l18 26 30-108 30 132 22-50h78l30-24 34 24H1600" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round"/></svg>
    <LoginStatus online={available} onlineText={t.serverOnline} offlineText={t.serverOffline}/>
    <div className="gbrand">
     <div className="gx-top" data-login-seal-banner>
      <Seal className="gseal" size={168} id="login-official-seal" hospitalName={hospital.hospitalName} city={hospital.city} sealMediaType={hospital.sealMediaType} sealBase64={hospital.sealBase64} address={seal}/>
     </div>
     <div>
      <h1 id="login-h" data-login-hospital>{hospital.hospitalName??"Medicuria"}</h1>
      <p>{t.descriptor}</p>
     </div>
     <LoginAnatomy locale={locale} labels={{hr:t.heartRate,bp:t.bloodPressure,temp:t.temperature,breath:t.breathing,only:t.illustration}}/>
     <div className="gfoot2">
      <span>{contact}</span>
      <span>{t.poweredBy} <b>Medicuria IHIS</b></span>
     </div>
    </div>

    <div className="gform">
     <WhiteSeal className="gx-white-seal" sealMediaType={hospital.sealMediaType} sealBase64={hospital.sealBase64} address={seal}/>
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
       {params.ended==="1"&&!params.error&&<p className="gx-msg" role="status" data-login-ended>{t.ended}</p>}
       {params.error&&<p id="gmsg" className="gx-msg" role="alert">{t.error}</p>}
       {fieldsHere?<StaffSignInForm locale={locale} words={{staffId:t.staffId,pin:t.pin,password:t.password,signInWith:t.signInWith,show:t.show,hide:t.hide,signIn:t.heading,working:t.working,needBoth:t.needBoth}}/>
       :<div className="gx-actions">
        <a className="sm p" data-login-primary href={verifiedStaff?screenPath("G-S01"):"/api/operations/auth/start"}>
         {t.signIn}<ArrowRight aria-hidden="true"/>
        </a>
       </div>}
      </>
     )}
     <a className="sm gx-forgot" href={screenPath("G-S02")+"?lang="+locale}><CircleHelp aria-hidden="true"/>{t.forgot}</a>
     <ul className="gx-links">
      {available&&<li>{demo?(
       <form method="post" action="/api/operations/auth/demo-start">
        <input type="hidden" name="role" value="patient"/>
        <button type="submit" className="gx-link" data-login-patient><UserRound aria-hidden="true"/>{t.patientSignIn}</button>
       </form>
      ):(
       <Link className="gx-link" data-login-patient href={"/portal/patient?lang="+locale}><UserRound aria-hidden="true"/>{t.patientSignIn}</Link>
      )}</li>}
      <li><Link className="gx-link" href={"/portal?lang="+locale}><FileText aria-hidden="true"/>{t.patientInfo}</Link></li>
      <li><Link className="gx-link" data-login-privacy href={"/privacy-notice?lang="+locale}><ShieldCheck aria-hidden="true"/>{t.privacy}</Link></li>
      {demo&&<li><a className="gx-link" href="#choose-job"><ChevronDown aria-hidden="true"/>{t.demo}</a></li>}
     </ul>
     <StaffAppDownload settings={display} words={{title:t.appTitle,scan:t.appScan,tap:t.appTap,button:t.appButton,code:t.appCode}}/>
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

  {demo&&<section className={styles.panel} aria-labelledby="choose-job" data-testid="demo-panel">
   <div className={styles.panelHead}>
    <h2 id="choose-job">{t.demo}</h2>
    <p>{t.demoIntro}</p>
   </div>
   <LoginRolePicker groups={roleGroups} locale={locale} available={available} labels={{search:t.demoSearch,hint:t.demoHint,none:t.demoNone,one:t.demoOne,many:t.demoMany}}/>
  </section>}
 </main>;
}

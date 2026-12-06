import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import type {Metadata} from "next";
import Link from "next/link";
import {DEMO_ROLES,demoLoginEnabled} from "../../lib/demo-login.mjs";
import {opsConfig,opsDiscovery} from "../../lib/operations-auth";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {LoginLanguagePreference} from "./LoginLanguagePreference";
import {Landmark,ShieldPlus,Scale,FileSearch,Activity,BadgeCheck,Banknote,CheckCheck,Eye,FileSignature,HeartPulse,Ambulance,Archive,ArrowRight,BedDouble,Boxes,BriefcaseBusiness,ChevronDown,ClipboardCheck,Droplet,Syringe,Microscope,FlaskConical,HandCoins,HeartHandshake,History,Pill,ScanLine,Settings,Building2,ShieldCheck,FileScan,Stamp,FileCheck,ScrollText,ShoppingCart,Stethoscope,UserRound,Users,Utensils,Wallet,Wrench,type LucideIcon} from "lucide-react";
import styles from "./login.module.css";
import fit from "./login-fit.module.css";
import {Logo,Seal} from "../../components/brand/Brand";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Sign in · Medicuria",robots:{index:false,follow:false}};

const TEXT={
 en:{tagline:"Africa medical intelligence synchronized",heading:"Sign in",intro:"Use your hospital account to open your workspace.",signIn:"Sign in",
  other:"Français",otherLabel:"Passer en français",more:"More accounts",choose:"Choose a role",workAccounts:"Work accounts",demo:"Staff sign-in",demoIntro:"Choose your role. Each role opens only the work it is allowed to do.",as:"Sign in as",error:"Sign-in could not be completed. Please start again.",unavailable:"The sign-in service is unavailable. Check again to continue.",retry:"Check again"},
 fr:{tagline:"L'intelligence médicale africaine synchronisée",heading:"Connexion",intro:"Utilisez votre compte hospitalier pour ouvrir votre espace de travail.",signIn:"Se connecter",
  other:"English",otherLabel:"Switch to English",more:"Autres comptes",choose:"Choisir un rôle",workAccounts:"Comptes de travail",demo:"Connexion du personnel",demoIntro:"Choisissez votre rôle. Chaque rôle n’ouvre que le travail qui lui est permis.",as:"Se connecter en tant que",error:"La connexion n’a pas abouti. Veuillez recommencer.",unavailable:"Le service de connexion est indisponible. Vérifiez sa disponibilité pour continuer.",retry:"Vérifier de nouveau"}
} as const;

const FEATURED=["doctor","nurse","pharmacist","lab-technician","accountant","it-admin"];
const ICONS:Record<string,LucideIcon>={
 doctor:Stethoscope,nurse:ClipboardCheck,patient:UserRound,pharmacist:Pill,"lab-technician":FlaskConical,
 radiographer:ScanLine,radiologist:FileScan,"radiologist-verifier":CheckCheck,"facility-admin":Building2,"facility-approver":ShieldCheck,"evidence-requester":Stamp,"evidence-issuer":FileCheck,receptionist:Users,"identity-verifier":BadgeCheck,"ward-manager":BedDouble,"ward-clerk":BedDouble,"admission-approver":BadgeCheck,accountant:Wallet,"hr-manager":BriefcaseBusiness,"hr-officer":BriefcaseBusiness,"hr-approver":BriefcaseBusiness,"roster-planner":BriefcaseBusiness,"roster-reviewer":BriefcaseBusiness,"payroll-officer":BriefcaseBusiness,"payroll-approver":BriefcaseBusiness,
 procurement:ShoppingCart,stores:Boxes,facilities:Wrench,driver:Ambulance,dietitian:Utensils,
 "blood-bank-technician":Droplet,"blood-bank-reviewer":Microscope,"transfusion-nurse":Syringe,"transfusion-physician":Activity,
 mortuary:Archive,"it-admin":Settings,"reliability-approver":ShieldCheck,auditor:History,"audit-reviewer":ScrollText,
 "payer-configurer":Landmark,"payer-activator":ShieldPlus,"claims-adjudicator":Scale,"adjudication-checker":FileSearch,
 "programmes-coverage":HeartHandshake,"programmes-finance":HandCoins,"programmes-surveillance":Activity,
 "triage-nurse":HeartPulse,cashier:Banknote,"billing-approver":BadgeCheck,"lab-verifier":CheckCheck,"prescription-authorizer":FileSignature,"dose-witness":Eye
};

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
 const featured=FEATURED.map(id=>DEMO_ROLES.find(role=>role.id===id)).filter((role):role is (typeof DEMO_ROLES)[number]=>!!role);
 const others=DEMO_ROLES.filter(role=>!FEATURED.includes(role.id));
 const account=(role:(typeof DEMO_ROLES)[number])=>{
  const Icon=ICONS[role.id]??UserRound;
  return <li key={role.id}><form method="post" action="/api/operations/auth/demo-start">
   <input type="hidden" name="role" value={role.id}/>
   <button type="submit" disabled={!available} className={styles.role} data-demo-role={role.id} aria-label={t.as+" "+role[locale]}><Icon size={26} aria-hidden="true"/><span>{role[locale]}</span><ArrowRight size={22} aria-hidden="true"/></button>
  </form></li>;
 };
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
   <h3 className={styles.subheading}>{t.workAccounts}</h3>
   {/* One drop-down holds every demo account, the everyday roles first. Each entry is still its own POST form. */}
   <details className={styles.more+" "+fit.picker} data-role-picker>
    <summary><span>{t.choose}</span><ChevronDown size={22} aria-hidden="true"/></summary>
    <ul className={styles.roles}>{[...featured,...others].map(account)}</ul>
   </details>
  </section>}
 </main>;
}

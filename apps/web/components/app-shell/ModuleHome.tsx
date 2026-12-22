"use client";
import {useEffect} from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {useRouter} from "next/navigation";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {ClipboardList,LogIn,Settings2,ShieldCheck} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {MODULE_ICONS} from "./module-icons.mjs";
import catalog from "../../lib/app-shell/catalog.json";
import roleNav,{dashboardProfile} from "../../lib/app-shell/role-nav.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {isNavigableStatus} from "../../lib/app-shell/navigation-contract.mjs";
import {HOME_ACTION_LIMIT,RoleAlerts,RoleHome,RoleWorklists,useRoleDashboard,type HomeAction} from "./RoleDashboard";
import {roleActions} from "../../lib/app-shell/role-dashboard.mjs";
import {isNursingArea} from "../../lib/dashboards/nurse.mjs";
import {HomeOrWorkday} from "./HomeOrWorkday";
import {isDoctorHome} from "../../lib/dashboards/doctor.mjs";
import {isTriageArea} from "../../lib/dashboards/triage.mjs";
import {diagnosticsRole} from "../../lib/dashboards/diagnostics.mjs";
import {SupportHome} from "../drawn-support/SupportHome";
import {supportHomeFor} from "../drawn-support/area-homes";
import {theatreRoleFor} from "../surgery-and-theatre/theatre-data";
import {wardRoleFor} from "../wards-maternity/ward-routes";
import {ownHomeArea,profileHome} from "../../lib/app-shell/role-profile.mjs";
import {screenPath as adminItScreenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {roleForProfile as adminItRoleFor} from "../../lib/identity-and-access/admin-it/model";
import {officeRoleFor} from "../../lib/dashboards/office.mjs";
import {FallbackRoleWidgets,hasFallbackRoleWidget} from "./FallbackRoleWidgets";
import styles from "./workspace-home.module.css";

/**
 * Each account's home is loaded only for the person whose home it is, with its own code and stylesheet; before, every signed-in page carried all of them.
 * The server still renders the chosen home and links its stylesheet, so nothing shows unstyled. No `loading` on purpose: while a home is being
 * fetched the page that is already shown stays, instead of an empty space that would make the content jump.
 */
const WorkforceAttendance=dynamic(()=>import("../hr/WorkforceAttendance").then(m=>m.WorkforceAttendance));
const NurseDashboard=dynamic(()=>import("../dashboards/nurse/NurseDashboard").then(m=>m.NurseDashboard));
const DoctorDashboard=dynamic(()=>import("../dashboards/doctor/DoctorDashboard").then(m=>m.DoctorDashboard));
const OfficeDashboard=dynamic(()=>import("../dashboards/office/OfficeDashboard").then(m=>m.OfficeDashboard));
const TriageDashboard=dynamic(()=>import("../dashboards/triage/TriageDashboard").then(m=>m.TriageDashboard));
const DiagnosticsDashboard=dynamic(()=>import("../dashboards/diagnostics/DiagnosticsDashboard").then(m=>m.DiagnosticsDashboard));
const ImagingHome=dynamic(()=>import("../imaging-drawn/ImagingDrawnPages").then(m=>m.ImagingHome));
const StockOfficeHome=dynamic(()=>import("../stock-office/StockOfficePages").then(m=>m.StockOfficeHome));
const DirectorWorkspace=dynamic(()=>import("../analytics/director/DirectorWorkspace").then(m=>m.DirectorWorkspace));
const TheatreRoleHome=dynamic(()=>import("../surgery-and-theatre/TheatreHome").then(m=>m.TheatreRoleHome));
const WardRoleHome=dynamic(()=>import("../wards-maternity/WardsHome").then(m=>m.WardRoleHome));

type Lang="en"|"fr";
/** Role menu profiles (role-nav.json) whose home is the ward doctor's or the nurse's dashboard. */
const PHYSICIAN_PROFILES=new Set(["R01","R03","R04"]);
const NURSING_PROFILES=new Set(["R06","R07","R57"]);
/** Profiles whose "My work" is a drawn page of its own (9-hr, 11-payroll): the staff HR workspace and the payroll home. */
const OWN_HOME_PAGES:Record<string,string>={R04:"/workforce/emergency",R05:"/workforce/emergency",R31:"/workforce/hr/work",R31R:"/workforce/hr/work",R58:"/workforce/hr/work",R32:"/workforce/hr/payroll",R37:"/workforce/records?role=records",
 // Profiles added 18 December 2026 from drawings 9, 11 and 19 (occupational health, payroll roles, programme roles): their drawn homes are role-aware pages.
 R31OH:"/workforce/hr/work",R32A:"/workforce/hr/payroll",R32D:"/workforce/hr/payroll",R32H:"/workforce/hr/payroll",R32S:"/workforce/hr/payroll",R51:"/workforce/programmes",R52:"/workforce/programmes",R55:"/workforce/programmes",R55L:"/workforce/programmes",R51C:"/workforce/programmes",
 // The gate attendant works with visitors, not with the human resources desk (its area).
 R50:"/workforce/gate"};
/** Theatre (13-theatre) and ward (14-wards-maternity) profiles: R20B and R20E are the ward manager of the theatre drawing. */
const THEATRE_PROFILES=new Set(["R20","R20B","R20C","R20E","R21","R22","R22R","R22S"]);
const WARD_PROFILES=new Set(["R03","R07","R10","R57"]);
/** Profile to the key of its home in drawn-support/area-homes (16 and 17): a profile whose job differs from its area's default home. */
const SUPPORT_HOMES:Record<string,string>={R23:"M15",R36:"M27",R27:"M20",R24:"M16",R33:"M25",R49:"M25-crew",R35:"M26-kitchen",R53:"programmes-uhc",R54:"programmes-financing"};
type StartingTask={id:string;en:string;fr:string;icon:LucideIcon;detailEn:string;detailFr:string};
const T={
 en:{title:"Platform operations",programmes:"Health programmes",start:"Start a task",platformAction:"Open platform workspace",setup:"Hospital sign-in needs to be configured",setupBody:"Your administrator must connect the hospital identity provider before this workspace can be used.",signin:"Sign in to your workspace",signinBody:"Use your hospital account to open your work tools.",signInAction:"Sign in",refused:"That page is not part of your role, so you are back on your own work. Ask your administrator if you need it.",empty:"No starting tasks",emptyBody:"Use the menu to find your tools.",privacy:"Keep patient information private",privacyBody:"Use your own hospital account and sign out when you leave a shared workstation.",opening:"Opening your work…"},
 fr:{title:"Administration de la plateforme",programmes:"Programmes de santé",start:"Commencer une tâche",platformAction:"Ouvrir l’espace plateforme",setup:"La connexion hospitalière doit être configurée",setupBody:"Votre administrateur doit connecter le fournisseur d’identité hospitalier avant l’utilisation de cet espace.",signin:"Connectez-vous à votre espace",signinBody:"Utilisez votre compte hospitalier pour accéder à vos outils de travail.",signInAction:"Se connecter",refused:"Cette page ne fait pas partie de votre rôle : vous êtes revenu à votre propre travail. Demandez à votre administrateur si vous en avez besoin.",empty:"Aucune tâche de départ",emptyBody:"Utilisez le menu pour retrouver vos outils.",privacy:"Protégez les informations des patients",privacyBody:"Utilisez votre propre compte hospitalier et déconnectez-vous en quittant un poste partagé.",opening:"Ouverture de votre travail…"}
} as const;
/** Starting points of the platform home (its only content). A workforce role home never lists menu destinations (rule 2.3). */
const TASKS:readonly StartingTask[]=[
 {id:"M39-S01",icon:MODULE_ICONS.M39,en:"Manage hospital cells",fr:"Gérer les cellules hospitalières",detailEn:"Open deployment and lifecycle operations.",detailFr:"Ouvrez les opérations de déploiement et de cycle de vie."},
 {id:"M40-S01",icon:MODULE_ICONS.M40,en:"Review service reliability",fr:"Consulter la fiabilité des services",detailEn:"Open monitoring and recovery tools.",detailFr:"Ouvrez les outils de supervision et de reprise."},
 {id:"M34-S01",icon:MODULE_ICONS.M34,en:"Review the audit trail",fr:"Consulter la piste d’audit",detailEn:"Open authorised audit investigations.",detailFr:"Ouvrez les recherches d’audit autorisées."},
 {id:"M35-S01",icon:MODULE_ICONS.M35,en:"Review integrations",fr:"Consulter les intégrations",detailEn:"Open connected-system operations.",detailFr:"Ouvrez les opérations des systèmes connectés."}
];

const screens=catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens));
const screenById=new Map(screens.map(screen=>[screen.id,screen]));
const workAreas=new Map(catalog.groups.flatMap(group=>group.modules).map(module=>[module.id,module]));

/** The drawn My work of the HR and payroll roles is a route of its own: the home opens it. */
function OpenOwnPage({href,text}:{href:string;text:string}){
 const router=useRouter();
 useEffect(()=>{router.replace(href);},[href,router]);
 return <section className={styles.refusal} role="status" data-own-home={href}><div><p><a href={href}>{text}</a></p></div></section>;
}

function TaskLink({task,lang}:{task:StartingTask;lang:Lang}){
 const target=screenById.get(task.id);
 if(!target)return null;
 const Icon=task.icon;
 return <li><Link href={target.route} className={styles.task} onClick={event=>workspaceNavigationIntent(event,target.route)}>
  <Icon aria-hidden="true"/><span><strong>{task[lang]}</strong><span>{lang==="fr"?task.detailFr:task.detailEn}</span></span>
 </Link></li>;
}

/**
 * The home page of the shell. Workforce: exactly one role home ("My work"), every role on the same template (RoleHome):
 * what needs attention, the main worklist, then secondary lists. Platform: a short list of starting tasks.
 * ShellState is a server-derived visibility hint; each destination re-authorizes its request.
 */
export function ModuleHome({scope,state,workArea:askedArea,refused=false}:{scope:"workforce"|"platform";state:ShellState;workArea?:string;refused?:boolean}){
 const [lang]=useShellLanguage();const t=T[lang];
 const allowed=state.identityReady&&state.signedIn;
 // Without ?area= (where staff ID and PIN sign-in lands) My work is the home of the person's confirmed role's own area, exactly as
 // /workforce?area=<that area> shows it, when that area is open to this session. A person whose role is unknown keeps the general home.
 const workArea=askedArea??(scope==="workforce"&&allowed?ownHomeArea(state.roleProfile,state.statuses)??undefined:undefined);
 // Which home: the signed-in person's role as the server confirmed it (state.roleProfile, from verified claims or granted permissions)
 // decides first. Only when it is unknown do the granted work areas and the job title decide.
 // A job whose drawn sidebar is another profile's ("@R37": the medical records officer) opens that profile's drawn home, not the home of the menu it behaves as.
 const drawnAlias=((roleNav as {drawn?:Record<string,unknown>}).drawn??{})[state.roleProfile??""];
 const profile=typeof drawnAlias==="string"&&drawnAlias.startsWith("@")?drawnAlias.slice(1):dashboardProfile(state.roleProfile);
 const userRole=(state.account??state.user??"").toLowerCase();
 const hasPhysicianCaps=state.statuses.M05==="available"&&state.statuses.M08==="available";
 const isPhysicianUser=profile?PHYSICIAN_PROFILES.has(profile):hasPhysicianCaps||/\b(dr\.?|doctor|physician|surgeon|specialist|médecin|chirurgien|clinician)\b/.test(userRole);
 const isClerkOrAdmission=(profile?!PHYSICIAN_PROFILES.has(profile)&&!NURSING_PROFILES.has(profile):true)&&((workArea==="M04"&&state.statuses.M01==="available"&&state.statuses.M10!=="available")||/clerk|secrétaire|admission/.test(userRole));
 const home=scope==="workforce"&&allowed;
 // The HR and payroll roles open their drawn "My work" page (a route of its own) when they are on their own area's home.
 const ownArea=state.roleProfile?profileHome(state.roleProfile):null;
 // The administration and IT jobs of drawing 15 (not the director) open the drawn My work on the role home address (G-S04) when no other area was asked for.
 const adminItRole=[profile,dashboardProfile(profile)].map(p=>adminItRoleFor(p)).find(Boolean);
 const adminItHome=home&&!askedArea&&!!adminItRole&&adminItRole!=="director"?adminItScreenPath("G-S04"):null;
 const ownPage=(home&&profile&&Object.hasOwn(OWN_HOME_PAGES,profile)&&(workArea===ownArea||(profile==="R58"&&!workArea))?OWN_HOME_PAGES[profile]:null)??adminItHome;
 // Role-aware precedence: Emergency/M06 physicians reach DoctorDashboard; triage nurses reach TriageDashboard;
 // ward clerks & admission approvers reach OfficeDashboard (reception/admission) rather than Charge Nurse.
 const triage=home&&(profile?profile==="R05":isTriageArea(workArea)&&!isPhysicianUser);
 // Theatre roles (area M14) and the ward roles of drawing 14 have their own drawn homes; Recovery nurse and Sterilisation technician have no profile.
 const theatre=home&&!triage&&workArea==="M14"&&(profile?THEATRE_PROFILES.has(profile):true);
 const wardRole=home&&!triage&&!theatre&&!!profile&&WARD_PROFILES.has(profile)&&(workArea==="M04"||workArea==="M10"||workArea===ownArea);
 const specialHome=theatre||wardRole;
 const clerkOffice=home&&!triage&&!specialHome&&workArea==="M04"&&isClerkOrAdmission;
 const nurse=home&&!triage&&!specialHome&&!clerkOffice&&isNursingArea(workArea)&&(profile?NURSING_PROFILES.has(profile):!(workArea==="M06"&&isPhysicianUser));
 // Surgeons, anaesthetists and specialists get the role home of their own area (theatre list, specialty worklist), not the ward doctor's.
 const doctor=home&&!triage&&!specialHome&&!nurse&&!clerkOffice&&(isDoctorHome(workArea)&&(profile?PHYSICIAN_PROFILES.has(profile):true)||isPhysicianUser&&(workArea==="M03"||workArea==="M06"||!!profile&&workArea==="M04"));
 const effectiveOfficeArea=clerkOffice?"M01":workArea;
 // A drawn support role on its own area (R27 insurance, drawing 17) opens its drawn support home, never the older office desk of that area.
 const ownSupport=home&&!!profile&&Object.hasOwn(SUPPORT_HOMES,profile)&&workArea===ownArea&&!!supportHomeFor(SUPPORT_HOMES[profile]);
 const office=home&&!triage&&!specialHome&&!nurse&&!doctor&&!ownSupport&&!!officeRoleFor(effectiveOfficeArea);
 // Blood bank (M15) is drawn in 16-blood-bank-mortuary.html: its "My work" is the drawn support home below, which replaces the old diagnostics one (W6, 18 Dec).
 const diagnostics=scope==="workforce"&&allowed&&!triage&&!specialHome&&!nurse&&!doctor&&!office&&workArea!=="M15"?diagnosticsRole(workArea,state.statuses):null;
 const closed=Object.entries(state.statuses).filter(([,status])=>status!=="available"&&status!=="check").map(([id])=>id);
 // The stock office (stores M22, buying M21) and imaging homes are the owner's drawings (7-stock-office.html, 8-imaging.html, 13 December 2026).
 const stockHome=office&&(effectiveOfficeArea==="M22"||effectiveOfficeArea==="M21")?effectiveOfficeArea:null;
 // The acting director and the deputy (second signature) of drawing 12 use the director's workspace; their menus differ.
 const director=home&&(profile==="R38"||profile==="R38A"||profile==="R38D");
 const supportKey=profile&&Object.hasOwn(SUPPORT_HOMES,profile)&&workArea===ownArea?SUPPORT_HOMES[profile]:workArea;
 const supportHome=home&&!triage&&!specialHome&&!nurse&&!doctor&&!office&&!diagnostics&&!director&&!!supportHomeFor(supportKey);
 const roleHome=ownPage?<OpenOwnPage href={ownPage} text={t.opening}/>
  :triage?<TriageDashboard state={state} lang={lang} workArea={workArea}/>:theatre?<TheatreRoleHome role={theatreRoleFor(profile==="R20B"||profile==="R20E"?"R07":profile)} user={state.user}/>
  :wardRole?<WardRoleHome role={wardRoleFor(profile)} user={state.user}/>:nurse?<NurseDashboard state={state} lang={lang} workArea={workArea}/>:doctor?<DoctorDashboard state={state} lang={lang} workArea={workArea}/>
  :director?<DirectorWorkspace state={state}/>:stockHome?<StockOfficeHome user={state.user} area={stockHome} profile={state.roleProfile??null}/>:office?<OfficeDashboard state={state} workArea={effectiveOfficeArea} lang={lang}/>
  :diagnostics==="imaging"?<ImagingHome user={state.user} profile={state.roleProfile??null}/>
  :diagnostics?<DiagnosticsDashboard role={diagnostics} lang={lang} user={state.user} person={state.person} sessionKey={[state.scopeKey,state.user,state.facility].join("|")} closed={closed}/>
   :supportHome?<SupportHome workArea={supportKey} user={state.user}/>:null;
 // The generic home: status rows of the role's own lists. Not read when a dedicated home is shown.
 const roleWork=useRoleDashboard(state,workArea,scope==="workforce"&&allowed&&!roleHome);
 const area=workArea?workAreas.get(workArea):undefined;
 const areaName=area&&isNavigableStatus(state.statuses[area.id])?area[lang]:workArea==="programmes"?t.programmes:undefined;
 // Page actions of the generic home: the role's own actions that its menu does not already offer (RoleHome drops menu duplicates and keeps three).
 const drawnRole=!!profile&&Object.hasOwn((roleNav as {drawn?:object}).drawn??{},profile);
 const showPlatform=!drawnRole&&catalog.groups.filter(group=>group.id==="platform").some(group=>group.modules.some(module=>!["M28","M31"].includes(module.id)&&state.statuses[module.id]==="available"));
 const own:HomeAction[]=scope==="workforce"&&allowed&&!roleHome?roleActions(state.statuses,workArea,roleWork.loaded).flatMap(action=>{
  const href=action.target.startsWith("/")?action.target:screenById.get(action.target)?.route;
  return href?[{key:action.target,href,label:action[lang],icon:action.target.startsWith("/")?ClipboardList:(MODULE_ICONS as Record<string,LucideIcon>)[action.target.split("-")[0]]??ClipboardList}]:[];
 }):[];
 const actions:HomeAction[]=showPlatform?[...own.slice(0,HOME_ACTION_LIMIT-1),{key:"platform",href:"/platform",label:t.platformAction,icon:Settings2}]:own;
 const tasks=scope==="platform"&&allowed?TASKS.filter(task=>screenById.has(task.id)&&isNavigableStatus(state.statuses[task.id.split("-")[0]])):[];
 return <div className={styles.workspace} lang={lang} data-shell-home={scope} data-my-work={scope==="workforce"&&allowed||undefined}>
  {!state.identityReady?<section className={styles.refusal} role="status"><ShieldCheck aria-hidden="true"/><div><h1>{t.setup}</h1><p>{t.setupBody}</p></div></section>
   :!state.signedIn?<section className={styles.refusal}><ShieldCheck aria-hidden="true"/><div><h1>{t.signin}</h1><p>{t.signinBody}</p><a className={styles.signin} href="/login"><LogIn aria-hidden="true"/>{t.signInAction}</a></div></section>
   :scope==="workforce"?<>
    {refused&&<p className={styles.refusedNotice} role="status" data-refused-notice><ShieldCheck aria-hidden="true"/>{t.refused}</p>}
    {roleHome??<RoleHome lang={lang} role={areaName} actions={actions} onRefresh={roleWork.refresh} attributes={{"data-work-area":workArea}}>
     <RoleAlerts data={roleWork} lang={lang}/>
     {/* The main worklist: the role's own list with its rows where one is read, otherwise one status row per list. Never both (a list appears once). */}
     {hasFallbackRoleWidget(workArea)?<FallbackRoleWidgets workArea={workArea} state={state} lang={lang} refreshKey={roleWork.tick}/>:<RoleWorklists data={roleWork} lang={lang}/>}
    </RoleHome>}
    {isNavigableStatus(state.statuses.M24)&&<HomeOrWorkday whenAsked={nurse||wardRole}><aside className={styles.aside}>
     <WorkforceAttendance key={JSON.stringify([state.scopeKey,state.user,state.facility])} lang={lang}/>
    </aside></HomeOrWorkday>}
   </>
   :<>
    <header className={styles.heading}><h1>{t.title}</h1></header>
    <section className={styles.panel} aria-labelledby="workspace-tasks"><h2 id="workspace-tasks">{t.start}</h2>
     {tasks.length===0?<div role="status"><p className={styles.calm}>{t.empty}. {t.emptyBody}</p></div>
      :<ul className={styles.taskList}>{tasks.map(task=><TaskLink key={task.id} task={task} lang={lang}/>)}</ul>}
    </section>
    <aside className={styles.aside}><section className={styles.privacy}><ShieldCheck aria-hidden="true"/><h2>{t.privacy}</h2><p>{t.privacyBody}</p></section></aside>
   </>}
 </div>;
}

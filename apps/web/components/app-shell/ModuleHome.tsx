"use client";
import Link from "next/link";
import {workspaceNavigationIntent as startingTaskIntent} from "../../lib/app-shell/navigation-intent";
import {ArrowRight,CalendarDays,ClipboardList,FileText,ListFilter,Settings2,ShieldCheck} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {MODULE_ICONS} from "./module-icons.mjs";
import catalog from "../../lib/app-shell/catalog.json";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {isNavigableStatus} from "../../lib/app-shell/navigation-contract.mjs";
import {WorkspaceOverview} from "./WorkspaceOverview";
import {RoleAlerts,RoleWorklists,useRoleDashboard} from "./RoleDashboard";
import {roleActions,DASHBOARD_TEXT,type RoleAction} from "../../lib/app-shell/role-dashboard.mjs";
import {NurseDashboard,isNursingArea} from "../dashboards/nurse/NurseDashboard";
import {WorkforceAttendance} from "../hr/WorkforceAttendance";
import {DoctorDashboard} from "../dashboards/doctor/DoctorDashboard";
import {isDoctorHome} from "../../lib/dashboards/doctor.mjs";
import {OfficeDashboard} from "../dashboards/office/OfficeDashboard";
import {TriageDashboard,isTriageArea} from "../dashboards/triage/TriageDashboard";
import {officeRoleFor} from "../../lib/dashboards/office.mjs";
import {FallbackRoleWidgets} from "./FallbackRoleWidgets";
import styles from "./workspace-home.module.css";



type Lang="en"|"fr";
type TaskGroup="care"|"coordination"|"operations"|"platform";
type StartingTask={id:string;group:TaskGroup;en:string;fr:string;icon:LucideIcon;detailEn?:string;detailFr?:string;confirmedOnly?:boolean};
const T={
 en:{title:"Your workspace",myWork:"My work",programmes:"Health programmes",start:"Start a task",moreStarts:"More starting tasks",care:"Patient care",coordination:"Care coordination",operations:"Hospital operations",platform:"Platform operations",platformAction:"Open platform workspace",setup:"Hospital sign-in needs to be configured",setupBody:"Your administrator must connect the hospital identity provider before this workspace can be used.",signin:"Sign in to your workspace",signinBody:"Use your hospital account to open your work tools.",signInAction:"Sign in",empty:"No suggested starting tasks",emptyBody:"Use the work areas in the main navigation to find your tools. Suggested tasks do not cover every available workspace.",check:"Access is decided when you open a task.",support:"Workspace help",help:"Help and safe navigation",preferences:"Workspace preferences",privacy:"Keep patient information private",privacyBody:"Use your own hospital account and sign out when you leave a shared workstation."},
 fr:{title:"Votre espace de travail",myWork:"Mon travail",programmes:"Programmes de santé",start:"Commencer une tâche",moreStarts:"Autres tâches de départ",continue:"Choisissez par où commencer",care:"Soins aux patients",coordination:"Coordination des soins",operations:"Activités de l’hôpital",platform:"Administration de la plateforme",platformAction:"Ouvrir l’espace plateforme",setup:"La connexion hospitalière doit être configurée",setupBody:"Votre administrateur doit connecter le fournisseur d’identité hospitalier avant l’utilisation de cet espace.",signin:"Connectez-vous à votre espace",signinBody:"Utilisez votre compte hospitalier pour accéder à vos outils de travail.",signInAction:"Se connecter",empty:"Aucune tâche de départ suggérée",emptyBody:"Utilisez les espaces de travail de la navigation principale pour retrouver vos outils. Les suggestions ne couvrent pas tous les espaces disponibles.",check:"L’accès est décidé à l’ouverture de la tâche.",guidance:"Travaillez dans le bon contexte",guidanceBody:"Ouvrez une tâche, sélectionnez le patient ou le dossier et vérifiez le contexte avant toute modification.",support:"Aide de l’espace de travail",help:"Aide et navigation sûre",preferences:"Préférences de travail",privacy:"Protégez les informations des patients",privacyBody:"Utilisez votre propre compte hospitalier et déconnectez-vous en quittant un poste partagé."}
} as const;
const TASKS:readonly StartingTask[]=[
 {id:"M05-S01",group:"care",icon:FileText,en:"Review the patient chart",fr:"Consulter le dossier clinique",detailEn:"Choose a patient and encounter to review notes and diagnoses.",detailFr:"Sélectionnez le patient et le séjour pour consulter les notes et les diagnostics."},
 {id:"M04-S01",group:"care",icon:ListFilter,en:"Find an encounter",fr:"Rechercher un séjour",detailEn:"Find a visit or admission in the encounter worklist.",detailFr:"Recherchez une consultation ou une hospitalisation dans la liste des séjours."},
 {id:"M03-S01",group:"care",icon:MODULE_ICONS.M03,en:"Review the triage queue",fr:"Consulter la file de triage",detailEn:"Open the emergency care workspace.",detailFr:"Ouvrez l’espace de soins d’urgence."},
 {id:"M10-S01",group:"care",icon:ClipboardList,en:"Review ward nursing tasks",fr:"Consulter les tâches infirmières du service",detailEn:"Open the ward worklist for care plans and handovers.",detailFr:"Retrouvez les plans de soins et les transmissions dans la liste du service."},
 {id:"M09-S01",group:"care",icon:MODULE_ICONS.M09,en:"Review medication administration",fr:"Consulter le registre d’administration",detailEn:"Open the medication record to review scheduled doses.",detailFr:"Consultez les doses prévues dans le registre des médicaments."},
 {id:"M01-S01",group:"care",icon:MODULE_ICONS.M01,en:"Find a patient record",fr:"Rechercher un dossier patient",detailEn:"Start with the correct patient identity.",detailFr:"Commencez avec la bonne identité patient."},
 {id:"M11-S01",group:"care",icon:MODULE_ICONS.M11,en:"Review laboratory orders",fr:"Consulter les demandes de laboratoire",detailEn:"Open a laboratory request to review its tests and specimen requirements.",detailFr:"Ouvrez une demande pour consulter les analyses et les prélèvements requis."},
 {id:"M13-S01",group:"care",icon:MODULE_ICONS.M13,en:"Open the dispensing queue",fr:"Ouvrir la file de dispensation",detailEn:"Select a prescription for dispensing review.",detailFr:"Sélectionnez une prescription à vérifier avant la dispensation."},
 {id:"M02-S01",group:"coordination",icon:CalendarDays,en:"Plan appointments",fr:"Planifier les rendez-vous",detailEn:"Open scheduling and availability.",detailFr:"Consultez la planification et les disponibilités."},
 {id:"M16-S01",group:"coordination",icon:MODULE_ICONS.M16,en:"Review referrals",fr:"Consulter les orientations",detailEn:"Continue referrals and transfers.",detailFr:"Poursuivez les orientations et les transferts."},
 {id:"M37-S01",group:"coordination",icon:MODULE_ICONS.M37,en:"Open your messages",fr:"Ouvrir vos messages",detailEn:"Read notifications and required acknowledgements.",detailFr:"Consultez les notifications et les accusés requis."},
 {id:"M25-S01",group:"coordination",icon:MODULE_ICONS.M25,en:"Coordinate transport",fr:"Coordonner les transports",detailEn:"Open transport dispatch.",detailFr:"Ouvrez la régulation des transports."},
 {id:"M19-S04",group:"operations",icon:MODULE_ICONS.M19,en:"Open cashier payments",fr:"Ouvrir les paiements en caisse",detailEn:"Review an invoice and its outstanding amount.",detailFr:"Consultez une facture et le montant à régler."},
 {id:"M24-S03",group:"operations",icon:CalendarDays,en:"View the staff roster",fr:"Consulter le planning du personnel",detailEn:"Review scheduled staff shifts.",detailFr:"Consultez les horaires de travail planifiés."},
 {id:"M28-S01",group:"operations",icon:MODULE_ICONS.M28,en:"Review hospital analytics",fr:"Consulter les analyses de l’hôpital",detailEn:"Open authorised reports and indicators.",detailFr:"Consultez les rapports et les indicateurs autorisés."},
 {id:"M31-S01",group:"operations",icon:FileText,en:"Open hospital documents",fr:"Ouvrir les documents hospitaliers",detailEn:"Find approved document tools.",detailFr:"Retrouvez les outils documentaires approuvés."},
 {id:"M39-S01",group:"platform",icon:MODULE_ICONS.M39,en:"Manage hospital cells",fr:"Gérer les cellules hospitalières",detailEn:"Open deployment and lifecycle operations.",detailFr:"Ouvrez les opérations de déploiement et de cycle de vie."},
 {id:"M40-S01",group:"platform",icon:MODULE_ICONS.M40,en:"Review service reliability",fr:"Consulter la fiabilité des services",detailEn:"Open monitoring and recovery tools.",detailFr:"Ouvrez les outils de supervision et de reprise."},
 {id:"M34-S01",group:"platform",icon:MODULE_ICONS.M34,en:"Review the audit trail",fr:"Consulter la piste d’audit",detailEn:"Open authorised audit investigations.",detailFr:"Ouvrez les recherches d’audit autorisées."},
 {id:"M35-S01",group:"platform",icon:MODULE_ICONS.M35,en:"Review integrations",fr:"Consulter les intégrations",detailEn:"Open connected-system operations.",detailFr:"Ouvrez les opérations des systèmes connectés."}
];

const screens=catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens));
const screenById=new Map(screens.map(screen=>[screen.id,screen]));
const curatedModules=new Set(TASKS.map(task=>task.id.split("-")[0]));
const groupStarts:Record<string,TaskGroup>={"patient-access":"care",clinical:"care",diagnostics:"care",support:"operations",revenue:"operations",workforce:"operations",platform:"platform"};
const registeredStarts:StartingTask[]=catalog.groups.flatMap(area=>area.modules.flatMap(module=>{
 const first=module.screens[0];
 if(curatedModules.has(module.id)||!first?.route.startsWith("/workforce/"))return [];
 return [{id:first.id,group:module.id==="M36"?"operations":groupStarts[area.id],icon:MODULE_ICONS[module.id],
  en:first.en,fr:first.fr,confirmedOnly:true}];
}));
const startingTasks=[...TASKS,...registeredStarts];
const workAreas=new Map(catalog.groups.flatMap(group=>group.modules).map(module=>[module.id,module]));

function TaskLink({task,lang}:{task:StartingTask;lang:Lang}){
 const target=screenById.get(task.id);
 if(!target)return null;
 const Icon=task.icon,detail=lang==="fr"?task.detailFr:task.detailEn;
 return <li><Link href={target.route} className={styles.task} onClick={event=>startingTaskIntent(event,target.route)}>
  <Icon aria-hidden="true" strokeWidth={1.6}/><span><strong>{task[lang]}</strong>{detail&&<span className={styles.description}>{detail}</span>}</span>
  <ArrowRight className={styles.arrow} aria-hidden="true"/>
 </Link></li>;
}

/** A role quick action (UIUX v2.4 role profile): a catalogue screen or the role's own programme page. */
function RoleActionLink({action,lang}:{action:RoleAction;lang:Lang}){
 const route=action.target.startsWith("/")?action.target:screenById.get(action.target)?.route;
 if(!route)return null;
 const Icon=action.target.startsWith("/")?ClipboardList:(MODULE_ICONS as Record<string,LucideIcon>)[action.target.split("-")[0]]??ClipboardList;
 return <li><Link href={route} className={styles.task} onClick={event=>startingTaskIntent(event,route)}>
  <Icon aria-hidden="true" strokeWidth={1.6}/><span><strong>{action[lang]}</strong></span>
  <ArrowRight className={styles.arrow} aria-hidden="true"/>
 </Link></li>;
}

/** Curated task starts, never a module directory or a source of invented workload data.
 * ShellState is a server-derived visibility hint; each destination re-authorizes its request. */
export function ModuleHome({scope,state,workArea}:{scope:"workforce"|"platform";state:ShellState;workArea?:string}){
 const [lang]=useShellLanguage();const t=T[lang];
 const allowed=state.identityReady&&state.signedIn;
 const userRole=(state.user??"").toLowerCase();
 const hasPhysicianCaps=state.statuses.M05==="available"&&state.statuses.M08==="available";
 const isPhysicianUser=hasPhysicianCaps||/\b(dr\.?|doctor|physician|surgeon|specialist|médecin|chirurgien|clinician)\b/.test(userRole);
 const isClerkOrAdmission=(workArea==="M04"&&state.statuses.M01==="available"&&state.statuses.M10!=="available")||/clerk|secrétaire|admission/.test(userRole);
 // Role-aware precedence: Emergency/M06 physicians reach DoctorDashboard; triage nurses reach TriageDashboard;
 // ward clerks & admission approvers reach OfficeDashboard (reception/admission) rather than Charge Nurse.
 const triage=scope==="workforce"&&allowed&&isTriageArea(workArea)&&!isPhysicianUser;
 const clerkOffice=scope==="workforce"&&allowed&&workArea==="M04"&&isClerkOrAdmission;
 const nurse=scope==="workforce"&&allowed&&!triage&&!clerkOffice&&isNursingArea(workArea)&&!(workArea==="M06"&&isPhysicianUser);
 const doctor=scope==="workforce"&&allowed&&!triage&&!nurse&&!clerkOffice&&(isDoctorHome(workArea)||(workArea==="M03"&&isPhysicianUser)||(workArea==="M06"&&isPhysicianUser));
 const effectiveOfficeArea=clerkOffice?"M01":workArea;
 const office=scope==="workforce"&&allowed&&!triage&&!nurse&&!doctor&&!!officeRoleFor(effectiveOfficeArea);
 const roleHome=triage?<TriageDashboard state={state} lang={lang} workArea={workArea}/>:nurse?<NurseDashboard state={state} lang={lang} workArea={workArea}/>:doctor?<DoctorDashboard state={state} lang={lang} workArea={workArea}/>:office?<OfficeDashboard state={state} workArea={effectiveOfficeArea} lang={lang}/>:null;
 const roleWork=useRoleDashboard(state,workArea,scope==="workforce"&&allowed&&!roleHome);
 const candidates=allowed?startingTasks.filter(task=>{
  const status=state.statuses[task.id.split("-")[0]];
  return (scope==="platform")===(task.group==="platform")&&screenById.has(task.id)&&
   (task.confirmedOnly?status==="available":isNavigableStatus(status));
 }):[];
 // Prefer confirmed starts; unconfirmed destinations remain in the workspace chooser.
 const hasConfirmed=screens.some(screen=>state.statuses[screen.id.split("-")[0]]==="available");
 const showPlatform=scope==="workforce"&&allowed&&catalog.groups.filter(group=>group.id==="platform").some(group=>group.modules.some(module=>!["M28","M31"].includes(module.id)&&state.statuses[module.id]==="available"));
 const confirmed=candidates.filter(task=>state.statuses[task.id.split("-")[0]]==="available");
 const suggested=hasConfirmed?confirmed:candidates.filter(task=>task.id!=="M28-S01"||candidates.length===1);
 // The originating work area can order existing links. Only server status determines eligibility.
 const preferredStart=scope==="workforce"?suggested.find(task=>task.id.split("-")[0]===workArea):undefined;
 const starts=preferredStart?[preferredStart,...suggested.filter(task=>task!==preferredStart)]:suggested;
 const patientStart=!preferredStart||["M01-S01","M04-S01","M05-S01"].includes(preferredStart.id);
 const showRegistry=state.statuses.M01==="available"||!hasConfirmed&&patientStart&&isNavigableStatus(state.statuses.M01);
 const showAnalytics=state.statuses.M28==="available";
 const showOverview=scope==="workforce"&&(showRegistry||showAnalytics);
 // Keep this a short starting point. Domain worklists remain the place to find records.
 // The generic "My work" home leads with the role's own quick actions; the general starting tasks then move under "More starting tasks".
 const myWorkHome=scope==="workforce"&&allowed&&!roleHome&&!roleWork.diagnostics;
 const actions=myWorkHome?roleActions(state.statuses,workArea,roleWork.loaded):[];
 const actionRoutes=new Set(actions.map(action=>action.target.startsWith("/")?action.target:screenById.get(action.target)?.route));
 const tasks=actions.length?[]:preferredStart&&!hasConfirmed?[preferredStart]:scope==="platform"?starts.slice(0,6):
  (["care","coordination","operations"] as const).flatMap(group=>starts.filter(task=>task.group===group).slice(0,2));
 const moreTasks=candidates.filter(candidate=>!tasks.some(task=>task.id===candidate.id)&&!actionRoutes.has(screenById.get(candidate.id)?.route));
 const groups=scope==="platform"?["platform"] as const:["care","coordination","operations"] as const;
 const shared=(id:string)=>catalog.shared.screens.find(screen=>screen.id===id)?.route;
 // A role with its own dashboard (or dedicated fallback role workbench) gets that view alone without stacking generic home lists beneath it.
 const hasFallbackWidget=!!workArea&&["M25","M26","M27","M28","M34","M37","programmes","M18","M30","M31","M32","M35","M36","M38"].includes(workArea);
 const dash=scope==="workforce"&&state.identityReady&&state.signedIn&&(!!roleHome||!!roleWork.diagnostics||hasFallbackWidget);
 // The generic role home follows the same page pattern as the role dashboards: "My work", then the work area the staff member came from.
 const myWork=scope==="workforce"&&allowed&&!dash&&!roleWork.diagnostics;
 const area=workArea?workAreas.get(workArea):undefined;
 const areaName=area&&isNavigableStatus(state.statuses[area.id])?area[lang]:workArea==="programmes"?t.programmes:undefined;
 return <div className={styles.workspace} lang={lang} data-shell-home={scope} data-dash={dash||undefined} data-my-work={myWork||undefined}>
  <header className={styles.heading}>
   <h1>{t.title}</h1>
   {myWork&&<h2 className={styles.pageTitle}>{t.myWork}</h2>}
   {myWork&&areaName&&<p className={styles.area}>{areaName}</p>}
  </header>
  {!state.identityReady?<section className={styles.refusal} role="status"><ShieldCheck aria-hidden="true"/><div><h2>{t.setup}</h2><p>{t.setupBody}</p></div></section>
   :!state.signedIn?<section className={styles.refusal}><ShieldCheck aria-hidden="true"/><div><h2>{t.signin}</h2><p>{t.signinBody}</p><a className={styles.signin} href="/login">{t.signInAction}<ArrowRight aria-hidden="true"/></a></div></section>
   :<>{scope==="workforce"&&(roleHome??<><RoleAlerts data={roleWork} lang={lang}/><FallbackRoleWidgets workArea={workArea} state={state} lang={lang}/></>)}
   {!dash&&<div className={styles.layout} data-overview={showOverview||undefined}>
    <section className={styles.tasks} aria-labelledby="workspace-tasks"><div className={styles.sectionHeading}><h2 id="workspace-tasks">{t.start}</h2>{tasks.length>0&&!confirmed.length&&<p className={styles.description}>{t.check}</p>}</div>
     {showPlatform&&<p className={styles.platformStart}><Link className={styles.signin} href="/platform" onClick={event=>startingTaskIntent(event,"/platform")}><Settings2 aria-hidden="true"/>{t.platformAction}<ArrowRight aria-hidden="true"/></Link></p>}
     {actions.length>0&&<div className={styles.quick} data-role-actions><section className={styles.taskGroup} aria-labelledby="workspace-role"><h3 id="workspace-role">{DASHBOARD_TEXT[lang].actions}</h3><ul className={styles.taskList}>{actions.map(action=><RoleActionLink key={action.target} action={action} lang={lang}/>)}</ul></section></div>}
     {actions.length>0?null:tasks.length===0?(showPlatform?null:<div className={styles.empty} role="status"><h3>{t.empty}</h3><p>{t.emptyBody}</p></div>):<div className={styles.quick}>{groups.map(group=>{
      const entries=tasks.filter(task=>task.group===group);if(!entries.length)return null;
      return <section key={group} className={styles.taskGroup} aria-labelledby={"workspace-"+group}><h3 id={"workspace-"+group}>{t[group]}</h3><ul className={styles.taskList}>{entries.map(task=><TaskLink key={task.id} task={task} lang={lang}/>)}</ul></section>;
     })}</div>}
     {moreTasks.length>0&&<details className={styles.moreStarts}>
      <summary>{t.moreStarts}</summary>
      {moreTasks.some(task=>state.statuses[task.id.split("-")[0]]==="check")&&<p className={styles.check}>{t.check}</p>}
      <ul className={styles.taskList}>{moreTasks.map(task=><TaskLink key={task.id} task={task} lang={lang}/>)}</ul>
     </details>}
     {scope==="workforce"&&!roleHome&&<RoleWorklists data={roleWork} lang={lang}/>}
    </section>
    {showOverview&&<WorkspaceOverview context={state} lang={lang} registry={showRegistry} analytics={showAnalytics}/>}
   </div>}
   <aside className={styles.aside} aria-label={t.support}>
    {scope==="workforce"&&allowed&&isNavigableStatus(state.statuses.M24)&&
     <WorkforceAttendance key={JSON.stringify([state.scopeKey,state.user,state.facility])} lang={lang}/>}
    {!dash&&<><section className={styles.support}>
     <h2>{t.support}</h2>
     {shared("G-S11")&&<Link href={shared("G-S11")!} onClick={event=>startingTaskIntent(event,shared("G-S11")!)}>{t.help}<ArrowRight aria-hidden="true"/></Link>}
     {shared("G-S06")&&<Link href={shared("G-S06")!} onClick={event=>startingTaskIntent(event,shared("G-S06")!)}>{t.preferences}<ArrowRight aria-hidden="true"/></Link>}
    </section>
    <section className={styles.privacy}>
     <ShieldCheck aria-hidden="true" strokeWidth={1.6}/>
     <h2>{t.privacy}</h2><p>{t.privacyBody}</p>
    </section></>}
   </aside></>}
 </div>;
}

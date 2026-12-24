/** Jobs of the drawn emergency workspace (10-emergency.html, /workforce/emergency) and what each one sees. Display only; the services decide what may
 * be read or done. */
import {Activity,BedDouble,Bell,ClipboardList,CircleHelp,DoorOpen,FileText,FolderOpen,HeartPulse,History,IdCard,LayoutDashboard,MessagesSquare,PackageOpen,Pill,Settings,Siren,UserPlus,Users,type LucideIcon} from "lucide-react";

/** The six jobs of the drawing (10-emergency.html, "choose a role"). The shell's role profile picks one; ?role= previews another. */
export type Role="clerk"|"triage"|"nurse"|"doctor"|"charge"|"director";
export const ROLES:Role[]=["clerk","triage","nurse","doctor","charge","director"];
export const ROLE_TITLE:Record<Role,[string,string]>={clerk:["Emergency reception","Accueil des urgences"],triage:["Triage nurse","Infirmier de tri"],nurse:["Emergency nurse","Infirmière des urgences"],doctor:["Emergency doctor","Médecin urgentiste"],charge:["Charge nurse","Infirmière-cheffe"],director:["Medical director","Directrice médicale"]};
/** role-nav profiles whose own sidebar already carries the drawn menu (so the page does not repeat it as tabs). */
export const SIDEBAR_PROFILES=new Set(["R04","R05"]);
const FROM_PROFILE:Record<string,Role>={R05:"triage",R04:"doctor",R06:"nurse",R07:"charge",R08:"clerk",R38:"director",R39:"director",
 // Every doctor and the medical director work here too: without their line they were given the charge nurse's page.
 R01:"doctor",R02:"doctor",R03:"doctor",R20:"doctor",R40:"director"};
export const roleOf=(profile:string|null|undefined,asked?:string|null):Role=>{
 if(asked&&(ROLES as string[]).includes(asked))return asked as Role;
 return (profile&&FROM_PROFILE[profile])||"charge";
};

export type View="home"|"arrival"|"patients"|"resus"|"obs"|"leaving"|"handover"|"mass"|"stock"|"reports"|"settings"|"notices"|"help";
export const VIEW_IDS:View[]=["home","arrival","patients","resus","obs","leaving","handover","mass","stock","reports","settings","notices","help"];
export const isView=(v:string|null):v is View=>!!v&&(VIEW_IDS as string[]).includes(v);
export const PAGE:Record<View,{icon:LucideIcon;en:string;fr:string}>={
 home:{icon:ClipboardList,en:"My work",fr:"Mon travail"},arrival:{icon:UserPlus,en:"New arrival",fr:"Nouvelle arrivée"},patients:{icon:Users,en:"Emergency patients",fr:"Patients des urgences"},
 resus:{icon:HeartPulse,en:"Resuscitation",fr:"Réanimation"},obs:{icon:BedDouble,en:"Observation beds",fr:"Lits d’observation"},leaving:{icon:DoorOpen,en:"Leaving the department",fr:"Sorties du service"},
 handover:{icon:MessagesSquare,en:"Shift handover",fr:"Relève"},mass:{icon:Siren,en:"Mass casualty",fr:"Afflux massif"},stock:{icon:PackageOpen,en:"Stock requests",fr:"Demandes de stock"},
 reports:{icon:Activity,en:"Reports and registers",fr:"Rapports et registres"},settings:{icon:Settings,en:"Emergency settings",fr:"Paramètres des urgences"},notices:{icon:Bell,en:"Notifications",fr:"Notifications"},help:{icon:CircleHelp,en:"Help",fr:"Aide"},
};
/** Each role's menu, in the drawn order. */
export const MENUS:Record<Role,View[]>={
 clerk:["home","arrival","patients","mass","notices","help"],
 triage:["home","arrival","patients","handover","mass","notices","help"],
 nurse:["home","patients","resus","obs","leaving","handover","mass","stock","notices","help"],
 doctor:["home","patients","resus","obs","leaving","handover","mass","notices","help"],
 charge:["home","arrival","patients","resus","obs","leaving","handover","mass","stock","reports","settings","notices","help"],
 director:["home","patients","leaving","mass","reports","settings","notices","help"],
};

export type CaseTab="summary"|"identity"|"triage"|"orders"|"resus"|"obs"|"outcome"|"documents"|"history";
export const CASE_TABS:{id:CaseTab;icon:LucideIcon;en:string;fr:string}[]=[
 {id:"summary",icon:LayoutDashboard,en:"Summary",fr:"Résumé"},{id:"identity",icon:IdCard,en:"Arrival and identity",fr:"Arrivée et identité"},{id:"triage",icon:ClipboardList,en:"Triage and vitals",fr:"Tri et constantes"},
 {id:"orders",icon:Pill,en:"Orders and treatment",fr:"Prescriptions et soins"},{id:"resus",icon:HeartPulse,en:"Resuscitation",fr:"Réanimation"},{id:"obs",icon:BedDouble,en:"Observation",fr:"Observation"},
 {id:"outcome",icon:DoorOpen,en:"Outcome and handover",fr:"Issue et relève"},{id:"documents",icon:FolderOpen,en:"Documents",fr:"Documents"},{id:"history",icon:History,en:"Timeline",fr:"Chronologie"},
];
export const isTab=(v:string|null):v is CaseTab=>CASE_TABS.some(t=>t.id===v);
/** Reception sees who and when, not the clinical record. */
export const tabsFor=(role:Role)=>CASE_TABS.filter(x=>role!=="clerk"||["summary","identity","documents"].includes(x.id));
export const FILE_ICON=FileText;

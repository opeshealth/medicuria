// Model of the drawn HR workspace (9-hr.html): roles, the eleven areas of the menu, who sees which list, and the words of a status.
import {COLLECTIONS,type Action,type Collection,type Field,type Pair,type Role,type Status,type Tone} from "./catalogue";

export type Lang="en"|"fr";
export const pick=(p:Pair,lang:Lang)=>p[lang==="fr"?1:0];
export const ROLES:Role[]=["officer","manager","head","self","payroll","health","director"];
export const ROLE_TITLE:Record<Role,Pair>={officer:["HR officer","Chargé des RH"],manager:["HR manager","Responsable RH"],head:["Department head","Chef de service"],self:["Staff self-service","Libre-service du personnel"],payroll:["Payroll officer","Gestionnaire de paie"],health:["Occupational health","Médecine du travail"],director:["Director","Directeur"]};

export const byKey=new Map<string,Collection>(COLLECTIONS.map(c=>[c.key,c]));
export const col=(key:string)=>byKey.get(key);
/** Owner decision 19 December 2026: HR sees everything on staff. The HR officer and HR manager see every drawn list, whatever the
 *  drawing's own "view" says (the drawing itself is not changed); the server still checks each read (staff_read, and the facility
 *  setting hr_occupational_health_visible_to_hr for occupational-health entries, every one audited). */
export const HR_SEES_ALL:ReadonlySet<Role>=new Set<Role>(["officer","manager"]);
/** Owner, 24 December 2026: there is no list that HR sees and the hospital director does not, except occupational health. */
const HEALTH_ONLY:ReadonlySet<string>=new Set(["medical","exposures","dosimetry"]);
export const listed=(c:Collection,role:Role)=>HR_SEES_ALL.has(role)||role==="director"&&!HEALTH_ONLY.has(c.key)||c.view.includes(role);

export type Area={id:string;icon:string;title:Pair;keys:string[]};
const A=(id:string,icon:string,en:string,fr:string,keys:string[]):Area=>({id,icon,title:[en,fr],keys});
const BASE:Area[]=[
 A("people","Users","Staff","Personnel",["assignments","profile","account-links","id-cards","documents","civil-changes","dependants","data-requests","externals","visitors","imports","sync-log"]),
 A("recruit","UserPlus","Recruitment","Recrutement",["units","positions","establishment","workforce-plan","job-descriptions","vacancies","adverts","applications","interviews","preemployment","offers","onboarding"]),
 A("contracts","FileBadge","Contracts and letters","Contrats et courriers",["contracts","renewals","probation","cnps-registration","licences","qualifications","permits","privileges","temporary-privileges","competencies","letters","reminders"]),
 A("time","CalendarClock","Time and rosters","Temps et plannings",["shifts","oncall","callbacks","attendance","attendance-imports","absences","overtime","shift-templates","cover","premiums","time-off","permissions"]),
 A("leave","Umbrella","Leave","Congés",["leave","leave-plan"]),
 A("pay","Banknote","Pay and benefits","Paie et avantages",["adjustments","accounts","advances","salary-scales","pay-periods","payment-issues","journals","annual-returns","claims","medical-cover","attachments","bonuses","missions","housing","transport","meals"]),
 A("develop","GraduationCap","Training and performance","Formation et évaluation",["training","training-plan","mandatory","bonds","appraisals","improvement-plans","promotions","transfers","secondments","acting"]),
 A("conduct","Gavel","Conduct and relations","Discipline et relations",["discipline","suspensions","grievances","protected-reports","delegate-meetings"]),
 A("health","HeartPulse","Health and safety","Santé et sécurité",["medical","accidents","exposures","safety","dosimetry","welfare"]),
 A("exit","DoorOpen","Exit","Départs",["exits","redundancy","retirement","deaths","clearances","exit-interviews","settlements","rehires","revocations","keys","assets"]),
 A("access","KeyRound","Access and requests","Accès et demandes",["access","stock","hr-rules","audit-reviews"])
];
const used=new Set(BASE.flatMap(a=>a.keys));
/** A list the drawing did not place goes to the last area, as the drawing does. */
export const AREAS:Area[]=BASE.map((a,i)=>i===BASE.length-1?{...a,keys:[...a.keys,...COLLECTIONS.map(c=>c.key).filter(k=>!used.has(k))]}:a);
export const areaOf=(key:string)=>AREAS.find(a=>a.keys.includes(key));
export const areaById=(id:string)=>AREAS.find(a=>a.id===id);

/** The menu of each role (INTEGRATION.md, "Roles and menus"): which areas it opens. */
const ALL_AREAS=AREAS.map(a=>a.id);
export const ROLE_AREAS:Record<Role,string[]>={
 officer:ALL_AREAS,manager:ALL_AREAS,head:ALL_AREAS,director:ALL_AREAS,
 self:ALL_AREAS.filter(a=>a!=="recruit"),
 payroll:ALL_AREAS.filter(a=>a!=="conduct"&&a!=="health"),
 health:["people","time","leave","health"]
};
export const areasOf=(role:Role)=>AREAS.filter(a=>ROLE_AREAS[role].includes(a.id));
export const listsOf=(a:Area,role:Role)=>a.keys.map(k=>byKey.get(k)).filter((c):c is Collection=>!!c&&listed(c,role));

/** A button the drawing links to a screen that already exists in the application (opened there, not rebuilt here). */
export type Extra={id:string;icon:string;title:Pair;roles:Role[];screen?:string;href?:string};
const STAFF_ALL:Role[]=["officer","manager","head","director","payroll","self"];
export const EXTRAS:Record<string,Extra[]>={
 people:[{id:"register",icon:"Users",title:["Staff register","Registre du personnel"],roles:[...STAFF_ALL,"health"],href:"/workforce/hr/staff"},{id:"directory",icon:"BookUser",title:["Directory","Annuaire"],roles:[...STAFF_ALL,"health"],screen:"M24-S01"}],
 time:[{id:"roster",icon:"CalendarClock",title:["Weekly roster","Planning de la semaine"],roles:[...STAFF_ALL,"health"],screen:"M24-S03"}],
 leave:[
  {id:"cal",icon:"CalendarRange",title:["Team calendar","Calendrier de l’équipe"],roles:["head","officer","manager","director"],screen:"M24-S04"},
  {id:"bal",icon:"ChartColumn",title:["Balances","Soldes"],roles:[...STAFF_ALL,"health"],screen:"M24-S04"},
  {id:"ltypes",icon:"List",title:["Leave types","Types de congé"],roles:["officer","manager"],screen:"M24-S04"},
  {id:"lholidays",icon:"CalendarDays",title:["Holidays","Jours fériés"],roles:["officer","manager","head"],screen:"M24-S04"},
  {id:"ladjust",icon:"SlidersHorizontal",title:["Adjustments","Ajustements"],roles:["officer","manager"],screen:"M24-S04"},
  {id:"lsettings",icon:"Settings",title:["Leave settings","Paramètres des congés"],roles:["officer","manager"],screen:"M24-S04"}],
 pay:[
  {id:"payroll",icon:"Calculator",title:["Payroll","Paie"],roles:["payroll","manager","director"],screen:"M24-S05"},
  {id:"payslips",icon:"Receipt",title:["My payslips","Mes bulletins"],roles:STAFF_ALL,href:"/workforce/my-profile"},
  {id:"rules",icon:"Settings",title:["Settings","Paramètres"],roles:["payroll","manager","director"],screen:"M24-S05"}],
 exit:[{id:"leaving",icon:"UserMinus",title:["People leaving","Départs du personnel"],roles:["officer","manager","director"],href:"/workforce/hr/list/leaving"}],
 access:[{id:"audit",icon:"History",title:["Audit trail","Journal d’audit"],roles:["manager","director","officer"],href:"/workforce/audit"},
  {id:"registrations",icon:"SearchCheck",title:["Professional registrations and privileges","Inscriptions professionnelles et privilèges"],roles:["manager","officer"],screen:"M33-S04"}]
};

export const TONE_CLASS:Record<Tone,"warn"|"rou"|"ok"|"urg">={w:"warn",i:"rou",g:"ok",r:"urg",n:"rou"};
export const statusOf=(c:Collection,k:string):Status=>c.statuses.find(s=>s.k===k)??{k,l:[k,k],tone:"n"};
/** Rows with the most urgent first (danger, warning, info, neutral, success), as the drawing sorts them. */
export const URGENCY:Record<Tone,number>={r:0,w:1,i:2,n:3,g:4};
/** What the service answered for the steps of one row: true when this person can take it now. A step it does not name follows the drawing. */
export type May=Record<string,boolean>;
/** What a person may do on a row: the action starts from the row's status, and the service allows it (who decides is the hospital's choice).
 *  Without an answer of the service the drawing's roles decide. */
export function offersFor(c:Collection,status:string,role:Role,own:boolean,may?:May):Action[]{
 return c.actions.filter(a=>a.from.includes(status)&&(a.own?own&&(may?.[a.k]??a.roles.includes(role)):may?.[a.k]??a.roles.includes(role)));
}
/** Lists this person can have work in: their own drawn steps, and for the HR manager the director's, which the hospital may give to HR. */
export const worksOn=(c:Collection,role:Role)=>c.actions.some(a=>(a.roles.includes(role)||role==="manager"&&(a.roles.includes("director")||c.key==="exposures"))&&(!a.own||role==="self")&&isWaitingAction(a));
export const SKIP_WAITING=new Set(["cancel","end","freeze","close","supersede","revise","thaw"]);
/** An action that moves work forward and is waiting for this person: a decision or a step, never a refusal or a closing. */
export const isWaitingAction=(a:Action)=>!a.danger&&!SKIP_WAITING.has(a.k);
/** Records that are simply in use (a shift template, a verified paper, a key a person holds). They can still be ended from their own page,
 *  but nobody has to do anything now, so they are not work in "Waiting for me" and "Take next" never opens them. */
const IN_USE:Record<string,readonly string[]>={"shift-templates":["ACTIVE"],documents:["VERIFIED"],permits:["VALID"],housing:["ALLOCATED"],secondments:["ACTIVE"],
 keys:["ISSUED"],assets:["ACKED"],"hr-rules":["APPROVED"],"id-cards":["REVOKED"],attendance:["APPROVED"],"salary-scales":["APPROVED"]};
/** A record that waits for this person: it is not simply in use, and a step that moves it forward is theirs to take. */
export const rowWaits=(c:Collection,r:{status:string;own?:boolean;may?:May},role:Role):boolean=>
 !IN_USE[c.key]?.includes(r.status)&&offersFor(c,r.status,role,role==="self"||!!r.own,r.may).some(isWaitingAction);

export const columnsOf=(c:Collection)=>c.fields.filter(f=>f.col&&f.k!=="staff").slice(0,3);
export const filtersOf=(c:Collection)=>c.fields.filter(f=>f.filter).slice(0,2);
export const hasStaff=(c:Collection)=>c.fields.some(f=>f.k==="staff");
/** Kinds of a debt as the pay register keeps them. The drawing has codes of its own for two of them; court orders and union dues are never created from its form. */
const DEBT_KINDS:Record<string,[string,string]>={ADVANCE:["Salary advance","Avance sur salaire"],COURT_ORDER:["Court attachment","Saisie sur salaire"],UNION_DUES:["Union dues","Cotisation syndicale"]};
export const fieldOpt=(f:Field,v:string,lang:Lang)=>{const o=f.opts?.find(x=>x[0]===v);return o?o[lang==="fr"?2:1]:f.k==="kind"&&DEBT_KINDS[v]?pick(DEBT_KINDS[v],lang):v;};
export const NOT_FORMS=new Set(["staff"]);
/** The leave types of the hospital as choices: the drawing's words where the hospital's code or name is one the drawing knows, else the code itself. */
export const leaveTypeChoices=(types:readonly {id:string;code:string}[],drawn:readonly (readonly string[])[],lang:Lang):[string,string][]=>types.map(x=>{
 const code=x.code.trim().toLowerCase(),o=drawn.find(d=>d[0].toLowerCase()===code||d[1].toLowerCase()===code);
 return [x.id,o?o[lang==="fr"?2:1]:x.code];});
/** The jobs a form offers: the hospital's position titles, once each; those of the chosen department when it has any. */
export function jobChoices(positions:readonly {title:string;departmentId:string}[],dept?:string):string[]{
 const here=positions.filter(p=>p.departmentId===dept);
 return [...new Set((here.length?here:positions).map(p=>p.title.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
}

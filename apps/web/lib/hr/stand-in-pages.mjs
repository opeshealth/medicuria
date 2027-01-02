// Where whoever stands in for the hospital director takes each decision they were given. A link opens a page and grants nothing: every service checks
// each step itself. The codes are those of services/identity/db/director_stand_in_v1.sql; tests/director_stand_in_pages.test.mjs keeps both in step.
export const STAND_IN_PATH="/workforce/stand-in";
const DIRECTOR="/workforce/analytics/director",APPROVALS=DIRECTOR+"?view=approvals",PANEL="/workforce/facility/facility-hierarchy?view=settings&section=approvals";
const QUALITY=DIRECTOR+"?view=quality";
/** One page or more for each decision, with the module it belongs to. A decision without a page here is shown on the stand-in's own page. */
export const STAND_IN_PAGES=Object.freeze({
 STAFF_CHANGES:[["M24","/workforce/hr/waiting","Staff changes that wait","Changements de personnel en attente"]],
 LEAVE:[["M24","/workforce/hr/waiting","Leave that waits","Congés en attente"]],
 RECRUITMENT:[["M24",APPROVALS,"Posts and offers that wait","Postes et offres en attente"]],
 PAYROLL:[["M24",APPROVALS,"Payroll that waits","Paie en attente"]],
 PURCHASES:[["M21",APPROVALS,"Purchase requests that wait","Demandes d’achat en attente"]],
 STOCK:[["M22",APPROVALS,"Stock decisions that wait","Décisions de stock en attente"]],
 PRICES_REFUNDS:[["M19","/workforce/billing/billing-account?tab=approvals","Prices, discounts and refunds that wait","Prix, remises et remboursements en attente"]],
 RELEASE_UNPAID:[],
 BUDGETS:[["",DIRECTOR+"?view=money","Budgets","Budgets"],["",DIRECTOR+"?view=account","Director’s account","Compte du directeur"]],
 COMPLAINTS:[["",QUALITY,"Complaints","Plaintes"],["",DIRECTOR+"?view=followup","Action follow-up","Suivi des actions"]],
 INCIDENTS:[["",QUALITY,"Incidents","Incidents"]],
 MEDICINES:[["M13",PANEL,"Pharmacy and medicine rules that wait","Règles de pharmacie et de médicaments en attente"]],
 CLINICAL_RULES:[["",PANEL,"Clinical rules that wait","Règles cliniques en attente"]],
 INSURANCE:[["M20","/workforce/insurance/payers-and-plans","Insurers","Assureurs"]],
 PROGRAMMES:[["","/workforce/programmes","Health programmes","Programmes de santé"]],
 REPORTS:[["M28",DIRECTOR+"?view=reports","Reports and statistics","Rapports et statistiques"]],
 HOSPITAL_RULES:[["",PANEL,"Changes of the hospital’s settings that wait","Changements des réglages de l’hôpital en attente"]],
 EMERGENCY:[["","/workforce/emergency?view=mass","Declare an emergency","Déclarer une urgence"]],
 EMERGENCY_ACCESS:[["","/workforce/access/emergency-access-review","Review of emergency access","Examen des accès d’urgence"]],
 SYSTEMS:[["M35","/workforce/integrations/quarantine-and-replay-review","Connections","Connexions"],["M39","/workforce/fleet/fleet-release-rollout","Software updates","Mises à jour"],
  ["M40","/workforce/reliability/recovery-plan-and-execution","Backups and recovery","Sauvegardes et reprise"]],
});
/** The running periods of this person, out of the answer of the sign-in service. */
export const runningFor=(page,person)=>!person||!Array.isArray(page?.items)?[]:page.items.filter(x=>x?.person_id===person&&x.state==="ACTIVE"&&Array.isArray(x.decisions));
export const decisionsOf=running=>[...new Set(running.flatMap(x=>x.decisions))];
/** Whether these decisions open that page of the director's workspace. Every other page of it stays the director's. */
export const mayOpenDirectorView=(decisions,view)=>!!view&&decisions.some(d=>(STAND_IN_PAGES[d]??[]).some(([,href])=>href===DIRECTOR+"?view="+view));
/** An earlier record covers only these: Human Resources kept staff changes and leave, operations the acting director account. */
const ACTING=["PURCHASES","STOCK","PRICES_REFUNDS","BUDGETS","COMPLAINTS"];
/**
 * The open earlier records that share a day and a decision with what is being named now. Both count, so two people could decide the same thing.
 * @param {{from:string,starts:string,ends:string,open:boolean,decisions?:string[]}[]} rows
 */
export const earlierOverlaps=(rows,from,to,picked)=>!from||!to||to<from?[]:rows.filter(x=>x.open&&(x.from==="HR"||x.from==="ACTING")&&x.starts.slice(0,10)<=to&&x.ends.slice(0,10)>=from
 &&(x.from==="ACTING"?ACTING:x.decisions??[]).some(d=>picked.includes(d)));

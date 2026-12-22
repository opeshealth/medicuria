/**
 * Where a person's drawn "My work" is. One place for the home page and its server route, so the landing address opens the drawn home at once
 * and both always agree. Chooses a page, grants nothing: every page still checks the session itself.
 */
import roleNav,{dashboardProfile} from "./role-nav.mjs";
import {ownHomeArea,profileHome} from "./role-profile.mjs";
import {screenPath} from "./workforce-routes.mjs";
import {roleForProfile,type RoleKey} from "../identity-and-access/admin-it/model.ts";

type Statuses=Record<string,string|undefined>;

/** Profiles whose "My work" is a drawn page of its own (9-hr, 10-emergency, 11-payroll, 19-health-programmes, 21-records-corrections). */
const OWN_HOME_PAGES:Record<string,string>={R04:"/workforce/emergency",R05:"/workforce/emergency",R31:"/workforce/hr/work",R31R:"/workforce/hr/work",R58:"/workforce/hr/work",R32:"/workforce/hr/payroll",R37:"/workforce/records?role=records",
 // Profiles added 18 December 2026 from drawings 9, 11 and 19 (occupational health, payroll roles, programme roles): their drawn homes are role-aware pages.
 R31OH:"/workforce/hr/work",R32A:"/workforce/hr/payroll",R32D:"/workforce/hr/payroll",R32H:"/workforce/hr/payroll",R32S:"/workforce/hr/payroll",R51:"/workforce/programmes",R52:"/workforce/programmes",R53:"/workforce/programmes",R54:"/workforce/programmes",R55:"/workforce/programmes",R55L:"/workforce/programmes",R51C:"/workforce/programmes",
 // The gate attendant works with visitors, not with the human resources desk (its area).
 R50:"/workforce/gate"};

/** Profiles whose drawn home (18-support-services-clinics) is shown on their own area's home; the value is the drawing's role. */
const CLINIC_HOMES:Record<string,string>={R30:"biomed",R02:"specialist",R38S:"stat",R38E:"stat"};
export const clinicHomeRole=(profile:string|null|undefined):string|null=>profile&&Object.hasOwn(CLINIC_HOMES,profile)?CLINIC_HOMES[profile]:null;

/** The designed profile a job is drawn as. A job whose drawn sidebar is another profile's ("@R37": the medical records officer) is that profile. */
export function drawnProfile(roleProfile:string|null|undefined):string|null{
 const alias=((roleNav as {drawn?:Record<string,unknown>}).drawn??{})[roleProfile??""];
 return typeof alias==="string"&&alias.startsWith("@")?alias.slice(1):dashboardProfile(roleProfile);
}

/** The job of drawing 15 (administration and IT) this person has; the director has a workspace of their own and is not one of them. */
export function adminItHomeRole(roleProfile:string|null|undefined):RoleKey|null{
 const role=[roleProfile,drawnProfile(roleProfile),dashboardProfile(roleProfile)].map(p=>roleForProfile(p)).find(Boolean)??null;
 return role==="director"?null:role;
}

/** Profiles whose own work is the records desk (drawing 21): the medical records officer and the appointment officer. */
const RECORDS_PROFILES=new Set(["R37","R09"]);
/** Profiles that have a drawn role on the human resources desk (lib/hr/people/routes.ts), besides those whose home it is. */
const HR_PROFILES=new Set(["R31","R31R","R31OH","R58","R32","R32A","R32D","R32H","R32S","R38","R38A","R38D"]);
/**
 * May this job open "My work" of the records desk or of human resources? Otherwise the page would draw another job's work. An unknown job is let
 * through, as everywhere: each list still asks its own service. For HR, a right of the HR service itself (not the person's own workday) opens it too.
 */
export function opensDesk(desk:"records"|"hr",roleProfile:string|null|undefined,statuses:Statuses|null|undefined):boolean{
 if(!roleProfile)return true;
 const mine=[roleProfile,drawnProfile(roleProfile),dashboardProfile(roleProfile)];
 if(mine.some(p=>!!p&&(desk==="records"?RECORDS_PROFILES:HR_PROFILES).has(p)))return true;
 return desk==="hr"&&statuses?.M24!=="role"&&statuses?.M24!=="off";
}

/** The address of the drawn home when it is a page of its own; null when /workforce draws the home itself or another area was asked for. */
export function ownHomePage(roleProfile:string|null|undefined,statuses:Statuses|null|undefined,askedArea?:string):string|null{
 if(!roleProfile)return null;
 const profile=drawnProfile(roleProfile),area=askedArea??ownHomeArea(roleProfile,statuses)??undefined;
 if(profile&&Object.hasOwn(OWN_HOME_PAGES,profile)&&(area===profileHome(roleProfile)||(profile==="R58"&&!area)))return OWN_HOME_PAGES[profile];
 return !askedArea&&adminItHomeRole(roleProfile)?screenPath("G-S04"):null;
}

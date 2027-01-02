/**
 * Which module a staff address belongs to. One list for the web server, which closes the pages of a switched-off module (proxy.ts), and for the
 * browser, which says so before a link is followed (components/app-shell/OffModuleLinks.tsx). No server code here: the browser loads this file.
 */
import catalog from "./catalog.json" with {type:"json"};

// The catalogue gives every staff area one module (/workforce/laboratory/... is M11).
const AREAS=new Map(catalog.groups.flatMap(g=>g.modules).flatMap(m=>[m.home,...m.screens.map(s=>s.route)].filter(r=>r?.startsWith("/workforce/")).map(r=>[r.split("/")[2],[[m.id]]])));
/**
 * Addresses the catalogue does not know, or that belong to another module than the rest of their area. Each has groups: the page is off when every
 * module of one group is off. No group: the page serves several departments or every person, and each of its parts says itself what it cannot read.
 */
const PAGES=new Map(Object.entries({
 programmes:[["PROGRAMMES"]],"programmes-team":[["PROGRAMMES"]],hr:[["M24"]],gate:[["M24"]],emergency:[["M03"]],wards:[["M04","M10"]],scheduling:[["M02"]],revenue:[["M19"]],
 content:[["M30"]],"access-admin":[["M33"]],"activity-log":[["M34"]],incidents:[["M40"]],"given-to-me":[["M40"]],"stand-in":[],"stock-requests":[["M22"]],
 // Accounts are decided in identity and access; a medicine is read by prescribing, the pharmacy and the medicine list, which is always on.
 "hr/accounts":[["M33"]],"prescriptions/medicines":[["M30"]],"laboratory/stock-requests":[["M11"],["M22"]],
 // The director's own workspace shows every department.
 "analytics/director":[],
 records:[["M01"]],"records/document-workbench":[["M31"]],"records/signature-and-amendment":[["M31"]],"records/document-archive-and-print":[["M31"]],
 "records/allergy-status-correction":[["M07"]],"records/medication-reassessment":[["M08"]],"records/observations-to-verify":[["M06"]],"records/observation-correction":[["M06"]],
 "records/administration-correction":[["M09"]],"records/stock-transfer-between-stores":[["M22"]],"records/return-to-store-or-supplier":[["M22"]],
 "support-clinics":[["M17","M23","M26","M28"]],
 ...Object.fromEntries(["indicators","report-schedules","hospital-operations","clinical-analytics","financial-analytics","report-catalogue","report-exports","reporting-areas","data-needing-attention","prepare-and-submit-reports","report-archive","report-forms"].map(x=>["support-clinics/"+x,[["M28"]]])),
 clinical:[],operations:[],workspace:[],management:[],"my-profile":[],"hospital-areas":[],registers:[],"former-records":[],"print-lists":[],printables:[],
}));
/** The support pages are shared by five jobs; the address says for which one it is open. */
const SUPPORT_ROLES=new Map([["diet","M26"],["kitchen","M26"],["biomed","M23"],["specialist","M17"],["stat","M28"]]);
/** The groups of modules behind a staff address; null when nobody has said what it belongs to (a test then fails). */
export function modulesOfPage(pathname,search){
 const [,scope,...rest]=String(pathname).replace(/\/+$/,"").split("/");
 if(scope!=="workforce"||!rest.length)return [];
 // The older addresses with a code in them: /workforce/clinical/M28-S26, /workforce/operations/M22/...
 const coded=/^(?:clinical|operations)$/.test(rest[0])?/^(M[0-9]{2})(?:-|$)/.exec(rest[1]??""):null;
 if(coded)return [[coded[1]]];
 if(rest[0]==="support-clinics"){const own=SUPPORT_ROLES.get(new URLSearchParams(search).get("role")??"");if(own)return [[own]];}
 for(let n=rest.length;n>0;n--){const groups=PAGES.get(rest.slice(0,n).join("/"));if(groups)return groups;}
 return AREAS.get(rest[0])??null;
}
/** The switched-off module that closes a staff address, or null. Sign-in, the home page and the patient portal belong to none. */
export function switchedOffModule(pathname,off,search){
 return off.length?modulesOfPage(pathname,search)?.find(group=>group.every(id=>off.includes(id)))?.[0]??null:null;
}
/** The switched-off modules, read from the statuses the shell holds. */
export const offIn=statuses=>Object.keys(statuses??{}).filter(id=>statuses[id]==="off"&&/^(M[0-9]{2}|programmes)$/.test(id)).map(id=>id==="programmes"?"PROGRAMMES":id);

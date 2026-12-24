/** Addresses of the screens of drawing 18. Plain words, grouped by the work area that already has a page directory. */
import {SPEC_18} from "./spec-18";
const N="/workforce/nutrition/",M="/workforce/maintenance/",S="/workforce/specialties",C="/workforce/support-clinics/";
export const ROUTES_18:Record<string,string>={
 home:C.slice(0,-1),reports:C+"reports",notices:C+"notifications",help:C+"help",settings:C+"settings",
 patients:N+"patients-and-diets",orders:N+"diet-orders",production:N+"meal-production",delivery:N+"meal-delivery",subst:N+"meal-substitutions",kincident:N+"kitchen-incidents",
 assets:M+"equipment-register",commissioning:M+"commissioning",work:M+"work-orders",execution:M+"maintenance-records",returns:M+"return-to-service",
 obg:S+"/obstetrics-and-gynaecology",ped:S+"/paediatrics-and-neonatology",car:S+"/cardiology",den:S+"/dentistry",der:S+"/dermatology",end:S+"/chronic-disease-and-endocrinology",onc:S+"/oncology",reh:S+"/rehabilitation",
 indicators:C+"indicators",schedules:C+"report-schedules",operations:C+"hospital-operations",clinical:C+"clinical-analytics",financial:C+"financial-analytics",
 catalogue:C+"report-catalogue",history:C+"report-exports",areas:C+"reporting-areas",quality:C+"data-needing-attention",submissions:C+"prepare-and-submit-reports",
 archive:C+"report-archive",reportforms:C+"report-forms",
};
/** Whose rights the steps of a screen need: diets and kitchen, equipment, or the specialty clinics. The other screens have rights of their own. */
export const looksOf_18=(id:string)=>{const path=ROUTES_18[id]??"";return path.startsWith(N)?"M26":path.startsWith(M)?"M23":path.startsWith(S)?"M17":null;};
/** The last segment of an address to the screen id. */
export const SLUGS_18:Record<string,string>=Object.fromEntries(Object.entries(ROUTES_18).map(([id,path])=>[path.slice(path.lastIndexOf("/")+1),id]));
SLUGS_18["support-clinics"]="home";
SLUGS_18["notifications"]="notices";
/** The menu of each role of the drawing, in order, with its address: what the sidebar of that role lists. */
export const MENUS_18=SPEC_18.people.map(p=>({role:p.id,en:p.en,fr:p.fr,items:["home",...p.menu,"reports",...(SPEC_18.setters.includes(p.id)?["settings"]:[]),"notices","help"].map(id=>({id,href:ROUTES_18[id]}))}));export const inGroup_18=(prefix:string,slug:string)=>{const id=SLUGS_18[slug],dir=prefix.endsWith("/")?prefix:prefix+"/";return !!id&&(ROUTES_18[id]??"").startsWith(dir)&&(ROUTES_18[id]??"").endsWith("/"+slug);};

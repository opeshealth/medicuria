/**
 * Plain-word addresses of the drawn ward and maternity pages under /workforce/wards that no M04 screen id covers (14-wards-maternity.html).
 * The sidebar items open them as addresses with ?view=; the page follows its address.
 */
export const WARD_ROUTES={
 maternity:"/workforce/wards/maternity",
 views:"/workforce/wards/views",
} as const;
export type MaternityView="anc"|"labour"|"births"|"newborn";
export const MATERNITY_VIEWS:MaternityView[]=["anc","labour","births","newborn"];
export type WardView="home"|"patients"|"handover"|"orders"|"registers"|"newborn"|"record"|"transfers"|"discharges"|"settings"|"stock";
export const WARD_VIEWS:WardView[]=["home","patients","handover","orders","registers","newborn","record","transfers","discharges","settings","stock"];
export const wardViewPath=(v:WardView)=>WARD_ROUTES.views+"/"+v;

/** Kept here, outside the client component, so the server page /workforce/wards/views/home can call it (a server component cannot call a function exported by a "use client" module). */
export type WardRole="nurse"|"manager"|"doctor"|"midwife"|"clerk";
/** Role menu profile (role-nav.json) to the drawn ward role. */
export function wardRoleFor(profile:string|null|undefined,fallback:WardRole="nurse"):WardRole{
 switch(profile){
  case "R06": return "nurse";
  case "R07": return "manager";
  case "R03": return "doctor";
  case "R57": return "midwife";
  case "R10": return "clerk";
  default: return fallback;
 }
}

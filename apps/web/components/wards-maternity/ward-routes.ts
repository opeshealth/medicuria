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
export type WardView="home"|"handover"|"orders"|"registers"|"newborn"|"record"|"transfers"|"discharges"|"settings"|"stock";
export const WARD_VIEWS:WardView[]=["home","handover","orders","registers","newborn","record","transfers","discharges","settings","stock"];
export const wardViewPath=(v:WardView)=>WARD_ROUTES.views+"/"+v;

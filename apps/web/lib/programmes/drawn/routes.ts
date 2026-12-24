/**
 * Where each drawn page of 19-health-programmes lives, who sees it, and how the pages that existed before the drawing map onto it.
 * Plain-word staff URLs under /workforce/programmes/<area>/<page>; a record is /<area>/<page>/<record>. The menus are the drawing's own
 * (docs/drawings/19-health-programmes.html, people[].menu); they only choose what a person is offered: every read and write is still decided by the service.
 */
import {SPEC,type Screen} from "./spec.generated.ts";

export type Area="malaria"|"surveillance"|"universal-health-coverage"|"health-financing"|"exchange";
export type RoleId="clinician"|"surv"|"community"|"coverage"|"finance"|"lead"|"director";
export const ROLE_IDS:RoleId[]=["clinician","surv","community","coverage","finance","lead","director"];

const PLACE:Record<string,[Area,string]>={
 mover:["malaria","malaria-overview"],fever:["malaria","fever-screening"],mtest:["malaria","malaria-test"],mcase:["malaria","malaria-cases"],classify:["malaria","case-classification"],
 plan:["malaria","treatment-plan"],severe:["malaria","severe-admission"],outcome:["malaria","outcome-follow-up"],pregnancy:["malaria","pregnancy-prevention"],vaccine:["malaria","malaria-vaccine"],
 delivery:["malaria","community-interventions"],commodity:["malaria","test-medicine-stock"],mreport:["malaria","facility-malaria-report"],
 sdash:["surveillance","disease-surveillance"],signals:["surveillance","case-signals"],notify:["surveillance","notifiable-case"],caselist:["surveillance","case-list"],
 labreview:["surveillance","notifiable-lab-results"],community:["surveillance","community-events"],events:["surveillance","community-visits"],investig:["surveillance","investigation"],
 contacts:["surveillance","contacts-exposure"],outcomes:["surveillance","outcome-referral-link"],idsr:["surveillance","weekly-reporting"],feedback:["surveillance","district-feedback"],
 dash:["universal-health-coverage","coverage-dashboard"],lookup:["universal-health-coverage","health-id-lookup"],enrol:["universal-health-coverage","assisted-enrolment"],
 check:["universal-health-coverage","coverage-on-date"],estimate:["universal-health-coverage","benefit-estimate"],reserve:["universal-health-coverage","pre-authorisation"],
 checkin:["universal-health-coverage","check-in-exceptions"],consume:["universal-health-coverage","services-used"],support:["universal-health-coverage","waiver-support"],
 renew:["universal-health-coverage","membership-renewal"],complaint:["universal-health-coverage","complaints-appeals"],access:["universal-health-coverage","use-access-report"],
 payer:["health-financing","payer-revenue"],receivables:["health-financing","receivables-ageing"],remit:["health-financing","remittance-matching"],credit:["health-financing","credit-notes"],
 claims2:["health-financing","charges-claims"],tariffs:["health-financing","cover-tariffs"],costs:["health-financing","cost-centres-costing"],expend:["health-financing","financing-spending"],
 connect:["exchange","national-connection"],policy:["exchange","data-sharing"],maps:["exchange","code-mappings"],outbox:["exchange","outgoing-messages"],errors:["exchange","exchange-errors"],
 decisions:["exchange","national-feedback"],recon:["exchange","exchange-reconciliation"],linkage:["exchange","patient-linkage"]};
/** Whose rights the steps of a page need (module-status.mjs, ACTS). Cover tariffs are kept by finance. */
export function looksOf(id:string):"programmes.surveillance"|"programmes.coverage"|"programmes.finance"|"programmes.exchange"|"programmes.feedback"|null{
 if(id==="decisions")return "programmes.feedback";
 switch(PLACE[id]?.[0]){
  case "malaria":case "surveillance":return "programmes.surveillance";
  case "universal-health-coverage":return "programmes.coverage";
  case "health-financing":return "programmes.finance";
  case "exchange":return "programmes.exchange";
  default:return null;
 }
}
/** The shared pages every role has: not registers. */
export const COMMON=["home","reports","settings","notices","help"] as const;
export type CommonId=(typeof COMMON)[number];
export const COMMON_SLUG:Record<CommonId,string>={home:"",reports:"reports",settings:"settings",notices:"notifications",help:"help"};

export const BASE="/workforce/programmes";
export const screenIds=()=>Object.keys(SPEC.screens);
export const placeOf=(id:string)=>PLACE[id]??null;
export function hrefOf(id:string,record?:string|null):string{
 if(id==="home")return BASE;
 if((COMMON as readonly string[]).includes(id))return BASE+"/"+COMMON_SLUG[id as CommonId];
 const p=PLACE[id];if(!p)return BASE;
 return BASE+"/"+p[0]+"/"+p[1]+(record?"/"+encodeURIComponent(record):"");
}
export function screenAt(area:string,slug:string):Screen|null{
 const id=Object.keys(PLACE).find(k=>PLACE[k][0]===area&&PLACE[k][1]===slug);
 return id?SPEC.screens[id]:null;
}

/** The pages that existed before the drawing, and the drawn page that now answers at the same address. A page with no drawn equal keeps its own workspace. */
export const OLD_TO_DRAWN:Record<Area,Record<string,string>>={
 exchange:{connection:"connect",policy:"policy",mapping:"maps",outbox:"outbox",exceptions:"errors",inbox:"decisions",reconciliation:"recon",identity:"linkage"},
 surveillance:{signals:"signals",notification:"notify","line-list":"caselist","zero-report":"idsr"},
 malaria:{dashboard:"mover",screening:"fever",orders:"mtest",results:"mtest",cases:"mcase","case-review":"classify",care:"plan",admission:"severe",outcomes:"outcome",
  maternal:"pregnancy",vaccination:"vaccine",campaigns:"delivery",stock:"commodity",report:"mreport"},
 "universal-health-coverage":{dashboard:"dash","beneficiary-search":"lookup",enrolment:"enrol",eligibility:"check",benefits:"estimate",preauthorization:"reserve","care-access":"checkin",
  consumption:"consume",subsidy:"support",contributions:"renew",grievances:"complaint",reports:"access"},
 "health-financing":{dashboard:"payer","charge-capture":"claims2",invoice:"claims2",claims:"claims2",receivables:"receivables",remittance:"remit",refunds:"credit","cost-centres":"costs",report:"expend"}};
export const AREAS=Object.keys(OLD_TO_DRAWN) as Area[];
export const isArea=(x:string):x is Area=>(AREAS as string[]).includes(x);

/** What a page answering at (area, slug) is: a drawn register, an old page that the drawing replaced, or an old page with no drawn equal. */
export function resolvePage(area:string,slug:string):{kind:"drawn";screen:Screen}|{kind:"replaced";screen:Screen;oldSlug:string}|{kind:"old"}|{kind:"none"}{
 if(!isArea(area))return {kind:"none"};
 const own=screenAt(area,slug);if(own)return {kind:"drawn",screen:own};
 const id=OLD_TO_DRAWN[area][slug];if(id)return {kind:"replaced",screen:SPEC.screens[id],oldSlug:slug};
 return {kind:"old"};
}

/** The drawn role of a shell role profile (role-nav.json R51 to R55). A person whose profile is not one of the five is shown the programme lead's menu and the services decide. */
const PROFILE_ROLE:Record<string,RoleId>={R51:"surv",R52:"clinician",R53:"coverage",R54:"finance",R55:"director",R55L:"lead",R51C:"community",
 // Owner decision 18 December 2026: the Doctor and Specialist doctor jobs have drawing 19's clinician access (grant programmesclinician in job-accounts.catalog).
 "JOB-DOCTOR":"clinician","JOB-DOCTOR-2":"clinician","JOB-SPECIALISTDOCTOR":"clinician","JOB-SPECIALISTDOCTOR-2":"clinician"};
export function roleOfProfile(profile:string|null|undefined):{role:RoleId;known:boolean}{
 const r=profile?PROFILE_ROLE[profile]:undefined;
 return r?{role:r,known:true}:{role:"lead",known:false};
}
/** Cover tariffs are drawn for finance, coverage and director (added 17 December 2026). */
const EXTRA:Partial<Record<RoleId,string[]>>={coverage:["tariffs"]};
export function menuOf(role:RoleId):string[]{
 const p=SPEC.people.find(x=>x.id===role);
 const reg=[...(p?.menu??[]),...(EXTRA[role]??[])].filter(id=>SPEC.screens[id]);
 return [...new Set(reg)];
}
export const canSetUp=(role:RoleId)=>SPEC.setters.includes(role);
export function canOpen(role:RoleId,id:string){return menuOf(role).includes(id);}
export const roleLabel=(role:RoleId,lang:"en"|"fr")=>{const p=SPEC.people.find(x=>x.id===role);return p?(lang==="fr"?p.fr:p.en):role;};

/** The earlier page of an area that this drawn page replaced, opened with ?view=detailed (its own workspace, with every action the service offers). */
export function detailedFor(area:Area,id:string):string|null{
 const old=Object.entries(OLD_TO_DRAWN[area]).find(([,d])=>d===id);
 return old?BASE+"/"+area+"/"+old[0]+"?view=detailed":null;
}
/** Every address of an area that answers: the drawn pages and the earlier pages (for generateStaticParams). */
export function slugsOf(area:Area):string[]{
 const drawn=Object.values(PLACE).filter(p=>p[0]===area).map(p=>p[1]);
 return [...drawn,...Object.keys(OLD_TO_DRAWN[area])];
}

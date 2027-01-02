// Hospital statistician: which service answers for which statistics area, and the twelve reporting areas of the specification.
// Pure data and lookups, no browser or framework imports (tests/statistics_data_layer.test.mjs).
// Every upstream path and every origin variable is in THIS table and nowhere else.

/**
 * @typedef {"clinical"|"operations"|"pharmacy"|"scheduling"|"referrals"|"programmes"|"specialty"|"hr"} StatService
 * @typedef {"outpatient"|"triage"|"inpatient"|"mortality"|"maternity"|"laboratory"|"imaging"|"quality"|"surgery"|"blood"|"finance"|"pharmacy"|"appointments"|"referrals"|"programmes"|"specialty"|"staff"} StatArea
 * @typedef {{id:string,en:string,fr:string,areas:StatArea[]}} ReportingArea
 */

/**
 * One row per service: the base path of its statistics endpoint and the environment variable holding its API origin
 * (the same variables the other browser proxies of these services read).
 * @type {Readonly<Record<StatService,{base:string,originEnv:string}>>}
 */
export const STAT_SERVICES=Object.freeze({
 clinical:{base:"/api/v1/clinical/statistics/",originEnv:"MEDICURIA_CLINICAL_API_ORIGIN"},
 operations:{base:"/api/v1/operations/statistics/",originEnv:"MEDICURIA_OPS_API_ORIGIN"},
 pharmacy:{base:"/api/v1/pharmacy/statistics/",originEnv:"MEDICURIA_PHARMACY_API_ORIGIN"},
 scheduling:{base:"/api/v1/scheduling/statistics/",originEnv:"MEDICURIA_SCHEDULING_API_ORIGIN"},
 referrals:{base:"/api/v1/referrals/statistics/",originEnv:"MEDICURIA_REFERRAL_API_ORIGIN"},
 programmes:{base:"/api/v1/programmes/statistics/",originEnv:"MEDICURIA_PROGRAMMES_API_ORIGIN"},
 specialty:{base:"/api/v1/specialty/statistics/",originEnv:"MEDICURIA_SPECIALTY_API_ORIGIN"},
 hr:{base:"/api/v1/hr/statistics/",originEnv:"MEDICURIA_HR_API_ORIGIN"}
});

/** Endpoint area -> owning service. @type {Readonly<Record<StatArea,StatService>>} */
export const ENDPOINT_AREAS=Object.freeze({
 outpatient:"clinical",triage:"clinical",inpatient:"clinical",mortality:"clinical",maternity:"clinical",laboratory:"clinical",imaging:"clinical",quality:"clinical",
 surgery:"operations",blood:"operations",finance:"operations",
 pharmacy:"pharmacy",appointments:"scheduling",referrals:"referrals",programmes:"programmes",specialty:"specialty",staff:"hr"
});

/** The twelve reporting areas, in the order of the specification. @type {ReadonlyArray<ReportingArea>} */
export const REPORTING_AREAS=Object.freeze([
 {id:"attendance_outpatient_consultations",en:"Attendance and outpatient consultations",fr:"Fréquentation et consultations externes",areas:["outpatient","appointments"]},
 {id:"triage_emergency",en:"Triage and emergency",fr:"Triage et urgences",areas:["triage"]},
 {id:"inpatient_census_bed_use",en:"Inpatient census and bed use",fr:"Mouvement des malades hospitalisés et occupation des lits",areas:["inpatient"]},
 {id:"morbidity_mortality",en:"Morbidity and mortality",fr:"Morbidité et mortalité",areas:["mortality"]},
 {id:"maternity_newborn_child_health",en:"Maternity, newborn and child health",fr:"Santé maternelle, néonatale et infantile",areas:["maternity","specialty"]},
 {id:"laboratory",en:"Laboratory",fr:"Laboratoire",areas:["laboratory"]},
 {id:"imaging_ultrasound",en:"Imaging and ultrasound",fr:"Imagerie et échographie",areas:["imaging"]},
 {id:"pharmacy_tracer_medicines",en:"Pharmacy and tracer medicines",fr:"Pharmacie et médicaments traceurs",areas:["pharmacy"]},
 {id:"surgery_procedures_blood",en:"Surgery, procedures and blood services",fr:"Chirurgie, actes et transfusion sanguine",areas:["surgery","blood"]},
 {id:"referrals_counter_referrals",en:"Referrals and counter-referrals",fr:"Références et contre-références",areas:["referrals"]},
 {id:"public_health_programmes",en:"Public-health programmes",fr:"Programmes de santé publique",areas:["programmes"]},
 {id:"management_finance_coverage",en:"Management, finance and coverage",fr:"Gestion, finances et couverture",areas:["finance","staff"]}
].map(a=>Object.freeze({...a,areas:Object.freeze(a.areas)})));

/** @param {unknown} area @returns {area is StatArea} */
export function isArea(area){return typeof area==="string"&&Object.hasOwn(ENDPOINT_AREAS,area);}
/** @param {unknown} area @returns {StatService|null} */
export function areaService(area){return isArea(area)?ENDPOINT_AREAS[area]:null;}
/** The upstream path of an area, or null for anything that is not registered. @param {unknown} area @returns {string|null} */
export function upstreamPath(area){const s=areaService(area);return s?STAT_SERVICES[s].base+area:null;}
/** The environment variable naming the origin of the service that owns an area. @param {unknown} area @returns {string|null} */
export function areaOriginEnv(area){const s=areaService(area);return s?STAT_SERVICES[s].originEnv:null;}
/** @param {unknown} id @returns {ReportingArea|null} */
export function reportingArea(id){return REPORTING_AREAS.find(a=>a.id===id)??null;}
/** @param {ReportingArea} area @param {string} lang */
export function reportingAreaName(area,lang){return lang==="fr"?area.fr:area.en;}

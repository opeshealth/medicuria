// Hospital areas (M29): the hospital's own duty room, outpatients, inpatient wards, emergency, theatre, maternity and others.
// Pure data and checks, no browser or framework imports (tests/hospital_areas.test.mjs). The AREAS are administrator data read from
// the operations service; only the vocabulary of KINDS is fixed here, and it must match HospitalAreas.KINDS in operations-core.

/** @typedef {"DUTY_ROOM"|"OPD"|"IPD"|"EMERGENCY"|"THEATRE"|"MATERNITY"|"PAEDIATRICS"|"INTENSIVE_CARE"|"LABORATORY"|"IMAGING"|"PHARMACY"|"OTHER"} AreaKind */
/** @typedef {{code:string,kind:AreaKind,nameEn:string,nameFr:string,active:boolean,wardIds:string[],pointIds:string[],departmentIds:string[]}} Area */

/** Kind, EN and FR label, in the order areas are listed. */
export const KINDS=Object.freeze([
 {kind:"DUTY_ROOM",en:"Duty room",fr:"Salle de garde"},
 {kind:"OPD",en:"Outpatients (OPD)",fr:"Consultations externes"},
 {kind:"IPD",en:"Inpatients (IPD)",fr:"Hospitalisation"},
 {kind:"EMERGENCY",en:"Emergency",fr:"Urgences"},
 {kind:"THEATRE",en:"Operating theatre",fr:"Bloc opératoire"},
 {kind:"MATERNITY",en:"Maternity",fr:"Maternité"},
 {kind:"PAEDIATRICS",en:"Paediatrics",fr:"Pédiatrie"},
 {kind:"INTENSIVE_CARE",en:"Intensive care",fr:"Soins intensifs"},
 {kind:"LABORATORY",en:"Laboratory",fr:"Laboratoire"},
 {kind:"IMAGING",en:"Imaging",fr:"Imagerie"},
 {kind:"PHARMACY",en:"Pharmacy",fr:"Pharmacie"},
 {kind:"OTHER",en:"Other area",fr:"Autre service"}
].map(k=>Object.freeze(k)));
const KIND_SET=new Set(KINDS.map(k=>k.kind));
export const MAX_AREAS=30,MAX_LINKS_PER_AREA=8,MAX_LINKS_TOTAL=160;
const CODE=/^[A-Z][A-Z0-9_]{1,31}$/;
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LINKS=/** @type {const} */(["wardIds","pointIds","departmentIds"]);

/** @param {unknown} kind @returns {kind is AreaKind} */
export function isKind(kind){return typeof kind==="string"&&KIND_SET.has(kind);}
/** @param {string} kind @param {"en"|"fr"} lang */
export function kindLabel(kind,lang){const k=KINDS.find(x=>x.kind===kind);return k?(lang==="fr"?k.fr:k.en):(lang==="fr"?"Autre service":"Other area");}
/** @param {Area} area @param {"en"|"fr"} lang */
export function areaName(area,lang){return lang==="fr"?area.nameFr:area.nameEn;}
/** The address part of an area: its code in lower case with hyphens (OPD_MAIN -> opd-main). */
export function slugOf(code){return String(code).toLowerCase().replaceAll("_","-");}
/** The code an address part names, or null for anything that cannot be a code. */
export function codeFromSlug(slug){
 const code=String(slug??"").toUpperCase().replaceAll("-","_");
 return CODE.test(code)?code:null;
}
export function areaHref(code){return "/workforce/hospital-areas/"+slugOf(code);}

const ids=v=>Array.isArray(v)&&v.every(x=>typeof x==="string"&&UUID.test(x))?[...v]:null;
/**
 * One area of a service answer, or null when it is not the agreed shape. A malformed answer is a failed read, never an empty list.
 * @param {unknown} v @returns {Area|null}
 */
export function readArea(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const a=/** @type {Record<string,unknown>} */(v);
 if(typeof a.code!=="string"||!CODE.test(a.code)||!isKind(a.kind)||typeof a.nameEn!=="string"||typeof a.nameFr!=="string"||typeof a.active!=="boolean")return null;
 const wardIds=ids(a.wardIds),pointIds=ids(a.pointIds),departmentIds=ids(a.departmentIds);
 if(!wardIds||!pointIds||!departmentIds)return null;
 return {code:a.code,kind:a.kind,nameEn:a.nameEn,nameFr:a.nameFr,active:a.active,wardIds,pointIds,departmentIds};
}
/** @param {unknown} v @returns {{configured:boolean,areas:Area[]}|null} */
export function readDisplay(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const d=/** @type {Record<string,unknown>} */(v);
 if(typeof d.configured!=="boolean"||!Array.isArray(d.areas))return null;
 const areas=d.areas.map(readArea);
 return areas.every(Boolean)?{configured:d.configured,areas:/** @type {Area[]} */(areas)}:null;
}
/** @param {unknown} v @returns {{version:number,areas:Area[],canEdit:boolean}|null} */
export function readSettings(v){
 if(!v||typeof v!=="object"||Array.isArray(v))return null;
 const d=/** @type {Record<string,unknown>} */(v);
 if(typeof d.version!=="number"||!Number.isInteger(d.version)||d.version<0||typeof d.canEdit!=="boolean"||!Array.isArray(d.areas))return null;
 const areas=d.areas.map(readArea);
 return areas.every(Boolean)?{version:d.version,canEdit:d.canEdit,areas:/** @type {Area[]} */(areas)}:null;
}

const badName=v=>{const s=String(v??"").trim();return s.length<1||s.length>80||/[<>\u0000-\u001f\u007f]/.test(s);};
/**
 * The first problem of a list about to be saved, or null. The same limits as the service, which checks again.
 * @param {Area[]} areas @returns {{index:number,field:"code"|"kind"|"nameEn"|"nameFr"|"links"|"count"}|null}
 */
export function firstProblem(areas){
 if(areas.length>MAX_AREAS)return {index:MAX_AREAS,field:"count"};
 const seen=new Set();let links=0;
 for(let i=0;i<areas.length;i++){
  const a=areas[i];
  if(!CODE.test(a.code)||seen.has(a.code))return {index:i,field:"code"};
  seen.add(a.code);
  if(!isKind(a.kind))return {index:i,field:"kind"};
  if(badName(a.nameEn))return {index:i,field:"nameEn"};
  if(badName(a.nameFr))return {index:i,field:"nameFr"};
  for(const k of LINKS){
   const v=a[k];
   if(v.length>MAX_LINKS_PER_AREA||new Set(v).size!==v.length||!v.every(x=>UUID.test(x)))return {index:i,field:"links"};
   links+=v.length;
  }
 }
 return links>MAX_LINKS_TOTAL?{index:areas.length-1,field:"links"}:null;
}
/** A code proposed from a name: upper case letters, digits and underscores, starting with a letter; "" when the name has none. */
export function codeFromName(name){
 const c=String(name??"").normalize("NFD").replace(/[̀-ͯ]/g,"").toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^[^A-Z]+/,"").replace(/_+$/,"").slice(0,32);
 return CODE.test(c)?c:"";
}
/** Areas in the order of KINDS, then by name in the given language. @param {Area[]} areas @param {"en"|"fr"} lang */
export function sortAreas(areas,lang){
 const order=new Map(KINDS.map((k,i)=>[k.kind,i]));
 return [...areas].sort((a,b)=>(order.get(a.kind)??99)-(order.get(b.kind)??99)||areaName(a,lang).localeCompare(areaName(b,lang),lang));
}
/**
 * Whether an area is the signed-in person's own: it names a consultation point the person is assigned to, or a ward of one of the
 * person's current nurse shift assignments. @param {Area} area @param {{pointIds:Iterable<string>,wardIds:Iterable<string>}} mine
 */
export function isMine(area,mine){
 const p=new Set(mine.pointIds),w=new Set(mine.wardIds);
 return area.pointIds.some(x=>p.has(x))||area.wardIds.some(x=>w.has(x));
}

/**
 * Who is on shift at `now` from published HR rosters: shifts with a person (vacancies are left out) whose start is not after `now`
 * and whose end is after it, earliest end first. Rosters that are not PUBLISHED are ignored: a draft is not a duty list.
 * @param {{status?:unknown,shifts?:unknown}[]} rosters @param {number} now
 * @returns {{staffId:string,familyName:string,staffNumber:string,templateCode:string,startsAt:string,endsAt:string}[]}
 */
export function onDutyNow(rosters,now){
 const out=[];const seen=new Set();
 for(const r of rosters){
  if(!r||r.status!=="PUBLISHED"||!Array.isArray(r.shifts))continue;
  for(const s of r.shifts){
   if(!s||typeof s!=="object")continue;
   const staffId=typeof s.staffId==="string"?s.staffId:"";
   const from=Date.parse(String(s.startsAt)),until=Date.parse(String(s.endsAt));
   if(!staffId||!Number.isFinite(from)||!Number.isFinite(until)||from>now||until<=now||seen.has(staffId))continue;
   seen.add(staffId);
   out.push({staffId,familyName:typeof s.familyName==="string"?s.familyName:"",staffNumber:typeof s.staffNumber==="string"?s.staffNumber:"",
    templateCode:typeof s.templateCode==="string"?s.templateCode:"",startsAt:String(s.startsAt),endsAt:String(s.endsAt)});
  }
 }
 return out.sort((a,b)=>Date.parse(a.endsAt)-Date.parse(b.endsAt));
}
/**
 * The published rosters whose period may hold a shift running at `now`: the period runs from the day before to the day after,
 * so a night shift and any facility time zone are covered. @param {{id?:unknown,status?:unknown,periodStart?:unknown,periodEnd?:unknown}[]} items
 * @param {number} now @returns {string[]} roster ids
 */
export function rostersCovering(items,now){
 const day=86_400_000;
 return items.filter(r=>r&&r.status==="PUBLISHED"&&typeof r.id==="string"&&typeof r.periodStart==="string"&&typeof r.periodEnd==="string"&&
  Date.parse(r.periodStart+"T00:00:00Z")<=now+day&&Date.parse(r.periodEnd+"T00:00:00Z")+day>=now-day).map(r=>/** @type {string} */(r.id));
}

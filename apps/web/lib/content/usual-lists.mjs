/**
 * The usual lists a hospital starts with: units, routes and times of day. They only fill in the import form of clinical content ("Fill in the usual list")
 * and the code references of a rule package; a person reads them, changes them and publishes them through the ordinary checks. Nothing is published here.
 * The times are the codes the clinical service turns into dose times by itself (DoseTimes.java). STAT and ONCE are one dose only.
 * Also read by deploy/synthetic/e2e/seed-demo-clinical-config.mjs, so the demo and a new hospital offer the same times.
 */
export const USUAL_LISTS={
 units:[["MG","milligram","milligramme"],["G","gram","gramme"],["MCG","microgram","microgramme"],["ML","millilitre","millilitre"],["UNIT","unit","unité"],["TABLET","tablet","comprimé"],["CAPSULE","capsule","gélule"],["AMPOULE","ampoule","ampoule"],["VIAL","vial","flacon"],["SACHET","sachet","sachet"],["DROP","drop","goutte"],["DAY","day","jour"],["WEEK","week","semaine"],["KG","kilogram","kilogramme"]],
 routes:[["ORAL","oral","orale"],["IV","intravenous","intraveineuse"],["IM","intramuscular","intramusculaire"],["SC","subcutaneous","sous-cutanée"],["RECTAL","rectal","rectale"],["TOPICAL","on the skin","sur la peau"],["INHALATION","inhalation","inhalation"],
  ["VAGINAL","in the vagina","dans le vagin"],["OPHTHALMIC","in the eye","dans l’œil"],["OTIC","in the ear","dans l’oreille"],["NASAL","in the nose","dans le nez"],["OROMUCOSAL","in the mouth, not swallowed","dans la bouche, sans avaler"]],
 frequencies:[["STAT","at once, a single dose","immédiatement, dose unique"],["ONCE","a single dose","dose unique"],["ONCE_DAILY","once daily","une fois par jour"],["TWICE_DAILY","twice daily","deux fois par jour"],["THREE_TIMES_DAILY","three times daily","trois fois par jour"],["FOUR_TIMES_DAILY","four times daily","quatre fois par jour"],["AT_NIGHT","at night","le soir au coucher"],
  ["EVERY_4_HOURS","every 4 hours","toutes les 4 heures"],["EVERY_6_HOURS","every 6 hours","toutes les 6 heures"],["EVERY_8_HOURS","every 8 hours","toutes les 8 heures"],["EVERY_12_HOURS","every 12 hours","toutes les 12 heures"]],
};
/**
 * Words on a medicine line that are not a route by themselves, with the routes the doctor then chooses from. "PARENTERAL" says only that it is an injection.
 * The same groups as in deploy/synthetic/import/medicine-routes.json.
 */
export const USUAL_ROUTE_GROUPS={PARENTERAL:["IV","IM","SC"],SUBCUTANEOUS:["SC"],INTRAVENOUS:["IV"],INTRAMUSCULAR:["IM"],OPHTHALMIC_OTIC:["OPHTHALMIC","OTIC"]};
/** Which codes a rule package allows for which part of a prescription. */
const USES={
 units:[["DOSE_UNIT",["MG","G","MCG","ML","UNIT","TABLET","CAPSULE","AMPOULE","VIAL","SACHET","DROP"]],["DURATION_UNIT",["DAY","WEEK"]],["DISPENSE_UNIT",["UNIT","TABLET","CAPSULE","AMPOULE","VIAL","SACHET","ML","MG"]],["WEIGHT_UNIT",["KG"]]],
 routes:[["ROUTE",USUAL_LISTS.routes.map(x=>x[0])]],
 frequencies:[["FREQUENCY",USUAL_LISTS.frequencies.map(x=>x[0])]],
};
/** "units", "routes" or "frequencies" when the address of the list ends so, otherwise null. */
export function usualList(systemUri){const m=/[:/](units|routes|frequencies)$/.exec(typeof systemUri==="string"?systemUri:"");return m?m[1]:null;}
const cell=x=>/[,"\r\n]/.test(x)?`"${x.replaceAll('"','""')}"`:x;
/**
 * The list as the import form reads it. published: the codes of the version in force. Every one of them comes first and unchanged, also one that is no longer
 * used (the service refuses a version in which an old code is missing); the usual codes it lacks follow.
 */
export function usualCsv(kind,published=[]){
 const have=new Set(published.map(c=>c.code));
 return ["code,status,displayEn,displayFr,parent,synonyms",
  ...published.map(c=>[c.code,c.status,c.displayEn,c.displayFr??"",c.parentCode??"",(c.synonyms??[]).join(";")].map(cell).join(",")),
  ...USUAL_LISTS[kind].filter(([code])=>!have.has(code)).map(([code,en,fr])=>[code,"ACTIVE",en,fr].map(cell).join(",")),""].join("\n");
}
/** The usual codes a published list does not hold in any state. */
export function usualLacking(kind,published){const have=new Set(published.map(c=>c.code));return USUAL_LISTS[kind].map(x=>x[0]).filter(c=>!have.has(c));}
/**
 * Reads every code of the version in force of one list, also those no longer used; synonyms are read only when asked for, one code at a time. `call` is the
 * content client: a refused read is given back as it is, and then nothing is filled in.
 */
export async function publishedCodes(call,system,synonyms=false){
 const codes=[];
 for(let page=0;;page++){
  const r=await call("GET","concepts",{query:{systemId:system.id,includeInactive:true,page,size:100}});
  if(!r.ok)return r;
  codes.push(...r.data.items);
  if(!r.data.items.length||codes.length>=r.data.total)break;
 }
 if(synonyms)for(const c of codes){
  const r=await call("GET",`code-system-versions/${c.versionId}/concepts/${encodeURIComponent(c.code)}`);
  if(!r.ok)return r;
  c.synonyms=r.data.synonyms??[];
 }
 return {ok:true,status:200,data:codes};
}
/**
 * The code references of a package for the hospital's published lists; missing: the lists that are not published yet or lack a usual code. published gives
 * the codes of each list by its address. With it, only a code in use is named: the service refuses a package that names an unknown or retired one.
 */
export function usualCodeRefs(systems,published){
 const refs=[],uses=[],missing=[];
 for(const kind of Object.keys(USUAL_LISTS)){
  const system=(Array.isArray(systems)?systems:[]).find(s=>s?.effectiveVersion&&usualList(s.systemUri)===kind)?.systemUri;
  if(!system){missing.push(kind);continue;}
  const list=published?.[system];
  if(list&&usualLacking(kind,list).length)missing.push(kind);
  uses.push(system);for(const [use,codes] of USES[kind])for(const code of codes)if(!list||list.some(c=>c.code===code&&c.status==="ACTIVE"))refs.push({kind:use,system,code});
 }
 return {codeRefs:refs,dependsOn:uses,missing};
}

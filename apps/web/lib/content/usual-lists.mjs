/**
 * The usual lists a hospital starts with: units, routes and times of day. They only fill in the import form of clinical content ("Fill in the usual list")
 * and the code references of a rule package; a person reads them, changes them and publishes them through the ordinary checks. Nothing is published here.
 * The times are the codes the clinical service turns into dose times by itself (DoseTimes.java). STAT and ONCE are one dose only.
 * Also read by deploy/synthetic/e2e/seed-demo-clinical-config.mjs, so the demo and a new hospital offer the same times.
 */
export const USUAL_LISTS={
 units:[["MG","milligram","milligramme"],["G","gram","gramme"],["MCG","microgram","microgramme"],["ML","millilitre","millilitre"],["UNIT","unit","unité"],["TABLET","tablet","comprimé"],["CAPSULE","capsule","gélule"],["AMPOULE","ampoule","ampoule"],["VIAL","vial","flacon"],["SACHET","sachet","sachet"],["DROP","drop","goutte"],["DAY","day","jour"],["WEEK","week","semaine"],["KG","kilogram","kilogramme"]],
 routes:[["ORAL","oral","orale"],["IV","intravenous","intraveineuse"],["IM","intramuscular","intramusculaire"],["SC","subcutaneous","sous-cutanée"],["RECTAL","rectal","rectale"],["TOPICAL","on the skin","sur la peau"],["INHALATION","inhalation","inhalation"]],
 frequencies:[["STAT","at once, a single dose","immédiatement, dose unique"],["ONCE","a single dose","dose unique"],["ONCE_DAILY","once daily","une fois par jour"],["TWICE_DAILY","twice daily","deux fois par jour"],["THREE_TIMES_DAILY","three times daily","trois fois par jour"],["FOUR_TIMES_DAILY","four times daily","quatre fois par jour"],["AT_NIGHT","at night","le soir au coucher"],
  ["EVERY_4_HOURS","every 4 hours","toutes les 4 heures"],["EVERY_6_HOURS","every 6 hours","toutes les 6 heures"],["EVERY_8_HOURS","every 8 hours","toutes les 8 heures"],["EVERY_12_HOURS","every 12 hours","toutes les 12 heures"]],
};
/** Which codes a rule package allows for which part of a prescription. */
const USES={
 units:[["DOSE_UNIT",["MG","G","MCG","ML","UNIT","TABLET","CAPSULE","AMPOULE","VIAL","SACHET","DROP"]],["DURATION_UNIT",["DAY","WEEK"]],["DISPENSE_UNIT",["UNIT","TABLET","CAPSULE","AMPOULE","VIAL","SACHET","ML","MG"]],["WEIGHT_UNIT",["KG"]]],
 routes:[["ROUTE",USUAL_LISTS.routes.map(x=>x[0])]],
 frequencies:[["FREQUENCY",USUAL_LISTS.frequencies.map(x=>x[0])]],
};
/** "units", "routes" or "frequencies" when the address of the list ends so, otherwise null. */
export function usualList(systemUri){const m=/[:/](units|routes|frequencies)$/.exec(typeof systemUri==="string"?systemUri:"");return m?m[1]:null;}
/** The list as the import form reads it. */
export function usualCsv(kind){return ["code,status,displayEn,displayFr,parent,synonyms",...USUAL_LISTS[kind].map(([code,en,fr])=>[code,"ACTIVE",en,fr].map(x=>/[,"]/.test(x)?`"${x}"`:x).join(",")),""].join("\n");}
/** The code references of a package for the hospital's published lists; missing: the lists that are not published yet. */
export function usualCodeRefs(systems){
 const refs=[],uses=[],missing=[];
 for(const kind of Object.keys(USUAL_LISTS)){
  const system=(Array.isArray(systems)?systems:[]).find(s=>s?.effectiveVersion&&usualList(s.systemUri)===kind)?.systemUri;
  if(!system){missing.push(kind);continue;}
  uses.push(system);for(const [use,codes] of USES[kind])for(const code of codes)refs.push({kind:use,system,code});
 }
 return {codeRefs:refs,dependsOn:uses,missing};
}

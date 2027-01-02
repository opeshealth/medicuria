/**
 * The laboratory's list of tests, for the Test Catalog page, its print and its export: the active tests with every result line, unit, normal
 * range and price. Pure, so it is unit tested. Nothing is made up: a missing value is a dash on paper and empty in the file.
 */
export {csvOf,pageOf} from "../list-output.ts";
export type Setting=Record<string,unknown>;
export type TestLine={analyte:string;unit:string;ref?:Setting;crit?:Setting};
export type Price={text:string;amount:string;currency:string};
export type ListColumns="ranges"|"prices"|"both";

const s=(v:unknown)=>v==null?"":String(v);
export const analytesOf=(test:Setting):string[]=>Array.isArray(test.requiredAnalytes)?test.requiredAnalytes.map(s).filter(Boolean):[];

/** The interval in words; the bounds themselves are inside it (the laboratory service's rule). */
export function rangeText(r:Setting|undefined):string{
 const low=s(r?.lowerBound),high=s(r?.upperBound);
 return low&&high?low+"–"+high:low?"≥ "+low:high?"≤ "+high:"—";
}

/** The patients a range or critical limit is for, in words; empty when it is for every patient. Ages are whole days since birth, both ends included. */
export function populationText(r:Setting|undefined,lang:"en"|"fr",keys:[string,string,string]=["appliesToSex","ageFromDays","ageToDays"]):string{
 const fr=lang==="fr",sex=s(r?.[keys[0]]),from=s(r?.[keys[1]]),to=s(r?.[keys[2]]);
 const age=(d:string)=>Number(d)>=730?d+(fr?" jours (environ ":" days (about ")+Math.floor(Number(d)/365.25)+(fr?" ans)":" years)"):d+(fr?" jours":" days");
 return [sex==="MALE"?(fr?"hommes":"male"):sex==="FEMALE"?(fr?"femmes":"female"):"",
  from&&to?(fr?"de ":"")+age(from)+(fr?" à ":" to ")+age(to):from?(fr?"à partir de ":"from ")+age(from):to?(fr?"jusqu’à ":"up to ")+age(to):""].filter(Boolean).join(", ");
}
const everyone=(r:Setting)=>!s(r.appliesToSex)&&!s(r.ageFromDays)&&!s(r.ageToDays);

/** Every result line of a test in its own order, with the active range and critical limit of the same unit. A line with ranges in two units gives
 *  two lines, because the laboratory service uses both; a line with neither is still given. The row for every patient stands for the line; the rows for one
 *  sex or age have their own lines on the ranges and critical limits lists. */
export function testLines(test:Setting,refs:Setting[],crits:Setting[]):TestLine[]{
 const code=s(test.testCode),of=(list:Setting[],a:string)=>list.filter(r=>s(r.testCode)===code&&s(r.analyteCode)===a).sort((x,y)=>Number(everyone(y))-Number(everyone(x)));
 return analytesOf(test).flatMap(analyte=>{
  const ref=of(refs,analyte),crit=of(crits,analyte),units=[...new Set([...ref,...crit].map(r=>s(r.unit)))];
  return (units.length?units:[""]).map(unit=>({analyte,unit,ref:ref.find(r=>s(r.unit)===unit),crit:crit.find(r=>s(r.unit)===unit)}));
 });
}

/** When a result line is critical, as the drawing writes it: "<7.0 or >20"; a limit whose own value is critical (V1693) reads "≤2.5 or ≥6.5" (LabResultService.evaluate). */
export function criticalText(r:Setting|undefined,or:string):string{
 const low=s(r?.lowerBound),high=s(r?.upperBound);
 return [low&&(r?.includesLower===true?"≤":"<")+low,high&&(r?.includesUpper===true?"≥":">")+high].filter(Boolean).join(" "+or+" ");
}
/** A test with at least one result line that can never raise a critical alert, because no critical limit in its unit is approved. */
export const withoutCritical=(test:Setting,refs:Setting[],crits:Setting[]):boolean=>{const l=testLines(test,refs,crits);return !l.length||l.some(x=>!x.crit);};

const plain=(v:string)=>v.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** Search by code, name, terminology code or result line; accents do not matter. */
export function matchesTest(test:Setting,query:string):boolean{
 return plain([test.testCode,test.display,test.terminologyCode,...analytesOf(test)].map(s).join(" ")).includes(plain(query.trim()));
}

const HEAD={
 en:{code:"Code",test:"Test",section:"Section",sample:"Sample",line:"Result line",unit:"Unit",range:"Normal range",critical:"Critical when",or:"or",noCritical:"No critical limits set",price:"Price",currency:"Currency",ready:"Ready in"},
 fr:{code:"Code",test:"Analyse",section:"Section",sample:"Échantillon",line:"Ligne de résultat",unit:"Unité",range:"Valeurs normales",critical:"Critique si",or:"ou",noCritical:"Aucune limite critique fixée",price:"Prix",currency:"Devise",ready:"Délai"},
};
/** The printed list or the exported file. On paper a test is written once, above its lines; in the file every row repeats it, so it can be sorted. */
export function listTable({tests,refs,crits,prices,columns,file=false,word,ready,lang}:{tests:Setting[];refs:Setting[];/** null: they could not be read, so the column is left out rather than say that none is set. */crits:Setting[]|null;prices:Map<string,Price>|null;columns:ListColumns;file?:boolean;
 word:(code:string)=>string;ready:(test:Setting)=>string;lang:"en"|"fr"}):{head:string[];rows:string[][]}{
 const h=HEAD[lang],ranges=columns!=="prices",priced=columns!=="ranges",none=file?"":"—";
 const head=[h.code,h.test,h.section,h.sample,...(ranges?[h.line,h.unit,h.range,...(crits?[h.critical]:[])]:[]),h.ready,...(priced?(file?[h.price,h.currency]:[h.price]):[])];
 const or=(v:string)=>v&&v!=="—"?v:none;
 const rows=tests.flatMap(test=>{
  const p=prices?.get(s(test.testCode));
  const first=[s(test.testCode),s(test.display)||word(s(test.testCode)),or(word(s(test.sectionCode))),or(word(s(test.specimenTypeCode)))];
  const last=[or(ready(test)),...(priced?(file?[p?.amount??"",p?.currency??""]:[p?.text??none]):[])];
  if(!ranges)return [[...first,...last]];
  const lines=testLines(test,refs,crits??[]);
  return (lines.length?lines:[{analyte:"",unit:""} as TestLine]).map((l,i)=>{
   const show=file||i===0,blank=(x:string[])=>show?x:x.map(()=>"");
   return [...blank(first),or(l.analyte),or(l.unit),or(rangeText(l.ref)),...(crits?[criticalText(l.crit,h.or)||h.noCritical]:[]),...blank(last)];
  });
 });
 return {head,rows};
}

export type ChangeField="name"|"terminology"|"sample"|"section"|"analytes"|"readyIn"|"container"|"volume"|"collect"|"unit"|"range";
const TEST_FIELDS:[ChangeField,(r:Setting)=>string][]=[
 ["name",r=>s(r.display)],["terminology",r=>[s(r.terminologySystem),s(r.terminologyCode)].filter(Boolean).join(" ")],["sample",r=>s(r.specimenTypeCode)],["section",r=>s(r.sectionCode)],
 ["analytes",r=>analytesOf(r).join(", ")],["readyIn",r=>s(r.readyInMinutes)],["container",r=>s(r.containerText)],["volume",r=>s(r.volumeMl)],["collect",r=>s(r.collectionNote)]];
/** What a proposed test, range or limit changes against the one in use, so the approver decides on both values. null: nothing in use yet, it is new. */
export function changesOf(proposal:Setting,active:Setting[]):{field:ChangeField;from:string;to:string}[]|null{
 const same=active.filter(r=>s(r.testCode)===s(proposal.testCode)&&s(r.analyteCode)===s(proposal.analyteCode));
 const who=(r:Setting)=>populationText(r,"en"),own=same.filter(r=>who(r)===who(proposal));
 const now=own.find(r=>s(r.unit)===s(proposal.unit))??own[0];
 if(!now)return null;
 const fields:[ChangeField,(r:Setting)=>string][]=proposal.kind==="TEST"?TEST_FIELDS:[["unit",r=>s(r.unit)],["range",rangeText]];
 return fields.map(([field,of])=>({field,from:of(now)||"—",to:of(proposal)||"—"})).filter(c=>c.from!==c.to);
}

/** The critical limit that stays in another unit when a range is given in a new one. The service matches limits by unit, so results in the new
 *  unit would raise no critical alert until the limit exists in it too. null when nothing is left behind. */
export function criticalLeftBehind(range:Setting,crits:Setting[]):Setting|null{
 const own=crits.filter(r=>s(r.testCode)===s(range.testCode)&&s(r.analyteCode)===s(range.analyteCode));
 return own.some(r=>s(r.unit)===s(range.unit))?null:own[0]??null;
}

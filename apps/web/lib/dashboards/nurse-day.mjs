/** Cases of one hospital day, each once. Without the day's limits (the hospital time zone is not known) the count is unknown: null, never 0. */
export function inDayCount(rows,from,to){
 if(!from||!to)return null;
 return new Set(rows.filter(r=>!!r.arrivedAt&&r.arrivedAt>=from&&r.arrivedAt<to).map(r=>r.caseId)).size;
}
/** Signed triage cases by the priority recorded. The hospital's name for a priority when it has one, else the recorded code: a missing name never hides a count. */
export function priorityCounts(rows,labels,lang){
 const counts=new Map();
 for(const r of rows){
  const code=r.priorityCode??(r.emergency?"EMERGENCY":null);
  if(!code)continue;
  const label=labels.find(l=>l.code===code),name=(label&&(lang==="fr"?label.labelFr:label.labelEn))||code;
  counts.set(name,(counts.get(name)??0)+1);
 }
 return [...counts.entries()].sort((a,b)=>b[1]-a[1]);
}
/** The doses of a day that were recorded but not given, by what they are, from the counts by outcome of the day summary. Given doses are never among them. */
export function notGivenCounts(byOutcome){
 const n=code=>typeof byOutcome?.[code]==="number"&&byOutcome[code]>0?byOutcome[code]:0;
 return ["REFUSED","OMITTED","HELD"].map(code=>[code,n(code)]).filter(([,count])=>count>0);
}

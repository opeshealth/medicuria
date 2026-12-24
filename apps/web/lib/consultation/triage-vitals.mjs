/**
 * The readings of the visit with the ones the triage nurse took, by code, so that the chart counts and shows them everywhere (tab, Overview, trend).
 * A triage reading keeps its own time and the status TRIAGE: the page says where it was taken, and never calls it unverified or critical by itself.
 */
export function withTriageReadings(own,triage){
 const list=Array.isArray(triage)?triage.filter(o=>o&&typeof o.code==="string"&&o.value!=null&&String(o.value).trim()!==""&&!Number.isNaN(Date.parse(o.takenAt))):[];
 if(!list.length)return own;
 const all={...own};
 for(const o of list){
  const rows=all[o.code]??[];
  // The same reading carried over to the visit is shown once.
  if(rows.some(r=>String(r.value)===String(o.value)&&Date.parse(r.measuredAt)===Date.parse(o.takenAt)))continue;
  all[o.code]=[...rows,{id:"triage|"+o.code+"|"+o.takenAt+"|"+rows.length,code:o.code,value:String(o.value),unit:o.unit??"",measuredAt:o.takenAt,status:"TRIAGE"}];
 }
 return all;
}

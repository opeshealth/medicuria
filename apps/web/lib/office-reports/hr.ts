/** The HR report of a period, one line per department, from the lists the HR service gives. Pure. */
import {before,inRange} from "./figures.ts";
import type {Range} from "../../components/statistics/periods.ts";

export type HrPerson={dept:string;left:boolean;hired:string|null};
/** day: the hospital day of the record; n: how much it counts for (1, or a number of hours). */
export type HrEvent={dept:string;day:string|null;n:number};
export type HrLists={people:HrPerson[];exits:HrEvent[];leave:{dept:string;from:string;to:string}[];absences:HrEvent[];overtime:HrEvent[]};
export type HrLine={staff:number;joined:number;left:number;leave:number;absences:number;hours:number};
const round=(n:number)=>Math.round(n*10)/10;
/** One line for the chosen department, or for every department when none is chosen. Leave counts when at least one day falls in the period. */
export function hrLine(x:HrLists,r:Range,dept=""):HrLine{
 const of=(d:string)=>!dept||d===dept,sum=(rows:HrEvent[])=>round(rows.filter(e=>of(e.dept)&&inRange(e.day,r)).reduce((s,e)=>s+e.n,0));
 return {staff:x.people.filter(p=>!p.left&&of(p.dept)).length,joined:x.people.filter(p=>of(p.dept)&&inRange(p.hired,r)).length,left:sum(x.exits),
  leave:x.leave.filter(l=>of(l.dept)&&!!l.from&&l.from<=r.to&&(l.to||l.from)>=r.from).length,absences:sum(x.absences),hours:sum(x.overtime)};
}
export function hrReport(x:HrLists,r:Range,dept=""):{now:HrLine;was:HrLine;lines:{dept:string;line:HrLine}[]}{
 const names=dept?[dept]:[...new Set([...x.people.filter(p=>!p.left).map(p=>p.dept),...x.exits.map(e=>e.dept),...x.leave.map(e=>e.dept),...x.absences.map(e=>e.dept),...x.overtime.map(e=>e.dept)])].filter(Boolean).sort((a,b)=>a.localeCompare(b));
 return {now:hrLine(x,r,dept),was:hrLine(x,before(r),dept),lines:names.map(d=>({dept:d,line:hrLine(x,r,d)})).filter(l=>Object.values(l.line).some(v=>v>0))};
}

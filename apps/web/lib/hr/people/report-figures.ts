/** Figures of the HR reports page, worked out from the lists the HR service returns. Pure. */
export type PaySummary={latestRun:{periodStart:string;currency:string}|null;byDepartment:{name:string;gross:string}[]};
/** People hired, and people whose departure is closed, in one calendar year. Days are written yyyy-mm-dd. */
export const movedThisYear=(hired:readonly string[],left:readonly (string|undefined)[],year:string)=>({
 joined:hired.filter(d=>d.startsWith(year+"-")).length,left:left.filter(d=>d?.startsWith(year+"-")).length});
/** Hours added up by name, largest first; a line without a number of hours counts for nothing. */
export function hourTotals(lines:readonly (readonly [string,string|undefined])[]):[string,number][]{
 const by=new Map<string,number>();
 for(const [name,hours] of lines){const h=Number(hours);if(hours&&Number.isFinite(h)&&h>0)by.set(name,(by.get(name)??0)+h);}
 return [...by].map(([k,v])=>[k,Math.round(v*10)/10] as [string,number]).sort((a,b)=>b[1]-a[1]);
}
/** Gross pay by department in the latest approved run; null while no run is approved. */
export function staffCost(s:PaySummary):{rows:[string,number][];month:string;currency:string}|null{
 if(!s.latestRun||!s.byDepartment?.length)return null;
 return {rows:s.byDepartment.map(d=>[d.name,Number(d.gross)] as [string,number]),month:String(s.latestRun.periodStart).slice(0,7),currency:s.latestRun.currency};
}
/** Staff by sex (drawn card): women, men and, only when there are any, people whose sex is not recorded. */
export function bySex(rows:{sex?:string|null}[],fr:boolean):[string,number][]{
 const n=(x:string)=>rows.filter(r=>r.sex===x).length,women=n("FEMALE"),men=n("MALE"),left=rows.length-women-men;
 return rows.length?[[fr?"Femmes":"Female",women],[fr?"Hommes":"Male",men],...(left?[[fr?"Non renseigné":"Not recorded",left] as [string,number]]:[])]:[];
}

/** Rows of a stores report as the drawn charts need them. Pure: the service works out every figure. */
export type ReportRow={label?:string;currency?:string|null;valueMinor?:number|string|null;count?:number;percent?:number;units?:number};
/** More than one currency in the rows: then each bar names its own. */
const several=(rows:ReportRow[])=>new Set(rows.map(r=>r.currency??"")).size>1;
/** One bar per row. Two rows with the same name (one per currency) stay two bars. */
export function barsOf(rows:ReportRow[],field:"valueMinor"|"count"|"percent",name:(label:string)=>string=x=>x):[string,number][]{
 const many=several(rows);
 return rows.map(r=>[name(String(r.label??""))+(many&&r.currency?" · "+r.currency:""),Number(r[field]??0)]);
}
/** How a chart writes its amounts: with the currency when every row shares one, else the plain figure (the bar's name gives the currency). */
export function barMoney(rows:ReportRow[],write:(n:number,currency:string|null)=>string):(n:number)=>string{
 const one=several(rows)?null:rows[0]?.currency??null;
 return n=>write(n,one);
}
/** The total of the rows, one amount per currency; amounts in two currencies are never added together. */
export function sumLines(rows:ReportRow[],write:(n:number,currency:string|null)=>string):string{
 const by=new Map<string,number>();
 for(const r of rows){if(r.valueMinor===null||r.valueMinor===undefined)continue;const c=r.currency??"";by.set(c,(by.get(c)??0)+Number(r.valueMinor));}
 return [...by].map(([c,n])=>write(n,c||null)).join(" + ");
}
/** "Issued to departments": the value of what each department received, largest first; the units when no item issued has a cost yet. */
export function issuedToDepartments(answer:Record<string,unknown>):{valued:boolean;rows:ReportRow[]}{
 const all=Array.isArray(answer.byDepartment)?answer.byDepartment as ReportRow[]:[];
 const priced=all.filter(r=>r.valueMinor!==null&&r.valueMinor!==undefined&&Number(r.valueMinor)>0);
 if(priced.length)return {valued:true,rows:priced.slice(0,10)};
 return {valued:false,rows:all.filter(r=>Number(r.units??0)>0).sort((a,b)=>Number(b.units)-Number(a.units)).slice(0,10)};
}

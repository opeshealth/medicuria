/**
 * Figures shared by the report pages of the offices (director, finance, HR, stores, insurance, transport, programmes, administration).
 * Pure functions: a figure is only counted from rows a service returned, and a list the service cut is never presented as a total.
 */
import {addDays,daysIn,isDay,type Range} from "../../components/statistics/periods.ts";
import {csvCell,inPeriod,reportRange} from "../../components/reports/report-model.ts";

export type OfficePreset="all"|"today"|"week"|"month"|"custom";
export type PeriodChoice={preset:OfficePreset;from:string;to:string};
/** The chosen days; null for "all dates" and for own dates that cannot be used yet. */
export function rangeOf(c:PeriodChoice,today:string):Range|null{
 if(!isDay(today))return null;
 const r=reportRange({...c,preset:c.preset==="custom"?"own":c.preset},today);
 return r==="all"?null:r;
}
/** As many days, just before the period. */
export function before(r:Range):Range{const n=daysIn(r);return {from:addDays(r.from,-n),to:addDays(r.from,-1)};}
export const inRange=(day:string|null|undefined,r:Range)=>inPeriod(day,r);
/** How a figure moved; pct is null when there was nothing to compare with. */
export function change(now:number,was:number|null|undefined):{was:number;pct:number|null}|null{
 return was===null||was===undefined?null:{was,pct:was===0?null:Math.round((now/was-1)*100)};
}

export type DayMoney={day:string;receipts:number;depositsMinor:number;amountMinor:number};
export type PeriodMoney={currency:string;days:DayMoney[];receipts:number;depositsMinor:number;amountMinor:number;/** The same number of days before; null when it was not asked for. */was:number|null};
/** The furthest day back the billing service adds up. */
export const MONEY_DAYS=366;
/** How many days, back from today, hold the period and, when the service can go that far, the period before. null: too far back. */
export function moneyDays(r:Range,today:string):{days:number;compared:boolean}|null{
 const long=daysIn({from:before(r).from,to:today}),short=daysIn({from:r.from,to:today});
 return r.to>today||short<1||short>MONEY_DAYS?null:long<=MONEY_DAYS?{days:long,compared:true}:{days:short,compared:false};
}
const n=(v:unknown)=>{const x=Number(v);return Number.isFinite(x)?x:0;};
/** Money received per day, from the whole-day sums of the billing service (GET payments/totals). Currencies are never added together. */
export function moneyOfPeriod(answer:unknown,r:Range,compared:boolean):PeriodMoney[]{
 const list=(answer as {currencies?:unknown}|null|undefined)?.currencies;
 return (Array.isArray(list)?list as Record<string,unknown>[]:[]).map(c=>{
  const all=(Array.isArray(c.byDay)?c.byDay as Record<string,unknown>[]:[]).map(x=>({day:String(x.day??""),receipts:n(x.receipts),depositsMinor:n(x.depositsMinor),amountMinor:n(x.amountMinor)+n(x.depositsMinor)}));
  const days=all.filter(x=>inRange(x.day,r)),b=before(r),sum=(rows:DayMoney[],k:"receipts"|"depositsMinor"|"amountMinor")=>rows.reduce((s,x)=>s+x[k],0);
  return {currency:String(c.currency??"").trim(),days,receipts:sum(days,"receipts"),depositsMinor:sum(days,"depositsMinor"),amountMinor:sum(days,"amountMinor"),was:compared?sum(all.filter(x=>inRange(x.day,b)),"amountMinor"):null};
 });
}
/** Days added up by month, for a period too long to read day by day. */
export function byMonth(days:DayMoney[]):DayMoney[]{
 const m=new Map<string,DayMoney>();
 for(const d of days){const k=d.day.slice(0,7),e=m.get(k)??{day:k,receipts:0,depositsMinor:0,amountMinor:0};
  m.set(k,{day:k,receipts:e.receipts+d.receipts,depositsMinor:e.depositsMinor+d.depositsMinor,amountMinor:e.amountMinor+d.amountMinor});}
 return [...m.values()].sort((a,b)=>a.day.localeCompare(b.day));
}

/** One register as its page read it. day: the hospital day of each row, null when the record carries none. */
export type RegisterRead={id:string;name:string;phase:"loading"|"ready"|"other";rows:{state:string;day:string|null}[];/** The service holds more than was read. */cut:boolean};
export type RegisterLine={id:string;name:string;now:number;was:number|null;cut:boolean;undated:number;states:[string,number][]};
export function registerLine(x:RegisterRead,r:Range|null):RegisterLine{
 const rows=r?x.rows.filter(y=>inRange(y.day,r)):x.rows,states=new Map<string,number>();
 for(const y of rows)states.set(y.state,(states.get(y.state)??0)+1);
 return {id:x.id,name:x.name,now:rows.length,was:r&&!x.cut?x.rows.filter(y=>inRange(y.day,before(r))).length:null,cut:x.cut,undated:r?x.rows.filter(y=>!y.day).length:0,states:[...states].sort((a,b)=>b[1]-a[1])};
}
/** The connectors ask for 25, 50, 100, 200 or 500 rows and most services do not say how many there are: a list exactly that long may be cut. */
export const mayBeCut=(rows:number)=>[25,50,100,200,500].includes(rows);

/** A file a spreadsheet opens: quoted, and no cell can run as a formula. Plain numbers, negative ones too, stay numbers. */
export function csvText(rows:readonly (readonly (string|number)[])[]):string{
 return "\uFEFF"+rows.map(r=>r.map(csvCell).join(",")).join("\r\n");
}

"use client";
/**
 * Money received in a chosen period (reports of the cashier, the billing officer and the finance manager): key figures beside the period before,
 * one chart and the same numbers in a table with its total. Every amount is a whole-day sum of the billing service (GET payments/totals), never
 * the rows of a list; two currencies are never added together.
 */
import {useMemo,type CSSProperties,type ReactNode} from "react";
import {Banknote,CalendarDays,PiggyBank,ReceiptText} from "lucide-react";
import {decimalsFor} from "../../lib/billing-and-cashier/amount";
import {showDate} from "../../lib/facility-profile";
import {byMonth,moneyDays,moneyOfPeriod,type DayMoney} from "../../lib/office-reports/figures";
import {daysIn,type Range} from "../statistics/periods";
import {useBilling} from "../billing-and-cashier/ui";
import {useFmt,useGet} from "../billing-and-cashier/cx/data";
import {Chart,Cols} from "../billing-and-cashier/cx/Kit";
import {Figures,PeriodBar,SheetCard,periodWords,useOfficePeriod,type Sheet} from "./OfficeReports";
import {OW,type Lang} from "./words";
import css from "./office-reports.module.css";

/** More days than this are read by month. */
const DAILY=62;
const monthName=(k:string,lang:Lang)=>new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(k+"-15T12:00:00Z"));

/** node: what the page shows; sheet: the figures of every currency in one table, for the page's own Print and Export buttons. */
export function useMoneyPeriod():{node:ReactNode;sheet:Sheet;period:string;lang:Lang;/** The chosen days, for the other figures of the page; null while the two dates do not make a period. */range:Range|null}{
 const {digits,currencyName,lang:l}=useBilling(),lang:Lang=l==="fr"?"fr":"en",fr=lang==="fr",w=OW[lang],f=useFmt();
 const period=useOfficePeriod("month"),{range,today}=period,ask=range?moneyDays(range,today):null;
 const read=useGet<unknown>(ask?"payments/totals":null,{days:ask?.days});
 const compared=ask?.compared??false,from=range?.from,to=range?.to;
 // While another period is read the old answer is still here: the figures wait for the new one.
 const got=useMemo(()=>from&&to&&!read.loading?moneyOfPeriod(read.data,{from,to},compared):[],[read.data,read.loading,from,to,compared]);
 const T={title:fr?"Argent reçu sur la période":"Money received in the period",day:fr?"Jour":"Day",month:fr?"Mois":"Month",pays:fr?"Paiements de factures":"Payments on bills",deps:fr?"Dépôts":"Deposits",all:fr?"Total reçu":"Total received",ofDeps:fr?"dont dépôts":"of which deposits",cur:fr?"Monnaie":"Currency"};
 const months=!!range&&daysIn(range)>DAILY;
 const lines=(days:DayMoney[])=>months?byMonth(days):days;
 const name=(d:DayMoney)=>months?monthName(d.day,lang):showDate(d.day+"T12:00:00Z",lang);
 const plain=(v:number,c:string)=>{const d=decimalsFor(digits,c);return d===null?"—":(v/10**d).toFixed(d);};
 const cols=[months?T.month:T.day,T.pays,T.deps,T.all],words=periodWords(range,lang);
 const NOTE=fr?"Paiements et dépôts enregistrés chaque jour, additionnés par le service de facturation. L’argent rendu n’est pas déduit.":"Payments and deposits recorded each day, added up by the billing service. Money given back is not taken off.";
 /** The figures of one currency as they open the printed report, and its chart. */
 const paperOf=(c:(typeof got)[number]):Pick<Sheet,"figures"|"charts">=>{const money=(n:number)=>f.money(n,c.currency),rows=lines(c.days),of=got.length>1?" · "+currencyName(c.currency):"",d=decimalsFor(digits,c.currency);return {
  figures:[{label:T.all+of,value:money(c.amountMinor),note:c.was===null?undefined:w.before(money(c.was))},{label:T.pays+of,value:String(c.receipts)},{label:T.ofDeps+of,value:money(c.depositsMinor)}],
  charts:d!==null&&rows.length>1?[{title:T.all+of,kind:"line",points:rows.map(x=>({label:name(x),value:x.amountMinor/10**d,said:money(x.amountMinor)}))}]:undefined};};
 const sheetOf=(c:(typeof got)[number]):Sheet=>{const rows=lines(c.days);return {...paperOf(c),notes:[NOTE],title:T.title+(got.length>1?" · "+currencyName(c.currency):""),cols,
  rows:rows.map(d=>[name(d),String(d.receipts),f.money(d.depositsMinor,c.currency),f.money(d.amountMinor,c.currency)]),
  total:[w.total,String(c.receipts),f.money(c.depositsMinor,c.currency),f.money(c.amountMinor,c.currency)],
  plain:[...rows.map(d=>[name(d),d.receipts,plain(d.depositsMinor,c.currency),plain(d.amountMinor,c.currency)]),[w.total,c.receipts,plain(c.depositsMinor,c.currency),plain(c.amountMinor,c.currency)]]};};
 const parts=got.map(c=>({c,s:sheetOf(c)}));
 const sheet:Sheet=parts.length===1?parts[0].s:{title:T.title,figures:parts.flatMap(({s})=>s.figures??[]),charts:parts.flatMap(({s})=>s.charts??[]),notes:[NOTE],cols:[T.cur,...cols],rows:parts.flatMap(({c,s})=>[...s.rows,s.total!].map(r=>[currencyName(c.currency),...r])),plain:parts.flatMap(({c,s})=>s.plain!.map(r=>[c.currency,...r]))};
 const node=<section aria-label={T.title}>
  <PeriodBar period={period} lang={lang}/>
  {range&&!ask?<p className="cx-note warn" role="alert">{fr?"Le service de facturation additionne les 366 derniers jours. Choisissez un début plus récent.":"The billing service adds up the last 366 days. Choose a later first day."}</p>
   :read.failure?<p className="cx-note urg" role="alert">{w.failed}</p>:!range?null:read.loading||!read.data?<p role="status">{w.loading}</p>
   :!parts.length?<div className="cx-card"><p role="status">{w.nothing}</p></div>
   :parts.map(({c,s})=>{const cur=c.currency,money=(n:number)=>f.money(n,cur),rows=lines(c.days),best=[...c.days].sort((a,b)=>b.amountMinor-a.amountMinor)[0];
    return <div key={cur}>
     <Figures lang={lang} items={[{icon:Banknote,label:T.all,value:money(c.amountMinor),now:c.amountMinor,was:c.was,show:money,tone:"ok"},{icon:ReceiptText,label:T.pays,value:String(c.receipts)},
      {icon:PiggyBank,label:T.ofDeps,value:money(c.depositsMinor)},{icon:CalendarDays,label:fr?"Meilleur jour":"Best day",value:best?.amountMinor?money(best.amountMinor):"—",sub:best?.amountMinor?showDate(best.day+"T12:00:00Z",lang):undefined}]}/>
     {rows.length>1&&<Chart wide title={s.title} sub={words}><div className={css.scroll} style={{"--columns":rows.length} as CSSProperties} tabIndex={rows.length>10?0:undefined}><Cols label={s.title} rows={rows.map(d=>[months?d.day.slice(5)+"/"+d.day.slice(0,4):d.day.slice(8)+"/"+d.day.slice(5,7),d.amountMinor])} fmt={money} short={n=>f.short(n,cur)}/></div></Chart>}
     <SheetCard sheet={s} period={words} lang={lang} bare={parts.length===1}><p className="fnote">{NOTE}</p></SheetCard>
    </div>;})}
 </section>;
 return {node,sheet,period:words,lang,range};
}

"use client";
/** Payroll reports: the approved pay months side by side and the latest month by department, from GET payroll-reports/summary (the service's own sums). */
import {Banknote,CalendarDays,Users,Wallet} from "lucide-react";
import {showMoney} from "../../lib/hr/client";
import {StateMessage} from "../dashboards/kit";
import {refusal,usePay} from "../hr/pay/kit";
import {PayBars,useReportSummary} from "../hr/pay/Catalogue";
import {Figures,SheetCard,paperFigures,type Figure,type Sheet} from "./OfficeReports";
import {OW,type Lang} from "./words";

const MONTHS=6;
export function PayMonths(){
 const {lang:l}=usePay(),lang:Lang=l==="fr"?"fr":"en",fr=lang==="fr",w=OW[lang],s=useReportSummary();
 if(s.phase==="failed")return <StateMessage kind="error" lang={lang} message={refusal(lang,s.failure!)??w.failed} onRetry={s.reload}/>;
 if(!s.data)return <p role="status">{w.loading}</p>;
 const month=(m:string)=>new Intl.DateTimeFormat(fr?"fr-FR":"en-GB",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(String(m).slice(0,7)+"-15T12:00:00Z"));
 const rows=[...s.data.byMonth].reverse().sort((a,b)=>String(a.month).localeCompare(String(b.month))),codes=[...new Set(rows.map(r=>r.currency))];
 const money=(v:string|number,c:string)=>showMoney(v,lang)+(c?" "+c:"");
 const period=fr?`Les ${MONTHS} derniers mois`:`The last ${MONTHS} months`;
 const months:Sheet={title:fr?"Paie par mois":"Pay by month",cols:fr?["Mois","Personnes payées","Salaire brut","Salaire net"]:["Month","People paid","Gross pay","Net pay"],rows:rows.map(r=>[month(r.month),String(r.people),money(r.gross,r.currency),money(r.net,r.currency)]),
  plain:rows.map(r=>[String(r.month).slice(0,7),r.people,r.gross,r.net])};
 const run=s.data.latestRun,cur=run?.currency??"",depts:Sheet={title:fr?"Dernière paie approuvée, par service":"Latest approved pay, by department",cols:fr?["Service","Personnes","Salaire brut","Salaire net"]:["Department","People","Gross pay","Net pay"],
  rows:s.data.byDepartment.map(d=>[d.name,String(d.people),money(d.gross,cur),money(d.net,cur)]),plain:s.data.byDepartment.map(d=>[d.name,d.people,d.gross,d.net])};
 const NOTE=fr?"Mois approuvés seulement. La période précédente est le mois payé juste avant.":"Approved months only. The period before is the month paid just before.";
 const figuresOf=(c:string):Figure[]=>{const own=rows.filter(r=>r.currency===c),last=own[own.length-1],prev=own[own.length-2],show=(n:number)=>money(String(n),c);
   return [{icon:CalendarDays,label:fr?"Dernier mois payé":"Latest pay month",value:month(last.month)},{icon:Users,label:fr?"Personnes payées":"People paid",value:String(last.people),now:last.people,was:prev?.people},
    {icon:Banknote,label:fr?"Salaire brut":"Gross pay",value:money(last.gross,c),now:Number(last.gross),was:prev?Number(prev.gross):undefined,show},{icon:Wallet,label:fr?"Salaire net":"Net pay",value:money(last.net,c),now:Number(last.net),was:prev?Number(prev.net):undefined,show,tone:"ok"}];};
 // The printed reports open with the same figures, and say what they count.
 months.figures=codes.flatMap(c=>paperFigures(figuresOf(c),lang));months.notes=[NOTE];
 if(codes.length===1&&rows.length>1)months.charts=[{title:(fr?"Salaire brut":"Gross pay")+" · "+codes[0],money:true,points:rows.map(r=>({label:month(r.month),value:Number(r.gross),said:money(r.gross,codes[0])}))}];
 if(run)depts.figures=rows.filter(r=>String(r.month).slice(0,7)===String(run.periodStart).slice(0,7)&&r.currency===cur).slice(-1).flatMap(r=>[{label:fr?"Personnes payées":"People paid",value:String(r.people)},{label:fr?"Salaire brut":"Gross pay",value:money(r.gross,cur)},{label:fr?"Salaire net":"Net pay",value:money(r.net,cur)}]);
 return <>{codes.map(c=><Figures key={c} lang={lang} items={figuresOf(c)}/>)}
  <SheetCard sheet={months} period={period} lang={lang} empty={fr?"Aucune paie n’est encore approuvée.":"No pay run is approved yet."}>
   {codes.length===1&&rows.length>1&&<PayBars rows={rows.map(r=>[month(r.month),Number(r.gross)])} fmt={v=>money(String(v),codes[0])}/>}
   <p className="fnote">{NOTE}</p></SheetCard>
  <SheetCard sheet={depts} period={run?month(run.periodStart):""} lang={lang} empty={fr?"Aucune paie n’est encore approuvée.":"No pay run is approved yet."}/></>;
}

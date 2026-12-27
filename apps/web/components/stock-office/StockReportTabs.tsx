"use client";
/**
 * Reports, below the documents (7-stock-office.html, PAGES.Reports): the drawn tabs with their tiles and charts.
 * Every figure is worked out by the service (GET M22/stores/office/reports/{stock,usage,expiry,requests,buying}); this file only writes it.
 * Amounts in two currencies are never added together: each currency keeps its own line.
 */
import {Box,CalendarClock,CheckCheck,ClipboardList,Clock,Coins,FileCheck,Hospital,Percent,ReceiptText,ShoppingCart,Trash2,TrendingDown,Truck,Zap,ZapOff} from "lucide-react";
import {useEffect,useState,type ReactNode} from "react";
import {OFFICE_STATUS} from "../../lib/stock-requests/labels";
import {Bars,Card,Chips,Cols,Kpis,Line,drawnCss as css,type Kpi,type Lang} from "../drawn-work/DrawnWork";
import {ask,askOnce,HOME_WAIT,unreadWords,type Unread} from "./stock-lists";
import {StockRing,stockClassName,stockMoney,useStockUnitNames} from "./StockOfficeShared";
import {barsOf,barMoney,sumLines,type ReportRow} from "./stock-report";
import {useCurrencyNames} from "../../lib/currency-names";
import {SheetActions,SheetTable,type Sheet} from "../office-reports/OfficeReports";
import {facilityToday,showDate} from "../../lib/facility-profile";

type Answer=Record<string,unknown>;
export const REPORT_TABS=["stock","usage","expiry","requests","buying"] as const;
type Tab=typeof REPORT_TABS[number];
const TAB_WORDS:Record<Tab,[string,string]>={stock:["Stock","Stock"],usage:["Usage","Consommation"],expiry:["Expiry","Péremption"],requests:["Requests","Demandes"],buying:["Buying","Achats"]};
/** The name of a band of the expiry report. The hospital chooses its limits, so the days are read from the code: DAYS_30, DAYS_31_90. */
const expiryBand=(code:string,fr:boolean)=>{
 const d=/^DAYS_(\d+)(?:_(\d+))?$/.exec(code);
 return code==="EXPIRED"?fr?"Périmé":"Expired":!d?code:d[2]?d[1]+(fr?" à ":" to ")+d[2]+(fr?" jours":" days"):d[1]+(fr?" jours":" days");
};
const ABC_WORDS:Record<string,string>={A:"A (80%)",B:"B (15%)",C:"C (5%)"};
const rowsOf=(v:unknown):ReportRow[]=>Array.isArray(v)?v as ReportRow[]:[];

/** Stock reports in tabs. */
export function StockReportTabs({lang}:{lang:Lang}){
 useCurrencyNames();
 const fr=lang==="fr",t=(en:string,f:string)=>fr?f:en;
 const [tab,setTab]=useState<Tab>("stock");const unitName=useStockUnitNames(true,lang);
 const [got,setGot]=useState<{tab:Tab;value:Answer|null;why:Unread|null}|null>(null);
 useEffect(()=>{let live=true;
  void ask(askOnce<Answer>("M22/stores/office/reports/"+tab)).then(a=>{if(live)setGot({tab,value:a.value,why:a.why??null});});
  return()=>{live=false;};},[tab]);
 const now=got?.tab===tab?got:null,a=now?.value??null;
 const count=(v:unknown)=>v===null||v===undefined?"—":new Intl.NumberFormat(fr?"fr-FR":"en-GB").format(Number(v));
 const money=(v:unknown)=>sumLines(rowsOf(v),(n,c)=>stockMoney(n,c,lang))||"—";
 const tile=(key:string,icon:Kpi["icon"],label:string,value:string,sub?:string,tone?:Kpi["tone"]):Kpi=>({key,icon,label,value,sub,tone});
 const none=<Line>{t("Nothing recorded yet.","Rien d’enregistré pour le moment.")}</Line>;
 /** Every number of the charts also stands in one table, for reading, printing and exporting. again: the same numbers are already in it. */
 const lines:string[][]=[];
 const card=(id:string,title:string,data:[string,number][],draw:(d:[string,number][])=>ReactNode,write:(n:number)=>string=count,again=false)=>{if(!again)for(const [k,v] of data)lines.push([title,k,write(v)]);
  return <Card id={"stock-report-"+id} title={title}>{data.some(x=>x[1]>0)?draw(data):none}</Card>;};
 const worth=(v:unknown,name?:(x:string)=>string)=>barsOf(rowsOf(v),"valueMinor",name);
 const show=(v:unknown)=>barMoney(rowsOf(v),(n,c)=>stockMoney(n,c,lang));
 let kpis:Kpi[]=[],body:ReactNode=null;
 if(a){
  if(tab==="stock"){
   const cls=(x:string)=>stockClassName(x,lang),byCat=t("Value by category","Valeur par catégorie"),byStore=t("Value by store","Valeur par magasin"),abc=t("ABC by value: number of items","ABC par valeur : nombre d’articles"),idle=t("Highest value with no issue","Plus forte valeur sans sortie");
   kpis=[tile("value",Coins,t("Stock value","Valeur du stock"),money(a.stockValue),t("at batch cost","au coût du lot"),"ok"),tile("items",Box,t("Items","Articles"),count(a.items)),
    tile("low",ShoppingCart,t("Low stock","Stock bas"),count(a.lowStock),undefined,"warn"),tile("idle",ZapOff,t("No issue yet","Jamais sorti"),count(a.noIssueYet),t("slow or dead stock","stock lent ou dormant"))];
   body=<><div className={css.grid}>
    {card("category",byCat,worth(a.byCategory,cls),d=><StockRing label={byCat} data={d} show={show(a.byCategory)}/>,show(a.byCategory))}
    {card("store",byStore,worth(a.byStore),d=><Bars label={byStore} data={d} show={show(a.byStore)}/>,show(a.byStore))}
    {card("abc",abc,barsOf(rowsOf(a.abc),"count",x=>ABC_WORDS[x]??x),d=><Cols label={abc} data={d}/>)}
    {card("idle",idle,worth(a.highestValueNoIssue),d=><Bars label={idle} data={d} show={show(a.highestValueNoIssue)}/>,show(a.highestValueNoIssue))}</div>
    {Number(a.batchesWithoutCost??0)>0&&<Line>{t("Batches with no recorded cost, not counted in the value: ","Lots sans coût enregistré, non comptés dans la valeur : ")+count(a.batchesWithoutCost)}</Line>}</>;
  }else if(tab==="usage"){
   const rows=rowsOf(a.byDepartment).filter(r=>r.valueMinor!=null),lost=(a.losses??{}) as Answer,by=t("Consumption by department","Consommation par service"),share=t("Share","Répartition");
   const since=new Date(String(a.since)+"T12:00:00Z"),day=Number.isNaN(since.getTime())?"":new Intl.DateTimeFormat(fr?"fr-FR":"en-GB",{day:"numeric",month:"long",timeZone:"UTC"}).format(since);
   const unpriced=rowsOf(a.byDepartment).filter(r=>r.valueMinor==null).reduce((n,r)=>n+Number(r.units??0),0);
   kpis=[tile("issued",Truck,t("Issued value","Valeur sortie"),money(rows),day?t("since ","depuis le ")+day:undefined),tile("served",Hospital,t("Departments served","Services servis"),count(new Set(rowsOf(a.byDepartment).map(r=>r.label)).size)),
    tile("lost",TrendingDown,t("Losses","Pertes"),money(lost.values),t("this month","ce mois"),"urg")];
   body=<><div className={css.grid}>
    {card("usage",by,worth(rows,unitName),d=><Bars label={by} data={d} show={show(rows)}/>,show(rows))}
    {card("share",share,worth(rows,unitName),d=><StockRing label={share} data={d} show={show(rows)}/>,show(rows),true)}</div>
    {unpriced>0&&<Line>{t("Units issued with no recorded cost, not counted in the value: ","Unités sorties sans coût enregistré, non comptées dans la valeur : ")+count(unpriced)}</Line>}</>;
  }else if(tab==="expiry"){
   const by=t("Value at risk by expiry date","Valeur à risque par date de péremption"),name=(x:string)=>expiryBand(x,fr),days=(Array.isArray(a.bandDays)?a.bandDays:[30,90,180]).map(Number),first=days[0],last=days[days.length-1];
   kpis=[tile("batches",CalendarClock,t("Batches at risk","Lots à risque"),count(a.batchesAtRisk),undefined,"warn"),tile("risk",Coins,t("Value at risk","Valeur à risque"),money(a.valueAtRisk),undefined,"urg"),
    tile("gone",Trash2,t("Destroyed","Détruit"),money(a.destroyedThisYear),t("this year","cette année"))];
   for(const [k,v] of worth(a.byExpiry,name))lines.push([by,k,show(a.byExpiry)(v)]);
   body=<><Card id="stock-report-expiry" title={by}>{worth(a.byExpiry,name).some(x=>x[1]>0)?<Cols label={by} data={worth(a.byExpiry,name)} show={show(a.byExpiry)}/>:none}
    <Line>{days.length>1?t(`Action: use first or transfer (${first+1} to ${last} days), return to the supplier (within ${first} days), dispose (expired).`,`Action : utiliser d’abord ou transférer (${first+1} à ${last} jours), retourner au fournisseur (sous ${first} jours), détruire (périmé).`)
     :t(`Action: return to the supplier (within ${first} days), dispose (expired).`,`Action : retourner au fournisseur (sous ${first} jours), détruire (périmé).`)}</Line></Card></>;
  }else if(tab==="requests"){
   const status=(x:string)=>OFFICE_STATUS[lang][x as keyof (typeof OFFICE_STATUS)["en"]]??x,st=t("By status","Par état"),dep=t("By department","Par département");
   kpis=[tile("all",ClipboardList,t("Requests","Demandes"),count(a.requests)),tile("waiting",Clock,t("Waiting","En attente"),count(a.waiting),undefined,"warn"),
    tile("fill",Percent,t("Fill rate","Taux de service"),a.fillRatePercent==null?"—":Math.round(Number(a.fillRatePercent))+" %",t("issued against approved","servi sur approuvé"),"ok"),tile("urgent",Zap,t("Urgent","Urgent"),count(a.urgent),undefined,"urg")];
   body=<div className={css.grid}>{card("status",st,barsOf(rowsOf(a.byStatus),"count",status),d=><StockRing label={st} data={d}/>)}{card("department",dep,barsOf(rowsOf(a.byDepartment),"count",unitName),d=><Bars label={dep} data={d}/>)}</div>;
  }else{
   const sup=t("Ordered by supplier","Commandé par fournisseur"),time=t("On time delivery, %","Livraison à temps, %"),used=t("Budget used, %","Budget utilisé, %"),pc=(n:number)=>Math.round(n)+" %";
   kpis=[tile("orders",ReceiptText,t("Orders","Commandes"),count(a.orders),money(a.ordered)),tile("approval",CheckCheck,t("Waiting approval","En attente d’approbation"),count(a.waitingApproval),undefined,"warn"),
    tile("invoices",FileCheck,t("Invoices not matched","Factures non rapprochées"),count(a.invoicesNotMatched))];
   body=<div className={css.grid}>{card("supplier",sup,worth(a.bySupplier),d=><Bars label={sup} data={d} show={show(a.bySupplier)}/>,show(a.bySupplier))}
    {card("time",time,barsOf(rowsOf(a.onTime),"percent"),d=><Cols label={time} data={d} show={pc}/>,pc)}{card("budget",used,barsOf(rowsOf(a.budgetUsed),"percent"),d=><Bars label={used} data={d} show={pc}/>,pc)}</div>;
  }
 }
 // The service fixes what each tab covers; the page says it instead of offering a period that would change nothing.
 const today=showDate(facilityToday()+"T12:00:00Z",lang),covers:Record<Tab,string>={stock:t("The stock of today, ","Le stock du ")+today,usage:t("From the first day of last month; losses of this month","Depuis le premier jour du mois dernier ; pertes de ce mois"),
  expiry:t("Batches in stock today, ","Lots en stock le ")+today,requests:t("Every request since the start","Toutes les demandes depuis le début"),buying:t("Every order that was not cancelled, since the start","Toutes les commandes non annulées, depuis le début")};
 const sheet:Sheet={title:t("Stock report: ","Rapport des stocks : ")+TAB_WORDS[tab][fr?1:0],cols:[t("Figure","Chiffre"),t("Line","Ligne"),t("Value","Valeur")],
  rows:[...kpis.map(k=>[String(k.label),k.sub?String(k.sub):"—",String(k.value)]),...lines],
  // On paper the key figures open the report; the table keeps them for the reader who exports it.
  figures:kpis.map(k=>({label:String(k.label),value:String(k.value),...(k.sub?{note:String(k.sub)}:{})}))};
 return <section aria-label={t("Charts","Graphiques")} data-stock-report={tab}>
  <Chips label={t("Charts","Graphiques")} items={REPORT_TABS.map(k=>({key:k,label:TAB_WORDS[k][fr?1:0]}))} active={tab} onChange={k=>setTab(k as Tab)}/>
  <Line>{t("What these figures cover: ","Ce que couvrent ces chiffres : ")+covers[tab]+"."}</Line>
  {a?<><Kpis label={TAB_WORDS[tab][fr?1:0]} items={kpis}/>{body}
   <Card id="stock-report-table" title={t("The same figures in a table","Les mêmes chiffres en tableau")}><SheetActions sheet={sheet} period={covers[tab]} lang={lang}/><SheetTable sheet={sheet}/></Card></>:<div style={HOME_WAIT}><Line>{unreadWords(now?now.why??"failed":null,fr)}</Line></div>}
 </section>;
}

/**
 * One page of the director's workspace (drawing 12). Reports: the reports to approve, the daily report, and the printouts of the period.
 */
import {useEffect,useState} from "react";
import {Check,Clock,Eye,MessageCircleQuestion,Plus,Printer,Send,X} from "lucide-react";
import {Btn,Card,Crumb,DocTable,Empty,Head,Kv,NcTable,NotConnected,Pill,Row,Table,Timeline} from "../../dashboards/dw/dw";
import {whatOf} from "../../../lib/audit/activity";
import {showTime} from "../../../lib/facility-profile";
import {displayValue} from "../../../lib/statistics/table.mjs";
import {Busy} from "../../statistics/ui";
import {PeriodPicker} from "../../statistics/PeriodPicker";
import {StateMessage} from "../../dashboards/kit";
import {DateInput} from "../../ui/DateInput";
import {fetchTwice,readTwice} from "../../../lib/read-again.mjs";
import {PAGE,type DRow,dmy,addDays,dayStart,summaryFigure,AttachmentsCard} from "./shared";
import {listReportTypes,listReports,type StatReport} from "../../../lib/statistics/reports";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {DecideCard} from "./DecideCard";
import {ReportFigures} from "./ReportFigures";
import type {Director} from "./context";

/**
 * The hospital's monthly reports (statistics) that wait for the director's approval, or that are approved and not sent yet. They are opened on
 * their own page, where the figures stand beside Approve and Return: nobody approves a report from this list without having seen it.
 */
function MonthlyReports({w,quiet}:{w:Director;/** Another list of this card has lines: no "nothing waits" under it. */quiet:boolean}){
 const {tr,L,personName,approvalCols,printList}=w;
 const [read,setRead]=useState<{rows:StatReport[];names:Record<string,string>;more:boolean}|"off"|"failed"|null>(null),[turn,setTurn]=useState(0);
 useEffect(()=>{
  const c=new AbortController(),twice=<T extends {status:number}>(read:()=>Promise<T>)=>readTwice(read,{stopped:()=>c.signal.aborted});
  void Promise.all([twice(()=>listReports({status:"READY",size:50},{signal:c.signal})),twice(()=>listReports({status:"APPROVED",size:50},{signal:c.signal})),listReportTypes({signal:c.signal})])
   .then(([ready,approved,types])=>{
    if(c.signal.aborted)return;
    if(!ready.ok||!approved.ok){const f=ready.ok?approved:ready;setRead(!f.ok&&(f.status===401||f.status===403)?"off":"failed");return;}
    setRead({rows:[...ready.data.items,...approved.data.items],more:ready.data.total>ready.data.items.length||approved.data.total>approved.data.items.length,
     names:Object.fromEntries((types.ok?types.data:[]).map(x=>[x.key,String((L==="fr"?x.fr:x.en)??"")]))});
   }).catch(()=>{if(!c.signal.aborted)setRead("failed");});
  return()=>c.abort();
 },[L,turn]);
 if(read===null)return <Busy/>;
 // Without the right to read them this job has no monthly report to approve: the other list says what waits.
 if(read==="off")return quiet?null:<Empty>{tr("No report waiting.","Aucun rapport en attente.")}</Empty>;
 if(read==="failed")return <StateMessage kind="unavailable" lang={L} message={tr("The monthly reports could not be read.","Les rapports mensuels n’ont pas pu être lus.")}
  retryLabel={tr("Try again","Réessayer")} onRetry={()=>{setRead(null);setTurn(n=>n+1);}}/>;
 if(!read.rows.length)return quiet?null:<Empty>{tr("No report waiting.","Aucun rapport en attente.")}</Empty>;
 return <><Row>{printList(tr("Monthly reports waiting","Rapports mensuels en attente"),[tr("Report","Rapport"),tr("Period","Période"),tr("Prepared by","Préparé par"),tr("State","État")],
   read.rows.map(x=>[read.names[x.reportType]||whatOf(x.reportType,L),dmy(x.periodStart)+" – "+dmy(x.periodEnd),personName(x.preparedBy),x.status==="READY"?tr("Waiting","En attente"):tr("Approved, not sent yet","Approuvé, pas encore envoyé")]),
   undefined,tr("Print the monthly reports list","Imprimer la liste des rapports mensuels"))}</Row>
  <Table cols={approvalCols} rows={read.rows.map(x=>({key:x.id,
  cells:[<><b>{read.names[x.reportType]||whatOf(x.reportType,L)}</b><small>{dmy(x.periodStart)+" – "+dmy(x.periodEnd)}</small></>,"—",personName(x.preparedBy),
   x.status==="READY"?<Pill key="s" tone="warn" icon={Clock}>{tr("Waiting","En attente")}</Pill>:<Pill key="s" tone="ok" icon={Check}>{tr("Approved, not sent yet","Approuvé, pas encore envoyé")}</Pill>,
   <Btn key="o" icon={Eye} label={x.status==="READY"?tr("Review","Examiner"):tr("Open","Ouvrir")} href={screenPath("M28-S24")+"?report="+encodeURIComponent(x.id)}/>]}))}/>
  {read.more&&<p className="fnote">{tr("The first 50 of each state are shown.","Les 50 premiers de chaque état sont affichés.")}</p>}</>;
}

export function reportsPage(w:Director){
 const {sv,outReports,tr,rpOne,doc,today,todaySum,day,period,L,m,cur,notRead,inbox,incidents,lowStock,stockShort,dayRows,key,go,mayDecide,form_,personName,tick,more,periodItem,periodBar,
  belowPar,figureDoc,perRows,staffReady,staffSummary,range,zone,dialog,kindWord,apTitle,listBar,approvalCols,financeDoc,financeReady,openFor,gov,refusal,reread,rpStep,choice,setChoice,
  reportDay,setReportDay,dailyDay}=w;
 /** The last step of a report that was approved here: it has left the hospital. */
 const markSent=(x:DRow)=>openFor({title:tr("Mark sent","Marquer envoyé"),intro:String(x.title??"")+" · "+String(x.destination??""),submit:tr("Save","Enregistrer"),fields:[],
  run:()=>gov("reports/"+String(x.reportId)+"/sent",{expectedVersion:x.version}).then(e=>e?refusal(e):reread())});
 const rpRows=sv("rp",Array.isArray(outReports)?outReports:[],x=>String(x.title??""));
 const rpWord=(x:DRow)=>x.state==="WAITING"?tr("Waiting","En attente")
  :x.state==="APPROVED"?tr("Approved","Approuvé"):x.state==="SENT"?tr("Sent","Envoyé"):tr("Refused","Refusé");
 const rpState=(x:DRow)=><Pill tone={x.state==="WAITING"?"warn":x.state==="REFUSED"?"urg":"ok"} icon={x.state==="WAITING"?Clock:x.state==="REFUSED"?X:Check}>
  {rpWord(x)}</Pill>;
 const rp=rpOne();
 const rpPeriod=(x:DRow)=>dmy(x.periodFrom)+" – "+dmy(x.periodTo);
 const rpName=rp?String(rp.title??tr("Report","Rapport")):tr("Report","Rapport");
 /** The drawn daily report: the day's money, what waits, the open incidents and the items that are short; then the day's activity. What was not read says so.
  *  For a past day (the date chosen beside the button) the money and the activity are those of that day. What waits, the open incidents and the short
  *  stock are known only as they stand now, so a past day's report leaves them out and says so: today's state is never printed under another date. */
 const past=dailyDay!==today;
 const dailyReport=()=>doc(tr("Daily report","Rapport journalier")+" · "+dmy(dailyDay),<><DocTable head={[tr("Item","Élément"),tr("Value","Valeur")]} rows={[
  [past?tr("Money received that day","Encaissements de ce jour"):tr("Money received today","Encaissements du jour"),summaryFigure(todaySum,"receivedMinor",L)??(Array.isArray(todaySum)?m(0,cur):notRead)],
  [past?tr("Paid back to patients that day","Remboursé aux patients ce jour-là"):tr("Paid back to patients today","Remboursé aux patients ce jour"),Array.isArray(todaySum)&&todaySum.some(x=>x.paidBackMinor==null)?tr("Not recorded","Non enregistré"):summaryFigure(todaySum,"paidBackMinor",L)??(Array.isArray(todaySum)?m(0,cur):notRead)],
  ...(past?[]:[
  [tr("Requests waiting","Demandes en attente"),inbox&&typeof inbox==="object"?String(inbox.items.length)+(/* One source gives at most 100 requests (ApprovalsInbox.LIMIT): at that number there may be more. */[...new Set(inbox.items.map(x=>x.source))].some(k=>inbox.items.filter(x=>x.source===k).length>=100)?"+":""):notRead],
  [tr("Incidents open","Incidents ouverts"),Array.isArray(incidents)&&incidents.open!==null?String(incidents.open):notRead],
  [tr("Ward cupboards below their level","Armoires de service sous leur seuil"),lowStock===null?notRead:String(lowStock)],
  [tr("Store items at or below their reorder level","Articles du magasin au seuil ou en dessous"),typeof stockShort.stores==="number"?String(stockShort.stores):notRead],
  [tr("Medicines at or below their reorder level","Médicaments au seuil ou en dessous"),typeof stockShort.medicines==="number"?String(stockShort.medicines):notRead]])]}/>
  <DocTable head={[past?tr("Activity of the day","Activité de la journée"):tr("Activity today","Activité du jour"),tr("Value","Valeur")]}
   rows={dayRows.filter(r=>r.breakdown===""&&r.status!=="NOT_CAPTURED").map(r=>[r.indicator,displayValue(r,L)])}/>
  {past&&<p className="note">{tr("A report of a past day: the requests waiting, the open incidents and the stock below its level are known only as they stand today, and are not printed here.",
   "Rapport d’un jour passé : les demandes en attente, les incidents ouverts et le stock sous son seuil ne sont connus que dans leur état d’aujourd’hui, et ne sont pas imprimés ici.")}</p>}
  {day.failed.length>0&&<p className="note">{past?tr("Part of that day’s activity could not be read.","Une partie de l’activité de ce jour n’a pas pu être lue.")
   :tr("Part of today’s activity could not be read.","Une partie de l’activité du jour n’a pas pu être lue.")}</p>}</>);
 return key?<>
  <Crumb items={[{label:PAGE.reports[L],go:()=>go("reports")}]} current={rpName}/>
  <Head icon={PAGE.reports.icon} title={rpName} sub={rp?String(rp.destination??"")+" · "+rpPeriod(rp):""}>{rp&&rpState(rp)}
   {rp?.state==="WAITING"&&mayDecide&&<Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/>}
   {rp?.state==="APPROVED"&&mayDecide&&<Btn primary icon={Send} label={tr("Mark sent","Marquer envoyé")} onClick={()=>markSent(rp)}/>}
   <Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!rp}
    onClick={()=>rp
     &&doc(rpName,
      <DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]}
       rows={[[tr("Report","Rapport"),rpName],[tr("To","À"),String(rp.destination??"")],[tr("Period","Période"),rpPeriod(rp)],
        [tr("Asked by","Par"),personName(rp.createdBy)],[tr("State","État"),rpWord(rp)]]}/>)}/></Head>
  <div className="home2">
   <div>
    <Card title={tr("Request","Demande")} id="rp-req">
     {outReports===null?<Busy/>
      :rp
      ?<Kv rows={[[tr("Report","Rapport"),rpName],[tr("To","À"),String(rp.destination??"")],[tr("Period","Période"),rpPeriod(rp)],
       [tr("Asked by","Par"),personName(rp.createdBy)],[tr("State","État"),rpState(rp)]]}/>
      :!Array.isArray(outReports)?<NotConnected title={tr("Not read","Non lu")} why={tr("The reports could not be read.","Les rapports n’ont pas pu être lus.")}/>
      :<Empty>{tr("This report is not in the list read.","Ce rapport n’est pas dans la liste lue.")}</Empty>}
    </Card>
    {/* The decision stands under the report, as on the Approvals page; "Mark sent" follows in the heading once it is approved. */}
    <DecideCard key={key} back={()=>go("reports")} open={rp?.state==="WAITING"&&mayDecide?{title:rpName,canRefuse:true,keepsNote:true,askOwnPay:false,version:rp.version,
     yes:{label:tr("Approve","Approuver"),icon:Check},send:(approve,note,_pay,id)=>rpStep(approve?"approve":"refuse",note,id)}:null}/>
   </div>
   <div>
    <Card title={tr("History","Historique")} id="rp-h">
     <Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")}
      items={rp
       ?[{key:"c",what:tr("Asked","Demandé"),meta:personName(rp.createdBy)+" · "+showTime(String(rp.createdAt??""))},
        ...(rp.decidedAt
         ?[{key:"d",what:rp.state==="REFUSED"?tr("Refused","Refusé"):tr("Approved","Approuvé"),meta:personName(rp.decidedBy)+" · "+showTime(String(rp.decidedAt))}]:[]),
        ...(rp.sentAt?[{key:"s",what:tr("Sent","Envoyé"),meta:personName(rp.sentBy)+" · "+showTime(String(rp.sentAt))}]:[])]
       :[]}/>
    </Card>
    <AttachmentsCard reg="director-reports" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/>
    <Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></div>
  </div>
 </>
  :<>
   <Head icon={PAGE.reports.icon} title={PAGE.reports[L]}
    sub={tr("Documents first. A report leaves the hospital only after approval.","Un rapport ne sort qu’après approbation.")}>
    {more("reports",[periodItem])}</Head>
   {/* A report is always about a period: the choice stands open here, not behind "More". */}
   {periodBar||<div className="cx-card"><PeriodPicker id="dr-period" value={choice} onChange={setChoice}/></div>}
   <Card title={tr("Documents","Documents")} id="rp-docs"><Row>
    {/* The day of the daily report: today, or any day before it. The other documents follow the period chosen above. */}
    <label className="fsel" htmlFor="rp-day">{tr("Day of the daily report","Jour du rapport journalier")}
     <DateInput id="rp-day" type="date" max={today||undefined} value={reportDay||today} onChange={e=>setReportDay(e.target.value&&e.target.value<today?e.target.value:"")}/></label>
    <Btn icon={Printer} label={past?tr("Daily report of ","Rapport journalier du ")+dmy(dailyDay):tr("Daily report","Rapport du jour")} onClick={dailyReport}
     disabled={day.loading||todaySum===null||!past&&(inbox===null||incidents===null||belowPar===null||stockShort.stores===null||stockShort.medicines===null)}/>
    <Btn icon={Printer} label={tr("Activity report","Rapport d’activité")} onClick={()=>figureDoc(tr("Activity report","Rapport d’activité"),perRows)}
     disabled={period.loading} why={!period.loading&&!perRows.length?tr("No activity figure could be read for this period.","Aucun chiffre d’activité n’a pu être lu pour cette période."):undefined}/>
    <Btn icon={Printer} label={tr("Finance summary","Synthèse financière")} onClick={financeDoc}
     disabled={!financeReady}/>
    <Btn icon={Printer} label={tr("Staff summary","Synthèse du personnel")} disabled={!staffReady} onClick={staffSummary}/>
    {/* The two reads give what the signed-in person decided, nobody else's decisions: the paper is named for what it holds. */}
    <Btn icon={Printer} label={tr("My decisions","Mes décisions")} disabled={!range||!zone}
     onClick={()=>{if(!range||!zone)return;const q="?from="+encodeURIComponent(dayStart(range.from,zone))+"&to="+encodeURIComponent(dayStart(addDays(range.to,1),zone));
      const get=(u:string)=>fetchTwice(u,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"})
       .then(r=>r.status===200?r.body:null) as Promise<{items?:DRow[]}|null>;
      /* Operations decisions (governance, M19, M21, M22) and HR decisions (M24, through the HR api with the viewer's HR sign-in), in time order. */
      void Promise.all([get("/api/operations/proxy/governance/decisions"+q),get("/api/hr/proxy/decisions/mine"+q)]).then(([ops,hr])=>{
       const b=ops&&Array.isArray(ops.items)
        ?{items:[...ops.items,...(hr&&Array.isArray(hr.items)?hr.items:[])].sort((x,y)=>String(x.decidedAt??"").localeCompare(String(y.decidedAt??"")))}:null;
       if(!b
        ||!Array.isArray(b.items)){
         dialog(tr("My decisions","Mes décisions"),
          <NotConnected title={tr("Not read","Non lu")} why={tr("Your decisions could not be read.","Vos décisions n’ont pas pu être lues.")}/>);
         return;}
       const hrRead=!!hr&&Array.isArray(hr.items);
       /* A governance line holds only the internal number of its record, so its kind is printed in words. */
       doc([tr("My decisions","Mes décisions"),w.state.person?.name].filter(Boolean).join(" · "),
        <>
         {!hrRead&&<p className="note" data-hr-unread>
          {tr("Your staff (HR) decisions could not be read: this paper holds your operations decisions only.",
           "Vos décisions du personnel (RH) n’ont pas pu être lues : ce document ne contient que vos décisions des opérations.")}
         </p>}
         <DocTable head={[tr("When","Quand"),tr("Kind","Type"),tr("Request","Demande"),tr("Decision","Décision")]}
          rows={b.items.map(x=>[showTime(String(x.decidedAt??"")),kindWord(x),x.source==="GOV"?"—":apTitle(x),whatOf(String(x.decision??""),L)])}/>
       </>,dmy(range.from)+" – "+dmy(range.to));});}}/>
   </Row></Card>
   <Card title={tr("Reports waiting to leave","Rapports en attente")} id="rp-wait" extra={Array.isArray(outReports)&&outReports.length>0&&w.printList(tr("Reports waiting to leave","Rapports en attente"),
    [tr("Report","Rapport"),tr("To","À"),tr("Period","Période"),tr("Asked by","Par"),tr("State","État")],
    rpRows.map(x=>[String(x.title??""),String(x.destination??""),rpPeriod(x),personName(x.createdBy),rpWord(x)]))}>
    {Array.isArray(outReports)&&outReports.length>0&&listBar("rp",rpRows.length,outReports.length)}
    {outReports===null?<Busy/>:Array.isArray(outReports)?(rpRows.length===0?outReports.length>0?<Empty>{tr("Nothing matches.","Rien ne correspond.")}</Empty>:null
     :<Table cols={approvalCols}
      rows={rpRows.map(x=>({key:String(x.reportId),
       cells:[<><b>{String(x.title??"")}</b><small>{String(x.destination??"")}</small></>,"—",<span key="b">{personName(x.createdBy)}</span>,
        <span key="s">{rpState(x)}</span>,<Btn key="o" icon={Eye} label={tr("Review","Examiner")} onClick={()=>go("reports",String(x.reportId))}/>]}))}/>)
     :<NcTable cols={approvalCols} why={tr("The reports could not be read.","Les rapports n’ont pas pu être lus.")}/>}
    <MonthlyReports w={w} quiet={!Array.isArray(outReports)||outReports.length>0}/></Card>
   <ReportFigures w={w}/></>;
}

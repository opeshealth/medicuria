/**
 * One page of the director's workspace (drawing 12). My work: the figures of the day, what waits for a decision, what needs attention,
 * and the closings of the last days.
 */
import {Banknote,BedDouble,CalendarClock,Eye,FileText,Megaphone,Play,Shield,ShieldAlert,SquareCheck,Users} from "lucide-react";
import {CriticalAlert,StateMessage} from "../../dashboards/kit";
import {Alerts,Banner,Bars,Btn,Card,Due,Empty,Kpis,NcTable,NotConnected,Table,type Kpi} from "../../dashboards/dw/dw";
import {PageMore} from "../../dashboards/doctor/PageMore";
import {askForAttendance} from "../../app-shell/HomeOrWorkday";
import {HomeUrgentAlerts} from "../../notifications/HomeUrgentAlerts";
import {DischargesWaiting} from "../../billing-and-cashier/DischargesWaiting";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {departmentName} from "../../../lib/service-names";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {displayValue} from "../../../lib/statistics/table.mjs";
import {Busy} from "../../statistics/ui";
import {type View,type DRow,PAGE,MENUS,TITLE,rowOf,num,bucketsOf,dmy,summaryFigure,closingsByDay,currencyDigits,moneyOf,MASS_CASUALTY} from "./shared";
import {inOrder} from "./home-tiles";
import {alsoWaiting,alsoWaitingLines,alsoTotal,alsoNone} from "./AlsoWaiting";
import type {Director} from "./context";

export function homePage(w:Director){
 const {inbox,tr,rostersWaiting,inboxRows,unreadSources,day,monRows,L,areaState,month,actions,complaints,lowStock,stockShort,role,state,belowPar,go,myDelegation,askedRole,today,
  noFigure,yesterdaySum,shown,kpi,dayRows,incidents,emergency,closings,zone,waiting,alertLevel,orUnrecorded,openPage,homeTiles}=w;
 /* What waits outside the approvals inbox (settings, heads of department, staff changes, monthly reports, account entries, erasure requests,
    evidence exports, recovery plans): counted with the inbox, listed under it, and "nothing waits" is said only when all of them are zero. */
 const also=alsoWaiting(w,"home"),alsoLines=alsoWaitingLines(w,also);
 const inboxBody=(cols:string[],most?:number)=>inbox===null?<Busy/>
  :inbox==="denied"||inbox==="unavailable"?<NcTable cols={cols} why={tr("The approvals inbox could not be read.","La boîte d’approbations n’a pas pu être lue.")}/>:<>
   {rostersWaiting>0&&<Banner icon={Users} title={tr("Rosters waiting for approval","Plannings en attente d’approbation")}
    action={<Btn icon={Eye} label={tr("Review the rosters","Examiner les plannings")} onClick={()=>go("approvals")}/>}>{rostersWaiting}</Banner>}
   {inbox.items.length>0?<Table cols={cols} rows={inboxRows(waiting).slice(0,most)}/>
    :rostersWaiting>0||!alsoNone(also)?null:<Empty>{tr("Nothing is waiting for your decision.","Rien n’attend votre décision.")}</Empty>}
   {unreadSources}</>;
 /** Under the requests of the inbox, also when the inbox itself could not be read: one line per other kind of decision that waits. */
 const alsoBody=alsoLines&&<div id="dr-also" role="group" aria-label={tr("Also waiting","Attend aussi")}>
  <p className="fnote">{tr("Also waiting, decided on their own pages:","Attend aussi, décidé sur sa propre page :")}</p>{alsoLines}</div>;
 const quality=day.states.reduce((n,s)=>s.phase==="ready"?n+s.data.quality.reduce((m,q)=>m+(q.count>0?q.count:0),0):n,0);
 const bars=bucketsOf(monRows,"outpatient.consultations_completed","clinic").map(r=>[departmentName(r.dims.clinic,L)??r.dims.clinic,
  num(r)??0] as [string,number]).sort((a,b)=>b[1]-a[1]);
 const monthState=areaState(month,"outpatient");
 /* Drawn: "Next approval" opens the first request waiting; with none waiting, or while the inbox is not read, it opens the Approvals page. */
 const nextApproval=waiting[0]?.id!=null?String(waiting[0].id):null;
 /* Needs attention (drawn): statistics records to check, ward cupboards below their level (M22 par levels), short items of the store and medicines, overdue actions and open complaints
    (governance). Each source the server refuses or cannot send is named as not read, never counted as zero. */
 const lateActions=Array.isArray(actions)?actions.filter(x=>x.state==="OPEN"&&x.late===true).length:null;
 const waitingComplaints=Array.isArray(complaints)?complaints.filter(c=>c.state==="OPEN"||c.state==="ASSIGNED"):[];
 const openComplaints=Array.isArray(complaints)?waitingComplaints.length:null;
 /** One matter alone is opened itself; several open their list. */
 const onlyOne=(l:DRow[],id:string)=>l.length===1&&l[0][id]!=null?String(l[0][id]):null;
 /* The entries of the director's account that wait for a second person are a decision: they stand under "Waiting for your decision" (AlsoWaiting.tsx). */
 const attnItems:{id:string;title:string;n:number;href?:string;view?:View;/** The one record, when there is only one. */key?:string|null;part?:string}[]=[
  ...(lowStock?[{id:"attn-stock",title:tr("Ward cupboards below their level","Armoires de service sous leur seuil"),n:lowStock,view:"supplies" as View}]:[]),
  ...(typeof stockShort.stores==="number"&&stockShort.stores>0?[{id:"attn-stores",title:tr("Store items at or below their reorder level","Articles du magasin au seuil ou en dessous"),n:stockShort.stores,href:"/workforce/procurement/reorder"}]:[]),
  ...(typeof stockShort.medicines==="number"&&stockShort.medicines>0?[{id:"attn-medicines",title:tr("Medicines at or below their reorder level","Médicaments au seuil ou en dessous"),n:stockShort.medicines,href:screenPath("M13-S06")}]:[]),
  ...(lateActions?[{id:"attn-actions",title:tr("Overdue actions","Actions en retard"),n:lateActions,view:"followup" as View}]:[]),
  ...(openComplaints?[{id:"attn-complaints",title:tr("Complaints open","Réclamations ouvertes"),n:openComplaints,view:"quality" as View,key:onlyOne(waitingComplaints,"complaintId"),part:"complaint"}]:[]),
  ...(quality>0
   ?[{id:"stat-attention",title:tr("Statistics records to check","Dossiers de statistiques à vérifier"),n:quality,
    href:isNavigableStatus(state.statuses.M28)?screenPath("M28-S23"):undefined}]
   :[]),
 ].filter(a=>!a.view||MENUS[role].includes(a.view)); // as drawn: a job is not shown a matter whose page is not on its menu
 const notCounted=(n:unknown,module:string)=>n==="failed"||n==="unread"&&state.statuses[module]!=="off";
 /** A job is not told that a list was not read when the page of that list is not on its menu. */
 const sees=(v:View)=>MENUS[role].includes(v),gone=(v:View,read:unknown)=>read==="denied"&&!sees(v);
 const attnUnread=[...(!sees("supplies")?[]:[lowStock===null&&belowPar!==null&&!(belowPar==="denied"&&state.statuses.M22==="off")?tr("ward cupboards below their level","les armoires de service sous leur seuil"):"",
  // A part the hospital does not use has nothing to miss.
  notCounted(stockShort.stores,"M22")?tr("the store’s low stock","le stock bas du magasin"):"",notCounted(stockShort.medicines,"M13")?tr("the pharmacy’s low stock","le stock bas de la pharmacie"):""]),
  sees("followup")&&lateActions===null&&actions!==null?tr("overdue actions","les actions en retard"):"",
  sees("quality")&&openComplaints===null&&complaints!==null?tr("open complaints","les réclamations ouvertes"):"",
  alertLevel==="unavailable"?tr("the emergency level","le niveau d’urgence de l’hôpital"):""].filter(Boolean);
 /* Drawn: one line per matter (.due), its words, the number under them and "Open". */
 const attnBody=<>
  {attnItems.map(a=><Due key={a.id}
   action={a.view?<Btn icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go(a.view!,a.key??null,a.key?a.part??null:null)}/>:a.href?<Btn icon={Eye} label={tr("Open","Ouvrir")} href={a.href}/>:undefined}>
   <b>{a.title}</b><small className="tnum">{a.n}</small></Due>)}
  {day.loading||belowPar===null||stockShort.stores===null||stockShort.medicines===null||actions===null||complaints===null?<Busy/>:attnItems.length===0&&attnUnread.length===0&&<Empty>{tr("Nothing.","Rien.")}</Empty>}
  {attnUnread.length>0&&<NotConnected title={tr("Not read","Non lu")} why={tr("Not read: ","Non lu : ")+attnUnread.join(", ")+"."}/>}</>;
 /** Money given back is said beside the money received, never taken off it. */
 const backOf=(rows:unknown)=>Array.isArray(rows)&&rows.some(x=>Number((x as DRow).paidBackMinor)>0)?" · "+tr("paid back: ","remboursé : ")+summaryFigure(rows,"paidBackMinor",L==="fr"?"fr":"en"):"";
 /** A tile opens its page only when that page is on this job's menu. */
 const goTo=(v:View)=>MENUS[role].includes(v)?()=>go(v):undefined;
 /* Drawn as bars, oldest day first. Days in more than one currency cannot share a scale: they stay a table. */
 const moneyFive=(all:ReturnType<typeof closingsByDay>)=>{const five=all.slice(0,5).reverse(),code=five[0]?.currency;
  return five.every(c=>c.currency===code&&c.received!==null&&c.received>=0)
   ?<Bars items={five.map(c=>[c.day.slice(8,10)+"/"+c.day.slice(5,7),c.received??0] as [string,number])} empty="" fmt={v=>moneyOf(v,code,L==="fr"?"fr":"en")}/>
   :<Table cols={[tr("Day","Jour"),tr("Received","Encaissé")]}
    rows={five.map(c=>({key:c.day+c.currency,cells:[dmy(c.day),<span key="r" className="tnum">{orUnrecorded(c.received,c.currency)}</span>]}))}/>;};
 return <>
  {role==="acting"&&!myDelegation&&<Banner icon={ShieldAlert} title={tr("No delegation","Aucune délégation")}>
   {tr("You can read, not decide, until the director names you.","Vous pouvez lire, mais pas décider, tant que le directeur ne vous a pas désigné.")}</Banner>}
  {/* The drawing has no visible page title: the one h1 names the page "My work", as on the other drawn homes. */}
  <h1 id="my-work" className="visually-hidden">{tr("My work","Mon travail")}</h1>
  {/* The director is one of the few who may lower or end the alert, so it is said here for as long as it lasts. */}
  {(alertLevel==="ALERT"||alertLevel==="MASS_CASUALTY")&&<Alerts label={tr("Hospital emergency level","Niveau d’urgence de l’hôpital")}>
   <CriticalAlert id="dr-emergency" title={alertLevel==="ALERT"?tr("Major incident alert","Alerte incident majeur"):tr("Mass casualty declared","Afflux massif déclaré")}
    href={MASS_CASUALTY} actionLabel={tr("Open","Ouvrir")}/></Alerts>}
  <HomeUrgentAlerts lang={L==="fr"?"fr":"en"} href={"?view=notices"+(askedRole?"&role="+askedRole:"")}/>
  {/* Patients who cannot pay and wait in their bed: the director may let them leave. Drawn only when somebody waits. */}
  <DischargesWaiting lang={L==="fr"?"fr":"en"} digitsOf={currencyDigits}/>
  <div className="hero">
   <div className="greet"><span>{tr("Welcome back,","Bon retour,")}</span><b>{state.person?.name||state.user||PAGE.home[L]}</b>
    <span>{TITLE[role][L==="fr"?1:0]} · {today?today.split("-").reverse().join("/"):""}</span></div>
   <Btn primary icon={Play} label={tr("Next approval","Approbation suivante")} onClick={()=>go("approvals",nextApproval)}/>
   {goTo("announce")&&<Btn icon={Megaphone} label={tr("Announce to staff","Informer le personnel")} onClick={()=>go("announce")}/>}
   {goTo("reports")&&<Btn icon={FileText} label={tr("Daily report","Rapport du jour")} onClick={()=>go("reports")}/>}
   {/* The drawing does not show the director's own shifts and leave: they open from here, as on the ward and nurse homes. */}
   {isNavigableStatus(state.statuses.M24)&&<PageMore always lang={L==="fr"?"fr":"en"}
    items={[{key:"attendance",icon:CalendarClock,label:tr("My shifts and attendance","Mes postes et ma présence"),onClick:askForAttendance}]}/>}
  </div>
  <Kpis items={inOrder<Kpi>({WAITING:[
   inbox!==null&&inbox!=="denied"&&inbox!=="unavailable"
    ?{label:tr("Waiting for you","En attente de vous"),value:String(inbox.items.length+rostersWaiting+alsoTotal(also)),icon:SquareCheck,tone:"warn",go:()=>go("approvals")}
    :{label:tr("Waiting for you","En attente de vous"),icon:SquareCheck,...noFigure(inbox),go:()=>go("approvals")}],
   CASH_YESTERDAY:(gone("money",yesterdaySum)?[]:[(f=>f?{label:tr("Cash received yesterday","Encaissements d’hier"),value:f,icon:Banknote,tone:"ok",go:goTo("money"),
     hint:tr("Bills and deposits, all ways of payment","Factures et acomptes, tous modes de paiement")+backOf(yesterdaySum)}
    :{label:tr("Cash received yesterday","Encaissements d’hier"),icon:Banknote,...noFigure(yesterdaySum),go:goTo("money")})(summaryFigure(yesterdaySum,
     "receivedMinor",L==="fr"?"fr":"en")) as Kpi]),
   BEDS:shown([kpi(day,dayRows,"inpatient","inpatient.current_inpatients",tr("Beds occupied","Lits occupés"),BedDouble,
    // The tile opens the bed board, where each bed and its patient stand, for a job that may open it; else the activity figures as before.
    {go:isNavigableStatus(state.statuses.M04)?()=>openPage(screenPath("M04-S04")):goTo("activity")})]).map(k=>{
    const b=rowOf(dayRows,"inpatient.beds_in_service");return b&&num(b)!==null&&k.tone!=="off"?{...k,value:<>{k.value} / {displayValue(b,L)}</>}:k;}),
   SAFETY:(gone("quality",incidents)?[]:[(Array.isArray(incidents)
    ?(n=>({label:tr("Open safety matters","Incidents ouverts"),value:String(n),icon:Shield,...(n>0?{tone:"urg" as const}:{}),
     go:goTo("quality")}))(incidents.filter(i=>i.status==="OPEN"||i.status==="REPORTED"||i.status==="ASSIGNED").length
      +(emergency&&typeof emergency==="object"?emergency.pending:0))
    :{label:tr("Open safety matters","Incidents ouverts"),icon:Shield,...noFigure(incidents),go:goTo("quality")}) as Kpi]),
  },homeTiles)}/>
  <div className="home2"><div>
   <Card title={tr("Waiting for your decision","Votre décision")} id="dr-wait" extra={<Btn icon={Eye} label={tr("View all","Tout voir")} onClick={()=>go("approvals")}/>}>
    {inboxBody([tr("Request","Demande"),tr("Amount","Montant"),tr("Asked by","Par"),tr("State","État"),""],6)}{alsoBody}</Card>
   {monthState.kind!=="hide"&&<Card title={tr("Consultations by clinic this month","Consultations par service ce mois")} id="dr-dept">
    {monthState.kind==="loading"?<Busy/>
     :monthState.kind==="fail"
     ?<StateMessage kind={monthState.off?"unavailable":"error"} message={monthState.text} lang={L} onRetry={monthState.off?undefined:month.reload}
      retryLabel={tr("Try again","Réessayer")}/>
     :<Bars items={bars} empty={tr("No figure for this period.","Aucun chiffre pour cette période.")}/>}
   </Card>}
  </div><div>
    <Card title={tr("Needs attention","À traiter")} id="dr-attn">
     {attnBody}</Card>
    {!gone("money",closings)&&<Card title={tr("Money, last 5 days","Trésorerie, 5 jours")} id="dr-money5">
     {closings===null?<Busy/>:Array.isArray(closings)?(closingsByDay(closings,zone).length===0?<Empty>{tr("No closed till.","Aucune caisse clôturée.")}</Empty>
      :moneyFive(closingsByDay(closings,zone)))
      :<NotConnected title={tr("Not read","Non lu")} why={tr("The cashier’s daily closings could not be read.","Les clôtures journalières de la caisse n’ont pas pu être lues.")}/>}</Card>}
 </div></div></>;
}

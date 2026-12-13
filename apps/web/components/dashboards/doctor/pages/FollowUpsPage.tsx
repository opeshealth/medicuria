"use client";
/**
 * Follow-ups as drawn (2-doctor.html, menu "Follow-ups", 13 Dec 2026): head card with "Book follow-up", the four tiles (Due today, Coming up,
 * Missed — call them, Done), the Today / Upcoming / Missed / Done tabs, the list (Patient, Why, Due, Where it stands, Action), "Other follow-ups
 * screens" and the chart "Where follow-ups stand".
 *
 * No read exists yet for the follow-ups a doctor asked for (an appointment carries no purpose, so a follow-up cannot be told from any other
 * visit). Every drawn block is in place and says so in one line; nothing is counted. The existing waitlist screen stays beside this page.
 */
import {useState} from "react";
import Link from "next/link";
import {CalendarClock,CalendarPlus,CalendarX,CircleCheck,History,PieChart,User,MessageSquare,Clock,ListChecks,MousePointerClick} from "lucide-react";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,ThIcon,drawn} from "../DrawnPage";
import {DrawnChart,DrawnCharts,NotConnected,OtherScreens,drawnMore} from "../DrawnMore";
import {NoFigure,useOpenable,usePageLang,type Lang} from "./PageKit";

type Tab="today"|"upcoming"|"missed"|"done";
const TEXT={
 en:{title:"Follow-ups",line:"Patients you asked to see again, and what happens to each.",book:"Book follow-up",tiles:"Follow-ups",
  dueToday:"Due today",coming:"Coming up",missed:"Missed — call them",done:"Done",tabs:"Follow-up lists",today:"Today",upcoming:"Upcoming",missedTab:"Missed",doneTab:"Done",
  listToday:"Today follow-ups",listUpcoming:"Upcoming follow-ups",listMissed:"Missed follow-ups",listDone:"Done follow-ups",
  patient:"Patient",why:"Why",due:"Due",stands:"Where it stands",action:"Action",
  notYet:"Follow-ups are not connected yet: an appointment does not say that it is a follow-up, so this list cannot be filled from the appointments.",
  other:"Other follow-ups screens",charts:"Follow-up charts",chart:"Where follow-ups stand"},
 fr:{title:"Suivis",line:"Les patients que vous avez demandé à revoir, et ce qu’il advient de chacun.",book:"Programmer un suivi",tiles:"Suivis",
  dueToday:"Prévus aujourd’hui",coming:"À venir",missed:"Manqués — à appeler",done:"Faits",tabs:"Listes de suivis",today:"Aujourd’hui",upcoming:"À venir",missedTab:"Manqués",doneTab:"Faits",
  listToday:"Suivis du jour",listUpcoming:"Suivis à venir",listMissed:"Suivis manqués",listDone:"Suivis faits",
  patient:"Patient",why:"Motif",due:"Prévu",stands:"Où en est-il",action:"Action",
  notYet:"Les suivis ne sont pas encore reliés : un rendez-vous ne dit pas qu’il s’agit d’un suivi, cette liste ne peut donc pas être remplie à partir des rendez-vous.",
  other:"Autres écrans des suivis",charts:"Graphiques des suivis",chart:"Où en sont les suivis"},
} as const;

export function FollowUpsPage({lang:asked}:{lang?:Lang}){
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const [tab,setTab]=useState<Tab>("today");
 const bookHref=open("M02-S01");
 const list={today:t.listToday,upcoming:t.listUpcoming,missed:t.listMissed,done:t.listDone}[tab];
 return <div className={drawnMore.page} data-drawn-follow-ups="">
  <DrawnHead icon={History} title={t.title} line={t.line} id="fu-title" actions={bookHref&&<Link href={bookHref+"?book=1"} prefetch={false} className={"button-primary "+drawn.headAction}><CalendarPlus aria-hidden="true"/>{t.book}</Link>}/>
  <DrawnStrip label={t.tiles} tiles={[
   {key:"today",icon:CalendarClock,label:t.dueToday,value:<NoFigure lang={lang}/>},
   {key:"coming",icon:CalendarPlus,label:t.coming,value:<NoFigure lang={lang}/>},
   {key:"missed",icon:CalendarX,label:t.missed,value:<NoFigure lang={lang}/>},
   {key:"done",icon:CircleCheck,label:t.done,value:<NoFigure lang={lang}/>},
  ]}/>
  <DrawnTabs idPrefix="fu" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"today",label:t.today,icon:CalendarClock},{key:"upcoming",label:t.upcoming,icon:CalendarPlus},{key:"missed",label:t.missedTab,icon:CalendarX},{key:"done",label:t.doneTab,icon:CircleCheck}]}/>
  <div id={"fu-panel-"+tab} role="tabpanel" aria-labelledby={"fu-tab-"+tab}>
   <DrawnCard icon={History} title={list} titleId="fu-list-h">
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{list}</caption>
     <thead><tr><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={MessageSquare}/>{t.why}</th><th scope="col"><ThIcon icon={Clock}/>{t.due}</th>
      <th scope="col"><ThIcon icon={ListChecks}/>{t.stands}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody/>
    </table></div>
    <NotConnected>{t.notYet}</NotConnected>
   </DrawnCard>
  </div>
  <OtherScreens label={t.other} ids={["M04-S06","M04-S07"]} lang={lang}/>
  <DrawnCharts label={t.charts}><DrawnChart icon={PieChart} title={t.chart} data-chart="stands"><NotConnected>{t.notYet}</NotConnected></DrawnChart></DrawnCharts>
 </div>;
}
export default FollowUpsPage;

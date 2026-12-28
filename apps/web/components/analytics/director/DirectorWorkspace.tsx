"use client";
/**
 * The drawn director workspace (12-director.html) in the drawing's own markup and scoped sheet (.dw-12, via Dw12). The sidebar (role-nav.json, R38 drawn
 * entries) is the navigation: an item opens `?view=<id>` and this page follows the address. The job (hospital director, acting director, deputy for the
 * second signature) comes from the shell's role profile; `?role=acting|deputy` previews another. Every figure and list is a real read of the service that
 * owns it (statistics, HR, billing, stores, purchasing, incidents, governance, audit). A part the service refuses or cannot send says so in words, never as
 * zero; a person is a name, a state is a word, and no internal number is shown. An action acts on the record that was clicked. What the drawing does not
 * show but the hospital uses stands behind the "More" button of the page's heading. The workers by department are in DepartmentStaff.tsx.
 *
 * This file is only the frame: which page is open, who may open it, the side panel and the printed sheet. Each page is in the file of its name; what
 * the pages share is in shared.tsx (helpers), data.tsx (reads), pieces.tsx (shared parts), Forms.tsx, documents.tsx and decisions.ts.
 */
/* Style order matters: these lines load the sheets in the order the pages rely on (Dw12 after the HR sheets and before the workspace kit, whose
   overrides must come after it). Keep them first, and in this order. */
import "../../hr/people/Decisions";
import "../../hr/people/Frame";
import "./DepartmentStaff";
import "../../hr/people/lists";
import "../../hr/people/DepartmentDesk";
import "../../drawn/Dw12";
import "../../dashboards/kit";
import "../../dashboards/dw/dw";
import "../../dashboards/dw/dw-inbox";
import "../../dashboards/doctor/PageMore";
import "../../app-shell/HomeOrWorkday";
import "../../notifications/HomeUrgentAlerts";
import "../../billing-and-cashier/DischargesWaiting";
import "../../nursing/NursePrintSheet";
import "../../statistics/DepartmentTable";
import "../../statistics/FigureTable";
import "../../statistics/PeriodPicker";
import "../../statistics/periods";
import "../../statistics/useAreaData";
import "../../statistics/ui";
import "../../dashboards/office/RegisterComplaint";
import "./director.module.css";
import {Dw12} from "../../drawn/Dw12";
import {ArrowLeft,ShieldAlert} from "lucide-react";
import {Suspense,type ReactNode} from "react";
import {Btn,Drawer,DwCtx,FormDrawer,Head,Dw} from "../../dashboards/dw/dw";
import {NotificationsView} from "../../dashboards/dw/dw-inbox";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {StateMessage} from "../../dashboards/kit";
import {StatProvider} from "../../statistics/ui";
import dirCss from "./director.module.css";
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import {MENUS,TITLE,type View} from "./shared";
import {useDirector,type Director} from "./context";
import {homePage} from "./Home";
import {approvalsPage} from "./Approvals";
import {moneyPage} from "./Money";
import {activityPage} from "./Activity";
import {departmentsPage} from "./Departments";
import {staffPage} from "./Staff";
import {suppliesPage} from "./Supplies";
import {qualityPage} from "./Quality";
import {actionsPage} from "./Actions";
import {announcementsPage} from "./Announcements";
import {delegationPage} from "./Delegation";
import {accountPage} from "./DirectorAccount";
import {reportsPage} from "./Reports";
import {settingsPage} from "./HospitalSettings";
import {helpPage} from "./Help";

import {useCurrencyNames} from "../../../lib/currency-names";

/* The names other files and the tests import from here; their code is in shared.tsx and decisions.ts. */
export type {View,DirectorRegister} from "./shared";
export {dmy,sameRecord,govPost,toMinor,searchSort,addDays,dayStart,summaryFigure,closingsByDay,currencyDigits,moneyOf,cashBankFigure} from "./shared";
export {decideItem} from "./decisions";

/** The page of each address. They are plain functions, not components, so that moving between pages resets nothing; only the open page is drawn. */
const PAGES:Record<View,(w:Director)=>ReactNode>={home:homePage,approvals:approvalsPage,money:moneyPage,activity:activityPage,departments:departmentsPage,staff:staffPage,
 supplies:suppliesPage,quality:qualityPage,followup:actionsPage,announce:announcementsPage,delegation:delegationPage,reports:reportsPage,settings:settingsPage,
 account:accountPage,notices:()=><NotificationsView/>,help:helpPage};

function Body({state,profile}:{state:ShellState;profile:string|null}){
 useCurrencyNames();// the amounts are drawn again with the hospital's own name of the currency
 const w=useDirector(state,profile),notice=useSavedNotice();
 const {role,view,L,doc,askedRole,tr,go,form,setForm,dlg,setDlg}=w;
 const allowed=MENUS[role].includes(view);
 const ctx={L,doc};
 return <>
  <Dw wrap={Dw12} home={view==="home"} attrs={{"data-director-workspace":"","data-view":view,lang:L}}>
   <DwCtx.Provider value={ctx}><div className={dirCss.page}>
    {askedRole&&<p className="note">{TITLE[role][L==="fr"?1:0]}</p>}
    {/* Said once for the whole page; each card still names what is missing in it, and everything that did come is shown. */}
    {allowed&&w.unanswered&&<StateMessage kind="unavailable" lang={L} retryLabel={tr("Try again","Réessayer")} onRetry={w.tryAgain}
     message={tr("Some parts of this page did not answer in time. The rest is shown.","Certaines parties de cette page n’ont pas répondu à temps. Le reste est affiché.")}/>}
    {allowed&&w.refused&&role!=="deputy"&&<p className="fnote">{tr("Some parts of this page are not open to your job, or are not in use in this hospital. The administrator can check both.",
     "Certaines parties de cette page ne sont pas ouvertes à votre poste, ou ne sont pas utilisées dans cet hôpital. L’administrateur peut vérifier les deux.")}</p>}
    {allowed?PAGES[view](w)
     :<Head icon={ShieldAlert} title={tr("Not allowed","Non autorisé")} sub={tr("Your job cannot open this page.","Votre poste ne permet pas d’ouvrir cette page.")}>
      <Btn primary icon={ArrowLeft} label={tr("Back to work","Revenir")} onClick={()=>go("home")}/></Head>}
    {/* A saved form closes by itself and one line says what was saved. */}
    {form&&<FormDrawer spec={form} onClose={()=>setForm(null)} onSaved={()=>{notice.say(form.title+tr(": saved"," : enregistré"));setForm(null);}}/>}
    <SavedNotice notice={notice} className={dirCss.toast}/>
    {dlg&&<Drawer title={dlg.title} onClose={()=>setDlg(null)}>{dlg.body}</Drawer>}
   </div></DwCtx.Provider>
  </Dw></>;
}

export function DirectorWorkspace({state}:{state:ShellState}){
 return <Suspense fallback={null}><StatProvider screen="M28-S01"><Body state={state} profile={state.roleProfile??null}/></StatProvider></Suspense>;
}

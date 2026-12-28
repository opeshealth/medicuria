"use client";
import {CalendarClock} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {Badge,Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import type {Column} from "../dashboards/kit";
import {leaveFigure} from "../../lib/hr/hire-date";
import {call} from "../../lib/hr/client";
import type {Result} from "../../lib/hr/client";
import {enumLabel} from "../../lib/hr/i18n";
import {MyLeave} from "../hr/MyLeave";
import {day,Facts,LoadFailure} from "./profile-ui";
import type {Lang} from "./profile-ui";

import {leaveWords} from "../../lib/hr/leave-words";

type Request={id:string;leaveType:string;fromDate:string;toDate:string;days:string|number;status:string;decisionNote?:string|null};
type Own={linked:boolean;balances?:{leaveType:string;paid:boolean;balance:string|null}[];requests?:Request[]};

const copy={
 en:{title:"Leave record",note:"Your own requests only. Another authorised person decides them; nobody decides their own leave.",balances:"Days remaining",
  caption:"My leave requests",type:"Type",from:"From",to:"To",days:"Working days",state:"State",reason:"Reviewer note",none:"You have no leave requests.",
  loading:"Loading your leave…",unlinked:"Your account is not linked to a staff record yet.",unpaid:"Unpaid"},
 fr:{title:"Mes congés",note:"Uniquement vos propres demandes. Une autre personne habilitée les décide ; personne ne décide de son propre congé.",balances:"Jours restants",
  caption:"Mes demandes de congé",type:"Type",from:"Du",to:"Au",days:"Jours ouvrés",state:"État",reason:"Note du décideur",none:"Vous n’avez aucune demande de congé.",
  loading:"Chargement de vos congés…",unlinked:"Votre compte n’est pas encore associé à un dossier du personnel.",unpaid:"Non payé"}
};
const TONE:Record<string,"good"|"urgent"|"warning"|undefined>={APPROVED:"good",REJECTED:"urgent",SUBMITTED:"warning"};

/** The person's leave balances and requests. Requesting uses the existing leave form (components/hr/MyLeave). */
export function MyLeaveRecord({lang}:{lang:Lang}){
 const t=copy[lang];
 const [state,setState]=useState<Result<Own>|null>(null);
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>{setState(null);setTick(n=>n+1);},[]);
 useEffect(()=>{
  const control=new AbortController();
  void call<Own>("GET","me/leave",{signal:control.signal}).then(r=>{if(!control.signal.aborted)setState(r);});
  return()=>control.abort();
 },[tick]);
 const columns:Column<Request>[]=[
  {key:"type",label:t.type,render:r=>leaveWords(r.leaveType,lang)},
  {key:"from",label:t.from,render:r=>day(r.fromDate)},
  {key:"to",label:t.to,render:r=>day(r.toDate)},
  {key:"days",label:t.days,numeric:true,render:r=>String(r.days)},
  {key:"state",label:t.state,render:r=><Badge tone={TONE[r.status]}>{enumLabel(lang,"leave",r.status)}</Badge>},
  {key:"note",label:t.reason,render:r=>r.decisionNote||"—"},
 ];
 const data=state?.ok?state.data:null;
 return <Panel title={t.title} icon={CalendarClock} description={t.note} action={<MyLeave lang={lang}/>}>
  {!state&&<StateMessage kind="loading" message={t.loading}/>}
  {state&&!state.ok&&<LoadFailure failure={state} lang={lang} onRetry={reload}/>}
  {data&&!data.linked&&<StateMessage kind="unavailable" message={t.unlinked}/>}
  {data?.linked&&<>
   {(data.balances??[]).length>0&&<><h3>{t.balances}</h3><Facts rows={data.balances!.map(b=>[leaveWords(b.leaveType,lang),b.paid?leaveFigure(b.balance,lang==="fr"):t.unpaid] as [string,string])}/></>}
   {(data.requests??[]).length===0?<StateMessage kind="empty" message={t.none}/>
    :<WorklistTable caption={t.caption} columns={columns} rows={data.requests!} rowKey={r=>r.id}/>}
  </>}
 </Panel>;
}

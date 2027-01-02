"use client";
/** What whoever stands in for the hospital director decides today: the days, and one way in for each decision they were given. */
import {ArrowLeftRight,ArrowRight} from "lucide-react";
import Link from "next/link";
import {useEffect,useState} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {decisionsOf,runningFor,STAND_IN_PAGES} from "../../lib/hr/stand-in-pages.mjs";
import {call,type Result} from "../../lib/identity-and-access/client";
import {currencyDigits} from "../analytics/director/shared";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {DischargesWaiting} from "../billing-and-cashier/DischargesWaiting";
import {StateMessage} from "../dashboards/kit";
import {Card,Dw,DwCtx,Head} from "../dashboards/dw/dw";
import {Dw12} from "../drawn/Dw12";

type Period={id:string;person_id:string;starts_on:string;ends_on:string;decisions:string[];state:string};
type Answer={items:Period[];decisions:{code:string;en:string;fr:string}[]};
type Way=readonly [string,string,string,string];
const PAGES=STAND_IN_PAGES as unknown as Record<string,readonly Way[]>;
const day=(v:string)=>v.slice(0,10).split("-").reverse().join("/");

export function StandInPage({off}:{/** Modules this hospital does not use. */off:string[]}){
 const [shell]=useShellLanguage(),me=useCurrentStaff();
 const L=shell==="fr"?"fr" as const:"en" as const,tr=(en:string,fr:string)=>L==="fr"?fr:en;
 const [answer,setAnswer]=useState<Result<Answer>|null>(null),[tick,setTick]=useState(0);
 useEffect(()=>{let gone=false;void call<Answer>("GET","director-stand-ins",{base:"/api/identity-and-access/workforce/"}).then(r=>{if(!gone)setAnswer(r);});return()=>{gone=true;};},[tick]);
 const running=(answer?.ok?runningFor(answer.data,me):[]) as Period[],codes=decisionsOf(running) as string[];
 const word=(code:string)=>{const x=answer?.ok?answer.data.decisions.find(d=>d.code===code):undefined;return x?x[L]:"";};
 const ways=codes.map(code=>({code,pages:(PAGES[code]??[]).filter(([module])=>!off.includes(module))}));
 return <Dw wrap={Dw12} attrs={{"data-stand-in":"",lang:L}}><DwCtx.Provider value={{L,doc:()=>{}}}><div className="stack">
  <Head icon={ArrowLeftRight} title={tr("For the director","À la place du directeur")} sub={tr("The decisions you take for the hospital director. You never decide your own request.",
   "Les décisions que vous prenez à la place du directeur de l’hôpital. Vous ne décidez jamais votre propre demande.")}/>
  {!answer?<StateMessage kind="loading" lang={L} message={tr("Loading…","Chargement…")}/>
   :!answer.ok?<StateMessage kind="error" lang={L} message={tr("This could not be read.","La lecture a échoué.")} retryLabel={tr("Try again","Réessayer")} onRetry={()=>{setAnswer(null);setTick(t=>t+1);}}/>
   :!running.length?<StateMessage kind="empty" lang={L} message={tr("You do not stand in for the director today.","Vous ne remplacez pas le directeur aujourd’hui.")}/>
   :<>
    <Card title={tr("Your days","Vos jours")} id="si-days"><ul>{running.map(x=><li key={x.id} className="tnum">{day(x.starts_on)+" – "+day(x.ends_on)}</li>)}</ul></Card>
    <Card title={tr("What you decide","Ce que vous décidez")} id="si-what"><table className="list-rows">
     <caption className="visually-hidden">{tr("What you decide","Ce que vous décidez")}</caption>
     <thead><tr><th scope="col">{tr("Decision","Décision")}</th><th scope="col">{tr("Where","Où")}</th></tr></thead>
     <tbody>{ways.map(({code,pages})=><tr key={code}><td data-label={tr("Decision","Décision")} data-primary="">{word(code)}</td>
      <td data-label={tr("Where","Où")}>{pages.length?<div className="button-row">{pages.map(([,href,en,fr])=><Link key={href} className="button-secondary" href={href}><ArrowRight aria-hidden="true"/>{tr(en,fr)}</Link>)}</div>
       :code==="RELEASE_UNPAID"&&!off.includes("M19")?tr("Below on this page, when a patient waits.","Plus bas sur cette page, lorsqu’un patient attend."):tr("Not used in this hospital.","Non utilisé dans cet hôpital.")}</td></tr>)}</tbody></table></Card>
    {codes.includes("RELEASE_UNPAID")&&!off.includes("M19")&&<DischargesWaiting lang={L} digitsOf={currencyDigits}/>}
   </>}
 </div></DwCtx.Provider></Dw>;
}

"use client";
/**
 * What waits for a leader the hospital picked (setting staff_change_approvers) or for whoever stands in for the director: staff changes, leavings,
 * leave, a resignation or transfer somebody asked for, and staff records proposed for deletion. It stands on "Waiting for me", which everybody can
 * open, so that a leader without the lists of Human Resources has a place to decide. The service gives only what this person may decide and checks
 * it again. Nothing is drawn while there is nothing.
 */
import {Check,X} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {call} from "../../../lib/hr/client";
import {ownWord} from "../../../lib/hr/own-requests";
import {DwCard,DwTable} from "../dw/Dw";
import {Btn} from "./blocks";
import {usePeople} from "./Frame";
import {fmtDate} from "./lists";

type Pending={id:string;kind:string;title:string;who?:string|null;reason?:string|null;since?:string|null;version:number};
type Removal={id:string;staffNumber:string;givenName:string;familyName:string;reason:string;requestedAt:string;version:number;canDecide:boolean};
type Own={id:string;kind:string;familyName:string;givenName:string;reason:string;requestedAt:string;version:number;canDecide?:boolean};
type Line={key:string;what:string;detail:string;at?:string|null;path:string;version:number};
const KINDS:Record<string,[string,string]>={STAFF_START:["Start of work","Prise de service"],STAFF_SUSPENSION:["Suspension","Suspension"],STAFF_RETURN:["Return from suspension","Retour de suspension"],STAFF_TRANSFER:["Transfer","Mutation"],
 STAFF_LEAVING:["Leaving","Départ"],STAFF_REHIRE:["Rehire","Réembauche"],LEAVE:["Leave","Congé"]};
const pathOf=(x:Pending)=>x.kind==="LEAVE"?`leave-requests/${x.id}/decision`:x.kind==="STAFF_LEAVING"?`leavings/${x.id}/decision`:`changes/${x.id}/decision`;

/** `listed`: what the page shows already, by id. */
export function LeaderDecisions({listed}:{listed:ReadonlySet<string>}){
 const {t,lang,openForm}=usePeople(),fr=lang==="fr";
 const [lines,setLines]=useState<Line[]>([]),[failed,setFailed]=useState(false);
 const load=useCallback(()=>{
  const c=new AbortController(),o={signal:c.signal};
  void Promise.all([call<{items:Pending[]}>("GET","pending-decisions",o),call<{items:Removal[]}>("GET","staff-removals",{...o,query:{status:"PROPOSED"}}),call<{items:Own[]}>("GET","self-requests",o)]).then(([p,r,q])=>{
   if(c.signal.aborted)return;
   setLines([
    ...(p.ok?p.data.items??[]:[]).filter(x=>KINDS[x.kind]).map(x=>({key:x.id,what:KINDS[x.kind][fr?1:0],detail:[x.who??x.title,x.reason].filter(Boolean).join(" · "),at:x.since,path:pathOf(x),version:x.version})),
    ...(r.ok?r.data.items??[]:[]).filter(x=>x.canDecide).map(x=>({key:x.id,what:fr?"Fiche à supprimer":"Staff record to delete",detail:`${x.givenName} ${x.familyName} · ${x.staffNumber} · ${x.reason}`,at:x.requestedAt,path:`staff-removals/${x.id}/decision`,version:x.version})),
    ...(q.ok?q.data.items??[]:[]).filter(x=>(x.kind==="RESIGNATION"||x.kind==="TRANSFER")&&x.canDecide!==false).map(x=>({key:x.id,what:ownWord(x.kind,fr),detail:`${x.givenName} ${x.familyName} · ${x.reason}`,at:x.requestedAt,path:`self-requests/${x.id}/decision`,version:x.version}))]);
   // A refusal is the answer "not yours to decide", not a failed read.
   setFailed([p,r,q].some(x=>!x.ok&&x.kind!=="forbidden"));
  });
  return()=>c.abort();
 },[fr]);
 useEffect(()=>load(),[load]);
 const decide=(x:Line,approve:boolean)=>openForm({title:x.what,intro:x.detail,ok:approve?t("Approve","Approuver"):t("Refuse","Refuser"),
  fields:[{k:"note",label:approve?t("Note","Note"):t("Reason (5 letters or more)","Motif (5 lettres ou plus)"),type:"area",req:!approve}],onDone:load,
  run:(v,key)=>call("POST",x.path,{key,body:{...(x.path.startsWith("leavings/")?{}:{expectedVersion:x.version}),approve,note:(v.note??"").trim()||undefined}})});
 const shown=lines.filter(x=>!listed.has(x.key));
 if(!shown.length&&!failed)return null;
 return <DwCard title={t("Staff decisions waiting for you","Décisions de personnel en attente de vous")}>
  {shown.length>0&&<DwTable cols={[t("What","Objet"),t("Detail","Détail"),t("Asked","Demandé le"),""]} keys={shown.map(x=>x.key)} label={t("Staff decisions waiting for you","Décisions de personnel en attente de vous")}
   rows={shown.map(x=>[<b key="w">{x.what}</b>,<span key="d">{x.detail}</span>,<span key="a">{fmtDate(x.at??undefined,lang)}</span>,
    <span key="b" className="cx-row"><Btn kind="p" label={t("Approve","Approuver")} icon={Check} onClick={()=>decide(x,true)}/><Btn label={t("Refuse","Refuser")} icon={X} onClick={()=>decide(x,false)}/></span>])}/>}
  {failed&&<p className="fnote" role="alert">{t("Some staff decisions could not be read. Open the page again.","Certaines décisions de personnel n’ont pas pu être lues. Rouvrez la page.")}</p>}
 </DwCard>;
}

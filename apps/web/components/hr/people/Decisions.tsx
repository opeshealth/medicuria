"use client";
/**
 * Decisions taken by a second person (9-hr.html "decide" steps) that are not on a single list row, and the person's own requests.
 * - Contract end and unit close proposals (V800, GET /domain-steps, POST /domain-steps/{id}/decision).
 * - Establishment headcount proposals (GET /establishment, POST /establishment/proposals, POST /establishment/proposals/{id}/decision).
 * - "My requests": the letters, data requests, missions and safety reports a person raised for themselves (GET /me/staff-records).
 * - A change of head or assistant that waits for a second person (GET /departments/heads, setting department_head_two_person).
 * - What staff ask about themselves: badge, clock times, pay, overtime, transfer, resignation (GET /self-requests, POST /self-requests/{id}/decision).
 * - A staff record proposed for deletion (GET /staff-removals, POST /staff-removals/{id}/decision, setting staff_change_approvers).
 * The service says which items this person can decide (canDecide) and checks it again; a refusal needs a note. Nothing here holds a rule.
 */
import {Check,Plus,ReceiptText,X} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {call} from "../../../lib/hr/client";
import {M24} from "../ui";
import type {Posts} from "./DepartmentDesk";
import {facilityCurrencyCode} from "../../../lib/facility-profile";
import {AMOUNT_WORDS,typedMajor} from "../../../lib/typed-amount";
import {departmentName,jobTitle} from "../../../lib/service-names";
import {ownWord} from "../../../lib/hr/own-requests";
import {col,pick,statusOf} from "../../../lib/hr/people/model";
import {DwCard,DwEmpty,DwTable} from "../dw/Dw";
import {Btn,Pill} from "./blocks";
import {usePeople} from "./Frame";
import {fmtDate,useOrg} from "./lists";

type Step={id:string;kind:string;targetId:string;effectiveDate?:string|null;reason:string;status:string;version:number;createdAt:string;canDecide?:boolean};
type Plan={id:string;positionId:string;plannedHeadcount:number;reason?:string|null;status:string;version:number;proposedAt:string;canDecide?:boolean};
/** A person's own request. The service sends only those this job decides. */
type OwnRequest={id:string;familyName:string;givenName:string;kind:string;workDate?:string|null;clockIn?:string|null;clockOut?:string|null;toDepartment?:string|null;toPosition?:string|null;canDecide?:boolean;reason:string;requestedAt:string;version:number};

type Removal={id:string;staffNumber:string;givenName:string;familyName:string;reason:string;requestedByName?:string|null;requestedAt:string;version:number;canDecide:boolean};

/** headcount false: the page already lists the headcount proposals (the director’s approvals), so they are not shown a second time. */
export function DecisionsCard({headcount=true}:{headcount?:boolean}){
 const p=usePeople();const {t,lang}=p;
 const org=useOrg();
 const [steps,setSteps]=useState<Step[]|null>(null);
 const [plans,setPlans]=useState<Plan[]|null>(null);
 const [posts,setPosts]=useState<Posts[]>([]);
 const [own,setOwn]=useState<OwnRequest[]>([]);
 const [removals,setRemovals]=useState<Removal[]>([]);
 const [failed,setFailed]=useState(false);
 // The rights behind each kind (SelfRequestService.permFor); the director decides all of them.
 const decidesOwn=[M24.selfRequestDecide,M24.staffManage,M24.staffApprove,M24.attendanceReview,M24.payrollPrepare].some(x=>p.caps.can(x)===true);
 const load=useCallback(()=>{
  const c=new AbortController();
  void call<{items:Step[]}>("GET","domain-steps",{signal:c.signal,query:{status:"PROPOSED"}}).then(r=>{if(c.signal.aborted)return;setSteps(old=>r.ok?r.data.items??[]:old??[]);if(!r.ok)setFailed(true);});
  if(!headcount)setPlans([]);
  else void call<{proposals:Plan[]}>("GET","establishment",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;setPlans(old=>r.ok?r.data.proposals??[]:old??[]);if(!r.ok)setFailed(true);});
  void call<{items:Posts[]}>("GET","departments/heads",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;if(r.ok)setPosts(r.data.items??[]);else setFailed(true);});
  // Refused: the hospital picked other leaders, so there is nothing here for this person.
  void call<{items:Removal[]}>("GET","staff-removals",{signal:c.signal,query:{status:"PROPOSED"}}).then(r=>{if(c.signal.aborted)return;if(r.ok)setRemovals(r.data.items??[]);else if(r.kind==="forbidden")setRemovals([]);else setFailed(true);});
  // Asked only by a job that decides one of the kinds.
  if(!decidesOwn){setOwn([]);if(p.caps.phase==="unknown")setFailed(true);}
  else void call<{items:OwnRequest[]}>("GET","self-requests",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;if(r.ok)setOwn(r.data.items??[]);else setFailed(true);});
  return()=>c.abort();
 },[headcount,decidesOwn,p.caps.phase]);
 useEffect(()=>load(),[load]);
 const position=(id:string)=>jobTitle(org?.positions.find(x=>x.id===id)?.title,lang)??t("Position not shown","Poste non affiché");
 const decide=(path:string,version:number,approve:boolean,title:string,detail:string)=>p.openForm({title,/* The case stays in view while it is decided. */intro:detail,ok:approve?t("Approve","Approuver"):t("Refuse","Refuser"),
  fields:[{k:"note",label:t("Note","Note"),type:"area",req:!approve}],onDone:load,
  run:(v,key)=>call("POST",path,{key,body:{expectedVersion:version,approve,note:(v.note??"").trim()||undefined}})});
 const propose=()=>p.openForm({title:t("Propose a headcount","Proposer un effectif"),ok:t("Save and send","Enregistrer et envoyer"),onDone:load,
  fields:[{k:"position",label:t("Position","Poste"),type:"select",req:true,opts:(org?.positions??[]).map(x=>[x.id,`${x.code} · ${jobTitle(x.title,lang)}`] as [string,string])},
   {k:"count",label:t("Approved posts","Postes autorisés"),type:"number",req:true},{k:"reason",label:t("Reason","Motif"),type:"area"}],
  run:(v,key)=>call("POST","establishment/proposals",{key,body:{positionId:v.position,plannedHeadcount:Number(v.count),reason:(v.reason??"").trim()||undefined}})});
 const kindLabel=(k:string)=>k==="CONTRACT_END"?t("End of contract","Fin de contrat"):k==="UNIT_CLOSE"?t("Close a unit","Fermeture d’un service"):k;
 const ownTimes=(x:OwnRequest)=>x.workDate?`${fmtDate(x.workDate,lang)}${x.clockIn||x.clockOut?` ${x.clockIn?.slice(0,5)??"—"}–${x.clockOut?.slice(0,5)??"—"}`:""}`:null;
 const rows=[
  ...(steps??[]).map(s=>({key:"s"+s.id,what:kindLabel(s.kind),detail:s.reason+(s.effectiveDate?` · ${fmtDate(s.effectiveDate,lang)}`:""),at:s.createdAt,
   path:`domain-steps/${s.id}/decision`,version:s.version,can:s.canDecide!==false})),
  ...(plans??[]).map(x=>({key:"h"+x.id,what:t("Headcount","Effectif"),detail:`${position(x.positionId)} · ${x.plannedHeadcount}${x.reason?` · ${x.reason}`:""}`,at:x.proposedAt,
   path:`establishment/proposals/${x.id}/decision`,version:x.version,can:x.canDecide!==false})),
  // The person who named the head cannot confirm it, so it is shown here only to somebody who can.
  ...posts.filter(d=>d.pendingId&&d.pendingCanDecide).map(d=>({key:"c"+d.pendingId,what:t("Head of department","Chef de service"),detail:`${departmentName(d.name,lang)} · ${d.pendingHeadName??t("Name not shown","Nom non affiché")}`,at:undefined,
   path:`department-head-changes/${d.pendingId}/decision`,version:d.pendingVersion??1,can:true})),
  ...posts.filter(d=>d.assistantPendingId&&d.assistantPendingCanDecide).map(d=>({key:"a"+d.assistantPendingId,what:d.assistantPendingAction==="END"?t("End of an assistant’s post","Fin de fonction d’un adjoint"):t("Assistant head of department","Adjoint au chef de service"),
   detail:`${departmentName(d.name,lang)} · ${d.assistantPendingName??t("Name not shown","Nom non affiché")}`,at:undefined,path:`department-assistant-changes/${d.assistantPendingId}/decision`,version:d.assistantPendingVersion??1,can:true})),
  ...removals.map(x=>({key:"r"+x.id,what:t("Staff record to delete","Fiche à supprimer"),detail:[`${x.givenName} ${x.familyName}`,x.staffNumber,x.reason,x.requestedByName&&t("asked by ","demandé par ")+x.requestedByName].filter(Boolean).join(" · "),at:x.requestedAt,
   path:`staff-removals/${x.id}/decision`,version:x.version,can:x.canDecide})),
  ...own.map(x=>({key:"q"+x.id,what:ownWord(x.kind,lang==="fr"),detail:[`${x.familyName} ${x.givenName}`,x.toPosition&&`${jobTitle(x.toPosition,lang)}, ${departmentName(x.toDepartment,lang)}`,ownTimes(x),x.reason].filter(Boolean).join(" · "),at:x.requestedAt,
   path:`self-requests/${x.id}/decision`,version:x.version,can:x.canDecide!==false,
   // a badge is printed at the staff file, because its code is shown once, to whoever prints it
   }))];
 return <DwCard title={t("Decisions for a second person","Décisions pour une seconde personne")} extra={/* in the card head, never under the list */p.caps.can(M24.staffManage)===true?<Btn label={t("Propose a headcount","Proposer un effectif")} icon={Plus} onClick={propose}/>:undefined}>
  {steps===null||plans===null?<p className="fnote" role="status" style={{minBlockSize:"8rem"}}>{t("Loading…","Chargement…")}</p>:
   rows.length?<DwTable cols={[t("What","Objet"),t("Detail","Détail"),t("Proposed","Proposé le"),""]} keys={rows.map(r=>r.key)} label={t("Decisions for a second person","Décisions pour une seconde personne")}
    rows={rows.map(r=>[<b key="w">{r.what}</b>,<span key="d">{r.detail}</span>,<span key="a">{fmtDate(r.at,lang)}</span>,
     r.can?<span key="b" className="cx-row"><Btn kind="p" label={t("Approve","Approuver")} icon={Check} onClick={()=>decide(r.path,r.version,true,r.what,r.detail)}/>
      <Btn label={t("Refuse","Refuser")} icon={X} onClick={()=>decide(r.path,r.version,false,r.what,r.detail)}/></span>:<small key="b">{t("Waits for another person","Attend une autre personne")}</small>])}/>
   :<DwEmpty>{t("No proposal is waiting for a decision.","Aucune proposition n’attend de décision.")}</DwEmpty>}
  {failed&&<p className="fnote">{t("Some proposals could not be read for your role.","Certaines propositions n’ont pas pu être lues pour votre rôle.")}</p>}
 </DwCard>;
}

type Mine={id:string;kind:string;status:string;version:number;createdAt:string;fields?:Record<string,string>;/** a request about oneself (GET /me/requests), not an entry of the register */own?:boolean};
/** The person's own requests and where each one stands. After a mission the person claims here what they spent. */
export function MyRequestsCard(){
 const {t,lang,openForm}=usePeople();
 const [items,setItems]=useState<Mine[]|null>(null);
 const [failed,setFailed]=useState(false);
 const load=useCallback(()=>{const c=new AbortController();
  void Promise.all([call<{items:Mine[]}>("GET","me/staff-records",{signal:c.signal}),call<{items:(Mine&{requestedAt:string})[]}>("GET","me/requests",{signal:c.signal})]).then(([a,b])=>{if(c.signal.aborted)return;
   if(!a.ok&&!b.ok){setFailed(true);return;}
   setItems([...(a.ok?a.data.items??[]:[]),...(b.ok?(b.data.items??[]).map(x=>({...x,createdAt:x.requestedAt,own:true})):[])].sort((x,y)=>String(y.createdAt).localeCompare(String(x.createdAt))));});
  return()=>c.abort();},[]);
 useEffect(()=>load(),[load]);
 const claim=(x:Mine)=>openForm({title:t("Claim expenses","Demander le remboursement"),ok:t("Save and send","Enregistrer et envoyer"),onDone:load,
  fields:[{k:"spent",label:t("Amount spent","Montant dépensé"),type:"number",req:true}],
  run:(v,key)=>{const spent=typedMajor(String(v.spent),facilityCurrencyCode());
   return spent===null?Promise.resolve({ok:false as const,kind:"invalid" as const,status:0,code:"local",details:[t(AMOUNT_WORDS.en,AMOUNT_WORDS.fr)]}):call("POST",`me/staff-records/${x.id}/steps`,{key,body:{expectedVersion:x.version,action:"claim",fields:{spent}}});}});
 return <DwCard title={t("My requests","Mes demandes")}>
  {failed?<p className="fnote">{t("Your requests could not be read.","Vos demandes n’ont pas pu être lues.")}</p>:
   items===null?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:
   items.length?<DwTable cols={[t("Request","Demande"),t("Date","Date"),t("Status","Statut"),""]} keys={items.map(x=>x.id)} label={t("My requests","Mes demandes")}
    rows={items.map(x=>{const c=x.own?undefined:col(x.kind);const st=x.own?{tone:(x.status==="APPROVED"?"g":x.status==="REJECTED"?"r":"w") as "g"|"r"|"w",l:x.status==="APPROVED"?["Approved","Approuvé"]:x.status==="REJECTED"?["Refused","Refusé"]:["Awaiting decision","En attente de décision"]}:c?statusOf(c,x.status):{tone:"n" as const,l:[x.status,x.status] as [string,string]};
     return [<b key="k">{c?pick(c.one,lang):ownWord(x.kind,lang==="fr")}</b>,<span key="d">{fmtDate(x.createdAt,lang)}</span>,<Pill key="s" tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>,
      x.kind==="missions"&&x.status==="ORDERED"?<Btn key="b" label={t("Claim expenses","Demander le remboursement")} icon={ReceiptText} onClick={()=>claim(x)}/>:null];})}/>
   :<DwEmpty>{t("You have not raised any request.","Vous n’avez fait aucune demande.")}</DwEmpty>}
 </DwCard>;
}

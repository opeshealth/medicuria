"use client";
/**
 * Decisions taken by a second person (9-hr.html "decide" steps) that are not on a single list row, and the person's own requests.
 * - Contract end and unit close proposals (V800, GET /domain-steps, POST /domain-steps/{id}/decision).
 * - Establishment headcount proposals (GET /establishment, POST /establishment/proposals, POST /establishment/proposals/{id}/decision).
 * - "My requests": the letters, data requests, missions and safety reports a person raised for themselves (GET /me/staff-records).
 * The service refuses a decision by the proposer; a refusal needs a note. Nothing here holds a rule.
 */
import {Check,Plus,X} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {call} from "../../../lib/hr/client";
import {col,pick,statusOf} from "../../../lib/hr/people/model";
import {DwCard,DwEmpty,DwTable} from "../dw/Dw";
import {Btn,Pill} from "./blocks";
import {usePeople} from "./Frame";
import {fmtDate,useOrg} from "./lists";

type Step={id:string;kind:string;targetId:string;effectiveDate?:string|null;reason:string;status:string;version:number;createdAt:string};
type Plan={id:string;positionId:string;plannedHeadcount:number;reason?:string|null;status:string;version:number;proposedAt:string};

export function DecisionsCard(){
 const p=usePeople();const {t,lang}=p;
 const org=useOrg();
 const [steps,setSteps]=useState<Step[]|null>(null);
 const [plans,setPlans]=useState<Plan[]|null>(null);
 const [failed,setFailed]=useState(false);
 const load=useCallback(()=>{
  const c=new AbortController();
  void call<{items:Step[]}>("GET","domain-steps",{signal:c.signal,query:{status:"PROPOSED"}}).then(r=>{if(c.signal.aborted)return;setSteps(old=>r.ok?r.data.items??[]:old??[]);if(!r.ok)setFailed(true);});
  void call<{proposals:Plan[]}>("GET","establishment",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;setPlans(old=>r.ok?r.data.proposals??[]:old??[]);if(!r.ok)setFailed(true);});
  return()=>c.abort();
 },[]);
 useEffect(()=>load(),[load]);
 const position=(id:string)=>org?.positions.find(x=>x.id===id)?.title??id.slice(0,8);
 const decide=(path:string,version:number,approve:boolean,title:string)=>p.openForm({title,ok:approve?t("Approve","Approuver"):t("Refuse","Refuser"),
  fields:[{k:"note",label:t("Note","Note"),type:"area",req:!approve}],onDone:load,
  run:(v,key)=>call("POST",path,{key,body:{expectedVersion:version,approve,note:(v.note??"").trim()||undefined}})});
 const propose=()=>p.openForm({title:t("Propose a headcount","Proposer un effectif"),ok:t("Save and send","Enregistrer et envoyer"),onDone:load,
  fields:[{k:"position",label:t("Position","Poste"),type:"select",req:true,opts:(org?.positions??[]).map(x=>[x.id,`${x.code} · ${x.title}`] as [string,string])},
   {k:"count",label:t("Approved posts","Postes autorisés"),type:"number",req:true},{k:"reason",label:t("Reason","Motif"),type:"area"}],
  run:(v,key)=>call("POST","establishment/proposals",{key,body:{positionId:v.position,plannedHeadcount:Number(v.count),reason:(v.reason??"").trim()||undefined}})});
 const kindLabel=(k:string)=>k==="CONTRACT_END"?t("End of contract","Fin de contrat"):k==="UNIT_CLOSE"?t("Close a unit","Fermeture d’un service"):k;
 const rows=[
  ...(steps??[]).map(s=>({key:"s"+s.id,what:kindLabel(s.kind),detail:s.reason+(s.effectiveDate?` · ${fmtDate(s.effectiveDate,lang)}`:""),at:s.createdAt,
   path:`domain-steps/${s.id}/decision`,version:s.version})),
  ...(plans??[]).map(x=>({key:"h"+x.id,what:t("Headcount","Effectif"),detail:`${position(x.positionId)} · ${x.plannedHeadcount}${x.reason?` · ${x.reason}`:""}`,at:x.proposedAt,
   path:`establishment/proposals/${x.id}/decision`,version:x.version}))];
 return <DwCard title={t("Decisions for a second person","Décisions pour une seconde personne")}>
  {steps===null||plans===null?<p className="fnote" role="status" style={{minBlockSize:"8rem"}}>{t("Loading…","Chargement…")}</p>:
   rows.length?<DwTable cols={[t("What","Objet"),t("Detail","Détail"),t("Proposed","Proposé le"),""]} keys={rows.map(r=>r.key)} label={t("Decisions for a second person","Décisions pour une seconde personne")}
    rows={rows.map(r=>[<b key="w">{r.what}</b>,<span key="d">{r.detail}</span>,<span key="a">{fmtDate(r.at,lang)}</span>,
     <span key="b" className="cx-row"><Btn kind="p" label={t("Approve","Approuver")} icon={Check} onClick={()=>decide(r.path,r.version,true,r.what)}/>
      <Btn label={t("Refuse","Refuser")} icon={X} onClick={()=>decide(r.path,r.version,false,r.what)}/></span>])}/>
   :<DwEmpty>{t("No proposal is waiting for a decision.","Aucune proposition n’attend de décision.")}</DwEmpty>}
  {failed&&<p className="fnote">{t("Some proposals could not be read for your role.","Certaines propositions n’ont pas pu être lues pour votre rôle.")}</p>}
  <Btn label={t("Propose a headcount","Proposer un effectif")} icon={Plus} onClick={propose}/>
 </DwCard>;
}

type Mine={id:string;kind:string;status:string;createdAt:string;fields?:Record<string,string>};
/** The person's own requests and where each one stands. */
export function MyRequestsCard(){
 const {t,lang}=usePeople();
 const [items,setItems]=useState<Mine[]|null>(null);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{const c=new AbortController();
  void call<{items:Mine[]}>("GET","me/staff-records",{signal:c.signal}).then(r=>{if(c.signal.aborted)return;if(r.ok)setItems(r.data.items??[]);else setFailed(true);});
  return()=>c.abort();},[]);
 return <DwCard title={t("My requests","Mes demandes")}>
  {failed?<p className="fnote">{t("Your requests could not be read.","Vos demandes n’ont pas pu être lues.")}</p>:
   items===null?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:
   items.length?<DwTable cols={[t("Request","Demande"),t("Date","Date"),t("Status","Statut")]} keys={items.map(x=>x.id)} label={t("My requests","Mes demandes")}
    rows={items.map(x=>{const c=col(x.kind);const st=c?statusOf(c,x.status):{tone:"n" as const,l:[x.status,x.status] as [string,string]};
     return [<b key="k">{c?pick(c.one,lang):x.kind}</b>,<span key="d">{fmtDate(x.createdAt,lang)}</span>,<Pill key="s" tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>];})}/>
   :<DwEmpty>{t("You have not raised any request.","Vous n’avez fait aucune demande.")}</DwEmpty>}
 </DwCard>;
}

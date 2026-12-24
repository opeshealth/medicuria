"use client";
/**
 * One referral, read through /api/referrals/proxy: its detail (status, urgency, response deadline, who holds it, links, attachments),
 * its open escalations and its status history, as the referral service recorded them. Decisions and transfers stay on the
 * existing referral screens.
 */
import {useCallback} from "react";
import {Badge,Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {Facts,RecordPage,RecordPatient,Related,Timeline,readJson,rows,s,useDetailText,usePart,useRecord,useWhen,useWho,type Row} from "./RecordDetail";

const TEXT={
 en:{title:"Referral",reason:"Reason",urgency:"Urgency",deadline:"Response due",overdue:"Overdue",owner:"With",created:"Created",updated:"Last change",
  link:"Linked visit and appointment",visit:"Visit",appointment:"Appointment",linked:"linked",none:"none",noLink:"Not linked yet",lastReason:"Last change reason",
  attachments:"Attachments",kind:"Kind",noAttachments:"No attachment.",escalations:"Escalations",level:"Level",raisedBy:"Raised by",raised:"Raised",acknowledged:"Acknowledged",
  noEscalations:"No escalation.",opened:"Referral created"},
 fr:{title:"Référence",reason:"Motif",urgency:"Urgence",deadline:"Réponse attendue",overdue:"En retard",owner:"Chez",created:"Créée",updated:"Dernier changement",
  link:"Visite et rendez-vous liés",visit:"Visite",appointment:"Rendez-vous",linked:"liée",none:"aucun",noLink:"Pas encore liée",lastReason:"Motif du dernier changement",
  attachments:"Pièces jointes",kind:"Type",noAttachments:"Aucune pièce jointe.",escalations:"Escalades",level:"Niveau",raisedBy:"Signalée par",raised:"Signalée",acknowledged:"Accusée",
  noEscalations:"Aucune escalade.",opened:"Référence créée"},
};
const words=(v:unknown)=>{const text=s(v).replaceAll("_"," ").replaceAll(","," · ").toLowerCase();return text?text[0].toUpperCase()+text.slice(1):"";};
const tone=(level:unknown)=>level==="EMERGENCY"||level==="CRITICAL"||level==="HIGH"?"urgent" as const:level==="URGENT"?"warning" as const:undefined;

/** One referral with its history and escalations. Read only. */
export function ReferralDetail({referralId}:{referralId:string}){
 const {lang,t:d}=useDetailText();
 const x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Row>("/api/referrals/proxy/detail/"+id);
  return r.ok&&s(r.data.id).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(referralId,load);
 const ready=state.kind==="ready";
 const history=usePart(ready,useCallback(()=>readJson<Row[]>("/api/referrals/proxy/history/"+referralId+"?limit=100"),[referralId]));
 const escalations=usePart(ready,useCallback(()=>readJson<Row[]>("/api/referrals/proxy/escalations/"+referralId),[referralId]));
 const r=ready?state.data:null;
 const link=r?.link&&typeof r.link==="object"?r.link as Row:null;
 const overdue=!!r?.response_deadline&&Date.parse(s(r.response_deadline))<Date.now()&&!["CLOSED","CANCELLED","WITHDRAWN","REJECTED"].includes(s(r.status));
 const escalationRows=escalations.kind==="ready"?rows(escalations.data):[];
 return <RecordPage kind="referral" title={x.title} lead={r?words(r.reason_code)||undefined:undefined} state={state} onRetry={()=>void reload()}>
  {r&&<>
   <RecordPatient patientId={r.patient_ref} detail={words(r.reason_code)}/>
   <Facts facts={[
    {label:d.status,value:<Badge tone="info">{stateLabel(r.status,lang)}</Badge>},
    {label:x.reason,value:words(r.reason_code)},
    {label:x.urgency,value:r.urgency?<Badge tone={tone(r.urgency)}>{stateLabel(r.urgency,lang)}</Badge>:""},
    {label:x.deadline,value:r.response_deadline?<>{when(r.response_deadline)} {overdue&&<Badge tone="urgent">{x.overdue}</Badge>}</>:""},
    {label:x.owner,value:r.owner_side?stateLabel(r.owner_side,lang):""},
    {label:x.created,value:when(r.created_at)},
    {label:x.updated,value:when(r.updated_at)},
    {label:x.link,value:link?x.visit+": "+(link.encounter_ref?x.linked:x.none)+" · "+x.appointment+": "+(link.appointment_ref?x.linked:x.none):x.noLink},
    {label:x.lastReason,value:words(r.lastTransitionReason)},
   ]}/>
   <Panel title={x.attachments}>
    {rows(r.attachments).length?<ul>{rows(r.attachments).map((a,i)=><li key={s(a.document_ref)||i}>{words(a.kind_code)}</li>)}</ul>
     :<StateMessage kind="empty" message={x.noAttachments} lang={lang}/>}
   </Panel>
   <Panel title={x.escalations}>
    {escalations.kind==="loading"?<StateMessage kind="loading" message={d.loading} lang={lang}/>
     :escalations.kind==="failed"?<StateMessage kind="unavailable" message={d.sectionFailed} lang={lang}/>
     :escalationRows.length?<WorklistTable caption={x.escalations} rows={escalationRows} rowKey={e=>s(e.id)} columns={[
      {key:"level",label:x.level,render:e=><Badge tone={tone(e.level)}>{stateLabel(e.level,lang)}</Badge>},
      {key:"reason",label:x.reason,render:e=>words(e.reason_code)||"—"},
      {key:"raised",label:x.raised,render:e=>when(e.raised_at)},
      {key:"by",label:x.raisedBy,render:e=>who(e.raised_by)},
      {key:"ack",label:x.acknowledged,render:e=>e.acknowledged_at?when(e.acknowledged_at):"—"}]}/>
     :<StateMessage kind="empty" message={x.noEscalations} lang={lang}/>}
   </Panel>
   <Timeline events={history.kind==="ready"?rows(history.data).map(h=>({key:"h"+s(h.version),at:h.occurred_at,
     title:h.from_status==="NONE"?x.opened:stateLabel(h.from_status,lang)+" → "+stateLabel(h.to_status,lang),
     detail:[who(h.actor_id),words(h.reason_code)].filter(Boolean).join(" · ")})):[]}
    state={history.kind==="ready"?undefined:history.kind==="loading"?{kind:"loading"}:history}/>
   <Related links={[{href:screenPath("M16-S01"),label:screenLabel("M16-S01",lang)}]}/>
  </>}
 </RecordPage>;
}

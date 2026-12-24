"use client";
/**
 * One mortuary case, read through /api/operations/proxy/M27/cases/{id}: the case, its custody chain, its legal holds and
 * release approvals, and its audit history, as the mortuary service recorded them. Every custody and release action stays on
 * the existing mortuary screens.
 */
import {useCallback} from "react";
import {Badge,Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {Facts,RecordPage,Related,Timeline,readJson,rows,s,useDetailText,usePart,useRecord,useWhen,useWho,type Read,type Row} from "./RecordDetail";

const TEXT={
 en:{title:"Mortuary case",decedent:"Decedent",storage:"Current storage",seal:"Belongings seal",receivedBy:"Received by",received:"Received",released:"Released",
  custody:"Custody chain",event:"Event",from:"From",to:"To",receiver:"Receiving staff",condition:"Condition",noCustody:"No custody event is recorded.",
  holds:"Legal holds",reason:"Reason",active:"Active",noHolds:"No legal hold.",approvals:"Release approvals",stage:"Stage",noApprovals:"No release approval yet.",
  historyTitle:"Case history"},
 fr:{title:"Dossier mortuaire",decedent:"Défunt",storage:"Emplacement actuel",seal:"Scellé des effets",receivedBy:"Reçu par",received:"Admis",released:"Remis",
  custody:"Chaîne de garde",event:"Événement",from:"De",to:"Vers",receiver:"Personnel destinataire",condition:"État",noCustody:"Aucun événement de garde n’est enregistré.",
  holds:"Blocages légaux",reason:"Motif",active:"Actif",noHolds:"Aucun blocage légal.",approvals:"Approbations de remise",stage:"Étape",noApprovals:"Aucune approbation de remise pour l’instant.",
  historyTitle:"Historique du dossier"},
};
const mortuary=(route:string)=>"/api/operations/proxy/M27/"+route;

/** One mortuary case with custody, holds, approvals and audit. Read only. */
export function MortuaryCaseDetail({caseId}:{caseId:string}){
 const {lang,t:d}=useDetailText();
 const x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const load=useCallback(async(id:string):Promise<Read<Row>>=>{
  const r=await readJson<Row>(mortuary("cases/"+id));
  return r.ok&&s(r.data.caseId).toLowerCase()!==id?{ok:false,failure:"notfound"}:r;
 },[]);
 const {state,reload}=useRecord(caseId,load);
 const ready=state.kind==="ready";
 const custody=usePart(ready,useCallback(()=>readJson<Row[]>(mortuary("cases/"+caseId+"/custody")),[caseId]));
 const holds=usePart(ready,useCallback(()=>readJson<Row[]>(mortuary("cases/"+caseId+"/holds")),[caseId]));
 const approvals=usePart(ready,useCallback(()=>readJson<Row[]>(mortuary("cases/"+caseId+"/approvals")),[caseId]));
 const audit=usePart(ready,useCallback(()=>readJson<Row[]>(mortuary("cases/"+caseId+"/audit")),[caseId]));
 const c=ready?state.data:null;
 const nameOf=usePatientNames(c?[s(c.decedentRef)]:[]);
 const shownName=c?nameOf(s(c.decedentRef)):"";
 const part=(p:typeof custody,caption:string,empty:string,columns:Parameters<typeof WorklistTable<Row>>[0]["columns"],key:(r:Row)=>string)=>
  p.kind==="loading"?<StateMessage kind="loading" message={d.loading} lang={lang}/>
  :p.kind==="failed"?<StateMessage kind={p.failure==="denied"?"denied":"unavailable"} message={p.failure==="denied"?d.denied:d.sectionFailed} lang={lang}/>
  :rows(p.data).length?<WorklistTable caption={caption} rows={rows(p.data)} rowKey={key} columns={columns}/>
  :<StateMessage kind="empty" message={empty} lang={lang}/>;
 return <RecordPage kind="mortuaryCase" title={x.title} lead={c?shownName:undefined} state={state} onRetry={()=>void reload()}>
  {c&&<>
   <Facts facts={[
    {label:x.decedent,value:shownName},
    {label:d.status,value:<Badge tone="info">{stateLabel(c.state,lang)}</Badge>},
    {label:x.storage,value:s(c.currentStorage)},
    {label:x.seal,value:s(c.belongingsSealRef)},
    {label:x.receivedBy,value:c.intakeReceivingStaff?who(c.intakeReceivingStaff):""},
    {label:x.received,value:c.receivedAt?when(c.receivedAt):""},
    {label:x.released,value:c.releasedAt?when(c.releasedAt):""},
   ]}/>
   <Panel title={x.custody}>{part(custody,x.custody,x.noCustody,[
    {key:"when",label:d.when,render:r=>when(r.occurredAt)},
    {key:"event",label:x.event,render:r=>stateLabel(r.eventType,lang)},
    {key:"from",label:x.from,render:r=>s(r.fromStorage)||"—"},
    {key:"to",label:x.to,render:r=>s(r.toStorage)||"—"},
    {key:"by",label:d.by,render:r=>who(r.actorId)},
    {key:"receiver",label:x.receiver,render:r=>r.receivingStaffId?who(r.receivingStaffId):"—"},
    {key:"condition",label:x.condition,render:r=>r.conditionCode?stateLabel(r.conditionCode,lang):"—"}],r=>"v"+s(r.version)+s(r.occurredAt))}</Panel>
   <Panel title={x.holds}>{part(holds,x.holds,x.noHolds,[
    {key:"reason",label:x.reason,render:r=>stateLabel(r.reasonCode,lang)},
    {key:"active",label:x.active,render:r=>r.active?<Badge tone="warning">{d.yes}</Badge>:d.no}],r=>s(r.holdId))}</Panel>
   <Panel title={x.approvals}>{part(approvals,x.approvals,x.noApprovals,[
    {key:"stage",label:x.stage,render:r=>stateLabel(r.stage,lang)},
    {key:"by",label:d.by,render:r=>who(r.actorId)},
    {key:"when",label:d.when,render:r=>when(r.createdAt)}],r=>s(r.stage)+s(r.createdAt))}</Panel>
   <Timeline title={x.historyTitle} events={audit.kind==="ready"?rows(audit.data).map(a=>({key:"a"+s(a.version),at:a.occurredAt,
     title:a.fromState&&a.toState&&a.fromState!==a.toState?stateLabel(a.fromState,lang)+" → "+stateLabel(a.toState,lang):stateLabel(a.action,lang),
     detail:[stateLabel(a.action,lang),who(a.actorId)].join(" · ")})):[]}
    state={audit.kind==="ready"?undefined:audit.kind==="loading"?{kind:"loading"}:audit}/>
   <Related links={[{href:screenPath("M27-S01"),label:screenLabel("M27-S01",lang)}]}/>
  </>}
 </RecordPage>;
}

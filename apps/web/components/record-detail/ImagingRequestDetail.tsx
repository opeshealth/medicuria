"use client";
/**
 * One imaging request, read through /api/imaging/proxy/requests/{id}: the request, its safety screening state, its bookings,
 * the acquisition, its report versions and the event history the imaging service recorded. No image is shown here; the
 * existing imaging screens keep the viewer, the reporting and every action.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {Dw8} from "../drawn/Dw8";
import {useCallback} from "react";
import {Badge,Panel,StateMessage,WorklistTable} from "./drawn-kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {Facts,RecordPage,RecordPatient,Related,Timeline,detailCss,readJson,rows,s,useDetailText,useRecord,useWhen,useWho,type Row} from "./RecordDetail";

const TEXT={
 en:{title:"Imaging request",exam:"Examination",number:"Examination no.",modality:"Modality",priority:"Priority",screening:"Safety screening",state:"Status",cancelled:"Cancelled",
  indication:"Clinical question",contrast:"Contrast required",bookings:"Bookings",startsAt:"Starts",noBookings:"Not booked yet.",
  acquisition:"Acquisition",outcome:"Outcome",series:"Series",instances:"Images",noAcquisition:"The examination has not been performed yet.",
  reports:"Report versions",versionNo:"Version",kind:"Kind",author:"Author",verifiedBy:"Verified by",critical:"Critical finding",noReports:"No report has been written yet.",
  latest:"Latest verified report",findings:"Findings",impression:"Impression",comparison:"Comparison",amendReason:"Amendment reason"},
 fr:{title:"Demande d’imagerie",exam:"Examen",number:"N° d’examen",modality:"Modalité",priority:"Priorité",screening:"Questionnaire de sécurité",state:"Statut",cancelled:"Annulée",
  indication:"Question clinique",contrast:"Produit de contraste requis",bookings:"Rendez-vous",startsAt:"Début",noBookings:"Pas encore programmé.",
  acquisition:"Acquisition",outcome:"Résultat",series:"Séries",instances:"Images",noAcquisition:"L’examen n’a pas encore été réalisé.",
  reports:"Versions du compte rendu",versionNo:"Version",kind:"Type",author:"Auteur",verifiedBy:"Vérifié par",critical:"Résultat critique",noReports:"Aucun compte rendu n’a encore été rédigé.",
  latest:"Dernier compte rendu vérifié",findings:"Constatations",impression:"Conclusion",comparison:"Comparaison",amendReason:"Motif de la modification"},
};

/** One imaging request with its state and history. Read only. */
export function ImagingRequestDetail({requestId}:{requestId:string}){
 const {lang,t:d}=useDetailText();
 const x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Row>("/api/imaging/proxy/requests/"+id);
  return r.ok&&s(r.data.requestId).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(requestId,load);
 const r=state.kind==="ready"?state.data:null;
 const bookings=rows(r?.bookings),reports=rows(r?.reports),events=rows(r?.events);
 const acquisition=r?.acquisition&&typeof r.acquisition==="object"?r.acquisition as Row:null;
 const latest=[...reports].filter(v=>v.status==="VERIFIED").sort((a,b)=>Number(b.versionNo)-Number(a.versionNo))[0];
 return <RecordPage kind="imagingRequest" wrap={Dw8} title={x.title} lead={r?[s(r.procedureDisplay),s(r.accessionNumber)].filter(Boolean).join(" · "):undefined} state={state} onRetry={()=>void reload()}>
  {r&&<>
   <RecordPatient patientId={r.patientId} detail={s(r.procedureDisplay)}/>
   <Facts facts={[
    {label:x.state,value:r.cancelledAt?<Badge>{x.cancelled}</Badge>:<Badge tone="info">{stateLabel(r.lifecycleState,lang)}</Badge>},
    {label:x.exam,value:s(r.procedureDisplay)},
    {label:x.number,value:s(r.accessionNumber)},
    {label:x.modality,value:s(r.modalityCode)},
    {label:x.priority,value:<Badge tone={r.priority==="STAT"?"urgent":r.priority==="URGENT"||r.priority==="ASAP"?"warning":undefined}>{stateLabel(r.priority,lang)}</Badge>},
    {label:x.screening,value:stateLabel(r.screeningState,lang)},
    {label:x.indication,value:s(r.indication)},
    {label:x.contrast,value:typeof r.contrastRequired==="boolean"?(r.contrastRequired?d.yes:d.no):""},
    {label:x.cancelled,value:r.cancelledAt?when(r.cancelledAt):"",hidden:!r.cancelledAt},
   ]}/>
   <Panel title={x.bookings}>
    {bookings.length?<WorklistTable caption={x.bookings} rows={bookings} rowKey={b=>s(b.bookingId)} columns={[
     {key:"starts",label:x.startsAt,render:b=>when(b.startsAt)},
     {key:"status",label:x.state,render:b=>stateLabel(b.status,lang)}]}/>
     :<StateMessage kind="empty" message={x.noBookings} lang={lang}/>}
   </Panel>
   <Panel title={x.acquisition}>
    {acquisition?<dl className={detailCss.facts}>
     <div><dt>{x.outcome}</dt><dd>{stateLabel(acquisition.outcome,lang)}</dd></div>
     <div><dt>{x.series}</dt><dd>{s(acquisition.numberOfSeries)||d.notRecorded}</dd></div>
     <div><dt>{x.instances}</dt><dd>{s(acquisition.numberOfInstances)||d.notRecorded}</dd></div>
    </dl>:<StateMessage kind="empty" message={x.noAcquisition} lang={lang}/>}
   </Panel>
   <Panel title={x.reports}>
    {reports.length?<WorklistTable caption={x.reports} rows={reports} rowKey={v=>s(v.versionId)} clinical rowTone={v=>v.criticalFinding?"urgent":undefined} columns={[
     {key:"version",label:x.versionNo,numeric:true,render:v=>s(v.versionNo)},
     {key:"kind",label:x.kind,render:v=>stateLabel(v.kind,lang)},
     {key:"status",label:x.state,render:v=>stateLabel(v.status,lang)},
     {key:"author",label:x.author,render:v=>who(v.authorId)},
     {key:"verified",label:x.verifiedBy,render:v=>v.verifiedBy?who(v.verifiedBy):"—"},
     {key:"critical",label:x.critical,render:v=>v.criticalFinding?<Badge tone="urgent">{x.critical}</Badge>:d.no}]}/>
     :<StateMessage kind="empty" message={x.noReports} lang={lang}/>}
   </Panel>
   {latest&&<Panel title={x.latest}>
    <dl className={detailCss.facts}>
     <div><dt>{x.findings}</dt><dd><p className={detailCss.text}>{s(latest.findings)||d.notRecorded}</p></dd></div>
     <div><dt>{x.impression}</dt><dd><p className={detailCss.text}>{s(latest.impression)||d.notRecorded}</p></dd></div>
     {s(latest.comparison)&&<div><dt>{x.comparison}</dt><dd><p className={detailCss.text}>{s(latest.comparison)}</p></dd></div>}
     {s(latest.amendmentReasonCode)&&<div><dt>{x.amendReason}</dt><dd>{stateLabel(latest.amendmentReasonCode,lang)}</dd></div>}
    </dl>
   </Panel>}
   <Timeline events={events.map(e=>({key:s(e.seq),at:e.occurredAt,title:stateLabel(e.eventType,lang)}))}/>
   <Related links={[{href:screenPath("M12-S01"),label:screenLabel("M12-S01",lang)}]}/>
  </>}
 </RecordPage>;
}

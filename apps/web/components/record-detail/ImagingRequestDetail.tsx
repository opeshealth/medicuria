"use client";
/**
 * One imaging request, read through /api/imaging/proxy/requests/{id}: the request, its safety screening state, its bookings,
 * the scan with its dose, its measurements, its report versions, its critical findings and the event history the imaging service
 * recorded. The next step and the other actions of the signed-in job open the form of that step with this request chosen; the
 * service checks the right again.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {badgeTone} from "../../lib/status-colours";
import {Dw8} from "../drawn/Dw8";
import Link from "next/link";
import {useCallback,useEffect} from "react";
import {Ban,CalendarClock,FilePen,FilePlus,Repeat} from "lucide-react";
import {Badge,Panel,StateMessage,WorklistTable} from "./drawn-kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {useImagingSettings} from "../../lib/imaging/department-settings";
import {imagingPrintPath} from "../../lib/imaging/print";
import {measurementLabel,measurementUnit} from "../../lib/imaging/echo-measurements";
import {paymentKind,paymentWords} from "../../lib/payment-state";
import type {ArrivalScreening} from "../../lib/imaging/arrival-safety";
import {ArrivalAnswers,carry,rememberOpened} from "../imaging/ImagingWorkbench";
import {Pill,StepButton,nextStep,orderOfDetail,type ImagingRole} from "../imaging-drawn/ImagingDrawnPages";
import {FormButton} from "../imaging-drawn/DrawnExtras";
import {RepeatForm} from "../imaging-drawn/ImagingDrawnForms";
import {StudyRecordParts} from "../imaging-drawn/ReportKit";
import {STATUS,STATUS_TONE,T,type Drawn} from "../imaging-drawn/imaging-drawn-text";
import {holdsOlderReport,olderReportWords,type ReportHeld} from "../../lib/imaging/report-held";
import {Facts,RecordPage,RecordPatient,Related,Timeline,detailCss,readJson,rows,s,useDetailText,useRecord,useWhen,useWho,type Row} from "./RecordDetail";

const TEXT={
 en:{title:"Imaging request",exam:"Examination",number:"Examination no.",modality:"Modality",priority:"Priority",screening:"Safety screening",state:"Status",cancelled:"Cancelled",
  indication:"Clinical question",contrast:"Contrast required",bookings:"Bookings",startsAt:"Starts",noBookings:"Not booked yet.",
  acquisition:"Acquisition",outcome:"Outcome",series:"Series",instances:"Images",noAcquisition:"The examination has not been performed yet.",
  reports:"Report versions",versionNo:"Version",kind:"Kind",author:"Author",verifiedBy:"Verified by",critical:"Critical finding",noReports:"No report has been written yet.",
  latest:"Latest verified report",findings:"Findings",impression:"Impression",comparison:"Comparison",amendReason:"Amendment reason",
  orderedBy:"Ordered by",orderedAt:"Ordered",recordedAt:"Recorded",protocol:"Protocol",arrived:"Arrived",missed:"Missed appointments",payment:"Payment",released:"Results released",performedAt:"Performed",performedBy:"Performed by",contrastGiven:"Contrast given",dose:"Radiation dose",
  safety:"Safety screening",atOrder:"Result at the order",decision:"Radiologist decision",reason:"Reason",measurements:"Measurements",measurement:"Measurement",value:"Value",
  repeats:"Repeated or rejected images",count:"Images",criticalTitle:"Critical findings",raised:"Raised",calls:"Calls recorded",acknowledged:"Acknowledged",notYet:"Not yet",
  reschedule:"Reschedule",cancel:"Cancel order",amend:"Add addendum or amendment"},
 fr:{title:"Demande d’imagerie",exam:"Examen",number:"N° d’examen",modality:"Modalité",priority:"Priorité",screening:"Questionnaire de sécurité",state:"Statut",cancelled:"Annulée",
  indication:"Question clinique",contrast:"Produit de contraste requis",bookings:"Rendez-vous",startsAt:"Début",noBookings:"Pas encore programmé.",
  acquisition:"Acquisition",outcome:"Résultat",series:"Séries",instances:"Images",noAcquisition:"L’examen n’a pas encore été réalisé.",
  reports:"Versions du compte rendu",versionNo:"Version",kind:"Type",author:"Auteur",verifiedBy:"Vérifié par",critical:"Résultat critique",noReports:"Aucun compte rendu n’a encore été rédigé.",
  latest:"Dernier compte rendu vérifié",findings:"Constatations",impression:"Conclusion",comparison:"Comparaison",amendReason:"Motif de la modification",
  orderedBy:"Demandé par",orderedAt:"Demandé le",recordedAt:"Noté le",protocol:"Protocole",arrived:"Arrivé le",missed:"Rendez-vous manqués",payment:"Paiement",released:"Résultats remis",performedAt:"Réalisé le",performedBy:"Réalisé par",contrastGiven:"Produit de contraste administré",dose:"Dose de rayonnement",
  safety:"Dépistage de sécurité",atOrder:"Résultat à la demande",decision:"Décision du radiologue",reason:"Motif",measurements:"Mesures",measurement:"Mesure",value:"Valeur",
  repeats:"Images reprises ou rejetées",count:"Images",criticalTitle:"Découvertes critiques",raised:"Signalée le",calls:"Appels notés",acknowledged:"Accusé de réception",notYet:"Pas encore",
  reschedule:"Reprogrammer",cancel:"Annuler la demande",amend:"Ajouter un addendum ou une rectification"},
};

/** The step of the drawn strip each state stands at. */
const STRIP:Partial<Record<Drawn,string>>={New:"REQUESTED",Returned:"RETURNED",Review:"REQUESTED",Declined:"REQUESTED","To schedule":"VETTED","No show":"VETTED",Scheduled:"SCHEDULED",Arrived:"ARRIVED",Ready:"READY","To report":"ACQUIRED",Draft:"REPORTED","To verify":"REPORTED",Verified:"VERIFIED",Released:"RELEASED"};

/** One imaging request with its state, its history and the next step of the job that opened it. */
export function ImagingRequestDetail({requestId}:{requestId:string}){
 const {lang,t:d}=useDetailText();
 const x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Row>("/api/imaging/proxy/requests/"+id);
  return r.ok&&s(r.data.requestId).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(requestId,load);
 const rules=useImagingSettings();
 const mayVerify=useMayRead("imagingVerify"),mayApprove=useMayRead("imagingApprove"),mayAcquire=useMayRead("imagingAcquire"),mayReport=useMayRead("imagingReport"),
  maySchedule=useMayRead("imagingSchedule"),mayView=useMayRead("imagingViewer"),mayCancel=useMayRead("imagingCancel");
 // "Resume" on the imaging home comes back here.
 const isOpen=state.kind==="ready",isImaging=mayVerify||mayAcquire||mayReport;
 useEffect(()=>{if(isOpen&&isImaging)rememberOpened(requestId.toLowerCase());},[isOpen,isImaging,requestId]);
 const r=state.kind==="ready"?state.data:null;
 const bookings=rows(r?.bookings),reports=rows(r?.reports),events=rows(r?.events);
 const acquisition=r?.acquisition&&typeof r.acquisition==="object"?r.acquisition as Row:null;
 const latest=[...reports].filter(v=>v.status==="VERIFIED").sort((a,b)=>Number(b.versionNo)-Number(a.versionNo))[0];
 const arrivals=rows(r?.arrivalScreenings),review=r?.screeningReview&&typeof r.screeningReview==="object"?r.screeningReview as Row:null;
 const alerts=rows(r?.criticalAlerts),repeats=rows(r?.repeatRejects),measures=rows(r?.measurements);
 const asked=[...arrivals].reverse().find(a=>a.answers),decided=[...arrivals].reverse().find(a=>a.kind==="REVIEW");
 const order=r?orderOfDetail(r):null,done=!!acquisition;
 // The scan room also receives an ultrasound patient; its report belongs to a job that may write reports.
 const role:ImagingRole|null=mayVerify?(mayApprove?"head":"radiologist"):mayReport?"sonographer":!mayAcquire?null:order?.mod==="US"&&!done?"sonographer":"radiographer";
 const step=order&&role?nextStep(order,role,T[lang],"",rules.vettingRequired,rules.imagingWalkIn,rules.sonographerPreliminaryReports):null;
 const take=()=>carry(requestId.toLowerCase());
 const link=(screen:string,label:string,I:typeof Ban)=><Link className="button-secondary b" href={screenPath(screen)} onClick={take}><I aria-hidden="true"/><span>{label}</span></Link>;
 const verified=reports.some(v=>v.status==="VERIFIED"),last=[...reports].sort((a,b)=>Number(b.versionNo)-Number(a.versionNo))[0];
 // The next step first, then at most the one or two other actions this state allows (drawing 8, order page).
 const actions=order&&!r?.cancelledAt?<>
  {step&&<StepButton primary step={step} o={order}/>}
  {!!role&&maySchedule&&step?.screen!=="M12-S03"&&(order.st==="Scheduled"||order.st==="No show")&&link("M12-S03",x.reschedule,CalendarClock)}
  {!role&&mayCancel&&!done&&link("M12-S03",x.cancel,Ban)}
  {mayAcquire&&!mayVerify&&done&&<FormButton lang={lang} label={["Log repeat or reject","Noter une reprise ou un rejet"]} icon={Repeat}><RepeatForm requestId={requestId} lang={lang} t={T[lang]} onDone={()=>void reload()}/></FormButton>}
  {mayVerify&&last?.status==="VERIFIED"&&link("M12-S06",x.amend,FilePlus)}
  {mayVerify&&verified&&order.reportOpen&&link("M12-S06",T[lang].finishReport,FilePen)}
 </>:undefined;
 const dose=acquisition?[acquisition.ctdiVolMgy&&"CTDIvol "+acquisition.ctdiVolMgy+" mGy",acquisition.dlpMgyCm&&(lang==="fr"?"PDL ":"DLP ")+acquisition.dlpMgyCm+" mGy·cm",acquisition.dapGyCm2&&(lang==="fr"?"PDS ":"DAP ")+acquisition.dapGyCm2+" Gy·cm²"].filter(Boolean).join(" · "):"";
 return <RecordPage kind="imagingRequest" wrap={Dw8} actions={actions} title={x.title} lead={r?[s(r.procedureDisplay),s(r.accessionNumber)].filter(Boolean).join(" · "):undefined} state={state} onRetry={()=>void reload()}>
  {r&&order&&<>
   {!r.cancelledAt&&<StudyRecordParts part="steps" lang={lang} state={STRIP[order.st]??""} imaged={done} verified={verified} printHref=""/>}
   <RecordPatient patientId={r.patientId} detail={s(r.procedureDisplay)}/>
   <Facts facts={[
    {label:x.state,value:r.cancelledAt?<Badge>{x.cancelled}</Badge>:<Pill tone={STATUS_TONE[order.st]}>{STATUS[lang][order.st]}</Pill>},
    {label:x.exam,value:s(r.procedureDisplay)},
    {label:x.number,value:s(r.accessionNumber)},
    {label:x.modality,value:s(r.modalityCode)},
    {label:x.priority,value:<Badge tone={badgeTone(r.priority)}>{stateLabel(r.priority,lang)}</Badge>},
    {label:x.screening,value:stateLabel(r.screeningState,lang)},
    {label:x.indication,value:s(r.indication)},
    {label:x.contrast,value:typeof r.contrastRequired==="boolean"?(r.contrastRequired?d.yes:d.no):""},
    {label:x.orderedBy,value:who(r.requesterId)},
    {label:x.orderedAt,value:when(r.createdAt)},
    {label:x.protocol,value:s(r.vettingProtocol),hidden:!r.vettingProtocol},
    {label:x.payment,value:paymentWords(order,"imaging",lang==="fr"),hidden:!paymentKind(order)},
    {label:x.missed,value:s(order.noShowCount),hidden:!order.noShowCount},
    {label:x.arrived,value:when(r.arrivedAt),hidden:!r.arrivedAt},
    {label:x.released,value:[when(r.releasedAt),stateLabel(r.releasedToCode,lang),s(r.releaseCollectorName)].filter(Boolean).join(" · "),hidden:!r.releasedAt},
    {label:x.reports,value:<strong>{olderReportWords(r as ReportHeld,lang==="fr")}</strong>,hidden:!holdsOlderReport(r as ReportHeld)},
    {label:x.cancelled,value:r.cancelledAt?when(r.cancelledAt):"",hidden:!r.cancelledAt},
   ]}/>
   <Panel title={x.bookings}>
    {bookings.length?<WorklistTable caption={x.bookings} rows={bookings} rowKey={b=>s(b.bookingId)} columns={[
     {key:"starts",label:x.startsAt,render:b=>when(b.startsAt)},
     {key:"status",label:x.state,render:b=>stateLabel(b.status,lang)}]}/>
     :<StateMessage kind="empty" message={x.noBookings} lang={lang}/>}
   </Panel>
   <Panel title={x.safety}>
    <dl className="kv">
     <div><dt>{x.atOrder}</dt><dd>{stateLabel(r.screeningState,lang)}</dd></div>
     {review&&<div><dt>{x.decision}</dt><dd>{stateLabel(review.decision,lang)} · {who(review.reviewerId)}</dd></div>}
     {review&&<div><dt>{x.reason}</dt><dd>{stateLabel(review.reasonCode,lang)}</dd></div>}
     {decided&&<div><dt>{x.decision}</dt><dd>{[stateLabel(decided.outcome,lang),decided.reasonCode?stateLabel(decided.reasonCode,lang):"",who(decided.recordedBy)].filter(Boolean).join(" · ")}</dd></div>}
    </dl>
    {asked&&<ArrivalAnswers a={asked as unknown as ArrivalScreening} by={who(asked.recordedBy)} lang={lang}/>}
   </Panel>
   <Panel title={x.acquisition}>
    {acquisition?<dl className={detailCss.facts}>
     <div><dt>{x.outcome}</dt><dd>{stateLabel(acquisition.outcome,lang)}</dd></div>
     <div><dt>{x.series}</dt><dd>{s(acquisition.numberOfSeries)||d.notRecorded}</dd></div>
     <div><dt>{x.instances}</dt><dd>{s(acquisition.numberOfInstances)||d.notRecorded}</dd></div>
     <div><dt>{x.performedAt}</dt><dd>{when(acquisition.performedAt)}</dd></div>
     <div><dt>{x.performedBy}</dt><dd>{who(acquisition.performedBy)}</dd></div>
     <div><dt>{x.contrastGiven}</dt><dd>{acquisition.contrastGiven==null?d.notRecorded:acquisition.contrastGiven?[d.yes,s(acquisition.contrastAgent),acquisition.contrastVolumeMl?acquisition.contrastVolumeMl+" mL":""].filter(Boolean).join(" · "):d.no}</dd></div>
     {order.mod!=="US"&&<div><dt>{x.dose}</dt><dd>{dose||d.notRecorded}</dd></div>}
    </dl>:<StateMessage kind="empty" message={x.noAcquisition} lang={lang}/>}
    {repeats.length>0&&<WorklistTable caption={x.repeats} rows={repeats} rowKey={v=>s(v.repeatId)} columns={[
     {key:"reason",label:x.repeats,render:v=>stateLabel(v.reasonCode,lang)},
     {key:"count",label:x.count,numeric:true,render:v=>s(v.rejectedCount)},
     {key:"at",label:x.recordedAt,render:v=>when(v.recordedAt)}]}/>}
   </Panel>
   {measures.length>0&&<Panel title={x.measurements}><WorklistTable caption={x.measurements} rows={measures} rowKey={m=>s(m.measurementCode)} columns={[
    {key:"name",label:x.measurement,render:m=>measurementLabel(s(m.measurementCode),lang)},
    {key:"value",label:x.value,numeric:true,render:m=>s(m.valueText)+" "+measurementUnit(s(m.measurementCode),s(m.unitCode),lang)}]}/></Panel>}
   <Panel title={x.reports}>
    {reports.length?<WorklistTable caption={x.reports} rows={reports} rowKey={v=>s(v.versionId)} clinical rowTone={v=>v.criticalFinding?"urgent":undefined} columns={[
     {key:"version",label:x.versionNo,numeric:true,render:v=>s(v.versionNo)},
     {key:"kind",label:x.kind,render:v=>stateLabel(v.kind,lang)},
     {key:"status",label:x.state,render:v=>stateLabel(v.status,lang)},
     {key:"author",label:x.author,render:v=>who(v.authorId)},
     {key:"verified",label:x.verifiedBy,render:v=>v.verifiedBy?who(v.verifiedBy):"—"},
     {key:"critical",label:x.critical,render:v=>v.criticalFinding?<Badge tone="critical">{x.critical}</Badge>:d.no}]}/>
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
   {alerts.length>0&&<Panel title={x.criticalTitle}><WorklistTable caption={x.criticalTitle} rows={alerts} rowKey={a=>s(a.alertId)} columns={[
    {key:"raised",label:x.raised,render:a=>when(a.raisedAt)},
    {key:"calls",label:x.calls,numeric:true,render:a=>String(rows(a.attempts).length)},
    {key:"ack",label:x.acknowledged,render:a=>a.acknowledgedAt?when(a.acknowledgedAt)+" · "+who(a.acknowledgedBy):<Badge tone="urgent">{x.notYet}</Badge>}]}/></Panel>}
   <StudyRecordParts part="record" lang={lang} state="" imaged={done} verified={verified} printHref={imagingPrintPath(requestId)} pacsHref={mayView?screenPath("M12-S05"):undefined} onViewer={take} detail={r}/>
   <Timeline events={events.map(e=>({key:s(e.seq),at:e.occurredAt,title:stateLabel(e.eventType,lang)}))}/>
   <Related links={[{href:screenPath("M12-S01"),label:screenLabel("M12-S01",lang)}]}/>
  </>}
 </RecordPage>;
}

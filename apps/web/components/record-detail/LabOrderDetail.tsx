"use client";
/**
 * One laboratory order: the order, its specimens, its results and its released report versions, read through /api/lab/proxy.
 * The history is the steps the laboratory service time-stamped (requested, accepted, collected, received, rejected, entered,
 * verified, released); nothing is inferred. The one next step opens the existing laboratory screen with the order carried in memory.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {badgeTone} from "../../lib/status-colours";
import {Dw6} from "../drawn/Dw6";
import Link from "next/link";
import {useCallback,useMemo} from "react";
import {ClipboardCheck,FileText,FlaskConical,PackageCheck,TestTube,type LucideIcon} from "lucide-react";
import {type Tone} from "../dashboards/kit";
import {Badge,Panel,StateMessage,WorklistTable} from "./drawn-kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {handoffLabTask,type LabTask} from "../lab/lab-workflow";
import {criticalGap} from "../../lib/lab/critical-check.mjs";
import {LAB_TEXT,labFlag,labStatus,plainCode} from "../lab/lab-text";
import {Facts,RecordPage,RecordPatient,Related,Timeline,readJson,rows,s,useDetailText,usePart,useRecord,useWhen,useWho,type Row,type TimelineEvent} from "./RecordDetail";

const TEXT={en:{title:"Laboratory order",clinician:"Requested by",accepted:"Accepted",tests:"Tests",container:"Container",rejectReason:"Rejection reason",
 stepRequested:"Order requested",stepAccepted:"Order accepted",stepCollected:"Specimen collected",stepReceived:"Specimen received",stepRejected:"Specimen rejected",
 stepEntered:"Result entered",stepVerified:"Result verified",stepReleased:"Report released",historyTitle:"Recorded steps",
 returned:"Returned by the laboratory",outside:"Outside laboratory results",outsideLab:"Laboratory",reportNo:"Report number",comment:"Comment for the doctor",reviewed:"Reviewed"},
 fr:{title:"Demande de laboratoire",clinician:"Demandé par",accepted:"Acceptée",tests:"Examens",container:"Contenant",rejectReason:"Motif du rejet",
 stepRequested:"Demande enregistrée",stepAccepted:"Demande acceptée",stepCollected:"Échantillon prélevé",stepReceived:"Échantillon réceptionné",stepRejected:"Échantillon rejeté",
 stepEntered:"Résultat saisi",stepVerified:"Résultat vérifié",stepReleased:"Rapport validé",historyTitle:"Étapes enregistrées",
 returned:"Renvoyée par le laboratoire",outside:"Résultats de laboratoires extérieurs",outsideLab:"Laboratoire",reportNo:"Numéro du compte rendu",comment:"Commentaire pour le médecin",reviewed:"Vérifié"}};

const NEXT:Record<string,{screen:LabTask;label:"doCollect"|"doReceive"|"doEnter"|"doVerify"|"doReport";icon:LucideIcon}>={
 ACCEPTED:{screen:"M11-S03",label:"doCollect",icon:TestTube},RECOLLECT_REQUIRED:{screen:"M11-S03",label:"doCollect",icon:TestTube},
 COLLECTED:{screen:"M11-S04",label:"doReceive",icon:PackageCheck},RECEIVED:{screen:"M11-S06",label:"doEnter",icon:FlaskConical},
 PROCESSED:{screen:"M11-S07",label:"doVerify",icon:ClipboardCheck},VERIFIED:{screen:"M11-S09",label:"doReport",icon:FileText},
};
const lab=(route:string)=>"/api/lab/proxy/"+route;

/** One laboratory order with samples, results and reports. Each part says for itself when it could not be read. */
export function LabOrderDetail({orderId}:{orderId:string}){
 const {lang}=useDetailText();
 const t=LAB_TEXT[lang],x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Row>(lab("orders/"+id));
  return r.ok&&s(r.data.orderId).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(orderId,load);
 const ready=state.kind==="ready";
 const results=usePart(ready,useCallback(()=>readJson<{results:Row[]}>(lab("orders/"+orderId+"/results")),[orderId]));
 const reports=usePart(ready,useCallback(()=>readJson<{reports:Row[]}>(lab("orders/"+orderId+"/reports")),[orderId]));
 const catalogue=usePart(ready,useCallback(()=>readJson<{versions:Row[]}>(lab("config/TEST")),[]));
 const names=useMemo(()=>catalogue.kind==="ready"?Object.fromEntries(rows(catalogue.data.versions).filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode),s(v.display)||plainCode(s(v.testCode))])):{} as Record<string,string>,[catalogue]);
 const testNames=(codes:unknown)=>(Array.isArray(codes)?codes:[codes]).map(s).filter(Boolean).map(c=>names[c]??plainCode(c)).join(", ");
 const order=ready?state.data:null;
 const specimens=rows(order?.specimens);
 const resultRows=results.kind==="ready"?rows(results.data.results):[];
 const reportRows=reports.kind==="ready"?rows(reports.data.reports):[];
 const status=(code:unknown)=>{const tone:Tone|undefined=code==="VERIFIED"?"good":code==="RECOLLECT_REQUIRED"||code==="REJECTED"||code==="RETURNED"?"warning":code==="CANCELLED"||code==="SUPERSEDED"?undefined:"info";return <Badge tone={tone}>{labStatus(t,lang,code)}</Badge>;};
 const flag=(code:unknown)=>{const v=s(code);return v?<Badge tone={v.startsWith("CRITICAL")?"critical":v==="NORMAL"||v==="WITHIN_REFERENCE"?"good":v==="NOT_EVALUATED"?undefined:"warning"}>{labFlag(t,lang,v)}</Badge>:"—";};
 const events:TimelineEvent[]=order?[
  {key:"requested",at:order.requestedAt,title:x.stepRequested,detail:who(order.orderingClinicianId)},
  ...(order.acceptedAt?[{key:"accepted",at:order.acceptedAt,title:x.stepAccepted}]:[]),
  ...specimens.flatMap(sp=>[
   ...(sp.collectedAt?[{key:"c"+s(sp.specimenId),at:sp.collectedAt,title:x.stepCollected,detail:s(sp.accessionNo)}]:[]),
   ...(sp.receivedAt?[{key:"r"+s(sp.specimenId),at:sp.receivedAt,title:x.stepReceived,detail:s(sp.accessionNo)}]:[]),
   ...(sp.rejectedAt?[{key:"x"+s(sp.specimenId),at:sp.rejectedAt,title:x.stepRejected,detail:[s(sp.accessionNo),plainCode(s(sp.rejectReasonCode))].filter(Boolean).join(" · ")}]:[]),
  ]),
  ...resultRows.flatMap(r=>[
   ...(r.enteredAt?[{key:"e"+s(r.resultId),at:r.enteredAt,title:x.stepEntered,detail:testNames(r.testCode)+" · "+s(r.analyteCode)}]:[]),
   ...(r.verifiedAt?[{key:"v"+s(r.resultId),at:r.verifiedAt,title:x.stepVerified,detail:testNames(r.testCode)+" · "+s(r.analyteCode)}]:[]),
  ]),
  ...reportRows.filter(r=>r.releasedAt).map(r=>({key:"p"+s(r.reportId||r.reportVersion),at:r.releasedAt,title:x.stepReleased,detail:t.version+" "+s(r.reportVersion)})),
 ]:[];
 const next=order?NEXT[s(order.status)]:undefined;
 const NextIcon=next?.icon;
 return <RecordPage kind="labOrder" wrap={Dw6} title={x.title} lead={order?testNames(order.tests):undefined} state={state} onRetry={()=>void reload()}
  actions={next&&NextIcon?<Link className="button-primary" href={screenPath(next.screen)} onClick={()=>handoffLabTask(next.screen,{order:orderId})}><NextIcon aria-hidden="true"/>{t[next.label]}</Link>:undefined}>
  {order&&<>
   <RecordPatient patientId={order.patientId} detail={testNames(order.tests)}/>
   <Facts facts={[
    {label:t.status,value:status(order.status)},
    {label:t.priority,value:<Badge tone={badgeTone(order.priority)}>{stateLabel(order.priority,lang)}</Badge>},
    {label:x.tests,value:testNames(order.tests)},
    {label:t.requested,value:when(order.requestedAt)},
    {label:x.clinician,value:who(order.orderingClinicianId)},
    {label:x.accepted,value:order.acceptedAt?when(order.acceptedAt):""},
    {label:t.indication,value:s(order.indication)},
    {label:t.constraints,value:s(order.collectionConstraints)},
    {label:x.returned,value:order.returnedAt?[when(order.returnedAt),plainCode(s(order.returnReasonCode),lang),s(order.returnNote)].filter(Boolean).join(" · "):""},
   ]}/>
   <Panel title={t.specimens}>
    {specimens.length?<WorklistTable caption={t.specimens} rows={specimens} rowKey={r=>s(r.specimenId)} clinical columns={[
     {key:"accession",label:t.accession,render:r=>s(r.accessionNo)||"—"},
     {key:"type",label:t.specimenType,render:r=>plainCode(s(r.specimenTypeCode))||"—"},
     {key:"container",label:x.container,render:r=>plainCode(s(r.containerCode))||"—"},
     {key:"status",label:t.status,render:r=>status(r.status)},
     {key:"collected",label:t.collected,render:r=>r.collectedAt?when(r.collectedAt):"—"},
     {key:"received",label:t.received,render:r=>r.receivedAt?when(r.receivedAt):"—"},
     {key:"reject",label:x.rejectReason,render:r=>plainCode(s(r.rejectReasonCode))||"—"}]}/>
     :<StateMessage kind="empty" message={t.noSpecimens} lang={lang}/>}
   </Panel>
   <Panel title={t.results}>
    {results.kind==="loading"?<StateMessage kind="loading" message={t.loading} lang={lang}/>
     :results.kind==="failed"?<StateMessage kind="unavailable" message={t.orderFailed} lang={lang}/>
     :resultRows.length?<WorklistTable caption={t.results} rows={resultRows} rowKey={r=>s(r.resultId)} clinical columns={[
      {key:"test",label:t.test,render:r=>testNames(r.testCode)},
      {key:"analyte",label:t.analyte,render:r=>s(r.analyteCode)},
      {key:"value",label:t.value,render:r=>r.valueKind==="NOT_PERFORMED"?t.kinds.NOT_PERFORMED:[s(r.valueNumeric??r.valueText),s(r.unit)].filter(Boolean).join(" ")||"—"},
      {key:"range",label:t.range,render:r=>r.referenceLower==null&&r.referenceUpper==null?t.rangeNotSet:s(r.referenceLower??"…")+" – "+s(r.referenceUpper??"…")},
      {key:"flag",label:t.flag,render:r=>{const g=criticalGap(r,lang);return <>{flag(r.interpretation)}{g&&<small> {g.words}</small>}</>;}},
      {key:"status",label:t.status,render:r=>status(r.status)}]}/>
     :<StateMessage kind="empty" message={t.nothingWaiting} lang={lang}/>}
   </Panel>
   {/* Reviewed results of outside laboratories, as written on their report. */}
   {rows(order.outsideResults).length>0&&<Panel title={x.outside}>
    <WorklistTable caption={x.outside} rows={rows(order.outsideResults)} rowKey={r=>s(r.sendoutId)} clinical columns={[
     {key:"test",label:t.test,render:r=>s(r.testText)},
     {key:"value",label:t.value,render:r=>s(r.resultText)||"—"},
     {key:"lab",label:x.outsideLab,render:r=>s(r.outsideLabName)||"—"},
     {key:"no",label:x.reportNo,render:r=>s(r.theirReportNo)||"—"},
     {key:"comment",label:x.comment,render:r=>s(r.comment)||"—"},
     {key:"reviewed",label:x.reviewed,render:r=>when(r.reviewedAt)}]}/>
   </Panel>}
   <Panel title={t.reports}>
    {reports.kind==="loading"?<StateMessage kind="loading" message={t.loading} lang={lang}/>
     :reports.kind==="failed"?<StateMessage kind="unavailable" message={t.orderFailed} lang={lang}/>
     :reportRows.length?<WorklistTable caption={t.reports} rows={reportRows} rowKey={r=>s(r.reportId)||s(r.reportVersion)} columns={[
      {key:"version",label:t.version,numeric:true,render:r=>s(r.reportVersion)},
      {key:"released",label:t.released,render:r=>when(r.releasedAt)},
      {key:"reason",label:t.reason,render:r=>plainCode(s(r.amendmentReasonCode))||"—"},
      {key:"note",label:t.note,render:r=>s(r.amendmentNote)||"—"}]}/>
     :<StateMessage kind="empty" message={t.noReports} lang={lang}/>}
   </Panel>
   <Timeline title={x.historyTitle} events={events} state={results.kind==="loading"||reports.kind==="loading"?{kind:"loading"}:undefined}/>
   <Related links={[{href:screenPath("M11-S01"),label:screenLabel("M11-S01",lang)}]}/>
  </>}
 </RecordPage>;
}

"use client";
/**
 * One medication order, read through /api/medication/proxy/detail/{id}: the prescription as written (medicine, dose, route,
 * frequency, supply), its safety assessments, its dispensing and its version history as the medication service recorded them.
 * Holding, stopping and re-assessing stay on the existing prescribing screens.
 */
import {useCallback} from "react";
import {Badge,Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {dict,label} from "../medication/medication-i18n";
import {Facts,RecordPage,RecordPatient,Related,Timeline,readJson,rows,s,useDetailText,useRecord,useWhen,useWho,type Row} from "./RecordDetail";

const TEXT={
 en:{title:"Prescription",assessments:"Safety assessments",noAssessments:"No safety assessment is recorded.",findings:"Findings",dispensing:"Dispensing",noDispensing:"Nothing has been dispensed for this order.",
  quantity:"Quantity",decision:"Decision",handedOver:"Handed over",historyTitle:"Order history",independent:"Independent check"},
 fr:{title:"Prescription",assessments:"Évaluations de sécurité",noAssessments:"Aucune évaluation de sécurité n’est enregistrée.",findings:"Constats",dispensing:"Dispensation",noDispensing:"Rien n’a été dispensé pour cette prescription.",
  quantity:"Quantité",decision:"Décision",handedOver:"Remis",historyTitle:"Historique de la prescription",independent:"Double contrôle"},
};
const obj=(v:unknown):Row=>v&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
const first=(v:unknown):Row=>obj(rows(v)[0]);
const qty=(v:unknown)=>{const q=obj(v);return q.value==null?"":[s(q.value),s(q.code)].filter(Boolean).join(" ");};

export function PrescriptionDetail({orderId}:{orderId:string}){
 const {lang,t:d}=useDetailText();
 const m=dict[lang],x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Row>("/api/medication/proxy/detail/"+id);
  return r.ok&&s(r.data.orderId).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(orderId,load);
 const o=state.kind==="ready"?state.data:null;
 const fhir=obj(o?.fhir),dosage=first(fhir.dosageInstruction);
 const medicine=s(obj(fhir.medicationReference).display);
 const code=(v:unknown)=>s(first(obj(obj(v).code??v).coding).code)||s(first(obj(v).coding).code);
 const assessments=rows(o?.assessments),fulfilment=rows(o?.fulfilment),versions=rows(o?.versions);
 return <RecordPage kind="prescription" title={x.title} lead={medicine||undefined} state={state} onRetry={()=>void reload()}>
  {o&&<>
   <RecordPatient patientId={o.patientId} detail={medicine+(o.highAlert?" ("+m.highAlert+")":"")}/>
   <Facts facts={[
    {label:d.status,value:<Badge tone="info">{label(lang,"st",s(o.status))}</Badge>},
    {label:m.medication,value:medicine},
    {label:m.dose,value:qty(first(dosage.doseAndRate).doseQuantity)},
    {label:m.routeCode,value:code(dosage.route)},
    {label:m.freqCode,value:code(dosage.timing)},
    {label:m.asNeeded,value:typeof dosage.asNeededBoolean==="boolean"?(dosage.asNeededBoolean?d.yes:d.no):""},
    {label:m.dispenseQty,value:qty(obj(fhir.dispenseRequest).quantity)},
    {label:m.priority,value:s(fhir.priority)?stateLabel(fhir.priority,lang):""},
    {label:m.prescriber,value:who(o.prescriberId)},
    {label:m.highAlert,value:o.highAlert?<Badge tone="warning">{d.yes}</Badge>:d.no},
    {label:m.review,value:o.reviewRequired?<Badge tone="warning">{d.yes}</Badge>:d.no},
    {label:x.independent,value:o.independentCheck?who(o.independentCheck):""},
   ]}/>
   <Panel title={x.assessments}>
    {assessments.length?<WorklistTable caption={x.assessments} rows={assessments} rowKey={a=>s(a.assessmentId)} columns={[
     {key:"when",label:d.when,render:a=>when(a.recordedAt)},
     {key:"outcome",label:m.outcome,render:a=>stateLabel(a.outcome,lang)},
     {key:"findings",label:x.findings,render:a=>rows(a.findings).map(f=>stateLabel(f.severity,lang)+": "+stateLabel(f.code,lang)).join("; ")||"—"},
     {key:"override",label:m.reasonCode,render:a=>a.overrideReasonCode?stateLabel(a.overrideReasonCode,lang):"—"}]}/>
     :<StateMessage kind="empty" message={x.noAssessments} lang={lang}/>}
   </Panel>
   <Panel title={x.dispensing}>
    {fulfilment.length?<WorklistTable caption={x.dispensing} rows={fulfilment} rowKey={f=>s(f.ticketId)} columns={[
     {key:"qty",label:x.quantity,render:f=>[s(f.quantity),s(f.unitCode)].filter(Boolean).join(" ")||"—"},
     {key:"decision",label:x.decision,render:f=>s(f.decision)?label(lang,"st",s(f.decision)):"—"},
     {key:"handed",label:x.handedOver,render:f=>f.handedOverAt?when(f.handedOverAt):"—"}]}/>
     :<StateMessage kind="empty" message={x.noDispensing} lang={lang}/>}
   </Panel>
   <Timeline title={x.historyTitle} events={versions.map(v=>({key:"v"+s(v.version),at:v.recordedAt,title:label(lang,"st",s(v.status))||s(v.status),
    detail:[who(v.recordedBy),v.reasonCode?stateLabel(v.reasonCode,lang):""].filter(Boolean).join(" · ")}))}/>
   <Related links={[{href:screenPath("M08-S01"),label:screenLabel("M08-S01",lang)}]}/>
  </>}
 </RecordPage>;
}

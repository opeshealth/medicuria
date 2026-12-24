"use client";
/**
 * One medication order, read through /api/medication/proxy/detail/{id}: the patient, the medicine line as written (medicine linked to
 * its own page, dose, route, frequency, duration, quantity, indication), the prescriber and dates, its safety assessments, its
 * dispensing and its version history as the medication service recorded them. The next steps (safety review, dispensing, hold or
 * stop) open the task screens that already do them under the service's checks, carrying the order in memory; they are offered only
 * when the order's status allows them and the person's role menu has the screen. Coming back re-reads the order from the service.
 */
// The drawing's own sheet first, so this page's overrides come after it.
import {Dw5} from "../drawn/Dw5";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {ArrowRight,ClipboardCheck,FileText,PauseCircle,Pill,RefreshCw,ShieldCheck,Stethoscope,Syringe,Truck} from "lucide-react";
import {type Tone} from "../dashboards/kit";
import {Badge,Panel,StateMessage} from "./drawn-kit";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {stashOrder} from "../pharmacy/task-context";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {dict,label} from "../medication/medication-i18n";
import {recordPath} from "./detail-routes.mjs";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {formularyEntryOf,prescriptionSteps,type PrescriptionStep} from "./medicine-links.mjs";
import {Facts,RecordPage,RecordPatient,RecordRows,Timeline,detailCss as css,readJson,rows,s,useDetailText,useRecord,useWhen,useWho,type Row} from "./RecordDetail";

const TEXT={
 en:{title:"Prescription",details:"Prescription details",written:"Written on",authorizedBy:"Authorized by",lines:"Medicine",medicineCol:"Medicine",openMedicine:"Open medicine",
  instructions:"Indication",assessments:"Safety assessments",noAssessments:"No safety assessment is recorded.",findings:"Findings",by:"By",
  dispensing:"Dispensing",noDispensing:"Nothing has been dispensed for this order.",quantity:"Quantity",decision:"Decision",handedOver:"Handed over",expires:"Release valid until",
  stop:"Stop",resolved:"Resolved",open:"Open",historyTitle:"Order history",independent:"Independent check",effective:"effective",
  dispensingNone:"Not dispensed yet",dispensingWaiting:"Waiting for the pharmacy",dispensingDone:"Handed over",dispensingStopped:"Stopped at the pharmacy",
  review:"Safety review and sign",dispense:"Dispense",change:"Hold, stop or cancel",refresh:"Refresh",visit:"Open the visit",administrations:"Doses given"},
 fr:{title:"Prescription",details:"Détails de la prescription",written:"Rédigée le",authorizedBy:"Autorisée par",lines:"Médicament",medicineCol:"Médicament",openMedicine:"Ouvrir le médicament",
  instructions:"Indication",assessments:"Évaluations de sécurité",noAssessments:"Aucune évaluation de sécurité n’est enregistrée.",findings:"Constats",by:"Par",
  dispensing:"Dispensation",noDispensing:"Rien n’a été dispensé pour cette prescription.",quantity:"Quantité",decision:"Décision",handedOver:"Remis",expires:"Libération valable jusqu’au",
  stop:"Arrêt",resolved:"Résolu",open:"Ouvert",historyTitle:"Historique de la prescription",independent:"Double contrôle",effective:"effet",
  dispensingNone:"Pas encore dispensée",dispensingWaiting:"En attente de la pharmacie",dispensingDone:"Remise",dispensingStopped:"Arrêtée à la pharmacie",
  review:"Revue de sécurité et signature",dispense:"Dispenser",change:"Suspendre, arrêter ou annuler",refresh:"Actualiser",visit:"Ouvrir la consultation",administrations:"Doses administrées"},
};
type Code={system:string;code:string};
const obj=(v:unknown):Row=>v&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
const first=(v:unknown):Row=>obj(rows(v)[0]);
/** The coding of a route ({coding:[…]}) or a timing ({code:{coding:[…]}}). */
const coding=(v:unknown):Code=>{const inner=obj(v).code,c=first(obj(inner??v).coding);return {system:s(c.system),code:s(c.code)};};
const STATUS_TONE:Record<string,Tone|undefined>={AUTHORIZED:"good",HELD:"warning",DRAFT:"info",CANCELLED:"urgent",DISCONTINUED:"urgent"};
const STEP_SCREEN:Record<PrescriptionStep,string>={review:"M08-S04",dispense:"M13-S02",change:"M08-S06"};
const STEP_ICON={review:ShieldCheck,dispense:Truck,change:PauseCircle};
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

/**
 * Words for coded values (route, frequency, units) from the hospital's published terminology lists, read under the reader's own
 * sign-in. A code the lists do not resolve, or a reader who may not read them, sees the code itself: nothing is guessed.
 */
function useCodeWords(codes:Code[],lang:"en"|"fr"){
 const key=[...new Set(codes.filter(c=>c.system&&c.code).map(c=>c.system+"\u0000"+c.code))].sort().join("\u0001");
 const [found,setFound]=useState<Record<string,{en:string;fr:string}>>({});
 useEffect(()=>{
  if(!key)return;
  let live=true;
  void (async()=>{
   const systems=await readJson<{items?:unknown}>("/api/content/proxy/code-systems?size=100");
   if(!live||!systems.ok)return;
   const byUri=new Map(rows(systems.data.items).map(x=>[s(x.systemUri),s(x.id)]));
   for(const pair of key.split("\u0001")){
    const [system,code]=pair.split("\u0000");
    const id=byUri.get(system);
    if(!id||code.length>64)continue;
    const r=await readJson<{items?:unknown}>("/api/content/proxy/concepts?size=25&systemId="+encodeURIComponent(id)+"&q="+encodeURIComponent(code));
    if(!live)return;
    const hit=r.ok?rows(r.data.items).find(c=>s(c.code)===code):undefined;
    if(hit)setFound(p=>({...p,[pair]:{en:s(hit.displayEn),fr:s(hit.displayFr)}}));
   }
  })();
  return()=>{live=false;};
 },[key]);
 return useCallback((c:Code)=>{const w=found[c.system+"\u0000"+c.code];return (w&&(lang==="fr"?w.fr||w.en:w.en||w.fr))||c.code;},[found,lang]);
}

/** One prescription: medicine, dose, quantity, duration and state. Read only. */
export function PrescriptionDetail({orderId}:{orderId:string}){
 const {lang,t:d}=useDetailText();
 const m=dict[lang],x=TEXT[lang];
 const when=useWhen(),who=useWho();
 const sidebar=useSidebarRoutes();
 const load=useCallback(async(id:string)=>{
  const r=await readJson<Row>("/api/medication/proxy/detail/"+id);
  return r.ok&&s(r.data.orderId).toLowerCase()!==id?{ok:false as const,failure:"notfound" as const}:r;
 },[]);
 const {state,reload}=useRecord(orderId,load);
 // Coming back from a task screen or another tab re-reads the order, so a hold, a sign-off or a dispense shows at once.
 useEffect(()=>{
  const again=()=>{if(document.visibilityState==="visible")void reload();};
  document.addEventListener("visibilitychange",again);
  return()=>document.removeEventListener("visibilitychange",again);
 },[reload]);
 const o=state.kind==="ready"?state.data:null;
 const fhir=obj(o?.fhir),dosage=first(fhir.dosageInstruction),supply=obj(fhir.dispenseRequest);
 const dose=obj(first(dosage.doseAndRate).doseQuantity),qty=obj(supply.quantity),duration=obj(supply.expectedSupplyDuration);
 const route=coding(dosage.route),frequency=coding(dosage.timing);
 const codeKey=[route,frequency,{system:s(dose.system),code:s(dose.code)},{system:s(qty.system),code:s(qty.code)},{system:s(duration.system),code:s(duration.code)}]
  .map(c=>c.system+"\u0000"+c.code).join("\u0001");
 const codes=useMemo(()=>codeKey.split("\u0001").map(p=>{const [system,code]=p.split("\u0000");return {system,code};}),[codeKey]);
 const word=useCodeWords(codes,lang);
 const amount=(q:Row)=>q.value==null?"":[s(q.value),word({system:s(q.system),code:s(q.code)})].filter(Boolean).join(" ");
 const reference=obj(fhir.medicationReference),medicine=s(reference.display);
 const entry=formularyEntryOf(reference.reference);
 const medicineHref=entry?recordPath("medicine",entry.id):null;
 const indication=rows(fhir.reasonCode).map(r=>s(r.text)).filter(Boolean).join("; ");
 const assessments=rows(o?.assessments),fulfilment=rows(o?.fulfilment),versions=rows(o?.versions);
 const status=s(o?.status),patientId=s(o?.patientId).toLowerCase(),encounterId=s(o?.encounterId).toLowerCase();
 const dispensingWord=!fulfilment.length?x.dispensingNone:fulfilment.some(f=>f.stopReason&&!f.stopResolution)?x.dispensingStopped
  :fulfilment.every(f=>f.handedOverAt)?x.dispensingDone:x.dispensingWaiting;
 const paths:Record<PrescriptionStep,string>={review:screenPath(STEP_SCREEN.review),dispense:screenPath(STEP_SCREEN.dispense),change:screenPath(STEP_SCREEN.change)};
 const steps=prescriptionSteps(status,paths,sidebar);
 const stepLink=(step:PrescriptionStep,primary:boolean)=>{
  const I=STEP_ICON[step],cls=primary?"button":"button-secondary",text=<><I aria-hidden="true"/>{x[step]}</>;
  return step==="dispense"
   ?<Link key={step} className={cls} href={paths.dispense} onClick={()=>stashOrder({orderRef:orderId})}>{text}</Link>
   :<PatientTaskLink key={step} screen={STEP_SCREEN[step]} patient={patientId} order={orderId} className={cls}>{text}</PatientTaskLink>;
 };
 const actions=o?<>
  {steps.map((step,i)=>stepLink(step,i===0))}
  <button type="button" className={steps.length?"button-secondary":"button"} onClick={()=>void reload()}><RefreshCw aria-hidden="true"/>{x.refresh}</button>
 </>:undefined;

 return <RecordPage kind="prescription" wrap={Dw5} title={x.title} lead={medicine||undefined} state={state} onRetry={()=>void reload()} actions={actions}>
  {o&&<>
   <RecordPatient patientId={o.patientId}/>
   <Facts title={x.details} icon={ClipboardCheck} facts={[
    {label:d.status,value:<Badge tone={STATUS_TONE[status]}>{label(lang,"st",status)||status}</Badge>},
    {label:m.dispensingStatus,value:dispensingWord},
    {label:m.priority,value:s(fhir.priority)?stateLabel(fhir.priority,lang):""},
    {label:x.written,value:fhir.authoredOn?when(fhir.authoredOn):""},
    {label:m.prescriber,value:who(o.prescriberId)},
    {label:x.authorizedBy,value:o.authorizedBy?who(o.authorizedBy):""},
    {label:x.independent,value:o.independentCheck?who(o.independentCheck):""},
    {label:m.highAlert,value:o.highAlert?<Badge tone="warning">{d.yes}</Badge>:d.no},
    {label:m.review,value:o.reviewRequired?<Badge tone="warning">{d.yes}</Badge>:d.no},
    {label:m.version,value:s(o.version)},
   ]}/>
   <Panel title={x.lines} icon={Pill}>
    <RecordRows caption={x.lines} rows={[o]} rowKey={()=>orderId} columns={[
     {key:"medicine",label:x.medicineCol,primary:true,render:()=>medicine||d.notRecorded},
     {key:"dose",label:m.dose,render:()=>amount(dose)||d.notRecorded},
     {key:"route",label:m.routeCode,render:()=>route.code?(word(route)===route.code?routeWords(route.code,lang):word(route)):d.notRecorded},
     {key:"frequency",label:m.freqCode,render:()=>frequency.code?word(frequency):d.notRecorded},
     {key:"asNeeded",label:m.asNeeded,render:()=>typeof dosage.asNeededBoolean==="boolean"?(dosage.asNeededBoolean?d.yes:d.no):d.notRecorded},
     {key:"duration",label:m.duration,render:()=>amount(duration)||d.notRecorded},
     {key:"quantity",label:m.dispenseQty,render:()=>amount(qty)||d.notRecorded},
     {key:"indication",label:x.instructions,render:()=>indication||d.notRecorded},
     ...(medicineHref?[{key:"open",label:x.openMedicine,action:true,render:()=><Link className="button-open" href={medicineHref}><Pill aria-hidden="true"/>{x.openMedicine}</Link>}]:[]),
    ]}/>
   </Panel>
   <Panel title={x.assessments} icon={ShieldCheck}>
    {assessments.length?<RecordRows caption={x.assessments} rows={assessments} rowKey={a=>s(a.assessmentId)} columns={[
     {key:"when",label:d.when,time:true,render:a=>when(a.recordedAt)},
     {key:"outcome",label:m.outcome,primary:true,render:a=>label(lang,"oc",s(a.outcome))||stateLabel(a.outcome,lang)},
     {key:"findings",label:x.findings,render:a=>rows(a.findings).map(f=>stateLabel(f.severity,lang)+": "+stateLabel(f.code,lang)).join("; ")||"—"},
     {key:"override",label:m.reasonCode,render:a=>a.overrideReasonCode?stateLabel(a.overrideReasonCode,lang):"—"},
     {key:"by",label:x.by,render:a=>who(a.recordedBy)}]}/>
     :<StateMessage kind="empty" message={x.noAssessments} lang={lang}/>}
   </Panel>
   <Panel title={x.dispensing} icon={Truck}>
    {fulfilment.length?<RecordRows caption={x.dispensing} rows={fulfilment} rowKey={f=>s(f.ticketId)} columns={[
     {key:"qty",label:x.quantity,primary:true,render:f=>[s(f.quantity),s(f.unitCode)].filter(Boolean).join(" ")||"—"},
     {key:"decision",label:x.decision,render:f=>s(f.decision)?label(lang,"dec",s(f.decision))+(f.denialCode?" ("+stateLabel(f.denialCode,lang)+")":""):x.dispensingWaiting},
     {key:"handed",label:x.handedOver,time:true,render:f=>f.handedOverAt?when(f.handedOverAt)+(f.handedOverQuantity?" · "+s(f.handedOverQuantity)+" "+s(f.handedOverUnitCode):""):m.handoverNotConfirmed},
     {key:"expires",label:x.expires,time:true,render:f=>f.expiresAt?when(f.expiresAt):"—"},
     {key:"stop",label:x.stop,render:f=>f.stopReason?stateLabel(f.stopReason,lang)+" · "+(f.stopResolution?x.resolved:x.open):"—"}]}/>
     :<StateMessage kind="empty" message={x.noDispensing} lang={lang}/>}
   </Panel>
   {o.administrations==null&&<Panel title={x.administrations} icon={Syringe}><StateMessage kind="unavailable" message={m.administrationsNA} lang={lang}/></Panel>}
   <Timeline title={x.historyTitle} events={versions.map(v=>({key:"v"+s(v.version),at:v.recordedAt,title:label(lang,"st",s(v.status))||s(v.status),
    detail:[who(v.recordedBy),v.reasonCode?stateLabel(v.reasonCode,lang):"",v.effectiveAt?x.effective+" "+when(v.effectiveAt):""].filter(Boolean).join(" · ")}))}/>
   <Panel title={d.related} icon={ArrowRight}>
    <ul className={css.links}>
     {medicineHref&&<li><Link className={css.link} href={medicineHref}><Pill aria-hidden="true"/>{x.openMedicine}{medicine?": "+medicine:""}</Link></li>}
     {ID.test(patientId)&&ID.test(encounterId)&&<li><PatientTaskLink screen="M05-S01" patient={patientId} encounter={encounterId} className={css.link}><Stethoscope aria-hidden="true"/>{x.visit}</PatientTaskLink></li>}
     <li><Link className={css.link} href={screenPath("M08-S01")}><FileText aria-hidden="true"/>{screenLabel("M08-S01",lang)}</Link></li>
    </ul>
   </Panel>
  </>}
 </RecordPage>;
}

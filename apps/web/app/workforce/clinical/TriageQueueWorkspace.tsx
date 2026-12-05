"use client";
import {stateLabel} from "../../../lib/clinical/server-message";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../../../components/app-shell/ShellControls";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {WorkspaceHomeLink} from "../../../components/app-shell/WorkspaceHomeLink";
import "./clinical-read.css";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {csrfHeader} from "../../../lib/clinical-bff";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const views=["FACILITY_QUEUE","STATION_QUEUE","PENDING_HANDOVERS","MANUAL_ESCALATIONS","PENDING_REASSESSMENTS","SAFETY_HOLDS","CLINICIAN_WORKLIST","ARRIVALS_SINCE"] as const;
type View=typeof views[number];
type Row={patientId:string;caseId:string;stage:string;revision:number;station:string|null;assignee:string|null;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation:boolean;emergency:boolean;firstLook:string|null;paymentState:string|null;paymentCheckedAt:string|null};
type Ann={caseId:string;waitSeconds:number|null;priority:null|{code:string;labelEn:string|null;labelFr:string|null};overdue:boolean};
const extra={en:{priority:"Priority",wait:"Wait",overdue:"overdue",start:"Start assessment",notAnnotated:"—",started:"Assessment started.",startFailed:"Could not start the assessment. Refresh and review the case."},fr:{priority:"Priorité",wait:"Attente",overdue:"en retard",start:"Commencer l'évaluation",notAnnotated:"—",started:"Évaluation commencée.",startFailed:"Impossible de commencer l'évaluation. Actualisez et vérifiez le dossier."}} as const;
/** Routine call rules (decision 1): first look, then payment. An emergency skips both and its debt stays with billing. */
const routine={
 en:{emergency:"Emergency: no payment check",pending:"First look needed",column:"First look and payment",unchecked:"Payment not checked",checked:"checked",look:"No emergency signs",lookEmergency:"Emergency found",check:"Check payment",call:"Call patient",enqueue:"Add to queue",station:"Station UUID (to add to the queue)",reason:"Reason (needed for an emergency or to withdraw one)",done:"Recorded.",failed:"Not recorded. Refresh and review the case.",
  first_look_required:"Record the first look before calling this patient.",payment_not_cleared:"Payment is not cleared. The patient keeps the original place. If the condition worsens, record an emergency first look.",payment_clearance_unavailable:"Billing cannot confirm payment now. Emergency patients can still be called.",
  NOT_REQUIRED:"Not required by hospital policy",EMERGENCY_BYPASS:"Called without a payment check",UNAVAILABLE:"Billing not available",NO_ACCOUNT:"Cashier pending: no billing account",NO_CHARGE:"Cashier pending: no charge yet",UNPAID:"Cashier pending: unpaid",PARTIAL:"Cashier pending: part paid",DISPUTED:"Cashier pending: disputed",UNVERIFIED_ELECTRONIC:"Cashier pending: transfer not verified",PAID:"Paid",INSURED:"Covered by insurance",CREDIT:"Approved credit",EXEMPT:"Approved exemption"},
 fr:{emergency:"Urgence : aucun contrôle du paiement",pending:"Premier regard à faire",column:"Premier regard et paiement",unchecked:"Paiement non vérifié",checked:"vérifié",look:"Aucun signe d'urgence",lookEmergency:"Urgence constatée",check:"Vérifier le paiement",call:"Appeler le patient",enqueue:"Ajouter à la file",station:"UUID du poste (pour ajouter à la file)",reason:"Motif (requis pour une urgence ou pour la retirer)",done:"Enregistré.",failed:"Non enregistré. Actualisez et vérifiez le dossier.",
  first_look_required:"Enregistrez le premier regard avant d'appeler ce patient.",payment_not_cleared:"Le paiement n'est pas validé. Le patient garde sa place d'origine. Si son état s'aggrave, enregistrez un premier regard d'urgence.",payment_clearance_unavailable:"La facturation ne peut pas confirmer le paiement maintenant. Les patients en urgence peuvent toujours être appelés.",
  NOT_REQUIRED:"Non exigé par la politique de l’hôpital",EMERGENCY_BYPASS:"Appelé sans contrôle du paiement",UNAVAILABLE:"Facturation indisponible",NO_ACCOUNT:"En attente de caisse : aucun compte de facturation",NO_CHARGE:"En attente de caisse : aucune prestation saisie",UNPAID:"En attente de caisse : impayé",PARTIAL:"En attente de caisse : payé en partie",DISPUTED:"En attente de caisse : litige",UNVERIFIED_ELECTRONIC:"En attente de caisse : virement non vérifié",PAID:"Payé",INSURED:"Couvert par l'assurance",CREDIT:"Crédit approuvé",EXEMPT:"Exonération approuvée"}
} as const;
type Phase="idle"|"loading"|"ready"|"invalid"|"login"|"denied"|"unavailable";
const text={
 en:{handoverTitle:"Queue assignment and handover review",handoverSubtitle:"Inspect real, authorized pending handovers for explicitly scoped cases. Assignments, acknowledgements and handover commands remain locked.",handoverNotice:"This screen does not assign clinicians, acknowledge transfer or close cases. All receiving-provider actions require a verified and audited clinical command API.",title:"Triage worklist",subtitle:"Actual authorized worklist reads require an explicit set of case IDs and the current patient context. There is no unrestricted patient search.",patient:"Patient UUID",cases:"Permitted case UUIDs (one per line, maximum 50)",view:"Triage view",station:"Required station or clinician UUID",after:"UTC cutoff timestamp",action:"Read permitted triage cases",clear:"Clear sensitive context",stageFilter:"Stage filter",sort:"Sort arrival",newest:"Newest first",oldest:"Oldest first",none:"All stages",loading:"Loading verified worklist",idle:"No case data has been fetched",ready:"Current authorized case state",invalid:"Enter a valid patient UUID and 1–50 distinct case UUIDs with required view filters",login:"Verified staff session required",denied:"No authorized worklist can be disclosed",unavailable:"Triage service unavailable; no local fallback",noRows:"No authorized cases returned",case:"Case reference",stage:"Stage",revision:"Revision",arrived:"Arrival (UTC)",stationCol:"Station",assigned:"Assigned clinician",alerts:"Safety flags",noneAssigned:"Not assigned",paused:"Paused",hold:"Safety hold",escalated:"Escalation",back:"Workforce",notice:"First look, payment check, queue entry, call and start of assessment are the only commands here. No handover, signing, score or patient search is executed from this screen. Server authorization is rechecked for each request."},
 fr:{handoverTitle:"Affectation et transmission du triage",handoverSubtitle:"Consultez les transmissions en attente autorisées pour des dossiers précisément identifiés. Les affectations et validations restent verrouillées.",handoverNotice:"Aucune affectation, réception ou clôture du triage n'est effectuée. Les décisions exigent une API clinique autorisée et auditée.",title:"File de triage",subtitle:"Lecture autorisée d'une liste explicite de dossiers dans le contexte du patient. Aucune recherche libre de patients.",patient:"UUID du patient",cases:"UUID des dossiers autorisés (un par ligne, maximum 50)",view:"Vue de triage",station:"UUID du poste ou clinicien obligatoire",after:"Heure limite UTC",action:"Charger les dossiers autorisés",clear:"Effacer le contexte sensible",stageFilter:"Filtrer par étape",sort:"Trier par arrivée",newest:"Plus récents",oldest:"Plus anciens",none:"Toutes les étapes",loading:"Chargement de la file autorisée",idle:"Aucun dossier chargé",ready:"Statut actuel autorisé",invalid:"Saisir un UUID patient et 1 à 50 dossiers distincts et les filtres requis",login:"Session vérifiée nécessaire",denied:"Aucune liste autorisée ne peut être divulguée",unavailable:"Service de triage indisponible",noRows:"Aucun dossier autorisé",case:"Référence du dossier",stage:"Étape",revision:"Révision",arrived:"Arrivée UTC",stationCol:"Poste",assigned:"Clinicien affecté",alerts:"Alertes",noneAssigned:"Non attribué",paused:"Suspendu",hold:"Blocage sécurité",escalated:"Escalade",back:"Personnel",notice:"Premier regard, vérification du paiement, mise en file, appel et début d'évaluation sont les seules commandes ici. Aucune transmission, signature, score ou recherche de patient n'est réalisée ici. Chaque demande est revérifiée par le serveur."}
};
export default function TriageQueueWorkspace({screenId="M03-S01",initialView="FACILITY_QUEUE",fixedView=false}:{screenId?:"M03-S01"|"M03-S05";initialView?:View;fixedView?:boolean}={}){
 const [locale,setLocale]=useShellLanguage();
 useFacilityProfile();
 const [view,setView]=useState<View>(initialView),[truncated,setTruncated]=useState(false);
 const [station,setStation]=useState(""),[after,setAfter]=useState("");
 const [rows,setRows]=useState<Row[]>([]),[phase,setPhase]=useState<Phase>("idle");
 const [ann,setAnn]=useState<Record<string,Ann>>({}),[note,setNote]=useState(""),[reason,setReason]=useState(""),[queueStation,setQueueStation]=useState("");
 const [stageFilter,setStageFilter]=useState("all"),[sort,setSort]=useState<"newest"|"oldest">("oldest");
 const abort=useRef<AbortController|null>(null),t=text[locale];
 const reset=useCallback(()=>{abort.current?.abort();abort.current=null;setRows([]);setTruncated(false);setStation("");setAfter("");setStageFilter("all");setPhase("idle");},[]);
 useEffect(()=>{const onHide=()=>{if(document.visibilityState==="hidden")reset();};document.addEventListener("visibilitychange",onHide);return()=>{abort.current?.abort();document.removeEventListener("visibilitychange",onHide);};},[reset]);
 const stationNeeded=view==="STATION_QUEUE"||view==="CLINICIAN_WORKLIST",timeNeeded=view==="ARRIVALS_SINCE";
 async function annotate(result:Row[],controller:AbortController){
  setAnn({});
  // Annotations are per patient: one call for each patient group, so a case is only ever annotated in its own patient's scope.
  const groups=new Map<string,string[]>();
  for(const row of result)if(row.patientId)groups.set(row.patientId,[...(groups.get(row.patientId)??[]),row.caseId]);
  for(const [patient,ids] of groups){
   try{
    const r=await fetch("/api/clinical/triage/annotations/"+encodeURIComponent(patient),{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({caseIds:ids}),credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
    if(r.status!==200||controller.signal.aborted)continue;
    const v=await r.json() as {cases?:Ann[]};
    if(!Array.isArray(v.cases))continue;
    setAnn(p=>({...p,...Object.fromEntries((v.cases??[]).filter(a=>ids.includes(a.caseId)).map(a=>[a.caseId,a]))}));
   }catch{/* priority and wait stay unavailable; the queue itself is unaffected */}
  }
 }
 const c=routine[locale];
 const say=(key:string)=>(c as Record<string,string>)[key]??key;
 async function command(row:Row,action:string,extraBody:Record<string,string>={}){
  setNote("");
  try{
   const r=await fetch("/api/clinical/triage/commands/"+encodeURIComponent(row.patientId)+"/"+encodeURIComponent(row.caseId),{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({screen:"M03-S01",commandId:crypto.randomUUID(),expectedRevision:row.revision,action,...extraBody}),credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status===200){await load();setNote(c.done);return;}
   const code=((await r.json().catch(()=>({}))) as {code?:string}).code??"";
   setNote(["first_look_required","payment_not_cleared","payment_clearance_unavailable"].includes(code)?say(code):c.failed);
  }catch{setNote(c.failed);}
 }
 const why:Record<string,string>=reason.trim()?{rationale:reason.trim()}:{};
 async function startAssessment(row:Row){
  setNote("");
  try{
   const r=await fetch("/api/clinical/triage/commands/"+encodeURIComponent(row.patientId)+"/"+encodeURIComponent(row.caseId),{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({screen:"M03-S01",commandId:crypto.randomUUID(),expectedRevision:row.revision,action:"ASSESSMENT_BEGIN"}),credentials:"same-origin",cache:"no-store",redirect:"error"});
   setNote(r.status===200?extra[locale].started:extra[locale].startFailed);
   if(r.status===200)await load();
  }catch{setNote(extra[locale].startFailed);}
 }
 async function load(){
  abort.current?.abort();const controller=new AbortController();abort.current=controller;setRows([]);setTruncated(false);
  if((stationNeeded&&!uuid.test(station))||(timeNeeded&&(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(after)||!Number.isFinite(Date.parse(after))))){setPhase("invalid");return;}
  setPhase("loading");
  const query=new URLSearchParams({view});
  if(stationNeeded)query.set("stationOrClinician",station);
  if(timeNeeded)query.set("after",after);
  try{
   const r=await fetch("/api/clinical/triage/facility-queue?"+query.toString(),{headers:{Accept:"application/json"},credentials:"same-origin",cache:"no-store",redirect:"error",signal:controller.signal});
   if(controller.signal.aborted)return;
   if(r.status===401){setPhase("login");return;}if(r.status===403||r.status===404){setPhase("denied");return;}
   if(r.status!==200||!r.headers.get("content-type")?.includes("application/json")){setPhase("unavailable");return;}
   const raw=await r.json() as {items?:unknown;truncated?:unknown};
   if(controller.signal.aborted)return;
   if(!Array.isArray(raw.items)){setPhase("unavailable");return;}
   const result=raw.items as Row[];
   if(result.some(row=>!uuid.test(row.caseId)||!uuid.test(row.patientId)||!Number.isInteger(row.revision))){setPhase("unavailable");return;}
   setRows(result);setTruncated(raw.truncated===true);setPhase("ready");
   void annotate(result,controller);
  }catch{if(!controller.signal.aborted)setPhase("unavailable");}
 }
 const visible=rows.filter(x=>stageFilter==="all"||x.stage===stageFilter).sort((a,b)=>sort==="newest"?b.arrivedAt.localeCompare(a.arrivedAt):a.arrivedAt.localeCompare(b.arrivedAt));
 const stages=[...new Set(rows.map(x=>x.stage))].sort();
 return <main className="syn-live-workspace" data-real-screen-id={screenId} lang={locale}>
  <WorkspaceHomeLink lang={locale}/>
  <header className="syn-live-header"><h1>{fixedView?t.handoverTitle:t.title}</h1><p>{fixedView?t.handoverSubtitle:t.subtitle}</p><OutsideShell><div className="syn-live-languages"><button type="button" aria-pressed={locale==="en"} onClick={()=>setLocale("en")}>English</button><button type="button" aria-pressed={locale==="fr"} onClick={()=>setLocale("fr")}>Français</button></div></OutsideShell></header>
  {screenId==="M03-S01"&&<p><Link href={screenPath("M03-S02")}>{locale==="fr"?"Ouvrir une admission en urgence":"Open emergency intake"}</Link></p>}
  <section className="syn-live-panel"><h2>{fixedView?t.handoverTitle:t.title}</h2><form className="syn-live-form" onSubmit={e=>{e.preventDefault();void load();}} noValidate>
   {fixedView?<p className="syn-live-fixed-view">{t.view}: <strong>{view.replaceAll("_"," ")}</strong></p>:<label>{t.view}<select value={view} onChange={e=>setView(e.target.value as View)}>{views.map(v=><option key={v} value={v}>{v.replaceAll("_"," ")}</option>)}</select></label>}
   {stationNeeded&&<label>{t.station}<input type="text" maxLength={36} autoComplete="off" spellCheck={false} value={station} onChange={e=>setStation(e.target.value.trim().toLowerCase())}/></label>}
   {timeNeeded&&<label>{t.after}<input type="text" maxLength={30} autoComplete="off" value={after} onChange={e=>setAfter(e.target.value.trim())} placeholder="YYYY-MM-DDTHH:mm:ssZ"/></label>}
   <div className="syn-live-actions"><button type="submit" disabled={phase==="loading"}>{t.action}</button><button type="button" onClick={reset}>{t.clear}</button></div>
  </form>
  <p role="status" aria-live="polite" className="syn-live-status" data-triage-queue-status={phase}>{t[phase]}</p>
  {phase==="ready"&&<>
   <div className="syn-live-toolbar"><label>{t.stageFilter}<select value={stageFilter} onChange={e=>setStageFilter(e.target.value)}><option value="all">{t.none}</option>{stages.map(x=><option key={x} value={x}>{x}</option>)}</select></label><label>{t.sort}<select value={sort} onChange={e=>setSort(e.target.value as "newest"|"oldest")}><option value="oldest">{t.oldest}</option><option value="newest">{t.newest}</option></select></label></div>
   {truncated&&<p role="note">{locale==="fr"?"Le service a tronqué cette liste : tous les dossiers ne sont pas affichés.":"The service truncated this list: not every case is shown."}</p>}
   {screenId==="M03-S01"&&<div className="syn-live-toolbar"><label>{c.reason}<input type="text" maxLength={500} autoComplete="off" value={reason} onChange={e=>setReason(e.target.value)}/></label><label>{c.station}<input type="text" maxLength={36} autoComplete="off" spellCheck={false} value={queueStation} onChange={e=>setQueueStation(e.target.value.trim().toLowerCase())}/></label></div>}
   <p role="status" aria-live="polite">{note}</p>
   <div className="syn-live-table-scroll"><table><caption>{t.ready} · {visible.length} {t.case}</caption><thead><tr><th scope="col">{t.case}</th><th scope="col">{t.stage}</th><th scope="col">{t.revision}</th><th scope="col">{t.arrived}</th><th scope="col">{t.stationCol}</th><th scope="col">{t.assigned}</th><th scope="col">{t.alerts}</th><th scope="col">{extra[locale].priority}</th><th scope="col">{extra[locale].wait}</th><th scope="col">{c.column}</th>{screenId==="M03-S01"&&<th scope="col">{extra[locale].start}</th>}</tr></thead><tbody>{visible.length?visible.map(x=><tr key={x.caseId}><td>{x.caseId}</td><td>{stateLabel(x.stage,locale)}</td><td>{x.revision}</td><td><time dateTime={x.arrivedAt}>{showTime(x.arrivedAt)}</time></td><td>{x.station??t.noneAssigned}</td><td>{x.assignee??t.noneAssigned}</td><td>{[x.paused&&t.paused,x.safetyHold&&t.hold,x.manualEscalation&&t.escalated].filter(Boolean).join(", ")||"—"}</td><td>{ann[x.caseId]?(ann[x.caseId].priority?((locale==="fr"?ann[x.caseId].priority!.labelFr:ann[x.caseId].priority!.labelEn)??ann[x.caseId].priority!.code):extra[locale].notAnnotated)+(ann[x.caseId].overdue?" · "+extra[locale].overdue:""):extra[locale].notAnnotated}</td><td>{ann[x.caseId]&&ann[x.caseId].waitSeconds!==null?Math.floor(ann[x.caseId].waitSeconds!/60)+" min "+(ann[x.caseId].waitSeconds!%60)+" s":extra[locale].notAnnotated}</td><td>{x.emergency?c.emergency:x.firstLook===null?c.pending:x.paymentState===null?c.unchecked:say(x.paymentState)+(x.paymentCheckedAt?" ("+c.checked+" "+showTime(x.paymentCheckedAt)+")":"")}</td>{screenId==="M03-S01"&&<td>{["ARRIVED","WAITING"].includes(x.stage)&&<><button type="button" onClick={()=>void command(x,"FIRST_LOOK",{text:"NO_EMERGENCY_SIGNS",...why})}>{c.look}</button><button type="button" disabled={!reason.trim()} onClick={()=>void command(x,"FIRST_LOOK",{text:"EMERGENCY",...why})}>{c.lookEmergency}</button>{!x.emergency&&<button type="button" onClick={()=>void command(x,"PAYMENT_CHECK")}>{c.check}</button>}</>}{x.stage==="ARRIVED"&&<button type="button" disabled={!uuid.test(queueStation)} onClick={()=>void command(x,"QUEUE_ENQUEUE",{reference:queueStation})}>{c.enqueue}</button>}{x.stage==="WAITING"&&<button type="button" onClick={()=>void command(x,"QUEUE_CALL")}>{c.call}</button>}{x.stage==="CALLED"?<button type="button" onClick={()=>void startAssessment(x)}>{extra[locale].start}</button>:null}</td>}</tr>):<tr><td colSpan={11}>{t.noRows}</td></tr>}</tbody></table></div>
  </>}
  <section className="syn-live-locked"><h3>{locale==="fr"?"Actions cliniques verrouillées":"Clinical actions locked"}</h3><p>{fixedView?t.handoverNotice:t.notice}</p></section>
  </section>
 </main>;
}

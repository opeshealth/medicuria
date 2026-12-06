"use client";
import {History,Archive,Check,ChevronDown,ClipboardCheck,Languages,RefreshCw,RotateCcw,Save,Send,Trash2,TriangleAlert,X} from "lucide-react";
import {stateLabel,observationStep} from "../../lib/clinical/server-message";
import {OutsideShell} from "../app-shell/ShellControls";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useState} from "react";
import "./observation-governance.css";
import {csrfHeader} from "../../lib/clinical-bff";
import {handoffText,observationReason} from "../../lib/observations/source-reasons.mjs";

/** M06 reviewed-policy governance and quarantine panels. Every number is typed by a clinician; none is defaulted here.
 * The backend enforces capability and maker-checker (a different person decides). Denied roles see a neutral denied state. */
type Phase="idle"|"loading"|"ready"|"saving"|"login"|"denied"|"conflict"|"refused"|"unavailable"|"invalid";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
/** Staff never see raw identifiers: a UUID is replaced by a dash. */
const human=(v:string|null|undefined)=>v&&!uuid.test(v)?v:"—";
const KINDS=["REFERENCE_RANGE","PLAUSIBILITY","CRITICAL","STALENESS"] as const;
type Policy={policyId:string;kind:string;code:string;unit:string;version:number;lower:string|null;upper:string|null;maxAgeSeconds:number|null;maxFutureSkewSeconds:number|null;sourceRef:string;status:string;proposedBy:string|null;reviewedBy:string|null};
type Held={quarantineId:string;patientId:string;encounterId:string|null;operation:string;code:string;unit:string;reason:string;status:string;at:string};
const t={
 en:{lang:"Français",idle:"Nothing loaded",loading:"Loading",ready:"Loaded",saving:"Submitting",login:"Staff authentication required",
  denied:"Not found, or your role is not permitted",conflict:"Not applied: a different person must decide, or the record already changed. Reload.",
  refused:"The server refused this request. Nothing was changed.",unavailable:"Clinical source is not connected or returned an invalid record. Nothing was changed.",invalid:"Complete the required fields",
  qTitle:"Quarantine queue",qIntro:"Values held by reviewed policies. The sealed payload is never shown. A second person than the quarantiner resolves each item.",
  refresh:"Load open items",more:"Load more",empty:"No open items",patient:"Patient",operation:"Operation",code:"Code",unit:"Unit",reason:"Reason",at:"Held at",
  resolutionCode:"Resolution code (capitals, digits, underscore)",release:"Release",discard:"Discard",
  relTitle:"Released, awaiting re-entry",relIntro:"A different person released these. Re-entering records each once as an unverified observation under its original command; it still needs independent verification.",
  loadReleased:"Load released items",reenter:"Re-enter observation",reentered:"Re-entered once; verification is still required.",emptyRel:"No released items",enc:"Encounter",
  pTitle:"Observation policy review",pIntro:"Policies are proposed with a cited source and take effect only after a different person activates them. No default policy exists.",
  lookup:"Observation code",history:"Load version history",kind:"Policy kind",lower:"Lower bound",upper:"Upper bound",maxAge:"Maximum age (seconds)",maxFuture:"Maximum future skew (seconds)",
  sourceRef:"Source reference (guideline or approval)",popNote:"Population note (optional)",propose:"Propose policy",version:"Version",status:"Status",activate:"Activate",rejectP:"Reject",retire:"Retire",
  note:"Reviewer note",proposed:"Proposal recorded; a different person must activate it.",decided:"Decision recorded:"},
 fr:{lang:"English",idle:"Rien de chargé",loading:"Chargement",ready:"Chargé",saving:"Envoi",login:"Authentification du personnel requise",
  denied:"Introuvable, ou votre rôle n’est pas autorisé",conflict:"Non appliqué : une autre personne doit décider, ou le dossier a déjà changé. Rechargez.",
  refused:"Le serveur a refusé cette demande. Rien n’a été modifié.",unavailable:"Source clinique non connectée ou dossier invalide. Rien n’a été modifié.",invalid:"Renseignez les champs requis",
  qTitle:"File de quarantaine",qIntro:"Valeurs retenues par des politiques révisées. Le contenu scellé n’est jamais affiché. Une autre personne que celle qui a mis en quarantaine traite chaque élément.",
  refresh:"Charger les éléments ouverts",more:"Charger la suite",empty:"Aucun élément ouvert",patient:"Patient",operation:"Opération",code:"Code",unit:"Unité",reason:"Motif",at:"Retenu le",
  resolutionCode:"Code de résolution (majuscules, chiffres, souligné)",release:"Libérer",discard:"Écarter",
  relTitle:"Libérés, en attente de réinsertion",relIntro:"Une autre personne les a libérés. La réinsertion enregistre chaque élément une seule fois comme observation non vérifiée sous sa commande d’origine ; une vérification indépendante reste requise.",
  loadReleased:"Charger les éléments libérés",reenter:"Réinsérer l’observation",reentered:"Réinséré une seule fois ; la vérification reste requise.",emptyRel:"Aucun élément libéré",enc:"Consultation",
  pTitle:"Révision des politiques d’observation",pIntro:"Les politiques sont proposées avec une source citée et ne prennent effet qu’après activation par une autre personne. Aucune politique par défaut.",
  lookup:"Code d’observation",history:"Charger l’historique des versions",kind:"Type de politique",lower:"Borne inférieure",upper:"Borne supérieure",maxAge:"Âge maximal (secondes)",maxFuture:"Décalage futur maximal (secondes)",
  sourceRef:"Référence de source (directive ou approbation)",popNote:"Note de population (facultatif)",propose:"Proposer la politique",version:"Version",status:"Statut",activate:"Activer",rejectP:"Rejeter",retire:"Retirer",
  note:"Note du réviseur",proposed:"Proposition enregistrée ; une autre personne doit l’activer.",decided:"Décision enregistrée :"}
};
const post=(url:string,body:unknown)=>fetch(url,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(body)});
function phaseFor(status:number):Phase{return status===401?"login":status===403||status===404?"denied":status===409?"conflict":status===422?"refused":"unavailable";}

export function QuarantineQueue(){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const [items,setItems]=useState<Held[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [phase,setPhase]=useState<Phase>("idle"),[msg,setMsg]=useState("");
 const [codes,setCodes]=useState<Record<string,string>>({});
 const [rel,setRel]=useState<Held[]|null>(null);
 const who=usePatientIdentities([...items,...(rel??[])].map(i=>i.patientId));
 const loadReleased=useCallback(async()=>{
  setPhase("loading");setMsg("");
  try{
   const r=await fetch("/api/clinical/observation-governance/quarantine?state=released&limit=25",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   const j=await r.json();
   if(!Array.isArray(j.items))throw new Error("shape");
   setRel(j.items);setPhase("ready");
  }catch{setPhase("unavailable");}
 },[]);
 const reenter=useCallback(async(i:Held)=>{
  if(!i.encounterId||!uuid.test(i.patientId)||!uuid.test(i.encounterId)){setPhase("invalid");return;}
  setPhase("saving");setMsg("");
  try{
   const s=await fetch("/api/clinical/longitudinal/"+i.patientId+"/"+i.encounterId+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(s.status!==200){setPhase(phaseFor(s.status));return;}
   const sj=await s.json();
   if(!Number.isSafeInteger(sj.data?.revision)){setPhase("unavailable");return;}
   const r=await post("/api/clinical/observation-governance/quarantine/"+i.quarantineId+"/reenter",{expectedRevision:sj.data.revision});
   if(r.status!==200){setPhase(phaseFor(r.status));setMsg(await observationReason(r,lang));return;}
   setRel(p=>(p??[]).filter(h=>h.quarantineId!==i.quarantineId));setPhase("ready");setMsg(x.reentered);
  }catch{setPhase("unavailable");}
 },[x.reentered,lang]);
 const load=useCallback(async(after:string|null)=>{
  setPhase("loading");setMsg("");
  try{
   const r=await fetch("/api/clinical/observation-governance/quarantine"+(after?"?afterId="+after:""),{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   const j=await r.json();
   if(!Array.isArray(j.items))throw new Error("shape");
   setItems(p=>after?[...p,...j.items]:j.items);setCursor(typeof j.nextCursor==="string"?j.nextCursor:null);setPhase("ready");
  }catch{setPhase("unavailable");}
 },[]);
 const resolve=useCallback(async(id:string,release:boolean)=>{
  const resolutionCode=(codes[id]??"").trim();
  if(!/^[A-Z][A-Z0-9_]{2,63}$/.test(resolutionCode)){setPhase("invalid");return;}
  setPhase("saving");setMsg("");
  try{
   const r=await post("/api/clinical/observation-governance/quarantine/"+id+"/resolve",{release,resolutionCode});
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   setItems(p=>p.filter(i=>i.quarantineId!==id));setPhase("ready");setMsg(x.decided+" "+(release?x.release:x.discard));
  }catch{setPhase("unavailable");}
 },[codes,x.decided,x.release,x.discard]);
 const busy=phase==="loading"||phase==="saving";
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-q-h" data-real-screen-id="M06-S02">
  <header><h2 id="m06-q-h">{x.qTitle}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note">{x.qIntro}</p>
  <div className="syn-m06-actions"><button type="button" disabled={busy} onClick={()=>{void load(null);}}><RefreshCw aria-hidden="true"/>{x.refresh}</button></div>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"&&items.length===0?x.empty:x[phase]}{msg&&<span> {msg}</span>}</div>
  {items.length>0&&<ul className="syn-m06-list">{items.map(i=><li key={i.quarantineId}>
   <dl><dt>{x.patient}</dt><dd>{patientLabel(who[i.patientId],lang)}</dd><dt>{x.operation}</dt><dd>{observationStep(i.operation,lang)}</dd><dt>{x.code}</dt><dd>{i.code}</dd><dt>{x.unit}</dt><dd>{i.unit}</dd>
    <dt>{x.reason}</dt><dd>{i.reason}</dd><dt>{x.at}</dt><dd><time dateTime={i.at}>{i.at}</time></dd></dl>
   <label>{x.resolutionCode}<input value={codes[i.quarantineId]??""} maxLength={64} autoComplete="off" onChange={e=>setCodes(c=>({...c,[i.quarantineId]:e.target.value.toUpperCase()}))}/></label>
   <div className="syn-m06-actions">
    <button type="button" disabled={busy} onClick={()=>{void resolve(i.quarantineId,true);}}><Check aria-hidden="true"/>{x.release}</button>
    <button type="button" disabled={busy} onClick={()=>{void resolve(i.quarantineId,false);}}><Trash2 aria-hidden="true"/>{x.discard}</button>
   </div></li>)}</ul>}
  {cursor&&<button type="button" disabled={busy} onClick={()=>{void load(cursor);}}><ChevronDown aria-hidden="true"/>{x.more}</button>}
  <h3>{x.relTitle}</h3>
  <p role="note">{x.relIntro}</p>
  <div className="syn-m06-actions"><button type="button" disabled={busy} onClick={()=>{void loadReleased();}}><RefreshCw aria-hidden="true"/>{x.loadReleased}</button></div>
  {rel!==null&&rel.length===0&&<p>{x.emptyRel}</p>}
  {rel!==null&&rel.length>0&&<ul className="syn-m06-list">{rel.map(i=><li key={i.quarantineId}>
   <dl><dt>{x.patient}</dt><dd>{patientLabel(who[i.patientId],lang)}</dd><dt>{x.enc}</dt><dd>{i.encounterId?(lang==="fr"?"Séjour en cours":"Current encounter"):"—"}</dd><dt>{x.operation}</dt><dd>{observationStep(i.operation,lang)}</dd><dt>{x.code}</dt><dd>{i.code}</dd><dt>{x.unit}</dt><dd>{i.unit}</dd>
    <dt>{x.reason}</dt><dd>{i.reason}</dd><dt>{x.at}</dt><dd><time dateTime={i.at}>{i.at}</time></dd></dl>
   <div className="syn-m06-actions"><button type="button" disabled={busy||!i.encounterId} onClick={()=>{void reenter(i);}}><RotateCcw aria-hidden="true"/>{x.reenter}</button></div></li>)}</ul>}
 </section>;
}

export function PolicyReview(){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const [lookup,setLookup]=useState(""),[rows,setRows]=useState<Policy[]>([]);
 const [phase,setPhase]=useState<Phase>("idle"),[msg,setMsg]=useState("");
 const [kind,setKind]=useState<(typeof KINDS)[number]>("REFERENCE_RANGE");
 const [code,setCode]=useState(""),[unit,setUnit]=useState(""),[lower,setLower]=useState(""),[upper,setUpper]=useState(""),[maxAge,setMaxAge]=useState(""),[maxFuture,setMaxFuture]=useState("");
 const [sourceRef,setSourceRef]=useState(""),[pop,setPop]=useState(""),[notes,setNotes]=useState<Record<string,string>>({});
 const busy=phase==="loading"||phase==="saving";
 const history=useCallback(async(c:string)=>{
  if(!/^[A-Za-z0-9._:\-]{1,128}$/.test(c)){setPhase("invalid");return;}
  setPhase("loading");setMsg("");
  try{
   const r=await fetch("/api/clinical/observation-governance/policies?code="+encodeURIComponent(c),{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   const j=await r.json();
   if(!Array.isArray(j.policies))throw new Error("shape");
   setRows(j.policies);setPhase("ready");
  }catch{setPhase("unavailable");}
 },[]);
 const stal=kind==="STALENESS";
 const propose=useCallback(async()=>{
  const body:Record<string,unknown>={commandId:crypto.randomUUID(),kind,code:code.trim(),unit:unit.trim(),sourceRef:sourceRef.trim()};
  if(stal){
   if(!/^\d+$/.test(maxAge)||!/^\d+$/.test(maxFuture)){setPhase("invalid");return;}
   body.maxAgeSeconds=Number(maxAge);body.maxFutureSkewSeconds=Number(maxFuture);
  }else{
   if(!lower.trim()&&!upper.trim()){setPhase("invalid");return;}
   if(lower.trim())body.lower=lower.trim();
   if(upper.trim())body.upper=upper.trim();
  }
  if(pop.trim())body.populationNote=pop.trim();
  if(!code.trim()||!unit.trim()||sourceRef.trim().length<3){setPhase("invalid");return;}
  setPhase("saving");setMsg("");
  try{
   const r=await post("/api/clinical/observation-governance/policies",body);
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   setMsg(x.proposed);setLookup(code.trim());await history(code.trim());setMsg(x.proposed);
  }catch{setPhase("unavailable");}
 },[kind,code,unit,sourceRef,stal,maxAge,maxFuture,lower,upper,pop,x.proposed,history]);
 const decide=useCallback(async(id:string,action:"activate"|"reject"|"retire")=>{
  const note=(notes[id]??"").trim();
  if(action==="reject"&&!note){setPhase("invalid");return;}
  setPhase("saving");setMsg("");
  try{
   const r=await post("/api/clinical/observation-governance/policies/"+id+"/"+action,note?{note}:{});
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   await history(lookup);setMsg(x.decided+" "+action);
  }catch{setPhase("unavailable");}
 },[notes,lookup,history,x.decided]);
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-p-h" data-real-screen-id="M06-S03">
  <header><h2 id="m06-p-h">{x.pTitle}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note">{x.pIntro}</p>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"?x.ready:x[phase]}{msg&&<span> {msg}</span>}</div>
  <form noValidate onSubmit={e=>{e.preventDefault();void history(lookup.trim());}}>
   <label>{x.lookup}<input value={lookup} maxLength={128} autoComplete="off" onChange={e=>setLookup(e.target.value)}/></label>
   <button type="submit" disabled={busy}><History aria-hidden="true"/>{x.history}</button>
  </form>
  {rows.length>0&&<div className="syn-m06-scroll"><table><caption>{lookup}</caption><thead><tr><th scope="col">{x.version}</th><th scope="col">{x.kind}</th><th scope="col">{x.unit}</th>
   <th scope="col">{x.lower}</th><th scope="col">{x.upper}</th><th scope="col">{x.maxAge}</th><th scope="col">{x.maxFuture}</th><th scope="col">{x.sourceRef}</th><th scope="col">{x.status}</th><th scope="col">{x.note}</th></tr></thead>
   <tbody>{rows.map(p=><tr key={p.policyId}><td>{p.version}</td><td>{stateLabel(p.kind,lang)}</td><td>{p.unit}</td><td>{p.lower??"—"}</td><td>{p.upper??"—"}</td><td>{p.maxAgeSeconds??"—"}</td><td>{p.maxFutureSkewSeconds??"—"}</td>
    <td>{p.sourceRef}</td><td>{stateLabel(p.status,lang)}</td><td>{(p.status==="PROPOSED"||p.status==="ACTIVE")&&<>
     <input aria-label={x.note} value={notes[p.policyId]??""} maxLength={512} onChange={e=>setNotes(n=>({...n,[p.policyId]:e.target.value}))}/>
     {p.status==="PROPOSED"&&<><button type="button" disabled={busy} onClick={()=>{void decide(p.policyId,"activate");}}><Check aria-hidden="true"/>{x.activate}</button>
      <button type="button" disabled={busy} onClick={()=>{void decide(p.policyId,"reject");}}><X aria-hidden="true"/>{x.rejectP}</button></>}
     {p.status==="ACTIVE"&&<button type="button" disabled={busy} onClick={()=>{void decide(p.policyId,"retire");}}><Archive aria-hidden="true"/>{x.retire}</button>}</>}</td></tr>)}</tbody></table></div>}
  <form noValidate onSubmit={e=>{e.preventDefault();void propose();}} aria-label={x.propose}>
   <label>{x.kind}<select value={kind} onChange={e=>setKind(e.target.value as (typeof KINDS)[number])}>{KINDS.map(k=><option key={k} value={k}>{stateLabel(k,lang)}</option>)}</select></label>
   <label>{x.code}<input value={code} maxLength={128} autoComplete="off" onChange={e=>setCode(e.target.value)}/></label>
   <label>{x.unit}<input value={unit} maxLength={64} autoComplete="off" onChange={e=>setUnit(e.target.value)}/></label>
   {!stal&&<><label>{x.lower}<input value={lower} inputMode="decimal" maxLength={32} autoComplete="off" onChange={e=>setLower(e.target.value)}/></label>
    <label>{x.upper}<input value={upper} inputMode="decimal" maxLength={32} autoComplete="off" onChange={e=>setUpper(e.target.value)}/></label></>}
   {stal&&<><label>{x.maxAge}<input value={maxAge} inputMode="numeric" maxLength={10} autoComplete="off" onChange={e=>setMaxAge(e.target.value)}/></label>
    <label>{x.maxFuture}<input value={maxFuture} inputMode="numeric" maxLength={10} autoComplete="off" onChange={e=>setMaxFuture(e.target.value)}/></label></>}
   <label>{x.sourceRef}<input value={sourceRef} maxLength={300} autoComplete="off" onChange={e=>setSourceRef(e.target.value)}/></label>
   <label>{x.popNote}<input value={pop} maxLength={200} autoComplete="off" onChange={e=>setPop(e.target.value)}/></label>
   <button type="submit" disabled={busy}><Send aria-hidden="true"/>{x.propose}</button>
  </form>
 </section>;
}

type Alert={alertId:string;patientId:string;encounterId:string;observationId:string;kind:string;reason:string|null;direction:string|null;recipientId:string|null;route:string;raisedAt:string;handoff:string;handoffAt:string|null;escalatedAt:string|null;
 acknowledgedBy:string|null;acknowledgedAt:string|null;actionBy:string|null;actionAt:string|null;actionCode:string|null;actionNoteId:string|null;resolved:boolean;version:number};
const at={
 en:{title:"Measurement alerts",intro:"Critical values, and values that could not be interpreted. An item stays open until one person has acknowledged it and an action is documented. The person who recorded the value cannot acknowledge it.",
  load:"Load open alerts",more:"Load more",empty:"No open alert was returned. This is not a statement about any patient.",CRITICAL:"Critical value",INTERPRETATION_UNAVAILABLE:"Interpretation unavailable",LOW:"below the reviewed limit",HIGH:"above the reviewed limit",
  patient:"Patient",encounter:"Encounter",observation:"Observation",raised:"Raised at",route:"For",RESPONSIBLE_CLINICIAN:"Responsible clinician",ON_DUTY_TEAM:"On-duty team (no clinician named, or escalated)",told:"Was anyone alerted?",
  ack:"Acknowledge",acked:"Acknowledged",notAcked:"Not acknowledged",act:"Document action",acted:"Action documented",notActed:"No action documented",action:"Action taken",choose:"Choose an action",note:"Clinical note ID (optional)",escalate:"Alert the on-duty team",
  PATIENT_ASSESSED:"Patient assessed",MEASUREMENT_REPEATED:"Measurement repeated",CARE_CHANGED:"Care changed",SENIOR_REVIEW_REQUESTED:"Senior review requested",MEASUREMENT_ENTERED_IN_ERROR:"Measurement entered in error",
  resolved:"Resolved: acknowledged, and an action is documented.",saved:"Saved. The item is still open.",unconfirmed:"The result is not confirmed. Use the same button again: it repeats the same request.",
  acknowledger_is_recorder:"The person who recorded the value cannot acknowledge it.",already_acknowledged:"Already acknowledged. Reload.",action_already_recorded:"An action is already documented. Reload.",alert_resolved:"Already resolved. Reload.",alert_not_critical:"Only a critical value can be sent to the on-duty team.",stale_version:"The item changed. Reload."},
 fr:{title:"Alertes de mesure",intro:"Valeurs critiques, et valeurs qui n’ont pas pu être interprétées. Un élément reste ouvert jusqu’à ce qu’une personne en ait pris connaissance et qu’une action soit documentée. La personne qui a saisi la valeur ne peut pas en prendre connaissance.",
  load:"Charger les alertes ouvertes",more:"Charger la suite",empty:"Aucune alerte ouverte renvoyée. Cela ne dit rien de l’état d’un patient.",CRITICAL:"Valeur critique",INTERPRETATION_UNAVAILABLE:"Interprétation indisponible",LOW:"sous la limite validée",HIGH:"au-dessus de la limite validée",
  patient:"Patient",encounter:"Consultation",observation:"Observation",raised:"Émise le",route:"Pour",RESPONSIBLE_CLINICIAN:"Clinicien responsable",ON_DUTY_TEAM:"Équipe de garde (aucun clinicien désigné, ou escalade)",told:"Quelqu’un a-t-il été alerté ?",
  ack:"Prendre connaissance",acked:"Prise de connaissance",notAcked:"Pas encore prise en compte",act:"Documenter l’action",acted:"Action documentée",notActed:"Aucune action documentée",action:"Action effectuée",choose:"Choisir une action",note:"Identifiant de la note clinique (facultatif)",escalate:"Alerter l’équipe de garde",
  PATIENT_ASSESSED:"Patient évalué",MEASUREMENT_REPEATED:"Mesure répétée",CARE_CHANGED:"Prise en charge modifiée",SENIOR_REVIEW_REQUESTED:"Avis senior demandé",MEASUREMENT_ENTERED_IN_ERROR:"Mesure saisie par erreur",
  resolved:"Résolue : prise de connaissance faite et action documentée.",saved:"Enregistré. L’élément reste ouvert.",unconfirmed:"Le résultat n’est pas confirmé. Utilisez à nouveau le même bouton : il répète la même demande.",
  acknowledger_is_recorder:"La personne qui a saisi la valeur ne peut pas en prendre connaissance.",already_acknowledged:"Déjà prise en compte. Rechargez.",action_already_recorded:"Une action est déjà documentée. Rechargez.",alert_resolved:"Déjà résolue. Rechargez.",alert_not_critical:"Seule une valeur critique peut être envoyée à l’équipe de garde.",stale_version:"L’élément a changé. Rechargez."}
};
const ACTIONS=["PATIENT_ASSESSED","MEASUREMENT_REPEATED","CARE_CHANGED","SENIOR_REVIEW_REQUESTED","MEASUREMENT_ENTERED_IN_ERROR"] as const;
const REFUSED=["acknowledger_is_recorder","already_acknowledged","action_already_recorded","alert_resolved","alert_not_critical","stale_version"] as const;
export function AlertWorklist(){
 const [lang,setLang]=useShellLanguage(),x=t[lang],y=at[lang];
 const [items,setItems]=useState<Alert[]>([]),[cursor,setCursor]=useState<string|null>(null),[phase,setPhase]=useState<Phase>("idle"),[msg,setMsg]=useState("");
 const [act,setAct]=useState<Record<string,string>>({}),[note,setNote]=useState<Record<string,string>>({});
 const whoA=usePatientIdentities(items.map(i=>i.patientId));
 // One command id per item, verb and version: an unconfirmed request is repeated, never doubled.
 const [commands]=useState(()=>new Map<string,string>());
 const load=useCallback(async(after:string|null)=>{
  setPhase("loading");setMsg("");
  try{
   const r=await fetch("/api/clinical/observation-governance/alerts"+(after?"?afterId="+after:""),{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){setItems([]);setCursor(null);setPhase(phaseFor(r.status));return;}
   const j=await r.json();
   if(!Array.isArray(j.items))throw new Error("shape");
   setItems(p=>after?[...p,...j.items]:j.items);setCursor(typeof j.nextCursor==="string"?j.nextCursor:null);setPhase("ready");
  }catch{setItems([]);setCursor(null);setPhase("unavailable");}
 },[]);
 const change=useCallback(async(a:Alert,verb:"acknowledge"|"action"|"escalate")=>{
  const actionCode=act[a.alertId]??"",noteId=(note[a.alertId]??"").trim().toLowerCase();
  if(verb==="action"&&(!actionCode||(noteId!==""&&!uuid.test(noteId)))){setPhase("invalid");return;}
  const key=[a.alertId,verb,a.version,actionCode,noteId].join("|"),commandId=commands.get(key)??crypto.randomUUID();commands.set(key,commandId);
  setPhase("saving");setMsg("");
  try{
   const r=await post("/api/clinical/observation-governance/alerts/"+a.alertId+"/"+verb,{commandId,version:a.version,...(verb==="action"?{actionCode,...(noteId?{noteId}:{})}:{})});
   if(r.status!==200){
    const code=await r.json().then(j=>REFUSED.find(c=>c===j?.code)).catch(()=>undefined);
    if(r.status>=500){setPhase("unavailable");setMsg(y.unconfirmed);return;}
    setPhase(phaseFor(r.status));setMsg(code?y[code]:"");return;
   }
   const next=(await r.json()).alert as Alert;
   if(next?.alertId!==a.alertId)throw new Error("shape");
   setItems(p=>p.flatMap(i=>i.alertId!==a.alertId?[i]:next.resolved?[]:[next]));setPhase("ready");setMsg(next.resolved?y.resolved:y.saved);
  }catch{setPhase("unavailable");setMsg(y.unconfirmed);}
 },[act,note,commands,y]);
 const busy=phase==="loading"||phase==="saving";
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-a-h" data-m06-panel="alerts">
  <header><h2 id="m06-a-h">{y.title}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note">{y.intro}</p>
  <div className="syn-m06-actions"><button type="button" disabled={busy} onClick={()=>{void load(null);}}><RefreshCw aria-hidden="true"/>{y.load}</button></div>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"&&items.length===0&&!msg?y.empty:phase==="unavailable"&&msg?"":x[phase]}{msg&&<span> {msg}</span>}</div>
  {items.length>0&&<ul className="syn-m06-list">{items.map(a=><li key={a.alertId} data-alert-kind={a.kind}>
   <h3>{a.kind==="CRITICAL"?y.CRITICAL+(a.direction==="LOW"?" ("+y.LOW+")":a.direction==="HIGH"?" ("+y.HIGH+")":""):y.INTERPRETATION_UNAVAILABLE}</h3>
   <dl><dt>{y.patient}</dt><dd>{patientLabel(whoA[a.patientId],lang)}</dd><dt>{y.raised}</dt><dd><time dateTime={a.raisedAt}>{a.raisedAt}</time></dd>
    {a.reason&&<><dt>{x.reason}</dt><dd>{a.reason}</dd></>}<dt>{y.route}</dt><dd>{a.route==="ON_DUTY_TEAM"?y.ON_DUTY_TEAM:y.RESPONSIBLE_CLINICIAN}{a.recipientId&&!uuid.test(a.recipientId)?" "+a.recipientId:""}</dd><dt>{y.told}</dt><dd>{handoffText(a.handoff,lang)}</dd>
    <dt>{y.acked}</dt><dd>{a.acknowledgedBy?human(a.acknowledgedBy)+" "+(a.acknowledgedAt??""):y.notAcked}</dd><dt>{y.acted}</dt><dd>{a.actionBy?(y[a.actionCode as (typeof ACTIONS)[number]]??a.actionCode)+", "+human(a.actionBy)+" "+(a.actionAt??""):y.notActed}</dd></dl>
   {!a.actionBy&&<><label>{y.action}<select value={act[a.alertId]??""} disabled={busy} onChange={e=>setAct(p=>({...p,[a.alertId]:e.target.value}))}><option value="">{y.choose}</option>{ACTIONS.map(c=><option key={c} value={c}>{y[c]}</option>)}</select></label>
    <label>{y.note}<input value={note[a.alertId]??""} maxLength={36} autoComplete="off" disabled={busy} onChange={e=>setNote(p=>({...p,[a.alertId]:e.target.value}))}/></label></>}
   <div className="syn-m06-actions">
    {!a.acknowledgedBy&&<button type="button" disabled={busy} onClick={()=>{void change(a,"acknowledge");}}><Check aria-hidden="true"/>{y.ack}</button>}
    {!a.actionBy&&<button type="button" disabled={busy} onClick={()=>{void change(a,"action");}}><ClipboardCheck aria-hidden="true"/>{y.act}</button>}
    {a.kind==="CRITICAL"&&<button type="button" disabled={busy} onClick={()=>{void change(a,"escalate");}}><TriangleAlert aria-hidden="true"/>{y.escalate}</button>}
   </div></li>)}</ul>}
  {cursor&&<button type="button" disabled={busy} onClick={()=>{void load(cursor);}}><ChevronDown aria-hidden="true"/>{y.more}</button>}
 </section>;
}

const st={
 en:{title:"Alert and scan settings of this facility",intro:"Operational settings only. A saved change applies at once. Second-person rules and clinical limits are not set here.",load:"Load settings",save:"Save settings",saved:"Saved. The new settings apply now.",
  onDutyRole:"On-duty team (notification role)",alertTemplate:"Notification message template",reminderMinutes:"Minutes before an open alert is sent again (1 to 240)",retryMaxSeconds:"Longest wait between delivery attempts, in seconds (10 to 900)",
  scanMaxAgeSeconds:"Maximum age of a bedside scan, in seconds (10 to 900, empty: deployment value)",defaults:"Nobody has saved a setting yet. The default values are shown.",changed:"Last change",stale_version:"Somebody else changed the settings. Load them again."},
 fr:{title:"Paramètres d’alerte et de scan de cet établissement",intro:"Paramètres d’exploitation uniquement. Une modification enregistrée s’applique immédiatement. Les règles de seconde personne et les limites cliniques ne se règlent pas ici.",load:"Charger les paramètres",save:"Enregistrer les paramètres",saved:"Enregistré. Les nouveaux paramètres s’appliquent dès maintenant.",
  onDutyRole:"Équipe de garde (rôle de notification)",alertTemplate:"Modèle de message de notification",reminderMinutes:"Minutes avant qu’une alerte ouverte soit renvoyée (1 à 240)",retryMaxSeconds:"Attente maximale entre deux tentatives d’envoi, en secondes (10 à 900)",
  scanMaxAgeSeconds:"Âge maximal d’un scan au chevet, en secondes (10 à 900, vide : valeur du déploiement)",defaults:"Personne n’a encore enregistré de paramètre. Les valeurs par défaut sont affichées.",changed:"Dernière modification",stale_version:"Une autre personne a modifié les paramètres. Chargez-les à nouveau."}
};
const SETTINGS=["onDutyRole","alertTemplate","reminderMinutes","retryMaxSeconds","scanMaxAgeSeconds"] as const;
type Settings={version:number;onDutyRole:string;alertTemplate:string;reminderMinutes:number;retryMaxSeconds:number;scanMaxAgeSeconds:number|null;changedBy:string|null;changedAt:string|null};
export function FacilityAlertSettings(){
 const [lang,setLang]=useShellLanguage(),x=t[lang],y=st[lang];
 const [current,setCurrent]=useState<Settings|null>(null),[draft,setDraft]=useState<Record<string,string>>({}),[phase,setPhase]=useState<Phase>("idle"),[msg,setMsg]=useState("");
 const [commands]=useState(()=>new Map<string,string>());
 const show=(s:Settings)=>{setCurrent(s);setDraft(Object.fromEntries(SETTINGS.map(k=>[k,s[k]===null?"":String(s[k])])));setPhase("ready");};
 const load=async()=>{
  setPhase("loading");setMsg("");
  try{
   const r=await fetch("/api/clinical/observation-governance/settings",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){setCurrent(null);setPhase(phaseFor(r.status));return;}
   show((await r.json()).settings);
  }catch{setCurrent(null);setPhase("unavailable");}
 };
 const save=async()=>{
  if(!current)return;
  const n=(k:string)=>/^[0-9]{1,3}$/.test((draft[k]??"").trim())?Number(draft[k]):null,key=JSON.stringify([current.version,draft]),commandId=commands.get(key)??crypto.randomUUID();
  if(n("reminderMinutes")===null||n("retryMaxSeconds")===null||((draft.scanMaxAgeSeconds??"").trim()!==""&&n("scanMaxAgeSeconds")===null)){setPhase("invalid");return;}
  commands.set(key,commandId);setPhase("saving");setMsg("");
  try{
   const r=await post("/api/clinical/observation-governance/settings",{commandId,version:current.version,onDutyRole:(draft.onDutyRole??"").trim(),alertTemplate:(draft.alertTemplate??"").trim(),reminderMinutes:n("reminderMinutes"),retryMaxSeconds:n("retryMaxSeconds"),
    ...(n("scanMaxAgeSeconds")===null?{}:{scanMaxAgeSeconds:n("scanMaxAgeSeconds")})});
   if(r.status===400){setPhase("invalid");return;}
   if(r.status!==200){setPhase(phaseFor(r.status));setMsg(r.status===409?y.stale_version:"");return;}
   show((await r.json()).settings);setMsg(y.saved);
  }catch{setPhase("unavailable");}
 };
 const busy=phase==="loading"||phase==="saving";
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-s-h" data-m06-panel="settings">
  <header><h2 id="m06-s-h">{y.title}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note">{y.intro}</p>
  <div className="syn-m06-actions"><button type="button" disabled={busy} onClick={()=>{void load();}}><RefreshCw aria-hidden="true"/>{y.load}</button></div>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{x[phase]}{msg&&<span> {msg}</span>}</div>
  {current&&<form noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <p>{current.version===0?y.defaults:y.changed+": "+(current.changedAt??"")+" "+(current.changedBy??"")}</p>
   {SETTINGS.map(k=><label key={k}>{y[k]}<input value={draft[k]??""} maxLength={64} autoComplete="off" disabled={busy} inputMode={k==="onDutyRole"||k==="alertTemplate"?"text":"numeric"} onChange={e=>setDraft(p=>({...p,[k]:e.target.value}))}/></label>)}
   <button type="submit" disabled={busy}><Save aria-hidden="true"/>{y.save}</button>
  </form>}
 </section>;
}

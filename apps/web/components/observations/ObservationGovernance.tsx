"use client";
import {clientIntents,requestIntent,uuidV4} from "../../lib/uuid";
import {History,Archive,Check,ChevronDown,ClipboardCheck,Languages,RotateCcw,Save,Send,Trash2,TriangleAlert,X} from "lucide-react";
import {stateLabel,observationStep} from "../../lib/clinical/server-message";
import {OutsideShell} from "../app-shell/ShellControls";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useHospitalWords} from "../../lib/triage/use-hospital-words";
import {hospitalLabel} from "../../lib/triage/hospital-words";
import {useCallback,useEffect,useState} from "react";
import {InFrontDialog,StateMessage,useConfirmDialog} from "../dashboards/kit";
import {HeadAction,PanelHead} from "../ui/PanelHead";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import "./observation-governance.css";
import {csrfHeader} from "../../lib/clinical-bff";
import {handoffText,observationReason} from "../../lib/observations/source-reasons.mjs";
import {DISCARD_REASONS,RELEASE_REASONS} from "../../lib/observations/resolution-reasons";
import {MEASUREMENT_CHOICES,unitsOf} from "../../lib/observations/measurement-choices.mjs";
import {confirmEnding} from "../ui/confirm-ending";

/** M06 reviewed-policy governance and quarantine panels. A number is typed by a clinician or taken over from a published sheet by two people; none is defaulted here.
 * The record service enforces who may decide (one or two people for a rule: workflow rule observation.policy_second_person). Denied roles see a neutral denied state. */
type Phase="idle"|"loading"|"ready"|"saving"|"login"|"denied"|"conflict"|"refused"|"unavailable"|"invalid";
type Shown=Exclude<Phase,"idle"|"ready">;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
/** Staff never see raw identifiers: a UUID is replaced by a dash. */
const human=(v:string|null|undefined)=>v&&!uuid.test(v)?v:"—";
const KINDS=["REFERENCE_RANGE","PLAUSIBILITY","CRITICAL","STALENESS"] as const;
type Policy={policyId:string;kind:string;code:string;unit:string;version:number;lower:string|null;upper:string|null;maxAgeSeconds:number|null;maxFutureSkewSeconds:number|null;sourceRef:string;status:string;proposedBy:string|null;reviewedBy:string|null;ageFromMonths?:number|null;ageToMonths?:number|null};
type Held={quarantineId:string;patientId:string;encounterId:string|null;operation:string;code:string;unit:string;reason:string;status:string;at:string};
const t={
 en:{lang:"Français",loading:"Loading…",saving:"Saving…",login:"Sign in to continue.",
  denied:"Not found, or your role does not allow this.",conflict:"Not applied: another person must decide, unless your hospital lets one person do both, or the record has already changed.",
  refused:"This request was not accepted. Nothing was changed.",unavailable:"The record could not be reached just now.",invalid:"Complete the required fields.",
  qTitle:"Quarantine queue",qIntro:"Values held back by the hospital's reviewed rules. The held value itself is never shown. Another person than the one who held the value decides on each item, unless your hospital lets one person do both.",
  more:"Load more",empty:"No value is held.",patient:"Patient",operation:"Step",code:"Measurement",unit:"Unit",reason:"Reason",at:"Held at",
  resolutionCode:"Reason for the decision",release:"Release",discard:"Discard",
  relTitle:"Released, awaiting re-entry",relIntro:"These were released. Entering one again records it once as an unverified observation; it still needs independent verification.",
  reenter:"Enter the observation again",reentered:"Entered again once; verification is still required.",emptyRel:"No released value is waiting.",enc:"Visit",
  pTitle:"Observation policy review",pIntro:"A rule is proposed with a cited source and takes effect only once it is activated. Your hospital decides whether another person must activate it. No rule exists by default.",
  waiting:"Waiting for a decision",noneWaiting:"No proposal waits for a decision.",choose:"Choose",lookup:"Measurement code",history:"Show versions",kind:"Policy kind",lower:"Lower bound",upper:"Upper bound",maxAge:"Maximum age (seconds)",maxFuture:"Maximum future skew (seconds)",
  sourceRef:"Source reference (guideline or approval)",popNote:"Population note (optional)",ages:"Age (months)",ageFrom:"From age, in months (optional)",ageTo:"Up to age, in months, not included",everyAge:"Every age",propose:"Propose policy",version:"Version",status:"Status",activate:"Activate",rejectP:"Reject",retire:"Retire",
  note:"Reviewer note",proposed:"Proposal recorded; it takes effect once it is activated.",decided:"Decision recorded:",confirmTitle:"Confirm",confirmFor:"for",yes:"Confirm",current:"Current visit"},
 fr:{lang:"English",loading:"Chargement…",saving:"Enregistrement…",login:"Connectez-vous pour continuer.",
  denied:"Introuvable, ou votre rôle ne le permet pas.",conflict:"Non appliqué : une autre personne doit décider, sauf si votre hôpital laisse une seule personne faire les deux, ou le dossier a déjà changé.",
  refused:"Cette demande n’a pas été acceptée. Rien n’a été modifié.",unavailable:"Le dossier n’a pas pu être consulté à l’instant.",invalid:"Renseignez les champs obligatoires.",
  qTitle:"File de quarantaine",qIntro:"Valeurs retenues par les règles validées de l’hôpital. La valeur retenue n’est jamais affichée. Une autre personne que celle qui a retenu la valeur décide pour chaque élément, sauf si votre hôpital laisse une seule personne faire les deux.",
  more:"Charger la suite",empty:"Aucune valeur n’est retenue.",patient:"Patient",operation:"Étape",code:"Mesure",unit:"Unité",reason:"Motif",at:"Retenu le",
  resolutionCode:"Motif de la décision",release:"Libérer",discard:"Écarter",
  relTitle:"Libérés, en attente de réinsertion",relIntro:"Ces éléments ont été libérés. La nouvelle saisie enregistre l’élément une seule fois comme observation non vérifiée ; une vérification indépendante reste requise.",
  reenter:"Saisir de nouveau l’observation",reentered:"Saisie de nouveau une seule fois ; la vérification reste requise.",emptyRel:"Aucune valeur libérée en attente.",enc:"Séjour",
  pTitle:"Révision des politiques d’observation",pIntro:"Une règle est proposée avec une source citée et ne prend effet qu’une fois activée. Votre hôpital décide si une autre personne doit l’activer. Aucune règle n’existe par défaut.",
  waiting:"En attente d’une décision",noneWaiting:"Aucune proposition n’attend de décision.",choose:"Choisir",lookup:"Code de la mesure",history:"Afficher les versions",kind:"Type de politique",lower:"Borne inférieure",upper:"Borne supérieure",maxAge:"Âge maximal (secondes)",maxFuture:"Décalage futur maximal (secondes)",
  sourceRef:"Référence de source (directive ou approbation)",popNote:"Note de population (facultatif)",ages:"Âge (mois)",ageFrom:"À partir de l’âge, en mois (facultatif)",ageTo:"Jusqu’à l’âge, en mois, non compris",everyAge:"Tous les âges",propose:"Proposer la politique",version:"Version",status:"Statut",activate:"Activer",rejectP:"Rejeter",retire:"Retirer",
  note:"Note du réviseur",proposed:"Proposition enregistrée ; elle prend effet une fois activée.",decided:"Décision enregistrée :",confirmTitle:"Confirmer",confirmFor:"pour",yes:"Confirmer",current:"Séjour en cours"}
};
const post=(url:string,body:unknown)=>fetch(url,{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(body)});
/** Loading, sign-in, refusal and failure of a read, with a way to try again. Nothing is drawn while the list itself is on screen. */
function ReadState({phase,lang,retry}:{phase:Phase;lang:"en"|"fr";retry:()=>void}){
 const x=t[lang];
 if(phase==="loading")return <StateMessage kind="loading" message={x.loading} lang={lang}/>;
 if(phase==="login"||phase==="denied")return <StateMessage kind={phase} message={x[phase]} lang={lang}/>;
 if(phase==="unavailable")return <StateMessage kind="error" message={x.unavailable} onRetry={retry} lang={lang}/>;
 return null;
}
/** Phases that ReadState or the list already show; the status line stays for results of an action. */
const SHOWN:readonly Phase[]=["idle","loading","ready","login","denied","unavailable"];
const when=(v:string|null|undefined)=>v?showTime(v):"";
function phaseFor(status:number):Phase{return status===401?"login":status===403||status===404?"denied":status===409?"conflict":status===422?"refused":"unavailable";}

/** Readings held back for a decision: release or reject with a reason, and the released ones that can be entered again into the visit. */
export function QuarantineQueue(){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const [items,setItems]=useState<Held[]>([]),[cursor,setCursor]=useState<string|null>(null);
 const [phase,setPhase]=useState<Phase>("idle"),[msg,setMsg]=useState("");
 const [codes,setCodes]=useState<Record<string,string>>({});
 const [rel,setRel]=useState<Held[]|null>(null);
 const {ask,dialog}=useConfirmDialog(lang);useFacilityProfile();
 const who=usePatientIdentities([...items,...(rel??[])].map(i=>i.patientId));
 /** Every decision on a held value names the patient before it is sent. */
 const sure=(label:string,patientId:string,danger=false)=>ask({title:label,message:label+" "+x.confirmFor+" "+patientLabel(who[patientId],lang)+(lang==="fr"?" ?":"?"),confirmLabel:x.yes,tone:danger?"danger":"primary"});
 const loadReleased=useCallback(async()=>{
  try{
   const r=await fetch("/api/clinical/observation-governance/quarantine?state=released&limit=25",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   const j=await r.json();
   if(!Array.isArray(j.items))throw new Error("shape");
   setRel(j.items);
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
  // A reason of the other decision ("Release" with "Wrong patient") is not one for this decision.
  if(!(release?RELEASE_REASONS:DISCARD_REASONS).some(r=>r.code===resolutionCode)){setPhase("invalid");return;}
  setPhase("saving");setMsg("");
  try{
   const r=await post("/api/clinical/observation-governance/quarantine/"+id+"/resolve",{release,resolutionCode});
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   setItems(p=>p.filter(i=>i.quarantineId!==id));setPhase("ready");setMsg(x.decided+" "+(release?x.release:x.discard));
  }catch{setPhase("unavailable");}
 },[codes,x.decided,x.release,x.discard]);
 // Both lists are read when the screen opens; the retry of a failed read reads both again.
 const readAll=useCallback(async()=>{await load(null);await loadReleased();},[load,loadReleased]);
 useEffect(()=>{void readAll();},[readAll]);
 const busy=phase==="loading"||phase==="saving";
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-q-h" data-real-screen-id="M06-S02">
  <header><h2 id="m06-q-h">{x.qTitle}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note">{x.qIntro}</p>
  <ReadState phase={phase} lang={lang} retry={()=>{void readAll();}}/>
  {phase==="ready"&&items.length===0&&<StateMessage kind="empty" message={x.empty} lang={lang}/>}
  <div role="status" aria-live="polite" data-clinical-status={phase}>{SHOWN.includes(phase)?"":x[phase as Shown]}{msg&&<span> {msg}</span>}</div>
  {items.length>0&&<ul className="syn-m06-list">{items.map(i=><li key={i.quarantineId}>
   <dl><dt>{x.patient}</dt><dd>{patientLabel(who[i.patientId],lang)}</dd><dt>{x.operation}</dt><dd>{observationStep(i.operation,lang)}</dd><dt>{x.code}</dt><dd>{i.code}</dd><dt>{x.unit}</dt><dd>{i.unit}</dd>
    <dt>{x.reason}</dt><dd>{i.reason}</dd><dt>{x.at}</dt><dd><time dateTime={i.at}>{when(i.at)}</time></dd></dl>
   <label>{x.resolutionCode}<select value={codes[i.quarantineId]??""} onChange={e=>setCodes(c=>({...c,[i.quarantineId]:e.target.value}))}><option value="">{x.choose}</option>
    {([[x.release,RELEASE_REASONS],[x.discard,DISCARD_REASONS]] as const).map(([label,list])=><optgroup key={label} label={label}>{list.map(r=><option key={r.code} value={r.code}>{lang==="fr"?r.fr:r.en}</option>)}</optgroup>)}</select></label>
   <div className="syn-m06-actions">
    <button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void sure(x.release,i.patientId).then(ok=>{if(ok)void resolve(i.quarantineId,true);});}}><Check aria-hidden="true"/>{x.release}</button>
    <button type="button" className="button button-danger" disabled={busy} onClick={()=>{void sure(x.discard,i.patientId,true).then(ok=>{if(ok)void resolve(i.quarantineId,false);});}}><Trash2 aria-hidden="true"/>{x.discard}</button>
   </div></li>)}</ul>}
  {cursor&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void load(cursor);}}><ChevronDown aria-hidden="true"/>{x.more}</button>}
  <h3>{x.relTitle}</h3>
  <p role="note">{x.relIntro}</p>
  {rel!==null&&rel.length===0&&<StateMessage kind="empty" message={x.emptyRel} lang={lang}/>}
  {rel!==null&&rel.length>0&&<ul className="syn-m06-list">{rel.map(i=><li key={i.quarantineId}>
   <dl><dt>{x.patient}</dt><dd>{patientLabel(who[i.patientId],lang)}</dd><dt>{x.enc}</dt><dd>{i.encounterId?x.current:"—"}</dd><dt>{x.operation}</dt><dd>{observationStep(i.operation,lang)}</dd><dt>{x.code}</dt><dd>{i.code}</dd><dt>{x.unit}</dt><dd>{i.unit}</dd>
    <dt>{x.reason}</dt><dd>{i.reason}</dd><dt>{x.at}</dt><dd><time dateTime={i.at}>{when(i.at)}</time></dd></dl>
   <div className="syn-m06-actions"><button type="button" className="button button-secondary" disabled={busy||!i.encounterId} onClick={()=>{void sure(x.reenter,i.patientId).then(ok=>{if(ok)void reenter(i);});}}><RotateCcw aria-hidden="true"/>{x.reenter}</button></div></li>)}</ul>}
  {dialog}
 </section>;
}

type StandardLimit={code:string;unit:string;lower:string|null;upper:string|null;ageFromMonths:number|null;ageToMonths:number|null;sourceRef:string};
type StandardSource={sourceRef:string;title:string;year:string;url:string};
const STANDARD={
 en:{title:"Standard critical limits, to be confirmed by the medical director",note:"Not in force: no alert is raised with them yet. They are the high-risk signs of a published triage sheet, made for the first look at a patient. Choose the lines that suit your hospital and send them; somebody then activates them, another person unless your hospital decided otherwise. A limit your hospital entered is never replaced.",
  choose:"Choose",when:"Critical when",age:"Age",source:"Source",below:"below",above:"above",or:"or",months:"months",years:"years",over:"and over",to:"to under",send:"Send the chosen lines for approval",sent:"Sent. They are in force once activated.",part:"Not all lines were sent. The ones still listed were not sent.",unread:"The standard limits could not be read."},
 fr:{title:"Limites critiques standard, à confirmer par le directeur médical",note:"Pas en vigueur : elles ne déclenchent encore aucune alerte. Ce sont les signes à haut risque d’une fiche de triage publiée, faite pour le premier regard sur un patient. Choisissez les lignes qui conviennent à votre hôpital et envoyez-les ; elles sont ensuite activées, par une autre personne sauf si votre hôpital en a décidé autrement. Une limite saisie par votre hôpital n’est jamais remplacée.",
  choose:"Choisir",when:"Critique si",age:"Âge",source:"Source",below:"inférieur à",above:"supérieur à",or:"ou",months:"mois",years:"ans",over:"et plus",to:"à moins de",send:"Envoyer les lignes choisies pour approbation",sent:"Envoyé. Elles s’appliquent une fois activées.",part:"Toutes les lignes n’ont pas été envoyées. Celles encore affichées ne l’ont pas été.",unread:"Les limites standard n’ont pas pu être lues."}} as const;
/** Published critical limits until the hospital has confirmed its own. The service lists them; each chosen line becomes an ordinary proposal. */
function StandardLimits({lang,waiting,done}:{lang:"en"|"fr";/** What waits for a decision: when it changes, the list is read again. */waiting:unknown;done:()=>Promise<void>}){
 const x=STANDARD[lang];
 const [found,setFound]=useState<{limits:StandardLimit[];sources:StandardSource[]}|null>(null),[failed,setFailed]=useState(false),[off,setOff]=useState<string[]>([]),[said,setSaid]=useState<""|"sent"|"part">(""),[busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  try{
   const r=await fetch("/api/clinical/observation-governance/critical-limits/standard",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status===401||r.status===403){setFound(null);setFailed(false);return;} // the page itself says so
   const j=r.status===200?await r.json():null;
   if(!j||!Array.isArray(j.limits)||!Array.isArray(j.sources))throw new Error("shape");
   setFound(j);setFailed(false);
  }catch{setFailed(true);}
 },[]);
 useEffect(()=>{void load();},[load,waiting]);
 const key=(l:StandardLimit)=>[l.code,l.unit,l.ageFromMonths,l.ageToMonths].join("|");
 const chosen=(found?.limits??[]).filter(l=>!off.includes(key(l)));
 const span=(m:number)=>m<12?m+" "+x.months:m/12+" "+x.years;
 const age=(l:StandardLimit)=>l.ageFromMonths===null||l.ageToMonths===null?t[lang].everyAge:l.ageToMonths>=1800?span(l.ageFromMonths)+" "+x.over:span(l.ageFromMonths)+" "+x.to+" "+span(l.ageToMonths);
 const critical=(l:StandardLimit)=>[l.lower!==null&&x.below+" "+l.lower,l.upper!==null&&x.above+" "+l.upper].filter(Boolean).join(" "+x.or+" ")+" "+l.unit;
 const name=(c:string)=>MEASUREMENT_CHOICES.find(m=>m.code===c)?.[lang]??c;
 const send=async()=>{
  setBusy(true);setSaid("");let all=true;
  for(const l of chosen){
   const body:Record<string,unknown>={kind:"CRITICAL",code:l.code,unit:l.unit,sourceRef:l.sourceRef};
   if(l.lower!==null)body.lower=l.lower;
   if(l.upper!==null)body.upper=l.upper;
   if(l.ageFromMonths!==null&&l.ageToMonths!==null){body.ageFromMonths=l.ageFromMonths;body.ageToMonths=l.ageToMonths;}
   const intent=requestIntent("POST","observation-governance/policies",body);
   try{
    const r=await post("/api/clinical/observation-governance/policies",{commandId:clientIntents.id(intent),...body});
    clientIntents.settle(intent,r.status);
    if(r.status!==200){all=false;break;}
   }catch{all=false;break;}
  }
  await load();await done();setSaid(all?"sent":"part");setBusy(false);
 };
 if(failed)return <StateMessage kind="error" message={x.unread} onRetry={()=>{void load();}} lang={lang}/>;
 const word=said&&<p role={said==="part"?"alert":"status"}>{x[said]}</p>;
 if(!found||!found.limits.length)return word||null;
 return <section aria-label={x.title} data-standard-vital-limits=""><h3>{x.title}</h3><p role="note">{x.note}</p>
  <div className="syn-m06-scroll"><table className="list-rows"><caption className="visually-hidden">{x.title}</caption><thead><tr><th scope="col">{x.choose}</th><th scope="col">{t[lang].code}</th><th scope="col">{x.age}</th><th scope="col">{x.when}</th><th scope="col">{x.source}</th></tr></thead>
   <tbody>{found.limits.map(l=>{const k=key(l),s=found.sources.find(y=>y.sourceRef===l.sourceRef);return <tr key={k}>
    <td><input type="checkbox" aria-label={x.choose+": "+name(l.code)+", "+age(l)} checked={!off.includes(k)} disabled={busy} onChange={()=>setOff(o=>o.includes(k)?o.filter(y=>y!==k):[...o,k])}/></td>
    <td>{name(l.code)}</td><td>{age(l)}</td><td>{critical(l)}</td><td>{s?<a href={s.url} target="_blank" rel="noreferrer">{s.title}</a>:l.sourceRef}</td></tr>;})}</tbody></table></div>
  {word}
  <button type="button" className="button button-secondary" disabled={busy||!chosen.length} onClick={()=>{void send();}}><Send aria-hidden="true"/>{x.send} ({chosen.length})</button></section>;
}
/** Reference limits for each kind of reading: propose a version, then approve, reject or retire it. The service decides who may approve. */
export function PolicyReview(){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const [lookup,setLookup]=useState(""),[rows,setRows]=useState<Policy[]>([]);
 /** What waits for a decision, of every measurement; null until it is read. */
 const [waiting,setWaiting]=useState<Policy[]|null>(null);
 const [phase,setPhase]=useState<Phase>("idle"),[msg,setMsg]=useState("");
 const [kind,setKind]=useState<(typeof KINDS)[number]>("REFERENCE_RANGE");
 const [code,setCode]=useState(""),[unit,setUnit]=useState(""),[lower,setLower]=useState(""),[upper,setUpper]=useState(""),[maxAge,setMaxAge]=useState(""),[maxFuture,setMaxFuture]=useState("");
 /** The form that proposes a rule: open in front of the lists, from the button at the top of the page. */
 const [proposing,setProposing]=useState(false);
 const [sourceRef,setSourceRef]=useState(""),[pop,setPop]=useState(""),[ageFrom,setAgeFrom]=useState(""),[ageTo,setAgeTo]=useState(""),[notes,setNotes]=useState<Record<string,string>>({});
 const busy=phase==="loading"||phase==="saving";
 const readWaiting=useCallback(async()=>{
  try{
   const r=await fetch("/api/clinical/observation-governance/policies?status=PROPOSED",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){setWaiting(null);setPhase(phaseFor(r.status));return;}
   const j=await r.json();
   if(!Array.isArray(j.policies))throw new Error("shape");
   setWaiting(j.policies);setPhase("ready");
  }catch{setWaiting(null);setPhase("unavailable");}
 },[]);
 useEffect(()=>{void readWaiting();},[readWaiting]);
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
  const body:Record<string,unknown>={kind,code:code.trim(),unit:unit.trim(),sourceRef:sourceRef.trim()};
  if(stal){
   if(!/^\d+$/.test(maxAge)||!/^\d+$/.test(maxFuture)){setPhase("invalid");return;}
   body.maxAgeSeconds=Number(maxAge);body.maxFutureSkewSeconds=Number(maxFuture);
  }else{
   if(!lower.trim()&&!upper.trim()){setPhase("invalid");return;}
   if(lower.trim())body.lower=lower.trim();
   if(upper.trim())body.upper=upper.trim();
  }
  if(kind==="CRITICAL"&&(ageFrom.trim()||ageTo.trim())){
   if(!/^\d{1,4}$/.test(ageFrom.trim())||!/^\d{1,4}$/.test(ageTo.trim())||Number(ageFrom)>=Number(ageTo)){setPhase("invalid");return;}
   body.ageFromMonths=Number(ageFrom);body.ageToMonths=Number(ageTo);
  }
  if(pop.trim())body.populationNote=pop.trim();
  if(!code.trim()||!unit.trim()||sourceRef.trim().length<3){setPhase("invalid");return;}
  setPhase("saving");setMsg("");
  // One commandId per intent (the same inputs): a retry after a lost or 5xx answer replays the proposal instead of making a second one.
  const intent=requestIntent("POST","observation-governance/policies",body);
  try{
   const r=await post("/api/clinical/observation-governance/policies",{commandId:clientIntents.id(intent),...body});
   clientIntents.settle(intent,r.status);
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   setProposing(false);setLookup(code.trim());await history(code.trim());await readWaiting();setMsg(x.proposed);
  }catch{setPhase("unavailable");}
 },[kind,code,unit,sourceRef,stal,maxAge,maxFuture,lower,upper,pop,ageFrom,ageTo,x.proposed,history,readWaiting]);
 const decide=useCallback(async(id:string,action:"activate"|"reject"|"retire")=>{
  const note=(notes[id]??"").trim();
  if(action==="reject"&&!note){setPhase("invalid");return;}
  setPhase("saving");setMsg("");
  try{
   const r=await post("/api/clinical/observation-governance/policies/"+id+"/"+action,note?{note}:{});
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   if(lookup)await history(lookup);await readWaiting();setMsg(x.decided+" "+(action==="activate"?x.activate:action==="reject"?x.rejectP:x.retire));
  }catch{setPhase("unavailable");}
 },[notes,lookup,history,readWaiting,x]);
 const measurement=(c:string)=>MEASUREMENT_CHOICES.find(m=>m.code===c)?.[lang]??c;
 const table=(caption:string,list:Policy[])=><div className="syn-m06-scroll"><table className="list-rows"><caption>{caption}</caption><thead><tr><th scope="col">{x.code}</th><th scope="col">{x.version}</th><th scope="col">{x.kind}</th><th scope="col">{x.unit}</th>
   <th scope="col">{x.ages}</th><th scope="col">{x.lower}</th><th scope="col">{x.upper}</th><th scope="col">{x.maxAge}</th><th scope="col">{x.maxFuture}</th><th scope="col">{x.sourceRef}</th><th scope="col">{x.status}</th><th scope="col">{x.note}</th></tr></thead>
   <tbody>{list.map(p=><tr key={p.policyId}><td>{measurement(p.code)}</td><td>{p.version}</td><td>{stateLabel(p.kind,lang)}</td><td>{p.unit}</td><td>{typeof p.ageFromMonths==="number"?p.ageFromMonths+"–"+p.ageToMonths:p.kind==="CRITICAL"?x.everyAge:"—"}</td><td>{p.lower??"—"}</td><td>{p.upper??"—"}</td><td>{p.maxAgeSeconds??"—"}</td><td>{p.maxFutureSkewSeconds??"—"}</td>
    <td>{p.sourceRef}</td><td>{stateLabel(p.status,lang)}</td><td>{(p.status==="PROPOSED"||p.status==="ACTIVE")&&<>
     <input aria-label={x.note} value={notes[p.policyId]??""} maxLength={512} onChange={e=>setNotes(n=>({...n,[p.policyId]:e.target.value}))}/>
     {p.status==="PROPOSED"&&<><button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void decide(p.policyId,"activate");}}><Check aria-hidden="true"/>{x.activate}</button>
      <button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void decide(p.policyId,"reject");}}><X aria-hidden="true"/>{x.rejectP}</button></>}
     {p.status==="ACTIVE"&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>void confirmEnding(lang,x.retire,measurement(p.code)+" · "+stateLabel(p.kind,lang)+" · "+x.version+" "+p.version,lang==="fr"?"Cette limite n’est plus appliquée aux mesures tant qu’une autre version n’est pas approuvée.":"This limit is no longer applied to readings until another version is approved.").then(yes=>{if(yes)void decide(p.policyId,"retire");})}><Archive aria-hidden="true"/>{x.retire}</button>}</>}</td></tr>)}</tbody></table></div>;
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-p-h" data-real-screen-id="M06-S03">
  <header><h2 id="m06-p-h">{x.pTitle}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  {/* The action of the page stands at its top, above the lists; the form opens in front. */}
  <PanelHead actions={<HeadAction primary hook="m06-propose-rule" label={x.propose} icon={Send} onClick={()=>{setMsg("");setPhase(p=>SHOWN.includes(p)?p:"ready");setProposing(true);}}/>}>
   <p role="note">{x.pIntro}</p>
  </PanelHead>
  <ReadState phase={phase} lang={lang} retry={()=>{void readWaiting();if(lookup.trim())void history(lookup.trim());}}/>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{SHOWN.includes(phase)?"":x[phase as Shown]}{msg&&<span> {msg}</span>}</div>
  {waiting&&waiting.length===0&&<p>{x.noneWaiting}</p>}
  {waiting&&waiting.length>0&&table(x.waiting,waiting)}
  {waiting&&<StandardLimits lang={lang} waiting={waiting} done={readWaiting}/>}
  <form noValidate onSubmit={e=>{e.preventDefault();void history(lookup.trim());}}>
   {/* Typed, with the known codes offered: a rule written earlier under another code must still be found and retired. */}
   <label>{x.lookup}<input value={lookup} maxLength={128} autoComplete="off" list="m06-measurements" onChange={e=>setLookup(e.target.value)}/></label>
   <datalist id="m06-measurements">{MEASUREMENT_CHOICES.map(c=><option key={c.code} value={c.code}>{c[lang]}</option>)}</datalist>
   <button type="submit" className="button button-secondary" disabled={busy}><History aria-hidden="true"/>{x.history}</button>
  </form>
  {rows.length>0&&table(measurement(lookup),rows)}
  <InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={x.propose} icon={Send} lang={lang} busy={busy}>
  {proposing&&!SHOWN.includes(phase)&&<p role="alert">{x[phase as Shown]}</p>}
  {proposing&&<ReadState phase={phase==="loading"?"ready":phase} lang={lang} retry={()=>{void readWaiting();}}/>}
  <form noValidate onSubmit={e=>{e.preventDefault();void propose();}} aria-label={x.propose}>
   <label>{x.kind}<select value={kind} onChange={e=>setKind(e.target.value as (typeof KINDS)[number])}>{KINDS.map(k=><option key={k} value={k}>{stateLabel(k,lang)}</option>)}</select></label>
   <label>{x.code}<select value={code} onChange={e=>{const units=unitsOf(e.target.value);setCode(e.target.value);setUnit(units.length===1?units[0]:"");}}>
    <option value="">{x.choose}</option>{MEASUREMENT_CHOICES.map(c=><option key={c.code} value={c.code}>{c[lang]}</option>)}</select></label>
   <label>{x.unit}<select value={unit} disabled={!code} onChange={e=>setUnit(e.target.value)}>
    <option value="">{x.choose}</option>{unitsOf(code).map(u=><option key={u} value={u}>{u}</option>)}</select></label>
   {!stal&&<><label>{x.lower}<input value={lower} inputMode="decimal" maxLength={32} autoComplete="off" onChange={e=>setLower(e.target.value)}/></label>
    <label>{x.upper}<input value={upper} inputMode="decimal" maxLength={32} autoComplete="off" onChange={e=>setUpper(e.target.value)}/></label></>}
   {stal&&<><label>{x.maxAge}<input value={maxAge} inputMode="numeric" maxLength={10} autoComplete="off" onChange={e=>setMaxAge(e.target.value)}/></label>
    <label>{x.maxFuture}<input value={maxFuture} inputMode="numeric" maxLength={10} autoComplete="off" onChange={e=>setMaxFuture(e.target.value)}/></label></>}
   {kind==="CRITICAL"&&<><label>{x.ageFrom}<input value={ageFrom} inputMode="numeric" maxLength={4} autoComplete="off" onChange={e=>setAgeFrom(e.target.value)}/></label>
    <label>{x.ageTo}<input value={ageTo} inputMode="numeric" maxLength={4} autoComplete="off" onChange={e=>setAgeTo(e.target.value)}/></label></>}
   <label>{x.sourceRef}<input value={sourceRef} maxLength={300} autoComplete="off" onChange={e=>setSourceRef(e.target.value)}/></label>
   <label>{x.popNote}<input value={pop} maxLength={200} autoComplete="off" onChange={e=>setPop(e.target.value)}/></label>
   <button type="submit" className="button-primary" disabled={busy}><Send aria-hidden="true"/>{x.propose}</button>
  </form>
  </InFrontDialog>
 </section>;
}

type Alert={alertId:string;patientId:string;encounterId:string;observationId:string;kind:string;reason:string|null;direction:string|null;recipientId:string|null;route:string;raisedAt:string;handoff:string;handoffAt:string|null;escalatedAt:string|null;
 acknowledgedBy:string|null;acknowledgedAt:string|null;actionBy:string|null;actionAt:string|null;actionCode:string|null;actionNoteId:string|null;resolved:boolean;version:number};
const at={
 en:{title:"Measurement alerts",intro:"Critical values, and values that could not be interpreted. An item stays open until one person has acknowledged it and an action is documented. The person who recorded the value cannot acknowledge it.",
  more:"Show more",empty:"No alert is open. This says nothing about the condition of any patient.",CRITICAL:"Critical value",INTERPRETATION_UNAVAILABLE:"Interpretation unavailable",LOW:"below the reviewed limit",HIGH:"above the reviewed limit",
  patient:"Patient",encounter:"Encounter",observation:"Observation",raised:"Raised at",route:"For",RESPONSIBLE_CLINICIAN:"Responsible clinician",ON_DUTY_TEAM:"On-duty team (no clinician named, or escalated)",told:"Was anyone alerted?",
  ack:"Acknowledge",acked:"Acknowledged",notAcked:"Not acknowledged",act:"Document action",acted:"Action documented",notActed:"No action documented",action:"Action taken",choose:"Choose an action",note:"Clinical note reference",escalate:"Alert the on-duty team",
  PATIENT_ASSESSED:"Patient assessed",MEASUREMENT_REPEATED:"Measurement repeated",CARE_CHANGED:"Care changed",SENIOR_REVIEW_REQUESTED:"Senior review requested",MEASUREMENT_ENTERED_IN_ERROR:"Measurement entered in error",
  resolved:"Resolved: acknowledged, and an action is documented.",saved:"Saved. The item is still open.",unconfirmed:"The result is not confirmed. Use the same button again: it repeats the same request.",
  acknowledger_is_recorder:"The person who recorded the value cannot acknowledge it.",already_acknowledged:"Already acknowledged.",action_already_recorded:"An action is already documented.",alert_resolved:"Already resolved.",alert_not_critical:"Only a critical value can be sent to the on-duty team.",stale_version:"This alert has changed. The list is updated on its own.",stale:"The list could not be updated just now. It may be out of date."},
 fr:{title:"Alertes de mesure",intro:"Valeurs critiques, et valeurs qui n’ont pas pu être interprétées. Un élément reste ouvert jusqu’à ce qu’une personne en ait pris connaissance et qu’une action soit documentée. La personne qui a saisi la valeur ne peut pas en prendre connaissance.",
  more:"Afficher la suite",empty:"Aucune alerte ouverte. Cela ne dit rien de l’état d’un patient.",CRITICAL:"Valeur critique",INTERPRETATION_UNAVAILABLE:"Interprétation indisponible",LOW:"sous la limite validée",HIGH:"au-dessus de la limite validée",
  patient:"Patient",encounter:"Consultation",observation:"Observation",raised:"Émise le",route:"Pour",RESPONSIBLE_CLINICIAN:"Clinicien responsable",ON_DUTY_TEAM:"Équipe de garde (aucun clinicien désigné, ou escalade)",told:"Quelqu’un a-t-il été alerté ?",
  ack:"Prendre connaissance",acked:"Prise de connaissance",notAcked:"Pas encore prise en compte",act:"Documenter l’action",acted:"Action documentée",notActed:"Aucune action documentée",action:"Action effectuée",choose:"Choisir une action",note:"Référence de la note clinique",escalate:"Alerter l’équipe de garde",
  PATIENT_ASSESSED:"Patient évalué",MEASUREMENT_REPEATED:"Mesure répétée",CARE_CHANGED:"Prise en charge modifiée",SENIOR_REVIEW_REQUESTED:"Avis senior demandé",MEASUREMENT_ENTERED_IN_ERROR:"Mesure saisie par erreur",
  resolved:"Résolue : prise de connaissance faite et action documentée.",saved:"Enregistré. L’élément reste ouvert.",unconfirmed:"Le résultat n’est pas confirmé. Utilisez à nouveau le même bouton : il répète la même demande.",
  acknowledger_is_recorder:"La personne qui a saisi la valeur ne peut pas en prendre connaissance.",already_acknowledged:"Déjà prise en compte.",action_already_recorded:"Une action est déjà documentée.",alert_resolved:"Déjà résolue.",alert_not_critical:"Seule une valeur critique peut être envoyée à l’équipe de garde.",stale_version:"Cette alerte a changé. La liste se met à jour d’elle-même.",stale:"La liste n’a pas pu être mise à jour à l’instant. Elle peut être périmée."}
};
const ACTIONS=["PATIENT_ASSESSED","MEASUREMENT_REPEATED","CARE_CHANGED","SENIOR_REVIEW_REQUESTED","MEASUREMENT_ENTERED_IN_ERROR"] as const;
const REFUSED=["acknowledger_is_recorder","already_acknowledged","action_already_recorded","alert_resolved","alert_not_critical","stale_version"] as const;
/** Open critical values: take over, record what was done, escalate. Without a clear answer the screen says "not confirmed", never "done". */
export function AlertWorklist(){
 const [lang,setLang]=useShellLanguage(),x=t[lang],y=at[lang];
 const own=useHospitalWords("observationAnswers");   // the hospital's own answers after the standard ones
 const [items,setItems]=useState<Alert[]>([]),[cursor,setCursor]=useState<string|null>(null),[phase,setPhase]=useState<Phase>("idle"),[msg,setMsg]=useState("");
 const [act,setAct]=useState<Record<string,string>>({}),[note,setNote]=useState<Record<string,string>>({});
 const whoA=usePatientIdentities(items.map(i=>i.patientId));
 // One command id per item, verb and version: an unconfirmed request is repeated, never doubled.
 const [commands]=useState(()=>new Map<string,string>());
 const {ask,dialog}=useConfirmDialog(lang);useFacilityProfile();
 const [paged,setPaged]=useState(false),[stale,setStale]=useState(false);
 /** A quiet read is the background refresh: the rows stay on screen, and a failed one is said, never shown as an empty list. */
 const load=useCallback(async(after:string|null,quiet=false)=>{
  if(!quiet){setPhase("loading");setMsg("");}
  try{
   const r=await fetch("/api/clinical/observation-governance/alerts"+(after?"?afterId="+after:""),{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){if(quiet&&r.status!==401&&r.status!==403){setStale(true);return;}setItems([]);setCursor(null);setPhase(phaseFor(r.status));return;}
   const j=await r.json();
   if(!Array.isArray(j.items))throw new Error("shape");
   setItems(p=>after?[...p,...j.items]:j.items);setCursor(typeof j.nextCursor==="string"?j.nextCursor:null);setPaged(Boolean(after));setStale(false);if(!quiet)setPhase("ready");
  }catch{if(quiet){setStale(true);return;}setItems([]);setCursor(null);setPhase("unavailable");}
 },[]);
 useEffect(()=>{void load(null);},[load]);
 useAutoRefresh(()=>load(null,true),phase==="ready"&&!paged);
 const sure=(label:string,a:Alert)=>ask({title:label,message:label+" "+x.confirmFor+" "+patientLabel(whoA[a.patientId],lang)+(lang==="fr"?" ?":"?"),confirmLabel:x.yes,tone:"primary"});
 const change=useCallback(async(a:Alert,verb:"acknowledge"|"action"|"escalate")=>{
  const actionCode=act[a.alertId]??"",noteId=(note[a.alertId]??"").trim().toLowerCase();
  if(verb==="action"&&(!actionCode||(noteId!==""&&!uuid.test(noteId)))){setPhase("invalid");return;}
  const key=[a.alertId,verb,a.version,actionCode,noteId].join("|"),commandId=commands.get(key)??uuidV4();commands.set(key,commandId);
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
  <ReadState phase={phase} lang={lang} retry={()=>{void load(null);}}/>
  {phase==="ready"&&items.length===0&&!msg&&<StateMessage kind="empty" message={y.empty} lang={lang}/>}
  {stale&&<p role="status" className="text-helper">{y.stale}</p>}
  <div role="status" aria-live="polite" data-clinical-status={phase}>{SHOWN.includes(phase)?"":x[phase as Shown]}{msg&&<span> {msg}</span>}</div>
  {items.length>0&&<ul className="syn-m06-list">{items.map(a=><li key={a.alertId} data-alert-kind={a.kind}>
   <h3>{a.kind==="CRITICAL"?y.CRITICAL+(a.direction==="LOW"?" ("+y.LOW+")":a.direction==="HIGH"?" ("+y.HIGH+")":""):y.INTERPRETATION_UNAVAILABLE}</h3>
   <dl><dt>{y.patient}</dt><dd>{patientLabel(whoA[a.patientId],lang)}</dd><dt>{y.raised}</dt><dd><time dateTime={a.raisedAt}>{when(a.raisedAt)}</time></dd>
    {a.reason&&<><dt>{x.reason}</dt><dd>{a.reason}</dd></>}<dt>{y.route}</dt><dd>{a.route==="ON_DUTY_TEAM"?y.ON_DUTY_TEAM:y.RESPONSIBLE_CLINICIAN}{a.recipientId&&!uuid.test(a.recipientId)?" "+a.recipientId:""}</dd><dt>{y.told}</dt><dd>{handoffText(a.handoff,lang)}</dd>
    <dt>{y.acked}</dt><dd>{a.acknowledgedBy?human(a.acknowledgedBy)+" "+when(a.acknowledgedAt):y.notAcked}</dd><dt>{y.acted}</dt><dd>{a.actionBy?(y[a.actionCode as (typeof ACTIONS)[number]]??hospitalLabel(own,a.actionCode,lang==="fr")??a.actionCode)+", "+human(a.actionBy)+" "+when(a.actionAt):y.notActed}</dd></dl>
   {!a.actionBy&&<><label>{y.action}<select value={act[a.alertId]??""} disabled={busy} onChange={e=>setAct(p=>({...p,[a.alertId]:e.target.value}))}><option value="">{y.choose}</option>{ACTIONS.map(c=><option key={c} value={c}>{y[c]}</option>)}{own.map(o=><option key={o.code} value={o.code}>{lang==="fr"?o.fr:o.en}</option>)}</select></label>
    <label>{y.note} {lang==="fr"?"(facultatif)":"(optional)"}<input value={note[a.alertId]??""} maxLength={36} autoComplete="off" disabled={busy} onChange={e=>setNote(p=>({...p,[a.alertId]:e.target.value}))}/></label></>}
   <div className="syn-m06-actions">
    {!a.acknowledgedBy&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void change(a,"acknowledge");}}><Check aria-hidden="true"/>{y.ack}</button>}
    {!a.actionBy&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void sure(y.act,a).then(ok=>{if(ok)void change(a,"action");});}}><ClipboardCheck aria-hidden="true"/>{y.act}</button>}
    {a.kind==="CRITICAL"&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void sure(y.escalate,a).then(ok=>{if(ok)void change(a,"escalate");});}}><TriangleAlert aria-hidden="true"/>{y.escalate}</button>}
   </div></li>)}</ul>}
  {cursor&&<button type="button" className="button button-secondary" disabled={busy} onClick={()=>{void load(cursor);}}><ChevronDown aria-hidden="true"/>{y.more}</button>}
  {dialog}
 </section>;
}

const st={
 en:{title:"Alert and scan settings of this facility",intro:"Operational settings only. A saved change applies at once. Second-person rules and clinical limits are not set here.",save:"Save settings",saved:"Saved. The new settings apply now.",
  onDutyRole:"On-duty team (notification role)",alertTemplate:"Notification message template",reminderMinutes:"Minutes before an open alert is sent again (1 to 240)",retryMaxSeconds:"Longest wait between delivery attempts, in seconds (10 to 900)",
  scanMaxAgeSeconds:"Maximum age of a bedside scan, in seconds (10 to 900, empty: the hospital default)",defaults:"Nobody has saved a setting yet. The default values are shown.",changed:"Last change",stale_version:"Somebody else changed the settings. They have been read again."},
 fr:{title:"Paramètres d’alerte et de scan de cet établissement",intro:"Paramètres d’exploitation uniquement. Une modification enregistrée s’applique immédiatement. Les règles de seconde personne et les limites cliniques ne se règlent pas ici.",save:"Enregistrer les paramètres",saved:"Enregistré. Les nouveaux paramètres s’appliquent dès maintenant.",
  onDutyRole:"Équipe de garde (rôle de notification)",alertTemplate:"Modèle de message de notification",reminderMinutes:"Minutes avant qu’une alerte ouverte soit renvoyée (1 à 240)",retryMaxSeconds:"Attente maximale entre deux tentatives d’envoi, en secondes (10 à 900)",
  scanMaxAgeSeconds:"Âge maximal d’un scan au chevet, en secondes (10 à 900, vide : valeur par défaut de l’hôpital)",defaults:"Personne n’a encore enregistré de paramètre. Les valeurs par défaut sont affichées.",changed:"Dernière modification",stale_version:"Une autre personne a modifié les paramètres. Ils ont été relus."}
};
const SETTINGS=["onDutyRole","alertTemplate","reminderMinutes","retryMaxSeconds","scanMaxAgeSeconds"] as const;
type Settings={version:number;onDutyRole:string;alertTemplate:string;reminderMinutes:number;retryMaxSeconds:number;scanMaxAgeSeconds:number|null;changedBy:string|null;changedAt:string|null};
/** The hospital's alert settings: who is on duty for alerts, reminder time and age limit of a scan. A save carries the version that was read. */
export function FacilityAlertSettings(){
 const [lang,setLang]=useShellLanguage(),x=t[lang],y=st[lang];
 const [current,setCurrent]=useState<Settings|null>(null),[draft,setDraft]=useState<Record<string,string>>({}),[phase,setPhase]=useState<Phase>("idle"),[msg,setMsg]=useState("");
 const [commands]=useState(()=>new Map<string,string>());
 const show=(s:Settings)=>{setCurrent(s);setDraft(Object.fromEntries(SETTINGS.map(k=>[k,s[k]===null?"":String(s[k])])));setPhase("ready");};
 const load=useCallback(async()=>{
  setPhase("loading");setMsg("");
  try{
   const r=await fetch("/api/clinical/observation-governance/settings",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(r.status!==200){setCurrent(null);setPhase(phaseFor(r.status));return;}
   const s=(await r.json()).settings as Settings;setCurrent(s);setDraft(Object.fromEntries(SETTINGS.map(k=>[k,s[k]===null?"":String(s[k])])));setPhase("ready");
  }catch{setCurrent(null);setPhase("unavailable");}
 },[]);
 useEffect(()=>{void load();},[load]);useFacilityProfile();
 const save=async()=>{
  if(!current)return;
  const n=(k:string)=>/^[0-9]{1,3}$/.test((draft[k]??"").trim())?Number(draft[k]):null,key=JSON.stringify([current.version,draft]),commandId=commands.get(key)??uuidV4();
  if(n("reminderMinutes")===null||n("retryMaxSeconds")===null||((draft.scanMaxAgeSeconds??"").trim()!==""&&n("scanMaxAgeSeconds")===null)){setPhase("invalid");return;}
  commands.set(key,commandId);setPhase("saving");setMsg("");
  try{
   const r=await post("/api/clinical/observation-governance/settings",{commandId,version:current.version,onDutyRole:(draft.onDutyRole??"").trim(),alertTemplate:(draft.alertTemplate??"").trim(),reminderMinutes:n("reminderMinutes"),retryMaxSeconds:n("retryMaxSeconds"),
    ...(n("scanMaxAgeSeconds")===null?{}:{scanMaxAgeSeconds:n("scanMaxAgeSeconds")})});
   if(r.status===400){setPhase("invalid");return;}
   if(r.status===409){await load();setMsg(y.stale_version);return;}
   if(r.status!==200){setPhase(phaseFor(r.status));return;}
   show((await r.json()).settings);setMsg(y.saved);
  }catch{setPhase("unavailable");}
 };
 const busy=phase==="loading"||phase==="saving";
 return <section className="syn-m06" lang={lang} aria-labelledby="m06-s-h" data-m06-panel="settings">
  <header><h2 id="m06-s-h">{y.title}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note">{y.intro}</p>
  <ReadState phase={phase} lang={lang} retry={()=>{void load();}}/>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{SHOWN.includes(phase)?"":x[phase as Shown]}{msg&&<span> {msg}</span>}</div>
  {current&&<form noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <p>{current.version===0?y.defaults:y.changed+(lang==="fr"?" : ":": ")+when(current.changedAt)}</p>
   {SETTINGS.map(k=><label key={k}>{y[k]}<input value={draft[k]??""} maxLength={64} autoComplete="off" disabled={busy} inputMode={k==="onDutyRole"||k==="alertTemplate"?"text":"numeric"} onChange={e=>setDraft(p=>({...p,[k]:e.target.value}))}/></label>)}
   <button type="submit" className="button" disabled={busy}><Save aria-hidden="true"/>{y.save}</button>
  </form>}
 </section>;
}

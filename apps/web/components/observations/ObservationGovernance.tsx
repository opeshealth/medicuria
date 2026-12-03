"use client";
import {OutsideShell} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useState} from "react";
import "./observation-governance.css";
import {csrfHeader} from "../../lib/clinical-bff";
import {observationReason} from "../../lib/observations/source-reasons.mjs";

/** M06 reviewed-policy governance and quarantine panels. Every number is typed by a clinician; none is defaulted here.
 * The backend enforces capability and maker-checker (a different person decides). Denied roles see a neutral denied state. */
type Phase="idle"|"loading"|"ready"|"saving"|"login"|"denied"|"conflict"|"refused"|"unavailable"|"invalid";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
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
  <header><h2 id="m06-q-h">{x.qTitle}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}>{x.lang}</button></OutsideShell></header>
  <p role="note">{x.qIntro}</p>
  <div className="syn-m06-actions"><button type="button" disabled={busy} onClick={()=>{void load(null);}}>{x.refresh}</button></div>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"&&items.length===0?x.empty:x[phase]}{msg&&<span> {msg}</span>}</div>
  {items.length>0&&<ul className="syn-m06-list">{items.map(i=><li key={i.quarantineId}>
   <dl><dt>{x.patient}</dt><dd>{i.patientId}</dd><dt>{x.operation}</dt><dd>{i.operation}</dd><dt>{x.code}</dt><dd>{i.code}</dd><dt>{x.unit}</dt><dd>{i.unit}</dd>
    <dt>{x.reason}</dt><dd>{i.reason}</dd><dt>{x.at}</dt><dd><time dateTime={i.at}>{i.at}</time></dd></dl>
   <label>{x.resolutionCode}<input value={codes[i.quarantineId]??""} maxLength={64} autoComplete="off" onChange={e=>setCodes(c=>({...c,[i.quarantineId]:e.target.value.toUpperCase()}))}/></label>
   <div className="syn-m06-actions">
    <button type="button" disabled={busy} onClick={()=>{void resolve(i.quarantineId,true);}}>{x.release}</button>
    <button type="button" disabled={busy} onClick={()=>{void resolve(i.quarantineId,false);}}>{x.discard}</button>
   </div></li>)}</ul>}
  {cursor&&<button type="button" disabled={busy} onClick={()=>{void load(cursor);}}>{x.more}</button>}
  <h3>{x.relTitle}</h3>
  <p role="note">{x.relIntro}</p>
  <div className="syn-m06-actions"><button type="button" disabled={busy} onClick={()=>{void loadReleased();}}>{x.loadReleased}</button></div>
  {rel!==null&&rel.length===0&&<p>{x.emptyRel}</p>}
  {rel!==null&&rel.length>0&&<ul className="syn-m06-list">{rel.map(i=><li key={i.quarantineId}>
   <dl><dt>{x.patient}</dt><dd>{i.patientId}</dd><dt>{x.enc}</dt><dd>{i.encounterId??"—"}</dd><dt>{x.operation}</dt><dd>{i.operation}</dd><dt>{x.code}</dt><dd>{i.code}</dd><dt>{x.unit}</dt><dd>{i.unit}</dd>
    <dt>{x.reason}</dt><dd>{i.reason}</dd><dt>{x.at}</dt><dd><time dateTime={i.at}>{i.at}</time></dd></dl>
   <div className="syn-m06-actions"><button type="button" disabled={busy||!i.encounterId} onClick={()=>{void reenter(i);}}>{x.reenter}</button></div></li>)}</ul>}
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
  <header><h2 id="m06-p-h">{x.pTitle}</h2><OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}>{x.lang}</button></OutsideShell></header>
  <p role="note">{x.pIntro}</p>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{phase==="ready"?x.ready:x[phase]}{msg&&<span> {msg}</span>}</div>
  <form noValidate onSubmit={e=>{e.preventDefault();void history(lookup.trim());}}>
   <label>{x.lookup}<input value={lookup} maxLength={128} autoComplete="off" onChange={e=>setLookup(e.target.value)}/></label>
   <button type="submit" disabled={busy}>{x.history}</button>
  </form>
  {rows.length>0&&<div className="syn-m06-scroll"><table><caption>{lookup}</caption><thead><tr><th scope="col">{x.version}</th><th scope="col">{x.kind}</th><th scope="col">{x.unit}</th>
   <th scope="col">{x.lower}</th><th scope="col">{x.upper}</th><th scope="col">{x.maxAge}</th><th scope="col">{x.maxFuture}</th><th scope="col">{x.sourceRef}</th><th scope="col">{x.status}</th><th scope="col">{x.note}</th></tr></thead>
   <tbody>{rows.map(p=><tr key={p.policyId}><td>{p.version}</td><td>{p.kind}</td><td>{p.unit}</td><td>{p.lower??"—"}</td><td>{p.upper??"—"}</td><td>{p.maxAgeSeconds??"—"}</td><td>{p.maxFutureSkewSeconds??"—"}</td>
    <td>{p.sourceRef}</td><td>{p.status}</td><td>{(p.status==="PROPOSED"||p.status==="ACTIVE")&&<>
     <input aria-label={x.note} value={notes[p.policyId]??""} maxLength={512} onChange={e=>setNotes(n=>({...n,[p.policyId]:e.target.value}))}/>
     {p.status==="PROPOSED"&&<><button type="button" disabled={busy} onClick={()=>{void decide(p.policyId,"activate");}}>{x.activate}</button>
      <button type="button" disabled={busy} onClick={()=>{void decide(p.policyId,"reject");}}>{x.rejectP}</button></>}
     {p.status==="ACTIVE"&&<button type="button" disabled={busy} onClick={()=>{void decide(p.policyId,"retire");}}>{x.retire}</button>}</>}</td></tr>)}</tbody></table></div>}
  <form noValidate onSubmit={e=>{e.preventDefault();void propose();}} aria-label={x.propose}>
   <label>{x.kind}<select value={kind} onChange={e=>setKind(e.target.value as (typeof KINDS)[number])}>{KINDS.map(k=><option key={k} value={k}>{k}</option>)}</select></label>
   <label>{x.code}<input value={code} maxLength={128} autoComplete="off" onChange={e=>setCode(e.target.value)}/></label>
   <label>{x.unit}<input value={unit} maxLength={64} autoComplete="off" onChange={e=>setUnit(e.target.value)}/></label>
   {!stal&&<><label>{x.lower}<input value={lower} inputMode="decimal" maxLength={32} autoComplete="off" onChange={e=>setLower(e.target.value)}/></label>
    <label>{x.upper}<input value={upper} inputMode="decimal" maxLength={32} autoComplete="off" onChange={e=>setUpper(e.target.value)}/></label></>}
   {stal&&<><label>{x.maxAge}<input value={maxAge} inputMode="numeric" maxLength={10} autoComplete="off" onChange={e=>setMaxAge(e.target.value)}/></label>
    <label>{x.maxFuture}<input value={maxFuture} inputMode="numeric" maxLength={10} autoComplete="off" onChange={e=>setMaxFuture(e.target.value)}/></label></>}
   <label>{x.sourceRef}<input value={sourceRef} maxLength={300} autoComplete="off" onChange={e=>setSourceRef(e.target.value)}/></label>
   <label>{x.popNote}<input value={pop} maxLength={200} autoComplete="off" onChange={e=>setPop(e.target.value)}/></label>
   <button type="submit" disabled={busy}>{x.propose}</button>
  </form>
 </section>;
}

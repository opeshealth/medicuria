"use client";
/** The five allergy safety rules (m07.safetyConfig) as ordinary fields. One person proposes, a different person reads the same words and approves; the service refuses the
 * author. Nothing clinical is suggested: only the two technical lists that come with Medicuria stand ready. */
import {Check,Plus,Send,Trash2} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {CHECKS,FEED_TICKS,INPUT_NAMES,evidenceOf,safetyForm,safetyPayload,say,type SafetyForm,type SafetyInput,type SafetyKind} from "../../../../lib/facility-configuration/patient-forms";
import {CheckField,Field,FormActions,FormError,FormSection} from "../../../dashboards/kit";
import {words} from "../parts";
import type {Locale} from "../../text";
import {Reading,Ticks,formStyles as styles,refusedWords,useSend,type Answer,type FormProps} from "./patient-parts";

type Version={kind:SafetyKind;version:number;status:string;payload?:Record<string,unknown>;evidenceRef:string;proposedByMe:boolean};
const BASE="/api/allergies/config/";
const RULES:[SafetyKind,[string,string],[string,string]][]=[
 ["SAFETY_INPUT_REGISTRY",["What must be known before a medicine","Ce qui doit être connu avant un médicament"],["A medicine waits until each of these is known for the patient.","Un médicament attend que chacune de ces informations soit connue pour le patient."]],
 ["SAFETY_FRESHNESS_RULES",["How old this information may be","Ancienneté permise de ces informations"],["Older than this, the information must be checked again.","Au-delà, l’information doit être vérifiée à nouveau."]],
 ["M07_TERMINOLOGY_BINDINGS",["Lists of allergy names that are accepted","Listes de noms d’allergies acceptées"],["Name every list the hospital uses. While the hospital has no list of its own, every list published in Medicuria is accepted.","Nommez chaque liste utilisée. Tant que l’hôpital n’a pas la sienne, toute liste publiée dans Medicuria est acceptée."]],
 ["M07_FEED_POLICY",["Allergies the kitchen and dietetics receive","Allergies transmises à la cuisine et à la diététique"],["Which allergies are sent to nutrition.","Quelles allergies sont transmises à la nutrition."]],
 ["M07_FEED_CODE_MAP",["Allergy names as nutrition knows them","Noms des allergies pour la nutrition"],["Each allergy code and the code the kitchen uses for it.","Chaque code d’allergie et le code utilisé par la cuisine."]]];
/** One call to the allergy service; no answer is told apart from a refusal. */
async function call(path:string,body?:unknown,command?:string):Promise<Answer&{data?:unknown}>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {ok:false,status:0,error:"offline"};
 try{
  const r=await fetch(BASE+path,{method:body?"POST":"GET",credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json",...(body?{"Content-Type":"application/json","Idempotency-Key":command!,...csrfHeader()}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {ok:r.ok,status:r.status,data:await r.json().catch(()=>null)};
 }catch{return {ok:false,status:0};}
}
const minutesOf=(seconds:number,locale:Locale)=>seconds%3600===0?seconds/3600+" h":Math.round(seconds/60)+" min";
/** The content of a rule as sentences, so that the person who approves reads what the author chose. */
function told(kind:SafetyKind,payload:Record<string,unknown>,locale:Locale):string[]{
 const tr=words(locale),f=safetyForm({[kind]:payload});
 if(kind==="SAFETY_INPUT_REGISTRY")return f.inputs.map(i=>nameOf(i,locale)+": "+i.affectsDecisions.map(d=>{const c=CHECKS.find(([k])=>k===d);return c?say(c[1],locale):d;}).join(", ")+(i.freshnessRuleRef?" · "+tr("age limit","limite d’ancienneté")+" "+i.freshnessRuleRef:""));
 if(kind==="SAFETY_FRESHNESS_RULES")return (payload.rules as {ruleRef:string;maxAgeSeconds:number}[]).map(r=>r.ruleRef+": "+minutesOf(r.maxAgeSeconds,locale));
 if(kind==="M07_TERMINOLOGY_BINDINGS")return [...f.substance.split("\n").map(x=>tr("Allergy names","Noms d’allergies")+": "+x),...f.manifestation.split("\n").filter(Boolean).map(x=>tr("Reactions","Réactions")+": "+x),f.uncoded?tr("An allergy may be written in words","Une allergie peut être écrite en mots"):tr("An allergy must come from a list","Une allergie doit venir d’une liste")];
 if(kind==="M07_FEED_POLICY")return (Object.keys(FEED_TICKS) as (keyof typeof FEED_TICKS)[]).map(k=>say(FEED_TICKS[k].name,locale)+": "+FEED_TICKS[k].options.filter(([c])=>f[k].includes(c)).map(([,n])=>say(n,locale)).join(", "));
 return f.mappings.map(m=>m.system+" "+m.code+" → "+m.feedCode);
}
const nameOf=(i:SafetyInput,locale:Locale)=>INPUT_NAMES[i.inputId]?say(INPUT_NAMES[i.inputId],locale):i.inputId;

export function AllergySafety({locale,onSaved}:FormProps){
 const tr=words(locale);
 const [versions,setVersions]=useState<Version[]|"loading"|"denied"|"failed">("loading");
 const [kind,setKind]=useState<SafetyKind>("SAFETY_INPUT_REGISTRY"),[form,setForm]=useState<SafetyForm>(()=>safetyForm({}));
 const [paper,setPaper]=useState(""),[error,setError]=useState(""),[done,setDone]=useState("");
 const {busy,send}=useSend();
 const load=useCallback(async()=>{
  const r=await call("versions"),items=(r.data as {items?:Version[]}|null)?.items;
  if(!r.ok||!Array.isArray(items)){setVersions(r.status===401||r.status===403?"denied":"failed");return;}
  // The content is given only to the people who propose or approve; without it the form would start from the standard list over the hospital's own.
  if(items.some(v=>v.status==="ACTIVE"&&!v.payload)){setVersions("denied");return;}
  setVersions(items);setForm(safetyForm(Object.fromEntries(items.filter(v=>v.status==="ACTIVE").map(v=>[v.kind,v.payload!]))));
 },[]);
 useEffect(()=>{void load();},[load]);
 if(typeof versions==="string")return <Reading state={versions} locale={locale} retry={()=>void load()}/>;
 const set=(patch:Partial<SafetyForm>)=>setForm(f=>({...f,...patch}));
 const [,title,note]=RULES.find(([k])=>k===kind)!,inForce=versions.find(v=>v.kind===kind&&v.status==="ACTIVE");
 const waiting=versions.filter(v=>v.status==="DRAFT");
 const limits=(versions.find(v=>v.kind==="SAFETY_FRESHNESS_RULES"&&v.status==="ACTIVE")?.payload?.rules??[]) as {ruleRef:string;maxAgeSeconds:number}[];
 const propose=async()=>{
  setError("");setDone("");
  const payload=safetyPayload(kind,form),evidenceRef=evidenceOf(paper);
  if(!payload){setError(tr("Something is missing or not right in this rule. Check every field.","Il manque quelque chose dans cette règle, ou une valeur n’est pas juste. Vérifiez chaque champ."));return;}
  if(!evidenceRef){setError(tr("Name the hospital document that decides this, in at least 6 letters.","Nommez le document de l’hôpital qui en décide, en 6 lettres au moins."));return;}
  const r=await send(JSON.stringify([kind,payload,evidenceRef]),command=>call(kind,{commandId:command,evidenceRef,payload},command));
  if(r.ok){setPaper("");setDone(tr("Sent. A different person approves it before it applies.","Envoyée. Une autre personne l’approuve avant qu’elle s’applique."));await load();onSaved(true);return;}
  setError(refusedWords(r,locale));
 };
 const approve=async(v:Version)=>{
  setError("");setDone("");
  const r=await send("approve"+v.kind+v.version,command=>call(v.kind+"/"+v.version+"/approve",{commandId:command},command));
  if(r.ok)setDone(tr("Approved. The rule is in force.","Approuvée. La règle est en vigueur."));else setError(refusedWords(r,locale));
  await load();
 };
 const input=(id:string,patch:Partial<SafetyInput>)=>set({inputs:form.inputs.map(i=>i.inputId===id?{...i,...patch}:i)});
 const removeButton=(name:string,onClick:()=>void)=><button type="button" className="button-secondary" aria-label={tr("Remove","Retirer")+": "+name} onClick={onClick}><Trash2 aria-hidden="true"/>{tr("Remove","Retirer")}</button>;
 const addButton=(onClick:()=>void)=><div className={styles.row}><button type="button" className="button-secondary" onClick={onClick}><Plus aria-hidden="true"/>{tr("Add an entry","Ajouter une entrée")}</button></div>;
 return <div className="form-stack">
  {waiting.map(v=><section key={v.kind+v.version} className={styles.waiting} aria-label={tr("Waiting for a second person","En attente d’une seconde personne")}>
   <h3>{tr("Waiting for a second person","En attente d’une seconde personne")}: {say(RULES.find(([k])=>k===v.kind)![1],locale)}</h3>
   {v.payload&&<ul className={styles.pairs}>{told(v.kind,v.payload,locale).map((line,i)=><li key={i}>{line}</li>)}</ul>}
   <p>{tr("Hospital document","Document de l’hôpital")}: {v.evidenceRef}</p>
   {v.proposedByMe?<p>{tr("You proposed this: a different person approves it.","Vous avez proposé cette règle : une autre personne l’approuve.")}</p>:<div className={styles.row}><button type="button" className="button-primary" disabled={busy||!v.payload} onClick={()=>void approve(v)}><Check aria-hidden="true"/>{tr("Approve","Approuver")}</button></div>}
  </section>)}
  <p role="status" aria-live="polite">{done}</p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void propose();}}>
   <Field lang={locale} label={tr("Rule","Règle")} required hint={say(note,locale)}><select value={kind} onChange={e=>{setKind(e.target.value as SafetyKind);setError("");}}>{RULES.map(([k,name])=><option key={k} value={k}>{say(name,locale)}</option>)}</select></Field>
   <FormSection legend={say(title,locale)} note={inForce?undefined:tr("The hospital has no rule of its own in force yet.","L’hôpital n’a pas encore sa propre règle en vigueur.")}>
    {kind==="SAFETY_INPUT_REGISTRY"&&form.inputs.map(i=><div key={i.inputId}>
     <Ticks legend={nameOf(i,locale)} locale={locale} options={CHECKS} chosen={i.affectsDecisions} onChange={next=>input(i.inputId,{affectsDecisions:[...next,...i.affectsDecisions.filter(d=>!CHECKS.some(([k])=>k===d))]})}/>
     {(limits.length>0||i.freshnessRuleRef)&&<Field lang={locale} label={tr("Age limit","Limite d’ancienneté")+": "+nameOf(i,locale)}><select value={i.freshnessRuleRef??""} onChange={e=>input(i.inputId,{freshnessRuleRef:e.target.value||null})}><option value="">{tr("No limit","Sans limite")}</option>
      {i.freshnessRuleRef&&!limits.some(l=>l.ruleRef===i.freshnessRuleRef)&&<option value={i.freshnessRuleRef}>{i.freshnessRuleRef}</option>}{limits.map(l=><option key={l.ruleRef} value={l.ruleRef}>{l.ruleRef} · {minutesOf(l.maxAgeSeconds,locale)}</option>)}</select></Field>}</div>)}
    {kind==="SAFETY_FRESHNESS_RULES"&&<><ol className={styles.list}>{form.rules.map((r,i)=>{const edit=(patch:Partial<typeof r>)=>set({rules:form.rules.map((x,n)=>n===i?{...x,...patch}:x)});return <li key={i} className={styles.entry}>
      <Field lang={locale} label={tr("Name of the limit","Nom de la limite")} required><input maxLength={40} autoComplete="off" readOnly={!!r.ruleRef} value={r.name} onChange={e=>edit({name:e.target.value})}/></Field>
      <Field lang={locale} label={tr("Valid for (minutes)","Valable pendant (minutes)")} required><input inputMode="numeric" maxLength={6} autoComplete="off" value={r.minutes} onChange={e=>edit({minutes:e.target.value})}/></Field>
      {removeButton(r.name||String(i+1),()=>set({rules:form.rules.filter((_,n)=>n!==i)}))}</li>;})}</ol>{addButton(()=>set({rules:[...form.rules,{ruleRef:"",name:"",minutes:""}]}))}</>}
    {kind==="M07_TERMINOLOGY_BINDINGS"&&<>
     <Field lang={locale} label={tr("Lists of allergy names, one address on each line","Listes de noms d’allergies, une adresse par ligne")} required wide><textarea rows={4} spellCheck={false} value={form.substance} onChange={e=>set({substance:e.target.value})}/></Field>
     <Field lang={locale} label={tr("Lists of reactions, one address on each line","Listes de réactions, une adresse par ligne")} wide><textarea rows={3} spellCheck={false} value={form.manifestation} onChange={e=>set({manifestation:e.target.value})}/></Field>
     <CheckField lang={locale} label={tr("An allergy that is on no list may be written in words","Une allergie absente des listes peut être écrite en mots")} checked={form.uncoded} onChange={uncoded=>set({uncoded})}/></>}
    {kind==="M07_FEED_POLICY"&&(Object.keys(FEED_TICKS) as (keyof typeof FEED_TICKS)[]).map(k=><Ticks key={k} legend={say(FEED_TICKS[k].name,locale)} options={FEED_TICKS[k].options} chosen={form[k]} onChange={next=>setForm(f=>({...f,[k]:next}))} locale={locale}/>)}
    {kind==="M07_FEED_CODE_MAP"&&<><ol className={styles.list}>{form.mappings.map((m,i)=>{const edit=(patch:Partial<typeof m>)=>set({mappings:form.mappings.map((x,n)=>n===i?{...x,...patch}:x)});return <li key={i} className={styles.entry} data-wide="">
      <Field lang={locale} label={tr("List of allergy names (address)","Liste de noms d’allergies (adresse)")} required><input maxLength={200} spellCheck={false} autoComplete="off" value={m.system} onChange={e=>edit({system:e.target.value})}/></Field>
      <Field lang={locale} label={tr("Allergy code","Code de l’allergie")} required><input maxLength={64} spellCheck={false} autoComplete="off" value={m.code} onChange={e=>edit({code:e.target.value})}/></Field>
      <Field lang={locale} label={tr("Kitchen code","Code de la cuisine")} required><input maxLength={40} spellCheck={false} autoComplete="off" value={m.feedCode} onChange={e=>edit({feedCode:e.target.value})}/></Field>
      {removeButton(m.code||String(i+1),()=>set({mappings:form.mappings.filter((_,n)=>n!==i)}))}</li>;})}</ol>{addButton(()=>set({mappings:[...form.mappings,{system:form.mappings.at(-1)?.system??"",code:"",feedCode:""}]}))}</>}
   </FormSection>
   <Field lang={locale} label={tr("Hospital document that decides this","Document de l’hôpital qui en décide")} required hint={tr("For example: Pharmacy procedure 12-2026","Par exemple : Procédure pharmacie 12-2026")}><input maxLength={128} autoComplete="off" value={paper} onChange={e=>setPaper(e.target.value)}/></Field>
   <FormError message={error||null}/>
   <FormActions primary={tr("Send for approval","Envoyer pour approbation")} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
 </div>;
}

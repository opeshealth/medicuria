"use client";
/** Prescribing: how long a release request stays valid, the rule package in use, and the interactions the hospital screens for. Each is a version that a
 * second person approves. Clinical content is the hospital's own; none is suggested. */
import {Plus,Send,Trash2} from "lucide-react";
import {useCallback,useEffect,useMemo,useState} from "react";
import {INTERACTION_ACTIONS,INTERACTION_LIST_LIMIT,PAIR_CHANGES,SAFETY_INPUTS,SEVERITIES,codeOf,medicationProposal,pairChanges,waitingPairs,weakerPairs,type InteractionPair,type Row} from "../../../../lib/facility-configuration/medicine-settings";
import {stateLabel} from "../../../../lib/clinical/server-message";
import {Field,FormActions,FormError,FormSection} from "../../../dashboards/kit";
import {FormularyPicker} from "../../../medication/FormularyPicker";
import {Chips,words} from "../parts";
import type {Locale} from "../../text";
import {Entries,Outcome,SourceField,Ticks,Unread,Versions,Warn,formStyles,useRead,useSend,useSure,type FormProps} from "./governed";

const API="/api/medication/proxy/";
type Kind="M08_RELEASE_POLICY"|"M08_RULE_PACKAGE"|"M08_INTERACTION_CONTENT";
type Stored={kind:string;version:number;status:string;evidenceRef:string;proposedBy:string;proposedByMe?:boolean;ownProposalAllowed?:boolean;payload?:Row};
type List={status:string;pairs:InteractionPair[];overrideReasonCodes:string[]};
const SUBJECT:Record<Kind,string>={M08_RELEASE_POLICY:"policy",M08_RULE_PACKAGE:"rules",M08_INTERACTION_CONTENT:"interactions"};
const strings=(v:unknown)=>Array.isArray(v)?v.map(String):[];
const packageKey=(p?:Row)=>String((p?.rules as {m30PackageKey?:string}[]|undefined)?.[0]?.m30PackageKey??"");

export function PrescribingRules({locale,onSaved}:FormProps){
 const tr=words(locale),{answer,load}=useRead<{items:Stored[]}>(API+"configList"),[kind,setKind]=useState<Kind>("M08_RELEASE_POLICY");
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const items=answer.data.items.filter(x=>x.kind===kind),active=items.find(x=>x.status==="ACTIVE"),changed=()=>{void load();onSaved();};
 return <div className={formStyles.stack}>
  <Chips label={tr("What to change","À modifier")} value={kind} onChange={setKind} choices={[{id:"M08_RELEASE_POLICY",name:tr("Release request","Demande de délivrance")},{id:"M08_RULE_PACKAGE",name:tr("Prescribing rules","Règles de prescription")},{id:"M08_INTERACTION_CONTENT",name:tr("Interactions","Interactions")}]}/>
  {kind==="M08_INTERACTION_CONTENT"?<Interactions key={active?.version??0} locale={locale} changed={changed} waiting={items.some(x=>x.status==="DRAFT")}/>
   :active&&!active.payload?<p className={formStyles.note}>{tr("Your job may not change this. A pharmacist proposes it and the head pharmacist approves.","Votre poste ne permet pas de modifier ceci. Un pharmacien le propose et le pharmacien responsable l’approuve.")}</p>
   :<RuleForm key={kind+(active?.version??0)} kind={kind} active={active?.payload} locale={locale} changed={changed}/>}
  {kind==="M08_INTERACTION_CONTENT"&&items.some(x=>x.status==="DRAFT")?<ListDecisions items={items} locale={locale} changed={changed}/>:<Decisions kind={kind} items={items} locale={locale} changed={changed}/>}
 </div>;
}
/** The content of a version in words. The list of interactions is long: its own page shows the pairs. */
function lines(x:Stored,locale:Locale):string[]{
 const tr=words(locale),p=x.payload;
 if(x.kind==="M08_INTERACTION_CONTENT")return [tr("Version","Version")+" "+x.version];
 if(!p)return [tr("Your job may not read the content of this version.","Votre poste ne permet pas de lire le contenu de cette version.")];
 if(x.kind==="M08_RELEASE_POLICY")return [tr("Valid for (minutes)","Validité (minutes)")+": "+Number(p.ticketTtlSeconds)/60];
 return [tr("Rule package","Ensemble de règles")+": "+(packageKey(p)||"—"),tr("Safety information required","Informations de sécurité exigées")+": "+strings(p.requiredInputIds).map(i=>SAFETY_INPUTS[i]?tr(...SAFETY_INPUTS[i]):i).join(", "),
  tr("Reasons for going past a warning","Motifs pour passer outre un avertissement")+": "+(strings(p.overrideReasonCodes).map(c=>stateLabel(c,locale)).join(", ")||tr("none","aucun"))];
}
/** The waiting list of interactions, pair by pair beside the one in force. Without its pairs, the list in force or the names of the medicines, nobody can approve it. */
function ListDecisions({items,locale,changed}:{items:Stored[];locale:Locale;changed:()=>void}){
 const tr=words(locale),{answer,load}=useRead<List>(API+"interactionList"),names=useMedicines(locale);
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const known=names!==null&&names!=="failed"?names:null,name=(ids:string[])=>ids.map(id=>known?.[id.toLowerCase()]??tr("A medicine no longer on the list","Un médicament qui n’est plus sur la liste")).join(" / ");
 const effect=(p:InteractionPair)=>[SEVERITIES[p.severity]?tr(...SEVERITIES[p.severity]):p.severity,INTERACTION_ACTIONS[p.action]?tr(...INTERACTION_ACTIONS[p.action]):p.action,stateLabel(p.code,locale)].join(", ");
 const pairLines=(x:Stored)=>{
  const pairs=waitingPairs(x.payload);
  if(!pairs)return [tr("The pairs of this version could not be read, so it cannot be approved here.","Les paires de cette version n’ont pas pu être lues : elle ne peut pas être approuvée ici.")];
  if(!known)return [tr("The names of the medicines are not read yet, so this version cannot be approved.","Les noms des médicaments ne sont pas encore lus : cette version ne peut pas être approuvée.")];
  return [...pairChanges(answer.data.pairs,pairs).map(c=>tr(...PAIR_CHANGES[c.change])+": "+name(c.pair.a)+" + "+name(c.pair.b)+" ("+(c.before?effect(c.before)+" → ":"")+effect(c.pair)+")"),
   tr("Reasons for going past an interaction","Motifs pour passer outre une interaction")+": "+(strings(x.payload?.overrideReasonCodes).map(r=>stateLabel(r,locale)).join(", ")||tr("none","aucun"))];
 };
 return <Decisions kind="M08_INTERACTION_CONTENT" items={items} locale={locale} changed={changed} say={x=>x.status==="DRAFT"?pairLines(x):null} unread={x=>!known||!waitingPairs(x.payload)}/>;
}
function Decisions({kind,items,locale,changed,say,unread=x=>!x.payload}:{kind:Kind;items:Stored[];locale:Locale;changed:()=>void;/** The content in words where the caller knows more. */say?:(x:Stored)=>string[]|null;/** A version nobody may decide on, because its content is not on the page. */unread?:(x:Stored)=>boolean}){
 const tr=words(locale),{busy,done,error,run}=useSend(locale,changed);
 const none:Record<Kind,[string,string]>={M08_RELEASE_POLICY:["Nothing is in force: no prescription can be dispensed.","Rien n’est en vigueur : aucune prescription ne peut être délivrée."],M08_RULE_PACKAGE:["Nothing is in force: no prescription can be authorised.","Rien n’est en vigueur : aucune prescription ne peut être autorisée."],
  M08_INTERACTION_CONTENT:["No list is in force: interactions are not checked, and the prescriber must acknowledge it.","Aucune liste en vigueur : les interactions ne sont pas contrôlées, et le prescripteur doit en prendre acte."]};
 return <><Outcome done={done} error={error}/>
  <Versions locale={locale} busy={busy} standard={tr(...none[kind])} versions={items.filter(x=>x.status!=="RETIRED").map(x=>({id:String(x.version),state:x.status==="ACTIVE"?"inForce" as const:"waiting" as const,by:x.proposedBy,mine:x.proposedByMe&&x.ownProposalAllowed!==true,source:x.evidenceRef,lines:say?.(x)??lines(x,locale),unread:unread(x)}))}
   approve={id=>run(tr("Approved. It is in force.","Approuvé. C’est en vigueur."),API+"configApprove/"+SUBJECT[kind]+"-"+id,{})}/></>;}
function RuleForm({kind,active,locale,changed}:{kind:"M08_RELEASE_POLICY"|"M08_RULE_PACKAGE";active?:Row;locale:Locale;changed:()=>void}){
 const tr=words(locale),{sure,dialog}=useSure(locale),{busy,done,error,setError,run}=useSend(locale,changed);
 const [minutes,setMinutes]=useState(typeof active?.ticketTtlSeconds==="number"?String(active.ticketTtlSeconds/60):""),[inputs,setInputs]=useState(active?strings(active.requiredInputIds):["m07.allergy_status"]);
 const [key,setKey]=useState(packageKey(active)),[reasons,setReasons]=useState(strings(active?.overrideReasonCodes)),[source,setSource]=useState(""),[bad,setBad]=useState("");
 const fewer=kind==="M08_RULE_PACKAGE"&&strings(active?.requiredInputIds).some(x=>!inputs.includes(x));
 const less=tr("A prescription could be authorised without a safety check that is asked for today.","Une prescription pourrait être autorisée sans un contrôle de sécurité exigé aujourd’hui.");
 const submit=async()=>{
  const made=medicationProposal(kind,{minutes,inputs,packageKey:key,reasons},source);
  if("bad" in made){setBad(made.bad);setError(({minutes:tr("Enter minutes, up to 1440.","Saisissez des minutes, 1440 au plus."),inputs:tr("Keep at least one safety check.","Gardez au moins un contrôle de sécurité."),packageKey:tr("Write the name of the published rule package.","Écrivez le nom de l’ensemble de règles publié."),reasons:tr("Each reason needs at least 3 letters.","Chaque motif doit avoir au moins 3 lettres.")} as Record<string,string>)[made.bad]??tr("Write the decision or document (at least 6 characters).","Écrivez la décision ou le document (au moins 6 caractères)."));return;}
  setBad("");
  if(fewer&&!await sure({title:tr("Are you sure?","Êtes-vous sûr ?"),message:less,confirmLabel:tr("Send for approval","Envoyer pour approbation"),cancelLabel:tr("Cancel","Annuler"),tone:"danger"}))return;
  await run(tr("Sent. It applies once a second person has approved it.","Envoyé. La règle s’applique après l’approbation d’une seconde personne."),API+"configPropose",made.body);
 };
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
  {kind==="M08_RELEASE_POLICY"?<FormSection legend={tr("Release request","Demande de délivrance")}><Field lang={locale} label={tr("Minutes the request stays valid","Minutes de validité de la demande")} required hint={tr("Up to 1440 (one day)","1440 au plus (un jour)")} error={bad==="minutes"?tr("Check this value.","Vérifiez cette valeur."):null}><input inputMode="decimal" value={minutes} maxLength={8} autoComplete="off" onChange={e=>setMinutes(e.target.value)}/></Field></FormSection>
   :<><FormSection legend={tr("Prescribing rules","Règles de prescription")} note={tr("The rules themselves are written and reviewed in clinical content. Here the hospital says which published package is used.","Les règles elles-mêmes sont rédigées et revues dans le contenu clinique. Ici, l’hôpital indique l’ensemble publié à utiliser.")}>
     <Field lang={locale} label={tr("Name of the published rule package","Nom de l’ensemble de règles publié")} required error={bad==="packageKey"?tr("Fill in this box.","Remplissez cette case."):null}><input value={key} maxLength={120} spellCheck={false} autoComplete="off" onChange={e=>setKey(e.target.value)}/></Field></FormSection>
    <Ticks legend={tr("Safety information required before a prescription","Informations de sécurité exigées avant une prescription")} options={SAFETY_INPUTS} value={inputs} onChange={setInputs} locale={locale}/>
    {fewer&&<Warn>{less}</Warn>}
    <Entries legend={tr("Reasons a doctor may give for going past a warning","Motifs qu’un médecin peut donner pour passer outre un avertissement")} note={tr("With no reason in the list, no warning can be passed.","Sans motif dans la liste, aucun avertissement ne peut être dépassé.")} value={reasons} onChange={setReasons} say={c=>stateLabel(c,locale)} locale={locale} max={64}/></>}
  <SourceField locale={locale} value={source} onChange={setSource} error={bad==="source"}/>
  <FormError message={error||null}/><FormActions primary={tr("Send for approval","Envoyer pour approbation")} icon={<Send aria-hidden="true"/>} busy={busy}/><Outcome done={done} error=""/>{dialog}
 </form>;
}
/** Every approved medicine of the hospital's list, by its reference; null while read, "failed" when one page did not answer. */
function useMedicines(locale:Locale){
 const [names,setNames]=useState<Record<string,string>|null|"failed">(null);
 const load=useCallback(async()=>{
  setNames(null);
  const out:Record<string,string>={};
  try{
   for(let page=0,read=0;page<50;page++){
    const r=await fetch("/api/content/proxy/formulary?status=APPROVED&size=100&page="+page,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
    const d=r.ok?await r.json() as {items?:{id:string;productCode:string;productDisplayEn?:string;productDisplayFr?:string}[];total?:number}:null;
    if(!d||!Array.isArray(d.items)){setNames("failed");return;}
    for(const e of d.items)out[e.id.toLowerCase()]=(locale==="fr"?e.productDisplayFr||e.productDisplayEn:e.productDisplayEn||e.productDisplayFr)||e.productCode;
    read+=d.items.length;
    if(d.items.length<100||typeof d.total==="number"&&read>=d.total)break;
   }
   setNames(out);
  }catch{setNames("failed");}
 },[locale]);
 useEffect(()=>{void load();},[load]);
 return names;
}
function Interactions({locale,changed,waiting}:{locale:Locale;changed:()=>void;waiting:boolean}){
 const {answer,load}=useRead<List>(API+"interactionList");
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 return <InteractionForm list={answer.data} waiting={waiting} locale={locale} changed={changed}/>;
}
function InteractionForm({list,waiting,locale,changed}:{list:List;waiting:boolean;locale:Locale;changed:()=>void}){
 const tr=words(locale),{sure,dialog}=useSure(locale),{busy,done,error,setError,run}=useSend(locale,changed),names=useMedicines(locale);
 const [pairs,setPairs]=useState(list.pairs),[reasons,setReasons]=useState(list.overrideReasonCodes),[source,setSource]=useState(""),[bad,setBad]=useState("");
 const [a,setA]=useState(""),[b,setB]=useState(""),[severity,setSeverity]=useState(""),[action,setAction]=useState(""),[what,setWhat]=useState("");
 const name=(ids:string[])=>ids.map(id=>names&&names!=="failed"?names[id.toLowerCase()]??tr("A medicine no longer on the list","Un médicament qui n’est plus sur la liste"):tr("Name not read","Nom non lu")).join(" / ");
 // A list may hold thousands of pairs: a part of it is on the page, and the search finds the others.
 const [find,setFind]=useState(""),[most,setMost]=useState(50);
 const found=pairs.map((p,i)=>({p,i})).filter(({p})=>!find.trim()||(name(p.a)+" "+name(p.b)+" "+stateLabel(p.code,locale)).toLowerCase().includes(find.trim().toLowerCase()));
 // A pair that left the list, or that now does less than before, is a safety check switched off.
 const weaker=useMemo(()=>weakerPairs(list.pairs,pairs),[list.pairs,pairs]);
 const less=tr(`${weaker} interaction(s) checked today will no longer be checked, or only with a lighter warning.`,`${weaker} interaction(s) contrôlée(s) aujourd’hui ne le seront plus, ou seulement par un avertissement plus léger.`);
 const add=()=>{
  const code=codeOf(what,64);
  if(!a||!b||a===b||!severity||!action||code.length<3){setError(tr("Choose two different medicines, how serious it is and what happens, and name the interaction.","Choisissez deux médicaments différents, la gravité et l’effet, et nommez l’interaction."));return;}
  if(pairs.some(p=>p.a.includes(a)&&p.b.includes(b)||p.a.includes(b)&&p.b.includes(a))){setError(tr("These two medicines are already in the list.","Ces deux médicaments sont déjà dans la liste."));return;}
  setError("");setPairs([{a:[a],b:[b],severity,code,action},...pairs]);setA("");setB("");setWhat("");
 };
 const submit=async()=>{
  const made=medicationProposal("M08_INTERACTION_CONTENT",{pairs,reasons},source);
  if("bad" in made){setBad(made.bad);setError(made.bad==="pairs"?tr("The list takes 1 to 5,000 pairs.","La liste compte de 1 à 5 000 paires."):made.bad==="reasons"?tr("Each reason needs at least 3 letters.","Chaque motif doit avoir au moins 3 lettres."):tr("Write the decision or document (at least 6 characters).","Écrivez la décision ou le document (au moins 6 caractères)."));return;}
  if(JSON.stringify(made.body).length>INTERACTION_LIST_LIMIT){setError(tr("The list is too long to be sent from this page. Nothing was sent.","La liste est trop longue pour être envoyée depuis cette page. Rien n’a été envoyé."));return;}
  setBad("");
  if(weaker&&!await sure({title:tr("Are you sure?","Êtes-vous sûr ?"),message:less,confirmLabel:tr("Send for approval","Envoyer pour approbation"),cancelLabel:tr("Cancel","Annuler"),tone:"danger"}))return;
  await run(tr("Sent. It applies once a second person has approved it.","Envoyé. La liste s’applique après l’approbation d’une seconde personne."),API+"configPropose",made.body);
 };
 const select=(label:string,value:string,set:(v:string)=>void,options:Record<string,[string,string]>)=><Field lang={locale} label={label}><select value={value} onChange={e=>set(e.target.value)}><option value="">{tr("Choose","Choisir")}</option>{Object.entries(options).map(([k,w])=><option key={k} value={k}>{tr(...w)}</option>)}</select></Field>;
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
  {waiting&&<Warn>{tr("A list already waits. The last one approved replaces the others whole.","Une liste attend déjà. La dernière approuvée remplace entièrement les autres.")}</Warn>}
  {names==="failed"&&<Warn>{tr("The names of the medicines could not be read. Do not remove a pair until they are shown.","Les noms des médicaments n’ont pas pu être lus. Ne retirez aucune paire avant qu’ils s’affichent.")}</Warn>}
  <fieldset className="form-section"><legend>{tr("Interactions checked","Interactions contrôlées")} ({pairs.length})</legend>
   {pairs.length>10&&<Field lang={locale} label={tr("Search this list","Chercher dans cette liste")}><input type="search" value={find} autoComplete="off" onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}} onChange={e=>{setFind(e.target.value);setMost(50);}}/></Field>}
   {found.length<pairs.length&&<p role="status" className={formStyles.note}>{tr(`${found.length} of ${pairs.length} shown by the search`,`${found.length} sur ${pairs.length} trouvées`)}</p>}
   <ul className={formStyles.lines}>{found.slice(0,most).map(({p,i})=><li key={i} className={formStyles.line}><span><b>{name(p.a)} + {name(p.b)}</b><br/>{SEVERITIES[p.severity]?tr(...SEVERITIES[p.severity]):p.severity} · {stateLabel(p.code,locale)}</span>
    <label>{tr("What happens","Effet")}<select value={p.action} onChange={e=>setPairs(pairs.map((x,at)=>at===i?{...x,action:e.target.value}:x))}>{Object.entries(INTERACTION_ACTIONS).map(([k,w])=><option key={k} value={k}>{tr(...w)}</option>)}</select></label>
    <button type="button" className="button-secondary" disabled={names===null||names==="failed"} aria-label={tr("Remove","Retirer")+": "+name(p.a)+" + "+name(p.b)} onClick={()=>setPairs(pairs.filter((_,at)=>at!==i))}><Trash2 aria-hidden="true"/>{tr("Remove","Retirer")}</button></li>)}</ul>
   {found.length>most&&<div className={formStyles.buttons}><button type="button" className="button-secondary" onClick={()=>setMost(most+50)}><Plus aria-hidden="true"/>{tr("Show more","Afficher plus")} ({found.length-most})</button></div>}</fieldset>
  <FormSection legend={tr("Add an interaction","Ajouter une interaction")} columns={2}>
   <FormularyPicker id="m08-a" lang={locale} entry={a} version="" onChange={setA}/><FormularyPicker id="m08-b" lang={locale} entry={b} version="" onChange={setB}/>
   {select(tr("How serious","Gravité"),severity,setSeverity,SEVERITIES)}{select(tr("What happens","Effet"),action,setAction,INTERACTION_ACTIONS)}
   <Field lang={locale} label={tr("Name of the interaction","Nom de l’interaction")} hint={tr("For example: bleeding risk","Par exemple : risque de saignement")}><input value={what} maxLength={64} autoComplete="off" onChange={e=>setWhat(e.target.value)}/></Field>
   <div className={formStyles.buttons}><button type="button" className="button-secondary" onClick={add}><Plus aria-hidden="true"/>{tr("Add to the list","Ajouter à la liste")}</button></div></FormSection>
  <Entries legend={tr("Reasons a doctor may give for going past an interaction","Motifs qu’un médecin peut donner pour passer outre une interaction")} value={reasons} onChange={setReasons} say={c=>stateLabel(c,locale)} locale={locale} max={64}/>
  {weaker>0&&<Warn>{less}</Warn>}
  <SourceField locale={locale} value={source} onChange={setSource} error={bad==="source"}/>
  <FormError message={error||null}/><FormActions primary={tr("Send for approval","Envoyer pour approbation")} icon={<Send aria-hidden="true"/>} busy={busy}/><Outcome done={done} error=""/>{dialog}
 </form>;
}

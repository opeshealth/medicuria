"use client";
/** The rules for giving medicines: the body sites, the witness's PIN at the bedside, or the whole policy. The service keeps one policy with versions, so a
 * single value is changed on the policy in force and everything else is sent back as it was read. A second person approves a version, unless the hospital lets one person do both (medication.policy_second_person). */
import {Send} from "lucide-react";
import Link from "next/link";
import {useState} from "react";
import {POLICY_TIMES,REASON_GROUPS,SAFETY_INPUTS,doseForm,policyBody,policyProposal,policyWith,sitesBody,weakerPolicy,type DoseForm,type Named,type ReasonGroup,type Row,type Site} from "../../../../lib/facility-configuration/medicine-settings";
import {stateLabel} from "../../../../lib/clinical/server-message";
import {CheckField,Field,FormActions,FormError,FormSection} from "../../../dashboards/kit";
import {Switch,words} from "../parts";
import type {Locale} from "../../text";
import {Entries,NamedLines,Outcome,SourceField,Ticks,Unread,Versions,Warn,formStyles,useRead,useSend,useSure,type FormProps} from "./governed";

const API="/api/dose-administration/config/policies";
type Stored={policyVersion:number;status:string;payload?:Row;evidenceRef:string;proposedBy:string;proposedByMe:boolean;ownProposalAllowed?:boolean};
const TIMES:Record<string,[string,string]>={checkValidSeconds:["Minutes a bedside check stays valid","Minutes de validité d’un contrôle au chevet"],earlyToleranceSeconds:["Minutes a dose may be given early","Minutes d’avance permises pour une dose"],
 lateToleranceSeconds:["Minutes a dose may be given late","Minutes de retard permises pour une dose"],lateEntryAfterSeconds:["Minutes after the dose was given when a reason for recording late is asked","Minutes après l’administration où un motif de saisie tardive est demandé"]};
const GROUPS:Record<ReasonGroup,[string,string]>={OMITTED:["Reasons: dose not given","Motifs : dose non donnée"],REFUSED:["Reasons: dose refused","Motifs : dose refusée"],HELD:["Reasons: dose held","Motifs : dose suspendue"],LATE:["Reasons: dose given late","Motifs : dose donnée en retard"],CORRECTION:["Reasons: record corrected","Motifs : saisie corrigée"]};
const REPORT:Record<string,[string,string]>={REFUSED:["Dose refused","Dose refusée"],HELD:["Dose held","Dose suspendue"]};
const FLAGS:Record<string,[string,string]>={HIGH_ALERT:["High-alert medicines","Médicaments à haut risque"]};
const WRONG:Record<string,[string,string]>={identity:["identity checks","contrôles d’identité"],sites:["body sites (a name in both languages and at least one use)","sites d’administration (un nom dans les deux langues et au moins un usage)"],witnessFor:["medicines that need a witness","médicaments qui exigent un témoin"],
 inputs:["safety checks before a dose","contrôles de sécurité avant une dose"],privileges:["privileges","privilèges"],units:["list of units","liste des unités"],routes:["list of routes","liste des voies"],siteLists:["list of sites","liste des sites"],downtime:["procedure when the system is down (at least 6 characters)","procédure en cas de panne (au moins 6 caractères)"]};

/** What a policy says, line by line, for the person who approves it. */
function policyLines(p:Row|undefined,locale:Locale):string[]{
 const tr=words(locale);
 if(!p)return [tr("Your job may not read the content of this version.","Votre poste ne permet pas de lire le contenu de cette version.")];
 const f=doseForm(p),name=(n:Named)=>(locale==="fr"?n.fr:n.en)||stateLabel(n.code,locale),yes=(v:boolean)=>v?tr("yes","oui"):tr("no","non");
 return [tr("Body sites","Sites d’administration")+": "+f.sites.map(name).join(", "),tr("Witness confirms at the bedside with a PIN","Le témoin confirme au chevet avec un code PIN")+": "+yes(f.bedsidePin),
  tr("Identity checks","Contrôles d’identité")+": "+f.identity.map(i=>name(i)+(i.manual?" ("+tr("without scanner","sans scanner")+")":"")).join(", "),...POLICY_TIMES.map(k=>tr(...TIMES[k])+": "+f.minutes[k]),
  tr("Safety checks before a dose","Contrôles de sécurité avant une dose")+": "+f.inputs.map(i=>SAFETY_INPUTS[i]?tr(...SAFETY_INPUTS[i]):i).join(", "),tr("Witness for","Témoin pour")+": "+(f.witnessFor.map(x=>FLAGS[x]?tr(...FLAGS[x]):stateLabel(x,locale)).join(", ")||tr("controlled medicines only","médicaments contrôlés seulement")),
  tr("Witness for a correction","Témoin pour une correction")+": "+yes(f.correctionWitness),tr("Privileges","Privilèges")+": "+f.privileges.join(", "),tr("Told to the doctor in writing","Signalé au médecin par écrit")+": "+(f.report.map(r=>REPORT[r]?tr(...REPORT[r]):r).join(", ")||tr("none","aucun")),
  ...REASON_GROUPS.map(g=>tr(...GROUPS[g])+": "+f.reasons[g].map(name).join(", ")),tr("Procedure when the system is down","Procédure en cas de panne")+": "+(f.downtime||tr("none","aucune")),
  tr("Lists of units, routes and sites","Listes des unités, des voies et des sites")+": "+[...f.units,...f.routes,...f.siteLists].join(", ")];
}
export function DoseRules({s,locale,onSaved}:FormProps){
 const tr=words(locale),{answer,load}=useRead<{items:Stored[]}>(API+"/versions");
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const items=answer.data.items,active=items.find(x=>x.status==="ACTIVE"),part=s.key==="m09.administration.sites"?"sites":s.key==="m09.witness.bedsidePin"?"pin":"all";
 const changed=()=>{void load();onSaved();};
 return <div className={formStyles.stack}>
  {active&&!active.payload?<p className={formStyles.note}>{tr("Your job may not change these rules. A pharmacist proposes them and the head pharmacist approves.","Votre poste ne permet pas de modifier ces règles. Un pharmacien les propose et le pharmacien responsable les approuve.")}</p>
   :!active&&part!=="all"?<p className={formStyles.note}>{tr("The rules for giving medicines are not in force yet, so this value cannot be changed alone. Until then the standard applies.","Les règles d’administration des médicaments ne sont pas encore en vigueur : cette valeur ne peut pas être modifiée seule. D’ici là, la valeur standard s’applique.")} <Link href="/workforce/clinical/first-day-setup">{tr("Open the first-day set-up","Ouvrir la mise en service")}</Link></p>
   :<PolicyForm key={active?.policyVersion??0} part={part} active={active?.payload??null} waiting={items.some(x=>x.status==="DRAFT")} locale={locale} changed={changed}/>}
  <Decisions items={items} locale={locale} changed={changed}/>
 </div>;
}
function Decisions({items,locale,changed}:{items:Stored[];locale:Locale;changed:()=>void}){
 const tr=words(locale),{busy,done,error,run}=useSend(locale,changed);
 return <><Outcome done={done} error={error}/><Versions locale={locale} busy={busy} standard={tr("No rules are in force: no dose can be checked or recorded.","Aucune règle en vigueur : aucune dose ne peut être contrôlée ni enregistrée.")}
  versions={items.filter(x=>x.status!=="RETIRED").map(x=>({id:String(x.policyVersion),state:x.status==="ACTIVE"?"inForce" as const:"waiting" as const,by:x.proposedBy,mine:x.proposedByMe&&x.ownProposalAllowed!==true,onePerson:x.ownProposalAllowed===true,source:x.evidenceRef,lines:policyLines(x.payload,locale)}))}
  approve={items.some(x=>x.status==="DRAFT"&&x.payload)?id=>run(tr("Approved. It is in force.","Approuvé. C’est en vigueur."),`${API}/${id}/approve`,{},true):undefined}/></>;
}
function SiteLines({sites,onChange,locale}:{sites:Site[];onChange:(v:Site[])=>void;locale:Locale}){
 const tr=words(locale);
 return <NamedLines legend={tr("Sites offered when giving a medicine","Sites proposés pour administrer un médicament")} locale={locale} rows={sites} onChange={onChange} blank={{code:"",en:"",fr:"",vein:false,injection:true}}
  extra={(r,set)=><><label className={formStyles.tick}><input type="checkbox" checked={r.vein} onChange={e=>set({vein:e.target.checked})}/>{tr("Into a vein","Dans une veine")}</label>
   <label className={formStyles.tick}><input type="checkbox" checked={r.injection} onChange={e=>set({injection:e.target.checked})}/>{tr("Other injection","Autre injection")}</label></>}/>;
}
function PolicyForm({part,active,waiting,locale,changed}:{part:"sites"|"pin"|"all";active:Row|null;waiting:boolean;locale:Locale;changed:()=>void}){
 const tr=words(locale),{sure,dialog}=useSure(locale),{busy,done,error,setError,run}=useSend(locale,changed);
 const [f,setF]=useState<DoseForm>(()=>doseForm(active)),[source,setSource]=useState(""),[bad,setBad]=useState("");
 const put=(change:Partial<DoseForm>)=>setF(x=>({...x,...change}));
 const pinName=tr("The witness may confirm at the bedside with staff ID and PIN","Le témoin peut confirmer au chevet avec son identifiant et son code PIN");
 const refuse=(field:string)=>{
  setBad(field);const g=field.startsWith("reasons.")?GROUPS[field.slice(8) as ReasonGroup]:TIMES[field]??WRONG[field];
  setError(field==="source"?tr("Write the decision or document behind this change (at least 6 characters).","Écrivez la décision ou le document à l’origine du changement (au moins 6 caractères)."):tr("Complete or correct: ","Complétez ou corrigez : ")+(g?tr(...g):"")+".");
 };
 const submit=async()=>{
  let payload:Row;
  if(part==="all"){const made=policyBody(f);if("bad" in made){refuse(made.bad);return;}payload=made.body;}
  else if(part==="pin")payload=policyWith(active!,{bedsideWitnessPin:f.bedsidePin});
  else{const sites=sitesBody(f.sites);if(!sites){refuse("sites");return;}payload=policyWith(active!,{administrationSites:sites});}
  const made=policyProposal(payload,source);
  if("bad" in made){refuse(made.bad);return;}
  setBad("");setError("");
  const less=weakerPolicy(active,payload);
  if(less.length&&!await sure({title:tr("Are you sure?","Êtes-vous sûr ?"),message:less.map(w=>tr(...w)).join(" "),confirmLabel:tr("Send for approval","Envoyer pour approbation"),cancelLabel:tr("Cancel","Annuler"),tone:"danger"}))return;
  await run(tr("Sent. It applies once a second person has approved it, unless your hospital lets one person do both.","Envoyé. La règle s’applique après l’approbation d’une seconde personne, sauf si votre hôpital permet à une seule personne de faire les deux."),API,made.body,true);
 };
 const plain=(c:string)=>c;
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
  {waiting&&<Warn>{tr("A change to these rules already waits. Approve or replace it first: the last version approved replaces the others whole.","Un changement de ces règles attend déjà. Traitez-le d’abord : la dernière version approuvée remplace entièrement les autres.")}</Warn>}
  {part!=="pin"&&<SiteLines sites={f.sites} onChange={sites=>put({sites})} locale={locale}/>}
  {part!=="sites"&&<FormSection legend={tr("Witness","Témoin")} note={tr("Switched off, the witness confirms from their own sign-in. A controlled medicine always needs a witness.","Désactivé, le témoin confirme depuis sa propre session. Un médicament contrôlé exige toujours un témoin.")}>
   <div className={formStyles.buttons}><Switch name={pinName} on={f.bedsidePin} locale={locale} disabled={busy} onChange={()=>put({bedsidePin:!f.bedsidePin})}/><span>{pinName}</span></div>
   {part==="all"&&<CheckField lang={locale} label={tr("A correction of a dose record needs a witness","La correction d’une dose enregistrée exige un témoin")} checked={f.correctionWitness} onChange={correctionWitness=>put({correctionWitness})}/>}</FormSection>}
  {part==="all"&&<>
   <FormSection legend={tr("Times","Délais")} columns={2}>{POLICY_TIMES.map(k=><Field key={k} lang={locale} label={tr(...TIMES[k])} required error={bad===k?tr("Check this value.","Vérifiez cette valeur."):null}><input inputMode="decimal" value={f.minutes[k]??""} maxLength={8} autoComplete="off" onChange={e=>put({minutes:{...f.minutes,[k]:e.target.value}})}/></Field>)}</FormSection>
   <Ticks legend={tr("Safety checks before a dose","Contrôles de sécurité avant une dose")} options={SAFETY_INPUTS} value={f.inputs} onChange={inputs=>put({inputs})} locale={locale}/>
   <Ticks legend={tr("Medicines that need a witness, besides controlled medicines","Médicaments qui exigent un témoin, en plus des médicaments contrôlés")} options={FLAGS} value={f.witnessFor} onChange={witnessFor=>put({witnessFor})} locale={locale}/>
   <NamedLines legend={tr("Identity checks","Contrôles d’identité")} locale={locale} rows={f.identity} onChange={identity=>put({identity})} blank={{code:"",en:"",fr:"",manual:false}}
    extra={(r,set)=><label className={formStyles.tick}><input type="checkbox" checked={r.manual} onChange={e=>set({manual:e.target.checked})}/>{tr("Done without a scanner","Fait sans scanner")}</label>}/>
   {REASON_GROUPS.map(g=><NamedLines key={g} legend={tr(...GROUPS[g])} locale={locale} rows={f.reasons[g]} onChange={rows=>put({reasons:{...f.reasons,[g]:rows}})} blank={{code:"",en:"",fr:""}}/>)}
   <Ticks legend={tr("The nurse writes who was told, and when","L’infirmier écrit qui a été prévenu, et quand")} options={REPORT} value={f.report} onChange={report=>put({report})} locale={locale}/>
   <p className={formStyles.note}>{tr("A dose not given is not asked here: the doctor gets a report by the setting “Doses not given that are told to the doctor”.","Une dose non donnée n’est pas demandée ici : le médecin reçoit un signalement selon le paramètre « Doses non administrées signalées au médecin ».")}</p>
   <Entries legend={tr("Privileges that allow a person to give medicines","Privilèges qui autorisent à donner les médicaments")} note={tr("As written in the register of practitioners.","Tels qu’inscrits au registre des praticiens.")} value={f.privileges} onChange={privileges=>put({privileges})} say={plain} locale={locale} max={64}/>
   <FormSection legend={tr("Published lists and procedure","Listes publiées et procédure")} columns={1} note={tr("The lists of units, routes and sites published in clinical content, one per line.","Les listes des unités, des voies et des sites publiées dans le contenu clinique, une par ligne.")}>
    {(["units","routes","siteLists"] as const).map(k=><Field key={k} lang={locale} label={tr(...({units:["Units","Unités"],routes:["Routes","Voies"],siteLists:["Sites","Sites"]} as const)[k] as [string,string])} required={k!=="siteLists"} error={bad===k?tr("Check this list.","Vérifiez cette liste."):null}>
     <textarea rows={2} defaultValue={f[k].join("\n")} spellCheck={false} onChange={e=>put({[k]:e.target.value.split("\n").map(x=>x.trim()).filter(Boolean)})}/></Field>)}
    <Field lang={locale} label={tr("Procedure when the system is down (reference)","Procédure en cas de panne (référence)")} optional><input value={f.downtime} maxLength={120} autoComplete="off" onChange={e=>put({downtime:e.target.value})}/></Field></FormSection></>}
  <SourceField locale={locale} value={source} onChange={setSource} error={bad==="source"}/>
  <FormError message={error||null}/>
  <FormActions primary={tr("Send for approval","Envoyer pour approbation")} icon={<Send aria-hidden="true"/>} busy={busy}/>
  <Outcome done={done} error=""/>{dialog}
 </form>;
}

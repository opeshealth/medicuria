"use client";
/** One rule of the pharmacy: what is in force, the change to propose, and what waits for a second person. The pharmacy service checks both people. */
import {Send} from "lucide-react";
import {useState} from "react";
import {PHARMACY_RULES,pharmacyProposal,ruleValue,type PharmacyRule as Rule} from "../../../../lib/facility-configuration/medicine-settings";
import {stateLabel} from "../../../../lib/clinical/server-message";
import {Field,FormActions,FormError,FormSection} from "../../../dashboards/kit";
import {Switch,words} from "../parts";
import type {Locale} from "../../text";
import {Entries,Outcome,SourceField,Ticks,Unread,Versions,Warn,formStyles,useRead,useSend,useSure,type FormProps} from "./governed";

const LIST="/api/pharmacy/proxy/config/DISPENSING";
type Stored={configId:string;configKey:string;version:number;body:unknown;status:string;sourceCitation:string;proposedBy:string;proposedByMe?:boolean};
/** A value in words, as staff meet it on the pharmacy pages. */
function saying(rule:Rule,value:unknown,locale:Locale):string{
 const tr=words(locale),name=(c:string)=>rule.words?.[c]?tr(...rule.words[c]):rule.kind==="places"?c:stateLabel(c,locale);
 if(rule.kind==="switch")return value===true?tr("On","Activé"):tr("Off","Désactivé");
 if(rule.kind==="number")return Number(value)===0?tr("Each medicine has its own number","Chaque médicament a son propre numéro"):value+" min";
 if(rule.kind==="days")return value+" "+tr("days","jours");
 if(rule.kind==="count")return Number(value).toLocaleString(locale==="fr"?"fr-FR":"en-GB")+(rule.unit?" "+tr(...rule.unit):"");
 if(rule.kind==="choice")return name(String(value));
 const list=(value??[]) as string[];
 return list.length?list.map(name).join(", "):rule.empty?tr(...rule.empty):tr("None","Aucun");
}
export function PharmacyRule({s,locale,onSaved}:FormProps){
 const {answer,load}=useRead<Stored[]>(LIST),rule=PHARMACY_RULES[s.key];
 // Kept here, so that "Approved" is still said when the form opens again on the new value.
 const io=useSend(locale,()=>{void load();onSaved();});
 if(!rule)return null;
 if(!answer?.ok)return <Unread answer={answer} locale={locale} retry={()=>void load()}/>;
 const mine=answer.data.filter(r=>r.configKey===rule.key),active=mine.find(r=>r.status==="ACTIVE");
 return <RuleForm key={active?.configId??"standard"} rule={rule} name={locale==="fr"?s.labelFr:s.labelEn} rows={mine} now={active?ruleValue(rule,active.body):rule.standard} locale={locale} io={io}/>;
}
function RuleForm({rule,name,rows,now,locale,io}:{rule:Rule;name:string;rows:Stored[];now:unknown;locale:Locale;io:ReturnType<typeof useSend>}){
 const tr=words(locale),{sure,dialog}=useSure(locale),{busy,done,error,setError,run}=io;
 const [value,setValue]=useState<unknown>(rule.kind==="number"||rule.kind==="days"||rule.kind==="count"?String(now):now),[source,setSource]=useState(""),[bad,setBad]=useState("");
 const weaker=rule.weaker&&!rule.weaker.when(now)&&rule.weaker.when(value)?tr(...rule.weaker.text):"";
 const submit=async()=>{
  const made=pharmacyProposal(rule,value,source);
  if("bad" in made){setBad(made.bad);setError(made.bad==="source"?tr("Write the decision or document behind this change.","Écrivez la décision ou le document à l’origine du changement."):rule.kind==="days"?tr("Enter whole days, from 1 to 730.","Saisissez des jours entiers, de 1 à 730."):rule.kind==="number"?tr("Enter whole minutes, from 0 to 1440.","Saisissez des minutes entières, de 0 à 1440."):rule.kind==="count"?tr(`Enter a whole number, from ${rule.range?.[0]} to ${rule.range?.[1]}.`,`Saisissez un nombre entier, de ${rule.range?.[0]} à ${rule.range?.[1]}.`):rule.kind==="ticks"?tr("Tick at least one.","Cochez au moins une case."):tr("The list needs 1 to 64 entries, in letters, digits, dots or dashes.","La liste doit compter de 1 à 64 lignes, en lettres, chiffres, points ou tirets."));return;}
  if(JSON.stringify(ruleValue(rule,made.body.body))===JSON.stringify(now)){setError(tr("This is already the value in force.","C’est déjà la valeur en vigueur."));return;}
  setBad("");
  if(weaker&&!await sure({title:tr("Are you sure?","Êtes-vous sûr ?"),message:weaker,confirmLabel:tr("Send for approval","Envoyer pour approbation"),cancelLabel:tr("Cancel","Annuler"),tone:"danger"}))return;
  await run(tr("Sent. It applies once a second person has approved it.","Envoyé. La valeur s’applique après l’approbation d’une seconde personne."),LIST,made.body);
 };
 const review=(id:string,approve:boolean,note:string|null)=>run(approve?tr("Approved. It is in force.","Approuvé. C’est en vigueur."):tr("Refused.","Refusé."),`/api/pharmacy/proxy/config/versions/${id}/review`,{approve,note});
 const list=value as string[];
 return <div className={formStyles.stack}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void submit();}}>
   {rule.kind==="codes"||rule.kind==="places"?<Entries legend={name} locale={locale} value={list} onChange={setValue} exact={rule.kind==="places"} say={c=>saying({...rule,kind:"codes"},[c],locale)}
     note={rule.kind==="places"?tr("The code of each shelf, as it stands in the pharmacy’s stock.","Le code de chaque étagère, tel qu’il figure dans le stock de la pharmacie."):undefined}/>
    :rule.kind==="ticks"?<><Ticks legend={name} options={rule.words??{}} value={list} onChange={setValue} locale={locale}/>{rule.pick&&rule.empty&&<p className="form-note">{tr("No box ticked","Aucune case cochée")+(locale==="fr"?" : ":": ")+tr(...rule.empty)+"."}</p>}</>
    :<FormSection legend={name}>{rule.kind==="switch"?<Switch name={name} on={value===true} locale={locale} disabled={busy} onChange={()=>setValue(value!==true)}/>
     :rule.kind==="days"?<Field lang={locale} label={tr("Days","Jours")} required hint={tr("1 to 730. A batch on its last day is expired, not expiring.","De 1 à 730. Un lot à son dernier jour est périmé.")}><input inputMode="numeric" value={String(value)} maxLength={3} autoComplete="off" onChange={e=>setValue(e.target.value)}/></Field>
     :rule.kind==="count"?<Field lang={locale} label={rule.unit?tr(rule.unit[0][0].toUpperCase()+rule.unit[0].slice(1),rule.unit[1][0].toUpperCase()+rule.unit[1].slice(1)):tr("Number","Nombre")} required hint={tr(`${rule.range?.[0]} to ${rule.range?.[1]}`,`De ${rule.range?.[0]} à ${rule.range?.[1]}`)}><input inputMode="numeric" value={String(value)} maxLength={5} autoComplete="off" onChange={e=>setValue(e.target.value)}/></Field>
     :rule.kind==="number"?<Field lang={locale} label={tr("Minutes","Minutes")} required hint={tr("0 to 1440; 0 gives each medicine its own number","De 0 à 1440 ; 0 donne à chaque médicament son propre numéro")}><input inputMode="numeric" value={String(value)} maxLength={4} autoComplete="off" onChange={e=>setValue(e.target.value)}/></Field>
     :<Field lang={locale} label={tr("Value","Valeur")} required><select value={String(value)} onChange={e=>setValue(e.target.value)}>{Object.entries(rule.words??{}).map(([k,w])=><option key={k} value={k}>{tr(...w)}</option>)}</select></Field>}</FormSection>}
   {weaker&&<Warn>{weaker}</Warn>}
   <SourceField locale={locale} value={source} onChange={setSource} error={bad==="source"}/>
   <FormError message={error||null}/>
   <FormActions primary={tr("Send for approval","Envoyer pour approbation")} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
  <Outcome done={done} error=""/>
  <Versions locale={locale} busy={busy} standard={tr("No version is approved: the standard applies","Aucune version approuvée : la valeur standard s’applique")+" ("+saying(rule,rule.standard,locale)+")."}
   versions={rows.filter(r=>r.status==="ACTIVE"||r.status==="PROPOSED").map(r=>({id:r.configId,state:r.status==="ACTIVE"?"inForce" as const:"waiting" as const,by:r.proposedBy,mine:r.proposedByMe===true,source:r.sourceCitation,lines:[saying(rule,ruleValue(rule,r.body),locale)]}))}
   approve={id=>review(id,true,null)} refuse={(id,why)=>review(id,false,why)}/>
  {dialog}
 </div>;
}

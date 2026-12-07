"use client";
import Link from "next/link";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {CalendarPlus,Link2,Siren,UserCheck,UserPlus,X} from "lucide-react";
import {bff,uuid} from "../../lib/clinical-bff";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {serverMessage} from "../../lib/clinical/server-message";
import {EMPTY_FORM,activeCodes,attributeBody,type AttributeForm,type AttributeKind,type GovernedCode} from "../../lib/registry/attributes";
import {CheckField,Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit/Form";
import ps from "./patient-search.module.css";
import act from "../shared-pickers/actions.module.css";

/** M01-S02 provisional registration. Demographics go to the register command; identifier, contact, address and other name are then
 *  saved as governed, encrypted patient attributes of the new record. Scope, authority and validation stay with the server. */
type Lang="en"|"fr";
export type RegistrationBody={commandId:string;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;birthInformation:"KNOWN"|"ESTIMATED_AGE"|"UNKNOWN";language:string;administrativeSex:string;duplicateReviewCleared:boolean};
type Answer={ok:true;data:{patientId:string}}|{ok:false;error:string;status:number};
const dict={
 en:{person:"Name and birth",name:"Full legal name",nameHint:"As written on the identity document. Leave empty if unknown.",alias:"Other name (alias)",birth:"Birth information",known:"Known",estimated:"Estimated age",unknown:"Unknown",dob:"Date of birth",age:"Estimated age (years)",
  sex:"Administrative sex",male:"Male",female:"Female",other:"Other",sexUnknown:"Unknown",lang:"Preferred language",
  identifier:"Identifier (optional)",idCode:"Identifier type",issuer:"Issuer",idValue:"Identifier number",contact:"Contact (optional)",use:"Contact use",contactValue:"Phone number or address",
  address:"Address (optional)",line1:"Address line 1",line2:"Address line 2",locality:"Town or city",region:"Region",postal:"Postal code",country:"Country",choose:"Choose",
  noIdCodes:"No identifier type is active for this hospital, so no identifier can be recorded yet. Propose one on the merge approval page; a second staff member must approve it.",noUseCodes:"No contact use is active for this hospital, so no contact can be recorded yet. Propose one on the merge approval page; a second staff member must approve it.",
  noAttributes:"Identifiers, contacts, address and other names are not available here: your role cannot access them, or they are not set up. You can still register the patient.",loading:"Loading the identifier and contact types…",
  health:"OHN Health ID",healthNote:"OHN issues the Health ID. Medicuria never creates one. After registration, link it on the patient identity links page.",healthLink:"Open patient identity links",
  duplicates:"Duplicate check",duplicatesNote:"Search for the patient above before registering.",cleared:"I have reviewed possible duplicates and none matches",
  submit:"Register provisional patient",busy:"Registering…",clear:"Clear form",
  required:"This field is required.",badDate:"Enter a date that is not in the future.",badAge:"Enter a whole number from 0 to 130.",needAddress:"Enter address line 1 or the town.",check:"Check the marked fields. Nothing was sent.",
  registered:"Registered. The identity stays provisional until another staff member verifies it. Reference: ",openProfile:"Open patient profile",bookAppt:"Book appointment",triageIntake:"Emergency triage intake",refused:"Action refused: ",unconfirmed:"Registration not confirmed. Keep these values and try again.",
  partial:"The patient is registered, but these details were not saved. Add them in the attributes section below, without registering again: "},
 fr:{person:"Nom et naissance",name:"Nom légal complet",nameHint:"Tel qu'écrit sur la pièce d'identité. Laissez vide s'il est inconnu.",alias:"Autre nom (alias)",birth:"Information de naissance",known:"Connue",estimated:"Âge estimé",unknown:"Inconnue",dob:"Date de naissance",age:"Âge estimé (années)",
  sex:"Sexe administratif",male:"Masculin",female:"Féminin",other:"Autre",sexUnknown:"Inconnu",lang:"Langue préférée",
  identifier:"Identifiant (facultatif)",idCode:"Type d'identifiant",issuer:"Émetteur",idValue:"Numéro d'identifiant",contact:"Contact (facultatif)",use:"Usage du contact",contactValue:"Numéro de téléphone ou adresse",
  address:"Adresse (facultatif)",line1:"Adresse, ligne 1",line2:"Adresse, ligne 2",locality:"Ville",region:"Région",postal:"Code postal",country:"Pays",choose:"Choisir",
  noIdCodes:"Aucun type d'identifiant n'est actif pour cet hôpital : aucun identifiant ne peut encore être enregistré. Proposez-en un sur la page d'approbation des fusions ; un second membre du personnel doit l'approuver.",noUseCodes:"Aucun usage de contact n'est actif pour cet hôpital : aucun contact ne peut encore être enregistré. Proposez-en un sur la page d'approbation des fusions ; un second membre du personnel doit l'approuver.",
  noAttributes:"Identifiants, contacts, adresse et autres noms sont indisponibles ici : votre rôle ne le permet pas ou ils ne sont pas configurés. Vous pouvez quand même enregistrer le patient.",loading:"Chargement des types d'identifiant et de contact…",
  health:"Identifiant de santé OHN",healthNote:"L'OHN délivre l'identifiant de santé. Medicuria n'en crée jamais. Après l'enregistrement, liez-le sur la page des liens d'identité des patients.",healthLink:"Ouvrir les liens d'identité des patients",
  duplicates:"Contrôle des doublons",duplicatesNote:"Recherchez le patient ci-dessus avant de l'enregistrer.",cleared:"J'ai vérifié les doublons possibles et aucun ne correspond",
  submit:"Enregistrer un patient provisoire",busy:"Enregistrement…",clear:"Effacer le formulaire",
  required:"Ce champ est obligatoire.",badDate:"Saisissez une date non future.",badAge:"Saisissez un nombre entier de 0 à 130.",needAddress:"Saisissez la ligne d'adresse 1 ou la ville.",check:"Vérifiez les champs signalés. Rien n'a été envoyé.",
  registered:"Enregistré. L'identité reste provisoire jusqu'à sa vérification par un autre membre du personnel. Référence : ",openProfile:"Ouvrir le dossier patient",bookAppt:"Prendre rendez-vous",triageIntake:"Accueil triage urgence",refused:"Action refusée : ",unconfirmed:"Enregistrement non confirmé. Conservez ces valeurs et réessayez.",
  partial:"Le patient est enregistré, mais ces informations ne l'ont pas été. Ajoutez-les dans la section des attributs ci-dessous, sans réenregistrer : "}
} as const;
const EMPTY={name:"",alias:"",birth:"KNOWN" as RegistrationBody["birthInformation"],dob:"",age:"",sex:"unknown",language:"",
 idCode:"",issuer:"",idValue:"",use:"",contact:"",line1:"",line2:"",locality:"",region:"",postalCode:"",country:"",cleared:false};
type Values=typeof EMPTY;
type Errors=Partial<Record<keyof Values,string>>;
type Extra={label:string;shown:string;body:Record<string,string>};

export function RegistrationForm({lang,register,guard,onRegistered}:{lang:Lang;register:(body:RegistrationBody)=>Promise<Answer>;guard:(proceed:()=>void)=>void;onRegistered:(patientId:string)=>void}){
 const t=dict[lang];
 const [v,setV]=useState<Values>(EMPTY),[errors,setErrors]=useState<Errors>({}),[failure,setFailure]=useState(""),[done,setDone]=useState(""),[lastPatientId,setLastPatientId]=useState("");
 const [busy,setBusy]=useState(false),[codes,setCodes]=useState<GovernedCode[]|null|undefined>(undefined);
 const pending=useRef(false),command=useRef<{key:string;id:string}|null>(null),form=useRef<HTMLFormElement>(null);
 useEffect(()=>{let live=true;void bff<{items:GovernedCode[]}>("registry","GET","attribute-codes").then(r=>{if(live)setCodes(r.ok&&Array.isArray(r.data?.items)?r.data.items:null);});return()=>{live=false;};},[]);
 const dirty=JSON.stringify(v)!==JSON.stringify(EMPTY);
 useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty]);
 const set=<K extends keyof Values>(k:K)=>(value:Values[K])=>{setV(s=>({...s,[k]:value}));setErrors(e=>({...e,[k]:undefined}));setDone("");setLastPatientId("");};
 const idCodes=activeCodes(codes??[],"IDENTIFIER"),useCodes=activeCodes(codes??[],"CONTACT");
 const issuerRequired=!!idCodes.find(c=>c.code===v.idCode)?.issuerRequired;
 const hasId=!!(v.idCode||v.issuer.trim()||v.idValue.trim()),hasContact=!!(v.use||v.contact.trim());
 const hasAddress=[v.line1,v.line2,v.locality,v.region,v.postalCode,v.country].some(x=>x.trim());
 const today=new Date().toLocaleDateString("en-CA");
 const validate=():Errors=>{
  const e:Errors={};
  if(v.birth==="KNOWN"){if(!v.dob)e.dob=t.required;else if(!/^\d{4}-\d{2}-\d{2}$/.test(v.dob)||Number.isNaN(Date.parse(v.dob))||v.dob>today)e.dob=t.badDate;}
  if(v.birth==="ESTIMATED_AGE"){if(!v.age.trim())e.age=t.required;else if(!/^\d{1,3}$/.test(v.age.trim())||Number(v.age)>130)e.age=t.badAge;}
  if(hasId){if(!v.idCode)e.idCode=t.required;if(!v.idValue.trim())e.idValue=t.required;if(issuerRequired&&!v.issuer.trim())e.issuer=t.required;}
  if(hasContact){if(!v.use)e.use=t.required;if(!v.contact.trim())e.contact=t.required;}
  if(hasAddress&&!v.line1.trim()&&!v.locality.trim())e.line1=t.needAddress;
  if(!v.cleared)e.cleared=t.required;
  return e;
 };
 const extras=():Extra[]=>{
  if(!codes)return [];
  const make=(kind:AttributeKind,label:string,shown:string,fields:Partial<AttributeForm>):Extra[]=>{
   const body=attributeBody({...EMPTY_FORM,...fields,kind},codes,"");
   return body?[{label,shown,body}]:[];
  };
  return [
   ...(v.alias.trim()?make("ALIAS",t.alias,v.alias,{value:v.alias}):[]),
   ...(hasId?make("IDENTIFIER",t.idValue,v.idValue,{code:v.idCode,issuer:v.issuer,value:v.idValue}):[]),
   ...(hasContact?make("CONTACT",t.contactValue,v.contact,{code:v.use,value:v.contact}):[]),
   ...(hasAddress?make("ADDRESS",t.address,[v.line1,v.locality].filter(Boolean).join(", "),{line1:v.line1,line2:v.line2,locality:v.locality,region:v.region,postalCode:v.postalCode,country:v.country}):[])];
 };
 const send=async()=>{
  if(pending.current)return;
  const language=v.language||lang;
  const payload={legalName:v.name.trim()||null,dateOfBirth:v.birth==="KNOWN"?v.dob:null,estimatedAgeYears:v.birth==="ESTIMATED_AGE"?Number(v.age):null,
   birthInformation:v.birth,language,administrativeSex:v.sex,duplicateReviewCleared:v.cleared};
  // The same values keep the same command id, so a retry after a lost answer cannot register the patient twice.
  const key=JSON.stringify(payload);
  if(command.current?.key!==key)command.current={key,id:crypto.randomUUID()};
  const details=extras();
  pending.current=true;setBusy(true);setFailure("");setDone("");
  try{
   const r=await register({commandId:command.current.id,...payload});
   if(!r.ok){setFailure(t.refused+serverMessage(r.error,lang));return;}
   const id=r.data?.patientId;
   if(!id||!uuid.test(id)){setFailure(t.unconfirmed);return;}
   const missed:string[]=[];
   for(const extra of details){
    const saved=await bff("registry","POST","attributes/"+id,{body:{...extra.body,commandId:crypto.randomUUID()}});
    if(!saved.ok)missed.push(extra.label+": "+extra.shown+" ("+serverMessage(saved.error,lang)+")");
   }
   command.current=null;setV(EMPTY);setErrors({});
   setDone(t.registered+id.slice(0,8));setLastPatientId(id);
   if(missed.length)setFailure(t.partial+missed.join("; "));
   onRegistered(id);
  }finally{pending.current=false;setBusy(false);}
 };
 const submit=(event:FormEvent)=>{
  event.preventDefault();
  const found=validate();setErrors(found);
  if(Object.keys(found).length){setDone("");setFailure(t.check);requestAnimationFrame(()=>form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());return;}
  guard(()=>void send());
 };
 const text=(k:Exclude<keyof Values,"birth"|"cleared">,label:string,opts:{required?:boolean;max?:number;type?:string;hint?:string;wide?:boolean}={})=>
  <Field label={label} lang={lang} required={opts.required} error={errors[k]} hint={opts.hint} wide={opts.wide}>
   <input id={"rg-"+k} type={opts.type??"text"} value={v[k]} maxLength={opts.max??200} max={opts.type==="date"?today:undefined} inputMode={k==="age"?"numeric":undefined} autoComplete="off" spellCheck={false} onChange={e=>set(k)(e.target.value)}/></Field>;
 const choice=(k:"idCode"|"use",label:string,list:GovernedCode[],required:boolean)=>
  <Field label={label} lang={lang} required={required} error={errors[k]}>
   <select id={"rg-"+k} value={v[k]} onChange={e=>set(k)(e.target.value)}><option value="">{t.choose}</option>{list.map(c=><option key={c.codeId} value={c.code}>{lang==="fr"?c.labelFr:c.labelEn}</option>)}</select></Field>;
 return <form ref={form} className="form-stack" noValidate onSubmit={submit} aria-busy={busy||undefined} data-m01-registration="">
  <RequiredNote lang={lang}/>
  <FormSection legend={t.person} columns={2}>
   {text("name",t.name,{hint:t.nameHint,wide:true})}
   {codes&&text("alias",t.alias,{wide:true})}
   <Field label={t.birth} lang={lang} required><select id="rg-birth" value={v.birth} onChange={e=>{set("birth")(e.target.value as Values["birth"]);setErrors(x=>({...x,dob:undefined,age:undefined}));}}><option value="KNOWN">{t.known}</option><option value="ESTIMATED_AGE">{t.estimated}</option><option value="UNKNOWN">{t.unknown}</option></select></Field>
   {v.birth==="KNOWN"&&text("dob",t.dob,{required:true,type:"date"})}
   {v.birth==="ESTIMATED_AGE"&&text("age",t.age,{required:true,max:3})}
   <Field label={t.sex} lang={lang}><select id="rg-sex" value={v.sex} onChange={e=>set("sex")(e.target.value)}><option value="male">{t.male}</option><option value="female">{t.female}</option><option value="other">{t.other}</option><option value="unknown">{t.sexUnknown}</option></select></Field>
   <Field label={t.lang} lang={lang} required><select id="rg-language" value={v.language||lang} onChange={e=>set("language")(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></Field>
  </FormSection>
  {codes===undefined&&<p className="form-note" role="status">{t.loading}</p>}
  {codes===null&&<p className="form-note" role="note">{t.noAttributes}</p>}
  {codes&&<>
   <FormSection legend={t.identifier} columns={2} note={idCodes.length?undefined:t.noIdCodes}>
    {idCodes.length>0&&<>{choice("idCode",t.idCode,idCodes,hasId)}{text("idValue",t.idValue,{required:hasId,max:120})}{text("issuer",t.issuer,{required:issuerRequired,max:120})}</>}
   </FormSection>
   <FormSection legend={t.contact} columns={2} note={useCodes.length?undefined:t.noUseCodes}>
    {useCodes.length>0&&<>{choice("use",t.use,useCodes,hasContact)}{text("contact",t.contactValue,{required:hasContact})}</>}
   </FormSection>
   <FormSection legend={t.address} columns={2}>
    {text("line1",t.line1,{wide:true})}{text("line2",t.line2,{wide:true})}{text("locality",t.locality)}{text("region",t.region)}{text("postalCode",t.postal)}{text("country",t.country)}
   </FormSection>
  </>}
  <FormSection legend={t.health} note={t.healthNote}>
   <div><Link className={ps.secondary} href="/workforce/programmes/exchange/identity"><Link2 size={20} aria-hidden="true"/>{t.healthLink}</Link></div>
  </FormSection>
  <FormSection legend={t.duplicates} note={t.duplicatesNote}>
   <CheckField id="rg-cleared" label={t.cleared} lang={lang} required checked={v.cleared} onChange={set("cleared")} error={errors.cleared}/>
  </FormSection>
  <div role="status" aria-live="polite">{done&&<p>{done}</p>}
   {done&&lastPatientId&&<div className={act.row}>
    <Link className={act.secondary} href={screenPath("M01-S03")} onClick={()=>setPatientHandoff(lastPatientId)}><UserCheck size={18} aria-hidden="true"/>{t.openProfile}</Link>
    <Link className={act.secondary} href={screenPath("M02-S02")} onClick={()=>setPatientHandoff(lastPatientId)}><CalendarPlus size={18} aria-hidden="true"/>{t.bookAppt}</Link>
    <Link className={act.secondary} href={screenPath("M03-S02")} onClick={()=>setPatientHandoff(lastPatientId)}><Siren size={18} aria-hidden="true"/>{t.triageIntake}</Link>
   </div>}
  </div>
  <FormError message={failure}/>
  <FormActions primary={t.submit} primaryClassName={ps.primary} icon={<UserPlus size={20} aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!v.cleared}
   secondary={<button type="button" className={act.secondary} disabled={busy||!dirty} onClick={()=>{setV(EMPTY);setErrors({});setFailure("");setDone("");command.current=null;}}><X size={20} aria-hidden="true"/>{t.clear}</button>}/>
 </form>;
}

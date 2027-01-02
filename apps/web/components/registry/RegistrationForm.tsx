"use client";
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import Link from "next/link";
import {useEffect,useRef,useState,type FormEvent} from "react";
import {facilityToday,showDate} from "../../lib/facility-profile";
import {CalendarPlus,FolderOpen,Link2,ScanSearch,UserCheck,UserPlus,X} from "lucide-react";
import {bff,uuid} from "../../lib/clinical-bff";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {serverMessage,refusedMessage} from "../../lib/clinical/server-message";
import {EMPTY_FORM,activeCodes,attributeBody,type AttributeForm,type AttributeKind,type GovernedCode} from "../../lib/registry/attributes";
import {DOCUMENT_TEXT,NO_DOCUMENT,STANDARD_DOCUMENT_TYPES,documentBody,documentProblem,documentRefusal,isDocument,problemText} from "../../lib/registry/identity-document";
import {useReceptionSettings} from "../dashboards/office/reception-kit";
import {CareConsentNotice} from "../privacy/CareConsentNotice";
import {CheckField,Field,FormActions,FormError,FormSection,RequiredNote,StateMessage} from "../dashboards/kit";
import {ageOf,recordNumber,sexShort} from "../../lib/registry/patient-search";
import {ageLine} from "../../lib/consultation/queue-row-words.mjs";
import ps from "./patient-search.module.css";
import act from "../shared-pickers/actions.module.css";

/** New patient registration. The duplicate check runs against the patient list before anything is created; identifier, contact, address
 *  and other name are then saved on the new record. The identity stays provisional until a second person verifies it. */
type Lang="en"|"fr";
export type RegistrationBody={commandId:string;legalName:string|null;dateOfBirth:string|null;estimatedAgeYears:number|null;birthInformation:"KNOWN"|"ESTIMATED_AGE"|"UNKNOWN";language:string;administrativeSex?:"male"|"female";duplicateReviewCleared:boolean;identityDocumentType?:string;identityDocumentNumber?:string;identityDocumentIssuer?:string;identityDocumentLater?:string};
type Answer={ok:true;data:{patientId:string}}|{ok:false;error:string;status:number};
const dict={
 en:{person:"Identity",name:"Full legal name",nameHint:"As written on the identity document. For a person nobody can name, use Emergency intake instead.",alias:"Other name (alias)",birth:"Birth information",known:"Known",estimated:"Estimated age",unknown:"Unknown",dob:"Date of birth",age:"Estimated age (years)",
  sex:"Sex",male:"Male",female:"Female",sexRequired:"Select the patient's sex: male or female.",lang:"Preferred language",
  identifier:"Identity document",idCode:"Document type",issuer:"Issued by",idValue:"Document number",contact:"Contact (optional)",use:"Whose contact this is",contactValue:"Phone number or email",contactHint:"For a next of kin, choose the matching contact type.",
  address:"Address (optional)",line1:"Address line 1",line2:"Address line 2",locality:"Town or city",region:"Region",postal:"Postal code",country:"Country",choose:"Choose",
  noIdCodes:"This hospital has not approved any document type yet, so only “No document presented” can be chosen. An administrator adds them in the patient identity settings.",noUseCodes:"This hospital has not approved any contact type yet, so no contact can be recorded here. An administrator adds them in the patient identity settings.",
  noAttributes:"Contacts, address and other names cannot be recorded here: your role does not allow it, or they are not set up. You can still register the patient.",loading:"Loading the document and contact types…",
  health:"National Health ID",healthNote:"The national health network (OHN) issues the Health ID; it is never created here. After registration, link the patient's existing Health ID.",healthLink:"Link a Health ID",
  duplicates:"Duplicate check",duplicatesNote:"Before a new record is created, the name and date of birth are compared with the patients already registered.",cleared:"None of these is the same person",clearedNone:"I have asked the patient and they are not registered yet",runCheck:"Check for an existing record",checking:"Checking the patient list…",dupNone:"No registered patient has this name and date of birth.",dupFound:"Patients with this name already exist. Open the record if it is the same person.",dupNoName:"Without a name the list cannot be compared. Ask the patient or the person with them whether a record exists.",dupFailed:"The patient list could not be checked. Use the patient search before you register.",dupFirst:"Run the duplicate check first.",openRecord:"Open record",years:"y",
  submit:"Register patient",busy:"Registering…",clear:"Clear form",
  required:"This field is required.",badDate:"Enter a date that is not in the future.",badAge:"Enter a whole number from 0 to 130.",needAddress:"Enter address line 1 or the town.",check:"Check the marked fields. Nothing was sent.",
  registeredTitle:"Patient registered",registered:"The identity stays provisional until a second staff member verifies it. Record no. ",unnamed:"Patient without a recorded name",openProfile:"Open record",bookAppt:"Book appointment",checkIn:"Check in",refused:"Not saved: ",unconfirmed:"The registration was not confirmed. Keep these values and try again.",
  partial:"The patient is registered, but these details were not saved. Add them in the contact details below, without registering again: "},
 fr:{person:"Identité",name:"Nom légal complet",nameHint:"Tel qu'écrit sur la pièce d'identité. Pour une personne que personne ne peut nommer, utilisez l'admission en urgence.",alias:"Autre nom (alias)",birth:"Information de naissance",known:"Connue",estimated:"Âge estimé",unknown:"Inconnue",dob:"Date de naissance",age:"Âge estimé (années)",
  sex:"Sexe",male:"Masculin",female:"Féminin",sexRequired:"Choisissez le sexe du patient : masculin ou féminin.",lang:"Langue préférée",
  identifier:"Pièce d'identité",idCode:"Type de pièce",issuer:"Délivrée par",idValue:"Numéro de la pièce",contact:"Contact (facultatif)",use:"À qui appartient ce contact",contactValue:"Numéro de téléphone ou courriel",contactHint:"Pour un proche à prévenir, choisissez le type de contact correspondant.",
  address:"Adresse (facultatif)",line1:"Adresse, ligne 1",line2:"Adresse, ligne 2",locality:"Ville",region:"Région",postal:"Code postal",country:"Pays",choose:"Choisir",
  noIdCodes:"Cet hôpital n'a encore approuvé aucun type de pièce : seul « Aucun document présenté » peut être choisi. Un administrateur les ajoute dans les paramètres d'identité des patients.",noUseCodes:"Cet hôpital n'a encore approuvé aucun type de contact : aucun contact ne peut être enregistré ici. Un administrateur les ajoute dans les paramètres d'identité des patients.",
  noAttributes:"Contacts, adresse et autres noms ne peuvent pas être enregistrés ici : votre rôle ne le permet pas ou ils ne sont pas configurés. Vous pouvez quand même enregistrer le patient.",loading:"Chargement des types de pièce et de contact…",
  health:"Identifiant national de santé",healthNote:"Le réseau national de santé (OHN) délivre l'identifiant de santé ; il n'est jamais créé ici. Après l'enregistrement, liez l'identifiant de santé existant du patient.",healthLink:"Lier un identifiant de santé",
  duplicates:"Contrôle des doublons",duplicatesNote:"Avant de créer un dossier, le nom et la date de naissance sont comparés aux patients déjà enregistrés.",cleared:"Aucun de ces patients n'est la même personne",clearedNone:"J'ai demandé au patient : il n'est pas encore enregistré",runCheck:"Vérifier s'il existe déjà un dossier",checking:"Vérification de la liste des patients…",dupNone:"Aucun patient enregistré ne porte ce nom avec cette date de naissance.",dupFound:"Des patients portent déjà ce nom. Ouvrez le dossier s'il s'agit de la même personne.",dupNoName:"Sans nom, la liste ne peut pas être comparée. Demandez au patient ou à son accompagnant si un dossier existe.",dupFailed:"La liste des patients n'a pas pu être vérifiée. Utilisez la recherche de patients avant d'enregistrer.",dupFirst:"Lancez d'abord le contrôle des doublons.",openRecord:"Ouvrir le dossier",years:"ans",
  submit:"Enregistrer le patient",busy:"Enregistrement…",clear:"Effacer le formulaire",
  required:"Ce champ est obligatoire.",badDate:"Saisissez une date non future.",badAge:"Saisissez un nombre entier de 0 à 130.",needAddress:"Saisissez la ligne d'adresse 1 ou la ville.",check:"Vérifiez les champs signalés. Rien n'a été envoyé.",
  registeredTitle:"Patient enregistré",registered:"L'identité reste provisoire jusqu'à sa vérification par un second membre du personnel. N° de dossier ",unnamed:"Patient sans nom renseigné",openProfile:"Ouvrir le dossier",bookAppt:"Prendre rendez-vous",checkIn:"Enregistrer l'arrivée",refused:"Non enregistré : ",unconfirmed:"L'enregistrement n'a pas été confirmé. Conservez ces valeurs et réessayez.",
  partial:"Le patient est enregistré, mais ces informations ne l'ont pas été. Ajoutez-les dans les coordonnées ci-dessous, sans réenregistrer : "}
} as const;
const EMPTY={name:"",alias:"",birth:"KNOWN" as RegistrationBody["birthInformation"],dob:"",age:"",sex:"" as ""|"male"|"female",language:"",
 idCode:"",issuer:"",idValue:"",use:"",contact:"",line1:"",line2:"",locality:"",region:"",postalCode:"",country:"",cleared:false};
type Values=typeof EMPTY;
/** The only two values of biological sex. There is no third option; "not recorded" is an empty value, never a choice. */
export const SEX_CHOICES=["male","female"] as const;
type Errors=Partial<Record<keyof Values,string>>;
type Extra={label:string;shown:string;body:Record<string,string>};
type Match={patientId:string;name:string|null;dob:string|null;sex:string|null};
/** null: not run for the values on screen. A changed name or birth date always sets it back to null. */
type DupCheck=null|"checking"|"failed"|"noName"|Match[];

/**
 * Registers a new patient. Possible doubles are shown first. The same values keep the same command id, so a repeat after a lost answer does not
 * register the person twice.
 */
export function RegistrationForm({lang,register,guard,onRegistered}:{lang:Lang;register:(body:RegistrationBody)=>Promise<Answer>;guard:(proceed:()=>void)=>void;onRegistered:(patientId:string)=>void}){
 const t=dict[lang];
 const [v,setV]=useState<Values>(EMPTY),[errors,setErrors]=useState<Errors>({}),[failure,setFailure]=useState(""),[done,setDone]=useState<{id:string;name:string}|null>(null),[dup,setDup]=useState<DupCheck>(null);
 const booking=useModuleOn("M02"),arrivals=useModuleOn("M03");
 const [busy,setBusy]=useState(false),[codes,setCodes]=useState<GovernedCode[]|null|undefined>(undefined);
 const pending=useRef(false),command=useRef<{key:string;id:string}|null>(null),form=useRef<HTMLFormElement>(null),dupRun=useRef(0);
 useEffect(()=>{let live=true;void bff<{items:GovernedCode[]}>("registry","GET","attribute-codes").then(r=>{if(live)setCodes(r.ok&&Array.isArray(r.data?.items)?r.data.items:null);});return()=>{live=false;};},[]);
 const dirty=JSON.stringify(v)!==JSON.stringify(EMPTY);
 useEffect(()=>{if(!dirty)return;const warn=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue="";};window.addEventListener("beforeunload",warn);return()=>window.removeEventListener("beforeunload",warn);},[dirty]);
 const set=<K extends keyof Values>(k:K)=>(value:Values[K])=>{
  // The duplicate check answers for one name and birth date only: changing either asks for it again.
  const identity=k==="name"||k==="dob"||k==="birth";
  if(identity){dupRun.current++;setDup(null);}
  setV(s=>({...s,[k]:value,...(identity?{cleared:false}:{})}));setErrors(e=>({...e,[k]:undefined}));setDone(null);
 };
 const checkDuplicates=async()=>{
  const name=v.name.trim();
  if(name.length<2||/\d/.test(name)){setDup("noName");return;}
  const run=++dupRun.current;setDup("checking");
  // A new check withdraws the earlier answer: the box is ticked again only after this check has read the register.
  setV(s=>({...s,cleared:false}));
  const dob=v.birth==="KNOWN"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dob)?v.dob:"";
  const r=await bff<{items:{patientId:string}[]}>("registry","POST","search",{body:dob?{legalName:name,dateOfBirth:dob}:{legalName:name}});
  if(run!==dupRun.current)return;
  if(!r.ok||!Array.isArray(r.data?.items)){setDup("failed");return;}
  const found=await Promise.all(r.data.items.slice(0,10).map(async hit=>{
   const d=await bff<{patientId:string;legalName:string|null;dateOfBirth:string|null;administrativeSex?:string|null}>("registry","GET","read/"+hit.patientId);
   return {patientId:hit.patientId,name:d.ok?d.data.legalName:null,dob:d.ok?d.data.dateOfBirth:null,sex:d.ok?d.data.administrativeSex??null:null};
  }));
  if(run===dupRun.current)setDup(found);
 };
 const {identityDocumentRequired,registrationLanguage}=useReceptionSettings();   // m01.reception.identityDocumentType, defaultRegistrationLanguage
 // Without the right to read the hospital's list, the standard types are offered and the service checks the choice.
 const idCodes=codes?activeCodes(codes,"IDENTIFIER"):STANDARD_DOCUMENT_TYPES,useCodes=activeCodes(codes??[],"CONTACT");
 const issuerRequired=!!idCodes.find(c=>c.code===v.idCode)?.issuerRequired;
 // A person whose name is not known cannot be asked for papers: the document is completed later.
 const docLater=v.name.trim()?null:"UNKNOWN_PATIENT" as const,docForm={type:v.idCode,number:v.idValue,issuer:v.issuer};
 const hasId=isDocument(v.idCode),hasContact=!!(v.use||v.contact.trim());
 const hasAddress=[v.line1,v.line2,v.locality,v.region,v.postalCode,v.country].some(x=>x.trim());
 const today=facilityToday();
 const validate=():Errors=>{
  const e:Errors={};
  if(v.birth==="KNOWN"){if(!v.dob)e.dob=t.required;else if(!/^\d{4}-\d{2}-\d{2}$/.test(v.dob)||Number.isNaN(Date.parse(v.dob))||v.dob>today)e.dob=t.badDate;}
  if(v.birth==="ESTIMATED_AGE"){if(!v.age.trim())e.age=t.required;else if(!/^\d{1,3}$/.test(v.age.trim())||Number(v.age)>130)e.age=t.badAge;}
  const missing=documentProblem(docForm,{required:identityDocumentRequired,later:docLater,issuerRequired});
  if(missing)e[missing==="type"?"idCode":missing==="number"?"idValue":"issuer"]=problemText(missing,lang);
  if(hasContact){if(!v.use)e.use=t.required;if(!v.contact.trim())e.contact=t.required;}
  if(hasAddress&&!v.line1.trim()&&!v.locality.trim())e.line1=t.needAddress;
  // Biological sex is male or female and is required at standard registration. The server refuses an empty one;
  // only the emergency and mass casualty registration may leave it empty, to complete later.
  if(!SEX_CHOICES.includes(v.sex as typeof SEX_CHOICES[number]))e.sex=t.sexRequired;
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
   // The identity document goes with the registration itself, never as a separate detail.
   ...(hasContact?make("CONTACT",t.contactValue,v.contact,{code:v.use,value:v.contact}):[]),
   ...(hasAddress?make("ADDRESS",t.address,[v.line1,v.locality].filter(Boolean).join(", "),{line1:v.line1,line2:v.line2,locality:v.locality,region:v.region,postalCode:v.postalCode,country:v.country}):[])];
 };
 const send=async()=>{
  if(pending.current)return;
  const language=v.language||registrationLanguage;
  const payload={legalName:v.name.trim()||null,dateOfBirth:v.birth==="KNOWN"?v.dob:null,estimatedAgeYears:v.birth==="ESTIMATED_AGE"?Number(v.age):null,
   birthInformation:v.birth,language,...(v.sex?{administrativeSex:v.sex}:{}),duplicateReviewCleared:v.cleared,...documentBody(docForm,docLater)};
  // The same values keep the same command id, so a retry after a lost answer cannot register the patient twice.
  const key=JSON.stringify(payload);
  if(command.current?.key!==key)command.current={key,id:uuidV4()};
  const details=extras();
  pending.current=true;setBusy(true);setFailure("");setDone(null);
  try{
   const r=await register({commandId:command.current.id,...payload});
   if(!r.ok){
    if(r.error==="administrative_sex_required"){setErrors(e=>({...e,sex:t.sexRequired}));setFailure(t.check);requestAnimationFrame(()=>form.current?.querySelector<HTMLElement>("#rg-sex")?.focus());return;}
    const doc=documentRefusal(r.error,lang);
    if(doc){const k=doc.field==="type"?"idCode":doc.field==="number"?"idValue":"issuer";setErrors(e=>({...e,[k]:doc.text}));setFailure(t.check);requestAnimationFrame(()=>form.current?.querySelector<HTMLElement>("#rg-"+k)?.focus());return;}
    setFailure(refusedMessage(t.refused,r.error,lang));return;
   }
   const id=r.data?.patientId;
   if(!id||!uuid.test(id)){setFailure(t.unconfirmed);return;}
   const missed:string[]=[];
   for(const extra of details){
    const saved=await bff("registry","POST","attributes/"+id,{body:{...extra.body,commandId:uuidV4()}});
    if(!saved.ok)missed.push(extra.label+": "+extra.shown+" ("+serverMessage(saved.error,lang)+")");
   }
   command.current=null;dupRun.current++;setDup(null);setV(EMPTY);setErrors({});
   setDone({id,name:payload.legalName??t.unnamed});
   if(missed.length)setFailure(t.partial+missed.join("; "));
   onRegistered(id);
  }finally{pending.current=false;setBusy(false);}
 };
 const submit=(event:FormEvent)=>{
  event.preventDefault();
  // Enter in a field submits the form too: without a duplicate check that read the register and was cleared, nothing is sent.
  if(!v.cleared||!Array.isArray(dup)){setDone(null);setFailure(t.dupFirst);return;}
  const found=validate();setErrors(found);
  if(Object.keys(found).length){setDone(null);setFailure(t.check);requestAnimationFrame(()=>form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());return;}
  guard(()=>void send());
 };
 const text=(k:Exclude<keyof Values,"birth"|"cleared">,label:string,opts:{required?:boolean;max?:number;type?:string;hint?:string;wide?:boolean}={})=>
  <Field label={label} lang={lang} required={opts.required} error={errors[k]} hint={opts.hint} wide={opts.wide}>
   <DateInput id={"rg-"+k} type={opts.type??"text"} value={v[k]} maxLength={opts.max??200} max={opts.type==="date"?today:undefined} inputMode={k==="age"?"numeric":undefined} autoComplete="off" spellCheck={false} onChange={e=>set(k)(e.target.value)}/></Field>;
 const choice=(k:"idCode"|"use",label:string,list:readonly Pick<GovernedCode,"code"|"labelEn"|"labelFr">[],required:boolean)=>
  <Field label={label} lang={lang} required={required} error={errors[k]}>
   <select id={"rg-"+k} value={v[k]} onChange={e=>set(k)(e.target.value)}><option value="">{t.choose}</option>{k==="idCode"&&<option value={NO_DOCUMENT}>{DOCUMENT_TEXT[lang].none}</option>}{list.map(c=><option key={c.code} value={c.code}>{lang==="fr"?c.labelFr:c.labelEn}</option>)}</select></Field>;
 return <form ref={form} className={"form-stack "+ps.rgDrawn} noValidate onSubmit={submit} aria-busy={busy||undefined} data-m01-registration="">
  <RequiredNote lang={lang}/>
  <FormSection legend={t.person} columns={2}>
   {text("name",t.name,{hint:t.nameHint,wide:true})}
   {codes&&text("alias",t.alias,{wide:true})}
   <Field label={t.birth} lang={lang} required><select id="rg-birth" value={v.birth} onChange={e=>{set("birth")(e.target.value as Values["birth"]);setErrors(x=>({...x,dob:undefined,age:undefined}));}}><option value="KNOWN">{t.known}</option><option value="ESTIMATED_AGE">{t.estimated}</option><option value="UNKNOWN">{t.unknown}</option></select></Field>
   {v.birth==="KNOWN"&&text("dob",t.dob,{required:true,type:"date"})}
   {v.birth==="ESTIMATED_AGE"&&text("age",t.age,{required:true,max:3})}
   <Field label={t.sex} lang={lang} required error={errors.sex}><select id="rg-sex" value={v.sex} onChange={e=>set("sex")(e.target.value as Values["sex"])}><option value="">{t.choose}</option>{SEX_CHOICES.map(s=><option key={s} value={s}>{t[s]}</option>)}</select></Field>
   <Field label={t.lang} lang={lang} required><select id="rg-language" value={v.language||registrationLanguage} onChange={e=>set("language")(e.target.value)}><option value="en">English</option><option value="fr">Français</option></select></Field>
  </FormSection>
  {codes===undefined&&<p className="form-note" role="status">{t.loading}</p>}
  {codes===null&&<p className="form-note" role="note">{t.noAttributes}</p>}
  {codes!==undefined&&<FormSection legend={t.identifier} columns={2} note={idCodes.length?undefined:t.noIdCodes}>
   {choice("idCode",t.idCode,idCodes,identityDocumentRequired&&!docLater)}{v.idCode!==NO_DOCUMENT&&<>{text("idValue",t.idValue,{required:hasId,max:120})}{text("issuer",t.issuer,{required:issuerRequired,max:120})}</>}
  </FormSection>}
  {codes&&<>
   <FormSection legend={t.contact} columns={2} note={useCodes.length?undefined:t.noUseCodes}>
    {useCodes.length>0&&<>{choice("use",t.use,useCodes,hasContact)}{text("contact",t.contactValue,{required:hasContact,hint:t.contactHint})}</>}
   </FormSection>
   <FormSection legend={t.address} columns={2}>
    {text("line1",t.line1,{wide:true})}{text("line2",t.line2,{wide:true})}{text("locality",t.locality)}{text("region",t.region)}{text("postalCode",t.postal)}{text("country",t.country)}
   </FormSection>
  </>}
  <FormSection legend={t.health} note={t.healthNote}>
   <div><Link className={ps.secondary} href="/workforce/programmes/exchange/identity"><Link2 size={20} aria-hidden="true"/>{t.healthLink}</Link></div>
  </FormSection>
  <FormSection legend={lang==="fr"?"Consentement et photo":"Consent and photo"} note={lang==="fr"?"Le consentement aux soins se note ici dès que le patient est enregistré. La photo et le partage ne sont pas encore connectés.":"Consent for care is recorded here as soon as the patient is registered. The photo and sharing are not connected yet."}>
   <Field label={lang==="fr"?"Photo (facultatif)":"Photo (optional)"} lang={lang} hint={lang==="fr"?"Non connecté : stockage des documents":"Not connected: document store"}><input id="rg-photo" type="file" accept="image/*" disabled/></Field>
   <div className="field-check"><label htmlFor="rg-share"><input id="rg-share" type="checkbox" disabled aria-describedby="rg-share-why"/><span>{lang==="fr"?"Le patient accepte de partager le dossier avec d’autres hôpitaux (Health ID)":"The patient agrees to share the record with other hospitals (Health ID)"}</span></label>
    <span id="rg-share-why" className="form-note">{lang==="fr"?"Non connecté : le partage passe par le lien Health ID d’OHN.":"Not connected: sharing goes through the OHN Health ID link."}</span></div>
  </FormSection>
  <FormSection legend={t.duplicates} note={t.duplicatesNote}>
   <div><button type="button" className={ps.secondary} disabled={busy||dup==="checking"} aria-busy={dup==="checking"||undefined} onClick={()=>void checkDuplicates()}><ScanSearch size={20} aria-hidden="true"/>{t.runCheck}</button></div>
   <div aria-live="polite">
    {dup==="checking"&&<StateMessage kind="loading" message={t.checking}/>}
    {dup==="failed"&&<StateMessage kind="error" message={t.dupFailed}/>}
    {dup==="noName"&&<p className="form-note" role="note">{t.dupNoName}</p>}
    {Array.isArray(dup)&&(dup.length===0?<StateMessage kind="empty" message={t.dupNone}/>:<><p className="form-note" role="note">{t.dupFound}</p>
     <ul className={ps.matches}>{dup.map(m=>{const age=ageLine(ageOf(m.dob),lang);return <li key={m.patientId}>
      <span><strong>{m.name??t.unnamed}</strong><small>{[age,sexShort(m.sex,lang),m.dob?showDate(m.dob,lang,"UTC"):"",recordNumber(m.patientId)].filter(Boolean).join(" · ")}</small></span>
      <Link className={ps.secondary} href={screenPath("M01-S03")} onClick={()=>setPatientHandoff(m.patientId)}><FolderOpen size={20} aria-hidden="true"/>{t.openRecord}</Link></li>;})}</ul></>)}
   </div>
   {/* Only a check that read the register can be cleared: a failed check or a missing name never offers the box. */}
   {Array.isArray(dup)&&<CheckField id="rg-cleared" label={Array.isArray(dup)&&dup.length>0?t.cleared:t.clearedNone} lang={lang} required checked={v.cleared} onChange={set("cleared")}/>}
  </FormSection>
  <div role="status" aria-live="polite">{done&&<StateMessage kind="empty" title={t.registeredTitle+": "+done.name} message={t.registered+recordNumber(done.id)} action={<span className={ps.actions}>
    <Link className={ps.secondary} href={screenPath("M01-S03")} onClick={()=>setPatientHandoff(done.id)}><FolderOpen size={20} aria-hidden="true"/>{t.openProfile}</Link>
    {arrivals&&<Link className={ps.secondary} href={screenPath("M03-S01")} onClick={()=>setPatientHandoff(done.id)}><UserCheck size={20} aria-hidden="true"/>{t.checkIn}</Link>}
    {booking&&<Link className={ps.secondary} href={screenPath("M02-S02")} onClick={()=>setPatientHandoff(done.id)}><CalendarPlus size={20} aria-hidden="true"/>{t.bookAppt}</Link>}
   </span>}/>}</div>
  {/* Kept by the privacy service, and asked as the hospital set it (privacy.careConsentRequired). */}
  {done&&<CareConsentNotice patientId={done.id} lang={lang}/>}
  <FormError message={failure}/>
  {dup===null&&!done&&<p className="form-note" role="note">{t.dupFirst}</p>}
  <FormActions primary={t.submit} primaryClassName={ps.primary} icon={<UserPlus size={20} aria-hidden="true"/>} busy={busy} busyLabel={t.busy} disabled={!v.cleared}
   secondary={<button type="button" className={act.secondary} disabled={busy||!dirty} onClick={()=>{dupRun.current++;setDup(null);setV(EMPTY);setErrors({});setFailure("");setDone(null);command.current=null;}}><X size={20} aria-hidden="true"/>{t.clear}</button>}/>
 </form>;
}

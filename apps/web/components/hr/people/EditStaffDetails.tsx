"use client";
/**
 * "Edit details" of another person's staff file (owner, 28 December 2026): one form in front of the file, in four groups. Whoever keeps or
 * approves staff files uses it (Human Resources, the hospital director, the administrator); one's own file keeps "My profile".
 * Only a group that changed is sent, each with the version that was read; the HR service audits every change and its refusal is shown here,
 * inside the form. Department, job, status, pay and the payment account keep their own approved paths and are shown, not edited.
 */
import {BadgeCheck,Briefcase,Check,Pencil,Phone,User} from "lucide-react";
import {useRef,useState} from "react";
import {call,newKey,type Failure} from "../../../lib/hr/client";
import {errorKey,safetyLabel,translate} from "../../../lib/hr/i18n";
import {paperWord} from "../../../lib/hr/people/staff-history";
import {CONTACT_KEYS,CREDENTIAL_KEYS,CREDENTIAL_KINDS,IDENTITY_KEYS,anythingToSave,credentialBody,detailsBody,emptied,hireDateBody,initialValues,profileBody,type StaffPart,type Values} from "../../../lib/hr/people/staff-edit";
import {InFrontDialog} from "../../dashboards/kit";
import {DateInput} from "../../ui/DateInput";
import {PhoneInput} from "../../ui/PhoneInput";
import {DwField,DwKv} from "../dw/Dw";
import {usePeople} from "./Frame";
import {fmtDate} from "./lists";
import styles from "./people.module.css";

export type EditStaff=StaffPart&{id:string};
type Shown={number:string;job:string;department:string;status:string;grade:string|null};
type Part="identity"|"contact"|"hire"|"credential";

export function EditStaffDetails({open,onClose,staff,profile,credentials,shown,onSaved}:{open:boolean;onClose:()=>void;staff:EditStaff;
 profile:Record<string,unknown>|null;credentials:{id:string;kind:string;title:string;number?:string|null;expiresOn?:string|null;status:string}[];shown:Shown;onSaved:()=>void}){
 const {t,lang,say}=usePeople(),fr=lang==="fr";
 const [base,setBase]=useState<Values>(()=>initialValues(staff,profile));
 const [values,setValues]=useState<Values>(base);
 const [failure,setFailure]=useState<{part:Part;f:Failure}|null>(null),[done,setDone]=useState<Part[]>([]),[busy,setBusy]=useState(false);
 /** The versions move with every part that was saved, so the next part is sent against what the service holds now. */
 const version=useRef(staff.version),cardVersion=useRef(typeof profile?.version==="number"?profile.version as number:0);
 const keys=useRef<Record<Part,string>>({identity:newKey(),contact:newKey(),hire:newKey(),credential:newKey()});
 // Every edit is a new intent: its part gets a new key, and a refusal shown for it goes away.
 const set=(k:string,v:string)=>{setValues(x=>({...x,[k]:v}));setFailure(null);
  const part:Part=(IDENTITY_KEYS as readonly string[]).includes(k)?"identity":(CONTACT_KEYS as readonly string[]).includes(k)?"contact":(CREDENTIAL_KEYS as readonly string[]).includes(k)?"credential":"hire";
  keys.current[part]=newKey();};
 const text=(k:string,label:string,o?:{max?:number;required?:boolean;hint?:string;type?:string})=><DwField label={label} required={o?.required} hint={o?.hint}>
  <input type={o?.type??"text"} value={values[k]??""} maxLength={o?.max??120} onChange={e=>set(k,e.target.value)}/></DwField>;
 const date=(k:string,label:string,disabled?:boolean)=><DwField label={label}><DateInput type="date" value={values[k]??""} disabled={disabled} onChange={e=>set(k,e.target.value)}/></DwField>;
 const phone=(k:string,label:string)=><DwField label={label}><PhoneInput value={values[k]??""} onValueChange={v=>set(k,v)} lang={lang} maxLength={30}/></DwField>;
 const choice=(k:string,label:string,opts:[string,string][])=><DwField label={label}><select value={values[k]??""} onChange={e=>set(k,e.target.value)}>
  <option value="">—</option>{opts.map(o=><option key={o[0]} value={o[0]}>{o[1]}</option>)}</select></DwField>;

 const credential=credentialBody(values),kept=emptied(base,values);
 const PART_WORD:Record<Part,string>={identity:t("Identity","Identité"),contact:t("Contact","Contact"),hire:t("Hire date","Date d’embauche"),credential:t("Licence or diploma","Autorisation ou diplôme")};
 const FIELD_WORD:Record<string,string>={cKind:t("Kind","Nature"),cTitle:t("Title","Intitulé"),cNumber:t("Number","Numéro"),cIssuer:t("Issued by","Délivré par"),cExpires:t("Valid until","Valable jusqu’au")};
 const reason=!anythingToSave(base,values)?t("Nothing is changed yet.","Rien n’est encore modifié.")
  :credential&&"missing" in credential?t("Licence or diploma, fill in: ","Autorisation ou diplôme, à remplir : ")+credential.missing.map(m=>FIELD_WORD[m]??m).join(", ")
  :values.hireKnown!=="0"&&!(values.hire??"").trim()?t("Give the hire date, or tick that it is not known yet.","Indiquez la date d’embauche, ou cochez qu’elle n’est pas encore connue."):null;

 async function save(){
  if(busy||reason)return;
  setBusy(true);setFailure(null);
  let b=base;const saved:Part[]=[];
  const ok=(part:Part,ks:readonly string[])=>{saved.push(part);keys.current[part]=newKey();b={...b,...Object.fromEntries(ks.map(k=>[k,values[k]??""]))};};
  const stop=(part:Part,f:Failure)=>{setBase(b);setDone(d=>[...d,...saved]);setFailure({part,f});setBusy(false);if(saved.length)onSaved();};
  const d=detailsBody(b,values,version.current);
  if(d){
   const r=await call<{version:number}>("POST",`staff/${staff.id}/details`,{key:keys.current.identity,body:d});
   if(!r.ok)return stop("identity",r);
   version.current=r.data.version;ok("identity",IDENTITY_KEYS.filter(k=>(values[k]??"").trim()!==""));
  }
  const h=hireDateBody(b,values,version.current);
  if(h){
   const r=await call<{version:number}>("POST",`staff/${staff.id}/hire-date`,{key:keys.current.hire,body:h});
   if(!r.ok)return stop("hire",r);
   version.current=r.data.version;ok("hire",["hire","hireKnown"]);
  }
  const p=profileBody(b,values,{...(profile??{}),version:cardVersion.current});
  if(p){
   const r=await call<{version:number}>("POST",`staff/${staff.id}/profile`,{key:keys.current.contact,body:p});
   if(!r.ok)return stop("contact",r);
   cardVersion.current=r.data.version;ok("contact",CONTACT_KEYS);
  }
  if(credential&&"body" in credential){
   const r=await call("POST",`staff/${staff.id}/credentials`,{key:keys.current.credential,body:credential.body});
   if(!r.ok)return stop("credential",r);
   saved.push("credential");
  }
  setBusy(false);onSaved();
  say(t("Details saved: ","Coordonnées enregistrées : ")+saved.map(x=>PART_WORD[x]).join(", "));
  onClose();
 }
 const refusal=failure&&<div className={styles.err} role="alert">
  <b>{PART_WORD[failure.part]}: {translate(lang,errorKey(failure.f.code))}</b>
  {failure.f.details.length>0&&<span> {failure.f.details.map(x=>safetyLabel(lang,x)).join(" · ")}</span>}
  {failure.f.code==="stale_version"&&<span> {t("Somebody else changed this file. Close the form, open it again and repeat your change.","Quelqu’un d’autre a modifié ce dossier. Fermez le formulaire, rouvrez-le et refaites votre modification.")}</span>}
  {done.length>0&&<span> {t("Already saved: ","Déjà enregistré : ")+done.map(x=>PART_WORD[x]).join(", ")}.</span>}
 </div>;

 return <InFrontDialog open={open} onClose={onClose} title={t("Edit details","Modifier les informations")} icon={Pencil} lang={lang} busy={busy} size="wide"
  description={`${values.given} ${values.family} · ${shown.number}`}>
  <form className="cx-form" noValidate onSubmit={e=>{e.preventDefault();void save();}}>
   <fieldset className={styles.group}><legend><User aria-hidden="true"/>{t("Identity","Identité")}</legend>
    <div className={styles.fields}>
     {text("given",t("Given name","Prénom"),{required:true})}{text("family",t("Family name","Nom"),{required:true})}
     {choice("sex",t("Sex","Sexe"),[["MALE",t("Male","Masculin")],["FEMALE",t("Female","Féminin")]])}{date("born",t("Date of birth","Date de naissance"))}
     {text("nationality",t("Nationality","Nationalité"),{max:80})}
     {choice("idtype",t("Identity document","Pièce d’identité"),[["NATIONAL_ID_CARD",t("National identity card","Carte nationale d’identité")],["PASSPORT",t("Passport","Passeport")]])}
     {text("idcard",t("Document number","Numéro de la pièce"),{max:40,hint:(base.idcard??"").includes("•")?t("Your job shows only the end of the number. Type the whole number to change it.","Votre poste n’affiche que la fin du numéro. Saisissez le numéro entier pour le changer."):undefined})}
     {choice("marital",t("Marital status","Situation familiale"),[["SINGLE",t("Single","Célibataire")],["MARRIED",t("Married","Marié(e)")],["DIVORCED",t("Divorced","Divorcé(e)")],["WIDOWED",t("Widowed","Veuf, veuve")],["SEPARATED",t("Separated","Séparé(e)")]])}
    </div>
    {kept.length>0&&<p className="fnote" role="status">{t("A field of this group that is emptied keeps its value: type the new value instead.","Un champ de ce groupe qui est vidé garde sa valeur : saisissez plutôt la nouvelle valeur.")}</p>}
   </fieldset>
   <fieldset className={styles.group}><legend><Phone aria-hidden="true"/>{t("Contact","Contact")}</legend>
    <div className={styles.fields}>
     {phone("workPhone",t("Work telephone","Téléphone professionnel"))}{phone("personalPhone",t("Personal telephone","Téléphone personnel"))}
     {text("workEmail",t("Work email","Courriel professionnel"),{max:160,type:"email"})}{text("personalEmail",t("Personal email","Courriel personnel"),{max:160,type:"email"})}
     {text("addressLine",t("Address","Adresse"),{max:200})}{text("city",t("Town","Ville"),{max:80})}
     {text("region",t("Region","Région"),{max:80})}{text("country",t("Country","Pays"),{max:80})}
     {text("emergencyName",t("Emergency contact: name","Personne à prévenir : nom"))}{text("emergencyRelationship",t("Emergency contact: relation","Personne à prévenir : lien"),{max:60})}
     {phone("emergencyPhone",t("Emergency contact: telephone","Personne à prévenir : téléphone"))}
    </div>
   </fieldset>
   <fieldset className={styles.group}><legend><Briefcase aria-hidden="true"/>{t("Employment","Emploi")}</legend>
    <div className={styles.fields}>
     {date("hire",t("Hire date","Date d’embauche"),values.hireKnown==="0")}
     <label className={styles.tick}><input type="checkbox" checked={values.hireKnown==="0"} onChange={e=>set("hireKnown",e.target.checked?"0":"1")}/><span>{t("The hire date is not known yet","La date d’embauche n’est pas encore connue")}</span></label>
    </div>
    <DwKv rows={[[t("Staff ID","Matricule"),shown.number],[t("Department","Service"),shown.department],[t("Job","Poste"),shown.job],[t("Status","Statut"),shown.status],[t("Category","Catégorie"),shown.grade||"—"]]}/>
    <p className="fnote">{t("Shown, not changed here. The staff ID is given once and never changes. Department and job change with “Request a transfer”, the status with Start work, Suspend or Start leaving, the category in Pay, and the payment account and the contract in the Pay tab: each keeps its own approval.",
     "Affiché, non modifié ici. Le matricule est attribué une fois et ne change jamais. Le service et le poste changent par « Demander un transfert », le statut par Prise de service, Suspendre ou Lancer le départ, la catégorie dans la Paie, le compte de paiement et le contrat dans l’onglet Paie : chacun garde sa propre approbation.")}</p>
   </fieldset>
   <fieldset className={styles.group}><legend><BadgeCheck aria-hidden="true"/>{t("Professional","Professionnel")}</legend>
    {credentials.length>0?<DwKv rows={credentials.map((c,i)=>[`${i+1}. ${paperWord(c.kind,fr)} · ${c.title}`,`${c.number||"—"} · ${c.expiresOn?fmtDate(c.expiresOn,lang):"—"} · ${paperWord(c.status,fr)}`] as [string,string])}/>
     :<p className="fnote">{t("No licence, registration or diploma is recorded yet.","Aucune autorisation, inscription ni diplôme n’est encore enregistré.")}</p>}
    <p className="fnote">{t("An entry is never changed afterwards. Add the new or corrected paper below: another person verifies it, and a licence that runs out is renewed from the list of licences.",
     "Une inscription n’est jamais modifiée après coup. Ajoutez ci-dessous la pièce nouvelle ou corrigée : une autre personne la vérifie, et une autorisation qui expire se renouvelle depuis la liste des autorisations.")}</p>
    <div className={styles.fields}>
     {choice("cKind",t("Add: kind","Ajouter : nature"),CREDENTIAL_KINDS.map(k=>[k,paperWord(k,fr)] as [string,string]))}{text("cTitle",t("Title","Intitulé"),{max:160})}
     {text("cNumber",t("Licence or registration number","Numéro d’autorisation ou d’inscription"),{max:80})}{text("cIssuer",t("Issued by","Délivré par"),{max:160})}
     {date("cIssued",t("Issued on","Délivré le"))}{date("cExpires",t("Valid until","Valable jusqu’au"))}
    </div>
   </fieldset>
   {refusal}
   <button type="submit" className="button-primary b wide" disabled={!!reason||busy} aria-describedby={reason?"hrp-edit-reason":undefined}><Check aria-hidden="true"/><span>{t("Save changes","Enregistrer les modifications")}</span></button>
   {reason&&<p id="hrp-edit-reason" className={styles.reason}>{reason}</p>}
  </form>
 </InFrontDialog>;
}

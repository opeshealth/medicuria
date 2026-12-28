"use client";
/** The register of practitioners, with their licences and what each may do. A person is saved under their sign-in ID, which signatures and
   consultation rooms compare with. */
import {Ban,Check,Plus,UserPlus,X} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import type {FormEvent} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {say} from "../../lib/signing/strings";
import {SigningError,clinical,operations} from "../../lib/signing/client";
import {useSigning} from "./Signatures";
import {WorkByJobSetting} from "./WorkByJobSetting";
import {mayRead} from "../../lib/app-shell/viewer-access";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import actions from "../shared-pickers/actions.module.css";
import {facilityInputToIso,FacilityDateTimeInput,Field,FormActions,FormSection,InFrontDisclosure,RequiredNote,StaffPicker} from "../dashboards/kit";
import type {StaffDirectoryEntry} from "../dashboards/kit/SafetyControls";

type Person={practitionerId:string;displayName:string;professionCode:string};
type Credential={credentialId:string;credentialCode:string;issuingBody:string;number:string;validFrom:string;validUntil:string|null;status:string};
type Privilege={grantId:string;credentialId:string|null;privilegeCode:string;validFrom:string;validUntil:string|null;status:string};
type Details=Person&{credentials:Credential[];privileges:Privilege[]};
type SigningRules={settings?:{operativePrivileges?:string[];documentRules?:{authorPrivileges?:string[];countersignPrivileges?:string[]}[]}};
const CODE_PATTERN="[A-Z][A-Z0-9_]{2,63}";
const OTHER="__other__";
const CODE_TEXT={
 en:{other:"Other code (not in the list)",typed:"Code",pick:"Select a code",hint:"Codes already used in this facility. Choose another code only when the list does not contain it; it must be capital letters, digits or _.",none:"No code of this kind is in use yet. Type the code."},
 fr:{other:"Autre code (absent de la liste)",typed:"Code",pick:"Sélectionnez un code",hint:"Codes déjà utilisés dans cet établissement. Choisissez un autre code seulement s'il n'est pas dans la liste ; lettres majuscules, chiffres ou _.",none:"Aucun code de ce type n'est encore utilisé. Saisissez le code."},
};
/** W3-07: choose a code from the facility's code list; typing is a labelled fallback, never the default. */
function CodeChoice({name,label,codes,lang,disabled}:{name:string;label:string;codes:string[];lang:"en"|"fr";disabled?:boolean}){
 const c=CODE_TEXT[lang];
 const [choice,setChoice]=useState(codes.length?"":OTHER);
 const [typed,setTyped]=useState("");
 useEffect(()=>{if(!codes.length)setChoice(OTHER);},[codes.length]);
 const value=choice===OTHER?typed.trim():choice;
 return <>
  {codes.length>0&&<Field label={label} lang={lang} required hint={c.hint}><select required value={choice} disabled={disabled} onChange={e=>setChoice(e.target.value)}>
   <option value="">{c.pick}</option>{codes.map(x=><option key={x} value={x}>{x}</option>)}<option value={OTHER}>{c.other}</option></select></Field>}
  {choice===OTHER&&<Field label={codes.length?c.other:label} lang={lang} required hint={codes.length?undefined:c.none}><input required autoComplete="off" pattern={CODE_PATTERN} maxLength={64} value={typed} disabled={disabled} onChange={e=>setTyped(e.target.value.toUpperCase())}/></Field>}
  <input type="hidden" name={name} value={value}/>
 </>;
}
const NO_SIGNIN={
 en:"This person has no sign-in yet, so they cannot work in the clinical pages. The IT administrator makes the account and HR approves it; then register them here.",
 fr:"Cette personne n'a pas encore de connexion et ne peut donc pas travailler dans les pages cliniques. L'administrateur informatique crée le compte et les RH l'approuvent ; enregistrez-la ensuite ici."};
const QUEUE_TEXT={
 en:{title:"Credentials waiting for a check",loading:"Looking for credentials to check…",none:"No credential is waiting for a check.",open:"Open to check",partial:"Only the first 60 practitioners are searched; choose others from the list below."},
 fr:{title:"Titres en attente de contrôle",loading:"Recherche des titres à contrôler…",none:"Aucun titre n'attend de contrôle.",open:"Ouvrir pour contrôler",partial:"Seuls les 60 premiers praticiens sont parcourus ; choisissez les autres dans la liste ci-dessous."}
} as const;
const BY_JOB_TEXT={
 en:{title:"Work by job, registration not yet verified",on:"The hospital lets staff work by their approved job. Nobody's licence was checked for the acts below: record each registration.",off:"Work by job is off. The acts below were done while it was on.",failed:"The list of work by job could not be read.",unknown:"Name not available",acts:"acts",last:"last",
  ops:{"note.signature":"Note signature","lab.result.decide":"Laboratory result validation","medication.check":"Dose check","medication.witness":"Dose witness","medication.dose.record":"Dose record","medication.dose.correct":"Dose correction"} as Record<string,string>},
 fr:{title:"Exercice selon le poste, inscription non encore vérifiée",on:"L'hôpital autorise le personnel à exercer selon son poste approuvé. Aucune autorisation d'exercer n'a été vérifiée pour les actes ci-dessous : enregistrez chaque inscription.",off:"L'exercice selon le poste est désactivé. Les actes ci-dessous ont été faits lorsqu'il était activé.",failed:"La liste de l'exercice selon le poste n'a pas pu être lue.",unknown:"Nom non disponible",acts:"actes",last:"dernier",
  ops:{"note.signature":"Signature de note","lab.result.decide":"Validation de résultat de laboratoire","medication.check":"Contrôle de dose","medication.witness":"Témoin de dose","medication.dose.record":"Enregistrement de dose","medication.dose.correct":"Correction de dose"} as Record<string,string>}
};
type ByJob={workByJobAllowed:boolean;registrationNotVerified:{practitionerId:string;operation:string;acts:string;lastAt:string}[]};
/** V1214: who worked by job. Shown to those who keep the register, so that each missing registration gets recorded; nothing here says that a licence is valid. */
function WorkByJobList({lang}:{lang:"en"|"fr"}){
 const c=BY_JOB_TEXT[lang],directory=useStaffDirectory();
 const [data,setData]=useState<ByJob|null>(null),[failed,setFailed]=useState(false);
 useEffect(()=>{let live=true;void clinical<ByJob>("settings/work-by-job").then(d=>{if(live)setData(d);}).catch(()=>{if(live)setFailed(true);});return()=>{live=false;};},[]);
 if(failed)return <p role="alert">{c.failed}</p>;
 if(!data||(!data.workByJobAllowed&&data.registrationNotVerified.length===0))return null;
 return <section aria-labelledby="work-by-job-h"><h3 id="work-by-job-h">{c.title}</h3><p>{data.workByJobAllowed?c.on:c.off}</p>
  <ul>{data.registrationNotVerified.map(u=><li key={u.practitionerId+u.operation}>{directory.find(u.practitionerId)?.displayName??c.unknown} · {c.ops[u.operation]??u.operation} · {u.acts} {c.acts} · {c.last} {showTime(u.lastAt)}</li>)}</ul></section>;
}
const uniq=(xs:(string|null|undefined)[])=>[...new Set(xs.filter((x):x is string=>!!x))].sort();
/** A local date and time of the form as an instant, "" when empty, or null when it is not a date. */
const instant=(v:string)=>{if(!v)return "";const d=new Date(facilityInputToIso(v));return Number.isFinite(d.getTime())?d.toISOString():null;};
/** M33-S04: M05 practitioner registry, credentials verified by a second person, and the privileges that rest on them. The server decides who may do what. */
export function PractitionerRegistry(){
 useFacilityProfile();
 const {locale,t,busy,notice,setNotice,run}=useSigning();
 const [people,setPeople]=useState<Person[]|null>(null);
 const [saved,setSaved]=useState(0);
 const [refused,setRefused]=useState("");
 const [selected,setSelected]=useState("");
 const [regStaffId,setRegStaffId]=useState("");
 // The register, the consultation rooms and the signatures all compare with the sign-in id, never with the HR record: only that one is saved.
 const [regPerson,setRegPerson]=useState<StaffDirectoryEntry|null>(null);
 const regRef=regPerson?.userRef??"";
 const pickPerson=(id:string,entry?:StaffDirectoryEntry)=>{setRegStaffId(id);setRegPerson(entry??null);};
 const [detail,setDetail]=useState<Details|null>(null);
 const [ruleCodes,setRuleCodes]=useState<string[]>([]);
 // R-W3-03: credentials that wait for the second person's check, across the registry (first 60 practitioners, read a few at a time).
 const [queue,setQueue]=useState<{person:Person;credential:Credential}[]|null>(null);
 const load=useCallback(async()=>{
  if(!mayRead("staffNames")){setPeople(null);setRefused("noAccess");return;}
  try{setPeople((await clinical<{practitioners:Person[]}>("practitioners/all")).practitioners??[]);setRefused("");}
  catch(e){setPeople(null);setRefused(e instanceof SigningError&&e.status===403?"noAccess":"registryDown");}
 },[]);
 const open=useCallback(async(id:string)=>{
  setSelected(id);setDetail(null);
  if(id)try{setDetail(await clinical<Details>("practitioner/"+id));}catch{setDetail(null);}
 },[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{
  if(!people){setQueue(null);return;}
  let live=true;
  void (async()=>{
   const found:{person:Person;credential:Credential}[]=[];const list=people.slice(0,60);
   for(let i=0;i<list.length&&live;i+=4){
    const batch=await Promise.all(list.slice(i,i+4).map(p=>clinical<Details>("practitioner/"+p.practitionerId).then(d=>({p,d})).catch(()=>null)));
    for(const x of batch)if(x)for(const c of x.d.credentials??[])if(c.status==="UNVERIFIED")found.push({person:x.p,credential:c});
   }
   if(live)setQueue(found);
  })();
  return()=>{live=false;};
 },[people]);
 useEffect(()=>{if(!mayRead("staffNames"))return;void operations<SigningRules>("M31/signing-settings").then(v=>setRuleCodes(uniq([...(v.settings?.operativePrivileges??[]),...(v.settings?.documentRules??[]).flatMap(r=>[...(r.authorPrivileges??[]),...(r.countersignPrivileges??[])])]))).catch(()=>setRuleCodes([]));},[]);
 const send=(route:string,fields:(f:FormData)=>Record<string,unknown>|null,withCommand=true)=>(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const form=e.currentTarget,body=fields(new FormData(form));
  if(!body){setNotice(t.failed+t.invalidDate);return;}
  void run(route+JSON.stringify(body),commandId=>clinical(route,withCommand?{...body,commandId}:body,commandId),t.done).then(async ok=>{if(ok){form.reset();setSaved(n=>n+1);}await load();if(selected)await open(selected);});
 };
 const text=(f:FormData,...names:string[])=>Object.fromEntries(names.map(n=>[n,String(f.get(n)??"").trim()]));
 const dated=(f:FormData,base:Record<string,unknown>)=>{
  const from=instant(String(f.get("validFrom")??"")),until=instant(String(f.get("validUntil")??""));
  if(!from||until===null)return null;
  if(until&&Date.parse(until)<=Date.parse(from))return null;
  return {...base,validFrom:from,...(until?{validUntil:until}:{})};
 };
 const input=(name:string,label:string,more:Record<string,unknown>={})=><Field label={label} lang={locale}><input name={name} required autoComplete="off" {...more}/></Field>;
 const period=<>
  <Field label={t.validFrom} lang={locale} required><FacilityDateTimeInput name="validFrom" required lang={locale}/></Field>
  <Field label={t.validUntil} lang={locale}><FacilityDateTimeInput name="validUntil" lang={locale}/></Field>
 </>;
 const when=(v:string|null)=>v?showTime(v):"—";
 const usable=detail?.credentials.filter(c=>c.status==="VERIFIED")??[];
 // The page notice sits behind an open dialog, so the dialog repeats it next to the form.
 const inDialogNotice=notice?<p className={styles.opsAlert} role="status">{notice}</p>:null;
 const lang=locale==="fr"?"fr":"en";
 const professionCodes=uniq((people??[]).map(p=>p.professionCode));
 const credentialCodes=uniq(detail?.credentials.map(c=>c.credentialCode)??[]);
 const privilegeCodes=uniq([...ruleCodes,...(detail?.privileges.map(p=>p.privilegeCode)??[])]);
 return <section className={styles.opsPanel} aria-labelledby="practitioner-registry" lang={locale}><h2 id="practitioner-registry">{t.registry}</h2><p>{t.registryIntro}</p>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {refused&&<p role="alert">{t[refused]}</p>}
  {people&&<section aria-labelledby="credential-queue-h"><h3 id="credential-queue-h">{QUEUE_TEXT[lang].title}</h3>
   {queue===null?<p role="status">{QUEUE_TEXT[lang].loading}</p>:queue.length===0?<p>{QUEUE_TEXT[lang].none}</p>:
    <ul>{queue.map(q=><li key={q.credential.credentialId}>{q.person.displayName} · {q.credential.credentialCode} · {q.credential.issuingBody} · {when(q.credential.validFrom)}
     {" "}<button type="button" className={actions.secondary} disabled={busy} onClick={()=>{setNotice("");void open(q.person.practitionerId);}}><Check aria-hidden="true"/>{QUEUE_TEXT[lang].open}</button></li>)}</ul>}
   {people.length>60&&<p>{QUEUE_TEXT[lang].partial}</p>}</section>}
  {people&&<><WorkByJobSetting lang={lang} headingLevel={3}/><WorkByJobList lang={lang}/></>}
  {people&&<><Field label={t.practitioners} lang={locale}><select value={selected} disabled={busy} onChange={e=>{setNotice("");void open(e.target.value);}}><option value="">{people.length?t.select:t.noPractitioners}</option>
    {people.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName} · {say(t,p.professionCode)}</option>)}</select></Field>
   <InFrontDisclosure label={t.register} icon={UserPlus} title={t.register} lang={lang} busy={busy} closeSignal={saved}>{inDialogNotice}<form className="form-stack" onSubmit={send("register/new",f=>{const fields=text(f,"practitionerId","displayName","professionCode");return fields.practitionerId?fields:null;})}><RequiredNote lang={locale}/><FormSection legend={t.register} columns={2}>
    <div><StaffPicker id="pr-staff-id" label={t.practitionerId} lang={locale} required value={regStaffId} onChange={pickPerson} error={regPerson&&!regRef?NO_SIGNIN[lang]:null}/><input type="hidden" name="practitionerId" value={regRef}/></div>{input("displayName",t.name,{maxLength:200,disabled:busy})}<CodeChoice name="professionCode" label={t.profession} codes={professionCodes} lang={lang} disabled={busy}/></FormSection><FormActions primary={t.register} busyLabel={t.busy} busy={busy} disabled={!regRef} icon={<UserPlus aria-hidden="true"/>}/></form></InFrontDisclosure></>}
  {detail&&<><h3>{detail.displayName}</h3>
   <h4>{t.credentials}</h4>{detail.credentials.length===0&&<p>{t.none}</p>}
   <ul>{detail.credentials.map(c=><li key={c.credentialId}>{c.credentialCode} · {c.issuingBody} · {c.number} · {when(c.validFrom)} – {when(c.validUntil)} · <strong>{say(t,c.status)}</strong>
    {c.status==="UNVERIFIED"&&<form onSubmit={e=>{const outcome=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value??"REJECTED";send("verify/"+c.credentialId,f=>({...text(f,"evidenceRef"),outcome}),false)(e);}}><fieldset className="form-section" disabled={busy}><legend>{t.checkRef}</legend>
     {input("evidenceRef",t.checkRef,{minLength:8,maxLength:256})}<button type="submit" value="VERIFIED" disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{t.verify}</button><button type="submit" value="REJECTED" className={actions.secondary} disabled={busy} aria-busy={busy||undefined}><X aria-hidden="true"/>{t.refuse}</button></fieldset></form>}
    {!["REVOKED","REJECTED"].includes(c.status)&&<InFrontDisclosure label={t.revoke} icon={Ban} title={t.revoke+" · "+c.credentialCode} description={detail.displayName} size="simple" lang={lang} busy={busy} closeSignal={saved}>{inDialogNotice}<form className="form-stack" onSubmit={send("credential-revoke/"+c.credentialId,f=>text(f,"reasonCode"),false)}><fieldset className="form-section" disabled={busy}><legend>{t.revoke}</legend>
     <CodeChoice name="reasonCode" label={t.reasonCode} codes={[]} lang={lang}/><button type="submit" className={actions.secondary} disabled={busy} aria-busy={busy||undefined}><Ban aria-hidden="true"/>{t.confirmRevoke}</button></fieldset></form></InFrontDisclosure>}</li>)}</ul>
   <InFrontDisclosure label={t.addCredential} icon={Plus} title={t.addCredential} description={detail.displayName} lang={lang} busy={busy} closeSignal={saved}>{inDialogNotice}<form className="form-stack" onSubmit={send("credential/"+detail.practitionerId,f=>dated(f,text(f,"credentialCode","issuingBody","number","evidenceRef")))}><RequiredNote lang={locale}/><fieldset className="form-section" data-columns="2" disabled={busy}><legend>{t.addCredential}</legend>
    <CodeChoice name="credentialCode" label={t.credentialCode} codes={credentialCodes} lang={lang}/>{input("issuingBody",t.body,{maxLength:200})}{input("number",t.number,{maxLength:120})}{input("evidenceRef",t.evidenceRef,{minLength:8,maxLength:256})}{period}<div className="form-actions"><button type="submit" disabled={busy} aria-busy={busy||undefined}><Plus aria-hidden="true"/>{t.addCredential}</button></div></fieldset></form></InFrontDisclosure>
   <h4>{t.privileges}</h4>{detail.privileges.length===0&&<p>{t.none}</p>}
   <ul>{detail.privileges.map(p=><li key={p.grantId}>{p.privilegeCode} · {when(p.validFrom)} – {when(p.validUntil)} · <strong>{say(t,p.status)}</strong>
    {p.status!=="REVOKED"&&<InFrontDisclosure label={t.revoke} icon={Ban} title={t.revoke+" · "+p.privilegeCode} description={detail.displayName} size="simple" lang={lang} busy={busy} closeSignal={saved}>{inDialogNotice}<form className="form-stack" onSubmit={send("privilege-revoke/"+p.grantId,f=>text(f,"reasonCode"),false)}><fieldset className="form-section" disabled={busy}><legend>{t.revoke}</legend><CodeChoice name="reasonCode" label={t.reasonCode} codes={[]} lang={lang}/><button type="submit" className={actions.secondary} disabled={busy} aria-busy={busy||undefined}><Ban aria-hidden="true"/>{t.confirmRevoke}</button></fieldset></form></InFrontDisclosure>}</li>)}</ul>
   {usable.length>0&&<InFrontDisclosure label={t.addPrivilege} icon={Plus} title={t.addPrivilege} description={detail.displayName} lang={lang} busy={busy} closeSignal={saved}>{inDialogNotice}<form className="form-stack" onSubmit={send("privilege/new",f=>dated(f,{...text(f,"privilegeCode","evidenceRef","credentialId"),practitionerId:detail.practitionerId}))}><RequiredNote lang={locale}/><fieldset className="form-section" data-columns="2" disabled={busy}><legend>{t.addPrivilege}</legend>
    <Field label={t.credential} lang={locale}><select name="credentialId" required>{usable.map(c=><option key={c.credentialId} value={c.credentialId}>{c.credentialCode} · {c.number}</option>)}</select></Field>
    <CodeChoice name="privilegeCode" label={t.privilegeCode} codes={privilegeCodes} lang={lang}/>{input("evidenceRef",t.evidenceRef,{minLength:8,maxLength:256})}{period}<div className="form-actions"><button type="submit" disabled={busy} aria-busy={busy||undefined}><Plus aria-hidden="true"/>{t.addPrivilege}</button></div></fieldset></form></InFrontDisclosure>}</>}
 </section>;
}

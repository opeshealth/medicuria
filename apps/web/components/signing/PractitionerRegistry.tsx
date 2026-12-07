"use client";
import {Ban,Check,Plus,UserPlus,X} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import type {FormEvent} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {say} from "../../lib/signing/strings";
import {SigningError,clinical} from "../../lib/signing/client";
import {useSigning} from "./Signatures";
import actions from "../shared-pickers/actions.module.css";
import {FacilityDateTimeInput,Field,FormActions,FormSection,RequiredNote,StaffPicker} from "../dashboards/kit";

type Person={practitionerId:string;displayName:string;professionCode:string};
type Credential={credentialId:string;credentialCode:string;issuingBody:string;number:string;validFrom:string;validUntil:string|null;status:string};
type Privilege={grantId:string;credentialId:string|null;privilegeCode:string;validFrom:string;validUntil:string|null;status:string};
type Details=Person&{credentials:Credential[];privileges:Privilege[]};
/** A local date and time of the form as an instant, "" when empty, or null when it is not a date. */
const instant=(v:string)=>{if(!v)return "";const d=new Date(v);return Number.isFinite(d.getTime())?d.toISOString():null;};
/** M33-S04: M05 practitioner registry, credentials verified by a second person, and the privileges that rest on them. The server decides who may do what. */
export function PractitionerRegistry(){
 useFacilityProfile();
 const {locale,t,busy,notice,setNotice,run}=useSigning();
 const [people,setPeople]=useState<Person[]|null>(null);
 const [refused,setRefused]=useState("");
 const [selected,setSelected]=useState("");
 const [regStaffId,setRegStaffId]=useState("");
 const [detail,setDetail]=useState<Details|null>(null);
 const load=useCallback(async()=>{
  try{setPeople((await clinical<{practitioners:Person[]}>("practitioners/all")).practitioners??[]);setRefused("");}
  catch(e){setPeople(null);setRefused(e instanceof SigningError&&e.status===403?"noAccess":"registryDown");}
 },[]);
 const open=useCallback(async(id:string)=>{
  setSelected(id);setDetail(null);
  if(id)try{setDetail(await clinical<Details>("practitioner/"+id));}catch{setDetail(null);}
 },[]);
 useEffect(()=>{void load();},[load]);
 const send=(route:string,fields:(f:FormData)=>Record<string,unknown>|null,withCommand=true)=>(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const form=e.currentTarget,body=fields(new FormData(form));
  if(!body){setNotice(t.failed+t.invalidDate);return;}
  void run(route+JSON.stringify(body),commandId=>clinical(route,withCommand?{...body,commandId}:body),t.done).then(async ok=>{if(ok)form.reset();await load();if(selected)await open(selected);});
 };
 const text=(f:FormData,...names:string[])=>Object.fromEntries(names.map(n=>[n,String(f.get(n)??"").trim()]));
 const dated=(f:FormData,base:Record<string,unknown>)=>{
  const from=instant(String(f.get("validFrom")??"")),until=instant(String(f.get("validUntil")??""));
  if(!from||until===null)return null;
  if(until&&Date.parse(until)<=Date.parse(from))return null;
  return {...base,validFrom:from,...(until?{validUntil:until}:{})};
 };
 const input=(name:string,label:string,more:Record<string,unknown>={})=><Field label={label} lang={locale}><input name={name} required autoComplete="off" {...more}/></Field>;
 const code={pattern:"[A-Z][A-Z0-9_]{2,63}",maxLength:64};
 const period=<>
  <Field label={t.validFrom} lang={locale} required><FacilityDateTimeInput name="validFrom" required lang={locale}/></Field>
  <Field label={t.validUntil} lang={locale}><FacilityDateTimeInput name="validUntil" lang={locale}/></Field>
 </>;
 const when=(v:string|null)=>v?showTime(v):"—";
 const usable=detail?.credentials.filter(c=>c.status==="VERIFIED")??[];
 return <section className={styles.opsPanel} aria-labelledby="practitioner-registry" lang={locale}><h2 id="practitioner-registry">{t.registry}</h2><p>{t.registryIntro}</p>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {refused&&<p role="alert">{t[refused]}</p>}
  {people&&<><Field label={t.practitioners} lang={locale}><select value={selected} disabled={busy} onChange={e=>{setNotice("");void open(e.target.value);}}><option value="">{people.length?t.select:t.noPractitioners}</option>
    {people.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName} · {say(t,p.professionCode)}</option>)}</select></Field>
   <details><summary>{t.register}</summary><form className="form-stack" onSubmit={send("register/new",f=>{const fields=text(f,"practitionerId","displayName","professionCode");return fields.practitionerId?fields:null;})}><RequiredNote lang={locale}/><FormSection legend={t.register} columns={2}>
    <div><StaffPicker id="pr-staff-id" label={t.practitionerId} lang={locale} required value={regStaffId} onChange={setRegStaffId}/><input type="hidden" name="practitionerId" value={regStaffId}/></div>{input("displayName",t.name,{maxLength:200,disabled:busy})}{input("professionCode",t.profession,{...code,disabled:busy})}</FormSection><FormActions primary={t.register} busyLabel={t.busy} busy={busy} disabled={!regStaffId} icon={<UserPlus aria-hidden="true"/>}/></form></details></>}
  {detail&&<><h3>{detail.displayName}</h3>
   <h4>{t.credentials}</h4>{detail.credentials.length===0&&<p>{t.none}</p>}
   <ul>{detail.credentials.map(c=><li key={c.credentialId}>{c.credentialCode} · {c.issuingBody} · {c.number} · {when(c.validFrom)} – {when(c.validUntil)} · <strong>{say(t,c.status)}</strong>
    {c.status==="UNVERIFIED"&&<form onSubmit={e=>{const outcome=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value??"REJECTED";send("verify/"+c.credentialId,f=>({...text(f,"evidenceRef"),outcome}),false)(e);}}><fieldset className="form-section" disabled={busy}><legend>{t.checkRef}</legend>
     {input("evidenceRef",t.checkRef,{minLength:8,maxLength:256})}<button type="submit" value="VERIFIED" disabled={busy} aria-busy={busy||undefined}><Check aria-hidden="true"/>{t.verify}</button><button type="submit" value="REJECTED" className={actions.secondary} disabled={busy} aria-busy={busy||undefined}><X aria-hidden="true"/>{t.refuse}</button></fieldset></form>}
    {!["REVOKED","REJECTED"].includes(c.status)&&<details><summary>{t.revoke}</summary><form className="form-stack" onSubmit={send("credential-revoke/"+c.credentialId,f=>text(f,"reasonCode"),false)}><fieldset className="form-section" disabled={busy}><legend>{t.revoke}</legend>
     {input("reasonCode",t.reasonCode,code)}<button type="submit" className={actions.secondary} disabled={busy} aria-busy={busy||undefined}><Ban aria-hidden="true"/>{t.confirmRevoke}</button></fieldset></form></details>}</li>)}</ul>
   <details><summary>{t.addCredential}</summary><form className="form-stack" onSubmit={send("credential/"+detail.practitionerId,f=>dated(f,text(f,"credentialCode","issuingBody","number","evidenceRef")))}><RequiredNote lang={locale}/><fieldset className="form-section" data-columns="2" disabled={busy}><legend>{t.addCredential}</legend>
    {input("credentialCode",t.credentialCode,code)}{input("issuingBody",t.body,{maxLength:200})}{input("number",t.number,{maxLength:120})}{input("evidenceRef",t.evidenceRef,{minLength:8,maxLength:256})}{period}<div className="form-actions"><button type="submit" disabled={busy} aria-busy={busy||undefined}><Plus aria-hidden="true"/>{t.addCredential}</button></div></fieldset></form></details>
   <h4>{t.privileges}</h4>{detail.privileges.length===0&&<p>{t.none}</p>}
   <ul>{detail.privileges.map(p=><li key={p.grantId}>{p.privilegeCode} · {when(p.validFrom)} – {when(p.validUntil)} · <strong>{say(t,p.status)}</strong>
    {p.status!=="REVOKED"&&<details><summary>{t.revoke}</summary><form className="form-stack" onSubmit={send("privilege-revoke/"+p.grantId,f=>text(f,"reasonCode"),false)}><fieldset className="form-section" disabled={busy}><legend>{t.revoke}</legend>{input("reasonCode",t.reasonCode,code)}<button type="submit" className={actions.secondary} disabled={busy} aria-busy={busy||undefined}><Ban aria-hidden="true"/>{t.confirmRevoke}</button></fieldset></form></details>}</li>)}</ul>
   {usable.length>0&&<details><summary>{t.addPrivilege}</summary><form className="form-stack" onSubmit={send("privilege/new",f=>dated(f,{...text(f,"privilegeCode","evidenceRef","credentialId"),practitionerId:detail.practitionerId}))}><RequiredNote lang={locale}/><fieldset className="form-section" data-columns="2" disabled={busy}><legend>{t.addPrivilege}</legend>
    <Field label={t.credential} lang={locale}><select name="credentialId" required>{usable.map(c=><option key={c.credentialId} value={c.credentialId}>{c.credentialCode} · {c.number}</option>)}</select></Field>
    {input("privilegeCode",t.privilegeCode,code)}{input("evidenceRef",t.evidenceRef,{minLength:8,maxLength:256})}{period}<div className="form-actions"><button type="submit" disabled={busy} aria-busy={busy||undefined}><Plus aria-hidden="true"/>{t.addPrivilege}</button></div></fieldset></form></details>}</>}
 </section>;
}

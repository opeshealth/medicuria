"use client";
import {Ban,Check,Plus,UserPlus,X} from "lucide-react";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useCallback,useEffect,useState} from "react";
import type {FormEvent} from "react";
import styles from "../../app/workforce/operations/operations.module.css";
import {say} from "../../lib/signing/strings";
import {SigningError,clinical} from "../../lib/signing/client";
import {useSigning} from "./Signatures";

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
  return !from||until===null?null:{...base,validFrom:from,...(until?{validUntil:until}:{})};
 };
 const input=(name:string,label:string,more:Record<string,unknown>={})=><label className={styles.opsField}><span>{label}</span><input name={name} required autoComplete="off" {...more}/></label>;
 const code={pattern:"[A-Z][A-Z0-9_]{2,63}",maxLength:64};
 const period=<>{input("validFrom",t.validFrom,{type:"datetime-local"})}{input("validUntil",t.validUntil,{type:"datetime-local",required:false})}</>;
 const when=(v:string|null)=>v?showTime(v):"—";
 const usable=detail?.credentials.filter(c=>c.status==="VERIFIED")??[];
 return <section className={styles.opsPanel} aria-labelledby="practitioner-registry" lang={locale}><h2 id="practitioner-registry">{t.registry}</h2><p>{t.registryIntro}</p>
  <div role="status" aria-live="polite">{notice&&<p className={styles.opsAlert}>{notice}</p>}</div>
  {refused&&<p role="alert">{t[refused]}</p>}
  {people&&<><label className={styles.opsField}><span>{t.practitioners}</span><select value={selected} disabled={busy} onChange={e=>{setNotice("");void open(e.target.value);}}><option value="">{people.length?t.select:t.noPractitioners}</option>
    {people.map(p=><option key={p.practitionerId} value={p.practitionerId}>{p.displayName} · {p.professionCode}</option>)}</select></label>
   <details><summary>{t.register}</summary><form onSubmit={send("register/new",f=>text(f,"practitionerId","displayName","professionCode"))}><fieldset disabled={busy}>
    {input("practitionerId",t.practitionerId,{pattern:"[0-9a-f\\-]{36}"})}{input("displayName",t.name,{maxLength:200})}{input("professionCode",t.profession,code)}<button type="submit"><UserPlus aria-hidden="true"/>{t.register}</button></fieldset></form></details></>}
  {detail&&<><h3>{detail.displayName}</h3>
   <h4>{t.credentials}</h4>{detail.credentials.length===0&&<p>{t.none}</p>}
   <ul>{detail.credentials.map(c=><li key={c.credentialId}>{c.credentialCode} · {c.issuingBody} · {c.number} · {when(c.validFrom)} – {when(c.validUntil)} · <strong>{say(t,c.status)}</strong>
    {c.status==="UNVERIFIED"&&<form onSubmit={e=>{const outcome=((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement|null)?.value??"REJECTED";send("verify/"+c.credentialId,f=>({...text(f,"evidenceRef"),outcome}),false)(e);}}><fieldset disabled={busy}>
     {input("evidenceRef",t.checkRef,{minLength:8,maxLength:256})}<button type="submit" value="VERIFIED"><Check aria-hidden="true"/>{t.verify}</button><button type="submit" value="REJECTED"><X aria-hidden="true"/>{t.refuse}</button></fieldset></form>}
    {!["REVOKED","REJECTED"].includes(c.status)&&<details><summary>{t.revoke}</summary><form onSubmit={send("credential-revoke/"+c.credentialId,f=>text(f,"reasonCode"),false)}><fieldset disabled={busy}>
     {input("reasonCode",t.reasonCode,code)}<button type="submit"><Ban aria-hidden="true"/>{t.confirmRevoke}</button></fieldset></form></details>}</li>)}</ul>
   <details><summary>{t.addCredential}</summary><form onSubmit={send("credential/"+detail.practitionerId,f=>dated(f,text(f,"credentialCode","issuingBody","number","evidenceRef")))}><fieldset disabled={busy}>
    {input("credentialCode",t.credentialCode,code)}{input("issuingBody",t.body,{maxLength:200})}{input("number",t.number,{maxLength:120})}{input("evidenceRef",t.evidenceRef,{minLength:8,maxLength:256})}{period}<button type="submit"><Plus aria-hidden="true"/>{t.addCredential}</button></fieldset></form></details>
   <h4>{t.privileges}</h4>{detail.privileges.length===0&&<p>{t.none}</p>}
   <ul>{detail.privileges.map(p=><li key={p.grantId}>{p.privilegeCode} · {when(p.validFrom)} – {when(p.validUntil)} · <strong>{say(t,p.status)}</strong>
    {p.status!=="REVOKED"&&<details><summary>{t.revoke}</summary><form onSubmit={send("privilege-revoke/"+p.grantId,f=>text(f,"reasonCode"),false)}><fieldset disabled={busy}>{input("reasonCode",t.reasonCode,code)}<button type="submit"><Ban aria-hidden="true"/>{t.confirmRevoke}</button></fieldset></form></details>}</li>)}</ul>
   {usable.length>0&&<details><summary>{t.addPrivilege}</summary><form onSubmit={send("privilege/new",f=>dated(f,{...text(f,"privilegeCode","evidenceRef","credentialId"),practitionerId:detail.practitionerId}))}><fieldset disabled={busy}>
    <label className={styles.opsField}><span>{t.credential}</span><select name="credentialId" required>{usable.map(c=><option key={c.credentialId} value={c.credentialId}>{c.credentialCode} · {c.number}</option>)}</select></label>
    {input("privilegeCode",t.privilegeCode,code)}{input("evidenceRef",t.evidenceRef,{minLength:8,maxLength:256})}{period}<button type="submit"><Plus aria-hidden="true"/>{t.addPrivilege}</button></fieldset></form></details>}</>}
 </section>;
}

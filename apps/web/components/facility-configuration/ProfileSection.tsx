"use client";
/** Hospital name, address, currency, language and formats. A save names the version it was read from, so two people cannot overwrite each other. */
import {uuidV4} from "../../lib/uuid";
import {PhoneInput} from "../ui/PhoneInput";
import {RefreshCw,RotateCcw,Save,Trash2} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import type {FormEvent} from "react";
import {call,OperationsError} from "../../lib/facility-configuration/api";
import {TEXT} from "../../lib/facility-configuration/facility-settings";
import type {Profile,ProfileChange,ProfileValues} from "../../lib/facility-configuration/facility-settings";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {refreshFacilityProfile,showTime} from "../../lib/facility-profile";
import {Seal} from "../brand/Brand";
import {Badge,CheckField,ConfirmDialog,Field,FormActions,FormError,FormSection,Panel,RequiredNote,StateMessage} from "../dashboards/kit";
import {AREA,PROFILE_FIELDS,fieldWord,fill,person,type Locale,type SectionKey} from "./text";
import {FieldHelp} from "./Explain";
import styles from "./facility-configuration.module.css";

type ProfileSectionKey="profile"|"billing"|"documents";
type Name=keyof ProfileValues;
type Outcome="saved"|"stale"|"denied"|"failed";
const CHOICES:Partial<Record<Name,string[]>>={defaultLanguage:["en","fr"],dateFormat:["DD/MM/YYYY","MM/DD/YYYY","YYYY-MM-DD"],timeFormat:["24H","12H"]};
const LENGTH:Partial<Record<Name,number>>={hospitalName:160,defaultCurrency:3,address:400,phone:40,email:160,city:60,taxNumber:120,authorisationNumber:120,openingHours:120,confidentialityLine:240};
const TEXT_FIELDS:Record<ProfileSectionKey,Name[]>={profile:["hospitalName","defaultLanguage","dateFormat","timeFormat"],billing:["defaultCurrency"],documents:["address","phone","email","city","openingHours","taxNumber","authorisationNumber","confidentialityLine"]};
const same=(a:unknown,b:unknown)=>(a??null)===(b??null);
const fieldsOf=(section:ProfileSectionKey)=>PROFILE_FIELDS[section] as Name[];

export type ProfileStore=ReturnType<typeof useHospitalProfile>;
/** One read of the hospital profile for the three sections that save parts of it. A section saves only its own fields. */
/** The reason the installation script stored with the first version. The record itself is never changed; only its words on screen are. */
const FIRST_SETUP=new Set(["Hospital profile for the demonstration stack"]);
/** Reads the hospital profile, holds the edited copy and saves it with the version read. */
/** `wanted`: a form of the profile is open. Until then nothing is read. */
export function useHospitalProfile(wanted=true){
 const [profile,setProfile]=useState<Profile|null>(null);
 const [draft,setDraft]=useState<ProfileValues|null>(null);
 const [history,setHistory]=useState<ProfileChange[]|null>(null);
 const [problem,setProblem]=useState<"denied"|"failed"|null>(null);
 const command=useRef({content:"",id:""});
 const load=useCallback(async(keep:Name[]=[])=>{
  setProblem(null);
  try{
   const p=await call<Profile>("M29/facility-profile");
   setProfile(p);
   setDraft(old=>{const next={...p.values};if(old)for(const name of keep)(next as Record<string,unknown>)[name]=old[name];return next;});
  }catch(e){const status=e instanceof OperationsError?e.status:0;setProblem(status===401||status===403?"denied":"failed");return;}
  try{setHistory(await call<ProfileChange[]>("M29/facility-profile/history"));}catch{setHistory(null);}
 },[]);
 const asked=useRef(false);
 useEffect(()=>{if(wanted&&!asked.current){asked.current=true;void load();}},[wanted,load]);
 const dirty=(section:ProfileSectionKey)=>!profile||!draft?[]:fieldsOf(section).filter(name=>!same(draft[name],profile.values[name]));
 const set=(patch:Partial<ProfileValues>)=>setDraft(old=>old&&{...old,...patch});
 const reset=(section:ProfileSectionKey)=>{if(profile)set(Object.fromEntries(fieldsOf(section).map(name=>[name,profile.values[name]])) as Partial<ProfileValues>);};
 /** Before the first save every entered value goes together, because the service needs the name and the currency at once. */
 const toSend=(section:ProfileSectionKey):ProfileValues|null=>!profile||!draft?null:!profile.configured?draft:
  {...profile.values,...Object.fromEntries(fieldsOf(section).map(name=>[name,draft[name]]))} as ProfileValues;
 const save=async(section:ProfileSectionKey,reason:string):Promise<Outcome>=>{
  const values=toSend(section);
  if(!profile||!values)return "failed";
  const content=JSON.stringify([profile.version,reason,values]);
  if(command.current.content!==content)command.current={content,id:uuidV4()};
  const others=profile.configured?(["profile","billing","documents"] as ProfileSectionKey[]).filter(s=>s!==section).flatMap(dirty):[];
  try{
   await call<Profile>("M29/facility-profile",{method:"PUT",body:{expectedVersion:profile.version,commandId:command.current.id,reason,values}});
   await load(others);void refreshFacilityProfile();return "saved";
  }catch(e){
   if(e instanceof OperationsError&&e.message==="stale_version"){await load();return "stale";}
   const status=e instanceof OperationsError?e.status:0;
   return status===401||status===403?"denied":"failed";
  }
 };
 return {profile,draft,history,problem,load,dirty,set,reset,toSend,save};
}
export const profileDirty=(store:ProfileStore,section:SectionKey)=>(section==="profile"||section==="billing"||section==="documents")&&store.dirty(section).length>0;

async function readImage(file:File){
 const bytes=new Uint8Array(await file.arrayBuffer());
 let binary="";bytes.forEach(b=>{binary+=String.fromCharCode(b);});
 return btoa(binary);
}

/** The part of the hospital profile that one section owns, as its own form with its own Save. */
export function ProfileSection({section,locale,store}:{section:ProfileSectionKey;locale:Locale;store:ProfileStore}){
 const t=AREA[locale],words=TEXT[locale];
 // Saving needs the right to manage the hospital settings: without it the values are shown, and no form that ends in a refusal.
 const mayChange=useMayRead("hospitalSettings");
 const {profile,draft}=store;
 const [reason,setReason]=useState("");
 const [tried,setTried]=useState(false);
 const [asking,setAsking]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [done,setDone]=useState("");
 if(store.problem==="denied")return <StateMessage kind="denied" message={t.denied}/>;
 if(store.problem==="failed")return <StateMessage kind="error" title={t.unavailable} message={t.unavailableNote}
  action={<button type="button" className="button-secondary" onClick={()=>void store.load()}><RefreshCw aria-hidden="true"/>{t.retry}</button>}/>;
 if(!profile||!draft)return <StateMessage kind="loading" message={t.loadingPage}/>;
 const dirty=store.dirty(section);
 const sending=store.toSend(section)!;
 const shown=(name:Name,value:unknown)=>name.endsWith("Base64")?(value?t.imageSet:t.imageNone):
  value===null||value===undefined||value===""?t.empty:name==="defaultLanguage"?(value==="fr"?"Français":"English"):typeof value==="boolean"?(value?words.yes:words.no):String(value);
 const changedNames=(profile.configured?dirty:(Object.keys(draft) as Name[]).filter(name=>!same(draft[name],profile.values[name]))).filter(name=>!name.endsWith("MediaType"));
 const changes=changedNames.map(name=>fieldWord(name,locale)+": "+shown(name,profile.values[name])+" → "+shown(name,draft[name])).join("; ");
 const nameError=section==="profile"&&!(draft.hospitalName??"").trim()?t.required:null;
 const currencyError=section==="billing"&&!/^[A-Z]{3}$/.test(draft.defaultCurrency??"")?t.currencyBad:null;
 const reasonError=reason.trim().length<3?t.needReason:null;
 const missing=!(sending.hospitalName??"").trim()?t.needName:!(sending.defaultCurrency??"").trim()?t.needCurrency:null;
 const edit=(patch:Partial<ProfileValues>)=>{setDone("");setError("");store.set(patch);};
 const text=(name:Name,value:string)=>edit({[name]:value===""?null:name==="defaultCurrency"?value.toUpperCase():value} as Partial<ProfileValues>);
 const pick=async(kind:"logo"|"seal",file?:File)=>{
  if(!file)return;
  const ok=kind==="logo"?["image/png","image/jpeg"].includes(file.type)&&file.size<=18000:file.type==="image/png"&&file.size<=64000;
  if(!ok){setError(kind==="logo"?words.logoBad:words.sealBad);return;}
  const data=await readImage(file);
  edit(kind==="logo"?{logoMediaType:file.type,logoBase64:data}:{sealMediaType:"image/png",sealBase64:data});
 };
 const submit=(e:FormEvent)=>{
  e.preventDefault();setTried(true);setDone("");
  if(nameError||currencyError||reasonError||missing){setError(nameError||currencyError?t.notSaved:missing??reasonError??"");return;}
  setError("");setAsking(true);
 };
 const confirm=async()=>{
  setBusy(true);
  const outcome=await store.save(section,reason.trim());
  setBusy(false);setAsking(false);
  if(outcome==="saved"){setReason("");setTried(false);setDone(t.savedNote);return;}
  setError(outcome==="stale"?t.stale:outcome==="denied"?t.cannotSave:t.notSaved);
 };
 const label=(name:Name)=>words[name as keyof typeof words]??fieldWord(name,locale);
 const errorOf=(name:Name)=>!tried?null:name==="hospitalName"?nameError:name==="defaultCurrency"?currencyError:null;
 // The area already has these words as its heading; the logo and seal area has two groups, each with its own.
 const legend=section==="documents"?t.printLegend:t.details;
 return <>
  <form className="form-stack" noValidate onSubmit={submit}>
   <p className={styles.note}>{profile.configured?fill(t.lastChange,{who:person(profile.changedBy,t)||t.staff,when:profile.changedAt?showTime(profile.changedAt):"—"}):t.firstSetup}</p>
   {mayChange?<RequiredNote lang={locale}/>:<p className={styles.note} role="note">{t.profileReadOnly}</p>}
   <fieldset className={styles.plainSet} disabled={!mayChange}>
   <FormSection legend={legend} columns={2}>
    {TEXT_FIELDS[section].map(name=><Field key={name} lang={locale} label={label(name)} help={name in CHOICES||name==="defaultCurrency"?<FieldHelp id={name} name={label(name)} locale={locale}/>:undefined} required={name==="hospitalName"||name==="defaultCurrency"} wide={name==="address"||name==="confidentialityLine"} error={errorOf(name)}>
     {CHOICES[name]?<select value={String(draft[name]??"")} onChange={e=>text(name,e.target.value)}>{CHOICES[name]!.map(o=><option key={o} value={o}>{name==="defaultLanguage"?(o==="fr"?"Français":"English"):o}</option>)}</select>:
      name==="phone"?<PhoneInput lang={locale==="fr"?"fr":"en"} value={String(draft[name]??"")} maxLength={LENGTH[name]} onValueChange={v=>text(name,v)}/>:
      <input value={String(draft[name]??"")} maxLength={LENGTH[name]} autoComplete="off" type={name==="email"?"email":"text"} onChange={e=>text(name,e.target.value)}/>}
    </Field>)}
   </FormSection>
   {section==="documents"&&<FormSection legend={t.brandLegend} columns={2}>
    <div className="field">
     <Field lang={locale} label={words.logo} help={<FieldHelp id="logo" name={words.logo} locale={locale}/>}><input type="file" accept="image/png,image/jpeg" onChange={e=>void pick("logo",e.target.files?.[0])}/></Field>
     {draft.logoBase64&&draft.logoMediaType&&<>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.preview} src={"data:"+draft.logoMediaType+";base64,"+draft.logoBase64} alt={t.logoCurrent}/>
      <button type="button" className="button-secondary" onClick={()=>edit({logoMediaType:null,logoBase64:null})}><Trash2 aria-hidden="true"/>{words.removeLogo}</button></>}
    </div>
    <div className="field">
     <Field lang={locale} label={words.seal} help={<FieldHelp id="seal" name={words.seal} locale={locale}/>}><input type="file" accept="image/png" onChange={e=>void pick("seal",e.target.files?.[0])}/></Field>
     <div data-seal-preview={draft.sealBase64?"uploaded":"default"}>
      <p className={styles.note}>{draft.sealBase64?words.sealPreview:words.sealDefault}</p>
      <Seal hospitalName={draft.hospitalName} city={draft.city} sealMediaType={draft.sealMediaType} sealBase64={draft.sealBase64} size={132} id="settings-seal"/>
     </div>
     {draft.sealBase64&&<button type="button" className="button-secondary" onClick={()=>edit({sealMediaType:null,sealBase64:null})}><Trash2 aria-hidden="true"/>{words.removeSeal}</button>}
     <CheckField lang={locale} label={fieldWord("sealWatermark",locale)} help={<FieldHelp id="sealWatermark" name={fieldWord("sealWatermark",locale)} locale={locale}/>} checked={draft.sealWatermark!==false} onChange={checked=>edit({sealWatermark:checked})}/>
    </div>
   </FormSection>}
   </fieldset>
   {dirty.length>0&&<FormSection legend={t.reason}>
    <Field lang={locale} label={t.reason} required hint={t.reasonHint} error={tried?reasonError:null}><input value={reason} minLength={3} maxLength={200} onChange={e=>setReason(e.target.value)}/></Field>
   </FormSection>}
   <FormError message={error||null}/>
   {dirty.length>0&&<Badge tone="warning">{t.changed}</Badge>}
   {mayChange&&<FormActions primary={t.save} busyLabel={t.saving} icon={<Save aria-hidden="true"/>} busy={busy} disabled={dirty.length===0}
    secondary={dirty.length>0?<button type="button" className="button-secondary" disabled={busy} onClick={()=>{store.reset(section);setReason("");setTried(false);setError("");}}><RotateCcw aria-hidden="true"/>{t.discard}</button>:undefined}/>}
   <p className={styles.status} role="status" aria-live="polite">{done}</p>
  </form>
  <ConfirmDialog open={asking} lang={locale} tone="primary" busy={busy} title={t.confirmSave} confirmLabel={t.save} cancelLabel={t.cancel}
   message={fill(t.confirmSaveBody,{section:t[section],changes})} onConfirm={()=>void confirm()} onCancel={()=>setAsking(false)}/>
  {section==="profile"&&<ProfileHistory locale={locale} history={store.history}/>}
 </>;
}

function ProfileHistory({locale,history}:{locale:Locale;history:ProfileChange[]|null}){
 const t=AREA[locale];
 return <Panel title={t.history} headingLevel={3}>
  {history===null?<StateMessage kind="unavailable" message={t.historyFailed}/>:history.length===0?<StateMessage kind="empty" message={t.historyEmpty}/>:
   <div className={styles.tableWrap} role="region" aria-label={t.history} tabIndex={0}><table className={styles.table}>
    <thead><tr><th scope="col">{t.hWhen}</th><th scope="col">{t.hWhat}</th><th scope="col">{t.hReason}</th><th scope="col">{t.hWho}</th></tr></thead>
    <tbody>{history.map(h=><tr key={h.version}>
     <td data-label={t.hWhen}>{/^\d{4}-\d{2}-\d{2}T/.test(h.changedAt)?showTime(h.changedAt):h.changedAt}</td>
     <td data-label={t.hWhat}>{[...new Set(h.changedFields.map(name=>fieldWord(name,locale)))].join(", ")}</td>
     <td data-label={t.hReason}>{FIRST_SETUP.has(h.reason)?(locale==="fr"?"Première mise en place du profil de l’hôpital":"First set-up of the hospital profile"):h.reason}</td><td data-label={t.hWho}>{person(h.changedBy,t)||t.staff}</td></tr>)}</tbody></table></div>}
 </Panel>;
}

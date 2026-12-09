"use client";
import {KeyRound,Plus,Save,Send,Trash2} from "lucide-react";
import {useCallback,useEffect,useRef,useState} from "react";
import type {FormEvent,ReactNode} from "react";
import {Panel,StateMessage} from "../dashboards/kit";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {call,showMoney} from "../../lib/hr/client";
import type {Failure,Result} from "../../lib/hr/client";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {COPY,day,errorText,expired,Facts,KIND_LABEL,label,LoadFailure,StatusBadge} from "./profile-ui";
import type {Contacts,Credential,Employment,Lang} from "./profile-ui";
import {ProfileReviews} from "./ProfileReviews";
import {useSubmit} from "./use-submit";
import styles from "./profile.module.css";

type Mine={linked:boolean;linkRequest?:{id:string;staffNumber:string;status:string;decisionNote?:string|null}|null;
 employment?:Employment;profile?:Contacts|null;credentials?:Credential[];
 pay?:{contract:{employerCode:string;currency:string;payBasis:string;baseAmount:string;effectiveFrom:string;effectiveTo:string|null}|null;accountMask:string|null}};

const page={en:{title:"My profile",intro:"Your own staff record. Only you can edit it here.",
  notLinked:"Your account is not yet linked to a staff record. Enter the staff ID human resources gave you. A second person checks the request before anything is shown.",
  staffNumber:"Staff ID",request:"Request the link",pending:"Link request waiting for human resources. Give them this request code in person:",refused:"Your last link request was refused."},
 fr:{title:"Mon profil",intro:"Votre propre dossier du personnel. Vous seul pouvez le modifier ici.",
  notLinked:"Votre compte n’est pas encore associé à un dossier du personnel. Saisissez le matricule remis par les ressources humaines. Une seconde personne vérifie la demande avant tout affichage.",
  staffNumber:"Matricule",request:"Demander l’association",pending:"Demande en attente auprès des ressources humaines. Communiquez-leur ce code de demande en personne :",refused:"Votre dernière demande d’association a été refusée."}};

export function MyProfile(){
 const [lang]=useShellLanguage();
 const t=COPY[lang],p=page[lang];
 const [state,setState]=useState<Result<Mine>|null>(null);
 const [tick,setTick]=useState(0);
 const [notice,setNotice]=useState("");
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  const control=new AbortController();
  void call<Mine>("GET","me/profile",{signal:control.signal}).then(r=>{if(!control.signal.aborted)setState(r);});
  return()=>control.abort();
 },[tick]);
 const done=(message:string)=>()=>{setNotice(message);reload();};
 const data=state?.ok?state.data:null;
 return <div className={styles.page}>
  <header><h1>{p.title}</h1><p>{p.intro}</p></header>
  {notice&&<p role="status">{notice}</p>}
  {!state&&<StateMessage kind="loading" message={t.loading}/>}
  {state&&!state.ok&&<LoadFailure failure={state} lang={lang} onRetry={()=>{setState(null);reload();}}/>}
  {data&&!data.linked&&<LinkRequest lang={lang} request={data.linkRequest??null} onDone={reload}/>}
  {data?.linked&&data.employment&&<>
   <Panel title={t.employment} description={t.changeHr}>
    <Facts rows={[[t.name,data.employment.givenName+" "+data.employment.familyName],[t.staffNumber,data.employment.staffId??data.employment.staffNumber],
     ...(data.employment.staffId&&data.employment.staffNumber!==data.employment.staffId?[[t.oldNumber,data.employment.staffNumber] as [string,string]]:[]),[t.department,data.employment.departmentName],
     [t.position,data.employment.positionTitle],[t.status,label(data.employment.status,lang)],[t.hired,day(data.employment.hireDate)]]}/>
   </Panel>
   {data.employment.staffId&&<Panel title={t.signin} description={t.signinNote}>
    <p><a className="button-secondary" href="/staff-signin/change-pin"><KeyRound aria-hidden="true"/>{t.changePin}</a></p></Panel>}
   {/* keyed by version: a reload after saving shows what the service stored */}
   <ContactsForm key={data.profile?.version??0} lang={lang} profile={data.profile??null} onDone={done(t.saved)}/>
   <Credentials lang={lang} items={data.credentials??[]} onDone={done}/>
   <Panel title={t.pay} description={t.payNote}>
    {data.pay?.contract?<Facts rows={[[t.employer,data.pay.contract.employerCode],[t.basis,label(data.pay.contract.payBasis,lang)],
      [t.amount,showMoney(data.pay.contract.baseAmount,lang)+" "+data.pay.contract.currency],[t.from,day(data.pay.contract.effectiveFrom)],[t.to,day(data.pay.contract.effectiveTo)]]}/>
     :<p>{t.noContract}</p>}
    <Facts rows={[[t.account,data.pay?.accountMask??t.noAccount]]}/>
   </Panel>
  </>}
  <ProfileReviews lang={lang}/>
 </div>;
}

function LinkRequest({lang,request,onDone}:{lang:Lang;request:Mine["linkRequest"];onDone:()=>void}){
 const p=page[lang];
 const [number,setNumber]=useState("");
 const [missing,setMissing]=useState(false);
 const {busy,failure,send}=useSubmit();
 if(request?.status==="REQUESTED")return <StateMessage kind="unavailable" message={p.pending+" "+request.id.slice(0,8).toUpperCase()+" ("+request.staffNumber+")"}/>;
 function submit(e:FormEvent){
  e.preventDefault();
  if(!number.trim()){setMissing(true);return;}
  setMissing(false);void send("me/account-link",{staffNumber:number.trim().toUpperCase()},onDone);
 }
 return <form className="form-stack" noValidate onSubmit={submit}>
  <p>{p.notLinked}</p>
  {request?.status==="REJECTED"&&<p role="status">{p.refused} {request.decisionNote??""}</p>}
  <RequiredNote lang={lang}/>
  <FormSection legend={p.request}>
   <Field label={p.staffNumber} lang={lang} required error={missing?COPY[lang].required:null}><input value={number} maxLength={32} autoComplete="off" onChange={e=>setNumber(e.target.value)}/></Field>
  </FormSection>
  <FormError message={failure?errorText(failure,lang):null}/>
  <FormActions primary={p.request} icon={<Send aria-hidden="true" className="icon-md"/>} busy={busy}/>
 </form>;
}

const TEXT_KEYS=["preferredName","workPhone","personalPhone","workEmail","personalEmail","addressLine","city","region","country","emergencyName","emergencyRelationship","emergencyPhone"] as const;
type TextKey=typeof TEXT_KEYS[number];
const split=(v:string)=>v.split(",").map(x=>x.trim()).filter(Boolean);

function ContactsForm({lang,profile,onDone}:{lang:Lang;profile:Contacts|null;onDone:()=>void}){
 const t=COPY[lang];
 const [values,setValues]=useState<Record<TextKey,string>>(()=>Object.fromEntries(TEXT_KEYS.map(k=>[k,profile?.[k]??""])) as Record<TextKey,string>);
 const [languages,setLanguages]=useState((profile?.languages??[]).join(", "));
 const [points,setPoints]=useState((profile?.consultationPoints??[]).join(", "));
 const {busy,failure,send}=useSubmit();
 const input=(k:TextKey,text:string,max:number,type="text",autoComplete="off"):ReactNode=><Field label={text} lang={lang}>
  <input type={type} maxLength={max} autoComplete={autoComplete} value={values[k]} onChange={e=>setValues(v=>({...v,[k]:e.target.value}))}/></Field>;
 return <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void send("me/profile",{expectedVersion:profile?.version??0,...values,languages:split(languages),consultationPoints:split(points)},onDone);}}>
  <FormSection legend={t.contacts} columns={2}>
   {input("preferredName",t.preferredName,120)}
   {input("workPhone",t.workPhone,30,"tel")}{input("personalPhone",t.personalPhone,30,"tel","tel")}
   {input("workEmail",t.workEmail,160,"email")}{input("personalEmail",t.personalEmail,160,"email","email")}
  </FormSection>
  <FormSection legend={t.address} columns={2}>
   {input("addressLine",t.addressLine,200,"text","street-address")}{input("city",t.city,80)}{input("region",t.region,80)}{input("country",t.country,80)}
  </FormSection>
  <FormSection legend={t.emergency} columns={2}>
   {input("emergencyName",t.emergencyName,120)}{input("emergencyRelationship",t.relationship,60)}{input("emergencyPhone",t.emergencyPhone,30,"tel")}
  </FormSection>
  <FormSection legend={t.practice} columns={2}>
   <Field label={t.languages} lang={lang} hint={t.languagesHint}><input value={languages} maxLength={400} onChange={e=>setLanguages(e.target.value)}/></Field>
   <Field label={t.points} lang={lang} hint={t.pointsHint}><input value={points} maxLength={1200} onChange={e=>setPoints(e.target.value)}/></Field>
  </FormSection>
  <FormError message={failure?errorText(failure,lang):null}/>
  <FormActions primary={t.save} busyLabel={t.saving} busy={busy} icon={<Save aria-hidden="true" className="icon-md"/>}/>
 </form>;
}

const EMPTY={kind:"LICENCE",title:"",number:"",issuer:"",issuedOn:"",expiresOn:"",documentRef:""};
function Credentials({lang,items,onDone}:{lang:Lang;items:Credential[];onDone:(message:string)=>()=>void}){
 const t=COPY[lang];
 const [draft,setDraft]=useState(EMPTY);
 const [checked,setChecked]=useState(false);
 const add=useSubmit(),withdraw=useSubmit();
 const needsNumber=draft.kind==="LICENCE"||draft.kind==="REGISTRATION",needsIssuer=draft.kind!=="SPECIALITY";
 const need=(required:boolean,v:string)=>checked&&required&&!v.trim()?t.required:null;
 const set=(k:keyof typeof EMPTY)=>(e:{target:{value:string}})=>setDraft(d=>({...d,[k]:e.target.value}));
 function submit(e:FormEvent){
  e.preventDefault();setChecked(true);
  if(!draft.title.trim()||needsNumber&&!draft.number.trim()||needsIssuer&&!draft.issuer.trim())return;
  void add.send("me/credentials",{...draft,issuedOn:draft.issuedOn||null,expiresOn:draft.expiresOn||null},()=>{setDraft(EMPTY);setChecked(false);onDone(t.added)();});
 }
 return <>
  <Panel title={t.credentials} description={t.credentialsNote}>
   {items.length===0?<p>{t.noCredentials}</p>:<ul className={styles.list}>{items.map(c=><li key={c.id} className={styles.item}>
    <div className={styles.head}><strong>{c.title}</strong><StatusBadge status={c.status} lang={lang}/>{expired(c)&&<StatusBadge status={t.expired} lang={lang}/>}</div>
    <Facts rows={[[t.kind,KIND_LABEL[c.kind]?.[lang]],[t.number,c.number],[t.issuer,c.issuer],[t.issuedOn,day(c.issuedOn)],[t.expiresOn,day(c.expiresOn)],[t.documentRef,c.documentRef]]}/>
    {c.decisionNote&&<p>{t.note}: {c.decisionNote}</p>}
    {c.status!=="WITHDRAWN"&&<div className={styles.actions}><button type="button" className={styles.secondary} disabled={withdraw.busy}
     onClick={()=>void withdraw.send("me/credentials/"+c.id+"/withdraw",{expectedVersion:c.version},onDone(""))}><Trash2 aria-hidden="true" className="icon-md"/>{t.withdraw}</button></div>}
   </li>)}</ul>}
   <FormError message={withdraw.failure?errorText(withdraw.failure,lang):null}/>
  </Panel>
  <form className="form-stack" noValidate onSubmit={submit}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.addCredential} columns={2}>
    <Field label={t.kind} lang={lang} required><select value={draft.kind} onChange={set("kind")}>{Object.entries(KIND_LABEL).map(([k,v])=><option key={k} value={k}>{v[lang]}</option>)}</select></Field>
    <Field label={t.title} lang={lang} required error={need(true,draft.title)}><input value={draft.title} maxLength={160} onChange={set("title")}/></Field>
    <Field label={t.number} lang={lang} required={needsNumber} error={need(needsNumber,draft.number)}><input value={draft.number} maxLength={80} onChange={set("number")}/></Field>
    <Field label={t.issuer} lang={lang} required={needsIssuer} error={need(needsIssuer,draft.issuer)}><input value={draft.issuer} maxLength={160} onChange={set("issuer")}/></Field>
    <Field label={t.issuedOn} lang={lang}><input type="date" value={draft.issuedOn} onChange={set("issuedOn")}/></Field>
    <Field label={t.expiresOn} lang={lang}><input type="date" value={draft.expiresOn} min={draft.issuedOn||undefined} onChange={set("expiresOn")}/></Field>
    <Field label={t.documentRef} lang={lang}><input value={draft.documentRef} maxLength={120} onChange={set("documentRef")}/></Field>
   </FormSection>
   <FormError message={add.failure?errorText(add.failure,lang):null}/>
   <FormActions primary={t.addCredential} busy={add.busy} icon={<Plus aria-hidden="true" className="icon-md"/>}/>
  </form>
 </>;
}

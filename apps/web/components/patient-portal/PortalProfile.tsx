"use client";
/**
 * "My profile" of the patient portal (drawing 20, profile add-on; opened from the person at the top). Tabs as drawn:
 * My details, Contacts, then Insurance and Consents and family for a patient or People I act for for a proxy, Documents,
 * Security and Preferences. Values the hospital keeps elsewhere are never invented here: each "Request a change" sends a
 * request to the hospital (POST /me/profile/requests), listed under "My requests to the hospital" with Cancel while pending.
 */
import {useState} from "react";
import Link from "next/link";
import {UserPen} from "lucide-react";
import {Btn,Card,DrawnForm,Empty,FormField,Head,Kv,Pill} from "./portal-kit";
import {StateView,useLoad,type Ctx} from "./portal-core";
import {InFrontDialog} from "../dashboards/kit";
import {Dw20} from "../drawn/Dw20";
import {portalTime} from "../../lib/patient-portal/portal-time.mjs";

type Tab="overview"|"contacts"|"cover"|"consent"|"people"|"documents"|"security"|"prefs";
type Profile={accountId:string;accessNumber:string;status:string;since:string;actsForOthers:boolean};
type Req={id:string;fieldCode:string;newText:string;state:string;version:number;decisionReason?:string|null;createdAt:string};
type Field="IDENTITY"|"CONTACT"|"EMERGENCY_CONTACT"|"INSURANCE"|"PROXY_END"|"PIN_CHANGE";
type Sess={id:string;device:string;lastSeen:string;current:boolean};
type Consent={consentCode:"CARE_TEAM_READ"|"SMS_MESSAGES"|"FAMILY_SHARING";given:boolean;changedAt:string|null};
const W={
 en:{title:"My profile",tabs:{overview:"My details",contacts:"Contacts",cover:"Insurance",consent:"Consents and family",people:"People I act for",documents:"Documents",security:"Security",prefs:"Preferences"},
  identity:"Identity",access:"Access number",healthId:"Health ID",ohn:"Issued by OHN; the hospital links it",since:"Account since",change:"Request a change",
  myIdentity:"My identity details",contact:"My contact details",ice:"Emergency contact",myIce:"My emergency contact",onFile:"Kept by the hospital. Ask for a change and the hospital updates it.",
  cover:"My insurance",reportChange:"Report a change",consents:"My consents",consentCol:"Consent",given:"Given",notGiven:"Not given",give:"Give",withdraw:"Withdraw",cons:{CARE_TEAM_READ:"Care team can read my record",SMS_MESSAGES:"Messages by SMS",FAMILY_SHARING:"Share with a family member"},
  addFamily:"Ask to add a family member",people:"People I act for",endAccess:"Ask to end this access",docs:"My documents",openDocs:"Open my documents",card:"Patient card",
  security:"Sign-in",pinNo:"The registration desk resets your PIN after checking who you are; your PIN is never typed here.",changePin:"Change PIN",pinAsk:"I want to change my sign-in PIN",sessions:"Open sessions",device:"Device",lastUsed:"Last used",thisOne:"This one",signOut:"Sign out",noSessions:"No other open session.",prefs:"Language and notifications",openPrefs:"Open preferences",
  requests:"My requests to the hospital",sent:"Sent",request:"Request",state:"State",cancel:"Cancel",newValue:"New value or correction",reason:"Reason",send:"Send request",
  second:"The hospital checks it before anything changes.",none:"No request.",fields:{IDENTITY:"Identity",CONTACT:"Contact details",EMERGENCY_CONTACT:"Emergency contact",INSURANCE:"Insurance",PROXY_END:"End of my access",PIN_CHANGE:"PIN change"},
  states:{PENDING:"Waiting for approval",DONE:"Approved",REFUSED:"Refused",CANCELLED:"Cancelled"}},
 fr:{title:"Mon profil",tabs:{overview:"Mes informations",contacts:"Contacts",cover:"Assurance",consent:"Consentements et proches",people:"Personnes représentées",documents:"Documents",security:"Sécurité",prefs:"Préférences"},
  identity:"Identité",access:"Numéro d’accès",healthId:"Health ID",ohn:"Délivré par OHN ; l’hôpital le relie",since:"Compte depuis",change:"Demander une modification",
  myIdentity:"Mes données d’identité",contact:"Mes coordonnées",ice:"Personne à prévenir",myIce:"Ma personne à prévenir",onFile:"Gardé par l’hôpital. Demandez une modification et l’hôpital la fait.",
  cover:"Mon assurance",reportChange:"Signaler un changement",consents:"Mes consentements",consentCol:"Consentement",given:"Donné",notGiven:"Non donné",give:"Donner",withdraw:"Retirer",cons:{CARE_TEAM_READ:"L’équipe soignante peut lire mon dossier",SMS_MESSAGES:"Messages par SMS",FAMILY_SHARING:"Partage avec un proche"},
  addFamily:"Demander l’ajout d’un proche",people:"Personnes représentées",endAccess:"Demander la fin de cet accès",docs:"Mes documents",openDocs:"Ouvrir mes documents",card:"Carte patient",
  security:"Connexion",pinNo:"L’accueil réinitialise votre PIN après avoir vérifié votre identité ; votre PIN n’est jamais saisi ici.",changePin:"Changer le PIN",pinAsk:"Je souhaite changer mon PIN de connexion",sessions:"Sessions ouvertes",device:"Appareil",lastUsed:"Dernière activité",thisOne:"Celle-ci",signOut:"Déconnecter",noSessions:"Aucune autre session ouverte.",prefs:"Langue et notifications",openPrefs:"Ouvrir les préférences",
  requests:"Mes demandes à l’hôpital",sent:"Envoyé",request:"Demande",state:"État",cancel:"Annuler",newValue:"Nouvelle valeur ou correction",reason:"Motif",send:"Envoyer la demande",
  second:"L’hôpital vérifie avant tout changement.",none:"Aucune demande.",fields:{IDENTITY:"Identité",CONTACT:"Coordonnées",EMERGENCY_CONTACT:"Personne à prévenir",INSURANCE:"Assurance",PROXY_END:"Fin de mon accès",PIN_CHANGE:"Changement de PIN"},
  states:{PENDING:"En attente d’approbation",DONE:"Approuvé",REFUSED:"Refusé",CANCELLED:"Annulé"}}
};
const TAB_ICON:Record<Tab,string>={overview:"user",contacts:"phone",cover:"shield-check",consent:"users",people:"users",documents:"files",security:"lock",prefs:"settings"};

/** The patient's own profile. A person acting for a patient sees whom they act for, and not the patient's cover or consents. */
export function SProfileScreen({c,proxies}:{c:Ctx;proxies:{id:string;name:string;relationship:string}[]}){
 const {lang}=c;const w=W[lang];
 const proxy=c.role==="proxy";
 const tabs:Tab[]=["overview","contacts",...(proxy?["people"] as Tab[]:["cover","consent"] as Tab[]),"documents","security","prefs"];
 const [tab,setTab]=useState<Tab>("overview");
 const p=useLoad<Profile>("profile","");const rq=useLoad<Req[]>("profile/requests","");const cs=useLoad<Consent[]>("consents","",{},!proxy);const ss=useLoad<Sess[]>("sessions","",{},tab==="security");
 const [asking,setAsking]=useState<{field:Field;label:string}|null>(null);
 const [f,setF]=useState({text:"",why:""});const [err,setErr]=useState("");
 const ask=(field:Field,label:string)=><Btn icon="pencil" label={w.change} disabled={c.busy||c.offline} onClick={()=>{setF({text:"",why:""});setErr("");setAsking({field,label});}}/>;
 const reqs=rq.data??[];
 const pending=reqs.length>0&&<Card title={w.requests}>
  <div className="cx-tb"><table className="list-rows" aria-label={w.requests}>
   <thead><tr><th scope="col">{w.sent}</th><th scope="col">{w.request}</th><th scope="col">{w.state}</th><th scope="col"><span className="visually-hidden">{w.cancel}</span></th></tr></thead>
   <tbody>{reqs.map(q=><tr key={q.id}><td data-time>{portalTime(q.createdAt,lang,c.zone)}</td><td><b>{w.fields[q.fieldCode as Field]??q.fieldCode}</b>: {q.newText}</td>
    <td><Pill tone={q.state==="DONE"?"ok":q.state==="PENDING"?"warn":q.state==="REFUSED"?"urg":"rou"}>{w.states[q.state as keyof typeof w.states]??q.state}</Pill></td>
    <td>{q.state==="PENDING"&&<Btn icon="x" label={w.cancel} disabled={c.busy||c.offline} onClick={async()=>{if(await c.act("profile/requests/"+q.id+"/cancel",{expectedVersion:q.version}))void rq.reload(true);}}/>}</td></tr>)}</tbody></table></div></Card>;
 const d=p.data;
 const body=tab==="overview"?<Card title={w.identity}>
   <Kv rows={[[w.access,d?.accessNumber??"—"],...(proxy?[]:[[w.healthId,w.ohn] as [string,string]]),[w.since,d?.since?portalTime(d.since,lang,c.zone):"—"]]}/>
   <div className="cx-row">{ask("IDENTITY",w.myIdentity)}<Link className="button-secondary b" href={"/portal/documents?lang="+lang}>{w.card}</Link></div></Card>
  :tab==="contacts"?<><Card title={w.contact}><p className="fnote">{w.onFile}</p><div className="cx-row">{ask("CONTACT",w.contact)}</div></Card>
   <Card title={w.ice}><p className="fnote">{w.onFile}</p><div className="cx-row">{ask("EMERGENCY_CONTACT",w.myIce)}</div></Card></>
  :tab==="cover"?<Card title={w.cover}><p className="fnote">{w.onFile}</p><div className="cx-row"><Btn icon="pencil" label={w.reportChange} disabled={c.busy||c.offline} onClick={()=>{setF({text:"",why:""});setErr("");setAsking({field:"INSURANCE",label:w.cover});}}/></div></Card>
  :tab==="consent"?<Card title={w.consents}><StateView phase={cs.phase} code={cs.code} t={c.t} onRetry={()=>void cs.reload()}/>
   {cs.data&&<div className="cx-tb"><table className="list-rows" aria-label={w.consents}><thead><tr><th scope="col">{w.consentCol}</th><th scope="col">{w.state}</th><th scope="col"><span className="visually-hidden">{w.give}</span></th></tr></thead>
    <tbody>{cs.data.map(x=><tr key={x.consentCode}><td data-primary>{w.cons[x.consentCode]}</td><td><Pill tone={x.given?"ok":"rou"}>{x.given?w.given:w.notGiven}</Pill></td>
     <td data-action><Btn icon={x.given?"x":"check"} label={x.given?w.withdraw:w.give} disabled={c.busy||c.offline} onClick={async()=>{if(await c.act("consents",{consentCode:x.consentCode,given:!x.given}))void cs.reload(true);}}/></td></tr>)}</tbody></table></div>}
   <div className="cx-row"><Btn icon="user-plus" label={w.addFamily} onClick={()=>c.go("family")}/></div></Card>
  :tab==="people"?<Card title={w.people}>{proxies.length===0?<Empty icon="users">{w.none}</Empty>:
   <div className="cx-tb"><table className="list-rows" aria-label={w.people}><tbody>{proxies.map(x=><tr key={x.id}><td data-primary>{x.name}</td><td>{x.relationship||"—"}</td>
    <td data-action><Btn icon="x" label={w.endAccess} disabled={c.busy||c.offline} onClick={()=>{setF({text:x.name,why:""});setErr("");setAsking({field:"PROXY_END",label:w.endAccess});}}/></td></tr>)}</tbody></table></div>}</Card>
  :tab==="documents"?<Card title={w.docs}><div className="cx-row"><Link className="button-primary b" href={"/portal/documents?lang="+lang}>{w.openDocs}</Link></div></Card>
  :tab==="security"?<><Card title={w.security}><Kv rows={[[w.access,d?.accessNumber??"—"],["PIN","••••"]]}/><p className="fnote">{w.pinNo}</p>
    <div className="cx-row"><Btn primary icon="lock" label={w.changePin} disabled={c.busy||c.offline||reqs.some(q=>q.fieldCode==="PIN_CHANGE"&&q.state==="PENDING")} onClick={async()=>{if(await c.act("profile/requests",{fieldCode:"PIN_CHANGE",newText:w.pinAsk,reason:null}))void rq.reload(true);}}/></div></Card>
   <Card title={w.sessions}><StateView phase={ss.phase} code={ss.code} t={c.t} onRetry={()=>void ss.reload()}/>
    {ss.data&&(ss.data.length===0?<Empty icon="lock">{w.noSessions}</Empty>:<div className="cx-tb"><table className="list-rows" aria-label={w.sessions}>
     <thead><tr><th scope="col">{w.device}</th><th scope="col">{w.lastUsed}</th><th scope="col"><span className="visually-hidden">{w.signOut}</span></th></tr></thead>
     <tbody>{ss.data.map(x=><tr key={x.id}><td data-primary>{x.device}</td><td data-time>{portalTime(x.lastSeen,lang,c.zone)}</td>
      <td data-action>{x.current?<Pill tone="ok">{w.thisOne}</Pill>:<Btn icon="logout" label={w.signOut} disabled={c.busy||c.offline} onClick={async()=>{if(await c.act("sessions/"+x.id+"/end",{}))void ss.reload(true);}}/>}</td></tr>)}</tbody></table></div>)}</Card></>
  :<Card title={w.prefs}><div className="cx-row"><Btn primary icon="settings" label={w.openPrefs} onClick={()=>c.go("S09")}/></div></Card>;
 return <>
  <Head icon="user" title={w.title} sub={d?.accessNumber}/>
  <StateView phase={p.phase} code={p.code} t={c.t} onRetry={()=>void p.reload()}/>
  <div className="cx-tabs" role="tablist" aria-label={w.title}>{tabs.map(k=><Btn key={k} icon={TAB_ICON[k]} label={w.tabs[k]} pressed={tab===k} onClick={()=>setTab(k)}/>)}</div>
  {body}
  {pending}
  <InFrontDialog open={!!asking} onClose={()=>setAsking(null)} lang={lang} busy={c.busy} dirty={!!f.text||!!f.why} icon={UserPen} initialFocus="close" title={asking?.label??w.change}>
   <Dw20><DrawnForm okLabel={w.send} okIcon="send" busy={c.busy} disabled={c.offline} intro={w.second} onSubmit={async()=>{
    if(!asking)return;if(f.text.trim().length<2){setErr(w.newValue);return;}setErr("");
    if(await c.act("profile/requests",{fieldCode:asking.field,newText:f.text.trim(),reason:f.why.trim()||null})){setAsking(null);void rq.reload(true);}}}>
    <FormField label={w.newValue} required error={err||undefined}><textarea required maxLength={2000} rows={4} value={f.text} onChange={e=>setF(y=>({...y,text:e.target.value}))}/></FormField>
    <FormField label={w.reason}><input maxLength={500} autoComplete="off" value={f.why} onChange={e=>setF(y=>({...y,why:e.target.value}))}/></FormField>
   </DrawnForm></Dw20>
  </InFrontDialog>
 </>;
}

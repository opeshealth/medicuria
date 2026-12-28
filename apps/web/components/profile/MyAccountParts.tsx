"use client";
/**
 * The parts of My profile that belong to the account: own rights, signature, recent activity, notices and sign-ins.
 * Every read answers for the signed-in person only; none takes a staff id. The doctor's drawn profile uses the same reads.
 */
import {Activity,BadgeCheck,Bell,PenLine,ShieldCheck} from "lucide-react";
import {useContext} from "react";
import catalog from "../../lib/app-shell/catalog.json";
import {ViewerAccess} from "../../lib/app-shell/viewer-access";
import {activityWords,isReading,OWN_ACTIVITY_URL,parseOwnActivity} from "../../lib/clinical/own-activity";
import type {ActivityItem} from "../../lib/clinical/own-activity";
import {CAP_WORDS} from "../../lib/clinical/right-words";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {parseSignIns} from "../../lib/identity-and-access/sign-ins.mjs";
import {useJsonRead} from "../dashboards/doctor/DrawnMore";
import {Page} from "../dashboards/doctor/drawn/Kit";
import {SignerKeys} from "../dashboards/doctor/drawn/SignerKeys";
import {Badge,Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import {M37PrefToggles} from "../notifications/M37PrefToggles";
import {COPY,Facts} from "./profile-ui";
import type {Credential,Employment,Lang} from "./profile-ui";
import styles from "./profile.module.css";
import {jobTitle} from "../../lib/service-names";

const copy={
 en:{rights:"What you are allowed to do",rightsNote:"As the hospital granted it to your jobs. The administrator changes it.",areas:"Work areas you can open",care:"In patient care",
  stamp:"Printed under the documents you sign",name:"Name",licence:"Licence",signature:"Signature",
  activity:"My recent activity",activityNote:"What you recorded in care, nursing and the laboratory, newest first. Nobody else's actions are shown.",when:"When",what:"What",activityFailed:"Your recent activity could not be read. Try again later.",
  notices:"Notifications",noticesNote:"Saved with your account. Urgent and critical messages always reach you.",
  signIns:"Last sign-ins and devices",device:"Device",address:"Address",result:"Result",ok:"Signed in",refused:"Refused",none:"No sign-in is recorded yet.",reading:"Reading…",
  failed:"Your last sign-ins could not be read. Try again later.",check:"If you see a sign-in that was not you, change your PIN and tell IT."},
 fr:{rights:"Ce que vous êtes autorisé à faire",rightsNote:"Tel que l’hôpital l’a accordé à vos emplois. L’administrateur le modifie.",areas:"Espaces que vous pouvez ouvrir",care:"Dans les soins aux patients",
  stamp:"Imprimé sous les documents que vous signez",name:"Nom",licence:"Autorisation",signature:"Signature",
  activity:"Mon activité récente",activityNote:"Ce que vous avez enregistré dans les soins et au laboratoire, le plus récent d’abord. Les actions des autres ne sont pas affichées.",when:"Quand",what:"Quoi",activityFailed:"Votre activité récente n’a pas pu être lue. Réessayez plus tard.",
  notices:"Notifications",noticesNote:"Enregistré avec votre compte. Les messages urgents et critiques vous parviennent toujours.",
  signIns:"Dernières connexions et appareils",device:"Appareil",address:"Adresse",result:"Résultat",ok:"Connecté",refused:"Refusé",none:"Aucune connexion n’est encore enregistrée.",reading:"Lecture…",
  failed:"Vos dernières connexions n’ont pas pu être lues. Réessayez plus tard.",check:"Si une connexion ne vient pas de vous, changez votre code PIN et prévenez l’informatique."}
};
const modules=catalog.groups.flatMap(g=>g.modules);
const parseRights=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {capabilities?:unknown}).capabilities:null;return Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):null;};

export type OwnParts={areas:{id:string;en:string;fr:string}[];rights:string[];activity:ActivityItem[];activityFailed:boolean;showRights:boolean;showActivity:boolean};
/** What exists for this person. A part that is refused, switched off or empty is not shown; a read that failed is shown and says so. */
export function useOwnParts(ready:boolean):OwnParts{
 const statuses=useContext(ViewerAccess);
 const caps=useJsonRead(ready?"/api/clinical/my-capabilities":null,parseRights);
 const trail=useJsonRead(ready?OWN_ACTIVITY_URL+"?limit=50":null,parseOwnActivity);
 const areas=modules.filter(m=>statuses?.[m.id]==="available");
 // A right without plain words is left out: its code says nothing to staff.
 const rights=(caps.data??[]).filter(c=>CAP_WORDS[c]);
 const activity=(trail.data??[]).filter(x=>!isReading(x)),activityFailed=trail.phase==="failed";
 return {areas,rights,activity,activityFailed,showRights:areas.length+rights.length>0,showActivity:activityFailed||activity.length>0};
}

/** The work areas the job opens, and the care rights in plain words. */
export function OwnRights({lang,own}:{lang:Lang;own:OwnParts}){
 const t=copy[lang];
 return <Panel title={t.rights} icon={ShieldCheck} description={t.rightsNote}>
  {own.areas.length>0&&<><h3>{t.areas}</h3><ul className={styles.list}>{own.areas.map(a=><li key={a.id}>{a[lang]}</li>)}</ul></>}
  {own.rights.length>0&&<><h3>{t.care}</h3><ul className={styles.list}>{own.rights.map(c=><li key={c}>{CAP_WORDS[c]?.[lang]}</li>)}</ul></>}
 </Panel>;
}

/** The person's signing keys, and the lines printed under a document they sign. */
export function OwnSignature({lang,employment,credentials}:{lang:Lang;employment:Employment;credentials:Credential[]}){
 const t=copy[lang],licence=credentials.find(c=>c.status!=="WITHDRAWN");
 return <div className={styles.grid}>
  <Panel title={t.signature} icon={PenLine}><Page><SignerKeys lang={lang}/></Page></Panel>
  <Panel title={t.stamp} icon={BadgeCheck}>
   <Facts rows={[[t.name,[employment.givenName,employment.familyName].filter(Boolean).join(" ")],[COPY[lang].position,jobTitle(employment.positionTitle,lang)],
    [COPY[lang].staffNumber,employment.staffId??employment.staffNumber],[t.licence,licence?[licence.title,licence.number].filter(Boolean).join(" · "):null]]}/>
  </Panel>
 </div>;
}

export function OwnActivity({lang,own}:{lang:Lang;own:OwnParts}){
 const t=copy[lang];
 useFacilityProfile();
 return <Panel title={t.activity} icon={Activity} description={t.activityNote}>
  {own.activityFailed?<StateMessage kind="error" message={t.activityFailed}/>
   :<WorklistTable caption={t.activity} rows={own.activity} rowKey={x=>x.id||x.at}
    columns={[{key:"when",label:t.when,render:x=>showTime(x.at)},{key:"what",label:t.what,render:x=>activityWords(x,lang)}]}/>}
 </Panel>;
}

export function OwnNotices({lang}:{lang:Lang}){
 const t=copy[lang];
 return <Panel title={t.notices} icon={Bell} description={t.noticesNote}><M37PrefToggles lang={lang}/></Panel>;
}

/** The last sign-ins of this account, read only when the Security tab is open. */
export function OwnSignIns({lang,active}:{lang:Lang;active:boolean}){
 const t=copy[lang];
 useFacilityProfile();
 const read=useJsonRead(active?"/api/operations/auth/sign-ins":null,parseSignIns);
 if(!active)return null;
 if(read.phase==="reading")return <StateMessage kind="loading" message={t.reading}/>;
 if(read.phase!=="ready"||!read.data)return <StateMessage kind="error" message={t.failed}/>;
 if(read.data.length===0)return <StateMessage kind="empty" message={t.none}/>;
 return <><WorklistTable caption={t.signIns} rows={read.data} rowKey={x=>x.at+x.device+x.address}
  columns={[{key:"when",label:t.when,render:x=>showTime(x.at)},{key:"device",label:t.device,render:x=>x.device},{key:"address",label:t.address,render:x=>x.address??"—"},
   {key:"result",label:t.result,render:x=><Badge tone={x.succeeded?"good":"urgent"}>{x.succeeded?t.ok:t.refused}</Badge>}]}/><p>{t.check}</p></>;
}

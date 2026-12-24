/**
 * One page of the director's workspace (drawing 12). Hospital settings: the profile is changed here, at once or after another person's approval as the
 * hospital has set it; limits and fees are read here and changed on their own screens.
 */
import {Banknote,Building2,Check,Pencil,Settings,Signature,Undo2,UserCog,X} from "lucide-react";
import {Btn,Card,Crumb,Head,Kv,Pill,Row,SetupPage,Table,Timeline,type Field,type SetSection} from "../../dashboards/dw/dw";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {WorkByJobSetting} from "../../signing/WorkByJobSetting";
import {uuidV4} from "../../../lib/uuid";
import {call,OperationsError} from "../../../lib/facility-configuration/api";
import {showTime} from "../../../lib/facility-profile";
import {fieldWord} from "../../facility-configuration/text";
import {PAGE,type DRow,useRead} from "./shared";
import type {Director} from "./context";

/** The parts of the profile a person types, with the longest text the service takes. The logo, the seal and the formats stay on the full screen. */
const TYPED:[string,number][]=[["hospitalName",160],["city",60],["address",400],["phone",40],["email",160],["openingHours",120],["taxNumber",120],["authorisationNumber",120],
 ["confidentialityLine",240]];
const PROFILE="M29/facility-profile";
type Changes={canSave:boolean;canPropose:boolean;waiting:DRow|null;decided:DRow[]};

/**
 * What the profile service says this person may do with the profile, the change that waits and the last decided ones; null while it is read and
 * "older" when the service does not know this yet: the page then stays as it was, read only, with the way to the settings screen.
 */
function useProfileChanges(w:Director){
 const read=useRead("/api/operations/proxy/"+PROFILE+"/changes",w.view==="settings",b=>{const x=b as Changes|null;return x&&typeof x.canPropose==="boolean"&&Array.isArray(x.decided)?x:null;},w.tick);
 const profile=useRead("/api/operations/proxy/"+PROFILE,w.view==="settings",b=>{const x=b as {version?:unknown;values?:unknown}|null;
  return x&&typeof x.version==="number"&&x.values&&typeof x.values==="object"?{version:x.version,values:x.values as DRow}:null;},w.tick);
 return {changes:read===null?null:typeof read==="object"?read:"older" as const,profile:profile&&typeof profile==="object"?profile:null};
}
/** One command to the profile service; the refusal in words, or nothing when it was saved. */
async function send(w:Director,method:"PUT"|"POST",path:string,body:unknown):Promise<string|void>{
 try{await call(path,{method,body});w.reread();}catch(e){return w.refusal(e instanceof OperationsError?e.message:"unavailable");}
}
function changeForm(w:Director,profile:{version:number;values:DRow},saves:boolean){
 const {tr,L,F,openFor}=w,command=uuidV4();
 const fields:Field[]=[...TYPED.map(([k,len])=>({...F(k,fieldWord(k,L),"text",k==="hospitalName"),len,value:String(profile.values[k]??"")})),
  {...F("reason",tr("Reason for the change","Motif du changement"),"textarea",true),len:200}];
 openFor({title:saves?tr("Change the hospital profile","Modifier le profil"):tr("Propose a change","Proposer un changement"),
  submit:saves?tr("Save","Enregistrer"):tr("Send for approval","Envoyer pour approbation"),
  intro:saves?tr("The change takes effect when you save it.","Le changement prend effet à l’enregistrement.")
   :tr("Nothing changes until another person approves it.","Rien ne change avant l’approbation d’une autre personne."),
  run:v=>{const values={...profile.values,...Object.fromEntries(TYPED.map(([k])=>[k,v[k].trim()||null]))} as DRow,reason=v.reason.replace(/\s+/g," ").trim();
   if(TYPED.every(([k])=>(values[k]??null)===(profile.values[k]??null)))return tr("Nothing was changed.","Rien n’a été modifié.");
   if(reason.length<3)return tr("Write the reason, in at least 3 characters.","Écrivez le motif, en au moins 3 caractères.");
   const body={expectedVersion:profile.version,commandId:command,reason,values};
   return saves?send(w,"PUT",PROFILE,body):send(w,"POST",PROFILE+"/changes",body);},fields});
}
/** The change that waits, with the decision for the person who may take it, and the changes decided before. */
function ProfileChanges({w,changes}:{w:Director;changes:Changes}){
 const {tr,L,personName,openFor,F}=w,x=changes.waiting;
 const said=(field:unknown,v:unknown)=>field==="logo"||field==="seal"?tr("Image","Image"):v===null||v===undefined||v===""?tr("Empty","Vide"):typeof v==="boolean"?v?tr("Yes","Oui"):tr("No","Non"):String(v);
 const decide=(decision:"APPROVE"|"REFUSE"|"WITHDRAW")=>{const command=uuidV4(),refuse=decision==="REFUSE";
  openFor({title:decision==="APPROVE"?tr("Approve","Approuver"):refuse?tr("Refuse","Refuser"):tr("Take back","Retirer"),intro:String(x!.reason??""),
   submit:decision==="APPROVE"?tr("Approve","Approuver"):refuse?tr("Refuse","Refuser"):tr("Take back","Retirer"),
   run:v=>{const note=(v.note??"").replace(/\s+/g," ").trim();
    if(note?note.length<3:refuse)return tr("Write at least 3 characters.","Écrivez au moins 3 caractères.");
    return send(w,"POST",PROFILE+"/changes/"+String(x!.proposalId)+"/decision",{decision,note:note||null,commandId:command});},
   fields:decision==="WITHDRAW"?[]:[{...F("note",refuse?tr("Reason","Motif"):tr("Note (optional)","Note"),"textarea",refuse),len:200}]});};
 const STATE:Record<string,[string,string]>={APPROVED:["Approved","Approuvé"],REFUSED:["Refused","Refusé"],WITHDRAWN:["Taken back","Retiré"]};
 return <>
  {x&&<Card title={tr("Waiting for approval","En attente d’approbation")} id="se-wait" extra={<Pill tone="warn">{tr("Waiting","En attente")}</Pill>}>
   <Kv rows={[[tr("Proposed by","Proposé par"),personName(x.proposedBy)],[tr("When","Quand"),showTime(String(x.proposedAt??""))],[tr("Reason","Motif"),String(x.reason??"")]]}/>
   <Table cols={[tr("What","Quoi"),tr("Now","Actuel"),tr("Proposed","Proposé")]}
    rows={(Array.isArray(x.changes)?x.changes as DRow[]:[]).map(c=>({key:String(c.field),cells:[fieldWord(String(c.field),L),said(c.field,c.was),<b key="n">{said(c.field,c.now)}</b>]}))}/>
   {x.outdated===true&&<p className="note">{tr("The profile changed after this was proposed: refuse it or take it back, then propose it again.",
    "Le profil a changé depuis cette proposition : refusez-la ou retirez-la, puis proposez-la de nouveau.")}</p>}
   <Row>
    {x.mayDecide===true&&x.outdated!==true&&<Btn primary icon={Check} label={tr("Approve","Approuver")} onClick={()=>decide("APPROVE")}/>}
    {x.mayDecide===true&&<Btn icon={X} label={tr("Refuse","Refuser")} onClick={()=>decide("REFUSE")}/>}
    {x.mine===true&&<Btn icon={Undo2} label={tr("Take back","Retirer")} onClick={()=>decide("WITHDRAW")}/>}
   </Row>
  </Card>}
  {changes.decided.length>0&&<Card title={tr("Changes decided","Changements décidés")} id="se-done">
   <Timeline empty="" items={changes.decided.map(d=>({key:String(d.proposalId),
    what:tr(...(STATE[String(d.state)]??["Decided","Décidé"]))+" · "+(Array.isArray(d.changedFields)?d.changedFields:[]).map(k=>fieldWord(String(k),L)).join(", "),
    meta:personName(d.decidedBy)+" · "+showTime(String(d.decidedAt??"")),note:[d.reason,d.note].filter(Boolean).map(String).join(" · ")}))}/></Card>}
 </>;
}

export function settingsPage(w:Director){return <HospitalSettings w={w}/>;}

function HospitalSettings({w}:{w:Director}){
 const {changes,profile}=useProfileChanges(w);
 const known=changes!==null&&changes!=="older"?changes:null;
 const saves=!!known?.canSave,proposes=!!known&&!known.canSave&&known.canPropose;
 const {hospital,tr,fees,amt,facility,zone,twoSig,cur,part,role,L,go,tabAt,setTabAt,allowedModule,more,refusal}=w;
 const hv=(hospital?.values??{}) as Record<string,unknown>;
 const hs=(k:string)=>typeof hv[k]==="string"?hv[k] as string:"";
 /* Each sentence says what this person can really do; an older service does not say, and then only the way to the settings screen is given. */
 const how=saves?tr("A change of the profile takes effect when you save it.","Un changement du profil prend effet à l’enregistrement.")
  :proposes?tr("A change of the profile is proposed, then approved by another person.","Un changement du profil est proposé, puis approuvé par une autre personne.")
  :known?tr("You can read the settings; your job does not change them.","Vous pouvez lire les paramètres ; votre poste ne les modifie pas.")
  :tr("Changed on the hospital settings screen.","Modifiés sur l’écran des paramètres de l’hôpital.");
 const settingsOff=tr("Read only here. ","Lecture seule ici. ")+how;
 const feeOf=(row:string)=><span className="tnum">
  {fees===null?"…"
   :fees==="denied"||fees==="unavailable"?tr("Not read","Non lu")
   :(f=>!f||f.chargeCode==null?tr("Not set","Non défini")
    :f.amountMinor==null?tr("No price in force","Aucun prix en vigueur"):amt(f.amountMinor,f.currency))(fees.find(f=>f.row===row))}
 </span>;
 const sections:SetSection[]=[
  {id:"prof",name:tr("Hospital profile","Profil"),icon:Building2,desc:tr("Shown on every printed document.","Figure sur chaque document."),rows:[
   {k:"name",label:tr("Name","Nom"),type:"text",value:hs("hospitalName")||hs("name")||facility||""},{k:"city",label:tr("City","Ville"),type:"text",value:hs("city")},
   {k:"phone",label:tr("Telephone","Téléphone"),type:"text",value:hs("phone")||hs("telephone")},{k:"zone",label:tr("Time zone","Fuseau"),type:"text",value:zone??""}]},
  {id:"appr",name:tr("Approvals","Approbations"),icon:Signature,
   rows:[{k:"limit",label:tr("Two signatures above","Deux signatures au-delà de"),type:"info",
    info:<span className="tnum">
     {twoSig===null?"…"
      :twoSig==="denied"||twoSig==="unavailable"?tr("Not read","Non lu")
      :twoSig===0?tr("Off: one approval is enough","Désactivé : une seule approbation suffit"):amt(twoSig,cur)}
   </span>},
    {k:"self",label:tr("Nobody approves their own request","Personne n’approuve sa propre demande"),type:"lock"}]},
  {id:"fees",name:tr("Main fees","Principaux tarifs"),icon:Banknote,desc:tr("Prices come from the price list.","Les prix viennent du tarif."),
   rows:[{k:"gen",label:tr("General consultation","Consultation générale"),type:"info",info:feeOf("GENERAL_CONSULTATION")},
    {k:"spec",label:tr("Specialist consultation","Consultation spécialiste"),type:"info",info:feeOf("SPECIALIST_CONSULTATION")},
    {k:"del",label:tr("Delivery","Accouchement"),type:"info",info:feeOf("DELIVERY")}]},
 ];
 return part==="work-by-job"&&role==="director"?<>
  <Crumb items={[{label:PAGE.settings[L],go:()=>go("settings")}]} current={tr("Work by job","Travail par poste")}/>
  <Head icon={Settings} title={tr("Work by job","Travail par poste")}
   sub={tr("What each job may do in this hospital.","Ce que chaque poste peut faire dans cet hôpital.")}/>
  <WorkByJobSetting lang={L}/></>
  :<SetupPage icon={Settings} title={PAGE.settings[L]}
   sub={how} sections={sections} at={tabAt}
   onAt={setTabAt} off={settingsOff} bar={false}
   /* Drawn head action "Propose a change": a form here when the profile service lets this person save or propose, else the settings screen. */
   acts={<>
    {saves||proposes?<Btn primary icon={Pencil} label={saves?tr("Change the profile","Modifier le profil"):tr("Propose a change","Proposer un changement")}
      why={known?.waiting?refusal("change_waiting_confirmation"):profile?undefined:tr("The profile could not be read.","Le profil n’a pas pu être lu.")} onClick={()=>profile&&changeForm(w,profile,saves)}/>
     :<Btn icon={Settings} label={tr("Open the hospital settings","Ouvrir les paramètres de l’hôpital")} href={screenPath("M29-S01")}
     why={allowedModule("M29")?undefined
      :tr("The facility settings screen is not open to this session.","L’écran des paramètres de l’établissement n’est pas ouvert à cette session.")}/>}
    {more("settings",role==="director"?[{key:"jobs",icon:UserCog,label:tr("Work by job","Travail par poste"),onClick:()=>go("settings",null,"work-by-job")}]:[])}</>}>
   {known&&<ProfileChanges w={w} changes={known}/>}
  </SetupPage>;
}

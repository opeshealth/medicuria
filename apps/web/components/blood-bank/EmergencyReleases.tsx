"use client";
/**
 * Emergency releases of blood (V1334): requests for which a doctor signed that the blood is given before the group and cross-match are known.
 * Those not yet reviewed are listed here; another person than the signer reviews each one afterwards. The service decides who may do it.
 */
import {useCallback,useEffect,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {CircleCheck,CircleX,RotateCw} from "lucide-react";
import {Badge,Field,Panel,StateMessage,WorklistTable} from "../dashboards/kit";
import {PATIENT_DECEASED} from "../../lib/registry/deceased-words";
import {clientIntents,requestIntent} from "../../lib/uuid";
import {refusedMessage,serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {api} from "../../lib/blood-bank/client";
import {useCapabilities} from "../ui/ActionButton";
import ui from "../lab/lab-workspace.module.css";
type Release={requestId:string;patientRef:string;product:string;units:number;emergencyReason:string|null;emergencySignedBy:string|null;emergencySignedAt:string|null;emergencyReviewedAt:string|null;patientDeceased?:boolean};
const text={
 en:{title:"Emergency releases to review",none:"No emergency release is waiting for a review.",unread:"The emergency releases could not be loaded. This does not mean there are none.",loading:"Loading…",retry:"Try again",
  request:"Request",patient:"Patient",product:"Product",why:"Reason",signed:"Signed by",action:"Action",justified:"Justified",not:"Not justified",note:"Note (needed when not justified)",need:"Write a note of 3 characters or more first.",saved:"Review recorded.",refused:"Not saved. "},
 fr:{title:"Délivrances en urgence vitale à revoir",none:"Aucune délivrance en urgence vitale n’attend de revue.",unread:"Les délivrances en urgence vitale n’ont pas pu être chargées. Cela ne veut pas dire qu’il n’y en a pas.",loading:"Chargement…",retry:"Réessayer",
  request:"Demande",patient:"Patient",product:"Produit",why:"Motif",signed:"Signé par",action:"Action",justified:"Justifiée",not:"Non justifiée",note:"Note (nécessaire si non justifiée)",need:"Écrivez d’abord une note de 3 caractères au moins.",saved:"Revue enregistrée.",refused:"Non enregistré. "}};
export function EmergencyReleases({lang,patientName,staff}:{lang:"en"|"fr";patientName:(id:string)=>string;staff:(id:string)=>string}){
 const t=text[lang];
 // BloodRequestStore.reviewEmergency asks for one of these two rights; a job with neither reads the list and is told who decides.
 const {can}=useCapabilities("operations",["m15:reaction_review","m15:screen_review"]),mayReview=can("m15:reaction_review")!==false||can("m15:screen_review")!==false;
 const [rows,setRows]=useState<Release[]|null|undefined>(undefined),[note,setNote]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 // quiet: the timed read. When it fails, the releases already listed stay; only a refusal takes them away.
 const load=useCallback(async(quiet=false)=>{
  const out:Release[]=[];
  // Every page is read, so an old release still waiting is never left out.
  for(let offset=0;;offset+=200){
   const r=await api<Release[]>("GET","requests",{query:{limit:200,offset}});
   if(!r.ok||!Array.isArray(r.data)){if(!quiet||r.ok||r.status===401||r.status===403)setRows(null);return;}
   out.push(...r.data.filter(x=>x.emergencySignedAt&&!x.emergencyReviewedAt));
   if(r.data.length<200)break;
  }
  setRows(out);
 },[]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(()=>load(true),!busy);
 /** Records whether an emergency release was justified. The service refuses the doctor who signed it. */
 const review=async(x:Release,outcome:"JUSTIFIED"|"NOT_JUSTIFIED")=>{
  if(busy)return;
  const written=note.trim();
  if(outcome==="NOT_JUSTIFIED"&&written.length<3){setMessage(t.need);return;}
  const route="request-emergency-review/"+x.requestId,body={outcome,note:written||null},intent=requestIntent("POST","M15/"+route,body);
  setBusy(true);
  try{
   const r=await api("POST",route,{body:{commandId:clientIntents.id(intent),...body}});clientIntents.settle(intent,r.status);
   setMessage(r.ok?t.saved:refusedMessage(t.refused,r.error,lang));
   if(r.ok){setNote("");await load();}
  }finally{setBusy(false);}
 };
 return <Panel title={t.title} tone={rows?.length?"urgent":undefined}>
  {message&&<p className="form-note" role="status">{message}</p>}
  {rows===undefined?<StateMessage kind="loading" message={t.loading}/>
   :rows===null?<StateMessage kind="unavailable" message={t.unread} action={<button type="button" className={ui.secondary} onClick={()=>void load()}><RotateCw aria-hidden="true"/>{t.retry}</button>}/>
   :!rows.length?<StateMessage kind="empty" message={t.none}/>:<>
    {!mayReview&&<p className="form-note" role="status">{lang==="fr"?"Un médecin autre que le signataire revoit chaque délivrance. Votre poste ne permet pas de décider ici.":"A doctor other than the one who signed reviews each release. Your job does not decide here."}</p>}
    {mayReview&&<Field label={t.note} lang={lang}><input value={note} maxLength={500} autoComplete="off" onChange={e=>setNote(e.target.value)}/></Field>}
    <WorklistTable caption={t.title} rows={rows} rowKey={x=>x.requestId} columns={[
     {key:"request",label:t.request,render:x=>x.requestId.slice(0,8).toUpperCase()},
     {key:"patient",label:t.patient,render:x=><>{patientName(x.patientRef)}{x.patientDeceased===true&&<> <Badge tone="urgent">{PATIENT_DECEASED[lang]}</Badge></>}</>},
     {key:"product",label:t.product,render:x=>stateLabel(x.product,lang)+" · "+x.units},
     {key:"why",label:t.why,render:x=>x.emergencyReason??"—"},
     {key:"signed",label:t.signed,render:x=><>{x.emergencySignedBy?staff(x.emergencySignedBy):"—"}<br/>{x.emergencySignedAt?showTime(x.emergencySignedAt):""}</>},
     ...(!mayReview?[]:[{key:"action",label:t.action,render:(x:Release)=><div className={ui.rowActions}>
      <button type="button" className={ui.primary} disabled={busy} onClick={()=>void review(x,"JUSTIFIED")}><CircleCheck aria-hidden="true"/>{t.justified}</button>
      <button type="button" className={ui.secondary} disabled={busy} onClick={()=>void review(x,"NOT_JUSTIFIED")}><CircleX aria-hidden="true"/>{t.not}</button></div>}])]}/></>}
 </Panel>;
}

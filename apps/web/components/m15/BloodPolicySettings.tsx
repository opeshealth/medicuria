"use client";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import {Check,Send,Trash2,X} from "lucide-react";
import {api} from "../../lib/m15/client";
import styles from "./blood-bank.module.css";
import {FacilityDateTimeInput,Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
/**
 * M15 settings (M15-S02 storage and screening rules, M15-S03 compatibility rules). A proposal changes nothing; a DIFFERENT person with m15:policy_approve
 * decides it and only then does operations-core write or revoke the authority row (V210). Nothing is suggested: tests, accepted results, blood groups and
 * crossmatch rules are entered from the hospital's reviewed transfusion policy, with its reference. Issue #71 remains open for this module.
 */
type Kind="STORAGE"|"SCREENING"|"COMPATIBILITY";
type Proposal={proposalId:string;kind:Kind;action:"ADD"|"REVOKE";targetPolicyId:string|null;body:Record<string,unknown>;sourceRef:string;status:string;version:number;proposedBy:string;validFrom:string|null;validUntil:string|null};
type Live={kind:Kind;policyId:string;label:string;validFrom:string;validUntil:string};
const text={
 en:{title:"Blood bank rules",intro:"A new or removed rule changes nothing until another authorised person approves it. Enter values only from the hospital's reviewed transfusion policy.",
  kind:"Rule type",storageCode:"Storage location code",productCode:"Product code",testCode:"Screening test code",acceptedResultCode:"Accepted result code",
  recipientGroupCode:"Recipient group code",unitGroupCode:"Unit group code",crossmatchRequired:"Crossmatch required",crossmatchAcceptedResult:"Accepted crossmatch result",
  source:"Policy reference",from:"Valid from",until:"Valid until",propose:"Propose",approve:"Approve",reject:"Reject",note:"Reason for rejecting",revoke:"Propose removal",
  live:"Rules in force",waiting:"Proposals",none:"Nothing yet.",ok:"Saved.",invalid:"Check the values: codes use letters, digits and . _ : / - ; dates in order; a policy reference.",
  kinds:{STORAGE:"Storage location",SCREENING:"Screening rule",COMPATIBILITY:"Compatibility rule"} as Record<Kind,string>,
  states:{PROPOSED:"Waiting for approval",APPROVED:"Approved",REJECTED:"Rejected"} as Record<string,string>,add:"Add",remove:"Remove"},
 fr:{title:"Règles de la banque de sang",intro:"Une règle ajoutée ou retirée ne change rien avant l'approbation d'une autre personne autorisée. Saisissez uniquement des valeurs de la politique transfusionnelle revue de l'hôpital.",
  kind:"Type de règle",storageCode:"Code du lieu de stockage",productCode:"Code du produit",testCode:"Code du test de dépistage",acceptedResultCode:"Code du résultat accepté",
  recipientGroupCode:"Code du groupe du receveur",unitGroupCode:"Code du groupe de l'unité",crossmatchRequired:"Épreuve de compatibilité requise",crossmatchAcceptedResult:"Résultat de compatibilité accepté",
  source:"Référence de la politique",from:"Valide à partir du",until:"Valide jusqu'au",propose:"Proposer",approve:"Approuver",reject:"Rejeter",note:"Motif du rejet",revoke:"Proposer le retrait",
  live:"Règles en vigueur",waiting:"Propositions",none:"Rien pour l'instant.",ok:"Enregistré.",invalid:"Vérifiez les valeurs : codes en lettres, chiffres et . _ : / - ; dates dans l'ordre ; une référence de politique.",
  kinds:{STORAGE:"Lieu de stockage",SCREENING:"Règle de dépistage",COMPATIBILITY:"Règle de compatibilité"} as Record<Kind,string>,
  states:{PROPOSED:"En attente d'approbation",APPROVED:"Approuvée",REJECTED:"Rejetée"} as Record<string,string>,add:"Ajout",remove:"Retrait"},
};
const FIELDS:Record<Kind,string[]>={STORAGE:["storageCode"],SCREENING:["productCode","testCode","acceptedResultCode"],COMPATIBILITY:["productCode","recipientGroupCode","unitGroupCode"]};
const CODE=/^[A-Za-z0-9_.:/+-]{1,80}$/;
const iso=(local:string)=>{const d=new Date(local);return Number.isNaN(d.getTime())?null:d.toISOString();};
export function BloodPolicySettings({lang,kinds}:{lang:"en"|"fr";kinds:Kind[]}){
 const t=text[lang];
 const [kind,setKind]=useState<Kind>(kinds[0]),[f,setF]=useState<Record<string,string>>({}),[note,setNote]=useState("");
 const [proposals,setProposals]=useState<Proposal[]|null>(null),[live,setLive]=useState<Live[]|null>(null),[failed,setFailed]=useState<{p?:ReadFailure;l?:ReadFailure}>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{
  const [p,l]=await Promise.all([api<Proposal[]>("GET","policy-proposals",{query:{limit:100}}),api<Live[]>("GET","policy-rows")]);
  setProposals(p.ok?p.data.filter(x=>kinds.includes(x.kind)):null);
  setLive(l.ok?l.data.filter(x=>kinds.includes(x.kind)):null);
  setFailed({p:p.ok?undefined:{status:p.status,code:p.error},l:l.ok?undefined:{status:l.status,code:l.error}});
 },[kinds]);
 useEffect(()=>{void load();},[load]);
 const send=async(route:string,body:unknown)=>{if(busy)return;setBusy(true);setNotice("");try{const r=await api("POST",route,{body});setNotice(r.ok?t.ok:serverMessage(r.error,lang));if(r.ok)await load();}finally{setBusy(false);}};
 const propose=()=>{
  const body:Record<string,unknown>={};
  for(const k of FIELDS[kind]){const v=(f[k]??"").trim();if(!CODE.test(v)){setNotice(t.invalid);return;}body[k]=v;}
  if(kind==="COMPATIBILITY"){const cross=f.crossmatchRequired==="true";body.crossmatchRequired=cross;
   const ok=(f.crossmatchAcceptedResult??"").trim();if(cross&&!CODE.test(ok)){setNotice(t.invalid);return;}if(ok)body.crossmatchAcceptedResult=ok;}
  const from=iso(f.from??""),until=iso(f.until??""),source=(f.source??"").trim();
  if(!from||!until||until<=from||source.length<3){setNotice(t.invalid);return;}
  void send("policy-proposals",{commandId:crypto.randomUUID(),kind,action:"ADD",body,sourceRef:source,validFrom:from,validUntil:until});
 };
 const revoke=(r:Live)=>{const source=(f.source??"").trim();if(source.length<3){setNotice(t.invalid);return;}
  void send("policy-proposals",{commandId:crypto.randomUUID(),kind:r.kind,action:"REVOKE",targetPolicyId:r.policyId,body:{},sourceRef:source});};
 const decide=(p:Proposal,approve:boolean)=>{if(!approve&&note.trim().length<3){setNotice(t.invalid);return;}
  void send("policy-decision/"+p.proposalId,{expectedVersion:p.version,approve,note:approve?null:note.trim()});};
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const input=(k:string,type="text")=><Field key={k} label={t[k as keyof typeof t] as string} lang={lang} required={k!=="crossmatchAcceptedResult"||f.crossmatchRequired==="true"}>{type==="datetime-local"?<FacilityDateTimeInput lang={lang} required value={f[k]??""} onChange={val=>setF(x=>({...x,[k]:val}))}/>:<input type={type} value={f[k]??""} onChange={set(k)} autoComplete="off" spellCheck={false}/>}</Field>;
 return <section className={styles.panel} aria-labelledby="m15-settings">
  <h2 id="m15-settings">{t.title}</h2><p>{t.intro}</p>
  <div aria-live="polite">{notice&&<p role="status">{notice}</p>}</div>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.propose} columns={2}>
    {kinds.length>1&&<Field label={t.kind} lang={lang} wide><select value={kind} onChange={e=>{setKind(e.target.value as Kind);}}>{kinds.map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></Field>}
    {FIELDS[kind].map(k=>input(k))}
    {kind==="COMPATIBILITY"&&<><Field label={t.crossmatchRequired} lang={lang}><select value={f.crossmatchRequired??"false"} onChange={set("crossmatchRequired")}><option value="false">{lang==="fr"?"Non":"No"}</option><option value="true">{lang==="fr"?"Oui":"Yes"}</option></select></Field>{input("crossmatchAcceptedResult")}</>}
    {input("source")}{input("from","datetime-local")}{input("until","datetime-local")}
   </FormSection>
   <FormActions primary={t.propose} icon={<Send aria-hidden="true"/>} primaryClassName={styles.primaryAction} busy={busy}/></form>
  <h3>{t.live}</h3>
  {live===null?<UnreadList failure={failed.l??null} reading={!failed.l}/>:live.length===0?<p>{t.none}</p>:<ul>{live.map(r=><li key={r.policyId}>{t.kinds[r.kind]} · {r.label} <button className={actions.secondary} type="button" disabled={busy} onClick={()=>revoke(r)}><Trash2 aria-hidden="true"/>{t.revoke}</button></li>)}</ul>}
  <h3>{t.waiting}</h3>
  <div className="form-stack"><Field label={t.note} lang={lang}><input value={note} onChange={e=>setNote(e.target.value)}/></Field></div>
  {proposals===null?<UnreadList failure={failed.p??null} reading={!failed.p}/>:proposals.length===0?<p>{t.none}</p>:<ul>{proposals.map(p=><li key={p.proposalId}>{t.kinds[p.kind]} · {p.action==="ADD"?t.add:t.remove} · {Object.values(p.body).map(String).join(" · ")} · {p.sourceRef} · {t.states[p.status]??stateLabel(p.status,lang)}
   {p.status==="PROPOSED"&&<> <button className={styles.primaryAction} type="button" disabled={busy} onClick={()=>decide(p,true)}><Check aria-hidden="true"/>{t.approve}</button> <button className={actions.secondary} type="button" disabled={busy} onClick={()=>decide(p,false)}><X aria-hidden="true"/>{t.reject}</button></>}</li>)}</ul>}
 </section>;

}

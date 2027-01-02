"use client";
/**
 * Blood bank rules (storage locations and screening rules on M15-S02, compatibility rules on M15-S03). A proposal changes nothing: a
 * different authorised person decides it, and only then does the service write or withdraw the rule. The usual first rules can be prepared
 * together (BloodFirstSetup, on both screens and for all three kinds); every other rule is entered from the hospital's reviewed transfusion policy.
 */
import {clientIntents,requestIntent} from "../../lib/uuid";
import {useCallback,useEffect,useState} from "react";
import {Check,CircleAlert,CircleCheck,RotateCw,Send,Trash2,X} from "lucide-react";
import {HeadAction,PanelHead} from "../ui/PanelHead";
import {Badge,FacilityDateTimeInput,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,StateMessage,WorklistTable,facilityInputToIso,useConfirmDialog,type Column} from "../dashboards/kit";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {showTime} from "../../lib/facility-profile";
import {useCapabilities} from "../ui/ActionButton";
import {api} from "../../lib/blood-bank/client";
import {BloodFirstSetup} from "./BloodFirstSetup";
import ui from "../lab/lab-workspace.module.css";
import styles from "./blood-bank.module.css";
type Kind="STORAGE"|"SCREENING"|"COMPATIBILITY";
type Proposal={proposalId:string;kind:Kind;action:"ADD"|"REVOKE";targetPolicyId:string|null;body:Record<string,unknown>;sourceRef:string;status:string;version:number;proposedBy:string;validFrom:string|null;validUntil:string|null};
type Live={kind:Kind;policyId:string;label:string;validFrom:string;validUntil:string};
const text={
 en:{title:"Blood bank rules",intro:"A new or removed rule changes nothing until an authorised person approves it: another person, unless the hospital chose otherwise in the control panel. Enter values only from the hospital's reviewed transfusion policy.",
  kind:"Rule type",storageCode:"Storage location code",productCode:"Product code",testCode:"Screening test code",acceptedResultCode:"Accepted result code",
  recipientGroupCode:"Recipient group code",unitGroupCode:"Unit group code",crossmatchRequired:"Crossmatch required",crossmatchAcceptedResult:"Accepted crossmatch result",
  emergency:"Units for an emergency release: add a compatibility rule with “not known” as the recipient group and no crossmatch, one rule for each product and unit group the hospital allows. Until then no unit can be released before the group is known.",
  source:"Policy reference",from:"Valid from",until:"Valid until",propose:"Propose a rule",approve:"Approve",reject:"Reject",note:"Reason for rejecting",revoke:"Propose removal",
  live:"Rules in force",waiting:"Proposals",none:"Nothing yet.",ok:"Saved.",invalid:"Check the values: codes use letters, digits and . _ : / - ; dates in order; a policy reference.",
  needSource:"Enter the policy reference below before proposing a removal.",needNote:"Enter the reason for rejecting first.",
  rule:"Rule",value:"Value",change:"Change",status:"Status",action:"Action",yes:"Yes",no:"No",
  loading:"Loading…",unread:"This list could not be loaded.",retry:"Try again",
  confirmApprove:"Approve this rule change? It takes effect at once.",confirmReject:"Reject this proposal?",confirmRevoke:"Propose the removal of this rule? It then waits for approval.",
  kinds:{STORAGE:"Storage location",SCREENING:"Screening rule",COMPATIBILITY:"Compatibility rule"} as Record<Kind,string>,
  states:{PROPOSED:"Waiting for approval",APPROVED:"Approved",REJECTED:"Rejected"} as Record<string,string>,add:"Add",remove:"Remove"},
 fr:{title:"Règles de la banque de sang",intro:"Une règle ajoutée ou retirée ne change rien avant l’approbation d’une personne autorisée : une autre personne, sauf si l’hôpital en a décidé autrement dans le panneau de contrôle. Saisissez uniquement des valeurs de la politique transfusionnelle revue de l’hôpital.",
  kind:"Type de règle",storageCode:"Code du lieu de stockage",productCode:"Code du produit",testCode:"Code du test de dépistage",acceptedResultCode:"Code du résultat accepté",
  recipientGroupCode:"Code du groupe du receveur",unitGroupCode:"Code du groupe de l’unité",crossmatchRequired:"Épreuve de compatibilité requise",crossmatchAcceptedResult:"Résultat de compatibilité accepté",
  emergency:"Poches pour une délivrance en urgence vitale : ajoutez une règle de compatibilité avec « inconnu » comme groupe du receveur, sans épreuve de compatibilité, une règle pour chaque produit et groupe de poche que l’hôpital autorise. Avant cela, aucune poche ne peut être délivrée sans groupe connu.",
  source:"Référence de la politique",from:"Valide à partir du",until:"Valide jusqu’au",propose:"Proposer une règle",approve:"Approuver",reject:"Rejeter",note:"Motif du rejet",revoke:"Proposer le retrait",
  live:"Règles en vigueur",waiting:"Propositions",none:"Rien pour l’instant.",ok:"Enregistré.",invalid:"Vérifiez les valeurs : codes en lettres, chiffres et . _ : / - ; dates dans l’ordre ; une référence de politique.",
  needSource:"Saisissez la référence de la politique ci-dessous avant de proposer un retrait.",needNote:"Saisissez d’abord le motif du rejet.",
  rule:"Règle",value:"Valeur",change:"Changement",status:"Statut",action:"Action",yes:"Oui",no:"Non",
  loading:"Chargement…",unread:"Cette liste n’a pas pu être chargée.",retry:"Réessayer",
  confirmApprove:"Approuver ce changement de règle ? Il prend effet aussitôt.",confirmReject:"Rejeter cette proposition ?",confirmRevoke:"Proposer le retrait de cette règle ? Il attend ensuite une approbation.",
  kinds:{STORAGE:"Lieu de stockage",SCREENING:"Règle de dépistage",COMPATIBILITY:"Règle de compatibilité"} as Record<Kind,string>,
  states:{PROPOSED:"En attente d’approbation",APPROVED:"Approuvée",REJECTED:"Rejetée"} as Record<string,string>,add:"Ajout",remove:"Retrait"},
};
const FIELDS:Record<Kind,string[]>={STORAGE:["storageCode"],SCREENING:["productCode","testCode","acceptedResultCode"],COMPATIBILITY:["productCode","recipientGroupCode","unitGroupCode"]};
const CODE=/^[A-Za-z0-9_.:/+-]{1,80}$/;
const iso=(local:string)=>{if(!local)return null;const facility=facilityInputToIso(local);if(facility)return facility;const d=new Date(local);return Number.isNaN(d.getTime())?null:d.toISOString();};
export function BloodPolicySettings({lang,kinds}:{lang:"en"|"fr";kinds:Kind[]}){
 const t=text[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 // A job without the right is not offered a step that can only be refused; the page says who does it.
 const {can}=useCapabilities("operations",["m15:policy_propose","m15:policy_approve"]),mayPropose=can("m15:policy_propose")!==false,mayApprove=can("m15:policy_approve")!==false;
 const [kind,setKind]=useState<Kind>(kinds[0]),[f,setF]=useState<Record<string,string>>({}),[note,setNote]=useState(""),[formError,setFormError]=useState("");
 const [proposals,setProposals]=useState<Proposal[]|null|undefined>(undefined),[live,setLive]=useState<Live[]|null|undefined>(undefined);
 /** Rules and proposals of every kind, for the first set-up; null when one of the two lists could not be read (nothing is then prepared twice). */
 const [all,setAll]=useState<{live:Live[];proposals:Proposal[]}|null>(null);
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState<{kind:"saved"|"problem";text:string}|null>(null);
 /** The form that proposes a rule: open in front of the lists, from the button at the top of the page. */
 const [proposing,setProposing]=useState(false);
 const load=useCallback(async()=>{
  const [p,l]=await Promise.all([api<Proposal[]>("GET","policy-proposals",{query:{limit:200}}),api<Live[]>("GET","policy-rows")]);
  setAll(p.ok&&l.ok?{live:l.data,proposals:p.data}:null);
  setProposals(p.ok?p.data.filter(x=>kinds.includes(x.kind)):null);
  setLive(l.ok?l.data.filter(x=>kinds.includes(x.kind)):null);
 },[kinds]);
 useEffect(()=>{void load();},[load]);
 const problem=(message:string)=>setNotice({kind:"problem",text:message});
 // withCommand: the body carries ONE commandId per intent (route + inputs), kept for a retry after a lost or 5xx answer, settled by a definite one.
 const send=async(route:string,body:Record<string,unknown>,withCommand=false)=>{
  if(busy)return;
  setBusy(true);setNotice(null);
  const intent=requestIntent("POST","m15/"+route,body);
  try{const r=await api("POST",route,{body:withCommand?{commandId:clientIntents.id(intent),...body}:body});if(withCommand)clientIntents.settle(intent,r.status);if(r.ok){setNotice({kind:"saved",text:t.ok});setFormError("");setProposing(false);await load();}else problem(serverMessage(r.error,lang));}
  finally{setBusy(false);}
 };
 const propose=()=>{
  const body:Record<string,unknown>={};
  for(const k of FIELDS[kind]){const typed=(f[k]??"").trim();
   // The person writes the words; the service knows this one group by its code.
   const v=k==="recipientGroupCode"&&/^(not known|inconnu)$/i.test(typed)?"GROUP_NOT_KNOWN":typed;if(!CODE.test(v)){setFormError(t.invalid);return;}body[k]=v;}
  if(kind==="COMPATIBILITY"){const cross=f.crossmatchRequired==="true";body.crossmatchRequired=cross;
   const ok=(f.crossmatchAcceptedResult??"").trim();if(cross&&!CODE.test(ok)){setFormError(t.invalid);return;}if(ok)body.crossmatchAcceptedResult=ok;}
  const from=iso(f.from??""),until=iso(f.until??""),source=(f.source??"").trim();
  if(!from||!until||until<=from||source.length<3){setFormError(t.invalid);return;}
  void send("policy-proposals",{kind,action:"ADD",body,sourceRef:source,validFrom:from,validUntil:until},true);
 };
 const revoke=async(r:Live)=>{
  const source=(f.source??"").trim();
  if(source.length<3){problem(t.needSource);return;}
  if(!await ask({title:t.revoke,message:`${t.confirmRevoke} ${t.kinds[r.kind]} · ${words(r.label)}`,confirmLabel:t.revoke,tone:"danger"}))return;
  void send("policy-proposals",{kind:r.kind,action:"REVOKE",targetPolicyId:r.policyId,body:{},sourceRef:source},true);
 };
 const words=(v:unknown)=>String(v).replace("GROUP_NOT_KNOWN",lang==="fr"?"groupe inconnu":"group not known");
 const describe=(p:Proposal)=>[t.kinds[p.kind],p.action==="ADD"?t.add:t.remove,...Object.values(p.body).map(v=>typeof v==="boolean"?(v?t.yes:t.no):words(v))].join(" · ");
 const decide=async(p:Proposal,approve:boolean)=>{
  if(!approve&&note.trim().length<3){problem(t.needNote);return;}
  if(!await ask({title:approve?t.approve:t.reject,message:`${approve?t.confirmApprove:t.confirmReject} ${describe(p)}`,confirmLabel:approve?t.approve:t.reject,tone:approve?"primary":"danger"}))return;
  void send("policy-decision/"+p.proposalId,{expectedVersion:p.version,approve,note:approve?null:note.trim()});
 };
 const set=(k:string)=>(value:string)=>{setF(x=>({...x,[k]:value}));setFormError("");};
 const input=(k:string)=><Field key={k} label={t[k as keyof typeof t] as string} lang={lang} required={k!=="crossmatchAcceptedResult"||f.crossmatchRequired==="true"}><input value={f[k]??""} onChange={e=>set(k)(e.target.value)} autoComplete="off" spellCheck={false}/></Field>;
 const retry=<button type="button" className={ui.secondary} onClick={()=>void load()}><RotateCw aria-hidden="true"/>{t.retry}</button>;
 const liveColumns:Column<Live>[]=[
  {key:"rule",label:t.rule,render:r=>t.kinds[r.kind]},{key:"value",label:t.value,render:r=><strong>{words(r.label)}</strong>},
  {key:"from",label:t.from,render:r=>showTime(r.validFrom)},{key:"until",label:t.until,render:r=>showTime(r.validUntil)},
  ...(!mayPropose?[]:[{key:"action",label:t.action,render:(r:Live)=><button className={ui.danger} type="button" disabled={busy} onClick={()=>void revoke(r)}><Trash2 aria-hidden="true"/>{t.revoke}</button>}])];
 const proposalColumns:Column<Proposal>[]=[
  {key:"rule",label:t.rule,render:p=>t.kinds[p.kind]},{key:"change",label:t.change,render:p=>p.action==="ADD"?t.add:t.remove},
  {key:"value",label:t.value,render:p=>Object.values(p.body).map(v=>typeof v==="boolean"?(v?t.yes:t.no):words(v)).join(" · ")||"—"},
  {key:"source",label:t.source,render:p=>p.sourceRef},
  {key:"status",label:t.status,render:p=><Badge tone={p.status==="PROPOSED"?"warning":p.status==="APPROVED"?"good":undefined}>{t.states[p.status]??stateLabel(p.status,lang)}</Badge>},
  {key:"action",label:t.action,render:p=>p.status==="PROPOSED"&&!mayApprove?(lang==="fr"?"Attend une personne autorisée à approuver":"Waits for a person who may approve"):p.status==="PROPOSED"?<div className={ui.rowActions}>
   <button className={ui.secondary} type="button" disabled={busy} onClick={()=>void decide(p,true)}><Check aria-hidden="true"/>{t.approve}</button>
   <button className={ui.danger} type="button" disabled={busy} onClick={()=>void decide(p,false)}><X aria-hidden="true"/>{t.reject}</button></div>:"—"}];
 const waiting=(proposals??[]).some(p=>p.status==="PROPOSED");
 return <div className={ui.stack}>
  <PanelHead actions={mayPropose?<HeadAction primary hook="blood-rule-propose" label={t.propose} icon={Send} onClick={()=>{setNotice(null);setFormError("");setProposing(true);}}/>:undefined}>
   <p className={ui.helper}>{t.intro}</p>
   {kinds.includes("COMPATIBILITY")&&<p className={ui.helper}>{t.emergency}</p>}
  </PanelHead>
  <div className={ui.messages} aria-live="polite">{!proposing&&notice&&<p className={ui.message} data-kind={notice.kind} role="status">{notice.kind==="saved"?<CircleCheck aria-hidden="true"/>:<CircleAlert aria-hidden="true"/>}{notice.text}</p>}</div>
  {all&&<BloodFirstSetup lang={lang} live={all.live} proposals={all.proposals} onChanged={load}/>}
  <Panel title={t.waiting}>
   {proposals===undefined?<StateMessage kind="loading" message={t.loading}/>:proposals===null?<StateMessage kind="error" message={t.unread} action={retry}/>:!proposals.length?<StateMessage kind="empty" message={t.none}/>
    :<><WorklistTable caption={t.waiting} columns={proposalColumns} rows={proposals} rowKey={p=>p.proposalId}/>
     {waiting&&mayApprove&&<div className={styles.reject}><Field label={t.note} lang={lang}><input value={note} onChange={e=>setNote(e.target.value)} autoComplete="off"/></Field></div>}</>}
  </Panel>
  <Panel title={t.live}>
   {live===undefined?<StateMessage kind="loading" message={t.loading}/>:live===null?<StateMessage kind="error" message={t.unread} action={retry}/>:!live.length?<StateMessage kind="empty" message={t.none}/>
    :<><WorklistTable caption={t.live} columns={liveColumns} rows={live} rowKey={r=>r.policyId}/>
     {/* A removal cites the policy it follows: the same reference the form that proposes a rule asks for. */}
     {mayPropose&&<div className={styles.reject}><Field label={t.source} lang={lang}><input value={f.source??""} onChange={e=>set("source")(e.target.value)} autoComplete="off" spellCheck={false}/></Field></div>}</>}
  </Panel>
  {!mayPropose&&<p className={ui.helper} role="status">{lang==="fr"?"Votre poste permet de lire ces règles, pas de les proposer. Le technicien de la banque de sang les prépare.":"Your job may read these rules, not propose them. The blood bank scientist prepares them."}</p>}
  {mayPropose&&<InFrontDialog open={proposing} onClose={()=>setProposing(false)} title={t.propose} icon={Send} lang={lang} busy={busy}>
  {proposing&&notice&&<p className={ui.message} data-kind={notice.kind} role="alert"><CircleAlert aria-hidden="true"/>{notice.text}</p>}
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.propose} columns={2}>
    {kinds.length>1&&<Field label={t.kind} lang={lang} wide><select value={kind} onChange={e=>{setKind(e.target.value as Kind);setFormError("");}}>{kinds.map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></Field>}
    {FIELDS[kind].map(input)}
    {kind==="COMPATIBILITY"&&<><Field label={t.crossmatchRequired} lang={lang}><select value={f.crossmatchRequired??"false"} onChange={e=>{const yes=e.target.value==="true";set("crossmatchRequired")(e.target.value);/* The code the "New cross-match" form sends for "Compatible"; it can be changed. */if(yes&&!f.crossmatchAcceptedResult)set("crossmatchAcceptedResult")("COMPATIBLE");}}><option value="false">{t.no}</option><option value="true">{t.yes}</option></select></Field>{input("crossmatchAcceptedResult")}</>}
    {input("source")}
    <FacilityDateTimeInput label={t.from} lang={lang} required value={f.from??""} onChange={set("from")}/>
    <FacilityDateTimeInput label={t.until} lang={lang} required value={f.until??""} onChange={set("until")}/>
   </FormSection>
   <FormError message={formError}/>
   <FormActions primary={t.propose} icon={<Send aria-hidden="true"/>} busy={busy}/></form></InFrontDialog>}
  {dialog}
 </div>;
}

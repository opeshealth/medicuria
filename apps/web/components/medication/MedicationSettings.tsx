"use client";
/** Prescribing rules, interaction list and release policy, inside the prescribing workbench. Calls the medicine service through lib/medication/client,
 * which refuses the proposer as approver where the hospital asks for a second person. */
import {Archive,Check,Send} from "lucide-react";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import {medicationCall} from "../../lib/medication/client";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
import {staffName,useStaffNames} from "../notes/use-staff-names";
/**
 * M08-S04 medication content settings: the governed rule package, the drug interaction list and the authorization ticket policy. Each is a versioned proposal with an evidence
 * reference; it is used only after it is approved, by a different person unless the hospital switched the rule medication.lists_second_person off (clinical-core decides). No rule, input or reason code is suggested here:
 * the rule package is the hospital's reviewed content, pasted as it was approved.
 */
type Row={kind:string;version:number;status:string;payloadHash:string;evidenceRef:string;proposedBy:string;approvedBy:string|null;proposedByMe?:boolean;ownProposalAllowed?:boolean};
/** May this reader approve the row? Their own only where the hospital allows one person; the service checks it again. */
const mayApprove=(r:Row)=>r.status==="DRAFT"&&(r.proposedByMe!==true||r.ownProposalAllowed===true);
const text={
 en:{title:"Medication content settings",intro:"A new version is used only after it is approved. Clinical content comes from the hospital's reviewed source; none is provided here.",
  kind:"Setting",rules:"Rule package (reviewed content)",interactions:"Drug interaction list (reviewed content)",pairs:"Interaction pairs, pasted exactly as approved (each pair lists the formulary entries on each side, the severity, the code and the action)",ixReasons:"Reasons allowed for overriding an interaction, separated by commas (may be empty)",policy:"Release request validity",ttl:"How long a release request stays valid (seconds, 1 to 86400)",inputs:"Safety information required, separated by commas",
  ruleJson:"Rules, pasted exactly as approved",reasons:"Reasons allowed for overriding a warning, separated by commas (may be empty)",evidence:"Evidence reference (committee decision, document)",
  propose:"Propose",proposedBy:"Proposed by",approvedBy:"Approved by",checkerNote:"Waiting versions are listed first. Only a person other than the one who proposed a version can approve it.",ownNote:"Waiting versions are listed first. Your hospital lets the person who proposed a version approve it.",approve:"Approve",retire:"Retire",version:"Version",status:"Status",none:"Nothing has been proposed yet.",ok:"Saved.",invalid:"Check the values and the evidence reference.",
  states:{DRAFT:"Waiting for approval",ACTIVE:"In use",RETIRED:"Retired"} as Record<string,string>},
 fr:{title:"Paramètres du contenu médicamenteux",intro:"Une nouvelle version n'est utilisée qu'après son approbation. Le contenu clinique vient de la source revue de l'hôpital ; aucun n'est fourni ici.",
  kind:"Paramètre",rules:"Ensemble de règles (contenu revu)",interactions:"Liste des interactions médicamenteuses (contenu revu)",pairs:"Paires d'interactions, collées exactement telles qu'approuvées (chaque paire indique les entrées du formulaire de chaque côté, la gravité, le code et l'action)",ixReasons:"Motifs admis pour déroger à une interaction, séparés par des virgules (peut être vide)",policy:"Validité des demandes de libération",ttl:"Durée de validité d'une demande de libération (secondes, 1 à 86400)",inputs:"Données requises, séparées par des virgules",
  ruleJson:"Règles, collées exactement telles qu'approuvées",reasons:"Motifs admis pour déroger à un avertissement, séparés par des virgules (peut être vide)",evidence:"Référence de la preuve (décision du comité, document)",
  propose:"Proposer",proposedBy:"Proposée par",approvedBy:"Approuvée par",checkerNote:"Les versions en attente sont listées en premier. Seule une personne autre que celle qui a proposé une version peut l'approuver.",ownNote:"Les versions en attente sont listées en premier. Votre hôpital permet à la personne qui a proposé une version de l'approuver.",approve:"Approuver",retire:"Retirer",version:"Version",status:"État",none:"Rien n'a encore été proposé.",ok:"Enregistré.",invalid:"Vérifiez les valeurs et la référence de la preuve.",
  states:{DRAFT:"En attente d'approbation",ACTIVE:"En vigueur",RETIRED:"Retirée"} as Record<string,string>},
};
const subject=(r:Row)=>(r.kind==="M08_RULE_PACKAGE"?"rules-":r.kind==="M08_INTERACTION_CONTENT"?"interactions-":"policy-")+r.version;
type Kind="M08_RULE_PACKAGE"|"M08_RELEASE_POLICY"|"M08_INTERACTION_CONTENT";
const list=(v:string)=>v.split(",").map(x=>x.trim()).filter(Boolean);
export function MedicationSettings({lang}:{lang:"en"|"fr"}){
 const t=text[lang];
 const staff=useStaffNames(),who=(id:string|null)=>id?staffName(staff,id,lang):"-";
 const [rows,setRows]=useState<Row[]>([]),[kind,setKind]=useState<Kind>("M08_RELEASE_POLICY");
 const kindName=(k:string)=>k==="M08_RULE_PACKAGE"?t.rules:k==="M08_INTERACTION_CONTENT"?t.interactions:t.policy;
 const [f,setF]=useState<Record<string,string>>({}),[busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const load=useCallback(async()=>{const r=await medicationCall<{items:Row[]}>("GET","configList");if(r.ok)setRows(r.data.items);else setNotice(serverMessage(r.error,lang));},[]);
 useEffect(()=>{void load();},[load]);
 const post=async(route:string,body:unknown)=>{if(busy)return;setBusy(true);setNotice("");try{const r=await medicationCall("POST",route,body);setNotice(r.ok?t.ok:serverMessage(r.error,lang));if(r.ok)await load();}finally{setBusy(false);}};
 const propose=()=>{
  let payload:Record<string,unknown>;
  if(kind==="M08_RELEASE_POLICY"){const n=Number(f.ttl);if(!Number.isInteger(n)||n<1||n>86400){setNotice(t.invalid);return;}payload={ticketTtlSeconds:n};}
  else if(kind==="M08_INTERACTION_CONTENT"){let pairs:unknown;try{pairs=JSON.parse(f.pairs??"");}catch{setNotice(t.invalid);return;}
   if(!Array.isArray(pairs)||!pairs.length){setNotice(t.invalid);return;}
   payload={pairs,overrideReasonCodes:list(f.ixReasons??"")};}
  else{let rules:unknown;try{rules=JSON.parse(f.rules??"");}catch{setNotice(t.invalid);return;}
   if(!Array.isArray(rules)||!rules.length){setNotice(t.invalid);return;}
   payload={requiredInputIds:list(f.inputs??""),rules,overrideReasonCodes:list(f.reasons??"")};}
  void post("configPropose",{kind,payload,evidenceRef:(f.evidence??"").trim()});
 };
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 return <section className={styles.panel} aria-labelledby="m08-settings">
  <h2 id="m08-settings">{t.title}</h2><p>{t.intro}</p>
  <div aria-live="polite">{notice&&<p role="status">{notice}</p>}</div>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}><RequiredNote lang={lang}/>
   <FormSection legend={t.title}>
    <Field label={t.kind} lang={lang} required><select value={kind} onChange={e=>setKind(e.target.value as typeof kind)}><option value="M08_RELEASE_POLICY">{t.policy}</option><option value="M08_RULE_PACKAGE">{t.rules}</option><option value="M08_INTERACTION_CONTENT">{t.interactions}</option></select></Field>
    {kind==="M08_INTERACTION_CONTENT"?<>
     <Field label={t.pairs} lang={lang} required><textarea rows={8} value={f.pairs??""} onChange={set("pairs")} spellCheck={false}/></Field>
     <Field label={t.ixReasons} lang={lang}><input value={f.ixReasons??""} onChange={set("ixReasons")}/></Field></>
    :kind==="M08_RELEASE_POLICY"?<Field label={t.ttl} lang={lang} required><input inputMode="numeric" value={f.ttl??""} onChange={set("ttl")}/></Field>:<>
     <Field label={t.inputs} lang={lang} required><input value={f.inputs??""} onChange={set("inputs")}/></Field>
     <Field label={t.ruleJson} lang={lang} required><textarea rows={6} value={f.rules??""} onChange={set("rules")} spellCheck={false}/></Field>
     <Field label={t.reasons} lang={lang}><input value={f.reasons??""} onChange={set("reasons")}/></Field></>}
    <Field label={t.evidence} lang={lang} required><input value={f.evidence??""} maxLength={256} onChange={set("evidence")}/></Field>
   </FormSection>
   <FormActions primary={t.propose} primaryClassName={actions.secondary} icon={<Send aria-hidden="true"/>} busy={busy}/>
  </form>
  {rows.length===0?<p>{t.none}</p>:<><p className={styles.muted}>{rows.some(r=>r.ownProposalAllowed===true)?t.ownNote:t.checkerNote}</p><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.kind}</th><th scope="col">{t.version}</th><th scope="col">{t.status}</th><th scope="col">{t.evidence}</th><th scope="col">{t.proposedBy}</th><th scope="col">{t.approvedBy}</th><th scope="col"></th></tr></thead>
   <tbody>{[...rows].sort((a,b)=>Number(b.status==="DRAFT")-Number(a.status==="DRAFT")).map(r=><tr key={r.kind+r.version}><td>{kindName(r.kind)}</td><td>{r.version}</td><td>{t.states[r.status]??stateLabel(r.status,lang)}</td><td>{r.evidenceRef}</td><td>{who(r.proposedBy)}</td><td>{who(r.approvedBy)}</td>
    <td>{mayApprove(r)&&<button className="button" type="button" disabled={busy} onClick={()=>void post("configApprove/"+subject(r),{})}><Check aria-hidden="true"/>{t.approve}</button>}
     {r.status==="ACTIVE"&&<button className="button" type="button" disabled={busy} onClick={()=>void post("configRetire/"+subject(r),{})}><Archive aria-hidden="true"/>{t.retire}</button>}</td></tr>)}</tbody></table></div></>}
 </section>;
}

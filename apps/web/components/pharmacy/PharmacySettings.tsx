"use client";
/** Pharmacy settings with their versions and review. */
import {stateLabel} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import styles from "./pharmacy.module.css";
import {CODE,PHARMACY_SETTING_KINDS,pharmacySettingBody,type PharmacySettingKind} from "../../lib/pharmacy/settings";
import {Archive,ArrowRight,Check,Send,X} from "lucide-react";
import Link from "next/link";
import {Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {UnreadList} from "../app-shell/ListRead";
import {Badge,StateMessage} from "../dashboards/kit";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import drawn from "./pharmacy-drawn.module.css";
import {confirmEnding} from "../ui/confirm-ending";
const I={size:20,"aria-hidden":true} as const;
/**
 * Pharmacy settings: the hospital's own lists and limits (medicines that need a witness, largest quantity, reasons for stock movements, checks, waiting times).
 * A proposal is a new version; it is used only after a DIFFERENT person approves it, unless the hospital says one person is enough (the pharmacy service decides) and every step is recorded.
 * Nothing is pre-filled: every value is entered by the hospital with its source, never suggested by this screen.
 */
type Row=Record<string,unknown>;
type Locale="en"|"fr";
const KINDS=PHARMACY_SETTING_KINDS;
type Kind=PharmacySettingKind;
const text={
 en:{title:"Pharmacy settings",intro:"A new value is a proposal. It applies only after another authorised person approves it. Clinical values come from the hospital's approved source.",
  kind:"Setting group",key:"Applies to",product:"Medicine code",movement:"Movement type",movements:{RECEIPT:"Receipt",RETURN:"Return",ADJUST_IN:"Adjustment in",ADJUST_OUT:"Adjustment out"} as Record<string,string>,source:"Source of the value (document, committee decision)",codes:"List entries, separated by commas",controlled:"Controlled medicine",witness:"Witness required",
  maxQty:"Largest quantity per dispense",unit:"Unit",unconfirmed:"Seconds before an unconfirmed release becomes an exception",escalation:"Seconds before the exception is escalated",
  propose:"Propose",approve:"Approve",reject:"Reject",retire:"Retire",note:"Reason for rejecting",version:"Version",status:"Status",proposedBy:"Proposed by",value:"Value",actions:"Decision",none:"Nothing has been proposed for this group yet.",
  invalid:"Check the values: list entries in capital letters without spaces, numbers of at least 1, and a source of at least 3 characters.",
  kinds:{PRODUCT_CONTROL:"Controlled medicines and limits",MOVEMENT_REASONS:"Stock movement reasons",RECIPIENT_CHECKS:"Recipient checks",PREPARATION_CHECKS:"Preparation checks",RELEASE_TIMING:"Release timing",COUNT_REASONS:"Stock count reasons",STATISTICS:"Statistics definitions",DISPENSING:"Second check and giving less"} as Record<Kind,string>,statKey:"Definition",statKeys:{TRACER_MEDICINES:"Tracer medicines (medicine codes)",LOSS_REASONS:"Adjustment reasons that are losses",RELEASE_WAIT_HOURS:"Hours before a dispense counts as stuck in release (1 to 720; 24 until set)",MOVEMENT_WAIT_HOURS:"Hours before a stock movement request counts as waiting too long (1 to 720; 168 until set)"} as Record<string,string>,hours:"Hours",
  states:{PROPOSED:"Waiting for review",ACTIVE:"In use",REJECTED:"Rejected",RETIRED:"Retired"} as Record<string,string>},
 fr:{title:"Paramètres de la pharmacie",intro:"Une nouvelle valeur est une proposition. Elle s'applique seulement après l'approbation d'une autre personne autorisée. Les valeurs cliniques viennent de la source approuvée de l'hôpital.",
  kind:"Groupe de paramètres",key:"S'applique à",product:"Code du médicament",movement:"Type de mouvement",movements:{RECEIPT:"Réception",RETURN:"Retour",ADJUST_IN:"Ajustement positif",ADJUST_OUT:"Ajustement négatif"} as Record<string,string>,source:"Source de la valeur (document, décision du comité)",codes:"Éléments de la liste, séparés par des virgules",controlled:"Médicament contrôlé",witness:"Témoin requis",
  maxQty:"Quantité maximale par dispensation",unit:"Unité",unconfirmed:"Secondes avant qu'une libération non confirmée devienne une exception",escalation:"Secondes avant l'escalade de l'exception",
  propose:"Proposer",approve:"Approuver",reject:"Rejeter",retire:"Retirer",note:"Motif du rejet",version:"Version",status:"État",proposedBy:"Proposé par",value:"Valeur",actions:"Décision",none:"Rien n'a encore été proposé pour ce groupe.",
  invalid:"Vérifiez les valeurs : éléments de liste en majuscules sans espace, nombres d'au moins 1 et une source d'au moins 3 caractères.",
  kinds:{PRODUCT_CONTROL:"Médicaments contrôlés et limites",MOVEMENT_REASONS:"Motifs de mouvement de stock",RECIPIENT_CHECKS:"Contrôles du destinataire",PREPARATION_CHECKS:"Contrôles de préparation",RELEASE_TIMING:"Délais de libération",COUNT_REASONS:"Motifs d’inventaire",STATISTICS:"Définitions statistiques",DISPENSING:"Second contrôle et remise partielle"} as Record<Kind,string>,statKey:"Définition",statKeys:{TRACER_MEDICINES:"Médicaments traceurs (codes des médicaments)",LOSS_REASONS:"Motifs d'ajustement qui sont des pertes",RELEASE_WAIT_HOURS:"Heures avant qu'une délivrance soit comptée bloquée en libération (1 à 720 ; 24 tant que non défini)",MOVEMENT_WAIT_HOURS:"Heures avant qu'une demande de mouvement de stock soit comptée en attente trop longue (1 à 720 ; 168 tant que non défini)"} as Record<string,string>,hours:"Heures",
  states:{PROPOSED:"En attente de revue",ACTIVE:"En vigueur",REJECTED:"Rejetée",RETIRED:"Retirée"} as Record<string,string>},
};
/** The pharmacy rules of kind DISPENSING, under the names they have in the control panel (registers/facility-settings.d). */
const DISPENSING_WORDS:Record<string,[string,string]>={SECOND_CHECK_SCOPE:["Medicines that need a second person before release","Médicaments qui exigent une seconde personne avant la libération"],PARTIAL_REASON_REQUIRED:["Giving less than ordered needs a reason","Délivrer moins que prescrit exige un motif"],PARTIAL_REASONS:["Reasons allowed for giving less than ordered","Motifs admis pour délivrer moins que prescrit"]};
const s=(v:unknown)=>v==null?"":typeof v==="object"?JSON.stringify(v):String(v);
/** The pharmacy's own rules, by kind: propose with a source, review, retire. A rule counts only once it is approved. */
export function PharmacySettings({lang,get,post,busy,setNotice}:{lang:Locale;get:<X,>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>)=>Promise<boolean>;busy:boolean;setNotice:(s:string)=>void}){
 const t=text[lang];const staff=useStaffNames();
 const [kind,setKind]=useState<Kind>("MOVEMENT_REASONS"),[rows,setRows]=useState<Row[]|null>(null);
 const [f,setF]=useState<Record<string,string>>({}),[note,setNote]=useState("");
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const load=useCallback(async()=>{setRows(null);setRows(await get<Row[]>("config/"+kind));},[get,kind]);
 useEffect(()=>{void load();},[load]);
 // The service reads checks and timers under DEFAULT and movement reasons under the movement type, so those keys are not typed.
 const keyOf=()=>kind==="PRODUCT_CONTROL"?(f.key??"").trim():kind==="MOVEMENT_REASONS"?(f.key||"RECEIPT"):kind==="STATISTICS"?(f.key||"TRACER_MEDICINES"):kind==="DISPENSING"?(f.key||"SECOND_CHECK_SCOPE"):"DEFAULT";
 const shown=(v:unknown)=>{let o=v;if(typeof o==="string")try{o=JSON.parse(o);}catch{return s(v);}if(!o||typeof o!=="object")return s(o);const b=o as Row,yes=(x:unknown)=>x?(lang==="fr"?"Oui":"Yes"):(lang==="fr"?"Non":"No");
  if(Array.isArray(b.codes))return b.codes.map(c=>stateLabel(String(c),lang)).join(", ");
  if("required" in b)return yes(b.required);
  if("hours" in b)return t.hours+": "+s(b.hours);
  if("controlled" in b)return t.controlled+": "+yes(b.controlled)+" · "+t.witness+": "+yes(b.witnessRequired)+" · "+t.maxQty+": "+s(b.maxDispenseQuantity)+" "+s(b.unit);
  return t.unconfirmed+": "+s(b.unconfirmedExceptionSeconds)+" · "+t.escalation+": "+s(b.escalationSeconds);};
 const keyText=(v:unknown)=>t.movements[s(v)]??t.statKeys[s(v)]??DISPENSING_WORDS[s(v)]?.[lang==="fr"?1:0]??(s(v)==="DEFAULT"?"—":s(v));
 const propose=()=>{
  const body=pharmacySettingBody(kind,f),key=keyOf(),source=(f.source??"").trim();
  if(!body||!CODE.test(key)||source.length<3||source.length>400){setNotice(t.invalid);return;}
  void post("config/"+kind,{key,body,sourceCitation:source}).then(ok=>{if(ok)void load();});
 };
 const review=(id:string,approve:boolean)=>{
  if(!approve&&note.trim().length<3){setNotice(t.invalid);return;}
  void post("config/versions/"+id+"/review",{approve,note:approve?null:note.trim()}).then(ok=>{if(ok)void load();});
 };
 const field=(k:string,label:string,type="text")=><Field lang={lang} label={label} required><input id={"m13set-"+k} type={type} value={f[k]??""} onChange={set(k)} autoComplete="off" spellCheck={false}/></Field>;
 const yesNo=(k:string,label:string)=><Field lang={lang} label={label}><select id={"m13set-"+k} value={f[k]??"false"} onChange={set(k)}><option value="false">{lang==="fr"?"Non":"No"}</option><option value="true">{lang==="fr"?"Oui":"Yes"}</option></select></Field>;
 return <section className={styles.panel+" "+drawn.sec} aria-labelledby="m13-settings">
  <h2 id="m13-settings">{t.title}</h2><p className={styles.intro}>{t.intro}</p>
  <p><Link className="button-secondary" href="/workforce/clinical/first-day-setup"><ArrowRight aria-hidden="true"/>{lang==="fr"?"Mise en service clinique":"First-day clinical set-up"}</Link></p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.kinds[kind]} columns={2}>
    <Field lang={lang} label={t.kind}><select id="m13set-kind" value={kind} onChange={e=>{setKind(e.target.value as Kind);setF({});}}>{KINDS.map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></Field>
    {kind==="PRODUCT_CONTROL"&&field("key",t.product)}
    {kind==="MOVEMENT_REASONS"&&<Field lang={lang} label={t.movement} required><select id="m13set-key" value={f.key||"RECEIPT"} onChange={set("key")}>{Object.entries(t.movements).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>}
    {kind==="STATISTICS"&&<Field lang={lang} label={t.statKey} required><select id="m13set-key" value={f.key||"TRACER_MEDICINES"} onChange={set("key")}>{Object.entries(t.statKeys).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>}
    {kind==="DISPENSING"&&<Field lang={lang} label={t.key} required><select id="m13set-key" value={f.key||"SECOND_CHECK_SCOPE"} onChange={set("key")}>{Object.entries(DISPENSING_WORDS).map(([k,v])=><option key={k} value={k}>{v[lang==="fr"?1:0]}</option>)}</select></Field>}
    {kind==="DISPENSING"&&(f.key||"SECOND_CHECK_SCOPE")==="SECOND_CHECK_SCOPE"?<Field lang={lang} label={t.value}><select id="m13set-scope" value={f.scope??"CONTROLLED"} onChange={set("scope")}><option value="CONTROLLED">{lang==="fr"?"Médicaments contrôlés":"Controlled medicines"}</option><option value="ALL">{lang==="fr"?"Tous les médicaments":"Every medicine"}</option></select></Field>
     :kind==="DISPENSING"&&f.key==="PARTIAL_REASON_REQUIRED"?<Field lang={lang} label={t.value}><select id="m13set-required" value={f.required??"true"} onChange={set("required")}><option value="true">{lang==="fr"?"Oui":"Yes"}</option><option value="false">{lang==="fr"?"Non":"No"}</option></select></Field>
     :kind==="STATISTICS"&&(f.key==="RELEASE_WAIT_HOURS"||f.key==="MOVEMENT_WAIT_HOURS")?field("hours",t.hours,"number")
     :kind==="RELEASE_TIMING"?<>{field("unconfirmed",t.unconfirmed,"number")}{field("escalation",t.escalation,"number")}</>
     :kind==="PRODUCT_CONTROL"?<>{yesNo("controlled",t.controlled)}{yesNo("witness",t.witness)}{field("maxQty",t.maxQty)}{field("unit",t.unit)}</>
     :field("codes",t.codes)}
    {field("source",t.source)}
   </FormSection>
   <FormActions primary={t.propose} icon={<Send {...I}/>} primaryClassName={styles.primaryAction+" "+drawn.b+" "+drawn.p} disabled={busy}/>
  </form>
  {!rows&&<UnreadList/>}
  {rows&&!rows.length&&<StateMessage kind="empty" message={t.none}/>}
  {rows&&rows.length>0&&<><div className="form-stack"><Field lang={lang} label={t.note}><input id="m13set-note" value={note} onChange={e=>setNote(e.target.value)}/></Field></div>
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.key}</th><th scope="col">{t.version}</th><th scope="col">{t.value}</th><th scope="col">{t.status}</th><th scope="col">{t.proposedBy}</th><th scope="col">{t.actions}</th></tr></thead>
   <tbody>{rows.map(r=><tr key={s(r.configId)}><td data-label={t.key}>{keyText(r.configKey)}</td><td data-label={t.version}>{s(r.version)}</td><td data-label={t.value}>{shown(r.body)}</td><td data-label={t.status}><Badge tone={r.status==="ACTIVE"?"good":r.status==="PROPOSED"?"warning":undefined}>{t.states[s(r.status)]??stateLabel(r.status,lang)}</Badge></td><td data-label={t.proposedBy}>{staffName(staff,s(r.proposedBy),lang)}</td>
    <td data-label={t.actions}>{r.status==="PROPOSED"&&r.proposedByMe===true&&r.ownProposalAllowed!==true&&<span>{lang==="fr"?"Votre proposition : une autre personne décide.":"Your proposal: another person decides."}</span>}{r.status==="PROPOSED"&&(r.proposedByMe!==true||r.ownProposalAllowed===true)&&<div className={styles.actions+" "+drawn.bar}><button type="button" disabled={busy} onClick={()=>review(s(r.configId),true)}><Check {...I}/>{t.approve}</button><button type="button" disabled={busy} onClick={()=>review(s(r.configId),false)}><X {...I}/>{t.reject}</button></div>}
     {r.status==="ACTIVE"&&typeof r.retirementAskedByMe==="boolean"&&<span>{lang==="fr"?"Retrait demandé : une autre personne décide.":"Retiring it was asked: another person decides."}</span>}{r.status==="ACTIVE"&&r.retirementAskedByMe!==true&&<button type="button" disabled={busy} onClick={()=>void confirmEnding(lang,t.retire,keyText(r.configKey)+" · "+t.version+" "+s(r.version),lang==="fr"?"La pharmacie n’applique plus cette règle tant qu’une autre version n’est pas approuvée. Pour un médicament contrôlé, une autre personne décide d’abord.":"The pharmacy no longer applies this rule until another version is approved. For a controlled medicine, another person decides first.").then(yes=>{if(yes)void post("config/versions/"+s(r.configId)+"/retire",{}).then(ok=>{if(ok)void load();});})}><Archive {...I}/>{t.retire}</button>}</td></tr>)}</tbody></table></div></>}
 </section>;
}

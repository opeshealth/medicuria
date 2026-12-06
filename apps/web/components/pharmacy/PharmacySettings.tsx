"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import styles from "./pharmacy.module.css";
import {CODE,PHARMACY_SETTING_KINDS,pharmacySettingBody,type PharmacySettingKind} from "../../lib/pharmacy/settings";
import {Archive,Check,Send,X} from "lucide-react";
import {Field,FormActions,FormSection,RequiredNote} from "../dashboards/kit/Form";
import {UnreadList} from "../app-shell/ListRead";
const I={size:20,"aria-hidden":true} as const;
/**
 * M13-S03 pharmacy settings (governed configuration). A proposal is a new immutable version; it is used only after a DIFFERENT person approves it
 * (the service refuses the proposer as reviewer), and every step is audited by the service in the same transaction. Nothing is pre-filled:
 * controlled-medicine rules, limits, reason codes and timers are entered by the hospital with their source, never suggested by this screen.
 */
type Row=Record<string,unknown>;
type Locale="en"|"fr";
const KINDS=PHARMACY_SETTING_KINDS;
type Kind=PharmacySettingKind;
const text={
 en:{title:"Pharmacy settings",intro:"A new value is a proposal. It applies only after another authorised person approves it. Clinical values come from the hospital's approved source.",
  kind:"Setting group",key:"Code",product:"Product code",movement:"Movement type",movements:{RECEIPT:"Receipt",RETURN:"Return",ADJUST_IN:"Adjustment in",ADJUST_OUT:"Adjustment out"} as Record<string,string>,source:"Source of the value (document, committee decision)",codes:"Codes, separated by commas",controlled:"Controlled medicine",witness:"Witness required",
  maxQty:"Largest quantity per dispense",unit:"Unit",unconfirmed:"Seconds before an unconfirmed release is an exception",escalation:"Seconds before escalation",
  propose:"Propose",approve:"Approve",reject:"Reject",retire:"Retire",note:"Reason for rejecting",version:"Version",status:"Status",proposedBy:"Proposed by",value:"Value",none:"No version yet.",
  invalid:"Check the values: codes in capitals, numbers of at least 1, a source of at least 3 characters.",
  kinds:{PRODUCT_CONTROL:"Product control",MOVEMENT_REASONS:"Stock movement reasons",RECIPIENT_CHECKS:"Recipient checks",PREPARATION_CHECKS:"Preparation checks",RELEASE_TIMING:"Release timing"} as Record<Kind,string>,
  states:{PROPOSED:"Waiting for review",ACTIVE:"In use",REJECTED:"Rejected",RETIRED:"Retired"} as Record<string,string>},
 fr:{title:"Paramètres de la pharmacie",intro:"Une nouvelle valeur est une proposition. Elle s'applique seulement après l'approbation d'une autre personne autorisée. Les valeurs cliniques viennent de la source approuvée de l'hôpital.",
  kind:"Groupe de paramètres",key:"Code",product:"Code du produit",movement:"Type de mouvement",movements:{RECEIPT:"Réception",RETURN:"Retour",ADJUST_IN:"Ajustement positif",ADJUST_OUT:"Ajustement négatif"} as Record<string,string>,source:"Source de la valeur (document, décision du comité)",codes:"Codes, séparés par des virgules",controlled:"Médicament contrôlé",witness:"Témoin requis",
  maxQty:"Quantité maximale par dispensation",unit:"Unité",unconfirmed:"Secondes avant qu'une libération non confirmée devienne une exception",escalation:"Secondes avant l'escalade",
  propose:"Proposer",approve:"Approuver",reject:"Rejeter",retire:"Retirer",note:"Motif du rejet",version:"Version",status:"État",proposedBy:"Proposé par",value:"Valeur",none:"Aucune version pour l'instant.",
  invalid:"Vérifiez les valeurs : codes en majuscules, nombres d'au moins 1, une source d'au moins 3 caractères.",
  kinds:{PRODUCT_CONTROL:"Contrôle du produit",MOVEMENT_REASONS:"Motifs de mouvement de stock",RECIPIENT_CHECKS:"Contrôles du destinataire",PREPARATION_CHECKS:"Contrôles de préparation",RELEASE_TIMING:"Délais de libération"} as Record<Kind,string>,
  states:{PROPOSED:"En attente de revue",ACTIVE:"En vigueur",REJECTED:"Rejetée",RETIRED:"Retirée"} as Record<string,string>},
};
const s=(v:unknown)=>v==null?"":typeof v==="object"?JSON.stringify(v):String(v);
export function PharmacySettings({lang,get,post,busy,setNotice}:{lang:Locale;get:<X,>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>)=>Promise<boolean>;busy:boolean;setNotice:(s:string)=>void}){
 const t=text[lang];
 const [kind,setKind]=useState<Kind>("MOVEMENT_REASONS"),[rows,setRows]=useState<Row[]|null>(null);
 const [f,setF]=useState<Record<string,string>>({}),[note,setNote]=useState("");
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const load=useCallback(async()=>{setRows(null);setRows(await get<Row[]>("config/"+kind));},[get,kind]);
 useEffect(()=>{void load();},[load]);
 // The service reads checks and timers under DEFAULT and movement reasons under the movement type, so those keys are not typed.
 const keyOf=()=>kind==="PRODUCT_CONTROL"?(f.key??"").trim():kind==="MOVEMENT_REASONS"?(f.key||"RECEIPT"):"DEFAULT";
 const shown=(v:unknown)=>{let o=v;if(typeof o==="string")try{o=JSON.parse(o);}catch{return s(v);}if(!o||typeof o!=="object")return s(o);const b=o as Row,yes=(x:unknown)=>x?(lang==="fr"?"Oui":"Yes"):(lang==="fr"?"Non":"No");
  if(Array.isArray(b.codes))return b.codes.map(c=>stateLabel(String(c),lang)).join(", ");
  if("controlled" in b)return t.controlled+": "+yes(b.controlled)+" · "+t.witness+": "+yes(b.witnessRequired)+" · "+t.maxQty+": "+s(b.maxDispenseQuantity)+" "+s(b.unit);
  return t.unconfirmed+": "+s(b.unconfirmedExceptionSeconds)+" · "+t.escalation+": "+s(b.escalationSeconds);};
 const keyText=(v:unknown)=>t.movements[s(v)]??(s(v)==="DEFAULT"?"—":s(v));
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
 return <section className={styles.panel} aria-labelledby="m13-settings">
  <h2 id="m13-settings">{t.title}</h2><p className={styles.intro}>{t.intro}</p>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();propose();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.kinds[kind]} columns={2}>
    <Field lang={lang} label={t.kind}><select id="m13set-kind" value={kind} onChange={e=>{setKind(e.target.value as Kind);setF({});}}>{KINDS.map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></Field>
    {kind==="PRODUCT_CONTROL"&&field("key",t.product)}
    {kind==="MOVEMENT_REASONS"&&<Field lang={lang} label={t.movement} required><select id="m13set-key" value={f.key||"RECEIPT"} onChange={set("key")}>{Object.entries(t.movements).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></Field>}
    {kind==="RELEASE_TIMING"?<>{field("unconfirmed",t.unconfirmed,"number")}{field("escalation",t.escalation,"number")}</>
     :kind==="PRODUCT_CONTROL"?<>{yesNo("controlled",t.controlled)}{yesNo("witness",t.witness)}{field("maxQty",t.maxQty)}{field("unit",t.unit)}</>
     :field("codes",t.codes)}
    {field("source",t.source)}
   </FormSection>
   <FormActions primary={t.propose} icon={<Send {...I}/>} primaryClassName={styles.primaryAction} disabled={busy}/>
  </form>
  {!rows&&<UnreadList/>}
  {rows&&!rows.length&&<p role="status">{t.none}</p>}
  {rows&&rows.length>0&&<><div className="form-stack"><Field lang={lang} label={t.note}><input id="m13set-note" value={note} onChange={e=>setNote(e.target.value)}/></Field></div>
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.key}</th><th scope="col">{t.version}</th><th scope="col">{t.value}</th><th scope="col">{t.status}</th><th scope="col">{t.proposedBy}</th><th scope="col"></th></tr></thead>
   <tbody>{rows.map(r=><tr key={s(r.configId)}><td>{keyText(r.configKey)}</td><td>{s(r.version)}</td><td>{shown(r.body)}</td><td>{t.states[s(r.status)]??stateLabel(r.status,lang)}</td><td>{s(r.proposedBy).slice(0,8)}</td>
    <td>{r.status==="PROPOSED"&&<><button type="button" disabled={busy} onClick={()=>review(s(r.configId),true)}><Check {...I}/>{t.approve}</button><button type="button" disabled={busy} onClick={()=>review(s(r.configId),false)}><X {...I}/>{t.reject}</button></>}
     {r.status==="ACTIVE"&&<button type="button" disabled={busy} onClick={()=>void post("config/versions/"+s(r.configId)+"/retire",{}).then(ok=>{if(ok)void load();})}><Archive {...I}/>{t.retire}</button>}</td></tr>)}</tbody></table></div></>}
 </section>;
}

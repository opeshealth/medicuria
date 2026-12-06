"use client";
import {stateLabel} from "../../lib/clinical/server-message";
import {useCallback,useEffect,useState} from "react";
import styles from "./pharmacy.module.css";
import {CODE,PHARMACY_SETTING_KINDS,pharmacySettingBody,type PharmacySettingKind} from "../../lib/pharmacy/settings";
import {Archive,Check,Send,X} from "lucide-react";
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
  kind:"Setting group",key:"Code",source:"Source of the value (document, committee decision)",codes:"Codes, separated by commas",controlled:"Controlled medicine",witness:"Witness required",
  maxQty:"Largest quantity per dispense",unit:"Unit",unconfirmed:"Seconds before an unconfirmed release is an exception",escalation:"Seconds before escalation",
  propose:"Propose",approve:"Approve",reject:"Reject",retire:"Retire",note:"Reason for rejecting",version:"Version",status:"Status",proposedBy:"Proposed by",value:"Value",none:"No version yet.",
  invalid:"Check the values: codes in capitals, numbers of at least 1, a source of at least 3 characters.",
  kinds:{PRODUCT_CONTROL:"Product control",MOVEMENT_REASONS:"Stock movement reasons",RECIPIENT_CHECKS:"Recipient checks",PREPARATION_CHECKS:"Preparation checks",RELEASE_TIMING:"Release timing"} as Record<Kind,string>,
  states:{PROPOSED:"Waiting for review",ACTIVE:"In use",REJECTED:"Rejected",RETIRED:"Retired"} as Record<string,string>},
 fr:{title:"Paramètres de la pharmacie",intro:"Une nouvelle valeur est une proposition. Elle s'applique seulement après l'approbation d'une autre personne autorisée. Les valeurs cliniques viennent de la source approuvée de l'hôpital.",
  kind:"Groupe de paramètres",key:"Code",source:"Source de la valeur (document, décision du comité)",codes:"Codes, séparés par des virgules",controlled:"Médicament contrôlé",witness:"Témoin requis",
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
 const load=useCallback(async()=>{setRows(null);setRows(await get<Row[]>("config/"+kind)??[]);},[get,kind]);
 useEffect(()=>{void load();},[load]);
 const propose=()=>{
  const body=pharmacySettingBody(kind,f),key=(f.key??"").trim(),source=(f.source??"").trim();
  if(!body||!CODE.test(key)||source.length<3||source.length>400){setNotice(t.invalid);return;}
  void post("config/"+kind,{key,body,sourceCitation:source}).then(ok=>{if(ok)void load();});
 };
 const review=(id:string,approve:boolean)=>{
  if(!approve&&note.trim().length<3){setNotice(t.invalid);return;}
  void post("config/versions/"+id+"/review",{approve,note:approve?null:note.trim()}).then(ok=>{if(ok)void load();});
 };
 const field=(k:string,label:string,type="text")=><label className={styles.field} htmlFor={"m13set-"+k}>{label}<input id={"m13set-"+k} type={type} value={f[k]??""} onChange={set(k)} autoComplete="off" spellCheck={false}/></label>;
 const yesNo=(k:string,label:string)=><label className={styles.field} htmlFor={"m13set-"+k}>{label}<select id={"m13set-"+k} value={f[k]??"false"} onChange={set(k)}><option value="false">{lang==="fr"?"Non":"No"}</option><option value="true">{lang==="fr"?"Oui":"Yes"}</option></select></label>;
 return <section className={styles.panel} aria-labelledby="m13-settings">
  <h2 id="m13-settings">{t.title}</h2><p className={styles.intro}>{t.intro}</p>
  <div className={styles.grid}>
   <label className={styles.field} htmlFor="m13set-kind">{t.kind}<select id="m13set-kind" value={kind} onChange={e=>{setKind(e.target.value as Kind);setF({});}}>{KINDS.map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></label>
   {field("key",t.key)}
   {kind==="RELEASE_TIMING"?<>{field("unconfirmed",t.unconfirmed,"number")}{field("escalation",t.escalation,"number")}</>
    :kind==="PRODUCT_CONTROL"?<>{yesNo("controlled",t.controlled)}{yesNo("witness",t.witness)}{field("maxQty",t.maxQty)}{field("unit",t.unit)}</>
    :field("codes",t.codes)}
   {field("source",t.source)}
  </div>
  <div className={styles.actions}><button className={styles.primaryAction} type="button" disabled={busy} onClick={propose}><Send {...I}/>{t.propose}</button></div>
  {rows&&!rows.length&&<p role="status">{t.none}</p>}
  {rows&&rows.length>0&&<><label className={styles.field} htmlFor="m13set-note">{t.note}<input id="m13set-note" value={note} onChange={e=>setNote(e.target.value)}/></label>
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.key}</th><th scope="col">{t.version}</th><th scope="col">{t.value}</th><th scope="col">{t.status}</th><th scope="col">{t.proposedBy}</th><th scope="col"></th></tr></thead>
   <tbody>{rows.map(r=><tr key={s(r.configId)}><td>{s(r.configKey)}</td><td>{s(r.version)}</td><td><code>{s(r.body)}</code></td><td>{t.states[s(r.status)]??stateLabel(r.status,lang)}</td><td>{s(r.proposedBy).slice(0,8)}</td>
    <td>{r.status==="PROPOSED"&&<><button type="button" disabled={busy} onClick={()=>review(s(r.configId),true)}><Check {...I}/>{t.approve}</button><button type="button" disabled={busy} onClick={()=>review(s(r.configId),false)}><X {...I}/>{t.reject}</button></>}
     {r.status==="ACTIVE"&&<button type="button" disabled={busy} onClick={()=>void post("config/versions/"+s(r.configId)+"/retire",{}).then(ok=>{if(ok)void load();})}><Archive {...I}/>{t.retire}</button>}</td></tr>)}</tbody></table></div></>}
 </section>;
}

"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Archive,Pause,Play,Plus} from "lucide-react";
import {api,uuid,type Row} from "../../lib/insurance/client";
import {insuranceRefusal,payerRuleBody} from "../../lib/insurance/settings";
import styles from "./insurance.module.css";
/**
 * M20-S01 payer settings. Payer rules are financial: the service refuses a change on a payer in use (suspend it first) and only a person who did not make
 * the change may put the payer back in use (second person). Every step carries the payer version and is audited by insurance-core in the same transaction.
 * Nothing is pre-filled: codes, currencies and authorization rules come from the payer contract.
 */
const text={
 en:{title:"Payer settings",intro:"Rules can be changed only while the payer is in draft or suspended. Another authorised person then puts it in use.",
  name:"Payer name",create:"Add payer",payer:"Payer",status:"Status",version:"Version",kind:"Rule type",system:"Code system",code:"Code",description:"Description",auth:"Prior authorization required",
  saved:"Saved.",yes:"Yes",no:"No",action:"Action",add:"Add rule",retire:"Retire",activate:"Put in use",suspend:"Suspend",rules:"Rules",none:"No payer yet.",noRules:"No rule yet.",retired:"Retired",
  invalid:"Check the values: code system and code use letters, digits, dot, dash or underscore.",
  kinds:{CODE:"Accepted service or currency code",AUTH_REQUIRED:"Prior authorization rule",APPEAL_GROUND:"Appeal ground"} as Record<string,string>,
  states:{DRAFT:"Draft",ACTIVE:"In use",SUSPENDED:"Suspended"} as Record<string,string>},
 fr:{title:"Paramètres des payeurs",intro:"Les règles ne peuvent être modifiées que lorsque le payeur est en brouillon ou suspendu. Une autre personne autorisée le remet ensuite en service.",
  name:"Nom du payeur",create:"Ajouter un payeur",payer:"Payeur",status:"État",version:"Version",kind:"Type de règle",system:"Système de codes",code:"Code",description:"Description",auth:"Autorisation préalable requise",
  saved:"Enregistré.",yes:"Oui",no:"Non",action:"Action",add:"Ajouter la règle",retire:"Retirer",activate:"Mettre en service",suspend:"Suspendre",rules:"Règles",none:"Aucun payeur pour l'instant.",noRules:"Aucune règle pour l'instant.",retired:"Retirée",
  invalid:"Vérifiez les valeurs : le système de codes et le code utilisent des lettres, chiffres, point, tiret ou soulignement.",
  kinds:{CODE:"Code de service ou de devise accepté",AUTH_REQUIRED:"Règle d'autorisation préalable",APPEAL_GROUND:"Motif de recours"} as Record<string,string>,
  states:{DRAFT:"Brouillon",ACTIVE:"En service",SUSPENDED:"Suspendu"} as Record<string,string>},
};
const s=(v:unknown)=>v==null?"":String(v);
export function PayerSettings({lang,busy,setBusy,setNotice}:{lang:"en"|"fr";busy:boolean;setBusy:(b:boolean)=>void;setNotice:(s:string)=>void}){
 const t=text[lang];
 // The two reads below keep their own triggers; the language of a refusal message is read when it is shown.
 const langRef=useRef(lang);
 useEffect(()=>{langRef.current=lang;},[lang]);
 const [payers,setPayers]=useState<Row[]>([]),[payer,setPayer]=useState<Row|null>(null),[rules,setRules]=useState<Row[]>([]);
 const [name,setName]=useState(""),[f,setF]=useState<Record<string,string>>({kind:"CODE",auth:"true"});
 const load=useCallback(async()=>{const r=await api<Row[]>("GET","payers",{query:{limit:100}});if(r.ok){setPayers(r.data);setPayer(p=>r.data.find(x=>x.id===p?.id)??null);}else setNotice(insuranceRefusal(r.error,langRef.current));},[setNotice]);
 const loadRules=useCallback(async(id:string)=>{if(!uuid.test(id))return;const r=await api<Row[]>("GET","rules/"+id);setRules(r.ok?r.data:[]);if(!r.ok)setNotice(insuranceRefusal(r.error,langRef.current));},[setNotice]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{if(payer)void loadRules(s(payer.id));else setRules([]);},[payer,loadRules]);
 const send=async(route:string,body:unknown)=>{
  if(busy)return;setBusy(true);setNotice("");
  try{const r=await api<Row>("POST",route,{body});setNotice(r.ok?t.saved:insuranceRefusal(r.error,lang));if(r.ok){await load();if(payer)await loadRules(s(payer.id));}}
  finally{setBusy(false);}
 };
 const addRule=()=>{const body=payerRuleBody(f);if(!body||!payer){setNotice(t.invalid);return;}void send("rule-add/"+s(payer.id),body);};
 const status=(target:"ACTIVE"|"SUSPENDED")=>{if(payer)void send("payer-status/"+s(payer.id),{expectedVersion:Number(payer.version),target});};
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const editable=payer&&payer.status!=="ACTIVE";
 return <section aria-labelledby="m20-settings">
  <h2 id="m20-settings">{t.title}</h2><p>{t.intro}</p>
  <form onSubmit={e=>{e.preventDefault();if(name.trim().length<1||name.length>160){setNotice(t.invalid);return;}void send("payer-create",{name:name.trim()});}}>
   <div className={styles.grid}><label className={styles.field}>{t.name}<input value={name} maxLength={160} onChange={e=>setName(e.target.value)}/></label></div>
   <button disabled={busy} type="submit"><Plus aria-hidden="true"/>{t.create}</button></form>
  {payers.length===0?<p role="status">{t.none}</p>:
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.payer}</th><th scope="col">{t.status}</th><th scope="col">{t.version}</th></tr></thead>
    <tbody>{payers.map(p=><tr key={s(p.id)} aria-selected={payer?.id===p.id}><td><button type="button" className={styles.secondary} aria-pressed={payer?.id===p.id} onClick={()=>setPayer(p)}>{s(p.name)}</button></td><td>{t.states[s(p.status)]??s(p.status)}</td><td>{s(p.version)}</td></tr>)}</tbody></table></div>}
  {payer&&<>
   <h3>{t.rules} · {s(payer.name)}</h3>
   <div>{payer.status==="ACTIVE"?<button type="button" className={styles.secondary} disabled={busy} onClick={()=>status("SUSPENDED")}><Pause aria-hidden="true"/>{t.suspend}</button>:<button type="button" disabled={busy} onClick={()=>status("ACTIVE")}><Play aria-hidden="true"/>{t.activate}</button>}</div>
   {rules.length===0?<p role="status">{t.noRules}</p>:
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.kind}</th><th scope="col">{t.system}</th><th scope="col">{t.code}</th><th scope="col">{t.auth}</th><th scope="col">{t.action}</th></tr></thead>
     <tbody>{rules.map(r=><tr key={s(r.id)}><td>{t.kinds[s(r.rule_kind)]??s(r.rule_kind)}</td><td>{s(r.code_system)}</td><td>{s(r.code)}</td><td>{r.requires_authorization===true?t.yes:r.requires_authorization===false?t.no:"—"}</td>
      <td>{r.retired_at?t.retired:<button type="button" className={styles.secondary} disabled={busy||!editable} onClick={()=>void send("rule-retire/"+s(r.id),{})}><Archive aria-hidden="true"/>{t.retire}</button>}</td></tr>)}</tbody></table></div>}
   {editable&&<form onSubmit={e=>{e.preventDefault();addRule();}}><div className={styles.grid}>
    <label className={styles.field}>{t.kind}<select value={f.kind} onChange={set("kind")}>{Object.keys(t.kinds).map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></label>
    <label className={styles.field}>{t.system}<input value={f.system??""} onChange={set("system")}/></label>
    <label className={styles.field}>{t.code}<input value={f.code??""} onChange={set("code")}/></label>
    <label className={styles.field}>{t.description}<input value={f.description??""} maxLength={240} onChange={set("description")}/></label>
    {f.kind==="AUTH_REQUIRED"&&<label className={styles.field}>{t.auth}<select value={f.auth} onChange={set("auth")}><option value="true">{t.yes}</option><option value="false">{t.no}</option></select></label>}
   </div><button disabled={busy} type="submit"><Plus aria-hidden="true"/>{t.add}</button></form>}
  </>}
 </section>;
}

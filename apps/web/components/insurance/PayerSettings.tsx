"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {Archive,Building2,Pause,Play,Plus} from "lucide-react";
import {api,uuid,type Row} from "../../lib/insurance/client";
import {Field,FormActions,FormError,FormSection,RequiredNote} from "../dashboards/kit";
import {UnreadList} from "../app-shell/ListRead";
import actions from "../shared-pickers/actions.module.css";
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
  invalid:"Check the values: code system and code use letters, digits, dot, dash or underscore.",nameInvalid:"Enter a name of 2 to 160 characters.",systemHint:"For the accepted currency, use CURRENCY as the code system and the currency as the code.",appealHint:"Appeal grounds are always filed under APPEAL.",
  kinds:{CODE:"Accepted service or currency code",AUTH_REQUIRED:"Prior authorization rule",APPEAL_GROUND:"Appeal ground"} as Record<string,string>,
  states:{DRAFT:"Draft",ACTIVE:"In use",SUSPENDED:"Suspended"} as Record<string,string>},
 fr:{title:"Paramètres des payeurs",intro:"Les règles ne peuvent être modifiées que lorsque le payeur est en brouillon ou suspendu. Une autre personne autorisée le remet ensuite en service.",
  name:"Nom du payeur",create:"Ajouter un payeur",payer:"Payeur",status:"État",version:"Version",kind:"Type de règle",system:"Système de codes",code:"Code",description:"Description",auth:"Autorisation préalable requise",
  saved:"Enregistré.",yes:"Oui",no:"Non",action:"Action",add:"Ajouter la règle",retire:"Retirer",activate:"Mettre en service",suspend:"Suspendre",rules:"Règles",none:"Aucun payeur pour l'instant.",noRules:"Aucune règle pour l'instant.",retired:"Retirée",
  invalid:"Vérifiez les valeurs : le système de codes et le code utilisent des lettres, chiffres, point, tiret ou soulignement.",nameInvalid:"Saisissez un nom de 2 à 160 caractères.",systemHint:"Pour la devise acceptée, utilisez CURRENCY comme système de codes et la devise comme code.",appealHint:"Les motifs de recours sont toujours classés sous APPEAL.",
  kinds:{CODE:"Code de service ou de devise accepté",AUTH_REQUIRED:"Règle d'autorisation préalable",APPEAL_GROUND:"Motif de recours"} as Record<string,string>,
  states:{DRAFT:"Brouillon",ACTIVE:"En service",SUSPENDED:"Suspendu"} as Record<string,string>},
};
const s=(v:unknown)=>v==null?"":String(v);
export function PayerSettings({lang,busy,setBusy,setNotice,onChanged}:{lang:"en"|"fr";busy:boolean;setBusy:(b:boolean)=>void;setNotice:(s:string)=>void;onChanged?:()=>void}){
 const t=text[lang];
 // The two reads below keep their own triggers; the language of a refusal message is read when it is shown.
 const langRef=useRef(lang);
 useEffect(()=>{langRef.current=lang;},[lang]);
 const [payers,setPayers]=useState<Row[]>([]),[payerId,setPayerId]=useState(""),[rules,setRules]=useState<Row[]>([]);
 // A list is "none" only after a successful read; until then it is reading or failed.
 const [payersRead,setPayersRead]=useState<{ready:boolean;failure:{status:number;code:string}|null}>({ready:false,failure:null});
 const [rulesRead,setRulesRead]=useState<{id:string;failure:{status:number;code:string}|null}>({id:"",failure:null});
 const [name,setName]=useState(""),[f,setF]=useState<Record<string,string>>({kind:"CODE",auth:"true"});
 const [nameError,setNameError]=useState(""),[ruleError,setRuleError]=useState(""),[refusal,setRefusal]=useState<{form:string;message:string}|null>(null);
 const load=useCallback(async()=>{const r=await api<Row[]>("GET","payers",{query:{limit:100}});
  if(r.ok){setPayers(r.data);setPayersRead({ready:true,failure:null});}else{setPayers([]);setPayersRead({ready:false,failure:{status:r.status,code:r.error}});}},[]);
 const loadRules=useCallback(async(id:string)=>{if(!uuid.test(id))return;const r=await api<Row[]>("GET","rules/"+id);setRules(r.ok?r.data:[]);setRulesRead({id,failure:r.ok?null:{status:r.status,code:r.error}});},[]);
 useEffect(()=>{void load();},[load]);
 useEffect(()=>{setRules([]);setRulesRead({id:"",failure:null});if(payerId)void loadRules(payerId);},[payerId,loadRules]);
 const payer=payers.find(x=>x.id===payerId)??null;
 const send=async(form:string,route:string,body:unknown)=>{
  if(busy)return false;setBusy(true);setNotice("");setRefusal(null);
  try{const r=await api<Row>("POST",route,{body});
   if(r.ok){setNotice(t.saved);await load();if(payerId)await loadRules(payerId);onChanged?.();}
   else setRefusal({form,message:insuranceRefusal(r.error,langRef.current)});
   return r.ok;}
  finally{setBusy(false);}
 };
 const create=async()=>{const value=name.trim();if(value.length<2||value.length>160){setNameError(t.nameInvalid);return;}setNameError("");if(await send("create","payer-create",{name:value}))setName("");};
 const addRule=async()=>{
  const body=payerRuleBody(f.kind==="APPEAL_GROUND"?{...f,system:"APPEAL"}:f);
  if(!body||!payer){setRuleError(t.invalid);return;}
  setRuleError("");if(await send("rule","rule-add/"+s(payer.id),body))setF(x=>({kind:x.kind,auth:"true",system:x.system??""}));
 };
 const status=(target:"ACTIVE"|"SUSPENDED")=>{if(payer)void send("status","payer-status/"+s(payer.id),{expectedVersion:Number(payer.version),target});};
 const set=(k:string)=>(e:{target:{value:string}})=>setF(x=>({...x,[k]:e.target.value}));
 const editable=payer&&payer.status!=="ACTIVE";
 const refused=(form:string)=>refusal?.form===form?refusal.message:null;
 return <section aria-labelledby="m20-settings">
  <h2 id="m20-settings">{t.title}</h2><p>{t.intro}</p>
  {!payersRead.ready?<UnreadList failure={payersRead.failure} reading={!payersRead.failure}/>:payers.length===0?<p role="status">{t.none}</p>:
   <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.payer}</th><th scope="col">{t.status}</th><th scope="col">{t.version}</th></tr></thead>
    <tbody>{payers.map(p=><tr key={s(p.id)}><td><button type="button" className={actions.secondary} aria-pressed={payerId===p.id} onClick={()=>setPayerId(s(p.id))}><Building2 size={18} aria-hidden="true"/>{s(p.name)}</button></td><td>{t.states[s(p.status)]??s(p.status)}</td><td>{s(p.version)}</td></tr>)}</tbody></table></div>}
  <form className="form-stack" noValidate aria-label={t.create} onSubmit={e=>{e.preventDefault();void create();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.create}><Field label={t.name} lang={lang} required error={nameError}><input value={name} maxLength={160} onChange={e=>setName(e.target.value)}/></Field></FormSection>
   <FormError message={refused("create")}/>
   <FormActions primary={t.create} icon={<Plus size={18} aria-hidden="true"/>} busy={busy}/></form>
  {payer&&<>
   <h3>{t.rules} · {s(payer.name)}</h3>
   <FormError message={refused("status")}/>
   <div className={styles.actions}>{payer.status==="ACTIVE"?<button type="button" className={actions.secondary} disabled={busy} onClick={()=>status("SUSPENDED")}><Pause size={18} aria-hidden="true"/>{t.suspend}</button>:<button type="button" disabled={busy} onClick={()=>status("ACTIVE")}><Play size={18} aria-hidden="true"/>{t.activate}</button>}</div>
   {rulesRead.id!==payerId||rulesRead.failure?<UnreadList failure={rulesRead.failure} reading={!rulesRead.failure}/>:rules.length===0?<p role="status">{t.noRules}</p>:
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th scope="col">{t.kind}</th><th scope="col">{t.system}</th><th scope="col">{t.code}</th><th scope="col">{t.description}</th><th scope="col">{t.auth}</th><th scope="col">{t.action}</th></tr></thead>
     <tbody>{rules.map(r=><tr key={s(r.id)}><td>{t.kinds[s(r.rule_kind)]??s(r.rule_kind)}</td><td>{s(r.code_system)}</td><td>{s(r.code)}</td><td>{s(r.description)||"—"}</td><td>{r.requires_authorization===true?t.yes:r.requires_authorization===false?t.no:"—"}</td>
      <td>{r.retired_at?t.retired:<button type="button" className={actions.secondary} disabled={busy||!editable} onClick={()=>void send("status","rule-retire/"+s(r.id),{})}><Archive size={18} aria-hidden="true"/>{t.retire}</button>}</td></tr>)}</tbody></table></div>}
   {editable&&<form className="form-stack" noValidate aria-label={t.add} onSubmit={e=>{e.preventDefault();void addRule();}}>
    <FormSection legend={t.add} columns={2}>
     <Field label={t.kind} lang={lang} required><select value={f.kind} onChange={set("kind")}>{Object.keys(t.kinds).map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></Field>
     <Field label={t.system} lang={lang} required hint={f.kind==="APPEAL_GROUND"?t.appealHint:t.systemHint}><input value={f.kind==="APPEAL_GROUND"?"APPEAL":f.system??""} readOnly={f.kind==="APPEAL_GROUND"} maxLength={40} onChange={set("system")}/></Field>
     <Field label={t.code} lang={lang} required><input value={f.code??""} maxLength={64} onChange={set("code")}/></Field>
     <Field label={t.description} lang={lang}><input value={f.description??""} maxLength={240} onChange={set("description")}/></Field>
     {f.kind==="AUTH_REQUIRED"&&<Field label={t.auth} lang={lang} required><select value={f.auth} onChange={set("auth")}><option value="true">{t.yes}</option><option value="false">{t.no}</option></select></Field>}
    </FormSection>
    <FormError message={ruleError||refused("rule")}/>
    <FormActions primary={t.add} icon={<Plus size={18} aria-hidden="true"/>} busy={busy}/></form>}
  </>}
 </section>;
}

"use client";
/**
 * Exchange with the national health information system: connection, policy, outbox and identity links, through /api/programmes/proxy. Also holds the
 * small parts (data, commands, tables) that the other programme workspaces use.
 */
import {showTime} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import {intentIds,requestIntent} from "../../lib/uuid";
import {Activity,ArrowLeftRight,Baby,BadgeCheck,Ban,Banknote,BedDouble,BellRing,Boxes,Building2,Calculator,Check,ChevronLeft,ChevronRight,ClipboardCheck,ClipboardList,Coins,Eye,FileCheck,FileSearch,FileSignature,FileText,Files,FlaskConical,Gauge,Gift,HandCoins,HeartPulse,IdCard,Inbox as InboxIcon,LayoutDashboard,Link2,List,Lock,LogIn,Megaphone,MessageSquareWarning,Pill,Play,PlugZap,Radio,ReceiptText as Receipt,ReceiptText,RefreshCw,RotateCw,Save,Scale,Search,Send,ShieldCheck,Stethoscope,Syringe,TriangleAlert,Undo2,UserPlus,Wallet,type LucideIcon} from "lucide-react";
import {programmeDisplayText} from "../../lib/programmes/pages";
import Link from "next/link";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import styles from "../offline/offline.module.css";
import {OutsideShell} from "../app-shell/ShellControls";
import {PrintShownButton} from "../drawn-support/PrintShownButton";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {ModuleSettingsPanel} from "../settings/ModuleSettingsPanel";
import {PatientPicker} from "../shared-pickers/pickers";
import {call,type Failure,type Result} from "../../lib/programmes/client";
import {PAGES,errorText,word,type Lang,type Slug} from "../../lib/programmes/pages";
import {cellText,codeLabel} from "../../lib/programmes/codes";
import {amountHint,wholeAmount} from "../../lib/programmes/whole-amount";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {facilityInputToIso,Badge as KitBadge,FacilityDateTimeInput,InFrontDialog,StateMessage,StructuredInspector,type Tone} from "../dashboards/kit";

/** One icon per programme page, shared by the page navigators of every programme. */
const PAGE_ICONS:Record<string,LucideIcon>={connection:PlugZap,policy:ShieldCheck,mapping:ArrowLeftRight,outbox:Send,exceptions:TriangleAlert,inbox:InboxIcon,reconciliation:Scale,identity:IdCard,
 signals:Radio,notification:BellRing,"line-list":List,"zero-report":ClipboardCheck,
 dashboard:LayoutDashboard,screening:Stethoscope,orders:FlaskConical,results:FileCheck,care:Pill,admission:BedDouble,outcomes:Activity,maternal:Baby,vaccination:Syringe,campaigns:Megaphone,stock:Boxes,cases:List,"case-review":ClipboardList,report:FileText,
 "beneficiary-search":Search,enrolment:UserPlus,eligibility:BadgeCheck,benefits:Gift,preauthorization:FileSignature,"care-access":HeartPulse,consumption:Gauge,subsidy:HandCoins,contributions:Coins,grievances:MessageSquareWarning,reports:FileText,
 "charge-capture":ReceiptText,"cost-estimate":Calculator,invoice:Receipt,cashier:Banknote,claims:Files,"claim-detail":FileSearch,receivables:Wallet,remittance:Scale,refunds:Undo2,"cost-centres":Building2,"cash-close":Lock};
export function PageIcon({slug}:{slug:string}){const Icon=PAGE_ICONS[slug]??FileText;return <Icon size={20} aria-hidden="true"/>;}

export type Row=Record<string,unknown>;
export type Ctx={lang:Lang;w:(k:string)=>string};
export const s=(v:unknown)=>v===null||v===undefined||v===""?"—":Array.isArray(v)?v.join(", "):String(v);
export const when=(lang:Lang,v:unknown)=>{if(typeof v!=="string")return "—";const d=new Date(v);return Number.isNaN(d.getTime())?v:showTime(d);};
export const lines=(t:string)=>t.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
const pairs=(t:string)=>lines(t).map(l=>{const [a,b]=l.split("|").map(x=>x.trim());return {source:a??"",target:b??""};});
const tone=(v:unknown):Tone=>{const x=String(v).toUpperCase();
 if(["ACTIVE","ON","PASSED","LINKED","APPLIED","RECONCILED","RESOLVED","CONFIGURED","RECEIVED"].includes(x))return "good";
 if(["FAILED","REJECTED","QUARANTINED","MISMATCH","UNAVAILABLE","REFUSED","FENCED"].includes(x))return "urgent";
 if(["DRAFT","REQUESTED","PROPOSED","OPEN","PENDING","UNKNOWN","RETRY_SCHEDULED","UNLINK_PROPOSED","STORED_ONLY"].includes(x))return "warning";
 return "info";};
export function Badge({v}:{v:unknown}){const [lang]=useShellLanguage();return <KitBadge tone={tone(v)}>{cellText(lang,v)}</KitBadge>;}

export function useData<T>(path:string|null){
 const [r,setR]=useState<Result<T>|null>(null);const [tick,setTick]=useState(0);
 useEffect(()=>{let live=true;setR(null);if(path)void call<T>("GET",path).then(x=>{if(live)setR(x);});return()=>{live=false;};},[path,tick]);
 return {r,reload:useCallback(()=>setTick(t=>t+1),[])};
}
/** A refused or failed call in words, with sign-in or "try again" where that helps. */
export function Problem({c,f,onRetry}:{c:Ctx;f:Failure;onRetry?:()=>void}){
 return <div className={`${styles.banner} ${f.status===403||f.status===401?styles.bannerWarn:styles.bannerDanger}`} role="alert">
  <strong>{errorText(c.lang,f.code)}</strong>{f.details.length>0&&<p className={styles.mono}>{f.details.join(" · ")}</p>}
  {f.status===401&&<p><a className={styles.link} href="/login?workspace=operations"><LogIn size={20} aria-hidden="true"/>{c.lang==="fr"?"Se connecter":"Sign in"}</a></p>}
  {onRetry&&<div className={styles.actions}><button type="button" className="button-secondary" onClick={onRetry}><RotateCw aria-hidden="true"/>{c.w("retry")}</button></div>}
 </div>;
}
/** Shows loading or the failure, and the content only with real data. */
export function Loaded<T>({c,r,reload,children}:{c:Ctx;r:Result<T>|null;reload:()=>void;children:(d:T)=>ReactNode}){
 if(!r)return <StateMessage kind="loading" message={c.w("loading")}/>;
 if(!r.ok)return <Problem c={c} f={r} onRetry={reload}/>;
 return <>{children(r.data)}</>;
}
/**
 * One command form: one idempotency key per intent (address + inputs), kept after a lost or 5xx answer so a repeat is the same command.
 * Changed inputs are a different intent and get a new key, so an edited form never replays (or collides with) the earlier one.
 */
export function useCommand(c:Ctx,after:()=>void){
 const [busy,setBusy]=useState(false),[fail,setFail]=useState<Failure|null>(null),[ok,setOk]=useState(false);
 const [keys]=useState(()=>intentIds());
 const run=async(path:string,body:object)=>{
  setBusy(true);setFail(null);setOk(false);
  const intent=requestIntent("POST",path,body);
  const r=await call<Row>("POST",path,body,keys.id(intent));setBusy(false);
  keys.settle(intent,r.ok?200:r.status);
  if(r.ok){setOk(true);after();return r.data;}
  setFail(r);return null;
 };
 const view=<>{fail&&<Problem c={c} f={fail}/>}{ok&&<div className={`${styles.banner} ${styles.bannerOk}`} role="status">{c.w("done")}</div>}</>;
 return {run,busy,view,ok};
}
export function Text({id,label,value,set,area,type="text",hint,digits,wrong}:{id:string;label:string;value:string;set:(v:string)=>void;area?:boolean;type?:string;hint?:string;/** The number keys on a phone; what is typed stays as typed. */digits?:boolean;wrong?:boolean}){
 const [lang]=useShellLanguage();
 if(type==="datetime-local"){
  return <div className={`${styles.field} ${area?styles.wide:""}`}><FacilityDateTimeInput id={id} label={label} value={value} onChange={set} lang={lang}/>{hint&&<span className={styles.hint}>{hint}</span>}</div>;
 }
 return <div className={`${styles.field} ${area?styles.wide:""}`}><label htmlFor={id}>{label}</label>
  {area?<textarea id={id} className={styles.input} value={value} onChange={e=>set(e.target.value)} aria-describedby={hint?id+"-hint":undefined} aria-invalid={wrong||undefined}/>:<DateInput id={id} className={styles.input} type={type} value={value} onChange={e=>set(e.target.value)} autoComplete="off" inputMode={digits?"numeric":undefined} aria-describedby={hint?id+"-hint":undefined} aria-invalid={wrong||undefined}/>}
  {hint&&<span id={id+"-hint"} className={styles.hint} role={wrong?"status":undefined}>{hint}</span>}</div>;
}
/** An amount box: what is typed is kept as text, so an amount that cannot be read is said and never sent as another number. */
export function AmountText({id,label,value,set}:{id:string;label:string;value:string;set:(v:string)=>void}){
 const [lang]=useShellLanguage();const a=wholeAmount(value);
 return <Text id={id} label={label} value={value} set={set} digits hint={amountHint(value,lang)} wrong={!a.ok&&a.reason!=="empty"}/>;
}
export function Pick({id,label,value,set,options}:{id:string;label:string;value:string;set:(v:string)=>void;options:string[]}){
 const [lang]=useShellLanguage();
 return <div className={styles.field}><label htmlFor={id}>{label}</label><select id={id} className={styles.input} value={value} onChange={e=>set(e.target.value)}>{options.map(o=><option key={o} value={o}>{o?codeLabel(lang,o):"—"}</option>)}</select></div>;
}
export function Table({rows,cols,c,action}:{rows:Row[];cols:[string,string,string][];c:Ctx;action?:(r:Row)=>ReactNode}){
 const patient=usePatientNames(rows.map(r=>typeof r.patientRef==="string"?r.patientRef:null));
 if(!rows.length)return <StateMessage kind="empty" message={c.w("empty")}/>;
 const cell=(r:Row,k:string)=>k.endsWith("At")||k==="createdAt"?when(c.lang,r[k]):/status|state$/i.test(k)?<Badge v={r[k]}/>:k==="patientRef"?patient(r[k]):cellText(c.lang,r[k]);
 return <div className={`${styles.tableWrap} ${styles.tableKeep}`}><table className={styles.table}><thead><tr>{cols.map(x=><th key={x[0]} scope="col">{c.lang==="fr"?x[2]:x[1]}</th>)}{action&&<th scope="col"><span className={styles.hint}>{c.w("details")}</span></th>}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={String(r.id??r.eventId??r.dataset??i)}>{cols.map(x=><td key={x[0]}>{cell(r,x[0])}</td>)}{action&&<td>{action(r)}</td>}</tr>)}</tbody></table></div>;
}
/** Approve or reject (or stop) a row by its version, with a reason. The service refuses the same person who drafted it. */
export function Decide({c,path,version,after,buttons}:{c:Ctx;path:string;version:unknown;after:()=>void;buttons:{label:string;body:object;danger?:boolean;to?:string}[]}){
 const [reason,setReason]=useState("");const cmd=useCommand(c,after);const id="d"+path.replace(/\W/g,"");
 return <div><Text id={id} label={c.w("reason")} value={reason} set={setReason}/>
  <div className={styles.actions}>{buttons.map(b=><button key={b.label} type="button" disabled={cmd.busy||reason.trim().length<5} className={b.danger?"button-danger":"button-secondary"}
   onClick={()=>void cmd.run(b.to??path,{expectedVersion:Number(version),reason,...b.body})}>{b.danger?<Ban aria-hidden="true"/>:<Check aria-hidden="true"/>}{b.label}</button>)}</div>{cmd.view}</div>;
}

// ---- X-F-P01
type Conn={state:string;realDataAuthorized:boolean;revisions:Row[];datasets:Row[]};
const CONN_FIELDS:[string,string,string,string?][]=[
 ["baseUrl","OHN base address","Adresse de base OHN","url"],["tokenUrl","Token address","Adresse du jeton","url"],["exchangeTokenUrl","OHN token exchange address (platform clients)","Adresse d'échange de jeton OHN (clients de la plateforme)","url"],["tokenAudience","Token audience (platform clients)","Audience du jeton (clients de la plateforme)"],["issuer","OHN issuer code","Code émetteur OHN"],["clientRef","Client id","Identifiant client"],
 ["jurisdictionRef","Jurisdiction id","Identifiant de juridiction"],["organizationRef","Organisation id","Identifiant d'organisation"],["ohnFacilityRef","OHN facility id","Identifiant OHN de l'établissement"],
 ["sourceSystemRef","Source system id","Identifiant du système source"],["role","Publishing role","Rôle de publication"],["purpose","Publishing purpose","Finalité de publication"],
 ["feedbackRole","Feedback role (optional)","Rôle de retour (facultatif)"],["feedbackPurpose","Feedback purpose (optional)","Finalité de retour (facultative)"],["feedbackSubscriptionRef","Subscription id (optional)","Identifiant d'abonnement (facultatif)"],
 ["secretRef","Client secret or assertion key name","Nom du secret client ou de la clé d'assertion"],["signingKeyRef","Signing key name","Nom de la clé de signature"],["peerKeyRef","OHN public key name (optional)","Nom de la clé publique OHN (facultatif)"],
 ["certificateRef","Client certificate name (optional)","Nom du certificat client (facultatif)"],["authorityRef","Authority reference","Référence d'autorité"],["authorityEpoch","Authority epoch","Époque d'autorité","number"],
 ["gateEvidenceRef","Gate evidence reference (real mode)","Référence de preuve de validation (mode réel)"]];
type Cert={state:"NONE"|"VALID"|"EXPIRING"|"EXPIRED"|"UNREADABLE";expiresAt:string|null;daysLeft:number|null};
/** When the client certificate of a connection ends, and a plain warning once it is close, past or unreadable. */
function CertificateLine({fr,cert}:{fr:boolean;cert?:Cert}){
 if(!cert||cert.state==="NONE")return null;
 const day=cert.expiresAt?showTime(cert.expiresAt,{part:"date"}):"";
 const text=cert.state==="UNREADABLE"?(fr?"Le fichier du certificat client ne peut pas être ouvert.":"The client certificate file cannot be opened.")
  :cert.state==="EXPIRED"?(fr?`Le certificat client a expiré le ${day}. L'échange avec OHN est refusé tant qu'il n'est pas remplacé.`:`The client certificate expired on ${day}. OHN refuses the exchange until it is replaced.`)
  :cert.state==="EXPIRING"?(fr?`Le certificat client expire le ${day} (dans ${cert.daysLeft} jours). Remplacez-le avant cette date.`:`The client certificate expires on ${day} (in ${cert.daysLeft} days). Replace it before then.`)
  :(fr?`Certificat client valable jusqu'au ${day}.`:`Client certificate valid until ${day}.`);
 return cert.state==="VALID"?<p className={styles.hint}>{text}</p>:<p role="alert"><strong>{text}</strong></p>;
}
/** The connection to the national system: mode, profile, scope, and its changes with a reason. */
function Connection({c}:{c:Ctx}){
 const {r,reload}=useData<Conn>("connection");
 const [f,setF]=useState<Record<string,string>>({mode:"SYNTHETIC",profile:"disabled",authorityEpoch:"1"});
 const [scope,setScope]=useState<string[]>([]);const [priv,setPriv]=useState(false);const [reason,setReason]=useState("");
 const cmd=useCommand(c,reload);
 const create=()=>{const body:Row={mode:f.mode,profile:f.profile,privateNetworkApproved:priv,datasetScope:scope,reason};
  for(const [k,,,t] of CONN_FIELDS){const v=(f[k]??"").trim();body[k]=v===""?null:t==="number"?Number(v):v;}
  void cmd.run("connection",body);};
 return <Loaded c={c} r={r} reload={reload}>{d=><>
  <div className={`${styles.banner} ${d.state==="CONFIGURED"?styles.bannerOk:""}`} role="status"><strong>{d.state==="CONFIGURED"?c.w("configured"):c.w("notConfigured")}</strong>
   {!d.realDataAuthorized&&<p>{c.w("realOff")}</p>}</div>
  <section className={styles.panel} aria-labelledby="conn-revs"><h2 id="conn-revs">{c.w("revision")}</h2>
   <Table c={c} rows={d.revisions} cols={[["revision","Revision","Révision"],["status","Status","Statut"],["mode","Mode","Mode"],["profile","Profile","Profil"],["baseUrl","Address","Adresse"],["handshakeStatus","Test","Test"],["authorityEpoch","Epoch","Époque"],["createdAt","Created","Créé"]]}
    action={x=><>
     <p className={styles.hint}>{Object.entries((x.secretsSet??{}) as Record<string,boolean>).map(([k,v])=>k+": "+(v?c.w("secretSet"):c.w("secretMissing"))).join(" · ")}</p>
     <CertificateLine fr={c.lang==="fr"} cert={x.certificate as Cert|undefined}/>
     {x.status==="DRAFT"&&<><HandshakeButton c={c} id={String(x.id)} version={x.version} after={reload}/>
      <Decide c={c} path={`connection/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/></>}
     {x.status==="ACTIVE"&&<Decide c={c} path={`connection/${x.id}/stop`} version={x.version} after={reload} buttons={[{label:c.w("stop"),body:{approve:true},danger:true}]}/>}
    </>}/></section>
  <section className={styles.panel} aria-labelledby="conn-ds"><h2 id="conn-ds">{c.w("dataset")}</h2>
   <Table c={c} rows={d.datasets} cols={[["dataset","Dataset","Jeu de données"],["direction","Direction","Sens"],["state","State","État"],["inScope","In scope","Dans le périmètre"],["policyActive","Policy active","Politique active"]]}
    action={x=><Decide c={c} path={`datasets/${x.dataset}/switch`} version={x.version} after={reload} buttons={[
     ...(x.state==="OFF"?[{label:c.w("requestOn"),body:{action:"REQUEST_ON"}}]:[]),...(x.state==="REQUESTED"?[{label:c.w("approveOn"),body:{action:"APPROVE_ON"}}]:[]),
     ...(x.state!=="OFF"?[{label:c.w("off"),body:{action:"OFF"},danger:true}]:[])]}/>}/></section>
  <section className={styles.panel} aria-labelledby="conn-new"><h2 id="conn-new">{c.w("newDraft")}</h2>
   <div className={styles.formGrid}>
    <Pick id="c-mode" label="Mode" value={f.mode} set={v=>setF({...f,mode:v})} options={["SYNTHETIC","REAL"]}/>
    <Pick id="c-profile" label={c.lang==="fr"?"Profil de destination":"Destination profile"} value={f.profile} set={v=>setF({...f,profile:v})} options={["disabled","ohn_event","health_exchange_v1"]}/>
    {CONN_FIELDS.map(([k,en,fr,t])=><Text key={k} id={"c-"+k} label={c.lang==="fr"?fr:en} type={t??"text"} value={f[k]??""} set={v=>setF({...f,[k]:v})}/>)}
    <label className={styles.check}><input type="checkbox" checked={priv} onChange={e=>setPriv(e.target.checked)}/>{c.lang==="fr"?"Réseau privé approuvé":"Private network approved"}</label>
    <fieldset className={`${styles.fieldset} ${styles.wide}`}><legend>{c.w("dataset")}</legend><div className={styles.checkRow}>
     {d.datasets.map(x=>{const k=String(x.dataset);return <label key={k} className={styles.check}><input type="checkbox" checked={scope.includes(k)} onChange={e=>setScope(e.target.checked?[...scope,k]:scope.filter(y=>y!==k))}/>{k}</label>;})}</div></fieldset>
    <Text id="c-reason" label={c.w("reason")} value={reason} set={setReason} area/>
   </div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={create}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</section>
  <section className={styles.panel} aria-labelledby="conn-set"><h2 id="conn-set">{c.w("settings")}</h2><ModuleSettingsPanel base="/api/programmes/proxy/facility-settings" lang={c.lang}/></section>
 </>}</Loaded>;
}
function HandshakeButton({c,id,version,after}:{c:Ctx;id:string;version:unknown;after:()=>void}){
 const cmd=useCommand(c,after);
 return <div className={styles.actions}><button type="button" className="button-secondary" disabled={cmd.busy} onClick={()=>void cmd.run(`connection/${id}/handshake`,{expectedVersion:Number(version)})}><PlugZap aria-hidden="true"/>{c.w("test")}</button>{cmd.view}</div>;
}

// ---- X-F-P02
type Contracts={items:Row[];datasets:{dataset:string;direction:string;required:string[];optional:string[]}[]};
/** Which fields of a dataset may leave the hospital, and on which legal basis. */
function Policy({c}:{c:Ctx}){
 const {r,reload}=useData<Contracts>("policies");
 const [f,setF]=useState<Record<string,string>>({basis:"STATUTORY"});const [fields,setFields]=useState<string[]>([]);const cmd=useCommand(c,reload);
 return <Loaded c={c} r={r} reload={reload}>{d=>{const ds=d.datasets.find(x=>x.dataset===f.dataset);return <>
  <section className={styles.panel}><h2>{c.w("revision")}</h2>
   <Table c={c} rows={d.items} cols={[["dataset","Dataset","Jeu de données"],["revision","Revision","Révision"],["status","Status","Statut"],["purpose","Purpose","Finalité"],["basis","Basis","Base"],["legalBasis","Legal basis","Base légale"],["recipient","Recipient","Destinataire"],["effectiveFrom","From","Du"],["effectiveTo","To","Au"]]}
    action={x=>x.status==="DRAFT"?<Decide c={c} path={`policies/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>
     :x.status==="ACTIVE"?<Decide c={c} path={`policies/${x.id}/stop`} version={x.version} after={reload} buttons={[{label:c.w("stop"),body:{approve:true},danger:true}]}/>:null}/></section>
  <section className={styles.panel}><h2>{c.w("newDraft")}</h2><div className={styles.formGrid}>
   <Pick id="p-ds" label={c.w("dataset")} value={f.dataset??""} set={v=>{setF({...f,dataset:v});setFields(d.datasets.find(x=>x.dataset===v)?.required??[]);}} options={["",...d.datasets.map(x=>x.dataset)]}/>
   <Pick id="p-basis" label={c.lang==="fr"?"Base":"Basis"} value={f.basis} set={v=>setF({...f,basis:v})} options={["STATUTORY","CONSENT"]}/>
   {([["purpose","Purpose","Finalité"],["legalBasis","Legal basis reference","Référence de base légale"],["recipient","Recipient","Destinataire"],["dataClassification","Data classification","Classification"],["retentionRef","Retention reference","Référence de conservation"],["approvalRef","Approval reference","Référence d'approbation"]] as const)
    .map(([k,en,fr])=><Text key={k} id={"p-"+k} label={c.lang==="fr"?fr:en} value={f[k]??""} set={v=>setF({...f,[k]:v})}/>)}
   <Text id="p-from" type="date" label={c.lang==="fr"?"Effet du":"Effective from"} value={f.effectiveFrom??""} set={v=>setF({...f,effectiveFrom:v})}/>
   <Text id="p-to" type="date" label={c.lang==="fr"?"Effet jusqu'au (facultatif)":"Effective to (optional)"} value={f.effectiveTo??""} set={v=>setF({...f,effectiveTo:v})}/>
   {ds&&<fieldset className={`${styles.fieldset} ${styles.wide}`}><legend>{c.w("field")}</legend><div className={styles.checkRow}>
    {[...ds.required,...ds.optional].map(k=><label key={k} className={styles.check}><input type="checkbox" disabled={ds.required.includes(k)} checked={fields.includes(k)} onChange={e=>setFields(e.target.checked?[...fields,k]:fields.filter(y=>y!==k))}/>{k}</label>)}</div></fieldset>}
   <Text id="p-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("policies",{...f,effectiveTo:f.effectiveTo||null,fieldAllowlist:fields})}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</section></>;}}</Loaded>;
}

// ---- X-F-P03
function Mapping({c}:{c:Ctx}){
 const {r,reload}=useData<{items:Row[];datasets:{dataset:string;fields:string[]}[]}>("mappings");
 const [f,setF]=useState<Record<string,string>>({});const cmd=useCommand(c,reload);
 return <Loaded c={c} r={r} reload={reload}>{d=><>
  <section className={styles.panel}><h2>{c.w("revision")}</h2>
   <Table c={c} rows={d.items} cols={[["dataset","Dataset","Jeu de données"],["field","Field","Champ"],["revision","Revision","Révision"],["status","Status","Statut"],["targetSystem","Target","Cible"],["lineCount","Lines","Lignes"],["fixtureStatus","Test","Test"]]}
    action={x=>x.status==="DRAFT"?<><FixtureForm c={c} id={String(x.id)} version={x.version} after={reload}/>
     <Decide c={c} path={`mappings/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/></>:null}/></section>
  <section className={styles.panel}><h2>{c.w("newDraft")}</h2><div className={styles.formGrid}>
   <Pick id="m-ds" label={c.w("dataset")} value={f.dataset??""} set={v=>setF({...f,dataset:v,field:""})} options={["",...d.datasets.map(x=>x.dataset)]}/>
   <Pick id="m-field" label={c.w("field")} value={f.field??""} set={v=>setF({...f,field:v})} options={["",...(d.datasets.find(x=>x.dataset===f.dataset)?.fields??[])]}/>
   {([["sourceSystem","Local code system","Système de codes local"],["targetSystem","Target code system","Système de codes cible"],["approvalRef","Approval reference","Référence d'approbation"]] as const)
    .map(([k,en,fr])=><Text key={k} id={"m-"+k} label={c.lang==="fr"?fr:en} value={f[k]??""} set={v=>setF({...f,[k]:v})}/>)}
   <Text id="m-from" type="date" label={c.lang==="fr"?"Effet du":"Effective from"} value={f.effectiveFrom??""} set={v=>setF({...f,effectiveFrom:v})}/>
   <Text id="m-lines" label={c.w("lines")} value={f.lines??""} set={v=>setF({...f,lines:v})} area/>
   <Text id="m-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy} onClick={()=>void cmd.run("mappings",{...f,approvalRef:f.approvalRef||null,lines:pairs(f.lines??"")})}><Save aria-hidden="true"/>{c.w("save")}</button></div>{cmd.view}</section></>}</Loaded>;
}
function FixtureForm({c,id,version,after}:{c:Ctx;id:string;version:unknown;after:()=>void}){
 const [known,setKnown]=useState(""),[unknown,setUnknown]=useState("");const cmd=useCommand(c,after);
 return <div><Text id={"k"+id} label={c.w("known")} value={known} set={setKnown} area/><Text id={"u"+id} label={c.w("unknown")} value={unknown} set={setUnknown} area/>
  <div className={styles.actions}><button type="button" className="button-secondary" disabled={cmd.busy} onClick={()=>void cmd.run(`mappings/${id}/test`,{expectedVersion:Number(version),known:pairs(known),unknown:lines(unknown)})}><FlaskConical aria-hidden="true"/>{c.lang==="fr"?"Tester les codes":"Test the codes"}</button></div>{cmd.view}</div>;
}

// ---- X-F-P04
export type Paged={items:Row[];page:number;size:number;total:number};
export function Pager({c,p,set}:{c:Ctx;p:Paged;set:(n:number)=>void}){
 const pages=Math.max(1,Math.ceil(p.total/p.size));
 return <div className={styles.pager}><span role="status">{c.w("page")} {p.page+1} / {pages} · {p.total}</span><span className={styles.actions}>
  <button type="button" className="button-secondary" disabled={p.page<=0} onClick={()=>set(p.page-1)}><ChevronLeft aria-hidden="true"/>{c.w("previous")}</button>
  <button type="button" className="button-secondary" disabled={p.page+1>=pages} onClick={()=>set(p.page+1)}>{c.w("next")}<ChevronRight aria-hidden="true"/></button></span></div>;
}
/** Messages to the national system with their state, by page, and one of them in detail. */
function Outbox({c}:{c:Ctx}){
 const [page,setPage]=useState(0),[state,setState]=useState(""),[open,setOpen]=useState<string|null>(null);
 const {r,reload}=useData<Paged&{connection:string;counts:Row[];pausedUntil:string|null}>(`outbox?page=${page}&size=25${state?"&state="+state:""}`);
 const one=useData<Row>(open?"outbox/"+open:null);
 return <><div className={styles.filters}><Pick id="o-state" label={c.w("state")} value={state} set={v=>{setState(v);setPage(0);}} options={["","committed_local","queued","transmitting","retry_scheduled","unknown","received","applied","rejected","quarantined","reconciled"]}/>
  <div className={styles.actions}><button type="button" className="button-secondary" onClick={reload}><RefreshCw aria-hidden="true"/>{c.w("refresh")}</button></div></div>
 <Loaded c={c} r={r} reload={reload}>{d=><>
  {d.connection!=="CONFIGURED"&&<div className={styles.banner} role="status">{c.w("notConfigured")}</div>}
  {d.pausedUntil&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{c.w("paused")} {when(c.lang,d.pausedUntil)}</div>}
  <p className={styles.badges} aria-label={c.w("counts")}>{d.counts.map(x=><KitBadge key={String(x.state)} tone={tone(x.state)}>{cellText(c.lang,x.state)}: {s(x.n)}</KitBadge>)}</p>
  <Table c={c} rows={d.items} cols={[["dataset","Dataset","Jeu de données"],["state","State","État"],["aggregateVersion","Version","Version"],["operation","Operation","Opération"],["attempts","Attempts","Tentatives"],["lastCode","Last answer","Dernière réponse"],["holdReason","Held because","Retenu car"],["createdAt","Created","Créé"]]}
   action={x=><button type="button" className="button-secondary" onClick={()=>setOpen(String(x.eventId))}><Eye aria-hidden="true"/>{c.w("details")}</button>}/>
  <Pager c={c} p={d} set={setPage}/></>}</Loaded>
 <InFrontDialog open={open!==null} onClose={()=>setOpen(null)} title={c.w("receipts")} description={<span className={styles.mono}>{open}</span>} icon={Eye} size="wide" lang={c.lang} initialFocus="close">{open&&<>
  <Loaded c={c} r={one.r} reload={one.reload}>{m=><Table c={c} rows={(m.receipts as Row[])??[]} cols={[["status","Status","Statut"],["httpStatus","HTTP","HTTP"],["remoteReceiptRef","Receipt","Accusé"],["appliedVersion","Applied version","Version appliquée"],["reasonCode","Reason","Motif"],["recordedAt","Recorded","Enregistré"]]}/>}</Loaded></>}</InFrontDialog></>;
}

// ---- X-F-P05
function Exceptions({c}:{c:Ctx}){
 const [page,setPage]=useState(0),[status,setStatus]=useState("OPEN");
 const {r,reload}=useData<Paged>(`exceptions?page=${page}&size=25${status?"&status="+status:""}`);
 return <><div className={styles.filters}><Pick id="x-status" label={c.w("status")} value={status} set={v=>{setStatus(v);setPage(0);}} options={["","OPEN","PROPOSED","RESOLVED"]}/></div>
 <Loaded c={c} r={r} reload={reload}>{d=><><Table c={c} rows={d.items} cols={[["direction","Direction","Sens"],["dataset","Dataset","Jeu de données"],["failureCode","Problem","Problème"],["status","Status","Statut"],["resolution","Resolution","Résolution"],["messageState","Message","Message"],["redrives","Resends","Renvois"],["createdAt","Created","Créé"]]}
  action={x=>x.status==="OPEN"?<ProposeFix c={c} x={x} after={reload}/>:x.status==="PROPOSED"?<Decide c={c} path={`exceptions/${x.id}/resolution`} version={x.version} after={reload}
   buttons={[{label:c.w("approve"),body:{action:"APPROVE"}},{label:c.w("returnIt"),body:{action:"RETURN"},danger:true}]}/>:null}/><Pager c={c} p={d} set={setPage}/></>}</Loaded></>;
}
function ProposeFix({c,x,after}:{c:Ctx;x:Row;after:()=>void}){
 const [how,setHow]=useState("REDRIVE"),[ref,setRef]=useState(""),[reason,setReason]=useState("");const cmd=useCommand(c,after);
 return <div><Pick id={"h"+x.id} label={c.w("resolution")} value={how} set={setHow} options={["REDRIVE","REQUEST_REVISION","CLOSE"]}/>
  {how==="REQUEST_REVISION"&&<Text id={"r"+x.id} label={c.lang==="fr"?"Référence de la révision à la source":"Source revision reference"} value={ref} set={setRef}/>}
  <Text id={"w"+x.id} label={c.w("reason")} value={reason} set={setReason}/>
  <div className={styles.actions}><button type="button" className="button-secondary" disabled={cmd.busy||reason.trim().length<5} onClick={()=>void cmd.run(`exceptions/${x.id}/resolution`,{expectedVersion:Number(x.version),action:"PROPOSE",resolution:how,correctedSourceRef:ref||null,reason})}><Send aria-hidden="true"/>{c.w("propose")}</button></div>{cmd.view}</div>;
}

// ---- X-F-P06
function Inbox({c}:{c:Ctx}){
 const [page,setPage]=useState(0),[state,setState]=useState("ROUTED"),[open,setOpen]=useState<string|null>(null);
 const {r,reload}=useData<Paged>(`inbox?page=${page}&size=25${state?"&state="+state:""}`);
 const one=useData<Row>(open?"inbox/"+open:null);
 const [ref,setRef]=useState("");
 return <><div className={styles.filters}><Pick id="i-state" label={c.w("state")} value={state} set={v=>{setState(v);setPage(0);}} options={["","ROUTED","APPLIED","REFUSED","QUARANTINED"]}/></div>
 <Loaded c={c} r={r} reload={reload}>{d=><><Table c={c} rows={d.items} cols={[["dataset","Dataset","Jeu de données"],["ownerModule","Owner","Responsable"],["state","State","État"],["sourceVersion","Version","Version"],["failureCode","Problem","Problème"],["ackState","Acknowledgement","Accusé"],["receivedAt","Received","Reçu"]]}
  action={x=><button type="button" className="button-secondary" onClick={()=>setOpen(String(x.id))}><Eye aria-hidden="true"/>{c.w("details")}</button>}/><Pager c={c} p={d} set={setPage}/></>}</Loaded>
 <InFrontDialog open={open!==null} onClose={()=>setOpen(null)} title={c.w("details")} icon={Eye} size="wide" lang={c.lang} initialFocus="close">{open&&<Loaded c={c} r={one.r} reload={one.reload}>{m=><>
  {"payload" in m?<StructuredInspector data={m.payload} lang={c.lang} title={c.w("details")}/>:<p>{c.w("payloadHidden")}</p>}
  {m.canDecide===true&&<><Text id="i-ref" label={c.w("ownerRecord")} value={ref} set={setRef}/>
   <Decide c={c} path={`inbox/${open}/decision`} version={m.version} after={()=>{reload();one.reload();}} buttons={[{label:c.w("applied"),body:{decision:"APPLIED",ownerRecordRef:ref||null}},{label:c.w("refused"),body:{decision:"REFUSED"},danger:true}]}/></>}</>}</Loaded>}</InFrontDialog></>;
}

// ---- X-F-P07
function Reconciliation({c}:{c:Ctx}){
 const runs=useData<{items:Row[]}>("reconciliations"),routes=useData<{items:Row[]}>("report-routes");
 const [f,setF]=useState<Record<string,string>>({publisher:"MEDICURIA_DIRECT"});const run=useCommand(c,runs.reload),route=useCommand(c,routes.reload);
 const iso=(v:string)=>v?new Date(facilityInputToIso(v)).toISOString():null;
 return <>
  <section className={styles.panel}><h2>{c.w("runs")}</h2><Loaded c={c} r={runs.r} reload={runs.reload}>{d=><Table c={c} rows={d.items} cols={[["dataset","Dataset","Jeu de données"],["status","Status","Statut"],["automatic","Automatic","Automatique"],["periodStart","From","Du"],["periodEnd","To","Au"],["localCount","Local","Local"],["remoteCount","OHN","OHN"],["reasonCode","Reason","Motif"],["finishedAt","Finished","Terminé"]]}/>}</Loaded>
   <div className={styles.formGrid}><Text id="r-ds" label={c.w("dataset")} value={f.rds??""} set={v=>setF({...f,rds:v})}/>
    <Text id="r-s" type="datetime-local" label={c.w("periodStart")} value={f.rs??""} set={v=>setF({...f,rs:v})}/><Text id="r-e" type="datetime-local" label={c.w("periodEnd")} value={f.re??""} set={v=>setF({...f,re:v})}/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={run.busy} onClick={()=>void run.run("reconciliations",{dataset:f.rds,periodStart:iso(f.rs??""),periodEnd:iso(f.re??"")})}><Play aria-hidden="true"/>{c.w("run")}</button></div>{run.view}</section>
  <section className={styles.panel}><h2>{c.w("routes")}</h2><Loaded c={c} r={routes.r} reload={routes.reload}>{d=><Table c={c} rows={d.items} cols={[["dataset","Dataset","Jeu de données"],["recipient","Recipient","Destinataire"],["orgUnit","Unit","Unité"],["periodStart","From","Du"],["periodEnd","To","Au"],["publisher","Publisher","Éditeur"],["epoch","Epoch","Époque"],["status","Status","Statut"]]}
    action={x=>x.status==="PROPOSED"?<Decide c={c} path={`report-routes/${x.id}/decision`} version={x.version} after={routes.reload} buttons={[{label:c.w("approve"),body:{approve:true}},{label:c.w("reject"),body:{approve:false},danger:true}]}/>:null}/>}</Loaded>
   <div className={styles.formGrid}>
    <Pick id="t-ds" label={c.w("dataset")} value={f.dataset??""} set={v=>setF({...f,dataset:v})} options={["","report.snapshot.approved.v1","report.snapshot.revised.v1"]}/>
    <Pick id="t-pub" label={c.lang==="fr"?"Éditeur":"Publisher"} value={f.publisher} set={v=>setF({...f,publisher:v})} options={["MEDICURIA_DIRECT","OHN_PROXY","EXISTING_HMIS"]}/>
    {([["recipient","Recipient","Destinataire"],["orgUnit","Organisation unit","Unité d'organisation"],["approvalRef","Approval reference","Référence d'approbation"],["replaces","Replaces route id (optional)","Remplace le circuit (facultatif)"]] as const).map(([k,en,fr])=><Text key={k} id={"t-"+k} label={c.lang==="fr"?fr:en} value={f[k]??""} set={v=>setF({...f,[k]:v})}/>)}
    <Text id="t-s" type="date" label={c.w("periodStart")} value={f.periodStart??""} set={v=>setF({...f,periodStart:v})}/><Text id="t-e" type="date" label={c.w("periodEnd")} value={f.periodEnd??""} set={v=>setF({...f,periodEnd:v})}/>
    <Text id="t-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={route.busy} onClick={()=>void route.run("report-routes",{dataset:f.dataset,recipient:f.recipient,orgUnit:f.orgUnit,periodStart:f.periodStart,periodEnd:f.periodEnd,publisher:f.publisher,replaces:f.replaces||null,approvalRef:f.approvalRef,reason:f.reason})}><Send aria-hidden="true"/>{c.w("propose")}</button></div>{route.view}</section></>;
}

// ---- X-F-P08
/** OHN Health ID: OHN issues it, Medicuria links it. Lookup and match answers are shown, never stored; a link is proposed and a second person approves it. */
export function HealthIdPanel({c,patient,after}:{c:Ctx;patient:string;after:()=>void}){
 const [f,setF]=useState<Record<string,string>>({language:c.lang});const [found,setFound]=useState<Row|null>(null);const [match,setMatch]=useState<Row|null>(null);
 const look=useCommand(c,()=>{}),link=useCommand(c,after),demo=useCommand(c,()=>{}),ask=useCommand(c,after);
 const reqs=useData<{items:Row[]}>(patient?"health-ids/requests?patient="+patient:null);
 const t=(k:string,en:string,fr:string,type="text")=><Text key={k} id={"h-"+k} label={c.lang==="fr"?fr:en} value={f[k]??""} set={v=>setF({...f,[k]:v})} type={type}/>;
 return <section className={styles.panel}><h2>{c.w("healthId")}</h2>
  <div className={styles.formGrid}>{t("hid","Health ID (HID-…)","Identifiant de santé (HID-…)")}</div>
  <div className={styles.actions}><button type="button" className="button-secondary" disabled={look.busy} onClick={()=>void look.run("health-ids/lookup",{healthId:f.hid}).then(r=>setFound(r))}><Search aria-hidden="true"/>{c.w("findHealthId")}</button></div>{look.view}
  {found&&<><p><Badge v={found.status}/> {s(found.healthId)}</p>{t("reason","Reason (5 to 300 characters)","Motif (5 à 300 caractères)")}
   <div className={styles.actions}><button type="button" className="button-primary" disabled={link.busy||!patient} onClick={()=>void link.run("health-ids/links",{patientRef:patient,healthId:found.healthId,candidateRef:null,reason:f.reason})}><Link2 aria-hidden="true"/>{c.w("linkHealthId")}</button></div>{link.view}</>}
  <h3>{c.w("matchDemo")}</h3><div className={styles.formGrid}>{t("family","Family name","Nom de famille")}{t("given","Given name","Prénom")}{t("birth","Birth date","Date de naissance","date")}
   <Pick id="h-sex" label={c.lang==="fr"?"Sexe à la naissance":"Sex at birth"} value={f.sex??""} set={v=>setF({...f,sex:v})} options={["","female","male"]}/></div>
  <div className={styles.actions}><button type="button" className="button-secondary" disabled={demo.busy} onClick={()=>void demo.run("health-ids/match",{familyName:f.family,givenName:f.given||null,birthDate:f.birth||null,sexAtBirth:f.sex||null,localIdentifier:null}).then(r=>setMatch(r))}><Search aria-hidden="true"/>{c.w("findHealthId")}</button></div>{demo.view}
  {match&&<><div className={`${styles.banner} ${styles.bannerWarn}`} role="status">{c.w("uncertain")}</div><p className={styles.mono}>OHN {s(match.ohnPatientRef)}</p>
   <Table c={c} rows={(match.candidates as Row[])??[]} cols={[["id","Candidate","Candidat"],["score","Score","Score"],["status","Status","Statut"]]}/></>}
  <h3>{c.w("requestHealthId")}</h3><div className={styles.formGrid}>{t("identity","OHN patient identity id (from the search)","Identifiant de l'identité patient OHN (issu de la recherche)")}{t("proofing","OHN identity proofing case id","Identifiant du dossier de vérification d'identité OHN")}
   <Pick id="h-lang" label={c.w("language")} value={f.language??"en"} set={v=>setF({...f,language:v})} options={["en","fr"]}/>{t("why","Reason (5 to 300 characters)","Motif (5 à 300 caractères)")}</div>
  <div className={styles.actions}><button type="button" className="button-primary" disabled={ask.busy||!patient} onClick={()=>void ask.run("health-ids/requests",{patientRef:patient,ohnIdentityRef:f.identity||null,proofingCaseRef:f.proofing||null,language:f.language,reason:f.why}).then(()=>reqs.reload())}><Send aria-hidden="true"/>{c.w("requestHealthId")}</button></div>{ask.view}
  {patient&&<Loaded c={c} r={reqs.r} reload={reqs.reload}>{d=><Table c={c} rows={d.items} cols={[["createdAt","Requested","Demandé"],["status","Status","Statut"],["attempts","Attempts","Essais"],["lastCode","Last answer","Dernière réponse"],["healthId","Health ID","Identifiant de santé"]]}/>}</Loaded>}
 </section>;
}

/** Links between a patient here and the national identity. */
function Identity({c}:{c:Ctx}){
 const [patient,setPatient]=useState("");const {r,reload}=useData<{items:Row[]}>(patient?"identity-links?patient="+patient:"identity-links");
 const [f,setF]=useState<Record<string,string>>({assurance:"ISSUER_CONFIRMED"});const cmd=useCommand(c,reload);
 return <>
  <section className={styles.panel}><PatientPicker id="x-patient" value={patient} onChange={setPatient} lang={c.lang} label={c.w("patient")}/></section>
  <HealthIdPanel c={c} patient={patient} after={reload}/>
  <section className={styles.panel}><Loaded c={c} r={r} reload={reload}>{d=><Table c={c} rows={d.items} cols={[["issuer","Issuer","Émetteur"],["externalIdentifier","Identifier","Identifiant"],["assurance","Assurance","Niveau de preuve"],["status","Status","Statut"],["reason","Reason","Motif"],["createdAt","Created","Créé"]]}
   action={x=>x.status==="PROPOSED"||x.status==="UNLINK_PROPOSED"?<Decide c={c} path={`identity-links/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("approve"),body:{decision:"APPROVE"}},{label:c.w("reject"),body:{decision:"REJECT"},danger:true}]}/>
    :x.status==="LINKED"?<Decide c={c} path={`identity-links/${x.id}/decision`} version={x.version} after={reload} buttons={[{label:c.w("unlink"),body:{decision:"PROPOSE_UNLINK"},danger:true}]}/>:null}/>}</Loaded></section>
  <section className={styles.panel}><h2>{c.w("propose")}</h2>
   <p className={styles.hint}>{c.lang==="fr"?"Pour un autre émetteur seulement (document national, par exemple). L’identifiant de santé vient d’OHN : utilisez la recherche ci-dessus.":"For another issuer only (a national document, for example). The Health ID comes from OHN: use the search above."}</p>
   <div className={styles.formGrid}>
   {([["issuer","Issuer code","Code émetteur"],["externalIdentifier","External identifier","Identifiant externe"],["candidateRef","Candidate reference (optional)","Référence du candidat (facultatif)"],["evidence","Evidence references, one per line","Références des preuves, une par ligne"]] as const)
    .map(([k,en,fr])=><Text key={k} id={"l-"+k} label={c.lang==="fr"?fr:en} value={f[k]??""} set={v=>setF({...f,[k]:v})} area={k==="evidence"}/>)}
   <Pick id="l-as" label={c.lang==="fr"?"Niveau de preuve":"Assurance"} value={f.assurance} set={v=>setF({...f,assurance:v})} options={["ISSUER_CONFIRMED","DOCUMENT_VERIFIED","DEMOGRAPHIC_ONLY"]}/>
   <Text id="l-reason" label={c.w("reason")} value={f.reason??""} set={v=>setF({...f,reason:v})} area/></div>
   <div className={styles.actions}><button type="button" className="button-primary" disabled={cmd.busy||!patient} onClick={()=>void cmd.run("identity-links",{patientRef:patient,issuer:f.issuer,externalIdentifier:f.externalIdentifier,assurance:f.assurance,candidateRef:f.candidateRef||null,evidenceRefs:lines(f.evidence??""),reason:f.reason})}><Send aria-hidden="true"/>{c.w("propose")}</button></div>{cmd.view}</section></>;
}

const BODY:Record<Slug,(p:{c:Ctx})=>ReactNode>={connection:Connection,policy:Policy,mapping:Mapping,outbox:Outbox,exceptions:Exceptions,inbox:Inbox,reconciliation:Reconciliation,identity:Identity};

/** Frame of the exchange pages; the address chooses the page. */
export function ExchangeWorkspace({slug}:{slug:Slug}){
 const [lang,setLang]=useShellLanguage();
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 const c:Ctx={lang,w:k=>word(lang,k)};
 const page=PAGES.find(p=>p.slug===slug)!;const Body=BODY[slug];
 return <div className={styles.root} data-programme-page={page.id}>
  <header className={styles.header}><div className={styles.headerText}>
   <h1>{lang==="fr"?page.fr:page.en}</h1><p className={styles.intro}>{programmeDisplayText(lang==="fr"?page.introFr:page.introEn,lang)}</p></div>
   <PrintShownButton lang={lang} title={lang==="fr"?page.fr:page.en} scope="[data-programme-page]" hideEmpty/>
   <OutsideShell><div className={styles.langBox}><label htmlFor="x-lang">{c.w("language")}</label>
    <select id="x-lang" className={styles.input} value={lang} onChange={e=>setLang(e.target.value==="fr"?"fr":"en")}><option value="en">English</option><option value="fr">Français</option></select></div></OutsideShell></header>
  <nav aria-label={c.w("nav")}><ul className={styles.nav}>{PAGES.map(p=><li key={p.slug}><Link href={"/workforce/programmes/exchange/"+p.slug} aria-current={p.slug===slug?"page":undefined}><PageIcon slug={p.slug}/>{lang==="fr"?p.fr:p.en}</Link></li>)}</ul></nav>
  <div id="content" tabIndex={-1}><Body c={c}/></div>
 </div>;
}

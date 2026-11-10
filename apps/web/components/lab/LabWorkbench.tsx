"use client";
import {RefusalState} from "../app-shell/RefusalState";
import {useShellLangSync} from "../../lib/app-shell/lang-sync";
import Link from "next/link";
import {useCallback,useEffect,useState} from "react";
import type {ReactNode} from "react";
import {bff,uuid,reason} from "../../lib/clinical-bff";
import styles from "../../app/workforce/referrals/referrals.module.css";
/**
 * M11 laboratory screens S01-S09 (GATED BUILD, Issue #71: DO NOT ENABLE until the independent sign-off). Every action goes through the /api/lab/proxy BFF, which
 * answers 503 module_not_authorized until the module is enabled and authorised and 503 cell_not_integrated until a trusted clinical cell exists; this component
 * then shows an unavailable state instead of a connected-looking screen. No clinical content is built in: tests, reasons, intervals and limits come only from the
 * server's governed configuration, and a result without a matching policy is displayed as NOT EVALUATED, never as normal.
 */
export type Screen="M11-S01"|"M11-S02"|"M11-S03"|"M11-S04"|"M11-S05"|"M11-S06"|"M11-S07"|"M11-S08"|"M11-S09";
type Locale="en"|"fr";
type Row=Record<string,unknown>;
const dict={
 en:{language:"Language",warning:"Gated build: not clinically certified and disabled until the independent review. Tests, reasons, reference intervals and critical limits are governed configuration; with none configured results stay raw and are never flagged.",
  names:{"M11-S01":"Laboratory orders","M11-S02":"Laboratory request","M11-S03":"Specimen collection","M11-S04":"Specimen receipt and rejection","M11-S05":"Laboratory bench worklist","M11-S06":"Result entry","M11-S07":"Result verification and release","M11-S08":"Critical result acknowledgement","M11-S09":"Laboratory report and amendment"} as Record<Screen,string>,
  order:"Order UUID",patient:"Patient UUID",encounter:"Encounter UUID",load:"Load",status:"Status",priority:"Priority",tests:"Tests",testsHint:"Test codes (space separated)",activeTests:"Active test catalogue",none:"None configured. Ordering is refused until a reviewed test catalogue exists.",
  indication:"Indication (optional)",constraints:"Collection constraints (optional)",submit:"Submit laboratory request",openRequest:"Open laboratory request",accept:"Accept order",cancel:"Cancel order",cancelReason:"Reason code",
  specimen:"Specimen",accession:"Accession",type:"Type",identifiers:"Verified patient identifiers (at least two different, space separated)",readback:"Label accession read back",container:"Container code",collectedAt:"Collection time",
  collect:"Confirm collection",labelNote:"Label printing stays unavailable until barcode printer validation (P03). The accession above is the label content.",condition:"Specimen condition acceptable",receive:"Record receipt",reject:"Reject specimen",rejectReason:"Rejection reason (governed set)",
  noReasons:"No rejection reasons configured: rejection is refused.",note:"Note (optional)",worklist:"Received specimens",openEntry:"Open result entry",test:"Test",analyte:"Analyte code",kind:"Value kind",value:"Value",unit:"Unit",method:"Method code (optional)",observed:"Observed at",enter:"Submit for verification",
  correct:"Correct selected entry",results:"Results",interp:"Interpretation",source:"Source",enteredBy:"Entered by",verifiedBy:"Verified by",verify:"Verify",returnIt:"Return for re-entry",returnNote:"Reason for return",release:"Verify and release report",m31:"M31 document id (optional)",m31v:"M31 document version",m31d:"M31 content digest",
  delta:"Delta check",qc:"Quality control",notConfigured:"NOT CONFIGURED",notEvaluated:"NOT EVALUATED (no governed policy matched)",critical:"Critical findings",recipient:"Recipient",due:"Due",attempts:"Attempts",method2:"Method code",outcome:"Outcome code",attempt:"Record attempt",
  readbackOk:"Read-back confirmed",ack:"Record clinical acknowledgement",sweep:"Record escalation of overdue",noTimeout:"Time alone never closes a critical result: an elapsed escalation timer only triggers escalation; only a recorded clinical acknowledgement closes it.",m37:"Delivery and escalation are carried out by M37; publishing an event is not acceptance.",
  reports:"Report versions",amendResult:"Amend selected verified result",reasonCode:"Reason code",amendReport:"Create report amendment",original:"The original report is never changed; an amendment is a new version and affected recipients are re-notified.",select:"Select",empty:"Nothing to show.",
  invalid:"Check the entered values.",denied:"Action refused: ",ok:"The server accepted the action.",signin:"Hospital sign-in required.",forbidden:"Your role cannot access this.",dark:"The laboratory module is not authorized in this deployment (gated build).",noCell:"No trusted clinical cell is connected.",offline:"Offline: actions are unavailable."},
 fr:{language:"Langue",warning:"Version sous réserve : non certifiée cliniquement et désactivée jusqu'à la revue indépendante. Les examens, motifs, intervalles de référence et limites critiques sont une configuration gouvernée ; sans configuration, les résultats restent bruts et ne sont jamais signalés.",
  names:{"M11-S01":"Demandes de laboratoire","M11-S02":"Demande de laboratoire","M11-S03":"Prélèvement d'échantillon","M11-S04":"Réception et rejet d'échantillon","M11-S05":"Liste de travail de paillasse","M11-S06":"Saisie des résultats","M11-S07":"Vérification et validation des résultats","M11-S08":"Accusé de réception des résultats critiques","M11-S09":"Rapport de laboratoire et rectification"} as Record<Screen,string>,
  order:"UUID de la demande",patient:"UUID du patient",encounter:"UUID du séjour",load:"Charger",status:"État",priority:"Priorité",tests:"Examens",testsHint:"Codes d'examen (séparés par des espaces)",activeTests:"Catalogue d'examens actif",none:"Aucun configuré. La demande est refusée tant qu'un catalogue revu n'existe pas.",
  indication:"Indication (facultatif)",constraints:"Contraintes de prélèvement (facultatif)",submit:"Soumettre la demande de laboratoire",openRequest:"Ouvrir une demande de laboratoire",accept:"Accepter la demande",cancel:"Annuler la demande",cancelReason:"Code du motif",
  specimen:"Échantillon",accession:"Numéro d'accession",type:"Type",identifiers:"Identifiants patient vérifiés (au moins deux différents, séparés par des espaces)",readback:"Numéro d'accession relu sur l'étiquette",container:"Code du contenant",collectedAt:"Heure du prélèvement",
  collect:"Confirmer le prélèvement",labelNote:"L'impression de l'étiquette reste indisponible jusqu'à la validation de l'imprimante de codes-barres (P03). Le numéro d'accession ci-dessus est le contenu de l'étiquette.",condition:"État de l'échantillon acceptable",receive:"Enregistrer la réception",reject:"Rejeter l'échantillon",rejectReason:"Motif de rejet (ensemble gouverné)",
  noReasons:"Aucun motif de rejet configuré : le rejet est refusé.",note:"Note (facultatif)",worklist:"Échantillons reçus",openEntry:"Ouvrir la saisie des résultats",test:"Examen",analyte:"Code de l'analyte",kind:"Type de valeur",value:"Valeur",unit:"Unité",method:"Code de méthode (facultatif)",observed:"Observé le",enter:"Soumettre pour vérification",
  correct:"Corriger la saisie sélectionnée",results:"Résultats",interp:"Interprétation",source:"Source",enteredBy:"Saisi par",verifiedBy:"Vérifié par",verify:"Vérifier",returnIt:"Renvoyer pour nouvelle saisie",returnNote:"Motif du renvoi",release:"Vérifier et valider le rapport",m31:"Identifiant du document M31 (facultatif)",m31v:"Version du document M31",m31d:"Empreinte du contenu M31",
  delta:"Contrôle delta",qc:"Contrôle qualité",notConfigured:"NON CONFIGURÉ",notEvaluated:"NON ÉVALUÉ (aucune règle gouvernée applicable)",critical:"Résultats critiques",recipient:"Destinataire",due:"Échéance",attempts:"Tentatives",method2:"Code du moyen",outcome:"Code du résultat",attempt:"Enregistrer la tentative",
  readbackOk:"Relecture confirmée",ack:"Enregistrer l'accusé de réception clinique",sweep:"Escalader les retards",noTimeout:"Le temps seul ne clôt jamais un résultat critique : une minuterie écoulée ne fait que déclencher l'escalade ; seul un accusé de réception clinique enregistré le clôt.",m37:"L'acheminement et l'escalade relèvent de M37 ; publier un événement n'est pas une acceptation.",
  reports:"Versions du rapport",amendResult:"Rectifier le résultat vérifié sélectionné",reasonCode:"Code du motif",amendReport:"Créer une rectification du rapport",original:"Le rapport d'origine n'est jamais modifié ; une rectification est une nouvelle version et les destinataires concernés sont de nouveau notifiés.",select:"Sélectionner",empty:"Rien à afficher.",
  invalid:"Vérifiez les valeurs saisies.",denied:"Action refusée : ",ok:"Action acceptée par le serveur.",signin:"Connexion hospitalière requise.",forbidden:"Votre rôle ne permet pas cet accès.",dark:"Le module de laboratoire n'est pas autorisé dans ce déploiement (version sous réserve).",noCell:"Aucune cellule clinique de confiance n'est connectée.",offline:"Hors ligne : actions indisponibles."}
} as const;
const PRIORITIES=["ROUTINE","URGENT","ASAP","STAT"] as const;
const s=(v:unknown)=>v==null?"":String(v);
// The bench worklist hands the specimen and order to result entry in memory, over a client-side navigation, read once, so no
// identifier is put in the URL, browser history or browser storage. A reload or a new tab starts result entry empty.
let entryHandoff:{specimen:string;order:string}|null=null;
function Field({id,label,value,onChange}:{id:string;label:string;value:string;onChange:(v:string)=>void}){
 return <label className={styles.field} htmlFor={id}>{label}<input id={id} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></label>;
}
function Table({head,rows,pick,selected,idKey,empty}:{head:string[];rows:ReactNode[][];pick?:(i:number)=>void;selected?:number;idKey?:string;empty:string}){
 if(!rows.length)return <p role="status">{empty}</p>;
 return <div className={styles.tableWrap}><table className={styles.table}><thead><tr>{pick&&<th scope="col">{idKey}</th>}{head.map(h=><th scope="col" key={h}>{h}</th>)}</tr></thead>
  <tbody>{rows.map((r,i)=><tr key={i}>{pick&&<td><button type="button" aria-pressed={selected===i} onClick={()=>pick(i)}>{idKey}</button></td>}{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table></div>;
}
export function LabWorkbench({screen}:{screen:Screen}){
 const [lang,setLang]=useState<Locale>("en");useShellLangSync(setLang);const t=dict[lang];
 const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[blocked,setBlocked]=useState<""|"signin"|"forbidden"|"dark"|"nocell">("");
 const explain=useCallback((status:number,error:string)=>{
  if(error==="module_not_authorized"){setBlocked("dark");return;}
  if(error==="cell_not_integrated"){setBlocked("nocell");return;}
  if(status===401){setBlocked("signin");return;}
  if(status===403&&error==="permission_denied"){setBlocked("forbidden");return;}
  setNotice(t.denied+error.replaceAll("_"," "));
 },[t.denied]);
 const get=useCallback(async<T,>(route:string):Promise<T|null>=>{
  const r=await bff<T>("lab","GET",route);
  if(r.ok){setBlocked("");return r.data;}
  explain(r.status,r.error);return null;
 },[explain]);
 const post=async(route:string,body:Record<string,unknown>):Promise<boolean>=>{
  if(busy)return false;setBusy(true);setNotice("");
  try{
   const r=await bff<Record<string,unknown>>("lab","POST",route,{body:{commandId:crypto.randomUUID(),...body}});
   if(!r.ok){explain(r.status,r.error);return false;}
   setNotice(t.ok);return true;
  }finally{setBusy(false);}
 };
 const num=screen.slice(4);
 return <main className={styles.root} lang={lang} data-testid={"lab-"+screen} data-real-screen-id={screen}>
  <div className={styles.head}><div><p className={styles.eyebrow}>SYNQORIA · M11 · {screen}</p><h1>{t.names[screen]}</h1></div>
   <label className={styles.lang}>{t.language}<select value={lang} onChange={e=>setLang(e.target.value as Locale)}><option value="en">English</option><option value="fr">Français</option></select></label></div>
  <p className={styles.warning} role="note">{t.warning}</p>
  <div aria-live="polite">{notice&&<p className={styles.notice} role="status">{notice}</p>}</div>
  {blocked==="dark"&&<div role="alert"><RefusalState kind="off"/></div>}
  {blocked==="nocell"&&<div role="alert"><RefusalState kind="setup"/></div>}
  {blocked==="signin"&&<div role="alert"><RefusalState kind="signin"/></div>}
  {blocked==="forbidden"&&<div role="alert"><RefusalState kind="role"/></div>}
  {num==="S01"&&<Orders t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {num==="S02"&&<Request t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {num==="S03"&&<Collection t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {num==="S04"&&<Receipt t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {num==="S05"&&<Worklist t={t} get={get}/>}
  {num==="S06"&&<Entry t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {num==="S07"&&<Verification t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {num==="S08"&&<Critical t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
  {num==="S09"&&<ReportScreen t={t} get={get} post={post} busy={busy} setNotice={setNotice}/>}
 </main>;
}
type T=(typeof dict)["en"]|(typeof dict)["fr"];
type Props={t:T;get:<X,>(route:string)=>Promise<X|null>;post:(route:string,body:Record<string,unknown>)=>Promise<boolean>;busy:boolean;setNotice:(s:string)=>void};
const codes=(v:string)=>v.split(/\s+/).map(x=>x.trim()).filter(Boolean);

function Orders({t,get,post,busy,setNotice}:Props){
 const [status,setStatus]=useState("");const [rows,setRows]=useState<Row[]>([]);const [sel,setSel]=useState(-1);const [detail,setDetail]=useState<Row|null>(null);const [cancel,setCancel]=useState("");
 const load=useCallback(async()=>{const r=await get<{orders:Row[]}>(status?"orders/status/"+status:"orders");if(r){setRows(r.orders);setSel(-1);setDetail(null);}},[get,status]);
 useEffect(()=>{void load();},[load]);
 const open=async(i:number)=>{setSel(i);const d=await get<Row>("orders/"+s(rows[i].orderId));if(d)setDetail(d);};
 const id=sel>=0?s(rows[sel]?.orderId):"";
 return <>
  <div className={styles.panel}><div className={styles.grid}>
   <label className={styles.field} htmlFor="lo-status">{t.status}<select id="lo-status" value={status} onChange={e=>setStatus(e.target.value)}><option value="">—</option>{["REQUESTED","ACCEPTED","COLLECTED","RECEIVED","PROCESSED","VERIFIED","RECOLLECT_REQUIRED","CANCELLED"].map(x=><option key={x} value={x}>{x.replaceAll("_"," ")}</option>)}</select></label></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}>{t.load}</button><a href="/workforce/clinical/M11-S02">{t.openRequest}</a></div></div>
  <Table head={[t.patient,t.priority,t.status]} idKey={t.select} selected={sel} pick={i=>void open(i)} empty={t.empty} rows={rows.map(r=>[s(r.patientId).slice(0,8),s(r.priority),s(r.status).replaceAll("_"," ")])}/>
  {detail&&<div className={styles.panel}><h2>{id}</h2><p>{t.tests}: {(detail.tests as string[]).join(", ")}</p>
   <Table head={[t.accession,t.type,t.status]} empty={t.empty} rows={(detail.specimens as Row[]).map(x=>[s(x.accessionNo),s(x.specimenTypeCode),s(x.status).replaceAll("_"," ")])}/>
   <div className={styles.actions}><button type="button" disabled={busy||detail.status!=="REQUESTED"} onClick={()=>void post("orders/"+id+"/accept",{}).then(ok=>{if(ok)void load();})}>{t.accept}</button></div>
   <div className={styles.grid}><Field id="lo-cr" label={t.cancelReason} value={cancel} onChange={setCancel}/></div>
   <div className={styles.actions}><button type="button" disabled={busy||!reason.test(cancel)} onClick={()=>void post("orders/"+id+"/cancel",{reasonCode:cancel}).then(ok=>{if(ok)void load();})}>{t.cancel}</button></div></div>}
 </>;
}
function Request({t,get,post,busy,setNotice}:Props){
 const [f,setF]=useState({patient:"",encounter:"",priority:"ROUTINE",tests:"",indication:"",constraints:""});
 const [catalog,setCatalog]=useState<Row[]|null>(null);
 useEffect(()=>{void get<{versions:Row[]}>("config/TEST").then(r=>setCatalog(r?r.versions.filter(v=>v.status==="ACTIVE"):null));},[get]);
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const submit=()=>{
  const list=codes(f.tests);
  if(!uuid.test(f.patient)||!uuid.test(f.encounter)||!list.length||new Set(list).size!==list.length){setNotice(t.invalid);return;}
  void post("orders",{patientId:f.patient.toLowerCase(),encounterId:f.encounter.toLowerCase(),priority:f.priority,tests:list,...(f.indication.trim()?{indication:f.indication.trim()}:{}),...(f.constraints.trim()?{collectionConstraints:f.constraints.trim()}:{})});
 };
 return <>
  <div className={styles.panel}><h2>{t.activeTests}</h2>{catalog&&catalog.length===0?<p role="status">{t.none}</p>:<ul>{(catalog??[]).map(c=><li key={s(c.configId)}>{s(c.testCode)} · {s(c.display)}</li>)}</ul>}</div>
  <div className={styles.panel}><div className={styles.grid}>
   <Field id="lr-pat" label={t.patient} value={f.patient} onChange={set("patient")}/>
   <Field id="lr-enc" label={t.encounter} value={f.encounter} onChange={set("encounter")}/>
   <label className={styles.field} htmlFor="lr-pri">{t.priority}<select id="lr-pri" value={f.priority} onChange={e=>set("priority")(e.target.value)}>{PRIORITIES.map(x=><option key={x}>{x}</option>)}</select></label>
   <Field id="lr-tests" label={t.testsHint} value={f.tests} onChange={set("tests")}/>
   <Field id="lr-ind" label={t.indication} value={f.indication} onChange={set("indication")}/>
   <Field id="lr-con" label={t.constraints} value={f.constraints} onChange={set("constraints")}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={submit}>{t.submit}</button></div></div>
 </>;
}
function useOrder(get:Props["get"]){
 const [orderId,setOrderId]=useState("");const [order,setOrder]=useState<Row|null>(null);
 const load=useCallback(async(id?:string)=>{const o=id??orderId;if(!uuid.test(o))return false;const d=await get<Row>("orders/"+o.toLowerCase());setOrder(d);return !!d;},[get,orderId]);
 return {orderId,setOrderId,order,load};
}
function Collection({t,get,post,busy,setNotice}:Props){
 const {orderId,setOrderId,order,load}=useOrder(get);
 const [spec,setSpec]=useState("");const [ids,setIds]=useState("");const [rb,setRb]=useState("");const [cont,setCont]=useState("");const [at,setAt]=useState(()=>new Date().toISOString());
 const specimens=((order?.specimens??[]) as Row[]).filter(x=>x.status==="AWAITING_COLLECTION");
 const chosen=specimens.find(x=>s(x.specimenId)===spec);
 const submit=()=>{
  const list=codes(ids);
  if(!chosen||list.length<2||new Set(list).size!==list.length||!/^LAB[A-HJ-NP-Z2-9]{10}$/.test(rb)||!cont.trim()||Number.isNaN(Date.parse(at))){setNotice(t.invalid);return;}
  void post("specimens/"+spec+"/collect",{identifiersVerified:list,labelReadback:rb,containerCode:cont.trim(),collectedAt:new Date(at).toISOString()}).then(ok=>{if(ok)void load();});
 };
 return <div className={styles.panel}><div className={styles.grid}>
   <Field id="lc-ord" label={t.order} value={orderId} onChange={setOrderId}/></div>
  <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}>{t.load}</button></div>
  <Table head={[t.accession,t.type,t.status]} idKey={t.select} selected={specimens.findIndex(x=>s(x.specimenId)===spec)} pick={i=>setSpec(s(specimens[i].specimenId))} empty={t.empty} rows={specimens.map(x=>[s(x.accessionNo),s(x.specimenTypeCode),s(x.status).replaceAll("_"," ")])}/>
  <div className={styles.grid}><Field id="lc-ids" label={t.identifiers} value={ids} onChange={setIds}/><Field id="lc-rb" label={t.readback} value={rb} onChange={setRb}/>
   <Field id="lc-cont" label={t.container} value={cont} onChange={setCont}/><Field id="lc-at" label={t.collectedAt} value={at} onChange={setAt}/></div>
  <p>{t.labelNote}</p>
  <div className={styles.actions}><button type="button" disabled={busy||!chosen} onClick={submit}>{t.collect}</button></div></div>;
}
function Receipt({t,get,post,busy,setNotice}:Props){
 const {orderId,setOrderId,order,load}=useOrder(get);
 const [spec,setSpec]=useState("");const [rb,setRb]=useState("");const [ok,setOk]=useState(false);const [why,setWhy]=useState("");const [note,setNote]=useState("");
 const [reasons,setReasons]=useState<Row[]>([]);
 useEffect(()=>{void get<{versions:Row[]}>("config/REJECTION_REASON").then(r=>setReasons(r?r.versions.filter(v=>v.status==="ACTIVE"):[]));},[get]);
 const specimens=((order?.specimens??[]) as Row[]).filter(x=>x.status==="COLLECTED");
 return <div className={styles.panel}><div className={styles.grid}><Field id="lp-ord" label={t.order} value={orderId} onChange={setOrderId}/></div>
  <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}>{t.load}</button></div>
  <Table head={[t.accession,t.type,t.status]} idKey={t.select} selected={specimens.findIndex(x=>s(x.specimenId)===spec)} pick={i=>setSpec(s(specimens[i].specimenId))} empty={t.empty} rows={specimens.map(x=>[s(x.accessionNo),s(x.specimenTypeCode),s(x.status).replaceAll("_"," ")])}/>
  <div className={styles.grid}><Field id="lp-rb" label={t.readback} value={rb} onChange={setRb}/>
   <label className={styles.field} htmlFor="lp-ok"><span>{t.condition}</span><input id="lp-ok" type="checkbox" checked={ok} onChange={e=>setOk(e.target.checked)}/></label>
   <label className={styles.field} htmlFor="lp-why">{t.rejectReason}<select id="lp-why" value={why} disabled={!reasons.length} onChange={e=>setWhy(e.target.value)}><option value="">—</option>{reasons.map(r=><option key={s(r.configId)} value={s(r.reasonCode)}>{s(r.display)}</option>)}</select></label>
   <Field id="lp-note" label={t.note} value={note} onChange={setNote}/></div>
  {!reasons.length&&<p role="status">{t.noReasons}</p>}
  <div className={styles.actions}>
   <button type="button" disabled={busy||!spec||!ok} onClick={()=>void post("specimens/"+spec+"/receive",{labelReadback:rb,conditionAcceptable:true}).then(d=>{if(d)void load();})}>{t.receive}</button>
   <button type="button" disabled={busy||!spec||!why} onClick={()=>{if(!reason.test(why)){setNotice(t.invalid);return;}void post("specimens/"+spec+"/reject",{reasonCode:why,...(note.trim()?{note:note.trim()}:{})}).then(d=>{if(d)void load();});}}>{t.reject}</button></div></div>;
}
function Worklist({t,get}:{t:T;get:Props["get"]}){
 const [rows,setRows]=useState<Row[]>([]);const [sel,setSel]=useState(-1);
 const load=useCallback(async()=>{const r=await get<{specimens:Row[]}>("worklist");if(r)setRows(r.specimens);},[get]);
 useEffect(()=>{void load();},[load]);
 return <div className={styles.panel}><h2>{t.worklist}</h2>
  <Table head={[t.accession,t.type,t.priority,t.status]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty} rows={rows.map(r=>[s(r.accessionNo),s(r.specimenTypeCode),s(r.priority),s(r.orderStatus).replaceAll("_"," ")])}/>
  <div className={styles.actions}><button type="button" onClick={()=>void load()}>{t.load}</button>
   {sel>=0?<Link href="/workforce/clinical/M11-S06" onClick={()=>{entryHandoff={specimen:s(rows[sel].specimenId),order:s(rows[sel].orderId)};}}>{t.openEntry}</Link>:<span>{t.openEntry}</span>}</div></div>;
}
function Entry({t,get,post,busy,setNotice}:Props){
 const [orderId,setOrderId]=useState("");const [spec,setSpec]=useState("");
 useEffect(()=>{
  const h=entryHandoff;entryHandoff=null;if(!h)return;
  if(uuid.test(h.order))setOrderId(h.order.toLowerCase());
  if(uuid.test(h.specimen))setSpec(h.specimen.toLowerCase());
 },[]);
 const [order,setOrder]=useState<Row|null>(null);const [results,setResults]=useState<Row[]>([]);const [sel,setSel]=useState(-1);
 const [f,setF]=useState({test:"",analyte:"",kind:"QUANTITY",value:"",unit:"",method:"",at:new Date().toISOString()});
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const load=useCallback(async()=>{
  if(!uuid.test(orderId))return;
  const d=await get<Row>("orders/"+orderId.toLowerCase());setOrder(d);
  const r=await get<{results:Row[]}>("orders/"+orderId.toLowerCase()+"/results");if(r){setResults(r.results);setSel(-1);}
 },[get,orderId]);
 const body=()=>({testCode:f.test.trim(),analyteCode:f.analyte.trim(),valueKind:f.kind,value:f.value.trim(),observedAt:new Date(f.at).toISOString(),...(f.kind==="QUANTITY"?{unit:f.unit.trim()}:{}),...(f.method.trim()?{methodCode:f.method.trim()}:{})});
 const valid=()=>uuid.test(spec)&&f.test.trim()&&f.analyte.trim()&&f.value.trim()&&!Number.isNaN(Date.parse(f.at))&&(f.kind==="TEXT"||f.unit.trim());
 return <>
  <div className={styles.panel}><div className={styles.grid}><Field id="le-ord" label={t.order} value={orderId} onChange={setOrderId}/><Field id="le-spec" label={t.specimen+" UUID"} value={spec} onChange={setSpec}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}>{t.load}</button></div></div>
  <div className={styles.panel}><div className={styles.grid}>
   <label className={styles.field} htmlFor="le-test">{t.test}<select id="le-test" value={f.test} onChange={e=>set("test")(e.target.value)}><option value="">—</option>{((order?.tests??[]) as string[]).map(x=><option key={x}>{x}</option>)}</select></label>
   <Field id="le-an" label={t.analyte} value={f.analyte} onChange={set("analyte")}/>
   <label className={styles.field} htmlFor="le-kind">{t.kind}<select id="le-kind" value={f.kind} onChange={e=>set("kind")(e.target.value)}><option>QUANTITY</option><option>TEXT</option></select></label>
   <Field id="le-val" label={t.value} value={f.value} onChange={set("value")}/>
   <Field id="le-unit" label={t.unit} value={f.unit} onChange={set("unit")}/>
   <Field id="le-meth" label={t.method} value={f.method} onChange={set("method")}/>
   <Field id="le-at" label={t.observed} value={f.at} onChange={set("at")}/></div>
   <div className={styles.actions}>
    <button type="button" disabled={busy} onClick={()=>{if(!valid()){setNotice(t.invalid);return;}void post("specimens/"+spec+"/results",body()).then(ok=>{if(ok)void load();});}}>{t.enter}</button>
    <button type="button" disabled={busy||sel<0||results[sel]?.status!=="ENTERED"} onClick={()=>{if(!valid()){setNotice(t.invalid);return;}void post("results/"+s(results[sel].resultId)+"/supersede",body()).then(ok=>{if(ok)void load();});}}>{t.correct}</button></div></div>
  <ResultsTable t={t} results={results} sel={sel} setSel={setSel}/>
 </>;
}
function ResultsTable({t,results,sel,setSel}:{t:T;results:Row[];sel:number;setSel:(i:number)=>void}){
 return <div className={styles.panel}><h2>{t.results}</h2>
  <Table head={[t.test,t.analyte,t.value,t.unit,t.interp,t.source,t.status]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty}
   rows={results.map(r=>[s(r.testCode),s(r.analyteCode),s(r.valueNumeric||r.valueText),s(r.unit),s(r.interpretation)==="NOT_EVALUATED"?t.notEvaluated:s(r.interpretation).replaceAll("_"," "),s(r.sourceSystem||r.source).replaceAll("_"," "),s(r.status)])}/>
  <p>{t.delta}: {t.notConfigured} · {t.qc}: {t.notConfigured}</p></div>;
}
function Verification({t,get,post,busy,setNotice}:Props){
 const [orderId,setOrderId]=useState("");const [order,setOrder]=useState<Row|null>(null);const [results,setResults]=useState<Row[]>([]);const [sel,setSel]=useState(-1);
 const [note,setNote]=useState("");const [m31,setM31]=useState({id:"",version:"",digest:""});
 const load=useCallback(async()=>{
  if(!uuid.test(orderId))return;
  setOrder(await get<Row>("orders/"+orderId.toLowerCase()));
  const r=await get<{results:Row[]}>("orders/"+orderId.toLowerCase()+"/results");if(r){setResults(r.results);setSel(-1);}
 },[get,orderId]);
 const rid=sel>=0?s(results[sel]?.resultId):"";const isEntered=sel>=0&&results[sel]?.status==="ENTERED";
 const link=()=>m31.id.trim()?{m31DocumentId:m31.id.trim().toLowerCase(),m31DocumentVersion:Number(m31.version),m31ContentDigest:m31.digest.trim()}:{};
 return <>
  <div className={styles.panel}><div className={styles.grid}><Field id="lv-ord" label={t.order} value={orderId} onChange={setOrderId}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}>{t.load}</button></div></div>
  <ResultsTable t={t} results={results} sel={sel} setSel={setSel}/>
  <div className={styles.panel}><div className={styles.grid}><Field id="lv-note" label={t.returnNote} value={note} onChange={setNote}/></div>
   <div className={styles.actions}>
    <button type="button" disabled={busy||!isEntered} onClick={()=>void post("results/"+rid+"/verifications",{decision:"VERIFIED"}).then(ok=>{if(ok)void load();})}>{t.verify}</button>
    <button type="button" disabled={busy||!isEntered} onClick={()=>{if(!note.trim()){setNotice(t.invalid);return;}void post("results/"+rid+"/verifications",{decision:"RETURNED",note:note.trim()}).then(ok=>{if(ok)void load();});}}>{t.returnIt}</button></div></div>
  <div className={styles.panel}><div className={styles.grid}><Field id="lv-m31" label={t.m31} value={m31.id} onChange={v=>setM31(x=>({...x,id:v}))}/><Field id="lv-m31v" label={t.m31v} value={m31.version} onChange={v=>setM31(x=>({...x,version:v}))}/><Field id="lv-m31d" label={t.m31d} value={m31.digest} onChange={v=>setM31(x=>({...x,digest:v}))}/></div>
   <div className={styles.actions}><button type="button" disabled={busy||order?.status!=="VERIFIED"} onClick={()=>{if(m31.id.trim()&&(!uuid.test(m31.id.trim())||!/^\d+$/.test(m31.version)||!/^[0-9a-f]{64}$/.test(m31.digest.trim()))){setNotice(t.invalid);return;}void post("orders/"+orderId.toLowerCase()+"/report",link()).then(ok=>{if(ok)void load();});}}>{t.release}</button></div></div>
 </>;
}
function Critical({t,get,post,busy,setNotice}:Props){
 const [rows,setRows]=useState<Row[]>([]);const [sel,setSel]=useState(-1);const [method,setMethod]=useState("");const [outcome,setOutcome]=useState("");const [rb,setRb]=useState(false);const [note,setNote]=useState("");
 const load=useCallback(async()=>{const r=await get<{notifications:Row[]}>("critical/open");if(r){setRows(r.notifications);setSel(-1);}},[get]);
 useEffect(()=>{void load();},[load]);
 const id=sel>=0?s(rows[sel]?.notificationId):"";
 return <>
  <div className={styles.panel}><h2>{t.critical}</h2>
   <Table head={[t.patient,t.interp,t.recipient,t.status,t.due,t.attempts]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty}
    rows={rows.map(r=>[s(r.patientId).slice(0,8),s(r.interpretation).replaceAll("_"," "),s(r.recipientId).slice(0,8),s(r.status),s(r.dueAt)||"—",s(r.attempts)])}/>
   <p>{t.m37}</p><div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}>{t.load}</button>
    <button type="button" disabled={busy} onClick={()=>void post("critical/sweep",{}).then(ok=>{if(ok)void load();})}>{t.sweep}</button></div></div>
  <div className={styles.panel}><div className={styles.grid}><Field id="lk-m" label={t.method2} value={method} onChange={setMethod}/><Field id="lk-o" label={t.outcome} value={outcome} onChange={setOutcome}/>
   <label className={styles.field} htmlFor="lk-rb"><span>{t.readbackOk}</span><input id="lk-rb" type="checkbox" checked={rb} onChange={e=>setRb(e.target.checked)}/></label>
   <Field id="lk-n" label={t.note} value={note} onChange={setNote}/></div>
   <div className={styles.actions}>
    <button type="button" disabled={busy||sel<0} onClick={()=>{if(!reason.test(method)||!reason.test(outcome)){setNotice(t.invalid);return;}void post("critical/"+id+"/attempts",{methodCode:method,outcomeCode:outcome}).then(ok=>{if(ok)void load();});}}>{t.attempt}</button>
    <button type="button" disabled={busy||sel<0||!rb} onClick={()=>void post("critical/"+id+"/acknowledge",{readBackConfirmed:true,...(note.trim()?{note:note.trim()}:{})}).then(ok=>{if(ok)void load();})}>{t.ack}</button></div>
   <p>{t.noTimeout}</p></div>
 </>;
}
function ReportScreen({t,get,post,busy,setNotice}:Props){
 const [orderId,setOrderId]=useState("");const [reports,setReports]=useState<Row[]>([]);const [results,setResults]=useState<Row[]>([]);const [sel,setSel]=useState(-1);
 const [f,setF]=useState({reason:"",note:"",test:"",analyte:"",kind:"QUANTITY",value:"",unit:"",at:new Date().toISOString()});
 const set=(k:keyof typeof f)=>(v:string)=>setF(x=>({...x,[k]:v}));
 const load=useCallback(async()=>{
  if(!uuid.test(orderId))return;
  const r=await get<{reports:Row[]}>("orders/"+orderId.toLowerCase()+"/reports");if(r)setReports(r.reports);
  const x=await get<{results:Row[]}>("orders/"+orderId.toLowerCase()+"/results");if(x){setResults(x.results.filter(y=>y.status==="VERIFIED"));setSel(-1);}
 },[get,orderId]);
 const latest=reports.length?reports[reports.length-1]:null;
 return <>
  <div className={styles.panel}><div className={styles.grid}><Field id="lm-ord" label={t.order} value={orderId} onChange={setOrderId}/></div>
   <div className={styles.actions}><button type="button" disabled={busy} onClick={()=>void load()}>{t.load}</button></div></div>
  <div className={styles.panel}><h2>{t.reports}</h2>
   <Table head={["v",t.status,t.reasonCode,"M31"]} empty={t.empty} rows={reports.map(r=>[s(r.reportVersion),s(r.releasedAt),s(r.amendmentReasonCode)||"—",s(r.m31DocumentId)?s(r.m31DocumentId).slice(0,8)+" v"+s(r.m31DocumentVersion):"—"])}/>
   <p>{t.original}</p></div>
  <div className={styles.panel}><h2>{t.results}</h2>
   <Table head={[t.test,t.analyte,t.value,t.unit,t.interp]} idKey={t.select} selected={sel} pick={setSel} empty={t.empty}
    rows={results.map(r=>[s(r.testCode),s(r.analyteCode),s(r.valueNumeric||r.valueText),s(r.unit),s(r.interpretation)==="NOT_EVALUATED"?t.notEvaluated:s(r.interpretation).replaceAll("_"," ")])}/>
   <div className={styles.grid}><Field id="lm-val" label={t.value} value={f.value} onChange={set("value")}/><Field id="lm-unit" label={t.unit} value={f.unit} onChange={set("unit")}/>
    <Field id="lm-rs" label={t.reasonCode} value={f.reason} onChange={set("reason")}/><Field id="lm-note" label={t.note} value={f.note} onChange={set("note")}/></div>
   <div className={styles.actions}>
    <button type="button" disabled={busy||sel<0} onClick={()=>{
      const r=results[sel];if(!reason.test(f.reason)||!f.value.trim()||(r.valueKind==="QUANTITY"&&!f.unit.trim())){setNotice(t.invalid);return;}
      void post("results/"+s(r.resultId)+"/amendments",{reasonCode:f.reason,testCode:s(r.testCode),analyteCode:s(r.analyteCode),valueKind:s(r.valueKind),value:f.value.trim(),observedAt:new Date().toISOString(),...(r.valueKind==="QUANTITY"?{unit:f.unit.trim()}:{})}).then(ok=>{if(ok)void load();});}}>{t.amendResult}</button>
    <button type="button" disabled={busy||!latest} onClick={()=>{if(!reason.test(f.reason)||!latest){setNotice(t.invalid);return;}void post("reports/"+s(latest.reportId)+"/amendments",{reasonCode:f.reason,...(f.note.trim()?{note:f.note.trim()}:{})}).then(ok=>{if(ok)void load();});}}>{t.amendReport}</button></div></div>
 </>;
}

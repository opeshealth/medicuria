"use client";
import {useRef,useState} from "react";
import {Eye,Package,Plus,Printer,Redo2,Save,Send,X} from "lucide-react";
import {uuidV4} from "../../../lib/uuid";
import {Card,Field,Head,Kv,List,Pill,Problem,Row,postJson,useRead,type Col} from "./reception-kit";
import {SheetButton,type Sheet} from "./ReceptionOutputs";
import styles from "./office.module.css";

/**
 * The drawn department "Stock requests" page on the stores service (M22): list, new request form and detail. A request is one M22
 * STOCK_REQUEST per item (the service's model); needed-by, priority and reason travel in its description. Submit and cancel are the service's
 * own commands and it decides who may run them. The service has no draft, picking or receipt states, so those stay switched off.
 */
type Lang="en"|"fr";
type Item={id:string;recordType?:string;status:string;version:number;fields?:Record<string,unknown>};
const isItems=(v:unknown):v is Item[]=>Array.isArray(v);
const BASE="/api/operations/proxy/M22/items";
const W={
 en:{title:"Stock requests",sub:"Ask the stock office for supplies and follow each request.",newRequest:"New request",item:"Item",quantity:"Quantity",unit:"Unit",needed:"Needed by",priority:"Priority",priorities:["Routine","Urgent","Emergency"],reason:"Reason",
  submit:"Submit to stock office",draft:"Save draft",noDraft:"The stores service has no draft state",back:"Back to requests",choose:"Choose",code:"Code",state:"State",action:"Action",open:"Open",none:"No stock request yet",
  cancel:"Cancel request",again:"Reorder",print:"Print",receive:"Confirm receipt",noReceive:"The stores service records receipt at issue; there is no department receipt step",
  need:"Choose an item, a whole quantity above zero, a needed-by date and give the reason.",refused:"The stores service refused: ",unknown:"Not confirmed. Try again: nothing is recorded twice.",denied:"Not available to your role",failed:"Could not be read",loading:"Loading…",retry:"Try again",total:"total",nothing:"Nothing yet",
  noCatalogue:"No stock item can be read for your role, so no request can be made.",
  st:["Draft","Submitted","Approved","Picking","Issued","Part issued","Received","Rejected","Cancelled"]},
 fr:{title:"Demandes de stock",sub:"Demandez des fournitures au magasin et suivez chaque demande.",newRequest:"Nouvelle demande",item:"Article",quantity:"Quantité",unit:"Unité",needed:"Pour le",priority:"Priorité",priorities:["Courante","Urgente","Urgence vitale"],reason:"Motif",
  submit:"Envoyer au magasin",draft:"Enregistrer le brouillon",noDraft:"Le service du magasin n’a pas d’état brouillon",back:"Retour aux demandes",choose:"Choisir",code:"Code",state:"État",action:"Action",open:"Ouvrir",none:"Aucune demande de stock",
  cancel:"Annuler la demande",again:"Commander à nouveau",print:"Imprimer",receive:"Confirmer la réception",noReceive:"Le magasin enregistre la sortie ; il n’y a pas d’étape de réception par le service",
  need:"Choisissez un article, une quantité entière positive, une date et indiquez le motif.",refused:"Le magasin a refusé : ",unknown:"Non confirmé. Réessayez : rien n’est enregistré deux fois.",denied:"Non accessible à votre rôle",failed:"Lecture impossible",loading:"Chargement…",retry:"Réessayer",total:"au total",nothing:"Rien pour l’instant",
  noCatalogue:"Aucun article n’est lisible avec votre rôle : aucune demande n’est possible.",
  st:["Brouillon","Envoyée","Approuvée","En préparation","Délivrée","Délivrée en partie","Reçue","Refusée","Annulée"]}
};
const KEYS=["DRAFT","STOCK_REQUESTED","STOCK_APPROVED","PICKING","STOCK_FULFILLED","PART","RECEIVED","REJECTED","STOCK_CANCELLED"];
const f=(i:Item,k:string)=>{const v=i.fields?.[k];return typeof v==="string"||typeof v==="number"?String(v):"";};

export function StockPage({lang,on}:{lang:Lang;on:boolean}){
 const t=W[lang];
 const {state,read}=useRead<Item[]>(on?BASE+"?limit=100":null,60000,isItems);
 const [form,setForm]=useState<null|{code:string;qty:string;needed:string;priority:number;reason:string}>(null),[open,setOpen]=useState<string|null>(null);
 const [error,setError]=useState(""),[busy,setBusy]=useState(false);
 const intents=useRef<Record<string,string>>({});
 const all=state.phase==="ready"?state.data:[],rows=all.filter(i=>i.recordType==="STOCK_REQUEST"),stock=all.filter(i=>i.recordType==="STOCK_ITEM"&&f(i,"sku"));
 const word=(s:string)=>t.st[KEYS.indexOf(s)]??s;
 const tone=(s:string)=>s==="STOCK_CANCELLED"?"urg":s==="STOCK_REQUESTED"?"warn":"ok";
 const title=(i:Item)=>f(i,"title")||f(i,"sku")||"—";
 async function send(path:string,body:Record<string,unknown>){
  const intent=path+"|"+JSON.stringify(body),commandId=(intents.current[intent]??=uuidV4());
  setBusy(true);setError("");
  const r=await postJson(path,{...body,commandId});
  setBusy(false);
  if(r.ok||(r.status>=400&&r.status<500))delete intents.current[intent];
  if(!r.ok){setError(r.status===403||r.status===404?t.denied:r.status>=400&&r.status<500?t.refused+r.error:t.unknown);return false;}
  await read();return true;
 }
 async function submit(){
  if(!form)return;const item=stock.find(i=>f(i,"sku")===form.code),qty=Number(form.qty);
  if(!item||!Number.isInteger(qty)||qty<1||!form.needed||!form.reason.trim()){setError(t.need);return;}
  if(await send(BASE,{recordType:"STOCK_REQUEST",fields:{title:title(item),sku:form.code,unit:f(item,"unit"),quantity:qty,requestedByRef:"RECEPTION",
    description:`${t.needed}: ${form.needed} · ${t.priority}: ${t.priorities[form.priority]} · ${t.reason}: ${form.reason.trim()}`}}))setForm(null);
 }
 const sheet=(i:Item)=>(l:Lang):Sheet=>({title:W[l].title,file:"stock-request-"+i.id.slice(0,8),head:[W[l].item,W[l].code,W[l].quantity,W[l].unit,W[l].state,W[l].reason],
  rows:[[title(i),f(i,"sku"),f(i,"quantity"),f(i,"unit"),W[l].st[KEYS.indexOf(i.status)]??i.status,f(i,"description")]]});
 const off=(icon:typeof Save,label:string,why:string)=>{const I=icon;return <button type="button" className="button-secondary" disabled title={why} data-not-available><I aria-hidden="true"/><span>{label}</span><span className="visually-hidden"> ({why})</span></button>;};
 const head=<Head icon={Package} title={t.title} sub={t.sub} acts={form?<button type="button" className="button-secondary" onClick={()=>{setForm(null);setError("");}}><X aria-hidden="true"/><span>{t.back}</span></button>
  :<button type="button" className="button-primary" disabled={!stock.length} title={stock.length?undefined:t.noCatalogue} onClick={()=>{setError("");setForm({code:"",qty:"1",needed:"",priority:0,reason:""});}} data-stock-new><Plus aria-hidden="true"/><span>{t.newRequest}</span></button>}/>;
 const alert=error?<p className={styles.rxError} role="alert">{error}</p>:null;
 if(state.phase!=="ready")return <>{head}<Card><Problem text={state.phase==="denied"||state.phase==="off"?t.denied:state.phase==="loading"?t.loading:t.failed} retry={state.phase==="failed"?()=>void read():undefined} t={t}/></Card></>;
 if(form){const set=(k:keyof typeof form)=>(v:string|number)=>{setForm({...form,[k]:v});setError("");};
  return <>{head}<Card data="stock-form"><div className={styles.rxFields}>
   <Field label={t.item}><select className={styles.rxIn} value={form.code} onChange={e=>set("code")(e.target.value)}><option value="">{t.choose}</option>{stock.map(i=><option key={i.id} value={f(i,"sku")}>{title(i)} ({f(i,"sku")})</option>)}</select></Field>
   <Field label={t.quantity}><input className={styles.rxIn} type="number" min={1} step={1} value={form.qty} onChange={e=>set("qty")(e.target.value)}/></Field>
   <Field label={t.needed}><input className={styles.rxIn} type="date" value={form.needed} onChange={e=>set("needed")(e.target.value)}/></Field>
   <Field label={t.priority}><select className={styles.rxIn} value={form.priority} onChange={e=>set("priority")(Number(e.target.value))}>{t.priorities.map((p,k)=><option key={p} value={k}>{p}</option>)}</select></Field>
   <Field label={t.reason} wide><textarea className={styles.rxIn} rows={3} value={form.reason} onChange={e=>set("reason")(e.target.value)}/></Field>
  </div>{alert}<Row end>{off(Save,t.draft,t.noDraft)}<button type="button" className="button-primary" disabled={busy} onClick={()=>void submit()} data-stock-submit><Send aria-hidden="true"/><span>{t.submit}</span></button></Row></Card></>;
 }
 const cols:Col<Item>[]=[{t:t.item,f:i=><><b>{title(i)}</b><small className={styles.rxSmall}>{f(i,"sku")}</small></>,sort:title},
  {t:t.quantity,f:i=>[f(i,"quantity"),f(i,"unit")].filter(Boolean).join(" ")||"—"},{t:t.state,f:i=><Pill tone={tone(i.status)}>{word(i.status)}</Pill>,sort:i=>i.status},
  {t:t.action,f:i=><button type="button" className="button-secondary" onClick={()=>setOpen(i.id)}><Eye aria-hidden="true"/><span>{t.open}</span></button>}];
 return <>{head}{alert}<List rows={rows} cols={cols} rowKey={i=>i.id} lang={lang} empty={t.none} data="stock" sel={open} onSel={setOpen}
   search={i=>title(i)+" "+f(i,"sku")+" "+f(i,"description")} chips={KEYS.map((k,n)=>[k,t.st[n]] as [string,string])} chipOf={i=>i.status}
   panel={i=><><h2>{title(i)}</h2><Pill tone={tone(i.status)}>{word(i.status)}</Pill>
    <Kv rows={[[t.code,f(i,"sku")||"—"],[t.quantity,[f(i,"quantity"),f(i,"unit")].filter(Boolean).join(" ")],[t.reason,f(i,"description")||"—"]]}/>
    <Row>{off(Package,t.receive,t.noReceive)}
     <button type="button" className="button-secondary" onClick={()=>{setError("");setOpen(null);setForm({code:f(i,"sku"),qty:f(i,"quantity")||"1",needed:"",priority:0,reason:""});}}><Redo2 aria-hidden="true"/><span>{t.again}</span></button>
     <SheetButton label={t.print} make={sheet(i)} lang={lang} icon={Printer}/>
     {i.status==="STOCK_REQUESTED"&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>void send(BASE+"/"+i.id+"/transitions",{action:"CANCEL_REQUEST",expectedVersion:i.version,fields:{}})}><X aria-hidden="true"/><span>{t.cancel}</span></button>}</Row></>}/></>;
}

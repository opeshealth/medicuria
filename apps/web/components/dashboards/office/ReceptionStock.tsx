"use client";
import {useRef,useState} from "react";
import {CheckCheck,Eye,Package,Pencil,Plus,Printer,Redo2,Save,Send,X} from "lucide-react";
import {uuidV4} from "../../../lib/uuid";
import {markSaved,Card,Field,Head,Kv,List,Pill,Problem,Row,UnsavedScope,postJson,useRead,type Col} from "./reception-kit";
import {SheetButton,type Sheet} from "./ReceptionOutputs";

/**
 * The drawn department "Stock requests" page of Reception, on the M22 department stock request API
 * (contract medicuria-operations-m22-stock-requests-v1, unit RECEPTION). The stores service owns every rule:
 *  - "Save draft" keeps a DRAFT that only its author edits or submits and the stock office does not see until it is submitted;
 *  - "Submit to stock office" routes it by the hospital's approval settings (head and/or office approval);
 *  - "Confirm receipt" records what the department received after the store issued it; a short delivery needs a note and,
 *    when the hospital requires it (default), the person who issued cannot confirm their own issue.
 * Every command carries one commandId per intent, so a retry after a lost reply records nothing twice.
 */
type Lang="en"|"fr";
/** One row of GET /requests?scope=mine. */
type Req={requestNo:string;unitCode:string;status:string;priority:string;neededBy:string;lineCount:number;version:number;createdAt?:string};
/** One line of GET /requests/{no}. */
type Line={lineNo:number;stockItemId:string;sku:string|null;title:string|null;unit:string|null;quantityRequested:number;quantityApproved:number|null;quantityIssued:number;quantityReceived:number};
type Detail=Req&{reason:string;lines:Line[];shortReason:string|null;issueRef:string|null};
/** One row of GET /request-catalogue (medicines are never offered: the stores refuse them). */
type CatItem={stockItemId:string;sku:string|null;title:string|null;unit:string|null;available:number};
const isList=<T,>(v:unknown):v is T[]=>Array.isArray(v);
const isDetail=(v:unknown):v is Detail=>!!v&&typeof v==="object"&&Array.isArray((v as Detail).lines);
/** Shipped default of the facility setting M22 reception_stock_unit; the page reads the hospital's value from GET /reception-unit. */
const UNIT_DEFAULT="RECEPTION";
/** Earlier requests made on the generic M22 items store (before 2026-12-20): kept visible, read only. */
type OldItem={id:string;recordType?:string;status:string;fields?:Record<string,unknown>};
const OLD="/api/operations/proxy/M22/items?limit=100";
const of=(i:OldItem,k:string)=>{const v=i.fields?.[k];return typeof v==="string"||typeof v==="number"?String(v):"";};
const BASE="/api/operations/proxy/M22/stores";
const PRIO=["ROUTINE","URGENT","EMERGENCY"];
const W={
 en:{title:"Stock requests",sub:"Ask the stock office for supplies and follow each request.",newRequest:"New request",item:"Item",quantity:"Quantity",unit:"Unit",needed:"Needed by",priority:"Priority",priorities:["Routine","Urgent","Emergency"],reason:"Reason",
  submit:"Submit to stock office",draft:"Save draft",saved:"Draft saved. The stock office sees it only after you submit it.",edit:"Edit draft",back:"Back to requests",choose:"Choose",code:"Code",state:"State",action:"Action",open:"Open",none:"No stock request yet",
  number:"Request",lines:"Items",requested:"Asked",issued:"Issued",received:"Received",note:"Note (cancel reason or discrepancy)",
  cancel:"Cancel request",again:"Reorder",print:"Print",receive:"Confirm receipt",receiveHelp:"Enter what actually arrived. If anything is missing or damaged, say what in the note.",
  needNote:"Give the reason in the note (at least 5 characters).",
  need:"Choose an item, a whole quantity above zero, a needed-by date (today or later) and a reason of at least 5 characters.",refused:"The stores service refused: ",unknown:"Not confirmed. Try again: nothing is recorded twice.",denied:"Not available to your role",off:"Stock requests are switched off for this hospital. An administrator can switch them on in the reception settings.",failed:"Could not be read",loading:"Loading…",retry:"Try again",total:"total",nothing:"Nothing yet",
  noCatalogue:"No stock item can be read for your role, so no request can be made.",earlier:"Earlier requests",earlierSub:"Requests made before this page moved to the stores request service. Read only.",
  errors:{not_draft_author:"Only the person who wrote this draft can change or submit it.",receipt_by_issuer_denied:"You issued this stock, so another colleague must confirm its receipt.",
   short_reason_required:"Less arrived than was issued: say what is missing in the note.",not_unit_member:"You are not a member of Reception for stock requests. Ask the stock office.",
   stale_version:"Someone changed this request. It has been reloaded: check it and try again.",invalid_transition:"This request can no longer do that.",cancel_after_picking_denied:"The store has already picked this request."} as Record<string,string>,
  st:["Draft","Awaiting head","Submitted","Approved","Picking","Issued","Part issued","Received","Rejected","Cancelled"]},
 fr:{title:"Demandes de stock",sub:"Demandez des fournitures au magasin et suivez chaque demande.",newRequest:"Nouvelle demande",item:"Article",quantity:"Quantité",unit:"Unité",needed:"Pour le",priority:"Priorité",priorities:["Courante","Urgente","Urgence vitale"],reason:"Motif",
  submit:"Envoyer au magasin",draft:"Enregistrer le brouillon",saved:"Brouillon enregistré. Le magasin ne le voit qu’après votre envoi.",edit:"Modifier le brouillon",back:"Retour aux demandes",choose:"Choisir",code:"Code",state:"État",action:"Action",open:"Ouvrir",none:"Aucune demande de stock",
  number:"Demande",lines:"Articles",requested:"Demandé",issued:"Délivré",received:"Reçu",note:"Note (motif d’annulation ou écart)",
  cancel:"Annuler la demande",again:"Commander à nouveau",print:"Imprimer",receive:"Confirmer la réception",receiveHelp:"Saisissez ce qui est réellement arrivé. S’il manque ou si un article est abîmé, précisez-le dans la note.",
  needNote:"Indiquez le motif dans la note (au moins 5 caractères).",
  need:"Choisissez un article, une quantité entière positive, une date (aujourd’hui ou après) et un motif d’au moins 5 caractères.",refused:"Le magasin a refusé : ",unknown:"Non confirmé. Réessayez : rien n’est enregistré deux fois.",denied:"Non accessible à votre rôle",off:"Les demandes de stock sont désactivées pour cet hôpital. Un administrateur peut les activer dans les réglages de la réception.",failed:"Lecture impossible",loading:"Chargement…",retry:"Réessayer",total:"au total",nothing:"Rien pour l’instant",
  noCatalogue:"Aucun article n’est lisible avec votre rôle : aucune demande n’est possible.",earlier:"Demandes antérieures",earlierSub:"Demandes faites avant le passage de cette page au service des demandes du magasin. Lecture seule.",
  errors:{not_draft_author:"Seule la personne qui a rédigé ce brouillon peut le modifier ou l’envoyer.",receipt_by_issuer_denied:"Vous avez délivré ce stock : un autre collègue doit en confirmer la réception.",
   short_reason_required:"Il est arrivé moins que délivré : précisez ce qui manque dans la note.",not_unit_member:"Vous n’êtes pas membre de l’Accueil pour les demandes de stock. Adressez-vous au magasin.",
   stale_version:"Quelqu’un a modifié cette demande. Elle a été rechargée : vérifiez et réessayez.",invalid_transition:"Cette demande ne permet plus cette action.",cancel_after_picking_denied:"Le magasin a déjà préparé cette demande."} as Record<string,string>,
  st:["Brouillon","Attente du responsable","Envoyée","Approuvée","En préparation","Délivrée","Délivrée en partie","Reçue","Refusée","Annulée"]}
};
const KEYS=["DRAFT","HEAD_APPROVAL","SUBMITTED","APPROVED","PICKED","ISSUED","PART_ISSUED","RECEIVED","REJECTED","CANCELLED"];
/** The request form: one item line, as drawn. `no`/`version` are set when an existing draft is being edited. */
type Form={no?:string;version?:number;item:string;qty:string;needed:string;priority:number;reason:string};

/** known: the reception settings were read; hidden: m01.reception.stockRequestsScreen = HIDDEN; on: shown and this session may open M22-S03.
 *  While the setting is unknown, hidden or the role has no stock page, nothing is fetched and no request action is offered. */
export function StockPage({lang,on,known=true,hidden=false}:{lang:Lang;on:boolean;known?:boolean;hidden?:boolean}){
 const t=W[lang];
 // The request unit is a facility setting (administrators change it in the M22 settings); the default is used only if it cannot be read.
 const unitRead=useRead<{unitCode:string}>(on?BASE+"/reception-unit":null,0,(v):v is {unitCode:string}=>!!v&&typeof (v as {unitCode?:unknown}).unitCode==="string");
 const UNIT=unitRead.state.phase==="ready"?unitRead.state.data.unitCode:UNIT_DEFAULT,unitKnown=unitRead.state.phase!=="loading";
 const list=useRead<Req[]>(on&&unitKnown?BASE+"/requests?scope=mine&unit="+UNIT+"&limit=100":null,60000,isList<Req>);
 const cat=useRead<CatItem[]>(on?BASE+"/request-catalogue?limit=100":null,0,isList<CatItem>);
 const [form,setForm]=useState<null|Form>(null),[open,setOpen]=useState<string|null>(null);
 const [error,setError]=useState(""),[info,setInfo]=useState(""),[busy,setBusy]=useState(false);
 const intents=useRef<Record<string,string>>({});
 const rows=list.state.phase==="ready"?list.state.data:[],stock=cat.state.phase==="ready"?cat.state.data:[];
 const word=(s:string)=>t.st[KEYS.indexOf(s)]??s;
 const tone=(s:string):"ok"|"warn"|"urg"|"info"=>s==="CANCELLED"||s==="REJECTED"?"urg":s==="DRAFT"?"info":s==="ISSUED"||s==="PART_ISSUED"||s==="SUBMITTED"||s==="HEAD_APPROVAL"?"warn":"ok";
 /** Sends one command; the same intent (path + body) keeps its commandId until the service answers, so a retry is a replay. */
 async function send<V>(path:string,body:Record<string,unknown>):Promise<V|null>{
  const intent=path+"|"+JSON.stringify(body),commandId=(intents.current[intent]??=uuidV4());
  setBusy(true);setError("");setInfo("");
  const r=await postJson<V>(BASE+path,{...body,commandId});
  setBusy(false);
  if(r.ok||(r.status>=400&&r.status<500))delete intents.current[intent];
  if(!r.ok){
   setError(t.errors[r.error]??(r.status===403||r.status===404?t.denied:r.status>=400&&r.status<500?t.refused+t.unknown:t.unknown));
   if(r.status===409)await list.read();
   return null;
  }
  await list.read();return r.data??({} as V);
 }
 /** The form's body as the service's line input; null (with the message shown) when something is missing. */
 function body(){
  if(!form)return null;const qty=Number(form.qty),today=new Date().toISOString().slice(0,10);
  if(!form.item||!Number.isInteger(qty)||qty<1||!form.needed||form.needed<today||form.reason.trim().length<5){setError(t.need);return null;}
  return {neededBy:form.needed,priority:PRIO[form.priority],reason:form.reason.trim(),lines:[{stockItemId:form.item,quantity:qty}]};
 }
 /** Save draft: a new DRAFT, or the next version of the draft being edited. */
 async function saveDraft(){
  const b=body();if(!b||!form)return;
  const r=form.no?await send<Detail>("/requests/"+form.no+"/draft",{...b,expectedVersion:form.version}):await send<Detail>("/requests",{...b,unitCode:UNIT,submit:false});
  if(r?.requestNo){markSaved();setForm({...form,no:r.requestNo,version:r.version});setInfo(t.saved);}
 }
 /** Submit: a new request goes in one command; an edited draft is saved, then submitted at its new version. */
 async function submit(){
  const b=body();if(!b||!form)return;
  if(!form.no){if(await send("/requests",{...b,unitCode:UNIT,submit:true})){markSaved();setForm(null);}return;}
  const saved=await send<Detail>("/requests/"+form.no+"/draft",{...b,expectedVersion:form.version});
  if(saved?.requestNo&&await send("/requests/"+form.no+"/submit",{expectedVersion:saved.version})){markSaved();setForm(null);}
 }
 const head=<Head icon={Package} title={t.title} sub={t.sub} acts={form?<button type="button" className="button-secondary" onClick={()=>{setForm(null);setError("");setInfo("");}}><X aria-hidden="true"/><span>{t.back}</span></button>
  :<button type="button" className="button-primary" disabled={!stock.length} title={stock.length?undefined:t.noCatalogue} onClick={()=>{setError("");setInfo("");setForm({item:"",qty:"1",needed:"",priority:0,reason:""});}} data-stock-new><Plus aria-hidden="true"/><span>{t.newRequest}</span></button>}/>;
 if(!on)return <><Head icon={Package} title={t.title} sub={t.sub}/><Card><p className="g" role="status" data-stock-off={!known?"loading":hidden?"hidden":"denied"}>{!known?t.loading:hidden?t.off:t.denied}</p></Card></>;
 const alert=<>{error?<p className="cx-note urg" role="alert">{error}</p>:null}{info?<p className="cx-note ok" role="status">{info}</p>:null}</>;
 if(list.state.phase!=="ready")return <>{head}<Card><Problem text={list.state.phase==="off"&&on&&!unitKnown?t.loading:list.state.phase==="denied"||list.state.phase==="off"?t.denied:list.state.phase==="loading"?t.loading:t.failed} retry={list.state.phase==="failed"?()=>void list.read():undefined} t={t}/></Card></>;
 if(form){const set=(k:keyof Form)=>(v:string|number)=>{setForm({...form,[k]:v});setError("");setInfo("");};
  return <>{head}<UnsavedScope lang={lang}><Card data="stock-form">{form.no?<p className="cx-note"><b>{t.number} {form.no}</b> · {word("DRAFT")}</p>:null}<div className="cx-fields">
   <Field label={t.item}><select className="in" value={form.item} onChange={e=>set("item")(e.target.value)}><option value="">{t.choose}</option>{stock.map(i=><option key={i.stockItemId} value={i.stockItemId}>{i.title??i.sku} ({i.sku}) · {i.available} {i.unit??""}</option>)}</select></Field>
   <Field label={t.quantity}><input className="in" type="number" min={1} step={1} value={form.qty} onChange={e=>set("qty")(e.target.value)}/></Field>
   <Field label={t.needed}><input className="in" type="date" value={form.needed} onChange={e=>set("needed")(e.target.value)}/></Field>
   <Field label={t.priority}><select className="in" value={form.priority} onChange={e=>set("priority")(Number(e.target.value))}>{t.priorities.map((p,k)=><option key={p} value={k}>{p}</option>)}</select></Field>
   <Field label={t.reason} wide><textarea className="in" rows={3} value={form.reason} onChange={e=>set("reason")(e.target.value)}/></Field>
  </div>{alert}<Row end><button type="button" className="button-secondary" disabled={busy} onClick={()=>void saveDraft()} data-stock-draft><Save aria-hidden="true"/><span>{t.draft}</span></button>
   <button type="button" className="button-primary" disabled={busy} onClick={()=>void submit()} data-stock-submit data-reception-run><Send aria-hidden="true"/><span>{t.submit}</span></button></Row></Card></UnsavedScope></>;
 }
 const cols:Col<Req>[]=[{t:t.number,f:i=><><b className="tabular">{i.requestNo}</b><small>{i.lineCount} · {t.lines}</small></>,sort:i=>i.requestNo},
  {t:t.needed,f:i=>i.neededBy||"—",sort:i=>i.neededBy},{t:t.priority,f:i=>t.priorities[PRIO.indexOf(i.priority)]??i.priority},
  {t:t.state,f:i=><Pill tone={tone(i.status)}>{word(i.status)}</Pill>,sort:i=>i.status},
  {t:t.action,f:i=><button type="button" className="button-secondary" onClick={()=>setOpen(i.requestNo)}><Eye aria-hidden="true"/><span>{t.open}</span></button>}];
 return <>{head}{alert}<List rows={rows} cols={cols} rowKey={i=>i.requestNo} lang={lang} empty={t.none} data="stock" sel={open} onSel={setOpen}
   search={i=>i.requestNo+" "+i.neededBy} chips={KEYS.map((k,n)=>[k,t.st[n]] as [string,string])} chipOf={i=>i.status}
   panel={i=><RequestPanel key={i.requestNo+":"+i.version} no={i.requestNo} lang={lang} busy={busy} send={send} word={word} tone={tone} setError={setError}
    onEdit={(d)=>{setError("");setInfo("");setOpen(null);const l=d.lines[0];setForm({no:d.requestNo,version:d.version,item:l?.stockItemId??"",qty:String(l?.quantityRequested??1),needed:d.neededBy,priority:Math.max(0,PRIO.indexOf(d.priority)),reason:d.reason});}}
    onAgain={(d)=>{setError("");setInfo("");setOpen(null);const l=d.lines[0];setForm({item:l?.stockItemId??"",qty:String(l?.quantityRequested??1),needed:"",priority:0,reason:""});}}/>}/>
  <EarlierRequests lang={lang} on={on}/></>;
}

/** Read-only list of the earlier STOCK_REQUEST records on M22/items (the call the page used before), so nothing recorded disappears. */
function EarlierRequests({lang,on}:{lang:Lang;on:boolean}){
 const t=W[lang];
 const {state}=useRead<OldItem[]>(on?OLD:null,0,isList<OldItem>);
 const rows=state.phase==="ready"?state.data.filter(i=>i.recordType==="STOCK_REQUEST"):[];
 if(!rows.length)return null;
 const old:Record<string,[string,string]>={STOCK_REQUESTED:["Submitted","Envoyée"],STOCK_APPROVED:["Approved","Approuvée"],STOCK_FULFILLED:["Issued","Délivrée"],STOCK_CANCELLED:["Cancelled","Annulée"]};
 const cols:Col<OldItem>[]=[{t:t.item,f:i=><><b>{of(i,"title")||of(i,"sku")||"—"}</b><small>{of(i,"sku")}</small></>,sort:i=>of(i,"title")},
  {t:t.quantity,f:i=>[of(i,"quantity"),of(i,"unit")].filter(Boolean).join(" ")||"—"},
  {t:t.state,f:i=><Pill tone="off">{old[i.status]?.[lang==="en"?0:1]??i.status}</Pill>,sort:i=>i.status},
  {t:t.reason,f:i=>of(i,"description")||"—"}];
 return <section aria-labelledby="stock-earlier" data-stock-earlier><h2 id="stock-earlier">{t.earlier}</h2><p className="cx-note">{t.earlierSub}</p>
  <List rows={rows} cols={cols} rowKey={i=>i.id} lang={lang} empty={t.none} data="stock-earlier" search={i=>of(i,"title")+" "+of(i,"sku")+" "+of(i,"description")}/></section>;
}

/** The chosen request: its lines, and the commands the department may run at its state (the service still decides). */
function RequestPanel({no,lang,busy,send,word,tone,setError,onEdit,onAgain}:{no:string;lang:Lang;busy:boolean;send:<V>(path:string,body:Record<string,unknown>)=>Promise<V|null>;
 word:(s:string)=>string;tone:(s:string)=>"ok"|"warn"|"urg"|"info";setError:(s:string)=>void;onEdit:(d:Detail)=>void;onAgain:(d:Detail)=>void}){
 const t=W[lang];
 const {state,read}=useRead<Detail>(BASE+"/requests/"+no,0,isDetail);
 const [got,setGot]=useState<Record<number,string>>({}),[note,setNote]=useState("");
 if(state.phase!=="ready")return <Problem text={state.phase==="denied"?t.denied:state.phase==="loading"?t.loading:t.failed} retry={state.phase==="failed"?()=>void read():undefined} t={t}/>;
 const d=state.data,receiving=d.status==="ISSUED"||d.status==="PART_ISSUED";
 const cancellable=["DRAFT","HEAD_APPROVAL","SUBMITTED","APPROVED"].includes(d.status);
 const qty=(l:Line)=>got[l.lineNo]??String(l.quantityIssued);
 /** Confirm receipt: every line with what arrived (0..issued); less than issued needs the discrepancy note. */
 async function confirm(){
  const lines=d.lines.map(l=>({lineNo:l.lineNo,quantityReceived:Number(qty(l))}));
  if(lines.some((l,k)=>!Number.isInteger(l.quantityReceived)||l.quantityReceived<0||l.quantityReceived>d.lines[k].quantityIssued)){setError(t.errors.invalid_transition);return;}
  const short=lines.some((l,k)=>l.quantityReceived<d.lines[k].quantityIssued);
  if(short&&note.trim().length<5){setError(t.errors.short_reason_required);return;}
  if(await send("/requests/"+no+"/receipt",{lines,shortReason:note.trim()||null,expectedVersion:d.version}))await read();
 }
 async function cancel(){
  if(note.trim().length<5){setError(t.needNote);return;}
  if(await send("/requests/"+no+"/cancel",{reason:note.trim(),expectedVersion:d.version}))await read();
 }
 const sheet=(l:Lang):Sheet=>({title:W[l].title+" "+d.requestNo,file:"stock-request-"+d.requestNo,head:[W[l].item,W[l].code,W[l].requested,W[l].issued,W[l].received,W[l].unit],
  rows:d.lines.map(x=>[x.title??"",x.sku??"",String(x.quantityRequested),String(x.quantityIssued),String(x.quantityReceived),x.unit??""])});
 return <><h2>{d.requestNo}</h2><Pill tone={tone(d.status)}>{word(d.status)}</Pill>
  <Kv rows={[[t.needed,d.neededBy],[t.priority,t.priorities[PRIO.indexOf(d.priority)]??d.priority],[t.reason,d.reason||"—"],...(d.shortReason?[[t.note,d.shortReason] as [string,string]]:[])]}/>
  <table className="list-rows" data-stock-lines><thead><tr><th scope="col">{t.item}</th><th scope="col">{t.requested}</th><th scope="col">{t.issued}</th><th scope="col">{t.received}</th></tr></thead>
   <tbody>{d.lines.map(l=><tr key={l.lineNo}><td><b>{l.title??l.sku}</b><small>{l.sku}</small></td><td className="tabular">{l.quantityRequested} {l.unit??""}</td><td className="tabular">{l.quantityIssued}</td>
    <td className="tabular">{receiving?<input className="in" type="number" min={0} max={l.quantityIssued} step={1} aria-label={t.received+" · "+(l.title??l.sku??"")} value={qty(l)} onChange={e=>{setGot({...got,[l.lineNo]:e.target.value});setError("");}}/>:l.quantityReceived}</td></tr>)}</tbody></table>
  {receiving?<p className="cx-note">{t.receiveHelp}</p>:null}
  {receiving||cancellable?<Field label={t.note} wide><textarea className="in" rows={2} value={note} onChange={e=>{setNote(e.target.value);setError("");}}/></Field>:null}
  <Row>{receiving&&<button type="button" className="button-primary" disabled={busy} onClick={()=>void confirm()} data-stock-receive><CheckCheck aria-hidden="true"/><span>{t.receive}</span></button>}
   {d.status==="DRAFT"&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>onEdit(d)} data-stock-edit><Pencil aria-hidden="true"/><span>{t.edit}</span></button>}
   <button type="button" className="button-secondary" onClick={()=>onAgain(d)}><Redo2 aria-hidden="true"/><span>{t.again}</span></button>
   <SheetButton label={t.print} make={sheet} lang={lang} icon={Printer}/>
   {cancellable&&<button type="button" className="button-secondary" disabled={busy} onClick={()=>void cancel()}><X aria-hidden="true"/><span>{t.cancel}</span></button>}</Row></>;
}

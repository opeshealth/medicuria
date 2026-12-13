"use client";
/**
 * <total-nurse-2> The nurse's "Stock requests" page (M22-S03), as drawn in 3-nurse.html (the shared department layer #ds-root, 13 Dec 2026):
 * list view (h1, "… requests sent to the stock office", New request, the ten status buttons with counts, "Search number, item or reason",
 * the list Request | Items | Needed by | Priority | Status | Open, pages of ten), "New stock request" (Choose items with search and class chips,
 * Request (n) with quantities, Needed by, Priority, Reason, Submit to stock office, Save draft) and one request opened (Back to requests).
 *
 * Wired to the existing operations-core M22 records through the existing allow-listed proxy (/api/operations/proxy/M22/items):
 *  - the list reads STOCK_REQUEST records, the catalogue reads STOCK_ITEM records (the server decides what this role may read);
 *  - Submit creates one STOCK_REQUEST record per requested item (the service holds one item per request), each with its own command id,
 *    kept until the service answers, so a retry after a lost reply never makes a second request;
 *  - Cancel request is the service's CANCEL_REQUEST step (expected version and command id; the service checks the permission).
 * The service has no draft, picking, part-issued, received or rejected state and no needed-by or priority field: Save draft and those status
 * buttons stay in their drawn place, disabled, with the reason for screen readers; needed-by and priority travel in the request's details.
 * Medicines and clinical consumables are refused by the service (StockClassGuard); its refusal is shown in words.
 */
import {NOT_CONNECTED} from "./NurseNotConnected";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {ArrowLeft,FolderOpen,Plus,Save,Send,X} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {uuidV4} from "../../lib/uuid";
import {showDate,facilityToday} from "../../lib/facility-profile";
import {STOCK_CLASSES,m22RefusalMessage} from "../../lib/stores-stock-class";
import {operationsRefusal} from "../../lib/operations/refusals.mjs";
import s from "./nurse-stock.module.css";

type Lang="en"|"fr";
type Item={id:string;recordType:string;status:string;version:number;createdBy?:string;fields:Record<string,string|number>};
type Line={id:string;title:string;sku:string;unit:string;stockClass:string;qty:string};
type Prio="ROUTINE"|"URGENT"|"EMERGENCY";
const API="/api/operations/proxy/";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PAGE=10;
const STATUS=["All","Draft","Submitted","Approved","Picking","Issued","Part issued","Received","Rejected","Cancelled"] as const;
type Status=typeof STATUS[number];
/** The drawn statuses the service has; the others are on and, chosen, say their list is not connected (owner order 14 Dec 2026). */
const FROM_SERVICE:Partial<Record<Status,string>>={Submitted:"STOCK_REQUESTED",Approved:"STOCK_APPROVED",Issued:"STOCK_FULFILLED",Cancelled:"STOCK_CANCELLED"};

export const STOCK_TEXT={
 en:{title:"Stock requests",line:"Requests sent to the stock office",newRequest:"New request",status:"Status",
  st:{All:"All",Draft:"Draft",Submitted:"Submitted",Approved:"Approved",Picking:"Picking",Issued:"Issued","Part issued":"Part issued",Received:"Received",Rejected:"Rejected",Cancelled:"Cancelled"} as Record<Status,string>,
  noState:"Not available yet: the stock office service has no such status.",search:"Search number, item or reason",searchLabel:"Search requests",
  request:"Request",items:"Items",neededBy:"Needed by",priority:"Priority",open:"Open",none:"No stock requests yet. Use New request to ask the stock office for items.",noMatch:"No request matches this filter.",
  pages:"Pages of the list",routine:"Routine",urgent:"Urgent",emergency:"Emergency",
  newTitle:"New stock request",newLine:"Sent to the stock office",back:"Back to requests",choose:"Choose items",searchItems:"Search items",all:"All",
  inStock:"{n} in stock",add:"Add",requestN:"Request ({n})",addFrom:"Add items from the list.",qtyOf:"Quantity of {i}",remove:"Remove {i}",reason:"Reason",
  submit:"Submit to stock office",submitting:"Sending…",draft:"Save draft",draftWhy:"Not available yet: the stock office service keeps no drafts; a request is sent when submitted.",
  eItems:"Add at least one item.",eDate:"Choose a needed-by date from today.",eReason:"Give the reason for this request.",eQty:"Enter a whole number from 1 for every item.",
  sent:"Sent to the stock office: {n} request(s).",partSent:"{n} request(s) sent; the others were not. Press Submit again: nothing is sent twice.",
  lost:"The answer did not arrive. Press Submit again: nothing is sent twice.",
  loading:"Loading stock requests.",catLoading:"Loading the stock list.",failed:"Could not be loaded. Check the connection and try again.",denied:"Your role cannot see stock requests.",
  login:"Your session for the stock office has ended. Sign in again.",retry:"Try again",noCatalogue:"The stock office has no item listed yet.",
  created:"Created",item:"Item",quantity:"Quantity",cancel:"Cancel request",cancelling:"Cancelling…",cancelled:"Request cancelled.",cancelWhy:"Only a submitted request can be cancelled.",
  stale:"Someone else changed this request. The list has been read again.",refused:"Not done: {r}"},
 fr:{title:"Demandes de stock",line:"Demandes envoyées au magasin",newRequest:"Nouvelle demande",status:"État",
  st:{All:"Toutes",Draft:"Brouillon",Submitted:"Soumise",Approved:"Approuvée",Picking:"En préparation",Issued:"Servie","Part issued":"Servie en partie",Received:"Reçue",Rejected:"Refusée",Cancelled:"Annulée"} as Record<Status,string>,
  noState:"Pas encore disponible : le service du magasin n’a pas cet état.",search:"Rechercher un numéro, un article ou un motif",searchLabel:"Rechercher des demandes",
  request:"Demande",items:"Articles",neededBy:"Pour le",priority:"Priorité",open:"Ouvrir",none:"Aucune demande de stock. Utilisez Nouvelle demande pour demander des articles au magasin.",noMatch:"Aucune demande ne correspond à ce filtre.",
  pages:"Pages de la liste",routine:"Routine",urgent:"Urgent",emergency:"Urgence",
  newTitle:"Nouvelle demande de stock",newLine:"Envoyée au magasin",back:"Retour aux demandes",choose:"Choisir les articles",searchItems:"Rechercher des articles",all:"Tous",
  inStock:"{n} en stock",add:"Ajouter",requestN:"Demande ({n})",addFrom:"Ajoutez des articles depuis la liste.",qtyOf:"Quantité de {i}",remove:"Retirer {i}",reason:"Motif",
  submit:"Envoyer au magasin",submitting:"Envoi…",draft:"Enregistrer le brouillon",draftWhy:"Pas encore disponible : le service du magasin ne garde pas de brouillon ; une demande part quand elle est envoyée.",
  eItems:"Ajoutez au moins un article.",eDate:"Choisissez une date à partir d’aujourd’hui.",eReason:"Donnez le motif de cette demande.",eQty:"Saisissez un nombre entier à partir de 1 pour chaque article.",
  sent:"Envoyé au magasin : {n} demande(s).",partSent:"{n} demande(s) envoyée(s) ; les autres non. Appuyez de nouveau sur Envoyer : rien n’est envoyé deux fois.",
  lost:"La réponse n’est pas arrivée. Appuyez de nouveau sur Envoyer : rien n’est envoyé deux fois.",
  loading:"Chargement des demandes de stock.",catLoading:"Chargement de la liste du magasin.",failed:"Chargement impossible. Vérifiez la connexion et réessayez.",denied:"Votre rôle ne peut pas voir les demandes de stock.",
  login:"Votre session du magasin a expiré. Reconnectez-vous.",retry:"Réessayer",noCatalogue:"Le magasin n’a encore aucun article listé.",
  created:"Créée",item:"Article",quantity:"Quantité",cancel:"Annuler la demande",cancelling:"Annulation…",cancelled:"Demande annulée.",cancelWhy:"Seule une demande soumise peut être annulée.",
  stale:"Quelqu’un d’autre a modifié cette demande. La liste a été relue.",refused:"Non fait : {r}"},
} as const;
const fill=(x:string,v:Record<string,string|number>)=>x.replace(/\{(\w+)\}/g,(_,k:string)=>String(v[k]??""));
function csrf(){if(typeof document==="undefined")return "";const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";}
type Answer={status:number;body:unknown};
async function call(path:string,body?:unknown):Promise<Answer>{
 const r=await fetch(API+path,{method:body?"POST":"GET",credentials:"same-origin",cache:"no-store",
  headers:{Accept:"application/json",...(body?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},...(body?{body:JSON.stringify(body)}:{})});
 let v:unknown=null;try{v=await r.json();}catch{v=null;}
 return {status:r.status,body:v};
}
const isItem=(x:unknown):x is Item=>!!x&&typeof x==="object"&&UUID.test(String((x as Item).id))&&typeof (x as Item).recordType==="string"&&typeof (x as Item).status==="string"&&Number.isSafeInteger((x as Item).version)&&!!(x as Item).fields&&typeof (x as Item).fields==="object";
const f=(i:Item,k:string)=>{const v=i.fields[k];return typeof v==="string"||typeof v==="number"?String(v):"";};
/** Needed-by and priority have no field in the service: they open the request's details as "neededBy=…;priority=…;" then the reason. */
const META=/^neededBy=(\d{4}-\d{2}-\d{2});priority=(ROUTINE|URGENT|EMERGENCY);\s*/;
const details=(i:Item)=>{const d=f(i,"description"),m=META.exec(d);return {neededBy:m?.[1]??"",priority:(m?.[2]??"") as Prio|"",reason:m?d.slice(m[0].length):d};};
const reqNo=(i:Item)=>"REQ-"+i.id.slice(0,8).toUpperCase();
const errorWords=(a:Answer,lang:Lang,t:typeof STOCK_TEXT[Lang])=>{
 const code=a.body&&typeof a.body==="object"&&"error" in a.body?String((a.body as {error:unknown}).error):"";
 if(a.status===401)return t.login;if(a.status===403)return t.denied;
 return fill(t.refused,{r:(code&&(m22RefusalMessage(code,lang)??operationsRefusal(code,lang)))||t.failed});
};

export function NurseStockRequests(){
 const [lang]=useShellLanguage();const L:Lang=lang==="fr"?"fr":"en";const t=STOCK_TEXT[L];
 const [view,setView]=useState<{kind:"list"}|{kind:"new"}|{kind:"open";id:string}>({kind:"list"});
 const [reqs,setReqs]=useState<{phase:"loading"|"ready"|"failed"|"denied"|"login";rows:Item[]}>({phase:"loading",rows:[]});
 const [cat,setCat]=useState<{phase:"idle"|"loading"|"ready"|"failed"|"denied"|"login";rows:Item[]}>({phase:"idle",rows:[]});
 const [tab,setTab]=useState<Status>("All"),[q,setQ]=useState(""),[pg,setPg]=useState(1);
 const [note,setNote]=useState<{kind:"ok"|"err";text:string}|null>(null);
 const read=useCallback(async(type:"STOCK_REQUEST"|"STOCK_ITEM")=>{
  try{const a=await call("M22/items?limit=100");
   if(a.status===401)return {phase:"login" as const,rows:[]};if(a.status===403)return {phase:"denied" as const,rows:[]};
   if(a.status!==200||!Array.isArray(a.body))return {phase:"failed" as const,rows:[]};
   return {phase:"ready" as const,rows:(a.body as unknown[]).filter(isItem).filter(i=>i.recordType===type)};
  }catch{return {phase:"failed" as const,rows:[]};}
 },[]);
 const reload=useCallback(async()=>{setReqs(r=>({...r,phase:r.phase==="ready"?"ready":"loading"}));setReqs(await read("STOCK_REQUEST"));},[read]);
 useEffect(()=>{void reload();},[reload]);
 const words=(phase:string)=>phase==="loading"?t.loading:phase==="denied"?t.denied:phase==="login"?t.login:t.failed;

 // ---------------- list
 const rows=reqs.rows;
 const statusOf=(i:Item):Status=>(Object.entries(FROM_SERVICE).find(([,v])=>v===i.status)?.[0] as Status|undefined)??"Submitted";
 const count=(k:Status)=>k==="All"?rows.length:rows.filter(r=>statusOf(r)===k).length;
 const needle=q.trim().toLocaleLowerCase(L);
 const shown=rows.filter(r=>(tab==="All"||statusOf(r)===tab)&&(!needle||[reqNo(r),f(r,"title"),f(r,"sku"),details(r).reason].join(" ").toLocaleLowerCase(L).includes(needle)));
 const pages=Math.max(1,Math.ceil(shown.length/PAGE)),at=Math.min(pg,pages);
 const tone=(k:Status)=>k==="Cancelled"||k==="Rejected"?"d":k==="Submitted"||k==="Picking"?"w":k==="Approved"?"i":k==="Issued"||k==="Received"?"ok":undefined;
 const prioWord=(p:Prio|"")=>p==="EMERGENCY"?t.emergency:p==="URGENT"?t.urgent:p==="ROUTINE"?t.routine:"—";
 const day=(d:string)=>{if(!d)return "—";try{return showDate(d,L);}catch{return d;}};
 const pill=(k:Status)=><span className={s.pill} data-tone={tone(k)}>{t.st[k]}</span>;

 // ---------------- new request
 const [lines,setLines]=useState<Line[]>([]),[cls,setCls]=useState("all"),[iq,setIq]=useState("");
 const [neededBy,setNeededBy]=useState(""),[prio,setPrio]=useState<Prio>("ROUTINE"),[reason,setReason]=useState("");
 const [busy,setBusy]=useState(false),[bad,setBad]=useState("");
 const sentFor=useRef(new Map<string,{key:string;commandId:string;done:boolean}>());
 const openNew=async()=>{setView({kind:"new"});setNote(null);setBad("");setLines([]);setReason("");setPrio("ROUTINE");
  const today=facilityToday();if(today){const d=new Date(today+"T00:00:00Z");d.setUTCDate(d.getUTCDate()+1);setNeededBy(d.toISOString().slice(0,10));}
  sentFor.current.clear();
  if(cat.phase!=="ready"){setCat({phase:"loading",rows:[]});setCat(await read("STOCK_ITEM"));}};
 const classes=useMemo(()=>[...new Set(cat.rows.map(i=>f(i,"stockClass")).filter(Boolean))],[cat.rows]);
 const className=(id:string)=>{const c=STOCK_CLASSES.find(x=>x.id===id);return c?c[L]:id;};
 const ineedle=iq.trim().toLocaleLowerCase(L);
 const catShown=cat.rows.filter(i=>(cls==="all"||f(i,"stockClass")===cls)&&(!ineedle||[f(i,"title"),f(i,"sku")].join(" ").toLocaleLowerCase(L).includes(ineedle)));
 const add=(i:Item)=>setLines(l=>l.some(x=>x.id===i.id)?l:[...l,{id:i.id,title:f(i,"title"),sku:f(i,"sku"),unit:f(i,"unit"),stockClass:f(i,"stockClass"),qty:"1"}]);
 const submit=async()=>{
  if(busy)return;setNote(null);
  const today=facilityToday()??"";
  if(!lines.length){setBad(t.eItems);return;}
  if(lines.some(l=>!/^[1-9]\d{0,6}$/.test(l.qty))){setBad(t.eQty);return;}
  if(!neededBy||(today&&neededBy<today)){setBad(t.eDate);return;}
  if(!reason.trim()){setBad(t.eReason);return;}
  setBad("");setBusy(true);
  let ok=0,failed="";
  for(const l of lines){
   const fields:Record<string,string|number>={title:l.title,quantity:Number(l.qty),description:`neededBy=${neededBy};priority=${prio}; ${reason.trim()}`.slice(0,1000)};
   if(l.sku)fields.sku=l.sku;if(l.unit)fields.unit=l.unit;if(l.stockClass)fields.stockClass=l.stockClass;
   const key=JSON.stringify(fields);
   let s0=sentFor.current.get(l.id);
   if(s0?.done){ok++;continue;}
   if(!s0||s0.key!==key){s0={key,commandId:uuidV4(),done:false};sentFor.current.set(l.id,s0);}
   try{const a=await call("M22/items",{recordType:"STOCK_REQUEST",fields,commandId:s0.commandId});
    if(a.status===200||a.status===201){s0.done=true;ok++;}
    else{if(a.status===400||a.status===422)sentFor.current.delete(l.id);failed=errorWords(a,L,t);break;}
   }catch{failed=t.lost;break;}
  }
  setBusy(false);
  if(!failed){setNote({kind:"ok",text:fill(t.sent,{n:ok})});setView({kind:"list"});setTab("All");void reload();return;}
  setNote({kind:"err",text:ok?fill(t.partSent,{n:ok})+" "+failed:failed});void reload();
 };

 // ---------------- one request
 const cancelAttempt=useRef<{id:string;version:number;commandId:string}|null>(null);
 const [cancelBusy,setCancelBusy]=useState(false);
 const cancel=async(i:Item)=>{
  if(cancelBusy)return;setNote(null);
  if(!cancelAttempt.current||cancelAttempt.current.id!==i.id||cancelAttempt.current.version!==i.version)cancelAttempt.current={id:i.id,version:i.version,commandId:uuidV4()};
  setCancelBusy(true);
  try{const a=await call("M22/items/"+i.id+"/transitions",{action:"CANCEL_REQUEST",expectedVersion:i.version,fields:{},commandId:cancelAttempt.current.commandId});
   if(a.status===200||a.status===201){cancelAttempt.current=null;setNote({kind:"ok",text:t.cancelled});}
   else if(a.status===409||a.status===412){cancelAttempt.current=null;setNote({kind:"err",text:t.stale});}
   else{if(a.status===400||a.status===403||a.status===422)cancelAttempt.current=null;setNote({kind:"err",text:errorWords(a,L,t)});}
  }catch{setNote({kind:"err",text:t.lost});}
  setCancelBusy(false);void reload();
 };

 const msg=note&&<p className={note.kind==="err"?s.alert:s.card} role={note.kind==="err"?"alert":"status"}>{note.text}</p>;
 let body;
 if(view.kind==="new"){
  body=<>
   <div className={s.head}><div><h1 id="sr-title">{t.newTitle}</h1><p>{t.newLine}</p></div>
    <div className={s.actions}><button type="button" className={s.b+" "+s.b} onClick={()=>{setView({kind:"list"});setNote(null);}}><ArrowLeft className={s.i} aria-hidden="true"/><span>{t.back}</span></button></div></div>
   {msg}
   <div className={s.two}>
    <section className={s.card} aria-labelledby="sr-choose"><h2 id="sr-choose">{t.choose}</h2>
     <input className={s.in} type="search" value={iq} onChange={e=>setIq(e.target.value)} placeholder={t.searchItems} aria-label={t.searchItems}/>
     {cat.phase!=="ready"?<p className={s.empty} role="status">{cat.phase==="loading"||cat.phase==="idle"?t.catLoading:words(cat.phase)}</p>:!cat.rows.length?<p className={s.empty} role="status">{t.noCatalogue}</p>:<>
      <div className={s.tabs} role="group" aria-label={t.choose}>{["all",...classes].map(c=><button key={c} type="button" className={s.tab+" "+s.tab} aria-pressed={cls===c} onClick={()=>setCls(c)}>{c==="all"?t.all:className(c)} <b>{c==="all"?cat.rows.length:cat.rows.filter(i=>f(i,"stockClass")===c).length}</b></button>)}</div>
      <div className={s.items}>{catShown.map(i=><div key={i.id} className={s.item}><span><b>{f(i,"title")||"—"}</b><small>{[f(i,"sku"),f(i,"unit"),f(i,"quantity")?fill(t.inStock,{n:f(i,"quantity")}):""].filter(Boolean).join(" · ")}</small></span>
       <button type="button" className={s.b+" "+s.b+" "+s.s} onClick={()=>add(i)} disabled={lines.some(x=>x.id===i.id)}><Plus className={s.i} aria-hidden="true"/><span>{t.add}</span></button></div>)}</div></>}
    </section>
    <section className={s.card} aria-labelledby="sr-request"><h2 id="sr-request">{fill(t.requestN,{n:lines.length})}</h2>
     {!lines.length?<p className={s.empty}>{t.addFrom}</p>:lines.map(l=><div key={l.id} className={s.item}><span><b>{l.title}</b><small>{[l.sku,l.unit].filter(Boolean).join(" · ")}</small></span>
      <input className={s.in+" "+s.qty+" "+s.qty} inputMode="numeric" value={l.qty} aria-label={fill(t.qtyOf,{i:l.title})} onChange={e=>{const v=e.target.value;setLines(x=>x.map(y=>y.id===l.id?{...y,qty:v}:y));}}/>
      <button type="button" className={s.b+" "+s.b+" "+s.s+" "+s.d} aria-label={fill(t.remove,{i:l.title})} onClick={()=>setLines(x=>x.filter(y=>y.id!==l.id))}><X className={s.i} aria-hidden="true"/></button></div>)}
     <label htmlFor="sr-needed">{t.neededBy}</label><input id="sr-needed" className={s.in} type="date" value={neededBy} onChange={e=>setNeededBy(e.target.value)}/>
     <label htmlFor="sr-prio">{t.priority}</label><select id="sr-prio" className={s.in} value={prio} onChange={e=>setPrio(e.target.value as Prio)}>
      <option value="ROUTINE">{t.routine}</option><option value="URGENT">{t.urgent}</option><option value="EMERGENCY">{t.emergency}</option></select>
     <label htmlFor="sr-reason">{t.reason}</label><textarea id="sr-reason" className={s.in} rows={3} maxLength={900} value={reason} onChange={e=>setReason(e.target.value)} aria-invalid={bad===t.eReason||undefined}/>
     {bad&&<p className={s.alert} role="alert">{bad}</p>}
     <div className={s.bar}>
      <button type="button" className={s.b+" "+s.b+" "+s.p} disabled={busy} aria-busy={busy||undefined} onClick={()=>void submit()}><Send className={s.i} aria-hidden="true"/><span>{busy?t.submitting:t.submit}</span></button>
      <button type="button" className={s.b+" "+s.b} aria-describedby="sr-draft-why" onClick={()=>setNote({kind:"err",text:NOT_CONNECTED[L]+" "+t.draftWhy})} data-stock-draft=""><Save className={s.i} aria-hidden="true"/><span>{t.draft}</span></button>
      <span id="sr-draft-why" className={s.sr}>{t.draftWhy}</span>
     </div>
    </section>
   </div>
  </>;
 }else if(view.kind==="open"){
  const i=rows.find(r=>r.id===view.id);
  const d=i?details(i):null;
  body=<>
   <div className={s.head}><div><h1 id="sr-title">{i?reqNo(i):t.title}</h1><p>{t.line}</p></div>
    <div className={s.actions}><button type="button" className={s.b+" "+s.b} onClick={()=>{setView({kind:"list"});setNote(null);}}><ArrowLeft className={s.i} aria-hidden="true"/><span>{t.back}</span></button>
     {i&&<><button type="button" className={s.b+" "+s.b+" "+s.d} disabled={cancelBusy||i.status!=="STOCK_REQUESTED"} aria-describedby={i.status!=="STOCK_REQUESTED"?"sr-cancel-why":undefined} aria-busy={cancelBusy||undefined} onClick={()=>void cancel(i)}><X className={s.i} aria-hidden="true"/><span>{cancelBusy?t.cancelling:t.cancel}</span></button>
      {i.status!=="STOCK_REQUESTED"&&<span id="sr-cancel-why" className={s.sr}>{t.cancelWhy}</span>}</>}</div></div>
   {msg}
   {!i||!d?<p className={s.card+" "+s.empty} role="status">{reqs.phase==="ready"?t.noMatch:words(reqs.phase)}</p>:<section className={s.card} aria-labelledby="sr-title">
    <div className={s.facts}><span><small>{t.status}</small>{pill(statusOf(i))}</span><span><small>{t.neededBy}</small><b>{day(d.neededBy)}</b></span><span><small>{t.priority}</small><b>{prioWord(d.priority)}</b></span></div>
    <div className={s.scroll}><table className={"list-rows "+s.t+" "+s.t}><thead><tr><th scope="col">{t.item}</th><th scope="col">{t.quantity}</th></tr></thead>
     <tbody><tr><td><b>{f(i,"title")||"—"}</b><small>{f(i,"sku")}</small></td><td>{[f(i,"quantity"),f(i,"unit")].filter(Boolean).join(" ")||"—"}</td></tr></tbody></table></div>
    <label>{t.reason}</label><p>{d.reason||"—"}</p>
   </section>}
  </>;
 }else{
  body=<>
   <div className={s.head}><div><h1 id="sr-title">{t.title}</h1><p>{t.line}</p></div>
    <div className={s.actions}><button type="button" className={s.b+" "+s.b+" "+s.p} onClick={()=>void openNew()}><Plus className={s.i} aria-hidden="true"/><span>{t.newRequest}</span></button></div></div>
   {msg}
   <div className={s.tabs} role="group" aria-label={t.status}>{STATUS.map(k=>{const real=k==="All"||!!FROM_SERVICE[k];
    return <button key={k} type="button" className={s.tab+" "+s.tab} aria-pressed={tab===k} aria-describedby={real?undefined:"sr-state-why"} onClick={()=>{setTab(k);setPg(1);}}>{t.st[k]} <b>{real&&reqs.phase==="ready"?count(k):"—"}</b></button>;})}</div>
   <span id="sr-state-why" className={s.sr}>{t.noState}</span>
   <input className={s.in+" "+s.search} type="search" value={q} onChange={e=>{setQ(e.target.value);setPg(1);}} placeholder={t.search} aria-label={t.searchLabel}/>
   <div id="sr-rows">{tab!=="All"&&!FROM_SERVICE[tab]?<div className={s.card+" "+s.empty} role="status" data-stock-state-not-connected="">{NOT_CONNECTED[L]} {t.noState}</div>/* enable-nurse-2 */
    :reqs.phase!=="ready"?<div className={s.card+" "+s.empty} role="status">{words(reqs.phase)}{reqs.phase==="failed"&&<> <button type="button" className={s.b+" "+s.b+" "+s.s} onClick={()=>void reload()}>{t.retry}</button></>}</div>
    :shown.length?<><div className={s.scroll}><table className={"list-rows "+s.t+" "+s.t} aria-labelledby="sr-title"><thead><tr><th scope="col">{t.request}</th><th scope="col">{t.items}</th><th scope="col">{t.neededBy}</th><th scope="col">{t.priority}</th><th scope="col">{t.status}</th><th scope="col"><span className={s.sr}>{t.open}</span></th></tr></thead>
     <tbody>{shown.slice((at-1)*PAGE,at*PAGE).map(r=>{const d=details(r);return <tr key={r.id}>
      <td><b>{reqNo(r)}</b><small>{t.created}</small></td>
      <td>{f(r,"title")||"—"}<small>{[f(r,"quantity"),f(r,"unit")].filter(Boolean).join(" ")}</small></td>
      <td>{day(d.neededBy)}</td><td>{prioWord(d.priority)}</td><td>{pill(statusOf(r))}</td>
      <td><button type="button" className={s.b+" "+s.b+" "+s.s} onClick={()=>{setView({kind:"open",id:r.id});setNote(null);}}><FolderOpen className={s.i} aria-hidden="true"/><span>{t.open}</span></button></td></tr>;})}</tbody></table></div>
     {pages>1&&<nav className={s.bar} aria-label={t.pages}>{Array.from({length:pages},(_,k)=><button key={k} type="button" className={s.b+" "+s.b+" "+s.s+(at===k+1?" "+s.p:"")} aria-current={at===k+1?"page":undefined} onClick={()=>setPg(k+1)}>{k+1}</button>)}</nav>}</>
    :<div className={s.card+" "+s.empty}>{rows.length?t.noMatch:t.none}</div>}</div>
  </>;
 }
 return <main className={s.root} aria-labelledby="sr-title" lang={L} data-nurse-stock="" data-total-nurse-2=""><div className={s.page}>{body}</div></main>;
}
export default NurseStockRequests;

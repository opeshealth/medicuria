"use client";
/**
 * The drawn record pages of the stock office (7-stock-office.html PAGES.Item, Batch, PR, Quote, PO, GRN, Supplier, Count, Loan, Complaint, and
 * the adjustment record the Adjustments list opens). Head with its drawn buttons, count tiles, step line, cards with their drawn fields and
 * tables. Fields that no service gives say "Not connected yet". Each button opens its drawn form.
 * Two records are real: a stores adjustment (approve / reject: POST M22/stores/adjustments/{id}/decision) and a stock count
 * (approve difference / ask for recount: POST integrations/M22/stock-counts/{id}/review), the same calls the stores screen made; the server
 * re-authorises and refuses a decision on one's own record.
 */
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {useCallback,useEffect,useState} from "react";
import {ArrowLeft,Box,CalendarClock,ClipboardList,FilePlus,FileText,MessageSquareWarning,ReceiptText,Replace,Scale,SlidersHorizontal,Store,Truck} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useIntentCall} from "../../lib/operations/use-intent-call";
import {Card,Head,Kpis,Line,Table,cx,drawnCss as css,type Icon,type Lang} from "../drawn-work/DrawnWork";
import {FormButton,PreviewButton,StockFormHost,useStockForm,type FormDef} from "./StockForms";

type T=[string,string];
type Act={form:string;label:T}|{preview:T;cols:T[]}|{href:string;label:T};
type RecordSpec={area:"M21"|"M22";icon:Icon;title:T;back:[string,T];actions:Act[];kpis?:T[];steps?:T[];cards:{title:T;kv?:T[];cols?:T[]}[]};
const NC:T=["Not connected yet","Pas encore relié"];

export const STOCK_RECORDS={
 item:{area:"M22",icon:Box,title:["Item","Article"],back:["/workforce/stores/items",["Items","Articles"]],
  actions:[{form:"edititem",label:["Edit item","Modifier l’article"]},{form:"toggleitem",label:["Deactivate","Désactiver"]},{preview:["Stock card","Fiche de stock"],cols:[["Date","Date"],["Reference","Référence"],["Movement","Mouvement"],["In","Entrée"],["Out","Sortie"],["Balance","Solde"],["Receiver","Reçu par"],["Witness","Témoin"]]},
   {form:"levels",label:["Set store levels","Fixer les niveaux par magasin"]},{form:"opening",label:["Opening balance","Solde d’ouverture"]}],
  kpis:[["On hand","En stock"],["Available to issue","Disponible à servir"],["On order","En commande"],["Value","Valeur"]],
  cards:[{title:["Settings of this item","Réglages de l’article"],kv:[["Minimum / reorder / maximum","Minimum / seuil / maximum"],["Purchase pack","Conditionnement d’achat"],["Cold chain","Chaîne du froid"],["Controlled","Contrôlé"],["Asset","Immobilisation"],["Storage","Stockage"],["Safety stock / lead time","Stock de sécurité / délai"],["Flags","Indicateurs"],["Barcode","Code-barres"]]},
   {title:["Stock position","Situation du stock"],kv:[["On hand","En stock"],["Reserved by picks","Réservé par les préparations"],["Available","Disponible"],["In quarantine or recalled","En quarantaine ou rappelé"],["Expired","Périmé"],["On order","En commande"]]},
   {title:["Batches","Lots"],cols:[["Batch","Lot"],["Store and bin","Magasin et casier"],["Quantity","Quantité"],["Status","Statut"]]},
   {title:["Levels per store","Niveaux par magasin"],cols:[["Store","Magasin"],["On hand","En stock"],["Minimum","Minimum"],["Maximum","Maximum"],["State","État"]]}]},
 batch:{area:"M22",icon:CalendarClock,title:["Batch","Lot"],back:["/workforce/stores/batches-and-expiry",["Batches and expiry","Lots et péremptions"]],
  actions:[{form:"quar",label:["Quarantine","Quarantaine"]},{form:"recall",label:["Recall batch","Rappeler le lot"]},{form:"release",label:["Release","Libérer"]},{form:"newsret",label:["Return to supplier","Retour au fournisseur"]},{form:"newdsp",label:["Send to disposal","Envoyer à la destruction"]}],
  cards:[{title:["Batch","Lot"],kv:[["Item","Article"],["Expiry","Péremption"],["Quantity","Quantité"],["Cost per unit","Coût unitaire"],["Value","Valeur"],["Status","Statut"],["Reason held","Motif du blocage"],["Donor or programme","Donateur ou programme"]]},
   {title:["Where this batch went","Où ce lot est allé"],cols:[["Date","Date"],["Movement","Mouvement"],["Quantity","Quantité"],["Reference and person","Référence et personne"]]}]},
 "purchase-requisition":{area:"M21",icon:FilePlus,title:["Purchase requisition","Demande d’achat"],back:["/workforce/procurement/purchase-requisitions",["Purchase requisitions","Demandes d’achat"]],
  actions:[{form:"prno",label:["Reject","Rejeter"]},{href:"/workforce/stores/records/quotation",label:["Quotations","Devis"]},{preview:["Print","Imprimer"],cols:[["Item","Article"],["Packs","Conditionnements"],["Pack price","Prix du conditionnement"],["Total","Total"]]},{form:"prok",label:["Approve","Approuver"]}],
  cards:[{title:["Lines","Lignes"],cols:[["Item","Article"],["Packs","Conditionnements"],["Pack price","Prix du conditionnement"],["Total","Total"]]},{title:["Budget","Budget"],kv:[["Budget left","Budget restant"]]},
   {title:["Record","Dossier"],kv:[["Approved by","Approuvé par"],["Note","Note"],["Purchase order","Bon de commande"]]}]},
 quotation:{area:"M21",icon:Scale,title:["Comparison","Comparaison"],back:["/workforce/procurement/quotations",["Quotations","Devis"]],
  actions:[{preview:["Request for quotation","Demande de devis"],cols:[["Item","Article"],["Packs","Conditionnements"]]},{form:"choose",label:["Choose","Choisir"]},{form:"addq",label:["Add quotation","Ajouter un devis"]}],
  cards:[{title:["Comparison","Comparaison"],cols:[["Supplier","Fournisseur"],["Total","Total"],["Delivery","Livraison"],["On time record","Ponctualité"]]},{title:["Order","Commande"],kv:[["Purchase order","Bon de commande"],["Reason for choice","Motif du choix"]]}]},
 "purchase-order":{area:"M21",icon:ReceiptText,title:["Purchase order","Bon de commande"],back:["/workforce/procurement/purchase-orders",["Purchase orders","Bons de commande"]],
  actions:[{form:"pono",label:["Reject","Rejeter"]},{form:"posend",label:["Mark as sent to supplier","Marquer comme envoyé au fournisseur"]},{form:"receive",label:["Receive goods","Recevoir la marchandise"]},{form:"pocancel",label:["Cancel order","Annuler la commande"]},
   {preview:["Purchase order","Bon de commande"],cols:[["Item","Article"],["Ordered","Commandé"],["Pack price","Prix du conditionnement"],["Total","Total"]]},{form:"pook",label:["Approve order","Approuver la commande"]}],
  cards:[{title:["Lines","Lignes"],cols:[["Item","Article"],["Ordered","Commandé"],["Received","Reçu"],["Pack price","Prix du conditionnement"],["Total","Total"]]},
   {title:["Documents","Documents"],kv:[["Made by","Établi par"],["Approved by","Approuvé par"],["Payment terms","Conditions de paiement"],["Tax included in prices","Taxe incluse dans les prix"],["Route","Voie"],["Goods received notes","Bons de réception"],["Supplier invoices","Factures fournisseur"]]}]},
 "goods-received":{area:"M22",icon:Truck,title:["Goods received note","Bon de réception"],back:["/workforce/stores/receiving-queue",["Receiving queue","File de réception"]],
  actions:[{form:"grnno",label:["Inspection failed","Inspection échouée"]},{preview:["Goods received note","Bon de réception"],cols:[["Item","Article"],["Accepted","Accepté"],["Rejected","Refusé"],["Batch and expiry","Lot et péremption"],["Value","Valeur"]]},{form:"grnok",label:["Inspection passed","Inspection réussie"]}],
  cards:[{title:["Lines","Lignes"],cols:[["Item","Article"],["Accepted","Accepté"],["Rejected","Refusé"],["Batch and expiry","Lot et péremption"],["Value","Valeur"]]},
   {title:["Record","Dossier"],kv:[["Received by","Reçu par"],["Inspected by","Inspecté par"],["Delivered by","Livré par"],["Cold items on arrival","Produits froids à l’arrivée"],["Short-dated reason","Motif courte péremption"],["Pharmacist","Pharmacien"],["Note","Note"]]}]},
 supplier:{area:"M21",icon:Store,title:["Supplier","Fournisseur"],back:["/workforce/procurement/suppliers",["Suppliers","Fournisseurs"]],
  actions:[{form:"supno",label:["Refuse change","Refuser le changement"]},{form:"supst",label:["Request suspension","Demander la suspension"]},{form:"supedit",label:["Edit details","Modifier les coordonnées"]},{form:"supdoc",label:["Add or renew document","Ajouter ou renouveler un document"]},
   {form:"rcenter",label:["Enter statement total","Saisir le total du relevé"]},{preview:["Statement","Relevé"],cols:[["Date","Date"],["Document","Document"],["Debit","Débit"],["Credit","Crédit"],["Balance","Solde"]]},{form:"supapp",label:["Approve supplier","Approuver le fournisseur"]}],
  steps:[["Registered","Enregistré"],["Approved","Approuvé"],["Active","Actif"]],
  cards:[{title:["Contacts and registration","Contacts et enregistrement"],kv:[["Status","Statut"],["Contact person","Personne à contacter"],["Telephone","Téléphone"],["Email","Courriel"],["Address","Adresse"],["Tax number (NIU)","Numéro fiscal (NIU)"],["Registered by","Enregistré par"],["Approved by","Approuvé par"]]},
   {title:["Documents","Documents"],cols:[["Document","Document"],["Valid until","Valable jusqu’au"],["State","État"]]},{title:["Performance","Performance"],kv:[["Delivered on time, %","Livré à temps, %"],["Accepted at inspection, %","Accepté à l’inspection, %"]]},
   {title:["Orders","Commandes"],cols:[["Order","Commande"],["Value","Valeur"],["Status","Statut"]]}]},
 "stock-count":{area:"M22",icon:ClipboardList,title:["Stock count","Inventaire"],back:["/workforce/stores/stock-counts",["Stock counts","Inventaires"]],
  actions:[{form:"docount",label:["Enter counted quantities","Saisir les quantités comptées"]},{form:"recount",label:["Ask for recount","Demander un recomptage"]},{preview:["Count sheet","Feuille d’inventaire"],cols:[["Item","Article"],["Batch and bin","Lot et casier"],["Counted","Compté"]]},
   {preview:["Variance report","Rapport des écarts"],cols:[["Item","Article"],["System","Système"],["Counted","Compté"],["Difference","Écart"]]},{form:"countok",label:["Approve difference","Approuver l’écart"]}],
  kpis:[["Lines counted","Lignes comptées"],["Lines that differ","Lignes en écart"],["Value of difference","Valeur de l’écart"]],
  cards:[{title:["Lines","Lignes"],cols:[["Item","Article"],["Batch and bin","Lot et casier"],["System","Système"],["Counted","Compté"],["Difference","Écart"],["Explanation","Explication"]]}]},
 adjustment:{area:"M22",icon:SlidersHorizontal,title:["Adjustment","Ajustement"],back:["/workforce/stores/adjustments",["Adjustments","Ajustements"]],
  actions:[{form:"adjno",label:["Reject","Rejeter"]},{form:"adjclose",label:["Close enquiry","Clore l’enquête"]},{form:"adjok",label:["Approve","Approuver"]}],
  cards:[{title:["Adjustment","Ajustement"],kv:[["Batch","Lot"],["Bin","Casier"],["Quantity","Quantité"],["Reason","Motif"],["Status","Statut"],["Asked by","Demandé par"],["When","Quand"]]}]},
 loan:{area:"M22",icon:Replace,title:["Loan or consignment","Prêt ou dépôt"],back:["/workforce/stores/loans-and-consignment",["Loans and consignment","Prêts et dépôts"]],
  actions:[{form:"loanback",label:["Record return","Enregistrer le retour"]},{form:"loanok",label:["Approve","Approuver"]}],steps:[["Recorded","Enregistré"],["Approved","Approuvé"],["Returned or settled","Rendu ou réglé"]],
  cards:[{title:["Details","Détails"],kv:[["Type","Type"],["Partner","Partenaire"],["Item","Article"],["Quantity","Quantité"],["Due","Échéance"],["Recorded by","Enregistré par"],["Approved by","Approuvé par"]]}]},
 complaint:{area:"M22",icon:MessageSquareWarning,title:["Quality complaint","Réclamation qualité"],back:["/workforce/stores/quality-complaints",["Quality complaints","Réclamations qualité"]],
  actions:[{form:"cmprep",label:["Record report to authority","Enregistrer le signalement à l’autorité"]},{form:"cmpclose",label:["Close with decision","Clore avec décision"]}],steps:[["Batch held","Lot bloqué"],["Reported","Signalé"],["Decided","Décidé"]],
  cards:[{title:["Details","Détails"],kv:[["Item","Article"],["Batch","Lot"],["Supplier","Fournisseur"],["Seen","Constaté"],["Reported by","Signalé par"],["Authority","Autorité"],["Decision","Décision"]]}]},
} satisfies Record<string,RecordSpec>;
export type StockRecordKind=keyof typeof STOCK_RECORDS;
export const isStockRecordKind=(v:string):v is StockRecordKind=>Object.hasOwn(STOCK_RECORDS,v);
export const recordHref=(kind:StockRecordKind,id?:string)=>"/workforce/stores/records/"+kind+(id?"?id="+encodeURIComponent(id):"");

// ---------- the real reads and decisions (same calls as the stores screen) ----------
type Row=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
function csrf(){if(typeof document==="undefined")return "";const p=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));return p?decodeURIComponent(p.split("=").slice(1).join("=")):"";}
async function rawCall<R>(path:string,init?:{method?:"POST";body?:unknown}):Promise<R>{
 const res=await fetch("/api/operations/proxy/"+path,{method:init?.method||"GET",credentials:"same-origin",cache:"no-store",
  headers:{Accept:"application/json",...(init?{"Content-Type":"application/json","x-synq-ops-csrf":csrf()}:{})},...(init?{body:JSON.stringify(init.body)}:{})});
 let v:unknown=null;try{v=await res.json();}catch{v=null;}
 if(!res.ok)throw Object.assign(new Error(v&&typeof v==="object"&&"error" in v?String((v as {error:unknown}).error):"operations_unavailable"),{status:res.status});
 return v as R;
}
const REAL:Partial<Record<StockRecordKind,{list:string;key:string;kv:(r:Row)=>string[]}>>={
 adjustment:{list:"M22/stores/adjustments?limit=50",key:"adjustmentId",kv:r=>[str(r.lot),str(r.bin),(str(r.direction)==="DECREASE"?"−":"+")+str(r.quantity),str(r.reasonCode),str(r.state),str(r.requestedBy),str(r.requestedAt)]},
 "stock-count":{list:"M22/stores/stock-counts?limit=50",key:"countId",kv:()=>[]},
};
const refusal=(e:unknown):T=>{const m=e instanceof Error?e.message:"";const s=(e as {status?:number})?.status;
 return s===403?["You may not decide this record (your own record, or not your role).","Vous ne pouvez pas décider ce dossier (votre propre dossier, ou pas votre rôle)."]
  :[`The stores service refused: ${m||"unavailable"}. Nothing changed.`,`Le service du magasin a refusé : ${m||"indisponible"}. Rien n’a changé.`];};

function useLang():Lang{const [raw]=useShellLanguage();return raw==="fr"?"fr":"en";}
export function StockRecordPage({kind}:{kind:StockRecordKind}){const lang=useLang();return <StockFormHost lang={lang}><RecordBody kind={kind} lang={lang}/></StockFormHost>;}

function RecordBody({kind,lang}:{kind:StockRecordKind;lang:Lang}){
 const spec:RecordSpec=STOCK_RECORDS[kind];const i=lang==="fr"?1:0;const id=useSearchParams().get("id")??"";
 const real=REAL[kind];const call=useIntentCall(rawCall);const {open}=useStockForm();
 const [row,setRow]=useState<Row|null|undefined>(undefined);
 const load=useCallback(()=>{if(!real||!id)return;call<Row[]>(real.list).then(rs=>setRow(Array.isArray(rs)?rs.find(r=>str(r[real.key])===id)??null:null),()=>setRow(null));},[real,id,call]);
 useEffect(load,[load]);
 const decide=(path:string,accept:boolean):Partial<FormDef>=>({submit:async()=>{try{await call(path,{method:"POST",body:{accept}});load();return null;}catch(e){return refusal(e);}}});
 const realExtra:Record<string,Partial<FormDef>>=real&&id?kind==="adjustment"?{adjok:decide("M22/stores/adjustments/"+id+"/decision",true),adjno:decide("M22/stores/adjustments/"+id+"/decision",false)}
  :{countok:decide("integrations/M22/stock-counts/"+id+"/review",true),recount:decide("integrations/M22/stock-counts/"+id+"/review",false)}:{};
 const values=real&&row?real.kv(row):[];
 const title=spec.title[i]+(id?" "+id.slice(0,8).toUpperCase():"");
 const acts=spec.actions.map((a,n)=>{const primary=n===spec.actions.length-1;
  if("form" in a)return realExtra[a.form]?<button key={a.form} type="button" data-stock-action={a.form} data-real="" className={cx(primary?"button-primary":"button-secondary",css.btn)} onClick={()=>open(a.form,realExtra[a.form])}><span>{a.label[i]}</span></button>
   :<FormButton key={a.form} action={a.form} label={a.label[i]} primary={primary}/>;
  if("preview" in a)return <PreviewButton key={"p"+n} lang={lang} label={a.preview[i]} title={a.preview[i]+(id?" "+id.slice(0,8).toUpperCase():"")} cols={a.cols.map(c=>c[i])} icon={FileText}/>;
  return <Link key={"l"+n} className={cx(primary?"button-primary":"button-secondary",css.btn)} href={a.href}><span>{a.label[i]}</span></Link>;});
 return <div className={css.page} data-stock-record={kind}>
  <p className={css.line}><Link className={css.link} href={spec.back[0]}><ArrowLeft aria-hidden="true"/>{spec.back[1][i]}</Link></p>
  <Head variant="stock" icon={spec.icon} title={title} sub={real&&id?(row===null?(lang==="fr"?"Ce dossier n’a pas pu être lu.":"This record could not be read."):undefined):NC[i]} actions={<>{acts}</>}/>
  {spec.kpis&&<Kpis label={title} items={spec.kpis.map(k=>({key:k[0],icon:spec.icon,label:k[i],value:"—"}))}/>}
  {spec.steps&&<ol className={css.chips} aria-label={lang==="fr"?"Étapes":"Steps"}>{spec.steps.map(s=><li key={s[0]} className={css.chip}>{s[i]}</li>)}</ol>}
  {spec.cards.map((c,n)=><Card key={c.title[0]} id={"rec-card-"+n} title={c.title[i]}>
   {c.kv&&<dl className={css.kv}>{c.kv.map((k,m)=><div key={k[0]}><dt>{k[i]}</dt><dd>{values[m]||NC[i]}</dd></div>)}</dl>}
   {c.cols&&<><Table caption={c.title[i]} cols={c.cols.map(x=>x[i])} rows={[]}/><Line>{NC[i]+(lang==="fr"?" : aucune ligne à afficher.":": no rows to show.")}</Line></>}
  </Card>)}
 </div>;
}

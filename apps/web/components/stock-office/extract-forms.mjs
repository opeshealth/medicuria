// Reads every form the drawing 7-stock-office.html opens (its openForm calls: title, intro, fields, button) and writes
// components/stock-office/stock-forms-generated.ts. The drawing script runs in a sandbox with a stub page; every page is drawn
// for every drawn role and every worded button is pressed once, so each form is captured with the fields the drawing really shows.
// Sample rows and sample values are NOT copied: a list whose choices are the drawing's sample records (items, batches, people,
// stores, suppliers, departments, categories) becomes a named source that the screen fills from the service, or shows
// "Not connected". A record number in a title becomes {ref}; the drawing's currency code becomes {currency}.
// Run: node components/stock-office/extract-forms.mjs
import {readFileSync,writeFileSync} from "node:fs";
import vm from "node:vm";
import {fileURLToPath} from "node:url";
const here=fileURLToPath(new URL(".",import.meta.url));
const html=readFileSync(new URL("../../../../docs/drawings/7-stock-office.html",import.meta.url),"utf8");
const lines=html.split("\n");
const start=lines.findIndex(l=>l.startsWith("<script>")&&lines.indexOf(l)>400)+1;
const end=lines.findIndex((l,i)=>i>start&&l.startsWith("<script data-addon"));
const code=lines.slice(start,end).join("\n").replace(/<\/script>[\s\S]*$/,"");
const dictSrc=html.slice(html.indexOf("const DICT=",html.indexOf('id="mc-fr"'))+11);
const DICT=JSON.parse(dictSrc.slice(0,dictSrc.indexOf("}, OWN")+1));

const el=()=>new Proxy(function(){},{get:(t,k)=>k===Symbol.toPrimitive?()=>"":k==="dataset"||k==="style"?{}:
 k==="classList"?{toggle(){},add(){},remove(){},contains(){return false}}:["innerHTML","value","textContent"].includes(k)?"":
 k==="firstElementChild"?null:k==="querySelectorAll"?()=>[]:el(),set:()=>true,apply:()=>el()});
const ctx={console:{log(){},warn(){},error(){}},setTimeout:()=>0,clearTimeout(){},addEventListener(){},scrollTo(){},scrollY:0,print(){},
 matchMedia:()=>({matches:false,addEventListener(){}}),localStorage:{getItem:()=>null,setItem(){}},location:{hash:"",search:""},
 history:{replaceState(){},pushState(){}},navigator:{},innerWidth:1400};
ctx.document=new Proxy({},{get:(t,k)=>k==="querySelector"?()=>null:k==="querySelectorAll"?()=>[]:el()});
ctx.window=ctx;vm.createContext(ctx);
vm.runInContext(code+`\n;globalThis.__G={ACTS,PAGES,ROLES,setRole(r){ROLE=r},setKey(k){KEY=k},
 sample(){return {items:ITEMS.map(i=>[i[0],i[1]]),depts:DEPTS,stores:STORES.map(s=>s.n),bins:STORES.flatMap(s=>s.bins),cats:Object.keys(CATS),
  people:[...Object.values(DEPTUSER),...Object.values(ROLES).map(r=>r.user),...(typeof PHARM!=="undefined"?PHARM:[])]}}};`,ctx);
const G=ctx.__G;const forms=[];let cur=null;
ctx.__rec=f=>forms.push({...f,act:cur.a,k:cur.k,page:cur.page});
vm.runInContext("openForm=f=>{__rec(f)};go=()=>{};toast=()=>{};draw=()=>{};",ctx);
const seen=new Set(),gos=new Set(),keys=new Set();
/** Collects the form keys and page links of the buttons in a drawing. */
const press=(h,page)=>{for(const m of h.matchAll(/<button[^>]*>/g)){const k=(/data-k="([^"]*)"/.exec(m[0])||[])[1];if(k)keys.add(k);
  const g=/data-go="([^"]*)"/.exec(m[0]);if(g&&k)gos.add(g[1]+"\u0000"+k);
  const a=/data-a="([^"]*)"/.exec(m[0]);if(!a)continue;
  const sk=a[1]+"|"+page;if(seen.has(sk))continue;seen.add(sk);cur={a:a[1],k,page};try{G.ACTS[a[1]]?.(k)}catch{/* a step the stub page cannot run */}}};
for(const role of Object.keys(G.ROLES)){G.setRole(role);G.setKey(null);
 for(const page of Object.keys(G.PAGES)){try{press(String(G.PAGES[page]()),page)}catch{/* page needs a record */}}}
// Record pages (Supplier, Count, Quote...) drawn for each record a list opens.
for(const role of Object.keys(G.ROLES)){G.setRole(role);
 for(const gk of gos){const [page,k]=gk.split("\u0000");if(!G.PAGES[page])continue;G.setKey(k);try{press(String(G.PAGES[page]()),page)}catch{/* skip */}}}
for(const a of Object.keys(G.ACTS)){if([...seen].some(s=>s.startsWith(a+"|")))continue;for(const k of [undefined,...keys]){const n=forms.length;cur={a,k,page:""};try{G.ACTS[a](k)}catch{/* needs a record */}if(forms.length>n)break;}}

// Where each form lives on the built pages (drawing page name or, for record actions, the record's list page).
const PAGE_OF={docount:"stock-counts",dspdone:"disposal",choose:"quotations",supsus:"suppliers",match:"invoice-matching",newinv:"invoice-matching",urgissue:"issue-notes",quar:"batches-and-expiry",balchk:"batches-and-expiry",prok:"purchase-requisitions",prno:"purchase-requisitions",newpr:"purchase-requisitions",
 addq:"quotations",pook:"purchase-orders",pono:"purchase-orders",pocancel:"purchase-orders",grnno:"receiving-queue",receive:"receiving-queue",credit:"supplier-returns",
 adjclose:"adjustments",adjok:"adjustments",adjno:"adjustments",newadj:"adjustments",newdsp:"disposal",dspok:"disposal",regular:"issue-notes",ctext:"contracts",ctend:"contracts",
 kitline:"kits",keeper:"stores-and-bins",psign:"period-close",pclose:"period-close",supedit:"suppliers",supdoc:"suppliers",supapp:"suppliers",supok:"suppliers",supno:"suppliers",
 supsus:"suppliers",newsup:"suppliers",loanok:"loans-and-consignment",cmprep:"quality-complaints",cmpclose:"quality-complaints",addcat:"settings",addsub:"settings",addstore:"stores-and-bins",
 addbin:"stores-and-bins",edititem:"items",rules:"settings",newcount:"stock-counts",inspret:"returns",newret:"returns",accept:"transfers",newtr:"transfers"};
// Steps the department request flow (components/stock-requests, stores request queue) already records: not drawn again here.
const BUILT_ELSEWHERE=new Set(["addline","addkit","send","pick","cancelreq","reject","scan","issue","confirm","dhok","dhno","appr"]);
const slug=s=>s.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const S=G.sample();
const sets={items:new Set(S.items.flatMap(x=>x)),departments:new Set(S.depts),stores:new Set(S.stores),bins:new Set(S.bins),categories:new Set(S.cats),staff:new Set(S.people)};
const CUR=/\bFCFA\b/g;
const OVERRIDE_FR={"Urgent or after-hours issue":"Sortie urgente ou hors heures","New loan or consignment":"Nouveau prêt ou dépôt","Report a suspect product":"Signaler un produit suspect",
 "Count the cupboard":"Compter l’armoire","Set par level":"Fixer le niveau de l’armoire","Add bin":"Ajouter un casier","New kit":"Nouveau kit","Register supplier":"Enregistrer un fournisseur",
 "Add supplier category":"Ajouter une catégorie de fournisseurs","Enter statement total":"Saisir le total du relevé","Enter account balance":"Saisir le solde du compte","Add subcategory":"Ajouter une sous-catégorie",
 "Add store":"Ajouter un magasin","New disposal":"Nouvelle destruction","New purchase requisition":"Nouvelle demande d’achat","Supplier invoice: choose the order":"Facture fournisseur : choisir la commande",
 "Add quotation":"Ajouter un devis","Add or renew document":"Ajouter ou renouveler un document","Return stock":"Retourner du stock","Set budget":"Fixer le budget","Change rules":"Modifier les règles",
 "Reason for difference":"Motif de l’écart","Close month":"Clôturer le mois","Sign the close":"Signer la clôture","Close enquiry":"Clôturer l’enquête","Credit note":"Avoir","Inspection failed":"Inspection non conforme",
 "Quarantine batch":"Mettre le lot en quarantaine","Controlled balance check":"Contrôle du solde des stupéfiants","Start a recall":"Lancer un rappel","Record temperature":"Relever la température",
 "Return to supplier":"Retour au fournisseur","New contract":"Nouveau contrat","Receive donation":"Recevoir un don","Plan a count":"Planifier un inventaire","New adjustment":"Nouvel ajustement",
 "Add category":"Ajouter une catégorie","New transfer":"Nouveau transfert","New item":"Nouvel article","Record inspection":"Noter une inspection",
 "Approve {ref}":"Approuver {ref}","Reject {ref}":"Rejeter {ref}","Cancel {ref}":"Annuler {ref}","Edit {ref}":"Modifier {ref}","Accept {ref}":"Accepter {ref}","Inspect {ref}":"Inspecter {ref}",
 "Receive goods: {ref}":"Réception : {ref}","Match {ref}":"Rapprocher {ref}","Prepare {ref}":"Préparer {ref}","Sign off {ref}":"Viser {ref}","Regularise {ref}":"Régulariser {ref}","Extend {ref}":"Prolonger {ref}",
 "End {ref}":"Mettre fin à {ref}","Kit line: {ref}":"Ligne du kit : {ref}","Keeper of {ref}":"Responsable de {ref}","Confirm change: {ref}":"Confirmer la modification : {ref}","Refuse change: {ref}":"Refuser la modification : {ref}",
 "Report to the authority: {ref}":"Déclarer à l’autorité : {ref}","Close {ref}":"Clôturer {ref}","Suspend {ref}":"Suspendre {ref}","Reinstate {ref}":"Rétablir {ref}","Choose {ref}":"Choisir {ref}","Count {ref}":"Compter {ref}",
 "Save":"Enregistrer","Reason":"Motif","Note (optional)":"Note (facultatif)","Note":"Note","Figure":"Chiffre","I have checked the figures":"J’ai vérifié les chiffres","Batch":"Lot","Item":"Article","Quantity":"Quantité",
 "Department":"Service","Store":"Magasin","Supplier":"Fournisseur","Category":"Catégorie","Type":"Type","From":"Du","To":"Au","Par level":"Niveau de l’armoire","Quantity in the cupboard now":"Quantité dans l’armoire maintenant"};
const EXTRA=JSON.parse(readFileSync(new URL("./stock-forms-fr.json",import.meta.url),"utf8"));
const fr=s=>{if(!s)return "";const c=s.replace(CUR,"{currency}");if(EXTRA[c])return EXTRA[c];if(OVERRIDE_FR[s])return OVERRIDE_FR[s];if(DICT[s])return DICT[s];const h=s.replace(/\d+/g,"#");return DICT[h]??null;};
// French the drawing gives for a field on one form only (the same English word reads differently elsewhere): "<form>/<field>".
const FIELD_FR={"urgissue/dept":"Département","newct/from":"De","wpar/q":"Niveau de dotation"};
// The line under a pop-up's title. The French is written here: the drawing's dictionary does not hold these sentences.
const INTRO_FR={"The stores manager regularises it afterwards. Controlled medicines need a normal request.":"Le responsable des magasins régularise ensuite. Les stupéfiants exigent une demande normale.",
 "A person other than the sender accepts it.":"Une autre personne que l’expéditeur l’accepte.",
 "Count the locked cupboard with a pharmacist.":"Comptez l’armoire fermée à clé avec un pharmacien.",
 "Count in stock units. Rejected quantity is not taken into stock.":"Comptez en unités de stock. La quantité rejetée n’entre pas en stock.",
 "Donated goods wait in quarantine until another person releases them.":"Les dons attendent en quarantaine jusqu’à ce qu’une autre personne les libère.",
 "The stock figure changes only through a count or an adjustment.":"Le chiffre du stock ne change que par un inventaire ou un ajustement.",
 "Another person approves before stock moves.":"Une autre personne approuve avant tout mouvement de stock.",
 "Every location of this batch is held at once. Departments that received it are asked to account for it.":"Tous les emplacements de ce lot sont bloqués immédiatement. Les services qui l’ont reçu doivent en rendre compte.",
 "Count what is on the shelf. Do not copy from any screen.":"Comptez ce qui est en rayon. Ne recopiez aucun écran.",
 "Quantity 0 removes the item.":"La quantité 0 retire l’article."};
const missingFr=new Set();
const tr=s=>{const f=fr(s);if(f==null){missingFr.add(s);return s;}return f;};
// Only the drawing's general sentences are kept: a sentence that carries a sample record, quantity, amount or its outcome is dropped.
const introOf=t=>String(t||"").split(/(?<=\.)\s+/).filter(x=>x.endsWith(".")&&!/[1-9]/.test(x)&&!/^(Within|Outside) tolerance/.test(x)).join(" ");
const byPage={};
for(const f of forms){
 if(BUILT_ELSEWHERE.has(f.act))continue;
 const DETAIL={batch:"batches-and-expiry",bin:"stores-and-bins",supplier:"suppliers",count:"stock-counts",quote:"quotations",pr:"purchase-requisitions",po:"purchase-orders",grn:"receiving-queue","my-work":""};
 const sp=slug(f.page||"");const page=PAGE_OF[f.act]??(sp in DETAIL?DETAIL[sp]:sp);if(!page||page==="request")continue;
 const ref=f.k&&String(f.title).includes(f.k)?f.k:null;
 let title=String(f.title);
 // A record title (a key the button carried, or the record's own name) becomes {ref}.
 if(ref)title=title.replace(ref,"{ref}");
 else{const m=/^(Recall batch|Approve|Reject|Cancel|Edit|Accept|Inspect|Match|Sign off|Regularise|Extend|End|Keeper of|Confirm change:|Refuse change:|Report to the authority:|Close|Suspend|Reinstate|Choose|Count|Kit line:|Receive goods:) (?!enquiry|month|the)(.+)$/.exec(title);
  if(m&&!["Approve","Reject"].includes(title))title=m[1]+" {ref}";}
 if(/^Prepare /.test(title))title="Prepare {ref}";
 const id=f.act+(title.includes("{ref}")?"":"")+"";
 const list=(byPage[page]??=[]);
 if(list.some(x=>x.id===id&&x.en===title))continue;
 const fields=(f.fields||[]).map(x=>{const [k,label,type="text",opt]=x;const en=String(label).replace(CUR,"{currency}");
  const out={k,en,fr:FIELD_FR[f.act+"/"+k]??tr(String(label)).replace(CUR,"{currency}"),type:type==="num"?"number":["text","number","date","area","select","check","note"].includes(type)?type:"text"};
  if(type==="select"&&Array.isArray(opt)){
   const vals=opt.map(o=>Array.isArray(o)?o[0]:o);
   const src=opt.some(o=>Array.isArray(o))?(/lot|^b\d|batch/i.test(k)?"batches":/po/.test(k)?"orders":/cs/.test(k)?"categories":"items")
    :vals.every(v=>sets.staff.has(v))?"staff":vals.every(v=>sets.departments.has(v))?"departments":vals.every(v=>sets.stores.has(v))?"stores":
     vals.every(v=>sets.bins.has(v))?"bins":vals.filter(v=>v!=="All categories").every(v=>sets.categories.has(v))?"categories":vals.includes("Cold room")?"stores":/sup$/.test(k)?"suppliers":/scat/.test(k)?"supplier-categories":/^kit$/.test(k)?"kits":null;
   if(src)out.source=src;else out.opts=vals.map(v=>[String(v),tr(String(v))]);
  }
  return out;});
 // Sample notes (a record's outstanding lines) are not copied; the "Covers <category>" checks become one category choice.
 for(let i=fields.length-1;i>=0;i--){const x=fields[i];if((x.type==="note"&&/<b>|\d/.test(x.en))||/ · bin /.test(x.en))fields.splice(i,1);}
 const covers=fields.filter(x=>/^Covers /.test(x.en));
 if(covers.length){const at=fields.indexOf(covers[0]);fields.splice(at,covers.length,{k:"covers",en:"Covers",fr:"Couvre",type:"select",source:"categories"});}
 for(const x of fields)if(x.opts&&x.opts.some(([v])=>/^(Central|Medical|Laboratory|Theatre) store |^Cold room /.test(v))){delete x.opts;x.source="bins";}
 // Per-record lines ("Syringe 5 mL (approved 60)") are sample values: such a form keeps only its fixed fields.
 if(fields.some(x=>/\(approved \d+\)/.test(x.en)))continue;
 const intro=introOf(f.intro);if(intro&&!INTRO_FR[intro])missingFr.add(intro);
 list.push({id,en:title,fr:tr(title),intro,...(intro?{introFr:INTRO_FR[intro]??intro}:{}),ok:f.ok?[f.ok,tr(f.ok)]:null,record:title.includes("{ref}"),fields});
}
const body="// Generated by components/stock-office/extract-forms.mjs from docs/drawings/7-stock-office.html. Do not edit by hand: change the drawing, then rerun.\n"+
 "// Form titles, fields and choices only. No sample rows and no sample values.\n"+
 "export type DrawnFieldType=\"text\"|\"number\"|\"date\"|\"area\"|\"select\"|\"check\"|\"note\";\n"+
 "export type DrawnSource=\"items\"|\"batches\"|\"orders\"|\"staff\"|\"departments\"|\"stores\"|\"bins\"|\"categories\"|\"suppliers\"|\"supplier-categories\"|\"kits\";\n"+
 "export type DrawnField={k:string;en:string;fr:string;type:DrawnFieldType;opts?:[string,string][];source?:DrawnSource};\n"+
 "export type DrawnForm={id:string;en:string;fr:string;intro:string;introFr?:string;ok:[string,string]|null;record:boolean;fields:DrawnField[]};\n"+
 "export const STOCK_FORMS:Record<string,DrawnForm[]>="+JSON.stringify(byPage,null,1)+";\n";
writeFileSync(here+"stock-forms-generated.ts",body);
if(missingFr.size)console.log("No French in the drawing for:\n"+[...missingFr].join("\n"));
console.log(Object.entries(byPage).map(([p,l])=>p+": "+l.map(x=>x.en).join(" | ")).join("\n"));

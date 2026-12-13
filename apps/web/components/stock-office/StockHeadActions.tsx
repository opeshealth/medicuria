"use client";
/**
 * The head buttons of every drawn stock office page (7-stock-office.html PAGES[...] head(...) buttons), all on: each opens its drawn form
 * (StockForms), its drawn document preview, or the drawn next page. Wording in English and French.
 */
import Link from "next/link";
import {ArrowRight,BookOpen,FileText,Plus,Send,Lock,PenLine,ClipboardList,Pencil} from "lucide-react";
import {cx,drawnCss as css,type Lang} from "../drawn-work/DrawnWork";
import {FormButton,PreviewButton} from "./StockForms";
import type {StockSpecPage} from "./stock-office-text";

type T=[string,string];
type A={kind:"form";action:string;label:T}|{kind:"preview";label:T;title:T;cols:[string[],string[]];note?:T}|{kind:"link";href:string;label:T};
const rc=(t:T):A[]=>[{kind:"form",action:"rcprep",label:["Prepare for sign-off","Préparer pour visa"]},{kind:"preview",label:["Report","Rapport"],title:t,cols:[["Line","Stock figure","Other figure","Difference","Reason"],["Ligne","Chiffre du stock","Autre chiffre","Écart","Motif"]]}];
export const STOCK_HEAD:Partial<Record<StockSpecPage,A[]>>={
 "ward-par-levels":[{kind:"link",href:"/workforce/stock-requests/new",label:["Request what is below par","Demander ce qui est sous le niveau"]}],
 transfers:[{kind:"form",action:"newtr",label:["New transfer","Nouveau transfert"]}],
 returns:[{kind:"form",action:"newret",label:["Return stock","Retourner du stock"]}],
 "loans-and-consignment":[{kind:"form",action:"loannew",label:["New record","Nouvel enregistrement"]}],
 items:[{kind:"form",action:"newitem",label:["New item","Nouvel article"]}],
 "batches-and-expiry":[{kind:"preview",label:["Expiry list","Liste des péremptions"],title:["Expiry list","Liste des péremptions"],cols:[["Item","Batch","Store and bin","Expiry","Quantity"],["Article","Lot","Magasin et casier","Péremption","Quantité"]]}],
 "stores-and-bins":[{kind:"form",action:"addbin",label:["Add bin","Ajouter un casier"]}],
 "cold-chain":[{kind:"form",action:"temp",label:["Record temperature","Relever la température"]}],
 kits:[{kind:"form",action:"newkit",label:["New kit","Nouveau kit"]}],
 suppliers:[{kind:"preview",label:["Supplier list","Liste des fournisseurs"],title:["Supplier list","Liste des fournisseurs"],cols:[["Supplier","Supplies","Status","Documents valid until"],["Fournisseur","Fournit","Statut","Documents valables jusqu’au"]]},
  {kind:"form",action:"newsup",label:["New supplier","Nouveau fournisseur"]}],
 "supplier-returns":[{kind:"form",action:"newsret",label:["Return to supplier","Retour au fournisseur"]}],
 donations:[{kind:"form",action:"newdon",label:["Receive donation","Recevoir un don"]}],
 "stock-counts":[{kind:"form",action:"newcount",label:["Plan a count","Planifier un inventaire"]}],
 adjustments:[{kind:"form",action:"newadj",label:["New adjustment","Nouvel ajustement"]}],
 "recall-and-quarantine":[{kind:"form",action:"recallpick",label:["Start a recall","Lancer un rappel"]}],
 disposal:[{kind:"form",action:"newdsp",label:["New disposal","Nouvelle destruction"]}],
 "quality-complaints":[{kind:"form",action:"cmpnew",label:["Report a product","Signaler un produit"]}],
 "store-inspections":[{kind:"form",action:"insnew",label:["Record inspection","Enregistrer une inspection"]}],
 "count-reconciliation":rc(["Count reconciliation","Rapprochement des inventaires"]),
 "issued-vs-received":rc(["Issued vs received","Servi et reçu"]),
 "controlled-register":rc(["Controlled register","Registre des produits contrôlés"]),
 "batch-trace":rc(["Batch trace","Traçabilité des lots"]),
 "three-way-match":rc(["Three-way match","Rapprochement à trois"]),
 "ward-consumption":rc(["Ward consumption","Consommation des services"]),
 "supplier-statements":rc(["Supplier statements","Relevés fournisseurs"]),
 "stock-and-accounts":rc(["Stock and accounts","Stock et comptabilité"]),
 reorder:[{kind:"preview",label:["Reorder list","Liste à commander"],title:["Reorder list","Liste à commander"],cols:[["Item","On hand","Reorder point","On order","Suggested"],["Article","En stock","Seuil de commande","En commande","Suggéré"]]},
  {kind:"form",action:"prall",label:["Create requisition for all","Créer une demande d’achat pour tout"]}],
 "purchase-requisitions":[{kind:"form",action:"newpr",label:["New requisition","Nouvelle demande d’achat"]}],
 "supplier-categories":[{kind:"form",action:"scadd",label:["Add category","Ajouter une catégorie"]}],
 "stock-ledger":[{kind:"preview",label:["Finance posting preview","Aperçu de l’écriture comptable"],title:["Finance posting","Écriture comptable"],cols:[["Entry","Debit","Credit","Amount"],["Écriture","Débit","Crédit","Montant"]],
  note:["To be built: nothing is sent to finance today.","À construire : rien n’est envoyé à la comptabilité aujourd’hui."]}],
 "period-close":[{kind:"form",action:"pclose",label:["Close month","Clôturer le mois"]},{kind:"form",action:"psign",label:["Sign the close","Signer la clôture"]}],
 settings:[{kind:"form",action:"rules",label:["Change rules","Modifier les règles"]},{kind:"form",action:"addcat",label:["Add category","Ajouter une catégorie"]},{kind:"form",action:"addsub",label:["Add subcategory","Ajouter une sous-catégorie"]},
  {kind:"form",action:"addstore",label:["Add store","Ajouter un magasin"]},{kind:"form",action:"addbin",label:["Add bin","Ajouter un casier"]}],
 "invoice-matching":[{kind:"form",action:"newinv",label:["Enter supplier invoice","Saisir une facture fournisseur"]}],
 contracts:[{kind:"form",action:"newct",label:["New contract","Nouveau contrat"]}],
 budgets:[{kind:"form",action:"setbud",label:["Set budget","Fixer le budget"]}],
};
const ICON={newtr:Send,rcprep:PenLine,pclose:Lock,psign:PenLine,rules:Pencil,newcount:ClipboardList,setbud:Pencil};

export function StockHeadActions({page,lang}:{page:StockSpecPage;lang:Lang}){
 const acts=STOCK_HEAD[page];if(!acts?.length)return null;const i=lang==="fr"?1:0;
 return <>{acts.map((a,n)=>{const primary=n===acts.length-1;
  if(a.kind==="form")return <FormButton key={a.action+n} action={a.action} label={a.label[i]} primary={primary} icon={ICON[a.action as keyof typeof ICON]??Plus}/>;
  if(a.kind==="preview")return <PreviewButton key={"p"+n} lang={lang} label={a.label[i]} title={a.title[i]} cols={a.cols[i]} note={a.note?.[i]} icon={a.label[0]==="Finance posting preview"?BookOpen:FileText}/>;
  return <Link key={"l"+n} className={cx(primary?"button-primary":"button-secondary",css.btn)} href={a.href}><ArrowRight aria-hidden="true"/><span>{a.label[i]}</span></Link>;})}</>;
}

/** The drawn row buttons of each list (7-stock-office.html list(...) row cells): forms, or the record page the row opens. */
type R={form:string;label:T}|{record:string;label:T};
const OPEN:T=["Open","Ouvrir"];
export const STOCK_ROW:Partial<Record<StockSpecPage,R[]>>={
 "ward-par-levels":[{form:"wcount",label:["Count","Compter"]},{form:"wpar",label:["Set par","Fixer le niveau"]}],
 transfers:[{form:"accept",label:["Accept","Accepter"]}],returns:[{form:"inspret",label:["Inspect","Inspecter"]}],
 "loans-and-consignment":[{record:"loan",label:OPEN}],items:[{record:"item",label:OPEN}],"batches-and-expiry":[{record:"batch",label:OPEN}],
 "stores-and-bins":[{form:"keeper",label:["Change keeper","Changer de responsable"]},{form:"movebin",label:["Move to another bin","Déplacer vers un autre casier"]}],
 kits:[{form:"kitline",label:["Add or change a line","Ajouter ou modifier une ligne"]},{form:"addkit",label:["Request this kit","Demander ce kit"]}],
 "receiving-queue":[{form:"receive",label:["Receive","Recevoir"]},{record:"goods-received",label:OPEN}],suppliers:[{record:"supplier",label:OPEN}],
 "supplier-returns":[{form:"credit",label:["Record credit note","Enregistrer l’avoir"]}],donations:[{record:"batch",label:OPEN}],
 "stock-counts":[{record:"stock-count",label:OPEN}],adjustments:[{form:"adjok",label:["Approve","Approuver"]},{form:"adjno",label:["Reject","Rejeter"]},{form:"adjclose",label:["Close enquiry","Clore l’enquête"]}],
 "recall-and-quarantine":[{form:"recans",label:["Report what is left","Déclarer ce qui reste"]},{record:"batch",label:OPEN}],
 disposal:[{form:"dspok",label:["Approve","Approuver"]},{form:"dspdone",label:["Record destruction","Enregistrer la destruction"]}],
 "quality-complaints":[{record:"complaint",label:OPEN}],
 "count-reconciliation":[{form:"rcwhy",label:["Record reason","Enregistrer le motif"]},{form:"rcsign",label:["Sign off","Viser"]}],
 "issued-vs-received":[{form:"rcwhy",label:["Record reason","Enregistrer le motif"]},{form:"rcsign",label:["Sign off","Viser"]}],
 "controlled-register":[{form:"balchk",label:["Balance check","Contrôle du solde"]},{form:"rcwhy",label:["Record reason","Enregistrer le motif"]},{form:"rcsign",label:["Sign off","Viser"]}],
 "batch-trace":[{record:"batch",label:OPEN}],
 "three-way-match":[{form:"rcwhy",label:["Record reason","Enregistrer le motif"]},{form:"rcsign",label:["Sign off","Viser"]}],
 "ward-consumption":[{form:"rcwhy",label:["Record reason","Enregistrer le motif"]},{form:"rcsign",label:["Sign off","Viser"]}],
 "supplier-statements":[{form:"rcenter",label:["Enter statement total","Saisir le total du relevé"]},{form:"rcsign",label:["Sign off","Viser"]}],
 "stock-and-accounts":[{form:"rcwhy",label:["Record reason","Enregistrer le motif"]},{form:"rcsign",label:["Sign off","Viser"]}],
 reorder:[{form:"prone",label:["Requisition","Demande d’achat"]},{record:"item",label:OPEN}],
 "purchase-requisitions":[{record:"purchase-requisition",label:OPEN}],quotations:[{record:"quotation",label:["Compare","Comparer"]}],"purchase-orders":[{record:"purchase-order",label:OPEN}],
 "supplier-categories":[{form:"scedit",label:["Edit","Modifier"]},{form:"scret",label:["Retire","Retirer"]},{form:"scres",label:["Restore","Rétablir"]}],
 settings:[{form:"edititem",label:["Edit","Modifier"]}],"invoice-matching":[{form:"match",label:["Match","Rapprocher"]}],
 contracts:[{form:"ctext",label:["Extend","Prolonger"]},{form:"ctend",label:["End contract","Mettre fin au contrat"]}],budgets:[{form:"setbud",label:["Change budget","Modifier le budget"]}],
 "period-close":[{form:"pclose",label:["Close month","Clôturer le mois"]},{form:"psign",label:["Sign the close","Signer la clôture"]}],
};
/** The drawn row of an empty list: every cell "Not connected yet", the last cell holds the drawn row buttons. */
export function exampleRow(page:StockSpecPage,cols:string[],lang:Lang){
 const acts=STOCK_ROW[page];if(!acts?.length||!cols.length)return [];const i=lang==="fr"?1:0;const nc=lang==="fr"?"Pas encore relié":"Not connected yet";
 const btns=<span key="a" style={{display:"inline-flex",gap:6,flexWrap:"wrap"}}>{acts.map((a,n)=>"form" in a
  ?<FormButton key={a.form+n} row action={a.form} label={a.label[i]} primary={n===0}/>
  :<Link key={a.record+n} className={cx(n===0?"button-primary":"button-secondary",css.rowBtn)} href={"/workforce/stores/records/"+a.record}>{a.label[i]}</Link>)}</span>;
 const last=cols.length-1;
 return [{key:"example",cells:cols.map((_,n)=>n===last?btns:<span key={n} className={css.sub}>{nc}</span>)}];
}

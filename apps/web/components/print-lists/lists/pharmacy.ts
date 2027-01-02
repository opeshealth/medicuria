/** Printed lists of the pharmacy. Every page is read, and one that fails stops the list, so a short list never looks complete. */
import {Banknote,BookOpen,CalendarClock,ClipboardCheck,FileSpreadsheet,Layers,Pill,ShieldAlert,TrendingDown,Truck} from "lucide-react";
import {readAllPages} from "../../../lib/pharmacy/formulary-pages.mjs";
import {mayRead} from "../../../lib/app-shell/viewer-access";
import {facilityToday} from "../../../lib/facility-profile";
import {readExpiryWarningDays} from "../../../lib/pharmacy/expiry-warning";
import type {MedicinePrice} from "../../../lib/pharmacy/medicine-list";
import {batchesSheet,controlledSheet,countSheet,expirySheet,formularySheet,lowStockSheet,medicinePricesSheet,medicinesSheet,placesOf,suppliersSheet,type Row} from "../../../lib/print-lists/pharmacy";
import {medicineOpeningSheet} from "../../../lib/print-lists/medicine-opening";
import {ListReadError,readAll,readExtra,readJson} from "../read";
import type {Option,PrintGroup} from "../types";

type Signal=AbortSignal|undefined;
const PHARMACY_API="/api/pharmacy/proxy/",SUPPLIERS_API="/api/operations/proxy/M21/procurement/office/suppliers",PAGE=100,SUPPLIER_PAGE=200;
/** Every medicine: the first page gives the total, the others are read four at a time. A page that fails stops the list. */
async function formulary(signal:Signal):Promise<Row[]>{
 const {items,complete}=await readAllPages<Row>(p=>readJson<{items:Row[];total?:number}>("/api/content/proxy/formulary?size="+PAGE+"&page="+p,signal),{size:PAGE,maxPages:400});
 if(!complete)throw new ListReadError("unavailable");
 return items;
}
/** The service gives the whole stock in one answer, or refuses: never a part. */
const stock=(signal:Signal)=>readJson<Row[]>(PHARMACY_API+"stock",signal);
const references=(signal:Signal)=>readJson<{references?:Row[]}>(PHARMACY_API+"medicine-reference/active",signal).then(r=>r.references??[]);
const prices=(signal:Signal)=>mayRead("medicinePrices")?readExtra<MedicinePrice[]>("/api/billing-and-cashier/proxy/medicine-prices",signal):Promise.resolve(null);
const pick=(en:[string,string][],fr:[string,string][])=>({lang}:{lang:"en"|"fr"}):Option[]=>(lang==="fr"?fr:en).map(([value,label])=>({value,label}));

export const PHARMACY:PrintGroup={id:"pharmacy",title:["Pharmacy","Pharmacie"],icon:Pill,lists:[
 {id:"pharmacy-medicines",title:["Medicines available in the pharmacy","Médicaments disponibles à la pharmacie"],say:["Name, strength, pack, quantity, nearest expiry and price","Nom, dosage, conditionnement, quantité, péremption et prix"],icon:Pill,ref:"MED",module:"M13",read:"pharmacyStock",landscape:true,
  // Verified as one list: every medicine, also the ones without stock.
  together:{which:"all"},
  params:[{key:"which",label:["Which medicines","Quels médicaments"],kind:"choice",options:pick([["available","Available now"],["all","All medicines"]],[["available","Disponibles maintenant"],["all","Tous les médicaments"]])},
   {key:"group",label:["Grouped by","Regroupés par"],kind:"choice",options:pick([["form","Form"],["class","Medicine class"],["letter","First letter"]],[["form","Forme"],["class","Classe"],["letter","Première lettre"]])}],
  load:async({lang,param,signal})=>{const [f,b,refs,p,soonDays]=await Promise.all([formulary(signal),stock(signal),readExtra<{references?:Row[]}>(PHARMACY_API+"medicine-reference/active",signal),prices(signal),readExpiryWarningDays()]);
   return medicinesSheet({lang,today:facilityToday(),soonDays,formulary:f,stock:b,references:refs?refs.references??[]:null,prices:p},param.which,param.group);}},
 {id:"pharmacy-batches",title:["Medicines by batch","Médicaments par lot"],say:["Batch, expiry, place, quantity and state","Lot, péremption, emplacement, quantité et état"],icon:Layers,ref:"LOT",module:"M13",read:"pharmacyStock",landscape:true,
  params:[{key:"which",label:["Which batches","Quels lots"],kind:"choice",options:pick([["stock","With stock on the shelf"],["all","All batches"]],[["stock","Avec du stock en rayon"],["all","Tous les lots"]])}],
  load:async({lang,param,signal})=>{const [f,b,soonDays]=await Promise.all([formulary(signal),stock(signal),readExpiryWarningDays()]);return batchesSheet({lang,today:facilityToday(),soonDays,formulary:f,stock:b},param.which);}},
 {id:"pharmacy-expiry",title:["Expired and expiring medicines","Médicaments périmés et bientôt périmés"],say:["What to remove and what to use first","Ce qu’il faut retirer et utiliser en premier"],icon:CalendarClock,ref:"EXP",module:"M13",read:"pharmacyStock",landscape:true,
  params:[{key:"days",label:["Expiring within","Périmant dans les"],kind:"choice",options:pick(["30","60","90","180"].map(d=>[d,d+" days"]),["30","60","90","180"].map(d=>[d,d+" jours"]))}],
  load:async({lang,param,signal})=>{const [f,b]=await Promise.all([formulary(signal),stock(signal)]);return expirySheet({lang,today:facilityToday(),formulary:f,stock:b},Number(param.days));}},
 {id:"pharmacy-low-stock",title:["Low stock and out of stock","Stock bas et ruptures"],say:["Medicines to order again","Médicaments à recommander"],icon:TrendingDown,ref:"LOW",module:"M13",read:"pharmacyStock",landscape:true,
  load:async({lang,signal})=>{const [f,b,r]=await Promise.all([formulary(signal),stock(signal),references(signal)]);return lowStockSheet({lang,today:facilityToday(),formulary:f,stock:b,references:r});}},
 {id:"pharmacy-controlled",title:["Controlled medicines","Médicaments contrôlés"],say:["Classified by the hospital, with stock and witness rule","Classés par l’hôpital, avec stock et règle du témoin"],icon:ShieldAlert,ref:"CTRL",module:"M13",read:"pharmacyStock",landscape:true,
  load:async({lang,signal})=>{const [f,b,rules]=await Promise.all([formulary(signal),stock(signal),readJson<Row[]>(PHARMACY_API+"config/PRODUCT_CONTROL",signal)]);return controlledSheet({lang,today:facilityToday(),formulary:f,stock:b,rules});}},
 {id:"pharmacy-formulary",title:["Hospital formulary","Formulaire de l’hôpital"],say:["Approved medicines, forms, routes and permitted use","Médicaments approuvés, formes, voies et usage autorisé"],icon:BookOpen,ref:"FORM",module:"M30",
  load:async({lang,signal})=>formularySheet({lang,today:facilityToday(),formulary:await formulary(signal)})},
 {id:"pharmacy-prices",title:["Medicine price list","Tarif des médicaments"],say:["Every medicine with its selling price in force","Chaque médicament avec son prix de vente en vigueur"],icon:Banknote,ref:"MPR",module:"M19",read:"medicinePrices",
  load:async({lang,signal})=>{const [f,p]=await Promise.all([formulary(signal),readJson<MedicinePrice[]>("/api/billing-and-cashier/proxy/medicine-prices",signal)]);return medicinePricesSheet({lang,today:facilityToday(),formulary:f,prices:p});}},
 {id:"pharmacy-suppliers",title:["Suppliers","Fournisseurs"],say:["Names, contacts, approval and contract","Noms, contacts, approbation et contrat"],icon:Truck,ref:"SUP",module:"M21",landscape:true,
  load:async({lang,signal})=>suppliersSheet({lang,today:facilityToday(),rows:await readAll<Row[],Row>(SUPPLIERS_API+"?limit="+SUPPLIER_PAGE+"&offset=0",p=>p,(p,read)=>p.length<SUPPLIER_PAGE?null:SUPPLIERS_API+"?limit="+SUPPLIER_PAGE+"&offset="+read,signal)})},
 {id:"pharmacy-count-sheet",title:["Pharmacy stock count sheet","Fiche d’inventaire de la pharmacie"],say:["Empty columns for the count and remarks, to sign","Colonnes vides pour le comptage et les remarques, à signer"],icon:ClipboardCheck,ref:"COUNT",module:"M13",read:"pharmacyStock",landscape:true,signs:true,
  params:[{key:"place",label:["Place","Emplacement"],kind:"choice",options:async({lang,signal})=>placesOf(await stock(signal),lang)},
   {key:"system",label:["Quantity in the system","Quantité du système"],kind:"choice",options:pick([["hidden","Left out"],["shown","Shown"]],[["hidden","Omise"],["shown","Affichée"]])}],
  load:async({lang,param,signal})=>{const [f,b]=await Promise.all([formulary(signal),stock(signal)]);return countSheet({lang,today:facilityToday(),formulary:f,stock:b},param.place,param.system==="shown");}},
 // One applied opening stock file of medicines (Opening stock from Excel). The page's Print button carries the file; opened from the lists' home, the newest applied one.
 {id:"pharmacy-opening-stock-import",title:["Opening stock file of medicines","Fichier de stock d’ouverture de médicaments"],say:["One applied opening stock file: every line with its batch, expiry, quantity, location and cost.","Un fichier de stock d’ouverture appliqué : chaque ligne avec son lot, sa péremption, sa quantité, son emplacement et son coût."],icon:FileSpreadsheet,ref:"MOPN",module:"M13",read:"pharmacyStock",landscape:true,signs:true,carries:["importId"],
  load:async({lang,param,signal})=>{const asked=/^[0-9a-f-]{36}$/i.test(param.importId??"")?param.importId:null;
   const id=asked??String(((await readJson<{items?:Row[]}>(PHARMACY_API+"opening-stock",signal)).items??[]).find(r=>r.state==="APPLIED")?.importId??"");
   return medicineOpeningSheet(id?await readJson<{file?:Row;rows?:Row[]}>(PHARMACY_API+["opening-stock",id,"printed"].join("/"),signal):null,lang);}},
]};

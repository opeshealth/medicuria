/** Stores and stock on the letterhead: where each list is read. The rows and columns are made in lib/print-lists/stores.ts. */
import {ArrowLeftRight,BookOpen,Boxes,CalendarClock,ClipboardList,FileSpreadsheet,Inbox,Layers,Package,PackageCheck,PackageMinus,ShoppingCart,Truck,Warehouse} from "lucide-react";
import {readFacilityProfile} from "../../../lib/facility-configuration/facility-settings";
import {WAITING,openingLines,openingSheet,batchSheet,catalogueSheet,categoryOptions,countSheet,expirySheet,monthOf,movementSheet,orderSheet,periodOptions,placesSheet,receiptSheet,reorderSheet,requestSheet,stockSheet,storeOptions,supplierSheet,wholeList,
 type Clock,type Get,type Row} from "../../../lib/print-lists/stores";
import {readExtra,readJson} from "../read";
import type {PrintGroup} from "../types";

const AT="/api/operations/proxy/",STORES_AT="M22/stores/",OFFICE="M22/stores/office/",BUYING="M21/procurement/office/";
const from=(signal?:AbortSignal):Get=>path=>readJson(AT+path,signal);
/** The hospital's time zone and date format, read before the dates are written. */
async function clock():Promise<Clock>{const p=await readFacilityProfile();return {zone:p.timeZone||null,format:p.values};}
const items=(get:Get)=>wholeList(get,OFFICE+"items-overview",r=>String(r.itemId));
const balances=(get:Get)=>wholeList(get,OFFICE+"batch-reconciliation",r=>[r.itemId,r.lot,r.bin].join("|"));
const binStores=(signal?:AbortSignal)=>readExtra<Row[]>(AT+OFFICE+"bin-stores",signal);
/** For the count sheet: a store that could not be read must not be printed as "not recorded". */
const binStoresOrStop=(signal?:AbortSignal)=>readJson<Row[]>(AT+OFFICE+"bin-stores",signal);
/** A whole list that only adds a column: null when it could not be read. */
async function extra(read:Promise<Row[]>,signal?:AbortSignal):Promise<Row[]|null>{try{return await read;}catch(e){if(signal?.aborted)throw e;return null;}}
/** The hospital's expiry warning period, given with every answer of the batches list. */
const warning=async(signal?:AbortSignal)=>{const w=(await readExtra<{warningDays?:unknown}>(AT+OFFICE+"batches?view=EXPIRED&limit=1",signal))?.warningDays;return typeof w==="number"?w:null;};

export const STORES:PrintGroup={id:"stores",title:["Stores and stock","Magasin et stock"],icon:Package,lists:[
 {id:"stock",title:["All stock","Tout le stock"],say:["Every item with its quantity, location and value, by category.","Chaque article avec sa quantité, son emplacement et sa valeur, par catégorie."],icon:Boxes,ref:"STK",module:"M22",read:"stockItems",landscape:true,
  load:async({lang,signal})=>{const get=from(signal),[c,i,b,s]=await Promise.all([clock(),items(get),extra(balances(get),signal),binStores(signal)]);return stockSheet(i,b,s,lang,c);}},
 {id:"stock-batches",title:["Stock by batch and expiry","Stock par lot et péremption"],say:["Every batch in stock with its expiry date and location.","Chaque lot en stock avec sa date de péremption et son emplacement."],icon:Layers,ref:"BAT",module:"M22",read:"stockItems",landscape:true,
  load:async({lang,signal})=>{const get=from(signal),[c,b,i,s,w]=await Promise.all([clock(),balances(get),items(get),binStores(signal),warning(signal)]);return batchSheet(b,i,s,w,lang,c);}},
 {id:"stock-low",title:["Low stock and what to reorder","Stock bas et articles à commander"],say:["Items at or below their reorder point, with the quantity to order.","Articles au seuil de commande ou en dessous, avec la quantité à commander."],icon:PackageMinus,ref:"LOW",module:"M22",read:"stockItems",landscape:true,
  // The proxy passes the first 100 suggestions only; the levels themselves are read to the end, and a missing suggestion is said on the paper.
  load:async({lang,signal})=>{const get=from(signal),[c,r,i,p]=await Promise.all([clock(),wholeList(get,STORES_AT+"reports/reorder",x=>String(x.itemId)),items(get),readExtra<{items:Row[];total:number}>(AT+OFFICE+"reorder-suggestions?limit=100",signal)]);return reorderSheet(r,i,p,lang,c);}},
 {id:"stock-expiry",title:["Expired and expiring stock","Stock périmé et bientôt périmé"],say:["Expired batches first, then those that expire within the period you choose.","Les lots périmés d’abord, puis ceux qui périment dans la période choisie."],icon:CalendarClock,ref:"EXP",module:"M22",read:"stockItems",landscape:true,
  params:[{key:"within",label:["Expires within","Périme dans les"],kind:"choice",options:async({lang,signal})=>periodOptions(await warning(signal),lang)}],
  load:async({lang,param,signal})=>{const get=from(signal),days=Number(param.within),[c,r,i]=await Promise.all([clock(),wholeList(get,STORES_AT+"reports/expiry?withinDays="+days,x=>[x.itemId,x.lot,x.bin].join("|")),items(get)]);return expirySheet(r,i,days,lang,c);}},
 {id:"stock-count-sheet",title:["Stock count sheet","Feuille d’inventaire"],say:["For counting the shelves: empty columns for the count and remarks, to be signed.","Pour compter les étagères : colonnes vides pour le compte et les remarques, à signer."],icon:ClipboardList,ref:"CNT",module:"M22",read:"stockItems",landscape:true,signs:true,
  params:[{key:"store",label:["Store","Magasin"],kind:"choice",options:async({lang,signal})=>storeOptions(await binStoresOrStop(signal),lang)},
   {key:"category",label:["Category","Catégorie"],kind:"choice",options:async({lang,signal})=>categoryOptions(await items(from(signal)),lang)}],
  load:async({lang,param,signal})=>{const get=from(signal),[c,b,i,s]=await Promise.all([clock(),balances(get),items(get),binStoresOrStop(signal)]);return countSheet(b,i,s,param.store,param.category,lang,c);}},
 {id:"stock-catalogue",title:["Item catalogue","Catalogue des articles"],say:["Every stores item with its code, unit, pack, barcode and storage.","Chaque article du magasin avec son code, son unité, son conditionnement, son code-barres et sa conservation."],icon:BookOpen,ref:"CAT",module:"M22",read:"stockItems",landscape:true,
  load:async({lang,signal})=>{const [c,i]=await Promise.all([clock(),items(from(signal))]);return catalogueSheet(i,lang,c);}},
 {id:"stock-locations",title:["Stores and shelf locations","Magasins et emplacements"],say:["Every store with its shelves and what they hold.","Chaque magasin avec ses étagères et ce qu’elles contiennent."],icon:Warehouse,ref:"LOC",module:"M22",read:"stockItems",
  load:async({lang,signal})=>{const [c,b,s]=await Promise.all([clock(),wholeList(from(signal),OFFICE+"stores-bins",x=>String(x.bin)),readExtra<Row[]>(AT+OFFICE+"stores",signal)]);return placesSheet(b,s,lang,c);}},
 {id:"suppliers",title:["Suppliers","Fournisseurs"],say:["Approved, waiting and suspended suppliers with their contacts.","Fournisseurs approuvés, en attente et suspendus, avec leurs contacts."],icon:Truck,ref:"SUP",module:"M21",
  load:async({lang,signal})=>{const [c,r]=await Promise.all([clock(),wholeList(from(signal),BUYING+"suppliers",x=>String(x.supplierId))]);return supplierSheet(r,lang,c);}},
 {id:"goods-received",title:["Goods received","Marchandises reçues"],say:["Every delivery received in the month you choose.","Chaque livraison reçue pendant le mois choisi."],icon:PackageCheck,ref:"GRN",module:"M21",landscape:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"}],
  load:async({lang,param,signal})=>{const c=await clock(),r=await wholeList(from(signal),BUYING+"receipts",x=>x.itemId+"|"+x.receiptRef,x=>monthOf(x.receivedAt,c)<param.month);return receiptSheet(r,param.month,lang,c);}},
 {id:"stock-movements",title:["Stock movements","Mouvements de stock"],say:["Everything that came in, went out or was corrected in the month you choose.","Tout ce qui est entré, sorti ou a été corrigé pendant le mois choisi."],icon:ArrowLeftRight,ref:"MOV",module:"M22",read:"stockItems",landscape:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"}],
  // The ledger, not the month's export: that one stops at 5,000 movements and counts its months in the server's time zone.
  load:async({lang,param,signal})=>{const get=from(signal),c=await clock(),[r,i]=await Promise.all([wholeList(get,OFFICE+"ledger",x=>String(x.movementId),x=>monthOf(x.occurredAt,c)<param.month),items(get)]);return movementSheet(r,i,param.month,lang,c);}},
 {id:"purchase-orders-open",title:["Open purchase orders","Commandes d’achat en cours"],say:["Orders placed and not fully received, the earliest due first.","Commandes passées et pas entièrement reçues, la plus proche échéance d’abord."],icon:ShoppingCart,ref:"PO",module:"M21",landscape:true,
  load:async({lang,signal})=>{const [c,r]=await Promise.all([clock(),wholeList(from(signal),BUYING+"orders",x=>x.itemId+"|"+x.purchaseRef)]);return orderSheet(r,lang,c);}},
 {id:"stock-requests-waiting",title:["Stock requests waiting","Demandes de stock en attente"],say:["Department requests the store still has to serve, the most urgent first.","Demandes des services que le magasin doit encore servir, les plus urgentes d’abord."],icon:Inbox,ref:"REQ",module:"M22",read:"stockOffice",
  load:async({lang,signal})=>{const get=from(signal),[c,u,...r]=await Promise.all([clock(),readExtra<Row[]>(AT+STORES_AT+"request-unit-directory",signal),...WAITING.map(k=>wholeList(get,STORES_AT+"requests?scope=queue&status="+k,x=>String(x.requestNo)))]);return requestSheet(r.flat(),u,lang,c);}},
 // Opening stock from Excel (V1870): one applied file with its lines. Opened from the row of the file; from the list of prints it shows the newest applied file.
 {id:"opening-stock-import",title:["Opening stock file","Fichier de stock d’ouverture"],say:["One applied opening stock file: every line with its batch, location, quantity and value.","Un fichier de stock d’ouverture appliqué : chaque ligne avec son lot, son emplacement, sa quantité et sa valeur."],icon:FileSpreadsheet,ref:"OPN",module:"M22",read:"stockItems",landscape:true,signs:true,carries:["importId"],
  load:async({lang,param,signal})=>{const get=from(signal),c=await clock(),asked=/^[0-9a-f-]{36}$/i.test(param.importId??"")?param.importId:null;
   const file=asked?await get<Row>(STORES_AT+"opening-stock/"+asked):((await get<{items?:Row[]}>(STORES_AT+"opening-stock?limit=50")).items??[]).find(r=>r.state==="APPLIED")??null;
   return openingSheet(file,file?await openingLines(get,STORES_AT+"opening-stock/"+String(file.importId)+"/lines"):[],lang,c);}},
]};

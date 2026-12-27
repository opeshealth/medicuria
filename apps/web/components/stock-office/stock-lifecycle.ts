/** Words and small checks for taking stock items, stores and bins out of use (StockLifecycle.tsx). No decision is made here: the service decides. */
export type LifecycleKind="items"|"stores"|"bins";
export type Position={kind:string;ref:string;retired:boolean;retirement?:{reason:string;retiredAt?:string}|null;
 remaining:{title?:string;unit?:string;lot:string;bin:string;onHand:number}[];onHand:number;
 openRequests:{requestNo:string}[];openPurchases:{requisitionId:string;title?:string;purchaseRef?:string|null;status:string}[];
 parLevels:number;kits:number;transfersOnTheWay:number};

export const lifecyclePath=(kind:LifecycleKind,ref:string)=>"M22/stores/office/lifecycle/"+kind+"/"+encodeURIComponent(ref);

/** True when the person must confirm that they saw what is left (the service asks for the same confirmation). */
export function hasOpenWork(p:Position):boolean{
 return Number(p.onHand)>0||Number(p.transfersOnTheWay)>0||p.openRequests.length>0||p.openPurchases.length>0;
}
const few=(xs:string[],fr:boolean)=>xs.slice(0,5).join(", ")+(xs.length>5?(fr?` et ${xs.length-5} autres`:` and ${xs.length-5} more`):"");

/** What is left and what is open, one sentence each. */
export function openWorkLines(p:Position,lang:"en"|"fr"):string[]{
 const fr=lang==="fr";const out:string[]=[];
 const n=Number(p.onHand),bins=[...new Set(p.remaining.map(r=>r.bin))];
 if(n>0)out.push(fr?`Il reste ${n.toLocaleString("fr-FR")} en stock (${few(bins,true)}) : à épuiser, transférer, retourner ou sortir.`
  :`${n.toLocaleString("en-GB")} remain on the shelf (${few(bins,false)}): use up, transfer, return or write off.`);
 else out.push(fr?"Il ne reste rien en stock.":"Nothing remains on the shelf.");
 if(p.openRequests.length)out.push((fr?"Demandes en cours : ":"Open requests: ")+few(p.openRequests.map(r=>r.requestNo),fr)+".");
 if(p.openPurchases.length)out.push((fr?"Achats en cours, qui ne pourront plus être commandés ni réceptionnés : ":"Open purchases, which can no longer be ordered or received: ")
  +few(p.openPurchases.map(r=>r.purchaseRef||r.title||r.requisitionId.slice(0,8)),fr)+".");
 if(Number(p.transfersOnTheWay)>0)out.push(fr?`Transferts en route : ${p.transfersOnTheWay}.`:`Transfers on the way: ${p.transfersOnTheWay}.`);
 if(Number(p.parLevels)>0||Number(p.kits)>0)out.push(fr?`Utilisé dans ${p.parLevels} niveau(x) de service et ${p.kits} kit(s).`:`Used in ${p.parLevels} ward level(s) and ${p.kits} kit(s).`);
 return out;
}

/** General stores classes the service accepts for a new item (StockClassGuard); medicines belong to the pharmacy. */
export const STOCK_CLASSES:[string,string,string][]=[["GENERAL_SUPPLIES","General supplies","Fournitures générales"],["HOUSEKEEPING","Housekeeping","Entretien ménager"],
 ["LINEN","Linen","Linge"],["STATIONERY","Stationery","Papeterie"],["MAINTENANCE_SPARES","Maintenance spares","Pièces de maintenance"],["LABORATORY_SUPPLIES","Laboratory supplies and reagents","Fournitures et réactifs de laboratoire"]];

/** Supplier steps that do not fit the open supplier's state: they are not drawn (drawing 7, supplier page). */
export function supplierOmit(row:Record<string,unknown>):string[]{
 const status=String(row.status??""),waiting=row.changePending===true||!!row.statusRequested,registration=String(row.approvalState??"");
 const out:string[]=[];
 if(!waiting)out.push("supok");
 if(!waiting&&registration!=="PENDING")out.push("supno");
 if(status!=="SUPPLIER_DRAFT"||!["PENDING","SIGNED"].includes(registration))out.push("supapp");
 // Suspension and reinstatement are drawn by SupplierStatusButton with the right words.
 out.push("supst");
 return out;
}
/** True for a supplier in the list that nobody has registered yet: without a registration nobody can approve it, so nothing can be ordered from it. */
export function supplierNeedsRegistration(row:Record<string,unknown>):boolean{
 return row.status==="SUPPLIER_DRAFT"&&!row.approvalState;
}
/** What may be asked for the supplier now, or null while a request waits or the supplier is not yet approved. */
export function supplierStatusStep(row:Record<string,unknown>):"suspend"|"reinstate"|null{
 if(row.statusRequested)return null;
 return row.status==="SUPPLIER_QUALIFIED"?"suspend":row.status==="SUPPLIER_SUSPENDED"?"reinstate":null;
}

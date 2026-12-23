/** Supplier: one record. Other jobs are turned away first, and a reference with the wrong shape goes back to the list. */
import {redirect} from "next/navigation";
import {SupplierDetail} from "../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Supplier",fr:"Fournisseur"});}
export default async function Page({params}:{params:Promise<{supplierId:string}>}){
 await guardStockArea("M21");
 const id=(await params).supplierId;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))redirect("/workforce/procurement/suppliers");
 return <SupplierDetail supplierId={id}/>;
}

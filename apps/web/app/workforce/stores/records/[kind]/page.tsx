import {Suspense} from "react";
import {notFound} from "next/navigation";
import {guardStockArea} from "../../../../../components/stock-office/StockPageRoute";
import {StockRecordPage} from "../../../../../components/stock-office/StockRecords";

/** A drawn stock office record page (7-stock-office.html PAGES.Item, Batch, PR, Quote, PO, GRN, Supplier, Count, Loan, Complaint, adjustment). */
const AREA={item:"M22",batch:"M22","purchase-requisition":"M21",quotation:"M21","purchase-order":"M21","goods-received":"M22",supplier:"M21","stock-count":"M22",adjustment:"M22",loan:"M22",complaint:"M22"} as const;
type Kind=keyof typeof AREA;
const isKind=(v:string):v is Kind=>Object.hasOwn(AREA,v);
export const dynamic="force-dynamic";
export default async function StockRecordRoute({params}:{params:Promise<{kind:string}>}){
 const {kind}=await params;if(!isKind(kind))notFound();
 await guardStockArea(AREA[kind]);
 return <Suspense><StockRecordPage kind={kind}/></Suspense>;
}

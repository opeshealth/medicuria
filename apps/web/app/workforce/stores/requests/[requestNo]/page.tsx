import {StockRequestRecord} from "../../../../../components/stores/StockRequestRecord";
import {guardStockOfficePage,requestNoParam} from "../../../../../lib/stock-requests/guard";
import {recordTitle} from "../../../../../components/record-detail/guard";

/** Stock office record of one department request: approve, reject, pick, undo pick, issue, back-order, print. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Stock request",fr:"Demande de stock"});}
export default async function StockOfficeRequestPage({params}:{params:Promise<{requestNo:string}>}){
 await guardStockOfficePage();
 const requestNo=requestNoParam((await params).requestNo);
 return <StockRequestRecord key={requestNo} requestNo={requestNo}/>;
}

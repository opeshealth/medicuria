import {ReceptionStockGate} from "../../../../components/stock-requests/ReceptionStockGate";
import {StockRequestDetail} from "../../../../components/stock-requests/StockRequestDetail";
import {guardDepartmentPage,requestNoParam} from "../../../../lib/stock-requests/guard";
import {recordTitle} from "../../../../components/record-detail/guard";

/** One department stock request: receipt, cancel, reorder, print. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Stock request",fr:"Demande de stock"});}
export default async function StockRequestPage({params}:{params:Promise<{requestNo:string}>}){
 const {reception}=await guardDepartmentPage();
 const requestNo=requestNoParam((await params).requestNo);
 return <ReceptionStockGate reception={reception}><StockRequestDetail key={requestNo} requestNo={requestNo}/></ReceptionStockGate>;
}

import {ReceptionStockGate} from "../../../../../components/stock-requests/ReceptionStockGate";
import {StockRequestForm} from "../../../../../components/stock-requests/StockRequestForm";
import {guardDepartmentPage,requestNoParam} from "../../../../../lib/stock-requests/guard";
import {recordTitle} from "../../../../../components/record-detail/guard";

/** Edit a draft stock request (the server refuses anything that is no longer a draft). */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Edit stock request",fr:"Modifier la demande de stock"});}
export default async function EditStockRequestPage({params}:{params:Promise<{requestNo:string}>}){
 const {reception}=await guardDepartmentPage();
 const requestNo=requestNoParam((await params).requestNo);
 return <ReceptionStockGate reception={reception}><StockRequestForm key={requestNo} requestNo={requestNo}/></ReceptionStockGate>;
}

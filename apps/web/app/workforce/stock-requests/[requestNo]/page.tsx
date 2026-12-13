import {StockRequestDetail} from "../../../../components/stock-requests/StockRequestDetail";
import {guardDepartmentPage,requestNoParam} from "../../../../lib/stock-requests/guard";
import {recordTitle} from "../../../../components/record-detail/guard";

/** One department stock request: receipt, cancel, reorder, print. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Stock request",fr:"Demande de stock"});}
export default async function StockRequestPage({params}:{params:Promise<{requestNo:string}>}){
 await guardDepartmentPage();
 const requestNo=requestNoParam((await params).requestNo);
 return <StockRequestDetail key={requestNo} requestNo={requestNo}/>;
}

import {StockRequestPrint} from "../../../../../components/stock-requests/StockRequestPrint";
import {guardDepartmentPage,requestNoParam} from "../../../../../lib/stock-requests/guard";
import {recordTitle} from "../../../../../components/record-detail/guard";

/** The printed stock request on the universal letterhead. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Print stock request",fr:"Imprimer la demande de stock"});}
export default async function PrintStockRequestPage({params}:{params:Promise<{requestNo:string}>}){
 await guardDepartmentPage();
 const requestNo=requestNoParam((await params).requestNo);
 return <StockRequestPrint requestNo={requestNo} doc="request" backHref={"/workforce/stock-requests/"+requestNo}/>;
}

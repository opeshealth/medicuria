import {StockRequestPrint,type PrintDoc} from "../../../../../../components/stock-requests/StockRequestPrint";
import {guardStockOfficePage,requestNoParam} from "../../../../../../lib/stock-requests/guard";
import {recordTitle} from "../../../../../../components/record-detail/guard";

/** Stock office prints of one request: requisition (default), ?doc=pick (pick list) or ?doc=issue (issue note). */
export const dynamic="force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Print stock request",fr:"Imprimer la demande de stock"});}
export default async function StockOfficePrintPage({params,searchParams}:{params:Promise<{requestNo:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 await guardStockOfficePage();
 const requestNo=requestNoParam((await params).requestNo);
 const raw=(await searchParams).doc;
 const doc:PrintDoc=raw==="pick"||raw==="issue"?raw:"request";
 return <StockRequestPrint requestNo={requestNo} doc={doc} office backHref={"/workforce/stores/requests/"+requestNo}/>;
}

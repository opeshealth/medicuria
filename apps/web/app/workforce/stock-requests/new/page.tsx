import {StockRequestForm} from "../../../../components/stock-requests/StockRequestForm";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {REQUEST_NO} from "../../../../lib/stock-requests/api";
import {guardDepartmentPage} from "../../../../lib/stock-requests/guard";

/** New stock request; ?from=REQ-nnnn copies an earlier request (Reorder). */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("New stock request · Medicuria","Nouvelle demande de stock · Medicuria");
export default async function NewStockRequestPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 await guardDepartmentPage();
 const raw=(await searchParams).from;
 const from=typeof raw==="string"&&REQUEST_NO.test(raw.toUpperCase())?raw.toUpperCase():undefined;
 return <StockRequestForm from={from}/>;
}

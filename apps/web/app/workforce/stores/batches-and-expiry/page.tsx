import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "batches-and-expiry": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("batches-and-expiry");}
export default function StockBatchesAndExpiryPage(){return <StockPageRoute page="batches-and-expiry"/>;}

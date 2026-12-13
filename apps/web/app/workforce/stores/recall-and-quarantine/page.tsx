import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "recall-and-quarantine": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("recall-and-quarantine");}
export default function StockRecallAndQuarantinePage(){return <StockPageRoute page="recall-and-quarantine"/>;}

import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "stores-and-bins": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("stores-and-bins");}
export default function StockStoresAndBinsPage(){return <StockPageRoute page="stores-and-bins"/>;}

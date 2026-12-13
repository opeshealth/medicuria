import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "three-way-match": a plain-word address under the procurement work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("three-way-match");}
export default function StockThreeWayMatchPage(){return <StockPageRoute page="three-way-match"/>;}

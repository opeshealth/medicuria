import {StockPageRoute,stockPageTitle} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "loans-and-consignment": a plain-word address under the stores work area. */
export const dynamic="force-dynamic";
export async function generateMetadata(){return stockPageTitle("loans-and-consignment");}
export default function StockLoansAndConsignmentPage(){return <StockPageRoute page="loans-and-consignment"/>;}

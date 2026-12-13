import {StockHelp} from "../../../../components/stock-office/StockOfficePages";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardStockArea} from "../../../../components/stock-office/StockPageRoute";

/** The owner's stock office drawing (7-stock-office.html), page "Help". */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Help · Medicuria","Aide · Medicuria");
export default async function StockHelpPage(){
 await guardStockArea("M22");
 return <StockHelp/>;
}

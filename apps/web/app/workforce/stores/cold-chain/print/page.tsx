/** Prints the temperature log of the cold chain. */
import {OfficeDocPrint} from "../../../../../components/stock-office/StockDetailPages";
import {guardStockArea} from "../../../../../components/stock-office/StockPageRoute";
import {recordTitle} from "../../../../../components/record-detail/guard";
export const dynamic = "force-dynamic";
export async function generateMetadata(){return recordTitle({en:"Print temperature log",fr:"Imprimer le journal de température"});}
export default async function Page(){
 await guardStockArea("M22");
 return <OfficeDocPrint kind="TEMPERATURE_LOG" docRef="log" backHref="/workforce/stores/cold-chain"/>;
}

import {ReceptionStockGate} from "../../../../components/stock-requests/ReceptionStockGate";
import {DepartmentStock} from "../../../../components/stock-requests/DepartmentStock";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {guardDepartmentPage} from "../../../../lib/stock-requests/guard";

/** What a department holds and its stock book (owner, 28 December 2026). The operations service decides who reads and writes: m22:request and membership of the department. */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Department stock · Medicuria","Stock du service · Medicuria");
export default async function DepartmentStockPage(){
 const {reception}=await guardDepartmentPage();
 return <ReceptionStockGate reception={reception}><DepartmentStock/></ReceptionStockGate>;
}

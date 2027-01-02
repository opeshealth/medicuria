import {redirect} from "next/navigation";
import {CounterSalesPage} from "../../../../components/counter-sales/CounterSalesPage";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";

/** Counter sale of the pharmacy (owner, 2 January 2027): a medicine sold without a prescription; the cashier takes the money, the pharmacy hands over. Desktop only. */
export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Counter sale · Medicuria","Vente au comptoir · Medicuria");
export default async function CounterSalesRoute(){
 // A session that cannot open the pharmacy goes back to its own workspace with the plain refusal notice, as the opening stock page does.
 const access=(await loadShellState()).statuses.M13;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 return <CounterSalesPage/>;
}

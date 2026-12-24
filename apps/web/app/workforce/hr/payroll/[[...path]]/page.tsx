import {bilingualTitle} from "../../../../../lib/app-shell/page-title";
import {notFound,redirect} from "next/navigation";
import {loadShellState} from "../../../../../lib/app-shell/load-shell-state";
import {PayRouter} from "../../../../../components/hr/pay/PayRouter";

export const dynamic="force-dynamic";
export const generateMetadata=bilingualTitle("Payroll · Medicuria","Paie · Medicuria");

/**
 * The drawn payroll workspace (drawing 11-payroll). The first segment names the screen, the next ones a record:
 * /workforce/hr/payroll, /runs, /runs/<id>, /runs/<id>/line/<line>, /approvals, /staff/<id>, /payments/<run> ...
 * A switched-off module is refused here; every read and command is authorised again by the payroll service.
 */
export default async function PayrollPage({params}:{params:Promise<{path?:string[]}>}){
 const {path=[]}=await params;
 if(path.length>4||path.some(p=>!/^[A-Za-z0-9-]{1,64}$/.test(p)))notFound();
 const access=(await loadShellState()).statuses.M24;
 if(access==="off")redirect("/workforce?refused=1");
 return <PayRouter path={path}/>;
}

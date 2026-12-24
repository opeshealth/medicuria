import {redirect} from "next/navigation";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {TheatreRegisters} from "../../../../components/surgery-and-theatre/TheatreRegisters";
export const generateMetadata=bilingualTitle("Theatre registers · Medicuria","Registres du bloc · Medicuria");
export const dynamic="force-dynamic";
/** Drawn theatre page (13-theatre.html): registers and reports. The theatre module gate and role check stay in force. */
export default async function TheatreRegistersRoute(){
 const access=(await loadShellState()).statuses.M14;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 return <TheatreRegisters/>;
}

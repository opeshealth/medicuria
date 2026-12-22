import {redirect} from "next/navigation";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
import {TheatreHelp} from "../../../../components/surgery-and-theatre/TheatreHelp";
export const generateMetadata=bilingualTitle("Theatre help · Medicuria","Aide du bloc · Medicuria");
export const dynamic="force-dynamic";
/** Drawn theatre page (13-theatre.html): Help, common tasks. The theatre module gate and role check stay in force. */
export default async function TheatreHelpRoute(){
 const access=(await loadShellState()).statuses.M14;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 return <TheatreHelp/>;
}

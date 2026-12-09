import {redirect} from "next/navigation";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";

/** A role with no programmes permission is sent back to its own workspace with the refusal notice; every programmes read is still authorised by its service. */
export default async function ProgrammesLayout({children}:{children:React.ReactNode}){
 if((await loadShellState()).statuses.programmes==="role")redirect("/workforce?refused=1");
 return children;
}

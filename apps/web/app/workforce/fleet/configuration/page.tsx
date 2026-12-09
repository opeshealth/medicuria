import {redirect} from "next/navigation";
import Configuration from "../../../../components/fleet/Configuration";
import {loadShellState} from "../../../../lib/app-shell/load-shell-state";

export const dynamic="force-dynamic";
/** System settings (M39-S06). Same screen gate as every other screen: a role that cannot open M39 returns to My work with the refusal notice. */
export default async function Page(){
 const access=(await loadShellState()).statuses.M39;
 if(access==="role"||access==="off")redirect("/workforce?refused=1");
 return <Configuration/>;
}

import {redirect} from "next/navigation";
import {AllRegisters} from "../../../components/registers/AllRegisters";
import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {loadShellState} from "../../../lib/app-shell/load-shell-state";
import {dashboardProfile} from "../../../lib/app-shell/role-nav.mjs";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {visible} from "../../../lib/registers/all-registers";
export const generateMetadata=bilingualTitle("All registers · Medicuria","Tous les registres · Medicuria");
/** The menus of the hospital director and of the acting director (role-nav.json). */
const DIRECTORS=["R38","R38A"];
/** One page that leads the hospital director to every register of the hospital. The server's answer decides which lines are shown; each page checks again. */
export default async function AllRegistersPage(){
 const state=await loadShellState();
 if(!DIRECTORS.includes(dashboardProfile(state.roleProfile)??""))redirect("/workforce?refused=1");
 return <AllRegisters open={visible(state.statuses,isNavigableStatus).map(x=>x.href)}/>;
}

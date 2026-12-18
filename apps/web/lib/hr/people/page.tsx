import {loadShellState} from "../../app-shell/load-shell-state";
import {bilingualTitle} from "../../app-shell/page-title";
import {PeopleScreen,type Screen} from "../../../components/hr/people/Screen";

export const dynamic="force-dynamic";
export const hrTitle=(en:string,fr:string)=>bilingualTitle(en+" · Medicuria",fr+" · Medicuria");
/** Server side of every drawn HR page: the role menu profile only chooses which drawn role to show; every read and command is still authorised by the HR service. */
export async function renderPeople(screen:Screen){
 const state=await loadShellState();
 return <PeopleScreen screen={screen} profile={state.roleProfile??null}/>;
}
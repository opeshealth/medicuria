/** Shared server page of the four blood bank addresses drawn in 16-blood-bank-mortuary.html (blood requests, discard register, donors and collection,
 * transfusion reactions). It checks that the session may open the blood bank before anything is drawn. */
import {redirect} from "next/navigation";
import {loadShellState} from "../../lib/app-shell/load-shell-state";
import {requestLanguage} from "../../lib/app-shell/request-language";
import {BloodDrawnPage,type BloodPage} from "./BloodDrawnPages";

const TITLES:Record<BloodPage,{en:string;fr:string}>={
 "discard-register":{en:"Discard register",fr:"Registre des éliminations"},"transfusion-reactions":{en:"Transfusion reactions",fr:"Réactions transfusionnelles"},
 "donors-and-collection":{en:"Donors and collection",fr:"Donneurs et prélèvements"},"blood-requests":{en:"Blood requests",fr:"Demandes de sang"}};
export async function bloodPageTitle(page:BloodPage){
 const lang=await requestLanguage();
 return {title:TITLES[page][lang==="fr"?"fr":"en"]+" · Medicuria"};
}
/**
 * Server frame of a drawn blood bank page (/workforce/blood-bank/<words>): a session that cannot open the blood bank goes back to its own
 * workspace with the plain refusal notice. A module still behind its gate is not redirected: the page says it is not switched on and
 * reads nothing else. Every read goes through /api/blood-bank/proxy, which re-authorises.
 */
export async function BloodPageRoute({page}:{page:BloodPage}){
 const shell=await loadShellState();
 if(shell.statuses.M15==="role")redirect("/workforce?refused=1");
 return <BloodDrawnPage page={page}/>;
}
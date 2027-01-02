import {confirmAccessible} from "../dashboards/kit";

/** Asks before something is ended that no button brings back (retire, withdraw, cancel, close): what it is, and what stops working. True only when
 * the person presses the action again; Escape and the other button change nothing. */
export const confirmEnding=(lang:"en"|"fr",action:string,what:string,stops:string):Promise<boolean>=>
 confirmAccessible(what+". "+stops,lang,{title:action,confirmLabel:action,cancelLabel:lang==="fr"?"Ne rien changer":"Change nothing",tone:"danger"});

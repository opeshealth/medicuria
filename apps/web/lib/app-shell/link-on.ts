"use client";
/**
 * May a link to this screen be shown? No only when the hospital switched off the module the screen belongs to: such a link would open a page that
 * says the module is off. A missing right is another question (viewer-access.ts, useMayRead), and an address that is no module's screen always answers yes.
 */
import {screenIdForHref} from "./workforce-routes.mjs";
import {useModuleOn,useModuleOpen} from "./viewer-access";

const MODULE=/^(M\d{2})-/;
/** "M11" of "M11-S02" or of the address of that screen; "" when no module owns it. */
export function moduleOfLink(target:string|null|undefined):string{
 const text=target??"";
 return MODULE.exec(text)?.[1]??MODULE.exec(text.startsWith("/")?screenIdForHref(text)??"":"")?.[1]??"";
}
/** For a screen ("M11-S02") or an address ("/workforce/..."). Without either the answer is yes. */
export function useLinkOn(target:string|null|undefined):boolean{return useModuleOn(moduleOfLink(target));}
/** As above, and also no when the person's job has no right in that module at all: for a link that could only lead to a refusal. */
export function useMayOpen(target:string|null|undefined):boolean{return useModuleOpen(moduleOfLink(target));}

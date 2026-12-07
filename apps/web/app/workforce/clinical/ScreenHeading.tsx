"use client";
import {screenLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";

/** The one page title of a screen whose content is a tab set: the same words as the sidebar label and the browser tab. */
export function ScreenHeading({screenId}:{screenId:string}){
 const [lang]=useShellLanguage();
 return <h1>{screenLabel(screenId,lang)}</h1>;
}

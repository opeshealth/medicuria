"use client";
/** Link to the first-day clinical set-up page (FirstDaySetup.tsx), placed on the settings pages of the jobs that prepare it. */
import {ClipboardCheck} from "lucide-react";
import Link from "next/link";
import {useContext} from "react";
import {ViewerAccess} from "../../lib/app-shell/viewer-access";
/**
 * The way in to First-day clinical set-up from a job's own settings page. The drawn menus stay exactly as the owner drew them, so this page is
 * never a menu line. The page itself checks who may open it, and each service decides what that person may read or do.
 */
export function FirstDayLink({lang}:{lang:"en"|"fr"}){
 return <p><Link className="button-secondary" href="/workforce/clinical/first-day-setup"><ClipboardCheck aria-hidden="true"/>{lang==="fr"?"Mise en service clinique":"First-day clinical set-up"}</Link></p>;
}

/**
 * The same way in on the home of a person whose second job is Medical director: the menu is that of the job given first, so nothing else leads there.
 * Shown only when the service said that this person may put the rules in force. It grants nothing.
 */
export function RulesInForceLink({lang}:{lang:"en"|"fr"}){
 return useContext(ViewerAccess)?.["read.rulesInForce"]==="available"?<FirstDayLink lang={lang}/>:null;
}

"use client";
/** Mounted once by app/layout.tsx: loads a style file again when its download was cut on a weak connection (lib/style-recovery.mjs). */
import {useEffect} from "react";
import {STYLE_WATCH_SCRIPT,watchStyles} from "../../lib/style-recovery.mjs";
/** Shows nothing: asks again for a style file whose download was cut. The script in the page starts at once; the effect covers the page once it runs. */
export function StyleRecovery(){
 useEffect(()=>watchStyles(document,window),[]);
 return <script data-style-watch="" suppressHydrationWarning dangerouslySetInnerHTML={{__html:STYLE_WATCH_SCRIPT}}/>;
}

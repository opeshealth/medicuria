"use client";
/**
 * Theatre "Notifications" (13-theatre.html noticesPage): the drawn list (When, Message, Priority, Open) with Settings and Mark all read. Open leads to
 * the shared notification page with that message chosen, because its history and the note a critical message needs are there.
 */
import {Dw13} from "../drawn/Dw13";
import {useMemo} from "react";
import {Dw,DwCtx} from "../dashboards/dw/dw";
import {NotificationsView} from "../dashboards/dw/dw-inbox";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";

export function TheatreNotices(){
 const [lang]=useShellLanguage();const L=lang==="fr"?"fr" as const:"en" as const;
 const ctx=useMemo(()=>({L,doc:()=>{}}),[L]);
 return <div lang={L} data-theatre-notices=""><DwCtx.Provider value={ctx}><Dw wrap={Dw13}>
  <NotificationsView openHref={id=>screenPath("M37-S01")+"?item="+encodeURIComponent(id)}/>
 </Dw></DwCtx.Provider></div>;
}

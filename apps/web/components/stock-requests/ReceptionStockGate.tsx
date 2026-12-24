"use client";
// The reception sheet before reception-kit, whose overrides must come after it.
import "../drawn/Dw4";
import type {ReactNode} from "react";
import dynamic from "next/dynamic";
import {useReceptionSettings} from "../dashboards/office/reception-kit";
import {useStockText} from "./shared";

const ReceptionStockOff=dynamic(()=>import("../dashboards/office/ReceptionStock").then(m=>m.ReceptionStockOff));

/**
 * The stock request pages for a receptionist obey the hospital setting m01.reception.stockRequestsScreen, as the menu item and the old address do.
 * HIDDEN: the page says it is switched off, and nothing of it is mounted, so nothing is read or offered. Until the setting is read the page waits.
 * Everyone else sees the page at once and the reception settings are not read. Presentation only: the stores service authorises every call.
 */
export function ReceptionStockGate({reception,children}:{reception:boolean;children:ReactNode}){
 return reception?<Gate>{children}</Gate>:<>{children}</>;
}
function Gate({children}:{children:ReactNode}){
 const {lang}=useStockText(),s=useReceptionSettings();
 if(s.loaded&&s.stockRequestsScreen!=="HIDDEN")return <>{children}</>;
 return <ReceptionStockOff lang={lang} known={!!s.loaded}/>;
}

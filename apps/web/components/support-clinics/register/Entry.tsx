"use client";
/** Picks the drawn screen for an address: the register, home, reports, notifications, help or settings. The record is addressed by ?record=. */
import {Suspense} from "react";
import {useSearchParams} from "next/navigation";
import {localiseDeep,useCurrencyCode} from "../../../lib/facility-currency";
import {Workspace} from "./Workspace";
import type {ActsName} from "../../../lib/app-shell/viewer-access";
import type {Conns,DrawnSpec,SettingToggle} from "./types";

export type EntryProps={
 dw:18|21;spec:DrawnSpec;conns:Conns;routes:Record<string,string>;slugs:Record<string,string>;
 /** The address segment (a slug), or a screen id. */
 slug:string;recordId?:string|null;role?:string|null;
 /** The signed-in person, greeted by name on My work. */
 user?:string|null;settingsWhy:readonly [string,string];
 /** Settings toggles a service stores, by row key; the other rows stay as drawn. */
 toggles?:Record<string,SettingToggle>;
 looks?:(screen:string)=>ActsName|null;
};
function Inner(p:EntryProps){
 const sp=useSearchParams();
 const spec=localiseDeep(p.spec,useCurrencyCode());
 const screen=p.slugs[p.slug]??p.slug;
 const record=p.recordId??sp?.get("record")??null;
 const role=p.role??sp?.get("role")??null;
 // The job in the address goes along to the next page: without it a record would not know whose steps to offer.
 const kept=sp?.get("role");
 const href=(s:string,rec?:string)=>{const q=[kept?"role="+encodeURIComponent(kept):"",rec?"record="+encodeURIComponent(rec):""].filter(Boolean).join("&");return (p.routes[s]??"/workforce")+(q?"?"+q:"");};
 return <Workspace dw={p.dw} spec={spec} conns={p.conns} screen={screen} recordId={record} role={role} press={sp?.get("do")??null} about={sp?.get("for")??null} user={p.user} href={href} settingsWhy={p.settingsWhy} toggles={p.toggles} looks={p.looks}/>;
}
export function DrawnEntry(p:EntryProps){
 return <Suspense fallback={null}><Inner {...p}/></Suspense>;
}
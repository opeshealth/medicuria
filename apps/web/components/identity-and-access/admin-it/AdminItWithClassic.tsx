"use client";
/**
 * The drawn administration and IT screen with the working screen it replaces kept under it. A server page cannot hand a function to the client
 * AdminItFromAddress, so it hands the old screen here as `classic` and names the drawn pages (`classicOn`) it belongs under; "all" means every page of the screen.
 * The old screen keeps every function; only its own heading is hidden (kept for screen readers), so the drawn heading is the one page heading.
 * The old screen sits under its own labelled divider so it reads as a separate part of the page, not a second copy of the drawn one.
 */
import type {ReactNode} from "react";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {AdminItFromAddress} from "./AdminItScreen";
import css from "./admin-it.module.css";
import {UnderDrawnHeading} from "../Drawn15";

export function AdminItWithClassic({screenId,profile,classic,classicOn="all",label}:{screenId:string;profile?:string|null;classic?:ReactNode;classicOn?:readonly string[]|"all";label?:string}){
 const [shell]=useShellLanguage();
 const title=shell==="fr"?"Formulaires en usage aujourd’hui":"Forms in use today";
 const note=shell==="fr"?"Ces formulaires enregistrent encore les changements, sous la page ci-dessus.":"These forms still save the changes, below the page above.";
 return <AdminItFromAddress screenId={screenId} profile={profile}
  below={classic?page=>classicOn==="all"||classicOn.includes(page)?<section className={css.classic} aria-label={label??title}>
   <div className={css.classicBand}><b>{title}</b><span>{note}</span></div><UnderDrawnHeading>{classic}</UnderDrawnHeading></section>:null:undefined}/>;
}

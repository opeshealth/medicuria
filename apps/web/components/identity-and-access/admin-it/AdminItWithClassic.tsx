"use client";
/**
 * The drawn administration and IT screen with the working screen it replaces kept behind the button "Other forms". A server page cannot hand a function to the client
 * AdminItFromAddress, so it hands the old screen here as `classic` and names the drawn pages (`classicOn`) it belongs under; "all" means every page of the screen.
 * The old screen keeps every function; only its own heading is hidden (kept for screen readers), so the drawn heading is the one page heading.
 * The old screen is closed until that button opens it (OlderForms.tsx), so the page shows what the drawing shows and nothing twice.
 */
import type {ReactNode} from "react";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {AdminItFromAddress,type Person} from "./AdminItScreen";
import {OlderForms} from "./OlderForms";

export function AdminItWithClassic({screenId,profile,user,job,classic,classicOn="all",label}:Person&{screenId:string;classic?:ReactNode;classicOn?:readonly string[]|"all";label?:string}){
 const [shell]=useShellLanguage();
 return <AdminItFromAddress screenId={screenId} profile={profile} user={user} job={job}
  below={classic?page=>classicOn==="all"||classicOn.includes(page)?<OlderForms lang={shell==="fr"?"fr":"en"} label={label}>{classic}</OlderForms>:null:undefined}/>;
}

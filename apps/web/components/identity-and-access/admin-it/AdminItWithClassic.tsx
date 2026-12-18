"use client";
/**
 * The drawn administration and IT screen with the working screen it replaces kept under it. A server page cannot hand a function to the client
 * AdminItFromAddress, so it hands the old screen here as `classic` and names the drawn pages (`classicOn`) it belongs under; "all" means every page of the screen.
 */
import type {ReactNode} from "react";
import {AdminItFromAddress} from "./AdminItScreen";

export function AdminItWithClassic({screenId,profile,classic,classicOn="all",label}:{screenId:string;profile?:string|null;classic?:ReactNode;classicOn?:readonly string[]|"all";label?:string}){
 return <AdminItFromAddress screenId={screenId} profile={profile}
  below={classic?page=>classicOn==="all"||classicOn.includes(page)?<section aria-label={label??"Current forms"}>{classic}</section>:null:undefined}/>;
}

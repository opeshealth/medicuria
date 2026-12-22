"use client";
// Chooses the drawn support home of a work area and loads only that drawing's code and stylesheet. The server still renders it, styled.
import dynamic from "next/dynamic";
import {supportHomeFor,type HomeSpec} from "./area-homes";

type Props={workArea?:string|null;user?:string|null};
const SupportHome16=dynamic(()=>import("./SupportHome16").then(m=>m.SupportHome16));
const SupportHome17=dynamic(()=>import("./SupportHome17").then(m=>m.SupportHome17));
const SupportHome18=dynamic(()=>import("./SupportHome18").then(m=>m.SupportHome18));
const SupportHome19=dynamic(()=>import("./SupportHome19").then(m=>m.SupportHome19));
const HOMES={16:SupportHome16,17:SupportHome17,18:SupportHome18,19:SupportHome19} satisfies Record<HomeSpec["dw"],unknown>;

export function SupportHome({workArea,user}:Props){
 const spec=supportHomeFor(workArea);
 if(!spec)return null;
 const Home=HOMES[spec.dw];
 return <Home workArea={workArea} user={user}/>;
}

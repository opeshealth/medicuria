"use client";
// The access forms, each loaded only when its screen is shown: M33Workstation is server code, where Next.js does not split next/dynamic.
import dynamic from "next/dynamic";

export const GrantAdminWorkbench=dynamic(()=>import("./GrantAdminWorkbench").then(m=>m.GrantAdminWorkbench));
export const ScreensWorkbench=dynamic(()=>import("./ScreensWorkbench").then(m=>m.ScreensWorkbench));
export const PractitionerRegistry=dynamic(()=>import("../signing/PractitionerRegistry").then(m=>m.PractitionerRegistry));

"use client";
// The administration and IT screens, loaded only when one is shown: server pages import this file, because Next.js splits next/dynamic only in client files.
import dynamic from "next/dynamic";

export const AdminItWithClassic=dynamic(()=>import("./AdminItWithClassic").then(m=>m.AdminItWithClassic));

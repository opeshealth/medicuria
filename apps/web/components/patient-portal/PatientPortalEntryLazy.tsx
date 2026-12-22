"use client";
// The patient portal, loaded only when it is shown: a staff address that can lead to it must not carry the portal's code and stylesheet.
import dynamic from "next/dynamic";

export const PatientPortalEntry=dynamic(()=>import("./PatientPortalEntry").then(m=>m.PatientPortalEntry));

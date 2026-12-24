"use client";
// The administration and IT screens, loaded only when one is shown: server pages import this file, because Next.js splits next/dynamic only in client files.
import dynamic from "next/dynamic";

export const StaffPageFromAddress=dynamic(()=>import("./AdminItScreen").then(m=>m.StaffPageFromAddress));
export const HospitalSettings=dynamic(()=>import("./HospitalSettings").then(m=>m.HospitalSettings));
export const PharmacyRequestsPage=dynamic(()=>import("./PharmacyRequests").then(m=>m.PharmacyRequestsPage));
export const AdminItWithClassic=dynamic(()=>import("./AdminItWithClassic").then(m=>m.AdminItWithClassic));

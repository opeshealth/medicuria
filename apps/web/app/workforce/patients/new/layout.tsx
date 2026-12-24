/** Title of the new patient registration page. */
import type {ReactNode} from "react";
import {bilingualTitle} from "../../../../lib/app-shell/page-title";
export const generateMetadata=bilingualTitle("New patient registration · Medicuria","Enregistrement d’un nouveau patient · Medicuria");
export default function NewPatientLayout({children}:{children:ReactNode}){return <>{children}</>;}

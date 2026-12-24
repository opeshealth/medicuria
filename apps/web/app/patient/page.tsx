/** Short address for patients: leads to the patient portal. */
import {redirect} from "next/navigation";
export const dynamic = "force-static";
export default function PatientEntry(){redirect("/portal/patient");}

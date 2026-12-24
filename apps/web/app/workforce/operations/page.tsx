import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {redirect} from "next/navigation";
export const generateMetadata=bilingualTitle("Operations modules · Medicuria","Services généraux · Medicuria");
/** Preserve the existing entry bookmark and continue in the ordinary workspace. */
export default function OperationsWorkspaceEntry(){redirect("/workforce");}

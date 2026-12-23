import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export const generateMetadata=bilingualTitle("Mortuary register · Medicuria","Registre de la morgue · Medicuria");
/** Preserve the existing entry bookmark and continue in the ordinary workspace. */
export default function MortuaryWorkspaceEntry(){redirect(screenPath("M27-S01"));}

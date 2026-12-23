/** Address of the area: it opens the first screen. */
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function PatientsHome(){redirect(screenPath("M01-S01"));}

/** Address of the area: it opens the first screen. */
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function SpecialtiesIndex(){redirect(screenPath("M17-S01"));}

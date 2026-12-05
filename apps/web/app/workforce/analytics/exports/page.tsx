import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM28Screen5(){
 redirect(screenPath("M28-S05"));
}

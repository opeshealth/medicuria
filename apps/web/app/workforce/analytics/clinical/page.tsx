import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM28Screen2(){
 redirect(screenPath("M28-S02"));
}

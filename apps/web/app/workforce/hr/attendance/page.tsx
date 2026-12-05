import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM24Screen4(){
 redirect(screenPath("M24-S04"));
}

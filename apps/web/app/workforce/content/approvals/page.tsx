import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM30Screen4(){
 redirect(screenPath("M30-S04"));
}

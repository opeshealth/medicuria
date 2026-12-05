import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM30Screen2(){
 redirect(screenPath("M30-S02"));
}

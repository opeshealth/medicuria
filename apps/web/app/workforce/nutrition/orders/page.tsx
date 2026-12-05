import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM26Screen2(){
 redirect(screenPath("M26-S02"));
}

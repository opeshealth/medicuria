import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM24Screen5(){
 redirect(screenPath("M24-S05"));
}

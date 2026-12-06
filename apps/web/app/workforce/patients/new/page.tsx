import {redirect} from "next/navigation";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";

export default function LegacyRedirectPage(){
 redirect(screenPath("M01-S02"));
}

/** Older address, kept so that saved links work. It leads to the screen in use. */
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM30Screen2(){
 redirect(screenPath("M30-S02"));
}

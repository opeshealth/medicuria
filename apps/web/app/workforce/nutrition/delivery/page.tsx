/** Older address, kept so that saved links work. It leads to the screen in use. */
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM26Screen4(){
 redirect(screenPath("M26-S04"));
}

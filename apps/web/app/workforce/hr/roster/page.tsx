import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM24Screen3(){
 redirect(screenPath("M24-S03"));
}

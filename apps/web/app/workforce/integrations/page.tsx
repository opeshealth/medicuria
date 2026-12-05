import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function IntegrationLegacyHub(){
 redirect(screenPath("M35-S01"));
}

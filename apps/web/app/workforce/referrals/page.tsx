import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function ReferralLegacyHub(){
 redirect(screenPath("M16-S01"));
}

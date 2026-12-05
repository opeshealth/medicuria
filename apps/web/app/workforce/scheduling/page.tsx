import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function SchedulingLegacyHub(){
 redirect(screenPath("M02-S01"));
}

import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function LegacyM30Screen1(){
 redirect(screenPath("M30-S01"));
}

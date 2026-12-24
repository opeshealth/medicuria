/** Older address, kept so that saved links work. It leads to the screen in use. */
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {redirect} from "next/navigation";
export default function BloodBankHub(){redirect(screenPath("M15-S01"));}

import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import { redirect } from "next/navigation";

export default function Page() {
  redirect(screenPath("M38-S01"));
}

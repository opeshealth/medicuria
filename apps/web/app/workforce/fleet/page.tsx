import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import { redirect } from "next/navigation";

export default function Page() {
  redirect(screenPath("M39-S01"));
}

import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import { redirect } from "next/navigation";

export default function Page() {
  redirect(screenPath("M34-S01"));
}

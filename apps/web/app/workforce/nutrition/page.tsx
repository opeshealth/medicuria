/** Address of the area: it opens the first screen. */
import {bilingualTitle} from "../../../lib/app-shell/page-title";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import { redirect } from "next/navigation";

export const generateMetadata=bilingualTitle("Nutrition and dietetics · Medicuria","Nutrition et diététique · Medicuria");

export default function Page() {
  redirect(screenPath("M26-S01"));
}

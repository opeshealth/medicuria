import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import { redirect } from "next/navigation";

export const metadata={title:"Nutrition and dietetics · Medicuria"};

export default function Page() {
  redirect(screenPath("M26-S01"));
}

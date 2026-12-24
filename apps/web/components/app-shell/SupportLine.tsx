"use client";
/** The hospital's support contact on every Help page, from the hospital settings. Shown by the app shell and the doctor's Help. When no contact is set,
 * only a person who may set it is told where. */
import {LifeBuoy} from "lucide-react";
import Link from "next/link";
import {useFacilityProfile} from "../../lib/facility-profile";
import {NEUTRAL_PROFILE} from "../../lib/facility-configuration/facility-settings";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import styles from "./app-shell.module.css";

/** Every job's Help page has an address that says so: its own page, or a view, tab or desk page of the job's workspace. */
export function isHelpAddress(href:string):boolean{
 const url=new URL(href,"https://medicuria.invalid"),last=url.pathname.split("/").filter(Boolean).pop();
 return last==="help"||last==="help-and-support"||["view","tab","desk"].some(key=>url.searchParams.get(key)==="help");
}
/**
 * Whom to call, at the foot of every Help page: the hospital's own telephone number, a setting of the hospital profile (m29.facilityProfile.phone).
 * Without one nothing is shown and nothing is made up; only a person who may change the hospital settings is told where to enter it.
 */
export function SupportLine({lang,maySet}:{lang:"en"|"fr";maySet:boolean}){
 const profile=useFacilityProfile(),phone=profile.values.phone?.trim(),fr=lang==="fr";
 if(phone)return <p className={styles.supportLine} data-support-line=""><LifeBuoy size={20} aria-hidden="true"/><span>{fr?"Besoin d’aide ? Appelez l’hôpital au ":"Need help? Call the hospital on "}<a href={"tel:"+phone.replace(/[^+\d]/g,"")}>{phone}</a>{fr?" et demandez l’assistance informatique.":" and ask for IT support."}</span></p>;
 // Not read yet, or not readable: that is not the same as an empty setting.
 if(!maySet||profile===NEUTRAL_PROFILE)return null;
 return <p className={styles.supportLine} data-support-line="unset"><LifeBuoy size={20} aria-hidden="true"/><span>{fr?"Aucun numéro à appeler n’est enregistré, donc les pages d’aide n’en montrent pas. Saisissez « Téléphone sur les impressions et dans l’aide » dans ":"No number to call is saved, so the Help pages show none. Enter “Telephone on prints and in Help” in "}
  <Link href={screenPath("M29-S01")}>{fr?"Paramètres de l’hôpital":"Hospital settings"}</Link>.</span></p>;
}

import {CircleAlert} from "lucide-react";
import styles from "./standard-values.module.css";

/** Said wherever a priority is given or shown while the hospital has confirmed no list of its own: the published standard levels are in use (V1670). */
export const STANDARD_VALUES=Object.freeze({
 en:"Priorities: standard values, to be confirmed by the medical director.",
 fr:"Priorités : valeurs standard, à confirmer par le directeur médical."});
export function StandardValuesNote({show,lang}:{show:boolean;lang:"en"|"fr"}){
 return show?<p className={styles.note} role="note" data-standard-values=""><CircleAlert aria-hidden="true"/>{STANDARD_VALUES[lang]}</p>:null;
}

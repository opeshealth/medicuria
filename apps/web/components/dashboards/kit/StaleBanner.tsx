"use client";
/** Shared "someone else changed this" banner (SY-14), same wording as the allergy screen, EN/FR. Logic lives in ./stale.ts. */
import {TriangleAlert} from "lucide-react";
import css from "./kit.module.css";
import {STALE_TEXT} from "./stale";
export {STALE_CODES,STALE_TEXT,isStale} from "./stale";

export function StaleBanner({lang,show}:{lang:"en"|"fr";show:boolean}){
 if(!show)return null;
 return <p role="alert" className={css.staleBanner} data-conflict><TriangleAlert aria-hidden="true"/> {STALE_TEXT[lang]}</p>;
}
export default StaleBanner;

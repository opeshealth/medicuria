"use client";
import {StateMessage} from "../dashboards/kit";
import {consentWords} from "../../lib/triage/consent-unanswered.mjs";

/** Says that patients are missing from the list because the consent check does not answer, with "Try again". Nothing when none is missing. */
export function ConsentCheckNotice({count,lang,onRetry}:{count:number;lang:"en"|"fr";onRetry:()=>void}){
 return count>0?<div data-consent-unanswered={count}><StateMessage kind="unavailable" message={consentWords(count,lang)} onRetry={onRetry} lang={lang}/></div>:null;
}

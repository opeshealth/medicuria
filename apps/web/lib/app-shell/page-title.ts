import type {Metadata} from "next";
import {requestLanguage} from "./request-language";

/**
 * Browser-tab title in the language of the request (audit I18N-08). The root layout already reads the request language,
 * so this adds no new dynamic rendering. The extra fields (robots, referrer, description) are kept as given.
 */
export function bilingualTitle(en:string,fr:string,extra:Metadata={}):()=>Promise<Metadata>{
 return async()=>({...extra,title:(await requestLanguage())==="fr"?fr:en});
}

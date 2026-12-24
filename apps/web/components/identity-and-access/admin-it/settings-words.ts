/** The words of the sign-in and access settings: the name of a setting and its value, for the drawn Settings page and for "Awaiting approval". */
import {SHARED_ROWS} from "./shared-rows.ts";
export {SHARED_ROWS};
import {SPEC} from "../../../lib/identity-and-access/admin-it/spec.ts";
import {bi,type Lang} from "../../../lib/identity-and-access/admin-it/model.ts";
import type {SettingRow,SettingSection} from "../../../lib/identity-and-access/admin-it/spec-types.ts";

export type SettingUnit=string|readonly [string,string]|undefined;
export const unitWord=(u:SettingUnit,lang:Lang)=>u?(typeof u==="string"?u:bi(u,lang)):"";
/** Values that are edited on the hospital settings page only are named here too, never by their key. */
const ELSEWHERE:Record<string,readonly [string,string]>={unl:["Wrong PINs at the lock screen","Mauvais codes PIN à l’écran verrouillé"],rcm:["Minutes a recovery code works","Durée d’un code de récupération (minutes)"],
 rcs:["A supervisor may issue a recovery code","Un superviseur peut donner un code de récupération"],rci:["The IT desk may issue a recovery code","L’informatique peut donner un code de récupération"],
 epr:["PIN again before emergency access","Code PIN redemandé avant l’accès d’urgence"],sp:["A settings change needs a second person","Un changement de paramètre exige une seconde personne"]};
/** A setting made after the drawing: it stands under the emergency access minutes, in the same section. */
const DIRECTOR_REVIEWS:SettingRow={k:"drv",type:"select",label:["The hospital director may review emergency accesses","Le directeur de l’hôpital peut examiner les accès d’urgence"],
 opts:[["true","Yes","Oui"],["false","No","Non"]],help:["Never an access of their own.","Jamais un accès de sa propre part."]};
/** The sections of the page. The added row shows only when the service sends its value, so an older service gets no row it cannot keep. */
export function settingSections(values:Readonly<Record<string,string>>|undefined):SettingSection[]{
 if(values?.drv===undefined)return SPEC.settings;
 return SPEC.settings.map(x=>x.rows.some(r=>r.k==="ema")?{...x,rows:x.rows.flatMap(r=>r.k==="ema"?[r,DIRECTOR_REVIEWS]:[r])}:x);
}
export const sharedRow=(k:string)=>k==="tz"||k==="lang"?SHARED_ROWS[k]:null;
const rowOf=(k:string)=>k===DIRECTOR_REVIEWS.k?DIRECTOR_REVIEWS:SPEC.settings.flatMap(x=>x.rows).find(r=>r.k===k);
export function settingLabel(k:string,lang:Lang):string{
 const r=rowOf(k);
 return r?bi(r.label,lang):Object.hasOwn(ELSEWHERE,k)?bi(ELSEWHERE[k],lang):k;
}
export function settingValue(k:string,v:string|undefined,lang:Lang):string{
 if(v==null||v==="")return "—";
 if(Object.hasOwn(ELSEWHERE,k)&&(v==="true"||v==="false"))return v==="true"?(lang==="fr"?"Oui":"Yes"):(lang==="fr"?"Non":"No");
 const r=rowOf(k),o=r?.opts?.find(x=>x[0]===v),unit=unitWord(r?.unit,lang);
 return o?o[lang==="fr"&&o[2]?2:1]!:v+(unit?" "+unit:"");
}
/** What the identity service answers when it refuses a proposal or a decision. */
const REFUSED:Record<string,readonly [string,string]>={
 maker_checker_required:["Another person must approve: you proposed this change.","Une autre personne doit approuver : vous avez proposé ce changement."],
 change_waiting:["A change is already waiting for a second person.","Un changement attend déjà une seconde personne."],
 invalid_value:["A value is outside the allowed range.","Une valeur est hors des limites permises."],
 stale_version:["Another person has just changed this value. The page now shows the new one.","Une autre personne vient de modifier cette valeur. La page montre maintenant la nouvelle."],
 nothing_changed:["Nothing changed.","Rien n’a changé."],
 reason_required:["Say why you are changing it (5 to 300 characters).","Indiquez le motif (5 à 300 caractères)."],
 authority_denied:["Your job does not allow this.","Votre poste ne permet pas cette action."],
 forbidden:["Your job does not allow this.","Votre poste ne permet pas cette action."],
 offline:["Offline: nothing was sent.","Hors ligne : rien n’a été envoyé."]};
export const settingRefusal=(code:string,lang:Lang)=>bi(REFUSED[code]??["The service did not answer. Nothing was changed; try again.","Le service n’a pas répondu. Rien n’a été modifié ; réessayez."],lang);

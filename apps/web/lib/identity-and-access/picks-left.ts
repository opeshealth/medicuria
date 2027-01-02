/**
 * Said before somebody's job or account ends: the decisions for which the hospital picked jobs that nobody else holds. The identity service answers
 * (GET staff-picks); it is a warning only and never stops the step.
 */
import {call,type Result} from "./client.ts";

export type PickKind="account"|"job"|"staff";
export type LeftWithout={key:string;name_en:string;name_fr:string};
const STAFF_ID=/^[A-Z]{2,6}-[0-9]{6}-[0-9]$/;

/** The warning in words; null when nothing is left without anybody. An unread answer is said, never taken for "nobody is missing". */
export function picksLeftWords(r:Result<{leftWithout:LeftWithout[]}>,fr:boolean):string|null{
 if(!r.ok||!Array.isArray(r.data?.leftWithout))return fr?"Il n’a pas pu être vérifié si des décisions resteraient sans personne. Vous pouvez continuer.":"It could not be checked whether any decision would be left without anybody. You can go on.";
 const names=r.data.leftWithout.map(x=>fr?x.name_fr:x.name_en);
 if(!names.length)return null;
 return fr?`Attention : ensuite, plus personne n’occupera un des postes choisis pour : ${names.join(" ; ")}. Vous pouvez continuer. Attribuez un de ces postes à quelqu’un d’autre, ou choisissez un autre poste dans les paramètres.`
  :`Take note: after this, nobody holds one of the jobs picked for: ${names.join("; ")}. You can go on. Give somebody else one of these jobs, or pick another job in the settings.`;
}
export async function picksLeft(kind:PickKind,ref:string,fr:boolean):Promise<string|null>{
 // Somebody without a staff ID of the sign-in has no account, so nothing ends with them.
 if(kind==="staff"&&!STAFF_ID.test(ref))return null;
 return picksLeftWords(await call<{leftWithout:LeftWithout[]}>("GET","staff-picks/"+kind+"/"+encodeURIComponent(ref),{base:"/api/identity-and-access/workforce/"}),fr);
}

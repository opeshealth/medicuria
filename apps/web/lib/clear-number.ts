/**
 * A dose or a quantity written like a thousand. "1.000" is one thousand to one reader and one to another, so it is never guessed: the person is asked to
 * write it again. Only the writing is looked at, never whether the number is a good one. "0.125", "0.5", "2.5", "1.25" and "12.5" are clear.
 */
const THOUSAND=/^([1-9][0-9]{0,2})[.,\s]([0-9]{3})$/;
/** The question to show, or null when the number is clear. */
export function askClearNumber(typed:string|null|undefined,fr:boolean):string|null{
 const m=THOUSAND.exec((typed??"").trim());
 if(!m)return null;
 const large=m[1]+m[2],rest=m[2].replace(/0+$/,"");
 if(!rest)return fr?`Vouliez-vous dire ${large} ou ${m[1]} ? Écrivez-le sans point.`:`Did you mean ${large} or ${m[1]}? Write it without a point.`;
 // Three real decimals ("1.125") are written with a fourth figure, so that a true dose can always be entered.
 const small=m[1]+"."+(rest.length<3?rest:rest+"0");
 return fr?`Vouliez-vous dire ${large} ou ${small} ? Écrivez l’un des deux.`:`Did you mean ${large} or ${small}? Write one of the two.`;
}

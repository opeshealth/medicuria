/** Printed labels in English and French. A label without a French text is printed in English and marked as such. */
import french from "./print-fr.json";
import "./print-marks.css";
import {formReference} from "../../lib/app-shell/workforce-routes.mjs";

type Locale="en"|"fr";
const MARK={sample:{en:"SAMPLE · NOT VALID",fr:"MODÈLE · NON VALIDE"},preview:{en:"PREVIEW · NOT VALID",fr:"APERÇU · NON VALIDE"}};

/** French wording of a printed label, or null while none has been drafted. Every entry is in docs/certification/FRENCH_REVIEW_QUEUE.json. */
export function frenchText(text:string):string|null{return (french as Record<string,string>)[text]??null;}
/** A printed label in the chosen language. Text without a French draft stays English and is marked as English. */
export function PrintText({text,locale}:{text:string;locale:Locale}){
 if(locale==="en")return <>{text}</>;
 const fr=frenchText(text);
 return fr===null?<span lang="en">{text}</span>:<>{fr}</>;
}
/** First child of a .print-marked document that is not validly issued: repeated by the browser at the top of every printed page.
 * Both languages are always present, because a detached page reaches readers of either. */
export function PrintMark({id,title,titleFr,locale,kind="sample",reference}:{id:string;title:string;titleFr?:string;locale:Locale;kind?:keyof typeof MARK;reference?:string|null}){
 const other:Locale=locale==="fr"?"en":"fr";
 return <div className="print-mark"><div><strong><span>{MARK[kind][locale]}</span> / <span lang={other}>{MARK[kind][other]}</span></strong><span>{formReference(id)&&formReference(id)+" · "}{titleFr&&locale==="fr"?titleFr:<PrintText text={title} locale={locale}/>}{reference?" · "+reference:""}</span></div></div>;
}

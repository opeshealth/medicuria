/**
 * Safety-screening questions of an approved imaging screening protocol (governed content, M12). Shared by the imaging workspace and the
 * consultation order drawer so both ask exactly the questions the service will check (audit W3-02): nothing here invents a question or an answer.
 * Content shapes: {"questions":[ "code" | {code, en?, fr?, label?, text?, question?} ]}, or a map whose keys are the question codes.
 * In the map shape "title" and "source" describe the protocol (its name, and where its wording comes from): they are never questions. They were shown
 * as two required boxes, "X-ray screening" and "Standard default, to be confirmed by the hospital" (launch test of 28 December 2026, D16). The
 * imaging service reads the content the same way (ImagingJdbc.screeningQuestionCodes).
 */
export type ScreeningQuestion={code:string;label:string};
/** Keys that describe a protocol and are never asked. */
export const DESCRIBES_PROTOCOL:readonly string[]=["title","source"];
export const SCREEN_OUTCOMES=["CLEARED","NOT_CLEARED","UNKNOWN","REFERRED_TO_REVIEWER"] as const;
/** A question about pregnancy, found by its code or its wording; it is answered with Yes, No or Not known (the service looks for the same words). */
export const asksPregnancy=(q:ScreeningQuestion)=>/pregnan|grossesse|enceinte/i.test(q.code+" "+q.label);
export const PREGNANCY_ANSWERS:readonly [string,string,string][]=[["NO","No, or does not apply","Non, ou sans objet"],["YES","Yes","Oui"],["UNKNOWN","Not known","Inconnu"]];
/** Cleared although the patient is, or may be, pregnant: the doctor writes why. */
export const needsPregnancyReason=(questions:readonly ScreeningQuestion[],answers:Record<string,string>,outcome:string)=>outcome==="CLEARED"&&questions.some(q=>asksPregnancy(q)&&["YES","UNKNOWN"].includes(answers[q.code]??""));
export function protocolQuestions(content:Record<string,unknown>|undefined,lang:"en"|"fr"):ScreeningQuestion[]{
 const label=(v:unknown,fallback:string)=>{
  if(typeof v==="string"&&v.trim())return v;
  if(v&&typeof v==="object"){const o=v as Record<string,unknown>;for(const k of [lang,"en","label","text","question"])if(typeof o[k]==="string"&&o[k])return o[k] as string;}
  return fallback.replaceAll("_"," ");
 };
 const list=content?.questions;
 if(Array.isArray(list))return list.flatMap((q,i)=>{const code=typeof q==="string"?q:q&&typeof q==="object"&&typeof (q as Record<string,unknown>).code==="string"?(q as Record<string,string>).code:"Q"+(i+1);return [{code,label:label(q,code)}];});
 return Object.entries(content??{}).filter(([code])=>!DESCRIBES_PROTOCOL.includes(code)).map(([code,v])=>({code,label:label(v,code)}));
}

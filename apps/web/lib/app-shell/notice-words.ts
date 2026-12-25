/** The words the reception drawing puts under a notification (4-reception.html): "Today 08:52 · Message · Urgent". Used by the bell and by the
 * Notifications page, so both always say the same. */
import {facilityToday,facilityZone,showTime} from "../facility-profile";
import {facilityDay} from "../facility-format";

/** "Today 08:52", or "4 Dec 08:52" for another day, on the hospital's clock. "—" when the server sent no time. */
export function noticeWhen(at:string|null|undefined,lang:"en"|"fr"):string{
 const day=at?facilityDay(at,facilityZone()):"";
 if(!at||!day)return "—";
 const noon=new Date(day+"T12:00:00Z");
 const words=day===facilityToday()?(lang==="fr"?"Aujourd’hui":"Today"):noon.getUTCDate()+" "+new Intl.DateTimeFormat(lang,{month:"short",timeZone:"UTC"}).format(noon);
 return words+" "+showTime(at,{part:"time"});
}
const KINDS:Record<string,{en:string;fr:string}>={"staff-message":{en:"Message",fr:"Message"},"staff-reply":{en:"Reply",fr:"Réponse"},
 // Laboratory hand-offs (LabNotificationRelay, clinical-core).
 "M11_CRITICAL_RESULT":{en:"Critical laboratory result",fr:"Résultat de laboratoire critique"},"M11_CRITICAL_ESCALATED":{en:"Critical laboratory result not acknowledged",fr:"Résultat critique sans accusé de réception"},
 "M11_ORDER_RETURNED":{en:"Laboratory request returned",fr:"Demande de laboratoire renvoyée"},"M11_SPECIMEN_REJECTED":{en:"Laboratory sample rejected",fr:"Échantillon rejeté"},
 "M11_OUTSIDE_RESULT":{en:"Outside laboratory result",fr:"Résultat d’un laboratoire extérieur"},"M11_REPORT_RELEASED":{en:"Laboratory report released",fr:"Compte rendu d’analyse rendu"},"M11_REPORT_AMENDED":{en:"Laboratory report corrected",fr:"Compte rendu d’analyse corrigé"},
 "M11_ANALYSER_FAULT":{en:"Analyser fault",fr:"Panne d’automate"}};
/** The kind of a notification from its template reference; an unknown one is shown by its reference with spaces, a missing one is empty. */
export function noticeKind(ref:string|null|undefined,lang:"en"|"fr"):string{
 return ref?KINDS[ref]?.[lang]??ref.replace(/[-_]+/g," "):"";
}
/** "Critical" or "Urgent", empty for anything else: the raw severity code is never shown. */
export function noticeSeverity(severity:string|null|undefined,lang:"en"|"fr"):string{
 return severity==="CRITICAL"?(lang==="fr"?"Critique":"Critical"):severity==="HIGH"||severity==="URGENT"?"Urgent":"";
}

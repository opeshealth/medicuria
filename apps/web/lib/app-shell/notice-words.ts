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
const KINDS:Record<string,{en:string;fr:string}>={"staff-message":{en:"Message",fr:"Message"},"staff-reply":{en:"Reply",fr:"Réponse"},"system":{en:"Notice",fr:"Avis"},
 // Laboratory hand-offs (LabNotificationRelay, clinical-core).
 "M11_CRITICAL_RESULT":{en:"Critical laboratory result",fr:"Résultat de laboratoire critique"},"M11_CRITICAL_ESCALATED":{en:"Critical laboratory result not acknowledged",fr:"Résultat critique sans accusé de réception"},
 "M11_ORDER_RETURNED":{en:"Laboratory request returned",fr:"Demande de laboratoire renvoyée"},"M11_SPECIMEN_REJECTED":{en:"Laboratory sample rejected",fr:"Échantillon rejeté"},
 "M11_OUTSIDE_RESULT":{en:"Outside laboratory result",fr:"Résultat d’un laboratoire extérieur"},"M11_REPORT_RELEASED":{en:"Laboratory report released",fr:"Compte rendu d’analyse rendu"},"M11_REPORT_AMENDED":{en:"Laboratory report corrected",fr:"Compte rendu d’analyse corrigé"},
 "M11_ANALYSER_FAULT":{en:"Analyser fault",fr:"Panne d’automate"}};
/** The kind of a notification from its template reference; an unknown one is shown by its reference with spaces, a missing one is empty. */
export function noticeKind(ref:string|null|undefined,lang:"en"|"fr"):string{
 return ref?KINDS[ref]?.[lang]??ref.replace(/[-_]+/g," "):"";
}
/** Words only a French text has: an accent, a small French word, a space before a colon, or a word of our own notices that has none of these. */
const FRENCH=/[éèêàâçùûîôœ]|(^|[\s’'])(le|la|les|de|des|du|une?|votre|vos|pour|pas|sur|sans|par|en|au|aux|est|leur|alerte|relancer|complet|incomplet)([\s’']|$)| : /i;
/** Labels the services write before a value ("Due / Échéance : 3 Jan"). The value stands once, so only the label is chosen. */
const LABELS:[RegExp,string,string][]=([["Reason / Motif","Reason","Motif"],["Due / Échéance","Due","Échéance"],["Answer before / Répondre avant","Answer before","Répondre avant"],
 ["Answer / Réponse","Answer","Réponse"],["Report / Rapport","Report","Rapport"],["Director's account / Compte du directeur","Director's account","Compte du directeur"],
 ["Stock to destroy / Stock à détruire","Stock to destroy","Stock à détruire"],["Incident / Incident","Incident","Incident"],["Place / Lieu","Place","Lieu"],
 ["Casualties expected / Victimes attendues","Casualties expected","Victimes attendues"],
 ["Price asked, in the smallest unit of the currency / Prix demandé, dans la plus petite unité de la monnaie","Price asked, in the smallest unit of the currency","Prix demandé, dans la plus petite unité de la monnaie"]
 ] as const).map(([both,en,fr])=>[new RegExp("(^|· |\\. |\\n)"+both+" ?: ","g"),"$1"+en+": ","$1"+fr+" : "]);
/** The same for a number or dates that follow without a colon. */
const LEADS:[RegExp,string,string][]=[[/^Stock request \/ Demande de stock /,"Stock request ","Demande de stock "],[/^Laboratory analyser fault: /,"Laboratory analyser fault: ","Panne d’un automate du laboratoire : "],[/^Laboratory analyser out of service: /,"Laboratory analyser out of service: ","Automate du laboratoire hors service : "],
 [/^From \/ Du (\S.*?) to \/ au /,"From $1 to ","Du $1 au "]];
/** Notices that were written in English only; those already stored are read in French too. */
const ENGLISH_ONLY:Record<string,string>={"Critical observation awaiting acknowledgement":"Constantes vitales critiques en attente d’accusé de réception",
 "Critical laboratory result, not yet validated":"Résultat critique du laboratoire, pas encore validé","Critical laboratory result awaiting acknowledgement":"Résultat critique du laboratoire en attente d’accusé de réception",
 "Critical laboratory result escalated":"Résultat critique du laboratoire sans accusé de réception : transmis plus haut","Laboratory request returned to you":"Demande de laboratoire qui vous est renvoyée",
 "Laboratory sample rejected, a new sample is needed":"Échantillon rejeté par le laboratoire : un nouveau prélèvement est nécessaire",
 "Messages to another service were not delivered":"Des messages vers un autre service n’ont pas été remis","Messages to another service are late":"Des messages vers un autre service sont en retard"};
/** "English / Français" → the reader's half. Anything that is not exactly such a pair is given back whole. */
function half(x:string,fr:boolean):string{
 // A notice can end with the title of another one in brackets, which is a pair of its own.
 const end=/^(.* \/ .*) \(([^()]* \/ [^()]*)\)$/.exec(x);
 if(end)return half(end[1],fr)+" ("+half(end[2],fr)+")";
 const p=x.split(" / ");
 // Reminders stored before 27 December 2026 say "Référence" for a referral; every page says "Orientation".
 if(fr&&p[1]==="Référence en attente de réponse")return "Orientation en attente de réponse";
 return p.length===2&&FRENCH.test(p[1])?p[fr?1:0]:x;
}
/** Two languages one under the other: the decision notices ("Your request was ...\nVotre demande a été ...") and two plain lines. */
function under(text:string,fr:boolean):string{
 const at=text.startsWith("Your request was ")?text.indexOf("\nVotre demande a été "):-1;
 if(at>0)return fr?text.slice(at+1):text.slice(0,at);
 const l=text.split("\n");
 // "Job: Chef de service" is a label with a value, not a translation of the line above.
 return l.length===2&&!l.some(x=>x.includes(" / "))&&!FRENCH.test(l[0])&&FRENCH.test(l[1])&&!/^\p{L}+ ?: /u.test(l[1])?l[fr?1:0]:text;
}
/**
 * The template reference to use for the words and the sender of an inbox row: "system" for a notice of the system itself.
 * The service stores every internal message as "staff-message", so the template alone cannot tell a notice from a colleague's message. The server
 * says it (from_system, also for messages stored long ago), and only a service sends a page to open. A service that leaves neither mark is
 * known by its form: title and text are both a whole English sentence and its French one. In doubt it is a colleague's message and stays whole.
 */
export function noticeRef(m:object):string|null{
 const x=m as Record<string,unknown>,s=(k:string)=>typeof x[k]==="string"?x[k] as string:"";
 const ref=s("template_ref")||s("templateRef")||null;
 if(!ref?.startsWith("staff-"))return ref;
 if(x.from_system===true||s("deep_link")||s("deepLink"))return "system";
 const title=s("title").split(" / "),body=s("body");
 return title.length===2&&title.every(p=>/^\p{Lu}/u.test(p))&&FRENCH.test(title[1])&&body!==s("title")
  &&/^\p{Lu}[^/]*[.!?] \/ \p{Lu}[^/]*[.!?]$/u.test(body)&&FRENCH.test(body.split(" / ")[1])?"system":ref;
}
/**
 * The reader's half of a text of the hospital system, which is sent as "English / Français" (also part by part: "... / ... · Reason / Motif : ...").
 * A text whose second half is not French ("5 / 10", "Ward A / bed 2") and every message a colleague wrote are shown whole: nothing may be lost.
 * templateRef: noticeRef(row), so that a notice of the system is not taken for a colleague's message.
 */
export function ownWords(text:string,lang:"en"|"fr",templateRef?:string|null):string{
 if(templateRef?.startsWith("staff-"))return text;
 const fr=lang==="fr";
 if(ENGLISH_ONLY[text])return fr?ENGLISH_ONLY[text]:text;
 // What follows the first label was typed by somebody and stays as it is; only the labels themselves are chosen.
 const starts=LABELS.map(([re])=>{const m=new RegExp(re.source).exec(text);return m?m.index+m[1].length:-1;}).filter(n=>n>=0),cut=starts.length?Math.min(...starts):text.length;
 let head=text.slice(0,cut),tail=text.slice(cut);
 for(const [re,en,french] of LABELS)tail=tail.replace(re,fr?french:en);
 for(const [re,en,french] of LEADS)if(re.test(head))return head.replace(re,fr?french:en)+tail;
 head=under(head,fr);
 return head.split(/( · |\n)/).map(x=>half(x,fr)).join("")+tail;
}
/** Who a message comes from: the colleague by name, "A colleague" while the name is not known, otherwise the system itself. Never a dash or a code.
 * templateRef: noticeRef(row), as for ownWords. */
export function noticeSender(templateRef:string|null|undefined,name:string|null|undefined,lang:"en"|"fr"):string{
 return name||(templateRef?.startsWith("staff-")?(lang==="fr"?"Un collègue":"A colleague"):(lang==="fr"?"Message automatique":"Automatic message"));
}
/** "Critical" or "Urgent", empty for anything else: the raw severity code is never shown. */
export function noticeSeverity(severity:string|null|undefined,lang:"en"|"fr"):string{
 return severity==="CRITICAL"?(lang==="fr"?"Critique":"Critical"):severity==="HIGH"||severity==="URGENT"?"Urgent":"";
}

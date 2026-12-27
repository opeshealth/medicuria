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
 "M11_ANALYSER_FAULT":{en:"Analyser fault",fr:"Panne d’automate"},
 // The other services that send with a kind of their own; every other one sends a "system" notice.
 "M03_QUEUE_CALLED":{en:"Queue call",fr:"Appel de la file"},"M06_CRITICAL_OBSERVATION":{en:"Critical vital signs",fr:"Constantes vitales critiques"},
 "M10_TASK_REMINDER":{en:"Task due soon",fr:"Tâche bientôt due"},"M10_TASK_NOT_DONE":{en:"Critical task not done",fr:"Tâche critique non faite"},
 "M14_HANDOVER_REQUEST":{en:"Surgical handover",fr:"Transmission du bloc opératoire"},"M16_REFERRAL_ANSWER":{en:"Referral reminder",fr:"Rappel d’orientation"},
 "M20_PAYER_CHASE":{en:"Insurer reminder",fr:"Rappel à l’assureur"},"M40_BACKUP_FAILED":{en:"Backup failed",fr:"Échec de la sauvegarde"},
 "OHN_CERTIFICATE_EXPIRY":{en:"OHN certificate",fr:"Certificat OHN"},"HAND_OFF_UNDELIVERED":{en:"Message between services not delivered",fr:"Message entre services non remis"}};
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
/**
 * Whole texts of the services that carry both languages. Those stored before 27 December 2026 lost the line break between the two, so nothing marks
 * where the French begins: only a text that is exactly one of these is cut. {x} is a value that must be the same in both halves.
 */
const PAIRS:[string,string][]=[
 ["Somebody asked for this. Open the page to read it and decide.","Quelqu’un a fait cette demande. Ouvrez la page pour la lire et décider."],
 ["Whoever checks it cannot approve it afterwards: another person does.","La personne qui la contrôle ne peut pas l’approuver ensuite : une autre personne le fait."],
 ["This person moved to another department or post. Their sign-in still has the rights of the earlier job. Check the job on Staff accounts.","Cette personne a changé de service ou de poste. Sa connexion garde les droits de l’ancienne fonction. Vérifiez la fonction dans Comptes du personnel."],
 ["The days you did not take are yours again. Open the page to read the reason.","Les jours non pris vous sont rendus. Ouvrez la page pour lire le motif."],
 ["Your request was approved.","Votre demande a été approuvée."],
 ["Your request was refused. Open the page to read the reason.","Votre demande a été refusée. Ouvrez la page pour lire le motif."],
 ["Blood request {x}: open Blood bank > Blood requests now.","Demande de sang {x} : ouvrir Banque de sang > Demandes de sang maintenant."],
 ["A doctor has signed the emergency release for blood request {x}. Reserve one of the units the hospital allows when the group is not known, then do the group and cross-match.","Un médecin a signé la délivrance en urgence vitale pour la demande {x}. Réservez une poche autorisée par l’hôpital quand le groupe est inconnu, puis faites le groupage et l’épreuve de compatibilité."],
 ["Blood request {x} is saved, but nobody who prepares blood is on shift in Medicuria. Call the blood bank now.","La demande de sang {x} est enregistrée, mais personne qui prépare le sang n’est de service dans Medicuria. Appelez la banque du sang maintenant."],
 ["Blood request {x} was refused. Reason: {y}","La demande de sang {x} a été refusée. Motif : {y}"],
 ["The doctor cancelled blood request {x}. Bags put back in stock: {y}.","Le médecin a annulé la demande de sang {x}. Poches remises en stock : {y}."],
 ["The doctor cancelled blood request {x}. No bag was reserved for it.","Le médecin a annulé la demande de sang {x}. Aucune poche n’était réservée."],
 ["The stay of the patient of blood request {x} has ended. Do not prepare it before you have asked the doctor who requested it.","Le séjour du patient de la demande de sang {x} est terminé. Ne la préparez pas avant d’avoir demandé au médecin demandeur."],
 ["The alert for bag {x} is saved, but no doctor is on shift in Medicuria. Call a doctor now.","L’alerte pour la poche {x} est enregistrée, mais aucun médecin n’est de service dans Medicuria. Appelez un médecin maintenant."],
 ["Bedside check of bag {x}: the patient or the bag did not match. The bag is stopped and must go back to the blood bank.","Contrôle au chevet de la poche {x} : le patient ou la poche ne correspond pas. La poche est arrêtée et doit retourner à la banque de sang."],
 ["Suspected transfusion reaction with bag {x}. See the patient now, then review it in Blood bank > Transfusion reactions.","Réaction transfusionnelle suspectée avec la poche {x}. Voir le patient maintenant, puis faire la revue dans Banque de sang > Réactions transfusionnelles."],
 ["The documents of release {x} are checked. Open Mortuary > Release review.","Les pièces de la sortie {x} sont vérifiées. Ouvrez Morgue > Autorisation de sortie."]];
const PAIR_FORMS=PAIRS.map(([en,fr])=>{
 const plain=(s:string)=>s.replace(/[.*+?^$()|[\]\\]/g,"\\$&");
 return new RegExp("^("+plain(en).replace(/\{([xy])\}/,"(?<$1>[^]+?)").replace(/\{(y)\}/,"(?<$1>[^]+?)")+")(?: / |\\s)("+plain(fr).replace(/\{([xy])\}/g,"\\k<$1>")+")$");
});
/** The decision on a request for money: subject, amount and note stand in both halves, so the French begins at its only "Votre demande a été". */
const MONEY=/^(Your request was (?:approved|refused): [^]+?)(?: \/ |\s)(Votre demande a été (?:acceptée|refusée) : [^]+)$/;
/** One of the texts above in the reader's language, or null when it is none of them. */
function known(text:string,fr:boolean):string|null{
 for(const form of PAIR_FORMS){const m=form.exec(text);if(m)return fr?m[m.length-1]:m[1];}
 const m=text.split("Votre demande a été ").length===2?MONEY.exec(text):null;
 return m?m[fr?2:1]:null;
}
/** "English / Français" → the reader's half. Anything that is not exactly such a pair is given back whole. */
function half(x:string,fr:boolean):string{
 // A notice can end with the title of another one in brackets, which is a pair of its own.
 const end=/^(.* \/ .*) \(((?:[^()]|\([^()]*\))* \/ (?:[^()]|\([^()]*\))*)\)$/.exec(x);
 if(end)return half(end[1],fr)+" ("+half(end[2],fr)+")";
 const p=x.split(" / ");
 // Reminders stored before 27 December 2026 say "Référence" for a referral; every page says "Orientation".
 if(fr&&p[1]==="Référence en attente de réponse")return "Orientation en attente de réponse";
 // Triage alerts stored before 27 December 2026 name the case after the French half only; both readers need it.
 const no=p.length===2?/ \([0-9A-F]{8}\)$/.exec(p[1]):null;
 if(no&&!fr&&FRENCH.test(p[1])&&!p[0].endsWith(no[0]))return p[0]+no[0];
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
 const one=known(text,fr);if(one!==null)return one;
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

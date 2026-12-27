// What stands behind the "?" of a setting, a module, a workflow step and a section: plain words cut from the register. Pure, so it is tested without a browser.
import type {Setting} from "./facility-settings";
type Locale="en"|"fr";
type Words=readonly [en:string,fr:string];
const say=(w:Words,l:Locale)=>w[l==="fr"?1:0];
const upper=(v:string)=>v.charAt(0).toUpperCase()+v.slice(1);

export type Told={/** What it does, before any word on its two states. */what:string;on:string;off:string;/** What can go wrong, where the register names it. */risk:string};
/** "It counts. On (default): the patient waits. Off: …" → what it does, and what each position of the switch means. The register writes both in one text. */
export function told(help:string):Told{
 const out:Told={what:"",on:"",off:"",risk:""},mark=/(^|[\s(])(On|Off|Activé|Désactivé|(?:The r|R)isk(?: when off)?|(?:Le r|R)isque(?: si désactivé)?)(?: ?\([^)]*\))? ?: ?/g;
 let part:keyof Told="what",from=0;
 const keep=(to:number)=>{const text=help.slice(from,to).trim();if(text)out[part]=(out[part]?out[part]+" ":"")+upper(text);};
 for(const m of help.matchAll(mark)){keep(m.index);part=/isk|isque/.test(m[2])?"risk":m[2]==="On"||m[2]==="Activé"?"on":"off";from=m.index+m[0].length;}
 keep(help.length);
 return out;
}
/** The first sentence; one that goes on after a semicolon is cut there when it is long. */
export function firstSentence(text:string):string{
 const one=/^.*?[.!?](?=\s+[A-ZÀ-Ý0-9“«"]|$)/s.exec(text)?.[0]??text,at=one.indexOf(";");
 return one.length>110&&at>0?one.slice(0,at).trimEnd()+".":one;
}
/** The one line of the row: what the present position of a switch means, or what the setting does. `on`: null when the position is not known. */
export function rowLine(help:string,on:boolean|null):string{
 const t=told(help),state=on===null?"":on?t.on:t.off;
 return firstSentence(state||t.what||t.on||t.off);
}

const RISK={
 safety:["It is an automatic check that protects patients. When it is off, a mistake can reach the patient.","C’est un contrôle automatique qui protège les patients. S’il est désactivé, une erreur peut atteindre le patient."],
 alone:["When it is on, work goes on without a check that protects patients, and a mistake may be seen by nobody else.","Activé, le travail continue sans un contrôle qui protège les patients, et une erreur peut n’être vue par personne d’autre."],
 clinical:["It is a clinical value: a wrong one can harm patients. Decide it with the doctors concerned.","C’est une valeur clinique : une erreur peut nuire aux patients. Décidez-la avec les médecins concernés."],
 money:["This setting concerns the hospital’s money. Check it with the finance manager first.","Ce paramètre concerne l’argent de l’hôpital. Vérifiez d’abord avec le responsable financier."],
 staff:["This setting concerns the staff and their pay. Check it with Human Resources first.","Ce paramètre concerne le personnel et sa paie. Vérifiez d’abord avec les ressources humaines."],
 privacy:["This setting concerns who reaches patient data, or how long it is kept. Check it with the privacy officer first.","Ce paramètre concerne l’accès aux données des patients ou leur durée de conservation. Vérifiez d’abord avec le responsable de la confidentialité."],
 server:["This setting concerns the server and the messages it sends. Check it with the technician first.","Ce paramètre concerne le serveur et les messages qu’il envoie. Vérifiez d’abord avec le technicien."],
 plain:["It changes how staff work from then on. It is not one of the automatic safety checks.","Ce paramètre change la façon de travailler à partir de ce moment. Ce n’est pas l’un des contrôles de sécurité automatiques."]
} satisfies Record<string,Words>;
const BY_MODULE:Record<string,keyof typeof RISK>={M19:"money",M20:"money",M21:"money",M24:"staff",M18:"privacy",M31:"privacy",M32:"privacy",M33:"privacy",M34:"privacy",M35:"server",M36:"server",M37:"server",M38:"server",M39:"server",M40:"server"};
/** What to mind before the change. Where the register says what stops when a switch goes off, those words come first. */
export function riskOf(s:Setting,locale:Locale):string{
 const stops=(s.web.write?.fields??[]).map(f=>(locale==="fr"?f.offFr:f.offEn)??f.offEn).filter(Boolean).join(" ");
 const named=told((locale==="fr"?s.helpFr:s.helpEn)??"").risk;
 return [named,stops,say(RISK[s.safety?"safety":s.safetyWhenOn?"alone":s.clinical?"clinical":BY_MODULE[s.module]??"plain"],locale)].filter(Boolean).join(" ");
}
/** Why the standard is what it is, without the codes of the files it was decided in. */
export const plainBasis=(basis:string)=>basis.replace(/\s*\((?:[^()]*\b)?(?:V\d{3,}|M\d\d-S\d\d)\b[^()]*\)/g,"").replace(/\bM\d\d(?:-S\d\d)?\s+/g,"").replace(/\s{2,}/g," ").trim();

/** What each section of the control panel is for, and what a change made there does. */
export const SECTION_HELP:Record<string,Words>={
 overview:["The state of the hospital’s platform on one page: what runs, what waits for you and what was changed last. Press a figure to open its section. Nothing is changed here.","L’état de la plateforme de l’hôpital sur une page : ce qui fonctionne, ce qui vous attend et les derniers changements. Appuyez sur un chiffre pour ouvrir sa section. Rien ne se modifie ici."],
 modules:["Each module is one part of the platform, such as the laboratory or billing. Its switch turns it on or off for the whole hospital. When it is off, its pages leave the menus and its work is refused; no record is deleted. A reason is always asked.","Chaque module est une partie de la plateforme, comme le laboratoire ou la facturation. Son interrupteur l’active ou le désactive pour tout l’hôpital. Désactivé, ses pages quittent les menus et son travail est refusé ; aucun dossier n’est supprimé. Un motif est toujours demandé."],
 server:["The health of the hospital’s server: processor, memory, disk, database and each service. Look here first when pages are slow or do not answer. Nothing is changed here.","La santé du serveur de l’hôpital : processeur, mémoire, disque, base de données et chaque service. Regardez ici d’abord quand les pages sont lentes ou ne répondent pas. Rien ne se modifie ici."],
 backups:["The copies of the hospital’s data: when the last one was made, where it is kept and how often a new one is made. A copy in a second place saves the data when the server is lost.","Les copies des données de l’hôpital : la date de la dernière, l’endroit où elle est gardée et le rythme des nouvelles. Une copie dans un second lieu sauve les données si le serveur est perdu."],
 links:["Work passes from one department to another, for example an order to the pharmacy. This page shows what waits on the way and what did not arrive, so that it can be sent again.","Le travail passe d’un service à l’autre, par exemple une ordonnance vers la pharmacie. Cette page montre ce qui attend en route et ce qui n’est pas arrivé, pour pouvoir le renvoyer."],
 workflows:["Each journey shows the work of the hospital in its real order, with the person who does each step and the settings that decide it. A setting changed here is the same one as in its section.","Chaque parcours montre le travail de l’hôpital dans son ordre réel, avec la personne qui fait chaque étape et les paramètres qui en décident. Un paramètre modifié ici est le même que dans sa section."],
 approvals:["Some changes wait here until another person agrees. Nobody approves their own change. Until then the old value stays in force.","Certains changements attendent ici l’accord d’une autre personne. Personne n’approuve son propre changement. Jusque-là, l’ancienne valeur reste en vigueur."],
 history:["Every change of a setting, with the old and the new value, the person, the time and the reason. A line can never be changed or removed.","Chaque changement de paramètre, avec l’ancienne et la nouvelle valeur, la personne, l’heure et le motif. Une ligne ne peut jamais être modifiée ni retirée."],
 profile:["Who and where the hospital is: its name, languages and formats, its departments, wards and rooms, and the points where patients queue. The whole platform and all prints use them.","L’identité et les lieux de l’hôpital : son nom, ses langues et formats, ses services, unités et salles, et les points où les patients attendent. Toute la plateforme et toutes les impressions les utilisent."],
 identity:["How a patient is received: the registration form, appointments, the check of who the patient is, and what patients can do on their portal.","L’accueil d’un patient : le formulaire d’enregistrement, les rendez-vous, la vérification de son identité et ce qu’il peut faire sur son portail."],
 clinical:["The rules of care, module by module, from triage to the theatre. Automatic safety checks are on by default; switching one off is asked twice and stays in the history.","Les règles des soins, module par module, du triage au bloc opératoire. Les contrôles de sécurité automatiques sont activés par défaut ; en désactiver un est demandé deux fois et reste dans l’historique."],
 billing:["The hospital’s money: currency, prices, what is paid before a service, discounts and the rules of insurers. A new rule counts for new work; payments already recorded are never changed.","L’argent de l’hôpital : devise, prix, ce qui se paie avant un service, remises et règles des assureurs. Une nouvelle règle vaut pour le nouveau travail ; les paiements déjà enregistrés ne changent jamais."],
 documents:["What is printed on letters, reports and receipts, such as the logo and the seal, who signs them and how long they are kept.","Ce qui est imprimé sur les lettres, comptes rendus et reçus, comme le logo et le sceau, qui les signe et combien de temps ils sont gardés."],
 users:["The rules for staff: rosters, leave, pay and recruitment, and how the privacy of patients is kept.","Les règles du personnel : plannings, congés, paie et recrutement, et la protection de la confidentialité des patients."],
 support:["The rules of the services behind the care: stores, purchasing, equipment, kitchen, transport, mortuary and health programmes.","Les règles des services derrière les soins : stocks, achats, équipements, cuisine, transport, morgue et programmes de santé."],
 access:["How staff sign in, when a screen locks, and who may open what. A looser rule makes work quicker and protects patient data less.","La connexion du personnel, le verrouillage des écrans et les droits d’accès. Une règle plus souple accélère le travail et protège moins les données des patients."],
 system:["Alerts and messages, reports, links with partners, devices and the watch over the server. Ask the technician when you are not sure.","Alertes et messages, rapports, liens avec les partenaires, appareils et surveillance du serveur. Demandez au technicien en cas de doute."]
};
export const sectionHelp=(id:string,l:Locale)=>SECTION_HELP[id]?say(SECTION_HELP[id],l):"";

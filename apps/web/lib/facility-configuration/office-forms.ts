// What the dialogs of the office settings send (rosters, devices, messages, backups, role profiles). Pure, so it is tested without a browser.
// Each check is the one its service makes; the service stays the authority. null: something is missing or outside the limits.
import type {Setting} from "./facility-settings";

const whole=(v:string,min:number,max:number):number|null=>/^\d{1,9}$/.test(v.trim())&&Number(v)>=min&&Number(v)<=max?Number(v):null;

/** Settings saved by a form in a tab of the control panel: the section and area that hold it, or null for every other setting. */
export function formInOwnTab(s:Pick<Setting,"key"|"web">):{section:string;area:string}|null{
 if(s.web.screen==="governance")return {section:"clinical",area:"areaGovernance"};
 if(s.web.screen!=="profile")return null;
 const name=s.key.split(".").pop()!;
 if(name==="defaultCurrency")return {section:"billing",area:"areaCurrency"};
 return ["hospitalName","defaultLanguage","dateFormat","timeFormat"].includes(name)?{section:"profile",area:"areaProfile"}:{section:"documents",area:"areaPrints"};
}
/** The widest lengths the hospital can choose for a shift, in minutes. Used until its own limits are read; the service then decides. */
export const WIDEST_SHIFT={min:15,max:1440};
/** A shift of the roster: its short name, when it starts and how long it lasts, inside the hospital's own limits (shift_min_minutes, shift_max_minutes). */
export function shiftTemplateBody(v:{name:string;start:string;hours:string;minutes:string},limits=WIDEST_SHIFT){
 const code=v.name.trim().toUpperCase(),h=whole(v.hours||"0",0,24),m=whole(v.minutes||"0",0,59);
 if(!/^[A-Z0-9_-]{1,32}$/.test(code)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(v.start)||h===null||m===null)return null;
 const durationMinutes=h*60+m;
 return durationMinutes<limits.min||durationMinutes>limits.max?null:{code,startTime:v.start,durationMinutes};
}
/** How far a device clock may differ, and after how long a silent device counts as out of touch, in seconds. */
export function deviceLimitsBody(clock:string,silent:string){
 const maxClockSkewSeconds=whole(clock,1,86400),heartbeatStaleSeconds=whole(silent,1,604800);
 return maxClockSkewSeconds===null||heartbeatStaleSeconds===null?null:{maxClockSkewSeconds,heartbeatStaleSeconds};
}
/** The fields the notification service fills in when it sends a message. */
export const MESSAGE_FIELDS=["reference","dueAt","severity","facility"] as const;
export function messageTextBody(v:{name:string;locale:string;text:string}){
 const templateRef=v.name.trim(),body=v.text.trim();
 if(!templateRef||templateRef.length>160||!["en","fr"].includes(v.locale)||!body||body.length>480)return null;
 const rest=body.replace(/\{\{([A-Za-z]{1,20})\}\}/g,(whole,name:string)=>(MESSAGE_FIELDS as readonly string[]).includes(name)?"":whole);
 return /\{\{|\}\}|[<>]/.test(rest)?null:{templateRef,locale:v.locale,body};
}
/** The backup goals. People think in minutes, hours and days; the service keeps seconds. */
export function backupGoalsBody(v:{basis:string;loss:string;down:string;age:string;drill:string}){
 const basisRef=v.basis.trim(),loss=whole(v.loss,1,100000),down=whole(v.down,1,10000),age=whole(v.age,1,10000),drill=whole(v.drill,1,3650);
 if(basisRef.length<3||basisRef.length>160||loss===null||down===null||age===null||drill===null)return null;
 return {basisRef,rpoObjectiveSeconds:loss*60,rtoObjectiveSeconds:down*3600,maxVerifiedBackupAgeSeconds:age*3600,drillIntervalSeconds:drill*86400};
}
export type RoleProfile={code:string;expectedVersion:number;category:"CLINICAL"|"OPERATIONS"|"ADMINISTRATION";nameEn:string;nameFr:string;audiences:string[];permissions:string[];active:boolean};
/** A role profile: what the identity route parses (parseProfile). */
export function roleProfileBody(v:RoleProfile):RoleProfile|null{
 const code=v.code.trim().toUpperCase(),nameEn=v.nameEn.trim(),nameFr=v.nameFr.trim(),named=(n:string)=>n.length>0&&n.length<=120;
 if(!/^[A-Z][A-Z0-9_]{2,47}$/.test(code)||!named(nameEn)||!named(nameFr)||!v.audiences.length||!v.permissions.length||v.permissions.length>512)return null;
 return {...v,code,nameEn,nameFr};
}

/** The words rights are made of, for the ticks of a role profile. */
const RIGHT_WORDS:Record<string,[string,string]>={
 read:["Read","Lire"],approve:["Approve","Approuver"],request:["Request","Demander"],review:["Review","Examiner"],record:["Record","Consigner"],write:["Write","Rédiger"],price:["Prices","Prix"],
 policy:["Rules","Règles"],create:["Create","Créer"],check:["Check","Contrôler"],assess:["Assess","Évaluer"],alert:["Alerts","Alertes"],activity:["Activity","Activité"],access:["Access","Accès"],
 view:["View","Voir"],verify:["Verify","Vérifier"],search:["Search","Chercher"],restricted:["Restricted","Accès restreint"],resolve:["Resolve","Résoudre"],register:["Register","Enregistrer"],
 recovery:["Recovery","Récupération"],receive:["Receive","Recevoir"],message:["Messages","Messages"],manual:["By hand","Saisie manuelle"],manage:["Manage","Gérer"],
 lifecycle:["Change state","Changer l’état"],job:["Jobs","Postes"],escalate:["Pass on","Transmettre"],cancel:["Cancel","Annuler"],attendance:["Attendance","Présences"],account:["Accounts","Comptes"],
 statistics:["Statistics","Statistiques"],stat:["Statistics","Statistiques"],audit:["Activity log","Journal"],quarantine:["Quarantine","Quarantaine"],kind:["Documents","Documents"],worklist:["Work list","Liste de travail"],
 ward:["Ward","Service"],transfer:["Transfer","Transférer"],timeline:["History","Historique"],template:["Templates","Modèles"],telemetry:["Monitoring","Surveillance"],support:["Support","Assistance"],
 submit:["Submit","Soumettre"],study:["Studies","Examens"],staff:["Staff","Personnel"],specialty:["Specialities","Spécialités"],sign:["Sign","Signer"],settings:["Settings","Paramètres"],
 second:["Second person","Seconde personne"],schedule:["Schedule","Planifier"],roster:["Rosters","Plannings"],role:["Roles","Rôles"],return:["Returns","Retours"],respond:["Answer","Répondre"],
 reserve:["Reserve","Réserver"],report:["Report","Compte rendu"],reply:["Reply","Répondre"],reopen:["Open again","Rouvrir"],release:["Release","Libérer"],refund:["Refunds","Remboursements"],
 reenter:["Enter again","Ressaisir"],reaction:["Reactions","Réactions"],propose:["Propose","Proposer"],profiles:["Profiles","Profils"],print:["Print","Imprimer"],prescribe:["Prescribe","Prescrire"],
 prepare:["Prepare","Préparer"],portal:["Patient portal","Portail patient"],place:["Places","Emplacements"],perform:["Perform","Réaliser"],override:["Go past a warning","Passer outre une alerte"],
 outside:["Outside","Extérieur"],order:["Order","Commander"],names:["Names","Noms"],mortuary:["Mortuary","Morgue"],monitor:["Monitor","Surveiller"],merge:["Merge files","Fusionner les dossiers"],
 medicine:["Medicines","Médicaments"],lab:["Laboratory","Laboratoire"],issue:["Issue","Délivrer"],intake:["Arrivals","Arrivées"],incident:["Incidents","Incidents"],
 inbox:["Messages received","Messages reçus"],imaging:["Imaging","Imagerie"],hold:["Put on hold","Mettre en attente"],health:["Health","Santé"],facility:["Hospital","Hôpital"],
 export:["Export","Exporter"],entry:["Entries","Saisies"],enrol:["Enrol","Inscrire"],ed:["Emergency","Urgences"],duty:["Duty","Garde"],disposal:["Disposal","Élimination"],
 discount:["Discounts","Remises"],disclosure:["Disclosure","Communication"],director:["Management","Direction"],desk:["Desk","Guichet"],department:["Department","Service"],
 custody:["Custody","Garde des biens"],critical:["Critical","Critique"],coverage:["Cover","Prise en charge"],count:["Count","Inventaire"],correction:["Corrections","Corrections"],
 casualty:["Mass casualty","Afflux de victimes"],case:["Cases","Cas"],calls:["Calls","Appels"],caesarean:["Caesarean","Césarienne"],blood:["Blood","Sang"],bedside:["Bedside","Au lit du patient"],
 backup:["Backups","Sauvegardes"],authorize:["Authorise","Autoriser"],attach:["Attach","Joindre"],associate:["Link","Associer"],arrival:["Arrivals","Arrivées"],all:["All","Tout"],
 administer:["Give","Administrer"],adjust:["Adjust","Ajuster"],act:["Act","Agir"],acknowledge:["Confirm reading","Accuser réception"],ack:["Confirm reading","Accuser réception"],
 identity:["Identity","Identité"],proof:["Proof","Justificatif"],emergency:["Emergency","Urgences"]
};
/** A right in words: "m28:statistics_read" is "Statistics, read". A word without a translation stays as it is. */
export function rightName(right:string,lang:"en"|"fr"):string{
 const said=right.replace(/^[^:.]+[:.]/,"").split(/[_:.-]/).filter(Boolean).map(w=>Object.hasOwn(RIGHT_WORDS,w)?RIGHT_WORDS[w][lang==="fr"?1:0]:w).join(", ").toLowerCase();
 return said.charAt(0).toUpperCase()+said.slice(1);
}

/** Counting, checking and sending official figures are done by different people (statistics_separation_of_duty, hospital_role_profiles_v2.sql). */
const FIGURES:string[][]=[["m28:stat_prepare","m28:stat_manual_entry","m28:stat_correction"],["m28:stat_approve","m28:stat_manual_review"],["m28:stat_submit"]];
/** May a profile of this kind that already holds `held` also hold this right? The rules of the identity database, so no choice offered here is refused there. */
export function mayHold(category:RoleProfile["category"],held:readonly string[],right:string):boolean{
 if(category==="ADMINISTRATION"&&!/^m(33|34|35|38|40):[a-z_]+$/.test(right))return false;
 const at=FIGURES.findIndex(g=>g.includes(right));
 return at<0||!FIGURES.some((g,i)=>i!==at&&g.some(x=>held.includes(x)));
}
/** Work areas a profile of this kind may name: a platform administrator signs in to no area of care. */
export const mayEnter=(category:RoleProfile["category"],area:string):boolean=>category!=="ADMINISTRATION"||!["clinical","pharmacy","nutrition"].includes(area);
/** The words under one name of a message: its versions by language, newest first. */
/** mayActivate: the hospital's second-person rule lets the reader put the text in use. A service that does not say it yet keeps the author out. */
export type MessageRow={templateRef:string;locale:"en"|"fr";version:number;body:string;state:"ACTIVE"|"WAITING"|"EARLIER";createdBy:string;mine:boolean;mayActivate?:boolean;createdAt:string};
export const mayPutInUse=(r:Pick<MessageRow,"mine"|"mayActivate">):boolean=>r.mayActivate??!r.mine;
export function messageGroups(rows:readonly MessageRow[]):{name:string;locale:"en"|"fr";rows:MessageRow[]}[]{
 const out=new Map<string,MessageRow[]>();
 for(const r of rows){const k=r.templateRef+"\n"+r.locale;out.set(k,[...(out.get(k)??[]),r]);}
 return [...out.values()].map(g=>({name:g[0].templateRef,locale:g[0].locale,rows:[...g].sort((a,b)=>b.version-a.version)})).sort((a,b)=>a.name.localeCompare(b.name)||a.locale.localeCompare(b.locale));
}

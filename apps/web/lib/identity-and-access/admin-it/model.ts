/**
 * The pages of administration, security, content and IT as data: menus per role, list rows, steps and filters (labels in spec.ts).
 * Display only. The menu grants nothing, and each step is refused or accepted by the service that owns the record.
 */
import {SPEC} from "./spec.ts";
import type {ActDef,Bi,FieldDef,ScreenDef} from "./spec-types.ts";

export type Lang="en"|"fr";
export type RoleKey="admin"|"security"|"content"|"it"|"director";
export const ROLE_KEYS:RoleKey[]=["admin","security","content","it","director"];
export type FixedPage="home"|"reports"|"settings"|"notices"|"help";

/** One line of a record's history. The service writes it; nothing here edits or removes one. */
export type LogLine={at:string;by:string;what:string;note?:string};
/** A record as a drawn register shows it. `v` holds ready-to-show text per field key; `key` is the service's own identifier and is never shown. */
export type Row={key:string;st:string;v:Record<string,string>;title?:string;at?:string;by?:string;log:LogLine[];files:string[];urgent?:boolean;extra?:[string,string][];
 /** Where the step that `extra` names is taken, when that is another page. */
 link?:{label:string;href:string};
 /** Shorter words for a cell of the list; the opened record, the search, the file and the paper keep the full text of `v`. */
 short?:Record<string,string>;
 /** The record's steps are taken elsewhere: this page offers none. */
 fixed?:boolean;
 /** Other pages where this record is worked on. */
 links?:{label:string;href:string}[];
 /** Drawn steps that make no sense for this record, so they are not offered. */
 without?:readonly string[];
 /** Drawn steps the service takes from this state although the drawing starts them from another one. */
 also?:readonly string[];
 /** Steps the service says another person takes, and who. */
 decides?:Record<string,Bi>;
 /** Staff ids the service refuses for a step, because they took an earlier one on this record. */
 notBy?:Record<string,readonly string[]>;
 /** A change of this record waits for a decision, taken here. */
 change?:boolean;
 /** Kept from an older form that only wrote a note: no service knows this record. */
 note?:boolean};

/** "12 permissions" in place of twelve names, in a list. The word is the same in French. */
export const permissionCount=(n:number)=>n+(n===1?" permission":" permissions");
/** Rows of one page of a long access list on the screen. */
export const LIST_PAGE=50;

export const isRegister=(page:string)=>Object.hasOwn(SPEC.screens,page);
export const screenOf=(page:string):ScreenDef|null=>isRegister(page)?SPEC.screens[page]:null;

/** The menu a role sees, in the drawing's order: My work, its registers, Reports, Settings (setters only), Notifications, Help. */
export function menuFor(role:RoleKey):string[]{
 const p=SPEC.people.find(x=>x.id===role);
 if(!p)return ["home"];
 return ["home",...p.menu,"reports",...(SPEC.setters.includes(role)?["settings"]:[]),"notices","help"];
}
export const registersFor=(role:RoleKey)=>menuFor(role).filter(isRegister);
/** Who holds the right to read a register the drawing also puts in another job's menu, in words: a person refused by the service is told whom to ask. */
const READERS:Record<string,[string,string]>={
 emergency:["the privacy and audit officer","l’agent de confidentialité et d’audit"],
 competency:["the clinical reviewer of the hospital's medical content","le relecteur clinique des contenus médicaux de l’hôpital"],
 reviews:["the system administrator","l’administrateur système"],sessions:["the system administrator","l’administrateur système"]};
export const readerWords=(page:string,lang:Lang)=>READERS[page]?.[lang==="fr"?1:0]??null;
/** The registers a home or a report names as not this job's: "Module competency (the clinical reviewer ...)". */
export const notYoursList=(pages:readonly string[],lang:Lang)=>pages.map(p=>{const s=screenOf(p),who=readerWords(p,lang),name=s?s.n[lang==="fr"?1:0]:p;return who?name+" ("+who+")":name;}).join(", ");
export const roleWords=(role:RoleKey,lang:Lang)=>{const p=SPEC.people.find(x=>x.id===role);return p?(lang==="fr"?p.fr:p.en):role;};
/** The IT administrator prepares staff accounts and Human Resources approve them (owner, 22 December 2026), so these two pages open for that job too.
 * The server still decides what each person may do there. */
const STAFF_PAGES=["accounts","onboarding"];
export const preparesAccounts=(role:RoleKey)=>role==="admin"||role==="it";
export const canOpen=(role:RoleKey,page:string)=>menuFor(role).includes(page)||(role==="it"&&STAFF_PAGES.includes(page));
export const allowed=(by:string[]|undefined,role:RoleKey)=>!by||by.length===0||by.includes(role);

/** Which screens of the register of screens open which drawn page. A shared screen can name its page with ?view=. */
const PAGE_OF_SCREEN:Record<string,string>={
 "M33-S01":"accounts","M33-S02":"onboarding","M33-S03":"roles","M33-S04":"privileges","M33-S05":"reviews","M33-S06":"sessions","M33-S07":"emergency",
 "M29-S01":"facility","M29-S02":"locations","M29-S03":"services","M29-S04":"publications",
 "M31-S01":"templates","M31-S02":"templates","M31-S03":"templates",
 "M34-S01":"audit","M34-S02":"audit","M34-S03":"provenance","M34-S04":"exports","M34-S05":"retention",
 "M32-S01":"privacy","M32-S02":"consents","M32-S03":"consents","M32-S04":"disclosures","M32-S05":"privacy",
 "M30-S01":"terms","M30-S02":"formulary","M30-S03":"rules","M30-S04":"validations","M30-S05":"validations",
 "M37-S01":"notices","M37-S02":"notices","M37-S03":"messages","M37-S04":"delivery",
 "M36-S01":"devices","M36-S05":"devices","M36-S02":"enrolments","M36-S03":"associations","M36-S04":"quarantine",
 "M35-S01":"partners","M35-S03":"apps","M35-S02":"apps","M35-S04":"integration","M35-S05":"mappings","M35-S06":"replay",
 "M38-S01":"sync","M38-S02":"sync","M38-S03":"conflicts","M38-S04":"transfers","M38-S05":"interruptions",
 "M40-S01":"health","M40-S02":"incidents","M40-S03":"backups","M40-S07":"backups","M40-S04":"recovery","M40-S05":"recovery",
 "M39-S01":"fleet","M39-S02":"provisioning","M39-S04":"rollout",
 "M28-S04":"reports","M28-S05":"reports","G-S04":"home","G-S11":"help"
};
export const ADMIN_IT_SCREEN_IDS=Object.keys(PAGE_OF_SCREEN);
export function pageFor(screenId:string,view?:string|null):string|null{
 const v=(view||"").trim();
 if(v&&(isRegister(v)||["home","reports","settings","notices","help"].includes(v))&&PAGE_OF_SCREEN[screenId])return v;
 return Object.hasOwn(PAGE_OF_SCREEN,screenId)?PAGE_OF_SCREEN[screenId]:null;
}

/** The drawing's role for the shell's role profile (R-code or job code). Anything else is not one of these five. */
const ROLE_OF_PROFILE:Record<string,RoleKey>={R39:"admin",R43:"admin",R43C:"admin",R41:"security",R42:"security",R40:"content",R44:"it",R45:"it",R47:"it",R60:"it",R38:"director"};
/** One hospital job can do the work of two people of the drawing: the IT administrator is its System administrator and its IT engineer (there is no
 * access administrator job, owner 22 December 2026). The first role is the job's home; a page only the second one has opens with that role. */
const ROLES_OF_JOB:Record<string,RoleKey[]>={"JOB-ITADMINISTRATOR":["admin","it"]};
export const roleForProfile=(id:string|null|undefined,page?:string|null):RoleKey|null=>{
 if(id&&Object.hasOwn(ROLES_OF_JOB,id)){const roles=ROLES_OF_JOB[id];return (page&&roles.find(r=>canOpen(r,page)))||roles[0];}
 return id&&Object.hasOwn(ROLE_OF_PROFILE,id)?ROLE_OF_PROFILE[id]:null;
};

/** Text written "English|French" in the drawing is shown in the chosen language. */
export const L2=(v:unknown,lang:Lang)=>{const s=String(v??"");const i=s.indexOf("|");return i<0?s:lang==="en"?s.slice(0,i):s.slice(i+1);};
export const bi=(p:readonly [string,string]|undefined,lang:Lang)=>p?p[lang==="en"?0:1]:"";
/** Drawing 15 "Fee (XAF)": the currency comes from the hospital setting defaultCurrency, never hardcoded. */
export const fieldLabel=(f:FieldDef,lang:Lang,currency?:string|null)=>(lang==="fr"?f.fr:f.en)+(f.money&&currency?" ("+currency+")":"");
export const actLabel=(a:{en:string;fr:string},lang:Lang)=>lang==="fr"?a.fr:a.en;
/** Drawn words that would name two different things: "Reset PIN" also stands above, on the staff account, where it does something else. */
const STEP_WORDS:Record<string,Bi>={"accounts.pin":["Give a recovery code","Donner un code de récupération"],
 /* The service stops the rollout; no site goes back to the earlier version. */
 "rollout.back":["Stop the rollout","Arrêter le déploiement"],
 /* The drawn "Send for approval" is the approval itself in the service (APPROVE), and the drawn "Approve" puts the template in use (PUBLISH). */
 "templates.send":["Approve","Approuver"],"templates.ok":["Publish","Publier"],
 /* The service withdraws the consent at once: nothing is only "asked". */
 "consents.ask":["Withdraw consent","Retirer le consentement"],
 /* The restore itself is a command on the server; the button opens the steps that guide and record it. */
 "recovery.run":["Open the restore steps","Ouvrir les étapes de restauration"],
 /* The service runs no test cases: a person declares the mapping checked. */
 "mappings.test":["Validate the mapping","Valider la correspondance"],
 /* A held reading is released as it was measured: the service corrects no value. */
 "quarantine.fix":["Release the reading","Libérer la mesure"],
 /* The server runs the check and finds the result itself: nobody records a Passed or a Failed. */
 "backups.verify":["Check the backup file","Contrôler le fichier de sauvegarde"]};
export const stepLabel=(page:string,a:{id:string;en:string;fr:string},lang:Lang)=>bi(STEP_WORDS[page+"."+a.id],lang)||actLabel(a,lang);
export const optionPairs=(f:FieldDef,lang:Lang):[string,string][]=>f.opts.split(";").filter(Boolean).map(o=>[o,L2(o,lang)]);
/** The English half of an option, which is what a service takes ("Nurse|Infirmier" is sent as "Nurse"). */
export const optionCode=(v:string)=>{const i=v.indexOf("|");return i<0?v:v.slice(0,i);};

/** A saved value in the reader's language: a drawn choice is stored as "Medicine|Médecine"; typed text is kept as it is, whatever it holds. */
export const savedWord=(f:FieldDef|undefined,v:string,lang:Lang)=>f?.type==="select"&&f.opts.split(";").includes(v)?L2(v,lang):v;
export const savedWords=(fields:readonly FieldDef[],values:Readonly<Record<string,string>>,lang:Lang):Record<string,string>=>
 Object.fromEntries(Object.entries(values).map(([k,v])=>[k,savedWord(fields.find(f=>f.k===k),v,lang)]));

/** Colour and words of a state, from the stored state code (never from the word). Unknown codes keep their own text. */
export type StateLook={en:string;fr:string;tone:"rou"|"warn"|"ok"|"urg"|"off"};
const GREY=new Set(["DRAFT","CLOSED","RETIRED"]);
export function stateLook(code:string):StateLook{
 const d=SPEC.st[code];
 if(!d)return {en:code,fr:code,tone:"rou"};
 return {en:d[0],fr:d[1],tone:GREY.has(code)?"off":(d[2] as StateLook["tone"])};
}
export const stateWord=(code:string,lang:Lang)=>{const s=stateLook(code);return lang==="fr"?s.fr:s.en;};
export const isDone=(st:string)=>SPEC.done.includes(st);

export const actsFor=(s:ScreenDef,row:Row,role:RoleKey):ActDef[]=>row.fixed?[]:s.acts.filter(a=>(a.from.includes(row.st)||!!row.also?.includes(a.id))&&allowed(a.by,role)&&!row.without?.includes(a.id));
export const canCreate=(s:ScreenDef,role:RoleKey)=>!!s.create&&allowed(s.create.by,role);

/** What the person must still give before a form can be sent; null when it is complete. */
export type FormError={field:string;why:"required"|"number"|"date"|"time"|"confirm"};
const DATE=/^\d{4}-\d{2}-\d{2}$/,TIME=/^([01]\d|2[0-3]):[0-5]\d$/;
export function checkForm(fields:FieldDef[],values:Record<string,string|boolean|File|null|undefined>,opts?:{reason?:boolean;confirm?:boolean}):FormError|null{
 for(const f of fields){
  const raw=values[f.k];
  if(f.type==="check"){continue;}
  if(f.type==="file"){if(f.req&&!raw)return {field:f.k,why:"required"};continue;}
  const v=typeof raw==="string"?raw.trim():"";
  if(!v){if(f.req)return {field:f.k,why:"required"};continue;}
  if(f.type==="number"&&!(Number.isFinite(Number(v))&&Number(v)>=0))return {field:f.k,why:"number"};
  if(f.type==="date"&&!DATE.test(v))return {field:f.k,why:"date"};
  if(f.type==="time"&&!TIME.test(v))return {field:f.k,why:"time"};
 }
 if(opts?.reason&&!(typeof values.why==="string"&&values.why.trim()))return {field:"why",why:"required"};
 if(opts?.confirm&&values.ok!==true)return {field:"ok",why:"confirm"};
 return null;
}

/** A spreadsheet-safe value: a leading = + - @ is made harmless. */
export const csvCell=(v:string)=>'"'+(/^[=+\-@]/.test(v)?"'"+v:v).replace(/"/g,'""')+'"';
export const csvText=(cols:string[],rows:string[][])=>"\ufeff"+[cols,...rows].map(r=>r.map(csvCell).join(";")).join("\r\n");

/** The columns of a register's list: the drawn first fields, or the fields its service binding names (unknown keys are left out). */
export const listColumns=(s:ScreenDef,named?:readonly string[]):FieldDef[]=>{const cols=named?.flatMap(k=>s.f.filter(f=>f.k===k))??[];return cols.length?cols:s.f.slice(0,s.show);};
export const registerText=(s:ScreenDef,r:Row,lang:Lang)=>[r.title??"",...s.f.map(f=>r.v[f.k]??"")].join(" ").toLowerCase();

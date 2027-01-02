/**
 * Printable lists of the administration: the services' answers turned into sheets. No reads here, so every list is tested without a browser.
 * No password, code, e-mail or internal identifier is ever put on paper.
 */
import {KINDS,areaName,kindLabel} from "../hospital-areas/areas.mjs";
import type {Area} from "../hospital-areas/areas.mjs";
import {allergenKnown,allergenName} from "../nutrition/allergens.ts";
import {enumLabel} from "../nutrition/i18n.ts";
import {departmentName,jobTitle,titleIn} from "../service-names.ts";
import {byWords,dateOf,dayText,momentOf,say,text,type Clock,type Door,type Point} from "./wards.ts";
import type {Bi,Cell,Lang,Sheet,Tone} from "../../components/print-lists/types.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const human=(v:unknown):string|null=>{const t=text(v);return t&&!UUID.test(t)?t:null;};
const asked=(l:Lang,c:Clock):[string,string]=>[say(l,["Situation on","Situation au"]),momentOf(c.now,c)??""];
type Word={word:Bi;tone?:Tone};
const cell=(l:Lang,x:Word|undefined):Cell=>x?{text:say(l,x.word),tone:x.tone}:null;

export type Organisation={departments:{id:string;code:string;name:string;nameFr?:string|null}[];positions:{id:string;code:string;title:string;departmentId?:string|null}[]};
/** Only open departments have a line here; a department that is not among them is closed. */
export type DepartmentHead={id:string;headStaffId:string|null;headName:string|null;headCurrent:boolean};
export function departmentsSheet(o:Organisation,l:Lang,c:Clock,heads:readonly DepartmentHead[]|null=null):Sheet{
 const posts=new Map<string,string[]>();
 for(const p of o.positions)if(p.departmentId)posts.set(p.departmentId,[...posts.get(p.departmentId)??[],jobTitle(p.title,l)]);
 const head=new Map((heads??[]).map(h=>[h.id,h])),closed=(id:string)=>!!heads&&!head.has(id),named=(id:string)=>{const h=head.get(id);return h?.headStaffId&&h.headCurrent?h.headName:null;};
 // Both names are printed, since both are to be checked: the one in the register and the French one.
 const list=[...o.departments].sort((a,b)=>Number(closed(a.id))-Number(closed(b.id))||byWords(l)(a.name,b.name)),without=list.filter(d=>heads&&!closed(d.id)&&!named(d.id)).length;
 return {cols:[{label:["Department or service","Département ou service"],width:"22%"},{label:["French name","Nom en français"],width:"20%"},...(heads?[{label:["Head of department","Chef de service"] as Bi,width:"18%"}]:[]),{label:["Jobs in it","Postes"],align:"right",width:"8%"},{label:["Names of the jobs","Intitulés des postes"]}],
  sections:[{rows:list.map((d):Cell[]=>{const p=[...new Set(posts.get(d.id)??[])].sort(byWords(l)),fr=text(d.nameFr)??departmentName(d.name,"fr");
   return [{text:d.name,bold:true},fr,...(heads?[closed(d.id)?{text:say(l,["Closed","Fermé"]),tone:"muted" as Tone}:named(d.id)??{text:say(l,["No head named","Aucun chef nommé"]),tone:"danger" as Tone}]:[]),(posts.get(d.id)??[]).length,p.join(", ")||null];})}],
  facts:[asked(l,c),[say(l,["Departments and services","Départements et services"]),String(o.departments.length)],[say(l,["Jobs","Postes"]),String(o.positions.length)],...(heads?[[say(l,["Without a head","Sans chef"]),String(without)] as [string,string]]:[])],
  ...(heads?{}:{alerts:[say(l,["The heads of department could not be read.","Les chefs de service n’ont pas pu être lus."])]})};
}

export type Names=ReadonlyMap<string,string>;
/** A linked list that was refused is null: its column is left out and a note says so. */
export function areasSheet(areas:readonly Area[],links:{wards:Names|null;points:Names|null;departments:Names|null},l:Lang,c:Clock):Sheet{
 const all=[{ids:"wardIds",names:links.wards,label:["Wards","Services d’hospitalisation"]},{ids:"pointIds",names:links.points,label:["Consultation rooms","Salles de consultation"]},{ids:"departmentIds",names:links.departments,label:["Departments","Départements"]}] as const;
 const shown=all.filter(x=>x.names),left=all.filter(x=>!x.names);
 return {cols:[{label:["Area","Espace"],width:"28%"},...shown.map(x=>({label:[x.label[0],x.label[1]] as Bi}))],
  sections:KINDS.map(k=>({title:kindLabel(k.kind,l),rows:areas.filter(a=>a.kind===k.kind).sort((a,b)=>byWords(l)(areaName(a,l),areaName(b,l)))
   .map((a):Cell[]=>[{text:areaName(a,l),bold:true},...shown.map(x=>a[x.ids].map(id=>x.names!.get(id.toLowerCase())).filter((n):n is string=>!!n).sort(byWords(l)).join(", ")||null)])})).filter(s=>s.rows.length),
  facts:[asked(l,c),[say(l,["Areas in use","Espaces en service"]),String(areas.length)]],
  alerts:left.length?[say(l,["Left out, because your job may not read it: ","Non affiché, car votre poste ne peut pas le lire : "])+left.map(x=>say(l,[x.label[0],x.label[1]])).join(", ")+"."]:undefined};
}

export type PlanNode={key:string;recordType:string;status:string;title:string;parentKey?:string|null;departmentRef?:string|null;/** What the place is, as it was chosen: "Counter" or "Counter|Guichet". */areaKind?:string|null};
const PLAN:Record<string,Word>={DRAFT:{word:["In preparation","En préparation"],tone:"high"},REVIEWED:{word:["Checked, not in use yet","Vérifié, pas encore en service"],tone:"low"},PUBLISHED:{word:["In use","En service"],tone:"normal"},SUPERSEDED:{word:["Replaced","Remplacé"],tone:"muted"},RETIRED:{word:["Withdrawn","Retiré"],tone:"muted"},
 SERVICE_PUBLISHED:{word:["In use","En service"],tone:"normal"},SERVICE_RETIRED:{word:["Withdrawn","Retiré"],tone:"muted"}};
const planState=(s:string):Word=>PLAN[s]??(s.startsWith("SERVICE_")?{word:["In preparation","En préparation"],tone:"high"}:{word:["Other state","Autre état"],tone:"muted"});
/** The kinds of place the administrator chooses from; any other word is printed as it was typed. */
const PLACE_KINDS:Record<string,Bi>={Ward:["Ward","Service d’hospitalisation"],"Consulting room":["Consulting room","Cabinet"],Counter:["Counter","Guichet"],Theatre:["Theatre","Bloc"],Store:["Store","Magasin"],Organisation:["Organisation","Organisation"],Site:["Site","Site"],Department:["Department","Service"]};
const placeKind=(n:PlanNode,l:Lang)=>{const k=human(n.areaKind);if(!k)return null;const w=PLACE_KINDS[k.split("|")[0]];return w?say(l,w):titleIn(k,l);};
const nodeTitle=(t:unknown,l:Lang)=>{const x=human(t);return x?titleIn(x,l):null;};
const PLAN_CUT:Bi=["This list is not complete: the system gives the 500 latest entries only.","Cette liste n’est pas complète : le système ne donne que les 500 dernières entrées."];
export function placesSheet(nodes:readonly PlanNode[],truncated:boolean,l:Lang,c:Clock):Sheet{
 const title=new Map(nodes.map(n=>[n.key,n.title]));
 const rows=(service:boolean)=>nodes.filter(n=>(n.recordType==="SERVICE")===service).sort((a,b)=>byWords(l)(titleIn(a.title,l),titleIn(b.title,l))).map((n):Cell[]=>[{text:nodeTitle(n.title,l)??"",bold:true},placeKind(n,l),nodeTitle(title.get(n.parentKey??""),l),cell(l,planState(n.status))]);
 return {cols:[{label:["Name","Nom"],width:"36%"},{label:["Kind","Type"],width:"18%"},{label:["Belongs to","Fait partie de"],width:"26%"},{label:["State","État"]}],
  sections:[{title:say(l,["Places and rooms","Lieux et salles"]),rows:rows(false)},{title:say(l,["Services","Services"]),rows:rows(true)}],
  facts:[asked(l,c),[say(l,["Places, rooms and services","Lieux, salles et services"]),String(nodes.length)]],
  ...(truncated?{alerts:[say(l,PLAN_CUT)]}:{})};
}

export type Station={nameEn?:string|null;nameFr?:string|null};
/** A clinic, room or imaging room that appointments are booked in. */
export type Bookable={resource_code?:string|null;resource_type?:string|null;status?:string|null;name_en?:string|null;name_fr?:string|null;location?:string|null};
const BOOKABLE:Record<string,Bi>={CLINIC:["Clinic with appointments","Consultation sur rendez-vous"],ROOM:["Room with appointments","Salle sur rendez-vous"],IMAGING:["Imaging room","Salle d’imagerie"]};
/** Every place the services know where patients are served. A part that was not read is null and is named in red. */
export function servicePointsSheet(d:{stations:{configured:boolean;stations:readonly Station[]}|null;points:readonly Point[]|null;doors:readonly Door[]|null;bookable:readonly Bookable[]|null;plan:{nodes:readonly PlanNode[];truncated:boolean}|null},l:Lang,c:Clock):Sheet{
 const both=(en:unknown,fr:unknown)=>(l==="fr"?text(fr):text(en))??text(en)??text(fr),used=say(l,["In use","En service"]),closed:Cell={text:say(l,["Closed","Fermé"]),tone:"muted"};
 const door=new Map((d.doors??[]).map(x=>[x.pointId.toLowerCase(),x])),order=(a:Cell[],b:Cell[])=>byWords(l)((a[0] as {text:string}).text,(b[0] as {text:string}).text);
 const where=(x:Door|undefined)=>x?[x.door&&say(l,["Door ","Porte "])+x.door,x.block,x.floor&&say(l,["floor ","étage "])+x.floor].filter(Boolean).join(", ")||null:null;
 const unnamed=say(l,["Name not recorded","Nom non enregistré"]),name=(v:string|null):Cell=>v?{text:v,bold:true}:{text:unnamed,tone:"danger"};
 const titles=new Map((d.plan?.nodes??[]).map(n=>[n.key,n.title]));
 const sections=[
  {title:say(l,["Triage","Triage"]),rows:(d.stations?.stations??[]).map((s):Cell[]=>[name(both(s.nameEn,s.nameFr)),say(l,["Triage point","Poste de triage"]),null,null,used])},
  {title:say(l,["Consultation rooms and points","Salles et postes de consultation"]),rows:(d.points??[]).map((p):Cell[]=>[name(both(p.nameEn,p.nameFr)),say(l,["Consultation","Consultation"]),text(p.department)??(p.active?{text:say(l,["No department","Sans département"]),tone:"danger"}:null),where(door.get(p.pointId.toLowerCase())),p.active?used:closed])},
  {title:say(l,["Clinics and rooms with appointments","Consultations et salles sur rendez-vous"]),rows:(d.bookable??[]).filter(r=>BOOKABLE[r.resource_type??""]).map((r):Cell[]=>[name(both(r.name_en,r.name_fr)),say(l,BOOKABLE[r.resource_type!]),null,human(r.location),!r.status||r.status==="ACTIVE"?used:closed])},
  {title:say(l,["Counters, rooms and other places in the plan of the hospital","Guichets, salles et autres lieux du plan de l’hôpital"]),rows:(d.plan?.nodes??[]).filter(n=>n.recordType!=="SERVICE"&&!["Organisation","Site","Department"].includes((n.areaKind??"").split("|")[0])).map((n):Cell[]=>[name(nodeTitle(n.title,l)),placeKind(n,l),null,nodeTitle(titles.get(n.parentKey??""),l),cell(l,planState(n.status))])},
 ].map(s=>({...s,rows:s.rows.sort(order)})).filter(s=>s.rows.length);
 const unread=[d.stations?null:say(l,["triage","triage"]),d.points?null:say(l,["consultation rooms","salles de consultation"]),d.doors?null:say(l,["doors and floors of the rooms","portes et étages des salles"]),d.bookable?null:say(l,["clinics with appointments","consultations sur rendez-vous"]),d.plan?null:say(l,["plan of the hospital","plan de l’hôpital"])].filter(Boolean);
 const alerts=[...(unread.length?[say(l,["Could not be read, or your job may not see it: ","Non lu, ou non visible pour votre poste : "])+unread.join(", ")+"."]:[]),...(d.plan?.truncated?[say(l,PLAN_CUT)]:[])];
 return {cols:[{label:["Service point","Point de service"],width:"30%"},{label:["Kind","Type"],width:"18%"},{label:["Department","Département"],width:"18%"},{label:["Place","Emplacement"],width:"20%"},{label:["State","État"]}],sections,
  facts:[asked(l,c),[say(l,["Service points","Points de service"]),String(sections.reduce((n,s)=>n+s.rows.length,0))]],...(alerts.length?{alerts}:{}),
  notes:[say(l,["Cash desks, pharmacy counters and sample collection points have no register of their own: they are on this list only when the administrator recorded them in the plan of the hospital. Write the missing ones by hand.","Les caisses, les guichets de pharmacie et les points de prélèvement n’ont pas de registre propre : ils ne figurent ici que si l’administrateur les a enregistrés dans le plan de l’hôpital. Ajoutez à la main ceux qui manquent."]),
   ...(d.stations&&!d.stations.configured?[say(l,["No triage point has been named: the system uses one common point.","Aucun poste de triage n’a été nommé : le système utilise un poste commun."])]:[])]};
}

export type Account={staff_id:string;given_name:string;family_name:string;state:string;sign_in_locked?:boolean;jobs:{name_en:string;name_fr:string;status:string;department_id?:string|null;department_head?:boolean}[]};
const ACCOUNTS:Record<string,Word>={waiting_for_approval:{word:["Waiting for approval","En attente d’approbation"],tone:"high"},refused:{word:["Refused","Refusé"],tone:"danger"},not_started:{word:["Approved, starts later","Approuvé, commence plus tard"],tone:"low"},
 no_current_job:{word:["No current job","Aucun poste en cours"],tone:"high"},ready_for_first_sign_in:{word:["Approved, first sign-in to come","Approuvé, première connexion à venir"],tone:"low"},active:{word:["Active","Actif"],tone:"normal"},
 suspended:{word:["Suspended","Suspendu"],tone:"danger"},closed:{word:["Closed","Fermé"],tone:"muted"}};
const JOB_NOTE:Record<string,Bi>={PENDING:["waiting for approval","en attente d’approbation"],NOT_STARTED:["starts later","commence plus tard"]};
export function accountsSheet(accounts:readonly Account[],limit:number,departments:Names|null,l:Lang,c:Clock):Sheet{
 const rows=[...accounts].sort((a,b)=>byWords(l)(a.family_name+" "+a.given_name,b.family_name+" "+b.given_name)).map((a):Cell[]=>{
  // A job that ended or was refused is no longer this person's job.
  const jobs=a.jobs.filter(j=>["ACTIVE","PENDING","NOT_STARTED"].includes(j.status));
  const names=jobs.map(j=>(l==="fr"?j.name_fr:j.name_en)+(j.department_head?say(l,[" (head)"," (responsable)"]):"")+(JOB_NOTE[j.status]?" ("+say(l,JOB_NOTE[j.status])+")":""));
  const where=[...new Set(jobs.map(j=>departments?.get((j.department_id??"").toLowerCase())).filter((x):x is string=>!!x))];
  // Somebody who works here with a job but without a department is a gap in the register.
  const lost=a.state==="active"&&jobs.length>0;
  return [a.staff_id,{text:[a.family_name,a.given_name].filter(Boolean).join(" "),bold:true},names.join(", ")||null,...(departments?[where.join(", ")||(lost?{text:say(l,["No department","Sans département"]),tone:"danger" as Tone}:null)]:[]),a.sign_in_locked?{text:say(l,["Locked","Verrouillé"]),tone:"danger" as Tone}:cell(l,ACCOUNTS[a.state])];
 });
 const n=(s:string)=>String(accounts.filter(a=>a.state===s).length);
 return {cols:[{label:["Staff number","Matricule"],nowrap:true,width:"14%"},{label:["Name","Nom"],width:"24%"},{label:["Job","Poste"],width:"26%"},...(departments?[{label:["Department","Département"] as Bi}]:[]),{label:["State","État"]}],sections:[{rows}],
  facts:[asked(l,c),[say(l,["Accounts","Comptes"]),String(accounts.length)],[say(l,["Active","Actifs"]),n("active")],[say(l,["Waiting for approval","En attente d’approbation"]),n("waiting_for_approval")]],
  notes:[say(l,["These are the accounts made on the staff accounts page. Accounts installed with the system are not in this list.","Ce sont les comptes créés sur la page des comptes du personnel. Les comptes installés avec le système n’y figurent pas."])],...(accounts.length>=limit||!departments?{alerts:[...(departments?[]:[say(l,["The departments could not be read.","Les départements n’ont pas pu être lus."])]),
   ...(accounts.length>=limit?[say(l,["This list is not complete: the system gives the latest accounts only, at most ","Cette liste n’est pas complète : le système ne donne que les derniers comptes, au plus "])+limit+"."]:[])]}:{})};
}

export type Job={code:string;name_en:string;name_fr:string;has_head_rights:boolean;password_only:boolean;permissions?:string[]};
/** The part of the hospital a right belongs to, by the word before its colon. */
const NURSING:Bi=["Nursing care","Soins infirmiers"],BEDS:Bi=["Admissions and beds","Admissions et lits"],DOCS:Bi=["Documents","Documents"],ACCESS:Bi=["Accounts and access","Comptes et accès"],SETTINGS:Bi=["Hospital settings","Paramètres de l’hôpital"],CLINICAL:Bi=["Clinical records","Dossiers cliniques"];
const PARTS:Record<string,Bi>={patient:["Patients","Patients"],adt:BEDS,bed:BEDS,triage:["Triage","Triage"],consultation:["Consultations","Consultations"],clinical:CLINICAL,observation:["Vital signs","Constantes"],allergy:["Allergies","Allergies"],
 medication:["Medicines","Médicaments"],maternity:["Maternity","Maternité"],nursing_task:NURSING,nursing_plan:NURSING,nursing_handover:NURSING,nursing_handover_note:NURSING,nursing_policy:NURSING,nursing_assignment:NURSING,lab:["Laboratory","Laboratoire"],
 imaging:["Imaging","Imagerie"],incident:["Incidents","Incidents"],death:["Death records","Décès"],attachment:DOCS,documents:DOCS,statistics:["Statistics","Statistiques"],authority:["Professional authorities","Autorisations professionnelles"],
 programmes:["Health programmes","Programmes de santé"],gov:["Governance","Gouvernance"],identity:ACCESS,facility:SETTINGS,ops:["Operations","Opérations"],m02:["Appointments and reception","Rendez-vous et accueil"],m13:["Pharmacy","Pharmacie"],m14:["Operating theatre","Bloc opératoire"],
 m15:["Blood bank","Banque de sang"],m16:["Referrals","Références"],m17:["Specialty clinics","Consultations spécialisées"],m18:["Patient portal","Portail patient"],m19:["Billing and cash desk","Facturation et caisse"],m20:["Insurance","Assurances"],m21:["Purchasing","Achats"],
 m22:["Stores","Magasins"],m23:["Equipment and maintenance","Équipements et maintenance"],m24:["Human resources and pay","Ressources humaines et paie"],m25:["Transport and ambulances","Transport et ambulances"],m26:["Meals and diets","Repas et régimes"],m27:["Mortuary","Morgue"],
 m28:["Reports and figures","Rapports et chiffres"],m29:SETTINGS,m30:["Clinical content","Contenu clinique"],m31:["Forms and documents","Formulaires et documents"],m32:["Privacy","Confidentialité"],m33:ACCESS,m34:["Audit","Audit"],
 m35:["Links with other systems","Liens avec d’autres systèmes"],m36:["Devices","Appareils"],m37:["Messages","Messages"],m38:["Offline work","Travail hors ligne"],m39:["Hospital sites","Sites de l’hôpital"],m40:["Backup and recovery","Sauvegarde et reprise"]};
// Encounter rights are written with a dot (encounter.read), all others with a colon.
const APPROVES=/approve|authori[sz]e|verify|validate|decide|publish|release|sign(?!al)/,READS=/(^|_|:)(read|view|list|inbox|see|worklist)(_|$)/;
/** Per part of the hospital the furthest a job may go: 0 sees, 1 works in it, 2 also approves. A right without a known part is counted, never hidden. */
export function rightsByPart(permissions:readonly string[],l:Lang):{levels:[string[],string[],string[]];other:number}{
 const by=new Map<string,number>();let other=0;
 for(const p of permissions){
  const [,head,verb]=/^([a-z0-9_]+)[:.](.*)$/i.exec(p)??[],part=head==="encounter"?CLINICAL:PARTS[head??""];
  if(!part){other++;continue;}
  const name=say(l,part),n=APPROVES.test(verb)?2:READS.test(verb)?0:1;by.set(name,Math.max(by.get(name)??0,n));
 }
 const at=(n:number)=>[...by].filter(x=>x[1]===n).map(x=>x[0]).sort(byWords(l));
 return {levels:[at(0),at(1),at(2)],other};
}
export function jobsSheet(jobs:readonly Job[],l:Lang,c:Clock):Sheet{
 const name=(j:Job)=>l==="fr"?j.name_fr:j.name_en;let unknown=0;
 const rows=[...jobs].sort((a,b)=>byWords(l)(name(a),name(b))).map((j):Cell[]=>{
  const r=j.permissions?rightsByPart(j.permissions,l):null;unknown+=r?.other??0;
  return [{text:name(j),bold:true},...(r?r.levels.map(x=>x.join(", ")||null):[null,null,null]),j.has_head_rights?say(l,["Yes","Oui"]):say(l,["No","Non"]),j.password_only?say(l,["Password only","Mot de passe seul"]):say(l,["Password or PIN","Mot de passe ou code PIN"])];
 });
 return {cols:[{label:["Job","Poste"],width:"15%"},{label:["Sees only","Consulte seulement"],width:"20%"},{label:["Sees and works in","Consulte et travaille"],width:"26%"},{label:["Also approves or signs","Approuve ou signe aussi"],width:"20%"},{label:["More rights as head","Droits en plus comme responsable"]},{label:["Signs in with","Connexion"]}],
  sections:[{rows}],facts:[asked(l,c),[say(l,["Jobs","Postes"]),String(jobs.length)]],
  notes:[say(l,["The parts of the hospital are named in plain words. The system checks the exact right at every step.","Les domaines sont nommés simplement. Le système vérifie le droit exact à chaque étape."]),
   ...(unknown?[say(l,["Rights that have no plain name yet, over all jobs: ","Droits sans nom simple pour l’instant, tous postes confondus : "])+unknown+"."]:[])]};
}

export type Item={id:string;recordType:string;status:string;fields:Record<string,unknown>};
export type AssetRow={asset_id:string;current_status:string;title?:string|null;safety_class?:string|null};
export type AssetCount={status:string;safety_class:string;assets:number};
export type Due={assetRef:string;dueAt:string;projection:string};
const ASSET:Record<string,Word>={REGISTERED:{word:["Registered, not accepted yet","Enregistré, pas encore accepté"],tone:"high"},COMMISSIONED:{word:["Accepted, not in use yet","Accepté, pas encore en service"],tone:"low"},ACTIVE:{word:["In use","En service"],tone:"normal"},
 MAINTENANCE:{word:["Under maintenance","En maintenance"],tone:"high"},RETIRED:{word:["Withdrawn","Retiré"],tone:"muted"},COMMISSION_REJECTED:{word:["Refused at acceptance","Refusé à la réception"],tone:"danger"}};
const SAFETY:Record<string,Word>={LOW:{word:["Low","Faible"]},MEDIUM:{word:["Medium","Moyen"]},HIGH:{word:["High","Élevé"]},CRITICAL:{word:["Critical","Critique"]}};
/** The most entries one equipment read gives through the browser. */
export const EQUIPMENT_READ=100;
/** Two reads together: `assets` (name and state, up to 100) and `items` (place, make and serial number, every page). `counts` is every asset held, so a cut list is noticed. */
export function equipmentSheet(items:readonly Item[],assets:readonly AssetRow[]|null,counts:readonly AssetCount[]|null,due:readonly Due[]|null,l:Lang,c:Clock):Sheet{
 const full=new Map(items.filter(x=>x.recordType==="ASSET").map(x=>[x.id,x]));
 type One={id:string;title:string|null;status:string;safety:string;f:Record<string,unknown>|null};
 const all=new Map<string,One>();
 for(const a of assets??[])all.set(a.asset_id,{id:a.asset_id,title:human(a.title),status:a.current_status,safety:a.safety_class??"",f:null});
 for(const x of full.values())all.set(x.id,{id:x.id,title:human(x.fields.title),status:x.status,safety:String(x.fields.safetyClass??""),f:x.fields});
 const next=new Map<string,Due>();
 for(const d of [...due??[]].sort((a,b)=>a.dueAt.localeCompare(b.dueAt)))if(!["DONE","CANCELLED"].includes(d.projection)&&!next.has(d.assetRef))next.set(d.assetRef,d);
 const list=[...all.values()].sort((a,b)=>byWords(l)(a.title??"",b.title??""));
 const total=counts?counts.reduce((n,x)=>n+Number(x.assets),0):null,bare=list.filter(x=>!x.f).length;
 const known=due!==null;
 const when=(id:string):Cell=>{const d=next.get(id);if(!d)return null;const day=dateOf(d.dueAt,c)??"";return d.projection==="OVERDUE"?{text:day+say(l,[" – late"," – en retard"]),tone:"danger"}:d.projection==="DUE"?{text:day+say(l,[" – now"," – à faire"]),tone:"high"}:day;};
 const place=(x:One)=>human(x.f?.locationRef);
 const nowhere=say(l,["Place not recorded","Emplacement non enregistré"]);
 const groups=new Map<string,One[]>();for(const x of list){const p=place(x)??nowhere;groups.set(p,[...groups.get(p)??[],x]);}
 const complete=total===null||list.length>=total;
 return {cols:[{label:["Equipment","Équipement"],width:"26%"},{label:["Make and model","Marque et modèle"],width:"20%"},{label:["Serial number","N° de série"]},{label:["Risk class","Classe de risque"]},{label:["State","État"]},...(known?[{label:["Next maintenance","Prochaine maintenance"] as Bi,nowrap:true}]:[])],
  sections:[...groups].sort((a,b)=>Number(a[0]===nowhere)-Number(b[0]===nowhere)||byWords(l)(a[0],b[0])).map(([title,xs])=>({title,rows:xs.map((x):Cell[]=>[{text:x.title??"",bold:true},[human(x.f?.manufacturer),human(x.f?.model)].filter(Boolean).join(" ")||null,human(x.f?.serial),
   SAFETY[x.safety]?say(l,SAFETY[x.safety].word):null,cell(l,ASSET[x.status]),...(known?[when(x.id)]:[])])})),
  facts:[asked(l,c),[say(l,["Equipment on this list","Équipements sur cette liste"]),String(list.length)],...(total===null?[]:[[say(l,["Equipment recorded in all","Équipements enregistrés au total"]),String(total)] as [string,string]]),
   [say(l,["In use","En service"]),String(list.filter(x=>x.status==="ACTIVE").length)],[say(l,["Under maintenance","En maintenance"]),String(list.filter(x=>x.status==="MAINTENANCE").length)]],
  ...(complete&&known&&!bare?{}:{alerts:[...(complete?[]:[say(l,["This list is not complete: fewer pieces of equipment were read than are recorded.","Cette liste n’est pas complète : moins d’équipements ont été lus qu’il n’y en a d’enregistrés."])]),
   ...(bare?[say(l,["Place, make and serial number could not be read for: ","Emplacement, marque et numéro de série non lus pour : "])+bare+"."]:[]),
   ...(known?[]:[say(l,["The maintenance dates could not be read.","Les dates de maintenance n’ont pas pu être lues."])])]}),
  notes:[...(!known?[]:[say(l,["Next maintenance: planned visits from 90 days ago to 9 months ahead.","Prochaine maintenance : visites prévues depuis 90 jours et sur les 9 mois à venir."])])]};
}

export type Vehicle={registration:string;kind:string;insuranceUntil?:string|null;nextServiceOn?:string|null;status:string;statusNote?:string|null};
export function vehiclesSheet(vehicles:readonly Vehicle[],today:string,l:Lang,c:Clock):Sheet{
 const past=(d:string|null|undefined):Cell=>{const t=dayText(d,c);return t&&String(d)<today?{text:t+say(l,[" – past"," – dépassé"]),tone:"danger"}:t;};
 const rows=(k:string)=>vehicles.filter(v=>(v.kind==="AMBULANCE")===(k==="AMBULANCE")).sort((a,b)=>byWords(l)(a.registration,b.registration)).map((v):Cell[]=>[{text:v.registration,bold:true},
  v.status==="IN_SERVICE"?{text:say(l,["In service","En service"]),tone:"normal"}:v.status==="OUT_OF_SERVICE"?{text:say(l,["Out of service","Hors service"]),tone:"danger"}:null,past(v.insuranceUntil)??{text:say(l,["Not recorded","Non renseigné"]),tone:"high"},past(v.nextServiceOn),text(v.statusNote)]);
 return {cols:[{label:["Registration","Immatriculation"],nowrap:true,width:"17%"},{label:["State","État"],width:"16%"},{label:["Insured until","Assuré jusqu’au"],nowrap:true},{label:["Next service","Prochain entretien"],nowrap:true},{label:["Remark","Remarque"],width:"28%"}],
  sections:[{title:say(l,["Ambulances","Ambulances"]),rows:rows("AMBULANCE")},{title:say(l,["Other vehicles","Autres véhicules"]),rows:rows("UTILITY")}],
  facts:[asked(l,c),[say(l,["Vehicles","Véhicules"]),String(vehicles.length)],[say(l,["In service","En service"]),String(vehicles.filter(v=>v.status==="IN_SERVICE").length)]],
  ...(vehicles.length>=EQUIPMENT_READ?{alerts:[say(l,["This list is not complete: the system gives 100 vehicles at most.","Cette liste n’est pas complète : le système donne 100 véhicules au plus."])]}:{})};
}

export type Setting={key:string;type:string;labelEn:string;labelFr:string;value:unknown;default?:unknown;min?:number;max?:number};
export type SettingPart={title:Bi;settings:Setting[]|null};
export type Hospital={hospitalName:string|null;address:string|null;city?:string|null;phone:string|null;email:string|null;defaultCurrency:string|null;defaultLanguage:string;dateFormat:string;timeFormat:string;openingHours?:string|null;taxNumber?:string|null;authorisationNumber?:string|null};
const CHOICES:Record<string,Bi>={HIDDEN:["Hidden","Masqué"],SHOWN:["Shown","Affiché"],TRIAGE:["At triage","Au triage"],RECEPTION:["At reception","À l’accueil"],ALL:["All","Toutes"],OWN:["Only their own","Seulement les siennes"],NONE:["None","Aucune"],ON:["On","Activé"],OFF:["Off","Désactivé"],YES:["Yes","Oui"],NO:["No","Non"]};
const SECRET=/secret|password|passcode|token|credential|private_?key|api_?key/i;
/** The value of a setting in words, or null when it is not set. "?" = a stored code without a plain name: the sheet says so instead of printing the code. */
export function settingValue(s:Setting,l:Lang,departments:Names|null=null):string|null{
 const v=s.value,yes:Bi=["Yes","Oui"],no:Bi=["No","Non"];
 if(v===null||v===undefined||v==="")return null;
 if(typeof v==="boolean")return say(l,v?yes:no);
 if(typeof v==="number")return s.min===0&&s.max===1&&(v===0||v===1)?say(l,v?yes:no):String(v);
 if(Array.isArray(v)){
  if(!v.length)return say(l,["None","Aucun"]);
  const words=v.map(x=>typeof x==="number"?String(x):x&&typeof x==="object"?text((x as Record<string,unknown>)[l==="fr"?"fr":"en"])??text((x as Record<string,unknown>).payer):null);
  return words.every(Boolean)?words.join(", "):"?";
 }
 // A list of pairs, "BLOOD_BANK=BLB,DOCTORS=MED" (letters of a staff ID): the department by its name, or its code in ordinary letters when nobody holds that name.
 if(typeof v==="string"&&/^[A-Z][A-Z0-9_]*=[^,=]+(?:,[A-Z][A-Z0-9_]*=[^,=]+)*$/.test(v))return v.split(",").map(x=>x.split("=")).map(([code,to])=>{const plain=code.replaceAll("_"," ").toLowerCase();return (departments?.get(code)??plain[0].toUpperCase()+plain.slice(1))+": "+to;}).join(", ");
 if(typeof v==="string"){const w=CHOICES[v];return w?say(l,w):s.type==="CHOICE"||/^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(v)?"?":v;}
 return "?";
}
export function settingsSheet(h:Hospital|null,zone:string|null,parts:readonly SettingPart[],l:Lang,c:Clock,departments:Names|null=null):Sheet{
 const same=(s:Setting)=>JSON.stringify(s.value)===JSON.stringify(s.default);
 const lang=h?.defaultLanguage==="fr"?say(l,["French","Français"]):say(l,["English","Anglais"]);
 const own:[Bi,string|null|undefined][]=h?[[["Hospital name","Nom de l’hôpital"],h.hospitalName],[["Address","Adresse"],h.address],[["City","Ville"],h.city],[["Telephone","Téléphone"],h.phone],[["E-mail on prints","E-mail sur les impressions"],h.email],[["Opening hours","Heures d’ouverture"],h.openingHours],
  [["Tax number","Numéro de contribuable"],h.taxNumber],[["Authorisation number","Numéro d’autorisation"],h.authorisationNumber],[["Currency","Devise"],h.defaultCurrency],[["Language","Langue"],lang],[["Time zone","Fuseau horaire"],zone],[["Date format","Format de date"],l==="fr"?h.dateFormat.replaceAll("D","J").replaceAll("Y","A"):h.dateFormat],
  [["Clock","Horloge"],h.timeFormat==="12H"?say(l,["12 hours","12 heures"]):say(l,["24 hours","24 heures"])]]:[];
 let secret=0;const unnamed=say(l,["Set, see the settings page","Défini, voir la page des paramètres"]);
 const sections=[{title:say(l,["The hospital","L’hôpital"]),rows:own.map(([k,v]):Cell[]=>[say(l,k),{text:text(v)??"",bold:true},null])},
  ...parts.filter(p=>p.settings).map(p=>({title:say(l,p.title),rows:p.settings!.filter(s=>{if(SECRET.test(s.key)){secret++;return false;}return true;})
   .map(s=>({s,name:l==="fr"?s.labelFr:s.labelEn})).sort((a,b)=>byWords(l)(a.name,b.name)).map(({s,name}):Cell[]=>{const v=settingValue(s,l,departments);
    return [name,{text:v==="?"?unnamed:v??"",bold:true},s.default===undefined?null:same(s)?say(l,["As installed","Comme à l’installation"]):{text:say(l,["Changed by the hospital","Modifié par l’hôpital"]),tone:"low"}];})}))].filter(s=>s.rows.length);
 const left=parts.filter(p=>!p.settings).map(p=>say(l,p.title));
 return {cols:[{label:["Setting","Paramètre"],width:"52%"},{label:["Value","Valeur"],width:"28%"},{label:["Compared with the installation","Par rapport à l’installation"]}],sections,
  facts:[asked(l,c),[say(l,["Settings","Paramètres"]),String(sections.reduce((n,s)=>n+s.rows.length,0))]],
  notes:[say(l,["The rules of triage, wards, laboratory, imaging and pharmacy are on their own settings pages and are not in this list.","Les règles du triage, des services, du laboratoire, de l’imagerie et de la pharmacie sont sur leurs propres pages de paramètres et ne figurent pas ici."]),
   ...(left.length?[say(l,["Could not be read, or your job may not see it: ","Non lu, ou non visible pour votre poste : "])+left.join(", ")+"."]:[]),
   ...(secret?[say(l,["Secret values are never printed. Left out: ","Les valeurs secrètes ne sont jamais imprimées. Omises : "])+secret+"."]:[])]};
}

export type Diet={patientLabel:string;wardCode:string;bedCode:string;orderStatus:string|null;dietCategory:string|null;texture:string|null;restrictions:string[]|null;allergenCodes:string[]|null;allergyWords?:string[]|null;noKnownAllergies:boolean|null;fastingReason:string|null;fastingUntil:string|null};
/** Foods left out for another reason than an allergy. The allergens have the words of the diet page: one code, one meaning. */
const FOOD:Record<string,Bi>={PORK:["Pork","Porc"],BEEF:["Beef","Bœuf"]};
/** An allergy is never dropped: one without a known name is printed as it was written. */
const food=(codes:readonly string[],l:Lang)=>[...new Set(codes.map(x=>{const code=x.toUpperCase();return FOOD[code]?say(l,FOOD[code]):allergenKnown(code)?allergenName(code,l):x.replaceAll("_"," ").toLowerCase();}))].join(", ");
export function dietsSheet(list:readonly Diet[],wards:Names|null,l:Lang,c:Clock):Sheet{
 const ward=(x:Diet)=>wards?.get(x.wardCode)??x.wardCode,groups=new Map<string,Diet[]>();
 for(const x of list)groups.set(ward(x),[...groups.get(ward(x))??[],x]);
 return {cols:[{label:["Bed","Lit"],nowrap:true},{label:["Patient","Patient"],width:"24%"},{label:["Diet","Régime"]},{label:["Texture","Texture"]},{label:["Restrictions","Restrictions"]},{label:["Food allergies","Allergies alimentaires"],width:"18%"},{label:["Fasting until","À jeun jusqu’au"],nowrap:true}],
  sections:[...groups].sort((a,b)=>byWords(l)(a[0],b[0])).map(([title,xs])=>({title,rows:xs.sort((a,b)=>byWords(l)(a.bedCode,b.bedCode)).map((x):Cell[]=>[{text:x.bedCode,bold:true},x.patientLabel,
   !x.dietCategory?{text:say(l,["No diet ordered","Aucun régime prescrit"]),tone:"high"}:x.orderStatus==="APPROVED"?enumLabel(l,"diet",x.dietCategory):{text:enumLabel(l,"diet",x.dietCategory)+say(l,[" – not approved"," – non approuvé"]),tone:"high"},
   x.texture?enumLabel(l,"texture",x.texture):null,x.restrictions?.length?food(x.restrictions,l):null,
   x.allergyWords?.length?{text:x.allergyWords.join(", "),tone:"danger"}:x.allergenCodes?.length?{text:food(x.allergenCodes,l),tone:"danger"}:x.noKnownAllergies?say(l,["None known","Aucune connue"]):{text:say(l,["Not checked","Non vérifiées"]),tone:"high"},
   x.fastingReason?{text:momentOf(x.fastingUntil,c)??say(l,["Until further notice","Jusqu’à nouvel ordre"]),tone:"danger"}:null])})),
  facts:[asked(l,c),[say(l,["Patients","Patients"]),String(list.length)],[say(l,["Fasting","À jeun"]),String(list.filter(x=>x.fastingReason).length)],[say(l,["With a food allergy","Avec une allergie alimentaire"]),String(list.filter(x=>x.allergenCodes?.length||x.allergyWords?.length).length)]]};
}

/** The 22 chapters of ICD-10: first and last three-character code. */
export const CHAPTERS:readonly {from:string;to:string;name:Bi}[]=[
 {from:"A00",to:"B99",name:["Infectious and parasitic diseases","Maladies infectieuses et parasitaires"]},{from:"C00",to:"D48",name:["Tumours","Tumeurs"]},{from:"D50",to:"D89",name:["Blood and immune system","Sang et système immunitaire"]},
 {from:"E00",to:"E90",name:["Endocrine, nutrition and metabolism","Endocrinologie, nutrition et métabolisme"]},{from:"F00",to:"F99",name:["Mental and behavioural disorders","Troubles mentaux et du comportement"]},{from:"G00",to:"G99",name:["Nervous system","Système nerveux"]},
 {from:"H00",to:"H59",name:["Eye","Œil"]},{from:"H60",to:"H95",name:["Ear","Oreille"]},{from:"I00",to:"I99",name:["Heart and circulation","Cœur et circulation"]},{from:"J00",to:"J99",name:["Respiratory system","Appareil respiratoire"]},{from:"K00",to:"K93",name:["Digestive system","Appareil digestif"]},
 {from:"L00",to:"L99",name:["Skin","Peau"]},{from:"M00",to:"M99",name:["Bones, joints and muscles","Os, articulations et muscles"]},{from:"N00",to:"N99",name:["Kidneys, urinary and genital organs","Reins, organes urinaires et génitaux"]},{from:"O00",to:"O99",name:["Pregnancy, childbirth and after","Grossesse, accouchement et suites"]},
 {from:"P00",to:"P96",name:["Conditions of the newborn","Affections du nouveau-né"]},{from:"Q00",to:"Q99",name:["Congenital malformations","Malformations congénitales"]},{from:"R00",to:"R99",name:["Symptoms and abnormal findings","Symptômes et résultats anormaux"]},{from:"S00",to:"T98",name:["Injuries and poisoning","Lésions et empoisonnements"]},
 {from:"U00",to:"U99",name:["Special codes","Codes particuliers"]},{from:"V01",to:"Y98",name:["External causes","Causes externes"]},{from:"Z00",to:"Z99",name:["Contact with health services","Recours aux services de santé"]}];
export type CodeSystem={id:string;name:string;systemUri?:string|null;effectiveVersion?:{versionLabel?:string;conceptCount?:number}|null};
export const icd10Of=(systems:readonly CodeSystem[])=>systems.find(s=>s.effectiveVersion&&/(icd|cim)[-_ /]?10/i.test(s.name+" "+(s.systemUri??"")))??null;
export type Concept={code:string;displayEn:string;displayFr?:string|null};
type ConceptPage={items:Concept[];total:number};
export const CONCEPTS_READ=100;
/** The pages that hold one chapter, found by halving: the service sorts by code, so 14,000 codes are never read for one chapter. */
export async function readChapter(ch:{from:string;to:string},page:(n:number)=>Promise<ConceptPage>):Promise<Concept[]>{
 const first=await page(0),pages=Math.ceil(first.total/CONCEPTS_READ),kept=new Map<number,ConceptPage>([[0,first]]);
 const at=async(n:number)=>{const p=kept.get(n)??await page(n);kept.set(n,p);return p;};
 const key=(x:Concept|undefined)=>(x?.code??"").toUpperCase().slice(0,3);
 /** The first page whose last code comes after `code`; `pages` when there is none. */
 const seek=async(after:(k:string)=>boolean)=>{let lo=0,hi=pages;while(lo<hi){const mid=(lo+hi)>>1;if(after(key((await at(mid)).items.at(-1))))hi=mid;else lo=mid+1;}return lo;};
 const start=await seek(k=>k>=ch.from),end=await seek(k=>k>ch.to),all:Concept[]=[];
 for(let n=start;n<=Math.min(end,pages-1);n+=6)for(const p of await Promise.all(Array.from({length:Math.min(6,Math.min(end,pages-1)-n+1)},(_,i)=>at(n+i))))all.push(...p.items);
 return all.filter(x=>/^[A-Z]\d\d/i.test(x.code)&&key(x)>=ch.from&&key(x)<=ch.to);
}
/** `system` null: no ICD-10 is loaded in this hospital. */
export function diagnosesSheet(system:CodeSystem|null,ch:{from:string;to:string;name:Bi},concepts:readonly Concept[],l:Lang,c:Clock):Sheet{
 const untranslated=l==="fr"?concepts.filter(x=>!text(x.displayFr)).length:0;
 return {cols:[{label:["Code","Code"],nowrap:true,width:"14%"},{label:["Diagnosis","Diagnostic"]}],
  sections:[{title:ch.from+" – "+ch.to+" · "+say(l,ch.name),rows:concepts.map((x):Cell[]=>[{text:x.code,bold:/^[A-Z]\d\d$/i.test(x.code)},(l==="fr"?text(x.displayFr):null)??x.displayEn])}],
  facts:[asked(l,c),[say(l,["Chapter","Chapitre"]),say(l,ch.name)],[say(l,["Diagnoses","Diagnostics"]),system?String(concepts.length):""],[say(l,["Version","Version"]),text(system?.effectiveVersion?.versionLabel)??""]],
  notes:[...(system?[]:[say(l,["No ICD-10 list is loaded in this hospital yet. It is imported on the terminology page.","Aucune liste CIM-10 n’est encore chargée dans cet hôpital. Elle s’importe sur la page terminologie."])]),
   ...(untranslated?[say(l,["","Diagnostics sans libellé français, écrits en anglais : "])+untranslated+"."]:[])]};
}

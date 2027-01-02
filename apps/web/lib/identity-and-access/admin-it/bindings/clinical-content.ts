/**
 * Registers of the clinical content service: competency (Module competency), terms (Terminology), formulary (Formulary), rules (Clinical rule
 * packages) and validations (Content validation). Rules and validations are two views of the same packages, so they stay in one file.
 */
import {call as content} from "../../../content/client";
import {moduleLabel,screenPath} from "../../../app-shell/workforce-routes.mjs";
import {mayRead} from "../../../app-shell/viewer-access";
import {stateWord as word} from "../../../../components/reliability/state-words";
import type {Row} from "../model.ts";
import type {FieldDef} from "../spec-types.ts";
import {listOf,NOT_YOURS,s,row,dateOnly,when,versions,stateOf,arr,type ReadResult,type Plain,type ActResult,type Binding,type R,type Wire,type Ctx,
 type Values} from "./shared";

const contentList=async(path:string,query:Record<string,
 string|number>={page:0,size:100}):Promise<ReadResult>=>listOf(await content<unknown>("GET",path,{query}) as unknown as Plain);
const contentPost=async(path:string,body:unknown):Promise<ActResult>=>{
 const r=await content<unknown>("POST",path,{body});return r.ok?{ok:true}:{ok:false,code:r.code};};

/** Recorded on the governance part of the content approvals, with the qualification, the registration and the evidence. */
export const COMPETENCY:Binding={makeAt:screenPath("M30-S04")+"?forms=open#competency-form",
 read:async()=>mayRead("competencies")?contentList("governance/competencies"):NOT_YOURS,
 map:(r,ctx)=>{const live=!r.revokedAt&&Date.parse(s(r.validUntil))>Date.now();
  return row(s(r.id),r.revokedAt?"RETIRED":live?"ACTIVE":"CLOSED",
   {who:ctx.who(r.reviewerId),mod:moduleLabel(s(r.moduleId),ctx.lang),to:dateOnly(r.validUntil,ctx.lang),
    ev:[s(r.qualification),s(r.registrationRef),s(r.evidenceRef)].filter(Boolean).join(" · ")},
   {title:ctx.who(r.reviewerId),at:s(r.verifiedAt),by:ctx.who(r.verifiedBy),
    log:r.revokedAt?[{at:when(r.revokedAt,ctx.lang),by:ctx.who(r.revokedBy),what:ctx.lang==="fr"?"Habilitation retirée":"Competency withdrawn",
      note:s(r.revokeReason)||undefined}]:[]});},
 why:["A competency is recorded already verified by a second person, with a qualification, registration and evidence reference, on the clinical governance screen; the drawn form is not sent from here, so Approve and Refuse have no separate step. Withdrawing works here.",
  "Une habilitation est enregistrée déjà vérifiée par une seconde personne, avec qualification, enregistrement et référence de preuve, sur l’écran de gouvernance clinique ; le formulaire dessiné n’est pas envoyé d’ici, donc Approuver et Refuser n’ont pas d’étape distincte. Retirer fonctionne ici."],
 acts:{revoke:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>contentPost("governance/competencies/"+row.key+"/revoke",
    {reason:s(v.why).trim()})}}
};
const termSystems=new Map<string,string>();

/** The code system a drawn "System" choice names (ICD-10, LOINC or Local), matched on the system's name or address. */
const termSystem=(v:unknown)=>{const want=s(v).split("|")[0].trim().toLowerCase().replace(/[^a-z0-9]/g,"");if(!want)return "";
 for(const [id,label] of termSystems)if(label.toLowerCase().replace(/[^a-z0-9]/g,"").includes(want))return id;return "";};

export const TERMS:Binding={forms:true,
 read:()=>contentList("code-systems"),
 map:r=>{const ev=(r.effectiveVersion as R)||null;termSystems.set(s(r.id),s(r.name)+" "+s(r.systemUri));
  return row(s(r.id),ev?"ACTIVE":"DRAFT",{system:s(r.name),code:s(r.systemUri),name:s(r.name),ver:s(ev?.versionLabel),syn:"",map:""},
   {title:s(r.name),at:s(ev?.effectiveFrom??r.createdAt)});},
 why:["The list shows each code system and its version in use. Terms are added by importing a checked version on the terminology screen; adding a single local term and retiring it have no step here.",
  "La liste montre chaque système de codes et sa version en usage. Les termes s’ajoutent en important une version contrôlée sur l’écran terminologie ; ajouter un terme local isolé et le retirer n’ont pas d’étape ici."],
 /* Add a local term / Retire: one term changed through a new checked version of the code system (clinical-content-core). */
 create:{check:v=>termSystem(v.system)&&/^[A-Za-z0-9._-]{1,64}$/.test(s(v.code).trim())&&s(v.name).trim()?null:"system",
  run:async v=>contentPost("code-systems/"+termSystem(v.system)+"/terms",
   {code:s(v.code).trim(),displayEn:s(v.name).trim().slice(0,500),displayFr:null,parent:null,
   synonyms:s(v.syn).split(/[;,]/).map(x=>x.trim()).filter(Boolean).slice(0,50)})},
 acts:{retire:{add:[{k:"code",en:"Code of the term to retire",fr:"Code du terme à retirer",type:"text",opts:"",req:true}],
  check:v=>/^[A-Za-z0-9._-]{1,64}$/.test(s(v.code).trim())&&s(v.why).trim().length>=5?null:"code",
  run:async (row,v)=>contentPost("code-systems/"+row.key+"/terms/"+encodeURIComponent(s(v.code).trim())+"/retirement",{reason:s(v.why).trim().slice(0,300)})}}
};
const FORM_STATE:Record<string,string>={APPROVED:"PUBLISHED",WITHDRAWN:"RETIRED",SUPERSEDED:"RETIRED"};
const formDecide=(approve:boolean):Wire=>({noReason:approve,check:v=>approve||s(v.why).trim().length>0?null:"reason",
 run:async (row,v)=>contentPost("formulary/"+row.key+"/decision",
  {expectedVersion:versions.get("f:"+row.key)??0,approve,note:approve?null:s(v.why).trim().slice(0,300)})});
const formRaw=new Map<string,R>();

export const FORMULARY:Binding={forms:true,
 read:()=>contentList("formulary"),
 map:(r,ctx)=>{versions.set("f:"+s(r.id),Number(r.version));formRaw.set(s(r.id),r);
  const name=ctx.lang==="fr"?s(r.productDisplayFr)||s(r.productDisplayEn):s(r.productDisplayEn);
  return row(s(r.id),FORM_STATE[s(r.status)]??stateOf(r.status),{name,form:s(r.formulation),routes:word(ctx.lang,r.route),limit:"",ver:s(r.versionNo)},
   {title:name,at:s(r.updatedAt),by:ctx.who(r.authorId)});},
 why:["A formulary entry names a product from the medicines terminology, one coded route and its limits, made on the formulary screen; the drawn free-text form is not sent from here. Send, Approve, Refuse, Stop and New version work here (the service keeps no reason for stopping; a new version copies the approved entry as a draft).",
  "Une entrée du formulaire désigne un produit de la terminologie des médicaments, une voie codée et ses limites, sur l’écran formulaire ; le formulaire libre dessiné n’est pas envoyé d’ici. Envoyer, Approuver, Refuser, Arrêter et Nouvelle version fonctionnent ici (le service ne garde pas de motif d’arrêt ; une nouvelle version copie l’entrée approuvée en brouillon)."],
 acts:{ok:formDecide(true),no:formDecide(false),
  send:{run:async row=>contentPost("formulary/"+row.key+"/submit",{expectedVersion:versions.get("f:"+row.key)??0})},
  stop:{noReason:true,run:async row=>contentPost("formulary/"+row.key+"/withdraw",{expectedVersion:versions.get("f:"+row.key)??0})},
  /* New version: a new DRAFT entry with the same entry key; the service numbers it and links it to the approved one it supersedes. */
  new:{noReason:true,run:async row=>{const r=formRaw.get(row.key);if(!r)return {ok:false,code:"not_found"};
   return contentPost("formulary",{entryKey:s(r.entryKey),productVersionId:s(r.productVersionId),productCode:s(r.productCode),formulation:s(r.formulation),
    route:s(r.route),permittedUse:s(r.permittedUse),restrictions:arr(r.restrictions)});}}}
};
const PKG_STATE:Record<string,string>={APPROVED:"CHECKED",VALIDATED:"DRAFT",IN_REVIEW:"SUBMITTED",VALIDATION_FAILED:"FAILED",REVOKED:"RETIRED"};

/** Packages read with the rule-package activations in force, so an approved package that is live shows as Active. */
const packagesRead=async():Promise<ReadResult>=>{
 const [p,act]=await Promise.all([contentList("packages"),contentList("activations/active",{})]);
 if(!p.ok)return p;
 const live=act.ok?(act.items as R[]).filter(a=>s(a.subjectType)==="RULE_PACKAGE"):[];
 return {ok:true,items:p.items.map(x=>({...(x as R),_live:live}))};
};
const pkgStatus=new Map<string,string>();
const pkgRow=(r:R,ctx:Ctx)=>{
 const live=((r._live as R[])||[]).find(a=>s(a.subjectKey)===s(r.packageKey));
 versions.set("p:"+s(r.id),Number(r.version));pkgStatus.set(s(r.id),s(r.status));
 if(live){versions.set("a:"+s(r.packageKey),Number(live.version));active.set(s(r.packageKey),s(live.id));}else active.delete(s(r.packageKey));
 const on=live&&s(live.subjectId)===s(r.id);
 return row(s(r.id),on?"ACTIVE":PKG_STATE[s(r.status)]??stateOf(r.status),{name:s(r.packageKey),ver:s(r.versionNo),inv:"",src:s(r.sourceAttribution),dep:""},
  {title:s(r.packageKey),at:s(r.updatedAt),by:ctx.who(r.authorId),extra:[["key",s(r.packageKey)]]});
};
const active=new Map<string,string>();
const pkgKey=(row:Row)=>row.extra?.find(x=>x[0]==="key")?.[1]??row.title??"";
const REVIEW_ADD:FieldDef[]=[
 {k:"role",en:"Review as",fr:"Relecture en tant que",type:"select",opts:"Clinical|Clinique;Policy|Politique",req:true},
 {k:"days",en:"Approval valid for (days, 1 to 365)",fr:"Approbation valable (jours, 1 à 365)",type:"number",opts:"",req:true}];
const reviewCheck=(v:Values)=>{const d=Number(v.days);return Number.isInteger(d)&&d>=1&&d<=365?null:"days";};
const pkgReview=(approve:boolean):Wire=>({add:REVIEW_ADD,check:v=>reviewCheck(v)??(approve||s(v.why).trim()?null:"reason"),
 run:async (row,v)=>contentPost("packages/"+row.key+"/review",
  {expectedVersion:versions.get("p:"+row.key)??0,role:s(v.role).startsWith("Policy")?"POLICY":"CLINICAL",approve,
  reason:approve?(s(v.why).trim()||"Approved"):s(v.why).trim().slice(0,500),validForDays:Number(v.days)})});

export const RULES:Binding={forms:true,
 read:packagesRead,map:(r,ctx)=>pkgRow(r,ctx),
 why:["Writing a package and its rules is made on the content package screen with its definition and test cases; the drawn create form is not sent from here. Send runs the package's test cases and, when they pass, sends it for review; Approve and Refuse record a clinical or policy review by someone other than the author; Activate and Roll back use the activation record.",
  "Écrire un paquet et ses règles se fait sur l’écran des paquets de contenu avec sa définition et ses cas d’essai ; le formulaire de création dessiné n’est pas envoyé d’ici. Envoyer exécute les cas d’essai et, s’ils passent, envoie le paquet en relecture ; Approuver et Refuser enregistrent une relecture clinique ou politique par une autre personne que l’auteur ; Activer et Revenir en arrière utilisent l’enregistrement d’activation."],
 acts:{
  send:{run:async row=>{
   let st=pkgStatus.get(row.key);
   if(st==="DRAFT"){const r=await content<{status?:string;version?:number}>("POST","packages/"+row.key+"/validate",
     {body:{expectedVersion:versions.get("p:"+row.key)??0}});
    if(!r.ok)return {ok:false,code:r.code};st=s(r.data?.status);if(st!=="VALIDATED")return {ok:false,code:"validation_failed"};
    versions.set("p:"+row.key,Number(r.data?.version??(versions.get("p:"+row.key)??0)+1));}
   return contentPost("packages/"+row.key+"/submit",{expectedVersion:versions.get("p:"+row.key)??0});}},
  ok:pkgReview(true),no:pkgReview(false),
  on:{run:async row=>{const r=await content<unknown>("POST","activations",
     {body:{subjectType:"RULE_PACKAGE",subjectId:row.key,expectedActiveId:active.get(pkgKey(row))??null}});return r.ok?{ok:true}:{ok:false,code:r.code};}},
  back:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{const id=active.get(pkgKey(row));if(!id)return {ok:false,code:"not_found"};
   return contentPost("activations/"+id+"/rollback",{expectedVersion:versions.get("a:"+pkgKey(row))??0,reason:s(v.why).trim()});}}
 }
};
const VAL_STATE:Record<string,string>={VALIDATED:"OPEN",VALIDATION_FAILED:"OPEN",IN_REVIEW:"OPEN",APPROVED:"CLOSED"};

export const VALIDATIONS:Binding={forms:true,
 read:async()=>{const r=await packagesRead();return r.ok?{ok:true,items:r.items.filter(x=>Object.hasOwn(VAL_STATE,s((x as R).status)))}:r;},
 map:(r,ctx)=>{const base=pkgRow(r,ctx);const failed=s(r.status)==="VALIDATION_FAILED";
  return {...base,st:VAL_STATE[s(r.status)]??"OPEN",
   v:{pkg:s(r.packageKey)+" v"+s(r.versionNo),cases:"",failed:failed?(ctx.lang==="fr"?"Oui":"Yes"):(ctx.lang==="fr"?"Aucun":"None")},urgent:failed};},
 why:["The list shows rule packages whose test cases have run: failed, passed, in review or approved. The test cases run when a package is sent (Clinical rule packages); a separate test-run record has no step. Clinical sign-off is the clinical review of a package in review, by someone other than its author.",
  "La liste montre les paquets de règles dont les cas d’essai ont été exécutés : échoués, réussis, en relecture ou approuvés. Les cas d’essai s’exécutent à l’envoi d’un paquet (Règles cliniques) ; un enregistrement d’essai séparé n’a pas d’étape. La signature clinique est la relecture clinique d’un paquet en relecture, par une autre personne que son auteur."],
 acts:{sign:{add:[REVIEW_ADD[1]],check:v=>reviewCheck(v),
  run:async (row,v)=>pkgStatus.get(row.key)!=="IN_REVIEW"?{
   ok:false,code:"invalid_transition"}:contentPost("packages/"+row.key+"/review",
   {expectedVersion:versions.get("p:"+row.key)??0,role:"CLINICAL",approve:true,reason:"Clinical sign-off: no failure left open",validForDays:Number(v.days)})}}
};

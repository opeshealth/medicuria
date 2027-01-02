/**
 * Registers of the reliability service: health (Service health), incidents (IT incidents), backups (Backups), recovery (Recovery) and interruptions
 * (Service interruptions).
 */
import {call as reliability} from "../../../reliability/client";
import type {Bi} from "../spec-types.ts";
import {SPEC} from "../spec.ts";
import {partWord,stateWord as word} from "../../../../components/reliability/state-words";
import type {FieldDef} from "../spec-types.ts";
import {s,pageList,versions,row,stateOf,when,fromKind,pick,type Binding,type ActResult,type Ctx,type Wire} from "./shared";

const todayAt=(hhmm:unknown)=>{const m=/^(\d{2}):(\d{2})$/.exec(s(hhmm));if(!m)return null;const d=new Date();d.setHours(Number(m[1]),Number(m[2]),0,0);
 return d.toISOString();};
const INTERRUPTION_STATE:Record<string,string>={OPEN:"OPEN",RESTORED:"CHECKED",CLOSED:"CLOSED"};

export const INTERRUPTIONS:Binding={
 read:()=>pageList(reliability("GET","interruptions",{query:{page:0,size:100}})),
 map:(r,ctx)=>{versions.set("i:"+s(r.id),Number(r.version));
  return row(s(r.id),INTERRUPTION_STATE[s(r.status)]??stateOf(r.status),
   {what:s(r.affected),local:s(r.stillWorks),paper:s(r.downtimeProcedure),since:when(r.startedAt,ctx.lang)},
   {title:s(r.affected),at:s(r.startedAt),by:ctx.who(r.declaredBy),urgent:s(r.status)==="OPEN",
    log:[...(r.restoredAt?[{at:when(r.restoredAt,ctx.lang),by:ctx.who(r.restoredBy),what:ctx.lang==="fr"?"Service rétabli":"Service restored"}]:[]),
     ...(r.closedAt?[{at:when(r.closedAt,ctx.lang),by:ctx.who(r.closedBy),what:ctx.lang==="fr"?"Saisies papier reprises":"Paper entries caught up"}]:[])]});},
 why:["Declaring, restoring and closing an interruption are recorded by the reliability service; each step is audited.",
  "Déclarer, rétablir et clore une interruption sont enregistrés par le service de fiabilité ; chaque étape est auditée."],
 create:{check:v=>todayAt(v.since)?null:"since",
  run:async v=>{const r=await reliability<unknown>("POST","interruptions",
    {body:{affected:s(v.what).trim(),stillWorks:s(v.local).trim(),downtimeProcedure:s(v.paper).trim(),startedAt:todayAt(v.since)}});
   return r.ok?{ok:true}:{ok:false,code:r.code};}},
 acts:{
  back:{noReason:true,check:v=>todayAt(v.at)?null:"at",
   run:async (row,v)=>{const r=await reliability<unknown>("POST","interruptions/"+row.key+"/restoration",
     {body:{expectedVersion:versions.get("i:"+row.key)??0,restoredAt:todayAt(v.at)}});return r.ok?{ok:true}:{ok:false,code:r.code};}},
  close:{noReason:true,run:async row=>{const r=await reliability<unknown>("POST","interruptions/"+row.key+"/closure",
     {body:{expectedVersion:versions.get("i:"+row.key)??0}});return r.ok?{ok:true}:{ok:false,code:r.code};}}
 }
};
const REL_WHY:Bi=["Reliability steps are made on the reliability screens with the service's own versions and checks; the drawn forms are not sent from here yet.",
 "Les étapes de fiabilité se font sur les écrans de fiabilité avec les versions et contrôles du service ; les formulaires dessinés ne sont pas encore envoyés d’ici."];

/** The key the service knows a service by, per row of the list. */
const serviceKeys=new Map<string,string>();

export const HEALTH:Binding={
 /* Open an incident: declared in the incident register for this service, with the reason as its impact. */
 acts:{inc:{add:SPEC.screens.incidents.f.filter(f=>f.k==="sev"),check:v=>SEV[s(v.sev)]?s(v.why).trim()?null:"reason":"sev",
  run:async (row,v)=>relPost("incidents",{title:s(row.title).slice(0,200),severity:SEV[s(v.sev)],serviceKey:serviceKeys.get(row.key)||null,impact:s(v.why).trim().slice(0,500)})}},
 read:async()=>{const r=await reliability<{services:unknown[]}>("GET","health-board");return r.ok?{ok:true,items:r.data.services}:fromKind(r);},
 map:r=>{const sig=(r.signals as Record<string,unknown>)||{};
  serviceKeys.set(s(r.id??r.serviceKey),s(r.serviceKey));
  return row(s(r.id??r.serviceKey),r.health==="UNHEALTHY"?"FAILED":stateOf(r.health),
   /* The service names its measures by kind (SignalKind): the 95th-percentile response time, the backlog and the saturation. */
   {svc:s(r.name),resp:s(sig.LATENCY_P95_MS??""),back:s(sig.BACKLOG??""),cap:s(sig.SATURATION_PCT??"")},{title:s(r.name)});},
 /* An empty list would read as "all is well". */
 none:["No service reports its health to this list yet, so an empty list does not mean that everything works. The state of the server and of the links between services is shown above this list.",
  "Aucun service n’envoie encore son état à cette liste : une liste vide ne veut pas dire que tout fonctionne. L’état du serveur et des liens entre les services est affiché au-dessus de cette liste."],
 why:REL_WHY
};
const incStatus=new Map<string,string>();
const relPost=async(path:string,body:unknown):Promise<ActResult>=>{
 const r=await reliability<unknown>("POST",path,{body});return r.ok?{ok:true}:{ok:false,code:r.code};};
const SEV:Record<string,string>={Low:"SEV3",High:"SEV2",Critical:"SEV1"};

export const INCIDENTS:Binding={
 read:async()=>pageList(reliability("GET","incidents",{query:{page:0,size:100}})),
 /* The list has no timeline: the incident itself gives it, oldest first. */
 history:async(key,ctx)=>{const r=await reliability<{timeline?:Record<string,unknown>[]}>("GET","incidents/"+key);if(!r.ok)return [];
  return (r.data.timeline??[]).map(l=>({at:when(l.at,ctx.lang),by:ctx.who(l.actorId),
   what:s(l.kind)==="NOTE"?(ctx.lang==="fr"?"Ajout à la chronologie":"Added to the timeline"):word(ctx.lang,l.kind),note:s(l.text)||undefined})).reverse();},
 /* The service takes no owner when an incident is declared: the person who acknowledges it becomes its owner (IncidentService), so the drawn Owner box is not asked. */
 create:{without:["owner"],about:["The person who takes the incident in hand becomes its owner.","La personne qui prend l’incident en charge en devient le responsable."],
  check:v=>SEV[s(v.sev)]&&s(v.title).trim()&&s(v.impact).trim()?null:"sev",
  run:async v=>relPost("incidents",{title:s(v.title).trim().slice(0,200),severity:SEV[s(v.sev)],serviceKey:null,impact:s(v.impact).trim().slice(0,500)})},
 acts:{
  /* Add to the timeline: a note kept in the incident timeline (added to, never edited). */
  log:{noReason:true,check:v=>{const x=s(v.note).trim();return x&&x.length<=500?null:"note";},
   run:async (row,v)=>relPost("incidents/"+row.key+"/notes",{kind:"NOTE",text:s(v.note).trim()})},
  /* Service recovered: acknowledged first when still open, then marked mitigated with the reason as the status text. */
  rec:{check:v=>s(v.why).trim().length>=5?null:"reason",run:async (row,v)=>{
   if(incStatus.get(row.key)==="OPEN"){const a=await relPost("incidents/"+row.key+"/acknowledgement",{expectedVersion:versions.get("inc:"+row.key)??0});
    if(!a.ok)return a;versions.set("inc:"+row.key,(versions.get("inc:"+row.key)??0)+1);}
   return relPost("incidents/"+row.key+"/status",{expectedVersion:versions.get("inc:"+row.key)??0,to:"MITIGATED",text:s(v.why).trim().slice(0,500)});}},
  /* Close with lessons: resolved by someone other than the owner or declarer (the service checks), with the lesson as verification evidence. */
  close:{noReason:true,check:v=>{const x=s(v.lesson).trim();return x.length>=5&&x.length<=300?null:"lesson";},
   run:async (row,v)=>relPost("incidents/"+row.key+"/resolution",{expectedVersion:versions.get("inc:"+row.key)??0,verificationEvidence:s(v.lesson).trim()})}},
 map:(r,ctx)=>{versions.set("inc:"+s(r.id),Number(r.version));incStatus.set(s(r.id),s(r.status));
  return row(s(r.id),stateOf(r.status),{title:s(r.title),impact:s(r.impact),owner:ctx.who(r.ownerId),sev:word(ctx.lang,r.severity)},
   {title:s(r.title),at:s(r.declaredAt),urgent:Boolean(r.ackOverdue)});},
 why:REL_WHY
};

/** A small backup is told in kB: "0 MB" would look like an empty one. */
const sizeWord=(n:number)=>n<1048576?Math.ceil(n/1024)+" kB":Math.round(n/1048576)+" MB";

/** What a backup holds, as staff read it. */
const BACKUP_KIND:Record<string,[string,string]>={FULL:["Full","Complète"],INCREMENTAL:["Changes since the last one","Changements depuis la dernière"],WAL_ARCHIVE:["Running log","Journal continu"]};
/** A backup is tested once: the service refuses a second test, so a tested one reads Checked. */
const BACKUP_STATE:Record<string,string>={RECORDED:"DONE",SUCCEEDED:"DONE",COMPLETED:"DONE",VERIFIED:"CHECKED",VERIFICATION_FAILED:"FAILED"};

/** The one box of the check: the evidence the service keeps with it (3 to 160 characters). */
const EVIDENCE:FieldDef={k:"evidence",en:"Restore exercise or procedure followed",fr:"Exercice de restauration ou procédure suivie",type:"text",opts:"",req:true};
const CHECK_PASSED:Bi=["The server checked the backup file: every check passed. The backup reads Checked.","Le serveur a contrôlé le fichier de sauvegarde : tous les contrôles sont réussis. La sauvegarde est marquée Vérifié."];
const CHECK_FAILED:Bi=["The server checked the backup file: at least one check failed. The backup reads Failed; its checks are listed under Other forms.","Le serveur a contrôlé le fichier de sauvegarde : au moins un contrôle a échoué. La sauvegarde est marquée Échec ; ses contrôles sont listés sous Autres formulaires."];
const bi=(b:Bi,lang:string)=>b[lang==="fr"?1:0];
/** "Last restore test": what the list itself knows of the check, its result and who ran it. The list carries no time of the check. */
const testWord=(r:Record<string,unknown>,ctx:Ctx)=>{const fr=ctx.lang==="fr",st=s(r.status),by=r.verifiedBy?ctx.who(r.verifiedBy):"";
 if(st!=="VERIFIED"&&st!=="VERIFICATION_FAILED")return fr?"Pas encore testée":"Not tested yet";
 return (st==="VERIFIED"?(fr?"Réussi":"Passed"):(fr?"Échoué":"Failed"))+(by?" · "+by:"");};

export const BACKUPS:Binding={
 /* The drawn step asked "Passed or Failed" and then ran the server's own check whichever was chosen. It is now one honest thing: the server opens
    the backup file and checks it (present, unchanged, readable with its key, complete, and a place to restore it to is set up), and says what it
    found. What the person writes is the evidence kept with that check (the restore exercise or the procedure followed), not a result. */
 acts:{verify:{noReason:true,instead:[EVIDENCE],
  about:["The server opens the backup file and checks it itself: the file is there, unchanged, readable with its key and complete, and a place to restore it to is set up. You do not choose the result. Write below the restore exercise or the procedure this backup was tested with: it is kept with the check.",
   "Le serveur ouvre lui-même le fichier de sauvegarde et le contrôle : le fichier est présent, inchangé, lisible avec sa clé et complet, et un lieu de restauration est prévu. Vous ne choisissez pas le résultat. Écrivez ci-dessous l’exercice de restauration ou la procédure avec laquelle cette sauvegarde a été testée : ce texte est gardé avec le contrôle."],
  check:v=>{const x=s(v.evidence).trim();return x.length>=3&&x.length<=160?null:"evidence_length";},
  run:async (row,v,ctx)=>{const r=await reliability<{status?:string}>("POST","backups/"+row.key+"/artifact-verification",{body:{restoreReadinessEvidence:s(v.evidence).trim()}});
   if(!r.ok)return {ok:false,code:r.code};
   return {ok:true,text:bi(r.data?.status==="VERIFIED"?CHECK_PASSED:CHECK_FAILED,ctx.lang)};}}},
 read:()=>pageList(reliability("GET","backups",{query:{page:0,size:50}})),
 /* Back up now: one encrypted full backup of every configured database (the service's own targets), with the key the automatic backups use.
    The server takes them in the background; one that is already running is no refusal. */
 tools:{now:async()=>{
  const sc=await reliability<{targets?:string[];keyRef?:string|null}>("GET","backup-schedule");if(!sc.ok)return {ok:false,code:sc.code};
  const keyRef=s(sc.data.keyRef);if(!keyRef)return {ok:false,code:"backup_key_unavailable"};
  const targets=sc.data.targets??[];if(!targets.length)return {ok:false,code:"backup_target_unknown"};
  for(const target of targets){const r=await reliability<unknown>("POST","backup-runs",{body:{target,keyRef,background:true}});if(!r.ok&&r.code!=="backup_already_running")return {ok:false,code:r.code};}
  return {ok:true,text:"started"};}},
 map:(r,ctx)=>row(s(r.id),BACKUP_STATE[s(r.status)]??stateOf(r.status),
  {at:when(r.finishedAt,ctx.lang),what:[r.snapshotId?partWord(ctx.lang,r.snapshotId):"",BACKUP_KIND[s(r.kind)]?.[ctx.lang==="fr"?1:0]??word(ctx.lang,r.kind)].filter(Boolean).join(" · "),size:r.sizeBytes!=null?sizeWord(Number(r.sizeBytes)):"",
   keys:r.keyRef?(ctx.lang==="fr"?"Oui":"Yes"):"",restore:testWord(r,ctx)},{title:when(r.finishedAt,ctx.lang),at:s(r.finishedAt)}),
 why:REL_WHY
};
const recVer=new Map<string,number>();
const ITEM_OPTS="Smoke tests|Tests de base;Identity continuity|Continuité des identités;Clinical reconciliation|Rapprochement clinique;Financial reconciliation|Rapprochement financier;Audit continuity|Continuité de l’audit;Egress state|État des sorties";
const RECOVERY_ACTS:Record<string,Wire>={
 /* Approve: the service's authorization of the recovery plan (a second person, checked by the service). */
 ok:{noReason:true,run:async row=>relPost("recoveries/"+row.key+"/authorization",{expectedVersion:recVer.get(row.key)??0})},
 /* Refuse: the plan is aborted with the reason. */
 no:{check:v=>s(v.why).trim().length>=5?null:"reason",
  run:async (row,v)=>relPost("recoveries/"+row.key+"/abort",{expectedVersion:recVer.get(row.key)??0,reason:s(v.why).trim().slice(0,300)})},
 /* Validate: one validation item with its result; the drawn record and residual risk are the evidence and risk. */
 valid:{noReason:true,add:[{k:"item",en:"Validation item",fr:"Point de validation",type:"select",opts:ITEM_OPTS,req:true},
   {k:"result",en:"Result",fr:"Résultat",type:"select",opts:"Pass|Réussi;Fail|Échec",req:true}],
  check:v=>pick(v.item,ITEM_OPTS)&&pick(v.result,"Pass|Réussi;Fail|Échec")&&s(v.rec).trim()?null:"item",
  run:async (row,v)=>relPost("recoveries/"+row.key+"/validation",
   {itemKey:pick(v.item,ITEM_OPTS),result:pick(v.result,"Pass|Réussi;Fail|Échec"),evidenceRef:s(v.rec).trim().slice(0,160),
    residualRisk:s(v.risk).trim().slice(0,300)||null})},
 /* Reopen: the services named go back into use, approved independently by the service. */
 open:{noReason:true,add:[{k:"scope",en:"Services reopened (keys, comma separated)",fr:"Services rouverts (clés, séparées par des virgules)",type:"text",
    opts:"",req:true}],
  check:v=>s(v.scope).split(",").map(x=>x.trim()).filter(Boolean).length?null:"scope",
  run:async (row,v)=>relPost("recoveries/"+row.key+"/reopening",
   {expectedVersion:recVer.get(row.key)??0,scope:s(v.scope).split(",").map(x=>x.trim()).filter(Boolean).slice(0,50)})}
};

/** The steps of a recovery in the service, in the drawing's states. While it is being checked, the checks are recorded and it may then be reopened. */
const RECOVERY_STATE:Record<string,string>={PLANNED:"SUBMITTED",AUTHORIZED:"CHECKED",FENCED:"CHECKED",DB_RESTORED:"CHECKED",OBJECTS_RECONCILED:"CHECKED",AUDIT_RECOVERED:"CHECKED",
 EFFECTS_RECONCILED:"CHECKED",VALIDATING:"OPEN",REOPENED:"CLOSED",ABORTED:"REJECTED"};

/* Restore: each step of the runbook asks for its own proof (the point reached, the files missing, the audit digest), which only the working form carries. */
export const RECOVERY:Binding={working:["create","run"],
 acts:RECOVERY_ACTS,
 read:()=>pageList(reliability("GET","recoveries",{query:{page:0,size:50}})),
 map:(r,ctx)=>(recVer.set(s(r.id),Number(r.version??0)),
  row(s(r.id),RECOVERY_STATE[s(r.state)]??stateOf(r.state),{point:s(r.targetTime)?when(r.targetTime,ctx.lang):r.baseSnapshot?partWord(ctx.lang,r.baseSnapshot):"",
    why:r.exercise?(ctx.lang==="fr"?"Exercice":"Exercise"):word(ctx.lang,r.scenario),scope:word(ctx.lang,r.scenario)},
   {title:when(r.outageStartedAt,ctx.lang),at:s(r.outageStartedAt),...(r.state==="VALIDATING"?{also:["valid"]}:{}),
    /* The service refuses the planner as approver, and the planner and the approver as the one who reopens. */
    notBy:{ok:[s(r.plannedBy)],open:[s(r.plannedBy),s(r.authorizedBy)]}})),
 why:REL_WHY
};

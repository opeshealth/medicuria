/**
 * What each register of drawing 21 reads and which steps its service accepts. A register with no service call that lists its records has no
 * `list`: the screen draws it and says "Not connected" with the reason written here. Nothing is invented.
 */
import {bff} from "../../lib/clinical-bff";
import {api as scheduling,type Row as SchedRow} from "../../lib/scheduling/client";
import {BLOCK_REASONS} from "../../lib/scheduling/reason-codes";
import {MERGE_DECISION_REASONS} from "../../lib/registry/governed-codes";
import {recordNumber} from "../../lib/registry/patient-search";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {bi} from "../support-clinics/register/text";
import {phaseOf,codeWords,day} from "../support-clinics/register/http";
import type {ActResult,Both,Conn,Conns,FieldDef,ListResult,Row} from "../support-clinics/register/types";
import {showTime} from "../../lib/facility-profile";

const b=(en:string,fr:string):Both=>[en,fr];
const link=(id:string)=>{try{return screenPath(id);}catch{return undefined;}};
const none=(why:Both,actWhy:Both,l?:string):Conn=>({why,actWhy,link:l?link(l):undefined});

/* ---------- patient registry: the merge queue ---------- */
type Queue={merges:{requestId:string;sourcePatientId:string;targetPatientId:string;evidenceRef:string;requestedAt:string}[];unmerges?:unknown[]};
const reasonSelect:FieldDef={k:"reasonCode",en:"Decision reason",fr:"Motif de décision",type:"select",req:true,opts:MERGE_DECISION_REASONS.map(r=>[r.en,r.fr] as const)};
const codeOf=(label:string|undefined)=>MERGE_DECISION_REASONS.find(r=>r.en===label)?.code??"";
const decide=(approve:boolean)=>async(row:Row,v:Record<string,string>,key:string):Promise<ActResult>=>{
 const reasonCode=codeOf(v.reasonCode);
 if(!reasonCode)return {ok:false,status:422,error:"reason_required"};
 const r=await bff("registry","POST","merge-decision/"+row.id,{body:{commandId:key,approve,reasonCode},idempotencyKey:key});
 return r.ok?{ok:true}:{ok:false,status:r.status,error:r.error};
};
const merges:Conn={
 why:b("The registry did not give the merge queue.","Le registre n'a pas donné la file des fusions."),link:link("M01-S06"),
 actWhy:b("A merge is proposed from the registry workbench, where both patients are chosen and the evidence document is entered; undoing a merge shows its effect first.","Une fusion se propose depuis le poste du registre, où les deux patients sont choisis et la pièce justificative saisie ; annuler une fusion en montre d'abord l'effet."),
 actFields:{a0:[reasonSelect],a1:[reasonSelect]},
 list:async({signal})=>{
  const r=await bff<Queue>("registry","GET","merge-queue");
  if(signal?.aborted)return {ok:false,phase:"unavailable"};
  if(!r.ok)return {ok:false,phase:phaseOf(r.status,r.error)};
  if(!Array.isArray(r.data?.merges))return {ok:false,phase:"unavailable"};
  return {ok:true,rows:r.data.merges.map(m=>({id:m.requestId,ref:recordNumber(m.requestId),patientRef:m.targetPatientId,state:"PENDING",at:m.requestedAt,
   values:{f0:"",f1:recordNumber(m.sourcePatientId),f2:m.evidenceRef}}))};
 },
 acts:{a0:decide(true),a1:decide(false)},
};

/* ---------- scheduling ---------- */
type Page={items:SchedRow[];nextCursor?:string};
async function pages(route:string,signal?:AbortSignal):Promise<{ok:true;rows:SchedRow[]}|{ok:false;res:ListResult}>{
 const rows:SchedRow[]=[];let after:string|undefined;
 for(let i=0;i<4;i++){
  const r=await scheduling<Page>("GET",route,{query:after?{limit:50,after}:{limit:50},signal});
  if(!r.ok)return {ok:false,res:{ok:false,phase:phaseOf(r.status,r.error)}};
  if(!Array.isArray(r.data?.items))return {ok:false,res:{ok:false,phase:"unavailable"}};
  rows.push(...r.data.items);after=r.data.nextCursor;
  if(!after)break;
 }
 return {ok:true,rows};
}
const weekday=(iso:string)=>{const d=new Date(iso);return Number.isNaN(d.getTime())?"":bi(d.toLocaleDateString("en",{weekday:"long",timeZone:"UTC"}),d.toLocaleDateString("fr",{weekday:"long",timeZone:"UTC"}));};
const stopReason:FieldDef={k:"reasonCode",en:"Reason",fr:"Motif",type:"select",req:true,opts:BLOCK_REASONS.map(r=>[r.en,r.fr] as const)};
const act=(r:{ok:boolean;status:number;error?:string}):ActResult=>r.ok?{ok:true}:{ok:false,status:r.status,error:r.error??"request_failed"};
const availability:Conn={
 why:b("The scheduling service did not give the bookable slots.","Le service de rendez-vous n'a pas donné les plages réservables."),link:link("M02-S05"),
 actWhy:b("A new slot is made from a registered doctor or room, with its roster; the scheduling workbench does that.","Une plage se crée depuis un médecin ou une salle enregistrés, avec son tour de service ; le poste des rendez-vous le fait."),
 actFields:{a0:[stopReason]},
 list:async({signal})=>{
  const r=await pages("slots/page",signal);
  if(!r.ok)return r.res;
  return {ok:true,rows:r.rows.map(s=>({id:s.id,ref:(s.resource_code??"")+" "+(s.starts_at?showTime(s.starts_at):""),state:/BLOCK/.test(s.status)?"OFF":"ACTIVE",version:s.version,at:s.created_at,
   values:{f0:s.resource_code?codeWords(s.resource_code):"",f1:s.starts_at?weekday(s.starts_at):"",f2:s.starts_at?showTime(s.starts_at):"",f3:s.ends_at?showTime(s.ends_at):"",f4:""}}))};
 },
 acts:{
  a0:async(row,v,key)=>{const code=BLOCK_REASONS.find(r=>r.en===v.reasonCode)?.code;if(!code)return {ok:false,status:422,error:"reason_required"};
   return act(await scheduling("POST","slots/"+row.id+"/block",{body:{expectedVersion:row.version,reasonCode:code},idempotencyKey:key}));},
  a1:async(row,v,key)=>act(await scheduling("POST","slots/"+row.id+"/unblock",{body:{expectedVersion:row.version},idempotencyKey:key})),
 },
};
const waitlist:Conn={
 why:b("The scheduling service did not give the waiting list.","Le service de rendez-vous n'a pas donné la liste d'attente."),link:link("M02-S04"),
 actWhy:b("Adding a patient needs a verified patient and a registered service, and giving a slot needs the slot chosen; the waiting-list form of the scheduling workbench does both.","Ajouter un patient demande un patient vérifié et un service enregistré, et attribuer une plage demande de la choisir ; le formulaire de liste d'attente du poste des rendez-vous fait les deux."),
 list:async({signal})=>{
  const [w,res]=await Promise.all([pages("waitlist/page",signal),scheduling<SchedRow[]>("GET","resources",{query:{limit:100},signal})]);
  if(!w.ok)return w.res;
  const codes=new Map((res.ok&&Array.isArray(res.data)?res.data:[]).map(x=>[x.id,x.resource_code??""]));
  return {ok:true,rows:w.rows.map(x=>({id:x.id,ref:x.id.slice(0,8).toUpperCase(),patientRef:x.patient_ref,version:x.version,at:x.created_at,
   state:/ACCEPT|FULFIL/.test(x.status)?"DONE":/CANCEL|EXPIRE/.test(x.status)?"REJECTED":"NEW",
   values:{f0:"",f1:codeWords(x.resource_code||codes.get(x.resource_id??"")||""),f2:x.priority!=null?String(x.priority):"",f3:day(x.preferred_from)}}))};
 },
 acts:{a2:async(row,v,key)=>act(await scheduling("POST","waitlist/"+row.id+"/cancel",{body:{expectedVersion:row.version},idempotencyKey:key}))},
};

/* ---------- registers whose service has no list yet ---------- */
const docWhy=b("No service lists the patient certificates, letters and slips written here: the documents of the operations service are governed forms, not patient documents.","Aucun service ne liste les certificats, lettres et attestations rédigés ici : les documents du service des opérations sont des formulaires gouvernés, pas des documents de patients.");
const docAct=b("Writing, signing and releasing a patient document needs that service.","Rédiger, signer et remettre un document de patient demande ce service.");
const CONNS_21:Conns={
 duplicates:none(b("The registry gives the duplicate candidates of one patient at a time, not a list of all pairs.","Le registre donne les doublons possibles d'un patient à la fois, pas une liste de toutes les paires."),
  b("A pair is reported and judged from the registry workbench, which shows both records side by side.","Une paire se signale et se juge depuis le poste du registre, qui montre les deux dossiers côte à côte."),"M01-S06"),
 merges,
 workbench:none(docWhy,docAct),signing:none(docWhy,docAct),archive:none(docWhy,docAct),
 allergyfix:none(b("The allergy service has no list of status corrections waiting for a second person.","Le service des allergies n'a pas de liste de corrections de statut en attente d'une seconde personne."),b("An allergy status is corrected from the allergy list of the patient's record.","Le statut d'une allergie se corrige depuis la liste des allergies du dossier du patient.")),
 obsverify:none(b("No service lists device readings waiting for a nurse to verify them.","Aucun service ne liste les mesures d'appareils en attente de vérification par une infirmière."),b("Readings are verified from the observation screen of the patient.","Les mesures se vérifient depuis l'écran des constantes du patient.")),
 obsfix:none(b("The observation service has no list of corrections waiting for a second person.","Le service des constantes n'a pas de liste de corrections en attente d'une seconde personne."),b("An observation is corrected from the observation screen of the patient.","Une constante se corrige depuis l'écran des constantes du patient.")),
 medfix:none(b("The administration service takes a correction for one dose but gives no list of corrections waiting.","Le service d'administration reçoit la correction d'une dose mais ne donne pas de liste de corrections en attente."),b("A dose record is corrected from the medication round of the patient, with a witness.","Un enregistrement de dose se corrige depuis la tournée des médicaments du patient, avec un témoin.")),
 medreassess:none(b("No service lists the orders that are due for review.","Aucun service ne liste les prescriptions à réévaluer."),b("An order is continued, changed or stopped from the patient's orders.","Une prescription se poursuit, se modifie ou s'arrête depuis les prescriptions du patient.")),
 availability,waitlist,
 transfers:none(b("The stores service gives office transfers, but the shape of that list is not documented, so it is not read here.","Le service des magasins donne les transferts du bureau, mais la forme de cette liste n'est pas documentée ; elle n'est donc pas lue ici."),b("A transfer is sent and received with its lot and quantity in the stores workbench.","Un transfert s'envoie et se reçoit avec son lot et sa quantité dans le poste des magasins."),"M22-S04"),
 returns:none(b("The stores service has a returns review report whose shape is not documented, so it is not read here.","Le service des magasins a un rapport de revue des retours dont la forme n'est pas documentée ; il n'est donc pas lu ici."),b("A return is accepted into stock or quarantine in the stores workbench, by a second person.","Un retour s'accepte en stock ou en quarantaine dans le poste des magasins, par une seconde personne."),"M22-S04"),
};
export {CONNS_21};

"use client";
/**
 * Reads and writes of the sterilisation (CSSD) pages of drawing 13-theatre.html, through the operations proxy to the M14 service
 * (contracts/openapi/medicuria-m14-cssd-v1.json). Every write carries a commandId made once per opened form, so a retry after a lost reply
 * replays the first result instead of recording twice. Nothing is made up: an empty list is an empty list.
 */
import {LOST_CODE,sendSave} from "../../lib/answer-lost";
import {answerLostText} from "../../lib/clinical/server-message";
import {w13} from "../drawn-work/words13";
import {plainWords} from "../../lib/surgery-and-theatre/theatre-workflow";
import {useCallback,useEffect,useRef,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {get,phaseOf,type Phase} from "./theatre-data";

export type CssdSet={setId:string;code:string;name:string;pieces:number;state:string;lastCycleId:string|null;sterileUntil:string|null;reservedCaseId:string|null;version:number;
 /** Sterilised between the last passing biological test and a failed one (V1991); absent from an older service. */checkAgain?:boolean};
export type CssdCycle={cycleId:string;code:string;sterilizerId:string;sterilizerName:string;programme:string;state:string;startedAt:string;startedBy:string;
 temperatureC:string|null;pressureBar:string|null;holdingMinutes:string|null;indicator:string|null;valuesBy:string|null;valuesAt:string|null;
 decidedBy:string|null;decidedAt:string|null;decisionNote:string|null;recalledAt:string|null;recallReason:string|null;version:number;setIds:string[]};
export type CssdMachine={sterilizerId:string;name:string;state:string;dailyTestOn:string|null;dailyTestResult:string|null;maintenanceDue:string;version:number;
 /** The equipment record of the machine and what maintenance holds now (V1830); absent from an older service. */assetRef?:string|null;heldByMaintenance?:boolean;heldKind?:string|null;
 /** Result of the newest biological test, null when there is none (V1991). */lastBiologicalTest?:string|null};
/** One set to check again after a failed biological test, with the operations it was given to. */
export type SetToCheck={setId:string;setCode:string;name:string;setState:string|null;cycleId:string;cycleCode:string;startedAt:string;sterilizerId:string;sterilizerName:string;
 operations:{caseId:string;patientRef:string;procedureCode:string;roomCode:string|null;scheduledStart:string|null;state:string;used:boolean}[]};
export type EquipmentRecords={items:{assetRef:string;title:string|null}[]};
export type CssdHistory={at:string;by:string;action?:string;kind?:string;result?:string|null;note?:string|null;fromState?:string|null;toState?:string|null;caseId?:string|null;cycleId?:string|null;sterilizerName?:string};
export type CssdUse={caseId:string;setId?:string;scheduledStart:string|null;patientRef:string;procedureCode:string;roomCode:string|null;state:string};
export type Programme={code:string;en:string;fr:string};
export type SetDetails={set:CssdSet;cycle:CssdCycle|null;usedFor:CssdUse[];history:CssdHistory[];today:string};
export type CycleDetails={cycle:CssdCycle;load:{setId:string;code:string;name:string;state:string}[];patients:CssdUse[];history:CssdHistory[]};
export type Machines={items:CssdMachine[];history:CssdHistory[];dailyTestRequired:boolean;today:string;failedBiologicalTestStops?:boolean;toCheckAgain?:SetToCheck[]};
/** A steriliser that may not run or have a load released now: its last biological test failed and the hospital lets that stop it. */
export const stoppedByTest=(data:Machines|null|undefined,m:CssdMachine)=>!!data?.failedBiologicalTestStops&&m.lastBiologicalTest==="FAIL";
export type BioTests={items:{testId:string;at:string;result:string;by:string;sterilizerName:string}[]};

const base="/api/operations/proxy/M14/";
/** POST one command. Returns the error code, or null when saved; operations_answer_lost when it may be saved (the next press repeats the same command). */
export async function post(path:string,body:Record<string,unknown>):Promise<string|null>{
 const r=await sendSave("operations",base+path,{body,key:String(body.commandId??newCommand()),noKeyHeader:true});
 return r.ok?null:r.code;
}
export const newCommand=()=>crypto.randomUUID();

/** One read with its phase; reload() reads again after a write. */
/** live: read again every half minute. A timed read without an answer keeps what is on the page; only a refusal takes it away. */
export function useCssd<T>(path:string|null,live=false){
 const [phase,setPhase]=useState<Phase>("loading");const [data,setData]=useState<T|null>(null);
 const reading=useRef(0);
 const load=useCallback(async(signal?:AbortSignal,quiet=false)=>{
  if(!path)return;
  const mine=++reading.current,r=await get<T>(path,signal);
  if(signal?.aborted||mine!==reading.current)return;
  if(r.ok){setData(r.data);setPhase("ready");}else if(!quiet||r.status===401||r.status===403)setPhase(phaseOf(r.status,r.error));
 },[path]);
 useEffect(()=>{const c=new AbortController();void load(c.signal);return()=>c.abort();},[load]);
 useAutoRefresh(()=>load(undefined,true),live&&!!path&&phase==="ready");
 return {phase,data,reload:()=>load()};
}

/** A register read page by page (limit 100, the proxy cap, + offset) until a short page, at most 50 pages, so a register is never cut at the first 100. */
export function useCssdPaged<T extends {items:unknown[]}>(path:string|null,live=false){
 const [phase,setPhase]=useState<Phase>("loading");const [data,setData]=useState<T|null>(null);
 const reading=useRef(0);
 const load=useCallback(async(signal?:AbortSignal,quiet=false)=>{
  if(!path)return;
  const mine=++reading.current;let all:T|null=null;
  for(let page=0;page<50;page++){
   const r=await get<T>(`${path}${path.includes("?")?"&":"?"}limit=100&offset=${page*100}`,signal);
   if(signal?.aborted||mine!==reading.current)return;
   if(!r.ok){if(!quiet||r.status===401||r.status===403)setPhase(phaseOf(r.status,r.error));return;}
   const items=Array.isArray(r.data?.items)?r.data.items:[];
   all=all?(Object.assign({},all,{items:[...all.items,...items]}) as T):r.data;
   if(items.length<100)break;
  }
  setData(all);setPhase("ready");
 },[path]);
 useEffect(()=>{const c=new AbortController();void load(c.signal);return()=>c.abort();},[load]);
 useAutoRefresh(()=>load(undefined,true),live&&!!path&&phase==="ready");
 return {phase,data,reload:()=>load()};
}

/** Where an instrument set is, in words. */
const SET_STATES:Record<string,[string,string]>={DIRTY:["To clean","À laver"],CLEAN:["To pack","À emballer"],PACKED:["To sterilise","À stériliser"],LOADED:["In steriliser","Au stérilisateur"],
 STERILE:["Sterile and ready","Stérile, prête"],ISSUED:["Issued to theatre","Au bloc"],QUARANTINE:["Quarantined","En quarantaine"]};
export const setStateWord=(lang:"en"|"fr",state:string)=>SET_STATES[state]?.[lang==="fr"?1:0]??"—";
/** Words for the refusal codes of the service, in the user's language. */
export function cssdError(lang:"en"|"fr",code:string):string{
 if(LOST_CODE.test(code))return answerLostText(lang);
 const m:Record<string,[string,string]>={
  m14_cssd_second_person_required:[w13("en","Another person releases."),w13("fr","Another person releases.")],
  m14_cssd_indicator_failed:[w13("en","This load cannot be released: fail it."),w13("fr","This load cannot be released: fail it.")],
  m14_cssd_daily_test_missing:[w13("en","Do today’s test first."),w13("fr","Do today’s test first.")],
  m14_cssd_biological_test_failed:["The last biological test of this steriliser failed. No cycle starts and no load is released until a passing test is recorded on the page Sterilisers. You can fail the load.","Le dernier test biologique de ce stérilisateur a échoué. Aucun cycle ne démarre et aucune charge n’est libérée avant qu’un test réussi soit noté à la page Stérilisateurs. Vous pouvez refuser la charge."],
  m14_cssd_set_to_check_again:["This set must be checked again: the biological test of its steriliser failed. Recall its load, then clean and sterilise the set. In a true emergency the theatre lead may issue it with a written reason.","Cette boîte est à revérifier : le test biologique de son stérilisateur a échoué. Rappelez sa charge, puis nettoyez et stérilisez la boîte. En cas d’urgence réelle, le responsable du bloc peut la remettre avec un motif écrit."],
  invalid_emergency_reason:["Write why this set is issued in an emergency (at least 8 characters).","Écrivez pourquoi cette boîte est remise en urgence (au moins 8 caractères)."],
  m14_cssd_maintenance_overdue:["This steriliser's maintenance is overdue.","La maintenance de ce stérilisateur est en retard."],
  m14_cssd_steriliser_out_of_service:[w13("en","This machine is out of service."),w13("fr","This machine is out of service.")],
  m14_cssd_set_not_packed:["Only packed sets can be loaded.","Seules les boîtes emballées peuvent être chargées."],
  m14_cssd_set_not_sterile:["The set is not sterile: it has not been released from a cycle.","La boîte n'est pas stérile : elle n'a pas été libérée d'un cycle."],
  m14_cssd_set_expired:[w13("en","Sterility has expired."),w13("fr","Sterility has expired.")],
  m14_cssd_set_already_reserved:["This set is already reserved for a case.","Cette boîte est déjà réservée pour une intervention."],
  m14_cssd_count_not_complete:["Confirm the count before packing.","Confirmez le comptage avant l'emballage."],
  m14_cssd_count_mismatch:[w13("en","The count does not match the set list: ").replace(/:\s*$/,"."),w13("fr","The count does not match the set list: ").replace(/:\s*$/,".")],
  m14_cssd_indicator_not_placed:[w13("en","Place the indicator."),w13("fr","Place the indicator.")],
  m14_cssd_clean_dry_required:[w13("en","Confirm it is clean and dry."),w13("fr","Confirm it is clean and dry.")],
  m14_cssd_clean_method_required:[w13("en","Method"),w13("fr","Method")],
  m14_cssd_say_which_piece:[w13("en","Say which piece."),w13("fr","Say which piece.")],
  m14_cssd_issue_case_required:[w13("en","For case"),w13("fr","For case")],
  asset_already_linked:["This equipment record is already linked to another steriliser.","Cette fiche d'équipement est déjà liée à un autre stérilisateur."],
  invalid_asset_ref:["This equipment record is no longer in use. Choose another one.","Cette fiche d'équipement n'est plus utilisée. Choisissez-en une autre."],
  m14_cssd_steriliser_busy:[w13("en","A cycle is already running in it."),w13("fr","A cycle is already running in it.")],
  m14_cssd_programme_not_configured:["This programme is not one of the hospital's programmes.","Ce programme ne fait pas partie des programmes de l'hôpital."],
  m14_cssd_invalid_set_transition:["The set is not at that step any more. Reload the page.","La boîte n'est plus à cette étape. Rechargez la page."],
  m14_cssd_invalid_cycle_transition:["The cycle is not at that step any more. Reload the page.","Le cycle n'est plus à cette étape. Rechargez la page."],
  m14_cssd_steriliser_name_taken:["Another steriliser already has this name.","Un autre stérilisateur porte déjà ce nom."],
  note_required:["Write a note.","Écrivez une note."],
  stale_version:["Someone changed this record. Reload the page.","Quelqu'un a modifié cet enregistrement. Rechargez la page."],
  capability_denied:["You are not allowed to record this.","Vous n'êtes pas autorisé à enregistrer ceci."],
 };
 const x=m[code]
  ??(code.startsWith("m14_cssd_steriliser_already_")?["The steriliser is already in that state. Reload the page.","Le stérilisateur est déjà dans cet état. Rechargez la page."] as [string,string]:undefined)
  ??(code.startsWith("invalid_")?["Check the values.","Vérifiez les valeurs."] as [string,string]:undefined);
 return x?(lang==="fr"?x[1]:x[0]):(lang==="fr"?"Non enregistré : ":"Not saved: ")+plainWords(code,lang);
}

/** One M14 facility setting's value (GET M14/facility-settings), e.g. theatre_team_roles. null until read. */
export function useM14Setting<T>(key:string):T|null{
 // Not asked for a job that may not read theatre work.
 const may=useMayRead("theatre");
 const r=useCssd<{settings:{key:string;value:unknown}[]}>(may?"facility-settings":null);
 const v=r.data?.settings.find(x=>x.key===key)?.value;
 return v===undefined?null:v as T;
}

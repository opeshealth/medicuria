"use client";
/**
 * Case Summary card "Sterile sets" of drawing 13-theatre.html (Set / Cycle / State / Trace) and its form "Reserve a sterile set" (Set), read and
 * recorded through the M14 sterilisation service: GET and POST cases/{caseId}/sets, the sterile sets offered from cssd/sets?state=STERILE.
 * The service refuses a set that is not sterile, past its date or already reserved for another case.
 */
import {Box,Scissors} from "lucide-react";
import Link from "next/link";
import {useState} from "react";
import {Empty,Pill,Table} from "../drawn-work/DrawnWork";
import {FormDialog,pick,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {THEATRE_ROUTES,setPath} from "./theatre-routes";
import {showTime} from "../../lib/facility-profile";
import {colleague,useStaffNames} from "../notes/use-staff-names";
import {cssdError,newCommand,post,setStateWord,useCssd,useCssdPaged,useM14Setting,type CssdSet} from "./cssd-data";

type CaseSet={setId:string;code:string;name:string;state:string;sterileUntil:string|null;cycleId:string|null;cycleCode:string|null;cycleState:string|null;
 /** To check again after a failed biological test; the reason when it was issued all the same in an emergency (V1991). */checkAgain?:boolean;emergencyReason?:string|null;emergencyBy?:string|null;emergencyAt?:string|null};

/** Sterile instrument sets used in a case, chosen from those that are sterile now. */
export function CaseSterileSets({caseId,lang,canReserve=true}:{caseId:string;lang:L;/** Only the jobs the service lets reserve a set, while the operation is not over. */canReserve?:boolean}){
 const w=(s:string)=>w13(lang,s);
 const list=useCssd<CaseSet[]>("cases/"+encodeURIComponent(caseId)+"/sets");
 const [command,setCommand]=useState<string|null>(null);
 const sterile=useCssdPaged<{items:CssdSet[];today:string}>(canReserve?"cssd/sets?state=STERILE":null,!command);
 // A set to check again is not offered, unless the hospital only warns (setting read and 0); the service refuses it too.
 const stops=useM14Setting<number>("cssd_failed_biological_test_stops_steriliser")!==0,names=useStaffNames();
 const free=(sterile.data?.items??[]).filter(s=>!s.reservedCaseId&&!!s.sterileUntil&&s.sterileUntil>=(sterile.data?.today??""));
 const offered=free.filter(s=>!(stops&&s.checkAgain)),held=free.length-offered.length;
 const rows=list.data??[];
 return <>
  {list.phase==="loading"?<Empty icon={false}>{pick(lang,"Loading…","Chargement…")}</Empty>
   :list.phase!=="ready"?<Empty>{pick(lang,"The sterile sets of this case could not be read.","Les boîtes stériles de cette intervention n'ont pas pu être lues.")}</Empty>
   :rows.length===0?<Empty>{w("Nothing here.")}</Empty>
   :<Table caption={w("Sterile sets")} cols={[w("Set"),w("Cycle"),w("State"),""]} rows={rows.map(s=>({key:s.setId,urgent:s.state==="QUARANTINE"||s.cycleState==="RECALLED"||!!s.checkAgain||!!s.emergencyReason,cells:[
    <div key="n"><b>{s.code} · {s.name}</b>{s.emergencyReason&&<p className="fnote" data-emergency-issue="">{pick(lang,"Issued in an emergency although it was to check again: ","Remise en urgence alors qu’elle était à revérifier : ")}{s.emergencyReason} · {(s.emergencyBy&&colleague(names,s.emergencyBy)?.displayName)||"—"}{s.emergencyAt?" · "+showTime(s.emergencyAt):""}</p>}</div>,s.cycleCode??"—",<div key="s" className="cx-row"><Pill tone={s.state==="QUARANTINE"?"critical":s.state==="STERILE"||s.state==="ISSUED"?"done":"idle"}>{s.cycleState==="RECALLED"?w("Recalled"):setStateWord(lang,s.state)}</Pill>{s.checkAgain&&<Pill tone="critical">{pick(lang,"To check again","À revérifier")}</Pill>}</div>,
    <Link key="t" className="button-secondary b" href={setPath(s.setId)}><Box aria-hidden="true"/><span>{pick(lang,"Trace","Traçabilité")}</span></Link>]}))}/>}
  {canReserve&&sterile.phase!=="loading"&&offered.length===0&&<p className="fnote" role="status">{sterile.phase!=="ready"?pick(lang,"The sterile sets could not be read. Reload the page.","Les boîtes stériles n’ont pas pu être lues. Rechargez la page.")
   :<>{pick(lang,"No sterile set is free now. Sterilisation must release a load first: ","Aucune boîte stérile n’est libre. La stérilisation doit d’abord libérer une charge : ")}<Link href={THEATRE_ROUTES.sets}>{w("Instrument sets")}</Link></>}</p>}
  {canReserve&&held>0&&<p className="fnote" role="status">{pick(lang,"Not offered, to check again after a failed biological test: ","Non proposées, à revérifier après un test biologique échoué : ")+held}</p>}
  {canReserve&&<div className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" disabled={list.phase!=="ready"||offered.length===0} onClick={()=>setCommand(newCommand())}><Scissors aria-hidden="true"/><span>{w("Reserve a sterile set")}</span></button></div>}
  {command&&<FormDialog title={w("Reserve a sterile set")} ok={w("Save")} lang={lang} close={w("Close")} onClose={()=>setCommand(null)}
   fields={[{name:"set",label:w("Set"),type:"select",required:true,options:offered.map(s=>[s.setId,s.code+" · "+s.name+" · "+s.sterileUntil+(s.checkAgain?" · "+pick(lang,"TO CHECK AGAIN: biological test failed","À REVÉRIFIER : test biologique échoué"):"")] as [string,string])}]}
   onSubmit={async v=>{
    const s=offered.find(x=>x.setId===v.set);if(!s)return pick(lang,"Choose a sterile set.","Choisissez une boîte stérile.");
    const err=await post("cases/"+encodeURIComponent(caseId)+"/sets",{commandId:command,setId:s.setId,expectedVersion:s.version});
    if(err)return cssdError(lang,err);
    setCommand(null);void list.reload();void sterile.reload();return null;
   }}/>}
 </>;
}

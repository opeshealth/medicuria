"use client";
/**
 * "Registers and reports" of 13-theatre.html: Documents first (Theatre list, Operation register, Sterilisation register, Implant register,
 * Incident register), then Procedures, Case states and Cycle results. The theatre list prints from the real cases (Print preview first, then On
 * screen); case figures come from the M14 reads. The sterilisation register and the cycle results come from the M14 sterilisation service
 * (cssd/cycles). The operation register prints the M14 cases that reached the operating table (in procedure, recovery, completed), from the
 * same case read as the theatre list; implants and incidents come from the M14 registers reads.
 */
import {Printer,ChartBar} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {stateLabel} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime} from "../../lib/facility-profile";
import {StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {useNurseSheet} from "../nursing/NursePrintSheet";
import {Bars,Card,Empty,Head} from "../drawn-work/DrawnWork";
import {Grid3,pick,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {TheatreShell} from "./TheatreShell";
import {dash,getAllCases,useTheatreCases,type CaseRow} from "./theatre-data";
import {useCssdPaged,type CssdCycle,type Programme} from "./cssd-data";
import {kindWord,type Implant,type Incident} from "./CaseIncidentsImplants";

/** Registers of the theatre: operations and steriliser cycles, to read and print. */
export function TheatreRegisters(){
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en";const w=(s:string)=>w13(l,s);
 const {phase,open,cases,config}=useTheatreCases();
 const sheet=useNurseSheet(l);
 const cycles=useCssdPaged<{items:CssdCycle[]}>("cssd/cycles");
 const [paper,setPaper]=useState<"list"|"cycles"|"implants"|"incidents"|"operations">("list");
 const implants=useCssdPaged<{items:Implant[]}>("registers/implants");
 const incidents=useCssdPaged<{items:Incident[];kinds:Programme[]}>("registers/incidents");
 const [operated,setOperated]=useState<CaseRow[]|null>(null);
 // The operation register reads every operated case, page by page (not the first 100 of the theatre list).
 useEffect(()=>{const ctl=new AbortController();void getAllCases(["IN_PROCEDURE","RECOVERY","COMPLETED"],ctl.signal).then(r=>{if(!ctl.signal.aborted)setOperated(r.ok?r.data:null);});return()=>ctl.abort();},[]);
 const identities=usePatientIdentities([...cases.map(c=>c.patientRef),...(operated??[]).map(c=>c.patientRef),...(implants.data?.items??[]).map(i=>i.patientRef??""),...(incidents.data?.items??[]).map(i=>i.patientRef??"")].filter(Boolean));
 const proc=(code:string)=>{const r=config.find(x=>x.kind==="PROCEDURE"&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):dash(code);};
 const room=(code:string|null)=>{const r=config.find(x=>x.kind==="ROOM"&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):dash(code);};
 const rows=useMemo(()=>open.map(c=>[c.scheduledStart?showTime(c.scheduledStart):"—",patientLabel(identities[c.patientRef],l),proc(c.procedureCode),c.roomCode?room(c.roomCode):"—",stateLabel(c.state,l)]),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [open,identities,config,l]);
 const count=(key:(c:typeof cases[number])=>string)=>{const m=new Map<string,number>();for(const c of cases)m.set(key(c),(m.get(key(c))??0)+1);return [...m.entries()] as [string,number][];};
 const why=(en:string,fr:string)=>pick(l,en,fr);
 const OPERATED=["IN_PROCEDURE","RECOVERY","COMPLETED"];
 const side=(v:string)=>v==="LEFT"?why("Left","Gauche"):v==="RIGHT"?why("Right","Droit"):v==="BILATERAL"?why("Both sides","Bilatéral"):v==="MIDLINE"?why("Midline","Ligne médiane"):"—";
 const prio=(v:string)=>v==="EMERGENCY"?why("Emergency","Urgence"):v==="URGENT"?why("Urgent","Urgent"):v==="ELECTIVE"?why("Planned","Programmé"):dash(v);
 const opRows=()=>(operated??cases).filter(c=>OPERATED.includes(c.state)).sort((a,b)=>(a.scheduledStart??"").localeCompare(b.scheduledStart??"")).map(c=>[c.scheduledStart?showTime(c.scheduledStart):"—",ref(c.patientRef),proc(c.procedureCode),side(c.laterality),prio(c.priority),c.roomCode?room(c.roomCode):"—",stateLabel(c.state,l)]);
 const cycleWord=(s:string)=>s==="RUNNING"?w("Running"):s==="RELEASED"?w("Released"):s==="FAILED"?w("Failed"):s==="RECALLED"?w("Recalled"):why("Waiting for release","En attente de libération");
 const cycleRows=(cycles.data?.items??[]).map(c=>[c.code,c.sterilizerName,c.programme,showTime(c.startedAt),String(c.setIds.length),c.indicator==="PASS"?w("Pass"):c.indicator==="FAIL"?w("Fail"):"—",cycleWord(c.state)]);
 const table=(head:string[],body:string[][])=><table><thead><tr>{head.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{body.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>;
 const ref=(v?:string)=>v?patientLabel(identities[v],l):"—";
 const sheetNode=paper==="operations"?sheet.sheet(w("Operation register"),table([w("Time"),w("Patient"),w("Procedure"),why("Side","Côté"),why("Priority","Priorité"),w("Room"),w("State")],opRows()))
  :paper==="implants"?sheet.sheet(w("Implant register"),table([w("Time"),w("Patient"),w("Procedure"),w("Implant"),w("Lot or serial number")],
   (implants.data?.items??[]).map(i=>[showTime(i.recordedAt),ref(i.patientRef),proc(i.procedureCode??""),i.description+(i.corrected?" ("+why("corrected","corrigé")+")":""),i.lotOrSerial])))
  :paper==="incidents"?sheet.sheet(w("Incident register"),table([w("Time"),w("Patient"),w("Procedure"),w("Kind"),w("What happened and what was done")],
   (incidents.data?.items??[]).map(i=>[showTime(i.reportedAt),ref(i.patientRef),proc(i.procedureCode??""),kindWord(incidents.data?.kinds,i.kind,l),i.narrative])))
  :paper==="cycles"?sheet.sheet(w("Sterilisation register"),<table><thead><tr>{[w("Cycle"),w("Steriliser"),w("Programme"),w("Time"),w("Sets"),w("Chemical indicator"),w("State")].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{cycleRows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>)
  :sheet.sheet(w("Theatre list"),<table><thead><tr>{[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State")].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>);
 const body=phase==="loading"?<StateMessage kind="loading" message={why("Loading…","Chargement…")} lang={l}/>
  :phase==="dark"?<StateMessage kind="unavailable" message={why("Theatre is not switched on at this hospital. Ask your administrator.","Le bloc opératoire n'est pas activé dans cet hôpital. Adressez-vous à votre administrateur.")} lang={l}/>
  :phase==="denied"?<StateMessage kind="denied" message={why("You do not have access to the theatre records.","Vous n'avez pas accès aux dossiers du bloc.")} lang={l}/>
  :phase==="unauth"?<StateMessage kind="login" message={why("Sign in to continue.","Connectez-vous pour continuer.")} lang={l} action={<a href="/login">{why("Sign in","Se connecter")}</a>}/>
  :phase==="unavailable"?<StateMessage kind="unavailable" message={why("The records could not be loaded. Nothing was changed.","Les dossiers n'ont pas pu être chargés. Rien n'a été modifié.")} lang={l}/>
  :<>
   <Card id="tr-docs" title={w("Documents")}>
    <div className="cx-row">
     <button type="button" className="button-secondary b" onClick={()=>{setPaper("list");sheet.print(w("Theatre list"));}}><Printer aria-hidden="true"/><span>{w("Theatre list")}</span></button>
     <button type="button" className="button-secondary b" onClick={()=>{setPaper("operations");sheet.print(w("Operation register"));}}><Printer aria-hidden="true"/><span>{w("Operation register")}</span></button>
     <button type="button" className="button-secondary b" disabled={cycles.phase!=="ready"} onClick={()=>{setPaper("cycles");sheet.print(w("Sterilisation register"));}}><Printer aria-hidden="true"/><span>{w("Sterilisation register")}</span></button>
    </div>
   </Card>
   <Grid3>
    <Card id="tr-proc" title={w("Procedures")}>{cases.length===0?<Empty>{w("Nothing yet.")}</Empty>:<Bars label={w("Procedures")} data={count(c=>proc(c.procedureCode))}/>}</Card>
    <Card id="tr-states" title={w("Case states")}>{cases.length===0?<Empty>{w("Nothing yet.")}</Empty>:<Bars label={w("Case states")} data={count(c=>stateLabel(c.state,l))}/>}</Card>
    <Card id="tr-cycles" title={w("Cycle results")}>{cycles.phase==="loading"?<Empty icon={false}>{why("Loading…","Chargement…")}</Empty>:(cycles.data?.items.length??0)===0?<Empty>{w("Nothing yet.")}</Empty>:<Bars label={w("Cycle results")} data={(()=>{const m=new Map<string,number>();for(const c of cycles.data!.items)m.set(cycleWord(c.state),(m.get(cycleWord(c.state))??0)+1);return [...m.entries()] as [string,number][];})()}/>}</Card>
   </Grid3>
   <Card id="tr-more" title={w("More registers")}>
    <div className="cx-row">
     <button type="button" className="button-secondary b" disabled={implants.phase!=="ready"} onClick={()=>{setPaper("implants");sheet.print(w("Implant register"));}}><Printer aria-hidden="true"/><span>{w("Implant register")}</span></button>
     <button type="button" className="button-secondary b" disabled={incidents.phase!=="ready"} onClick={()=>{setPaper("incidents");sheet.print(w("Incident register"));}}><Printer aria-hidden="true"/><span>{w("Incident register")}</span></button>
    </div>
   </Card>
  </>;
 return <div lang={l} data-theatre-registers=""><TheatreShell>
  <Head variant="stock" icon={ChartBar} title={w("Registers and reports")} sub={w("Documents first, then figures.")}/>
  {body}
 </TheatreShell>{sheetNode}</div>;
}

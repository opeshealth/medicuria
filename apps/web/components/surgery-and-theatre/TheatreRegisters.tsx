"use client";
/**
 * "Registers and reports" of 13-theatre.html: Documents first (Theatre list, Operation register, Sterilisation register, Implant register,
 * Incident register), then Procedures, Case states and Cycle results. The theatre list prints from the real cases (Print preview first, then On
 * screen); case figures come from the M14 reads. The other registers and the cycle results have no service yet and say so, once each.
 */
import {Printer,ChartBar} from "lucide-react";
import {useMemo} from "react";
import {stateLabel} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {showTime} from "../../lib/facility-profile";
import {StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {useNurseSheet} from "../nursing/NursePrintSheet";
import {Bars,Card,Empty,Head} from "../drawn-work/DrawnWork";
import {Grid3,NotConnected,pick,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {TheatreShell} from "./TheatreShell";
import {dash,useTheatreCases} from "./theatre-data";

export function TheatreRegisters(){
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en";const w=(s:string)=>w13(l,s);
 const {phase,open,cases,config}=useTheatreCases();
 const sheet=useNurseSheet(l);
 const identities=usePatientIdentities(open.map(c=>c.patientRef));
 const proc=(code:string)=>{const r=config.find(x=>x.kind==="PROCEDURE"&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):dash(code);};
 const room=(code:string|null)=>{const r=config.find(x=>x.kind==="ROOM"&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):dash(code);};
 const rows=useMemo(()=>open.map(c=>[c.scheduledStart?showTime(c.scheduledStart):"—",patientLabel(identities[c.patientRef],l),proc(c.procedureCode),c.roomCode?room(c.roomCode):"—",stateLabel(c.state,l)]),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [open,identities,config,l]);
 const count=(key:(c:typeof cases[number])=>string)=>{const m=new Map<string,number>();for(const c of cases)m.set(key(c),(m.get(key(c))??0)+1);return [...m.entries()] as [string,number][];};
 const why=(en:string,fr:string)=>pick(l,en,fr);
 const noSvc=why("no service stores this register yet.","aucun service n'enregistre encore ce registre.");
 const sheetNode=sheet.sheet(w("Theatre list"),<table><thead><tr>{[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State")].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((c,j)=><td key={j}>{c}</td>)}</tr>)}</tbody></table>);
 const body=phase==="loading"?<StateMessage kind="loading" message={why("Loading…","Chargement…")} lang={l}/>
  :phase==="dark"?<StateMessage kind="unavailable" message={why("Theatre is not switched on at this hospital. Ask your administrator.","Le bloc opératoire n'est pas activé dans cet hôpital. Adressez-vous à votre administrateur.")} lang={l}/>
  :phase==="denied"?<StateMessage kind="denied" message={why("You do not have access to the theatre records.","Vous n'avez pas accès aux dossiers du bloc.")} lang={l}/>
  :phase==="unauth"?<StateMessage kind="login" message={why("Sign in to continue.","Connectez-vous pour continuer.")} lang={l} action={<a href="/login">{why("Sign in","Se connecter")}</a>}/>
  :phase==="unavailable"?<StateMessage kind="unavailable" message={why("The records could not be loaded. Nothing was changed.","Les dossiers n'ont pas pu être chargés. Rien n'a été modifié.")} lang={l}/>
  :<>
   <Card id="tr-docs" title={w("Documents")}>
    <div className="cx-row">
     <button type="button" className="button-secondary b" onClick={()=>sheet.print(w("Theatre list"))}><Printer aria-hidden="true"/><span>{w("Theatre list")}</span></button>
     {["Operation register","Sterilisation register","Implant register","Incident register"].map(n=><button key={n} type="button" className="button-secondary b" disabled title={why("Not connected: ","Non connecté : ")+noSvc}><Printer aria-hidden="true"/><span>{w(n)}</span></button>)}
    </div>
    <NotConnected lang={l} why={noSvc}/>
   </Card>
   <Grid3>
    <Card id="tr-proc" title={w("Procedures")}>{cases.length===0?<Empty>{w("Nothing yet.")}</Empty>:<Bars label={w("Procedures")} data={count(c=>proc(c.procedureCode))}/>}</Card>
    <Card id="tr-states" title={w("Case states")}>{cases.length===0?<Empty>{w("Nothing yet.")}</Empty>:<Bars label={w("Case states")} data={count(c=>stateLabel(c.state,l))}/>}</Card>
    <Card id="tr-cycles" title={w("Cycle results")}><NotConnected lang={l} why={why("no sterilisation service is installed yet.","aucun service de stérilisation n'est encore installé.")}/></Card>
   </Grid3>
  </>;
 return <div lang={l} data-theatre-registers=""><TheatreShell>
  <Head variant="stock" icon={ChartBar} title={w("Registers and reports")} sub={w("Documents first, then figures.")}/>
  {body}
 </TheatreShell>{sheetNode}</div>;
}

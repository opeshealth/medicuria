"use client";
/**
 * "My work" of the six theatre roles of 13-theatre.html (Theatre nurse, Surgeon, Anaesthetist, Recovery nurse, Sterilisation technician, Ward
 * manager), drawn as the drawing does: welcome block with three big buttons, four count tiles, then the lists of that role.
 * The case lists are read live from the M14 endpoints (theatre-data.ts). The sterilisation tiles and cycles are read from the M14 sterilisation service. No patient, set or cycle is ever made up. M14 is a gated module and stays dark until it is switched on.
 */
import {Box,Calendar,CalendarCheck,CalendarPlus,Droplets,Flame,ListChecks,Package,PlayCircle,ShieldCheck,TriangleAlert,Wrench,BedDouble,RotateCw,Settings} from "lucide-react";
import Link from "next/link";
import {useMemo} from "react";
import {stateLabel} from "../../lib/clinical/server-message";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityDay} from "../../lib/facility-format";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {StateMessage} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {Bars,Card,Empty,Kpis,Pill,Table,glassClass,type PillTone} from "../drawn-work/DrawnWork";
import {DueRow,Grid2,Hero,HeroLink,Stack,pick,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {TheatreShell} from "./TheatreShell";
import {CaseDeceased} from "./CaseDeceased";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {CaesareanCalls} from "../wards-maternity/CaesareanCalls";
import {THEATRE_ROUTES,cyclePath} from "./theatre-routes";
import {useCssdHome} from "./TheatreCssd";
import {dash,screenForState,useTheatreCases,useTheatreSummary,URGENCY,type CaseRow,type TheatreRole} from "./theatre-data";

const roleWord:Record<TheatreRole,[string,string]>={nurse:["Theatre nurse","Infirmière de bloc"],surgeon:["Surgeon","Chirurgien"],anaesthetist:["Anaesthetist","Anesthésiste"],recovery:["Recovery nurse","Infirmière de réveil"],cssd:["Sterilisation technician","Technicien de stérilisation"],manager:["Ward manager","Responsable de service"]};
const stateTone=(s:string):PillTone=>s==="PRE_OP_VERIFIED"?"done":s==="IN_PROCEDURE"||s==="BOOKED"?"info":s==="RECOVERY"?"waiting":"idle";

/** An emergency booked without a room or a time yet: nobody sees it on a day's list, so the home names it first. */
const noRoomYet=(c:CaseRow)=>c.state==="PROPOSED"&&c.priority==="EMERGENCY";

/** Home of each theatre job, with only what that job works on. */
export function TheatreRoleHome({role,user}:{role:TheatreRole;user?:string|null}){
 const profile=useFacilityProfile();
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en";const w=(s:string)=>w13(l,s);
 const {phase,setPhase,open,config,configRead,load}=useTheatreCases();
 const mayPropose=useMayRead("theatreSettingsPropose"),mayApprove=useMayRead("theatreSettingsApprove");
 const identities=usePatientIdentities(open.map(c=>c.patientRef));
 const who=(ref:string)=>patientLabel(identities[ref],l);
 const proc=(code:string)=>{const r=config.find(x=>x.kind==="PROCEDURE"&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):dash(code);};
 const room=(code:string|null)=>{if(!code)return null;const r=config.find(x=>x.kind==="ROOM"&&x.code===code);return r?(l==="fr"?r.labelFr:r.labelEn):code;};
 const stateWord=(s:string)=>s==="PRE_OP_VERIFIED"?w("Ready for theatre"):s==="BOOKED"?w("Booked"):s==="IN_PROCEDURE"?w("In theatre"):s==="RECOVERY"?w("In recovery"):stateLabel(s,l);
 const today=useMemo(()=>facilityDay(Date.now(),profile.timeZone),[profile.timeZone]);
 const todays=useMemo(()=>open.filter(c=>c.scheduledStart&&facilityDay(c.scheduledStart,profile.timeZone)===today),[open,today,profile.timeZone]);
 const next=useMemo(()=>[...open.filter(c=>c.state==="BOOKED"||c.state==="PRE_OP_VERIFIED"||noRoomYet(c))].sort((a,b)=>URGENCY.indexOf(a.priority)-URGENCY.indexOf(b.priority)||String(a.scheduledStart??"9").localeCompare(String(b.scheduledStart??"9")))[0]??null,[open]);
 const unplaced=open.filter(noRoomYet),notReady=[...unplaced,...open.filter(c=>c.state==="BOOKED")];
 // The four counts come from the database (exact-theatre 19) so they are never cut at the list's first 100 cases; while the summary is not
 // there (loading or refused) the counts of the list already read are shown.
 const counted=useTheatreSummary(today);
 const notReadyCount=counted?counted.notReady+unplaced.length:notReady.length;
 const when=(c:CaseRow)=>c.scheduledStart?showTime(c.scheduledStart):"—";
 const openHref=(c:CaseRow)=>screenPath(screenForState(c.state))+"?case="+c.caseId;
 const openBtn=(c:CaseRow)=><Link className="button-secondary b" href={openHref(c)}><ListChecks aria-hidden="true"/><span>{w("Open")}</span></Link>;
 // The drawing has no visible page title: the one h1 names the page "My work" in every state, as on the other drawn homes.
 const frame=(children:React.ReactNode)=><div lang={l} data-theatre-home={role}><h1 id="my-work" className="visually-hidden">{pick(l,"My work","Mon travail")}</h1><TheatreShell glass={glassClass}>{children}</TheatreShell></div>;
 const welcome=<>{w("Welcome back,")}</>;
 const roleLine=pick(l,roleWord[role][0],roleWord[role][1]);
 const dateLine=new Intl.DateTimeFormat(l==="fr"?"fr-FR":"en-GB",{day:"2-digit",month:"2-digit",year:"numeric",timeZone:profile.timeZone??undefined}).format(new Date());
 const cssd=useCssdHome(role==="cssd");

 if(role==="cssd"){
  const by=cssd.by;const cyc=cssd.cycles.data?.items??[];const busyCssd=cssd.sets.phase==="loading";
  const tile=(st:string)=>busyCssd?"…":cssd.sets.phase==="ready"?(by[st]??0):"—";
  const cycleWord=(s:string)=>s==="RUNNING"?w("Running"):s==="RELEASED"?w("Released"):s==="FAILED"?w("Failed"):s==="RECALLED"?w("Recalled"):pick(l,"Waiting for release","En attente de libération");
  const cssdOff=cssd.sets.phase==="dark"?pick(l,"Theatre is not switched on at this hospital.","Le bloc opératoire n'est pas activé dans cet hôpital."):undefined;
  // A list that was refused or not read is never shown as an empty one.
  const unread=(p:string)=>p==="denied"?pick(l,"You do not have access to sterilisation records. Ask your administrator.","Vous n'avez pas accès aux dossiers de stérilisation. Adressez-vous à votre administrateur.")
   :p==="unauth"?pick(l,"Sign in to continue.","Connectez-vous pour continuer."):pick(l,"This list could not be read. This does not mean it is empty.","Cette liste n’a pas pu être lue. Cela ne signifie pas qu’elle est vide.");
  const again=(p:string,reload:()=>void)=>p==="unavailable"?<div className="cx-row"><button type="button" className="button-secondary b" onClick={reload}><RotateCw aria-hidden="true"/><span>{pick(l,"Try again","Réessayer")}</span></button></div>:null;
  const active=cyc.filter(c=>c.state==="RUNNING"||c.state==="CHECK");
  return frame(<>
  <Hero welcome={w("Welcome back,")} name={user??undefined} role={roleLine+" · "+dateLine}>
   <HeroLink icon={PlayCircle} label={w("Start a cycle")} primary href={THEATRE_ROUTES.cycles} off={cssdOff}/>
   <HeroLink icon={Box} label={w("Instrument sets")} href={THEATRE_ROUTES.sets}/>
   <HeroLink icon={Wrench} label={w("Sterilisers")} href={THEATRE_ROUTES.sterilisers}/>
  </Hero>
  <Kpis label={w("Sets by stage")} items={[
   {key:"clean",icon:Droplets,label:w("To clean"),value:tile("DIRTY"),tone:"warn",href:THEATRE_ROUTES.sets},{key:"pack",icon:Package,label:w("To pack"),value:tile("CLEAN"),href:THEATRE_ROUTES.sets},
   {key:"ster",icon:Flame,label:w("To sterilise"),value:tile("PACKED"),href:THEATRE_ROUTES.sets},{key:"ready",icon:ShieldCheck,label:w("Sterile and ready"),value:tile("STERILE"),tone:"ok",href:THEATRE_ROUTES.sets}]}/>
  <Stack>
   <Card id="th-cycles" title={w("Cycles")}>{cssd.cycles.phase==="loading"?<Empty icon={false}>{pick(l,"Loading…","Chargement…")}</Empty>:cssdOff?<Empty>{cssdOff}</Empty>:cssd.cycles.phase!=="ready"?<><Empty>{unread(cssd.cycles.phase)}</Empty>{again(cssd.cycles.phase,()=>void cssd.cycles.reload())}</>:active.length===0?<Empty>{w("Nothing here.")}</Empty>
    :<Table caption={w("Cycles")} cols={[w("Cycle"),w("Steriliser"),w("Sets"),w("State"),""]} rows={active.map(c=>({key:c.cycleId,cells:[<b key="c">{c.code}</b>,c.sterilizerName,c.setIds.length,cycleWord(c.state),
     <Link key="o" className="button-secondary b" href={cyclePath(c.cycleId)}><Flame aria-hidden="true"/><span>{w("Open")}</span></Link>]}))}/>}</Card>
   <Card id="th-stages" title={w("Sets by stage")}>{busyCssd?<Empty icon={false}>{pick(l,"Loading…","Chargement…")}</Empty>:cssdOff?<Empty>{cssdOff}</Empty>:cssd.sets.phase!=="ready"?<><Empty>{unread(cssd.sets.phase)}</Empty>{again(cssd.sets.phase,()=>void cssd.sets.reload())}</>
    :Object.keys(by).length===0?<Empty>{w("Nothing here.")}</Empty>:<Bars label={w("Sets by stage")} data={[["DIRTY",w("To clean")],["CLEAN",w("To pack")],["PACKED",w("To sterilise")],["LOADED",w("In steriliser")],["STERILE",w("Sterile and ready")],["ISSUED",w("Issued to theatre")]].map(([k,label])=>[label,by[k]??0] as [string,number])}/>}</Card>
  </Stack></>);
 }

 const head=(children:React.ReactNode)=><Hero welcome={w("Welcome back,")} name={user??undefined} role={roleLine+" · "+dateLine}>{children}</Hero>;
 const third=role==="surgeon"||role==="manager"
  ?<HeroLink icon={CalendarPlus} label={w("Book a procedure")} href={screenPath("M14-S02")+"?book=1"}/>
  :<HeroLink icon={BedDouble} label={w("Recovery")} href={screenPath("M14-S06")}/>;
 if(phase==="dark")return frame(<StateMessage kind="unavailable" message={pick(l,"Theatre is not switched on at this hospital. Ask your administrator.","Le bloc opératoire n'est pas activé dans cet hôpital. Adressez-vous à votre administrateur.")} lang={l}/>);
 if(phase==="denied")return frame(<StateMessage kind="denied" message={pick(l,"You do not have access to the theatre list. Ask your administrator.","Vous n'avez pas accès à la liste du bloc. Adressez-vous à votre administrateur.")} lang={l}/>);
 if(phase==="unauth")return frame(<StateMessage kind="login" message={pick(l,"Sign in to continue.","Connectez-vous pour continuer.")} lang={l} action={<a href="/login">{pick(l,"Sign in","Se connecter")}</a>}/>);
 if(phase==="unavailable")return frame(<StateMessage kind="unavailable" message={pick(l,"The theatre list could not be loaded. Nothing was changed.","La liste du bloc n'a pas pu être chargée. Rien n'a été modifié.")} lang={l} onRetry={()=>{setPhase("loading");void load();}} retryLabel={pick(l,"Try again","Réessayer")}/>);

 // While the list is read the drawn page keeps its place (welcome, tiles, cards) with "…" and a loading line, as the drawing lays it out.
 const busy=phase==="loading";
 const n=(v:number)=>busy?"…":v;
 const loadingWords=pick(l,"Loading the theatre list…","Chargement de la liste du bloc…");
 const byRoom=new Map<string,number>();
 for(const c of todays){const k=room(c.roomCode)??pick(l,"Not yet in a room","Pas encore de salle");byRoom.set(k,(byRoom.get(k)??0)+1);}
 // A new hospital: without a room and a procedure in force no operation can be booked, so the home says it first and who puts it right.
 const inForce=(kind:string)=>config.some(x=>x.kind===kind&&(x.status??"ACTIVE")==="ACTIVE");
 const notSetUp=!busy&&configRead&&!(inForce("ROOM")&&inForce("PROCEDURE"));
 return frame(<>
  {head(<>
   <HeroLink icon={PlayCircle} primary label={w("Next case")} href={next?openHref(next):screenPath("M14-S01")}/>
   <HeroLink icon={Calendar} label={w("Theatre list")} href={screenPath("M14-S01")}/>
   {third}
  </>)}
  {notSetUp&&<div className="tbb" role="status"><div><b>{pick(l,"Theatre is not set up yet.","Le bloc opératoire n’est pas encore configuré.")}</b>{" "}<span>{pick(l,"No operation can be booked before the rooms and the procedures are in force. In Theatre settings one person proposes the usual list and another person approves it.","Aucune opération ne peut être programmée avant que les salles et les actes soient en vigueur. Dans la configuration du bloc, une personne propose la liste habituelle et une autre l’approuve.")}</span></div>
   {(mayPropose||mayApprove)&&<Link className="button-secondary b" href={screenPath("M14-S01")+"?view=settings"}><Settings aria-hidden="true"/><span>{w("Theatre settings")}</span></Link>}</div>}
  {!busy&&!configRead&&<p className="fnote" role="status">{pick(l,"The names of the rooms and procedures could not be read: their codes are shown.","Les noms des salles et des actes n’ont pas pu être lus : leurs codes sont affichés.")}</p>}
  {/* PATIENT SAFETY: the labour ward's calls for a caesarean (14-wards-maternity "Send to theatre"), until the birth is recorded */}
  <CaesareanCalls l={l} canBook={role==="surgeon"||role==="manager"}/>
  <Kpis label={w("Cases today")} items={[
   {key:"today",icon:Calendar,label:w("Cases today"),value:n(counted?counted.today:todays.length),href:screenPath("M14-S01")},
   {key:"ready",icon:CalendarCheck,label:w("Ready"),value:n(counted?counted.readyToday:todays.filter(c=>c.state==="PRE_OP_VERIFIED").length),tone:"ok",href:screenPath("M14-S01")},
   {key:"recovery",icon:BedDouble,label:w("In recovery"),value:n(counted?counted.recovery:open.filter(c=>c.state==="RECOVERY").length),tone:"warn",href:screenPath("M14-S06")},
   {key:"not",icon:TriangleAlert,label:w("Not ready"),value:n(notReadyCount),tone:notReadyCount?"urg":undefined,href:screenPath("M14-S03")}]}/>
  <Stack>
   <Card id="th-today" title={w("Today’s theatre list")}>
    {busy?<Empty icon={false}>{loadingWords}</Empty>:todays.length===0?<Empty>{w("Nothing here.")}</Empty>:<Table caption={w("Today’s theatre list")} cols={[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State"),""]} rows={[...todays].sort((a,b)=>String(a.scheduledStart).localeCompare(String(b.scheduledStart))).map(c=>({key:c.caseId,urgent:c.priority==="EMERGENCY",cells:[
     when(c),<><b>{who(c.patientRef)}</b><CaseDeceased of={c} lang={l}/></>,<>{proc(c.procedureCode)}{c.priority==="EMERGENCY"?<> <Pill tone="urgent">{w("Emergency")}</Pill></>:c.priority==="URGENT"?<> <Pill tone="waiting">{w("Urgent")}</Pill></>:null}</>,room(c.roomCode)??"—",<Pill key="s" tone={stateTone(c.state)}>{stateWord(c.state)}</Pill>,openBtn(c)]}))}/>}
   </Card>
   <Grid2>
    <Card id="th-missing" title={w("Missing before theatre")}>
     {busy?<Empty icon={false}>{loadingWords}</Empty>:notReady.length===0?<Empty>{w("All ready.")}</Empty>:notReady.map(c=><DueRow key={c.caseId} title={who(c.patientRef)} sub={proc(c.procedureCode)+" · "+stateWord(c.state)} action={openBtn(c)}/>)}
    </Card>
    <Card id="th-rooms" title={w("Cases by room")}>
     {busy?<Empty icon={false}>{loadingWords}</Empty>:byRoom.size===0?<Empty>{w("Nothing here.")}</Empty>:<Bars label={w("Cases by room")} data={[...byRoom.entries()]}/>}
    </Card>
   </Grid2>
  </Stack></>);
}

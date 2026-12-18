"use client";
/**
 * Two screens of the drawn emergency workspace that read services other than the triage queue:
 *  - Mass casualty: the M29 emergency status (normal, major-incident alert, mass casualty) and the casualty board, through the operations proxy.
 *    Declaring needs m29:emergency_declare and keeps a reason in the permanent history; recording needs m29:casualty_record. The service decides
 *    both, so a person who may only read sees the status and the list and no form. A sex that is not recorded is an empty value, never an option.
 *  - Reports and registers: the triage area of the statistics service for a chosen period, through the same figure table as the statistician.
 */
import {Activity,Info,Siren,Tag,UserPlus} from "lucide-react";
import Link from "next/link";
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from "react";
import {CriticalAlert,CriticalAlerts,StateMessage} from "../../kit";
import {Card,Empty,Head,Kpis,Pill,Table,Timeline,dwm} from "../../dw/dw";
import {csrfHeader} from "../../../../lib/clinical-bff";
import {uuidV4} from "../../../../lib/uuid";
import {showTime} from "../../../../lib/facility-profile";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {flatRows} from "../../../../lib/statistics/table.mjs";
import {FigureTable} from "../../../statistics/FigureTable";
import {PeriodPicker,chosenRange,type PeriodChoice} from "../../../statistics/PeriodPicker";
import {useAreaData} from "../../../statistics/useAreaData";
import {Busy,Fail,Nothing,StatProvider,useStat} from "../../../statistics/ui";
import type {EmText,Lang} from "./emergency-text";

const X={
 en:{refused:"The change was refused ({code}). Nothing was saved.",unreachable:"The service could not be reached. Nothing was saved; send it again.",reasonNeeded:"Give a reason.",
  loadingMass:"Reading the emergency status…",version:"Version",since:"Since",declared:"Declared",reasonCol:"Reason",levelCol:"Status",boardDenied:"You do not have access to the casualty list.",
  recorded:"Recorded",tagNo:"Tag no.",record:"Record",notRecorded:"Not recorded",ageYears:"{n} y",history:"Last changes",historyNone:"No change recorded yet.",
  period:"Period",periodNote:"Figures of the triage and emergency area for the period.",showAreas:"Open reporting areas",noFigures:"The service sent no figure for this period.",unread:"The triage figures could not be read."},
 fr:{refused:"Le changement a été refusé ({code}). Rien n’a été enregistré.",unreachable:"Le service n’a pas pu être joint. Rien n’a été enregistré ; renvoyez la demande.",reasonNeeded:"Indiquez un motif.",
  loadingMass:"Lecture du statut d’urgence…",version:"Version",since:"Depuis",declared:"Déclaré",reasonCol:"Motif",levelCol:"Statut",boardDenied:"Vous n’avez pas accès à la liste des victimes.",
  recorded:"Enregistré",tagNo:"N° d’étiquette",record:"Enregistrer",notRecorded:"Non renseigné",ageYears:"{n} ans",history:"Derniers changements",historyNone:"Aucun changement enregistré.",
  period:"Période",periodNote:"Chiffres du domaine triage et urgences pour la période.",showAreas:"Ouvrir les domaines de rapport",noFigures:"Le service n’a envoyé aucun chiffre pour cette période.",unread:"Les chiffres du triage n’ont pas pu être lus."},
} as const;

type Level="NORMAL"|"ALERT"|"MASS_CASUALTY";
type Status={level:Level;kind?:string;incident?:string;location?:string;expectedCasualties?:number|null;changedAt?:string;version:number;canDeclare:boolean};
type Change=Status&{reason:string;recordedAt:string};
type Casualty={casualtyId:string;tag:string;tagNumber:number;triageTag:string;sex:string|null;estimatedAge:number|null;description:string|null;disposition:string;version:number;registeredAt:string};
type Board={casualties:Casualty[];byTriageTag:Record<string,number>;canRecord:boolean};
const KINDS=["ROAD_TRAFFIC","FIRE","BUILDING_COLLAPSE","VIOLENCE","OUTBREAK","CHEMICAL","FLOOD","OTHER"];
const TAGS=["IMMEDIATE","DELAYED","MINIMAL","EXPECTANT","DEAD"];
const DISPOSITIONS=["IN_DEPARTMENT","THEATRE","WARD","INTENSIVE_CARE","TRANSFERRED","DISCHARGED","DIED"];
const TAG_TONE:Record<string,"crit"|"warn"|"ok"|"rou"|"off">={IMMEDIATE:"crit",DELAYED:"warn",MINIMAL:"ok",EXPECTANT:"rou",DEAD:"off"};
const base="/api/operations/proxy/M29/";

type Res<T>={ok:true;data:T}|{ok:false;status:number;code:string};
async function call<T>(method:"GET"|"POST",path:string,body?:unknown):Promise<Res<T>>{
 try{
  const res=await fetch(base+path,{method,credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json",...(method==="POST"?{"Content-Type":"application/json",...csrfHeader()}:{})},body:method==="POST"?JSON.stringify(body):undefined});
  let value:unknown=null;try{value=await res.json();}catch{value=null;}
  if(res.ok)return {ok:true,data:value as T};
  const v=value as {error?:unknown;code?:unknown}|null;
  return {ok:false,status:res.status,code:typeof v?.code==="string"?v.code:typeof v?.error==="string"?v.error:"request_failed"};
 }catch{return {ok:false,status:0,code:"unreachable"};}
}

export function MassCasualtyView({t,lang}:{t:EmText;lang:Lang}){
 const x=X[lang];
 const [status,setStatus]=useState<Status|null|"denied"|"unavailable">(null);
 const [history,setHistory]=useState<Change[]|null>(null);
 const [board,setBoard]=useState<Board|null|"denied">(null);
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  let live=true;
  void (async()=>{
   const st=await call<Status>("GET","emergency-status");
   if(!live)return;
   setStatus(st.ok?st.data:st.status===401||st.status===403?"denied":"unavailable");
   if(!st.ok)return;
   const [h,b]=await Promise.all([call<{changes:Change[]}>("GET","emergency-status/history"),call<Board>("GET","casualties")]);
   if(!live)return;
   setHistory(h.ok&&Array.isArray(h.data.changes)?h.data.changes:null);
   setBoard(b.ok?b.data:"denied");
  })();
  return ()=>{live=false;};
 },[tick]);

 const [f,setF]=useState({kind:"ROAD_TRAFFIC",incident:"",location:"",expected:"",reason:""});
 const [msg,setMsg]=useState<{tone:"good"|"bad";text:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const cmd=useRef<{key:string;id:string}|null>(null);
 const send=async(key:string,path:string,body:Record<string,unknown>,ok:string,after?:()=>void)=>{
  if(busy)return;
  if(cmd.current?.key!==key)cmd.current={key,id:uuidV4()};
  setBusy(true);setMsg(null);
  const r=await call("POST",path,{...body,commandId:cmd.current.id});
  setBusy(false);
  if(r.ok){cmd.current=null;setMsg({tone:"good",text:ok});after?.();reload();}
  else setMsg({tone:"bad",text:r.status===0?x.unreachable:x.refused.replace("{code}",r.code)});
 };
 const declare=(level:Level)=>(e?:FormEvent)=>{
  e?.preventDefault();
  if(status===null||typeof status==="string")return;
  if(!f.reason.trim()){setMsg({tone:"bad",text:x.reasonNeeded});return;}
  const body:Record<string,unknown>={level,expectedVersion:status.version,reason:f.reason.trim()};
  if(level!=="NORMAL"){body.kind=f.kind;body.incident=f.incident.trim();body.location=f.location.trim();if(f.expected.trim())body.expectedCasualties=Number(f.expected);}
  void send(level+"|"+JSON.stringify(body),"emergency-status",body,t.mcSaved,()=>setF(v=>({...v,incident:"",location:"",expected:"",reason:""})));
 };
 const [c,setC]=useState({tag:"IMMEDIATE",sex:"",age:"",description:""});
 const addCasualty=(e:FormEvent)=>{
  e.preventDefault();
  const body={triageTag:c.tag,sex:c.sex||null,estimatedAge:c.age.trim()?Number(c.age):null,description:c.description.trim()};
  void send("add|"+JSON.stringify(body),"casualties",body,t.mcSavedCasualty,()=>setC(v=>({...v,sex:"",age:"",description:""})));
 };
 const change=(row:Casualty,body:Record<string,unknown>)=>send("row|"+row.casualtyId+"|"+JSON.stringify(body)+"|"+row.version,"casualties/"+row.casualtyId+"/commands",{...body,expectedVersion:row.version},t.mcSavedCasualty);

 const heading=<Card title={t.mcTitle} id="mc-h">
  {status===null?<StateMessage kind="loading" message={x.loadingMass} lang={lang}/>
   :status==="denied"?<StateMessage kind="denied" message={t.denied} lang={lang}/>
   :status==="unavailable"?<StateMessage kind="unavailable" message={t.mcUnavailable} lang={lang} onRetry={reload} retryLabel={t.retry}/>
   :<>
    {status.level!=="NORMAL"&&<CriticalAlerts label={t.mcStatus}><CriticalAlert id="mass-status" title={status.level==="MASS_CASUALTY"?t.mcMass:t.mcAlert}
      detail={[status.incident,status.location,status.kind?t.kinds[status.kind]:null,status.expectedCasualties!=null?t.mcExpected+": "+status.expectedCasualties:null].filter(Boolean).join(" · ")}/></CriticalAlerts>}
    <p className="note">{t.mcStatus}: <Pill tone={status.level==="NORMAL"?"ok":status.level==="ALERT"?"urg":"crit"}>{status.level==="NORMAL"?t.mcNormal:status.level==="ALERT"?t.mcAlert:t.mcMass}</Pill>{status.changedAt?" · "+x.since+" "+showTime(status.changedAt):""}</p>
    {!status.canDeclare?<p className="note"><Info aria-hidden="true" width={14} height={14}/> {t.mcCannot}</p>:
     <form className="cx-fields" onSubmit={declare("ALERT")} aria-label={t.mcStatus}>
      <label>{t.mcKind}<select value={f.kind} onChange={e=>setF({...f,kind:e.target.value})}>{KINDS.map(k=><option key={k} value={k}>{t.kinds[k]}</option>)}</select></label>
      <label>{t.mcWhat}<input value={f.incident} maxLength={200} onChange={e=>setF({...f,incident:e.target.value})}/></label>
      <label>{t.mcWhere}<input value={f.location} maxLength={200} onChange={e=>setF({...f,location:e.target.value})}/></label>
      <label>{t.mcExpected}<input type="number" min={0} inputMode="numeric" value={f.expected} onChange={e=>setF({...f,expected:e.target.value})}/></label>
      <label className="w">{t.mcReason}<textarea value={f.reason} maxLength={500} onChange={e=>setF({...f,reason:e.target.value})}/></label>
      <div className="cx-row w">
       <button type="submit" className="button-secondary b" disabled={busy||status.level==="ALERT"}><Siren aria-hidden="true"/><span>{t.mcDeclareAlert}</span></button>
       <button type="button" className="button-primary b" disabled={busy||status.level==="MASS_CASUALTY"} onClick={()=>declare("MASS_CASUALTY")()}><Siren aria-hidden="true"/><span>{t.mcDeclareMass}</span></button>
       {status.level!=="NORMAL"&&<button type="button" className="button-secondary b" disabled={busy} onClick={()=>declare("NORMAL")()}><span>{t.mcStandDown}</span></button>}
      </div>
     </form>}
    {msg&&<p className={dwm.msg} data-tone={msg.tone} role={msg.tone==="bad"?"alert":"status"}>{msg.text}</p>}
   </>}
 </Card>;

 const boardCard=status!==null&&typeof status!=="string"&&<>
  {board&&board!=="denied"&&<Kpis items={TAGS.map(k=>({label:t.tags[k],value:board.byTriageTag?.[k]??0,icon:Tag,tone:k==="IMMEDIATE"?"urg" as const:k==="DELAYED"?"warn" as const:k==="MINIMAL"?"ok" as const:undefined}))}/>}
  <Card title={t.mcBoard} id="mc-b">
  {board===null?<StateMessage kind="loading" message={t.loading} lang={lang}/>:board==="denied"?<StateMessage kind="denied" message={x.boardDenied} lang={lang}/>:<>
   {board.casualties.length===0?<Empty>{t.mcNoCasualty}</Empty>:
    <Table cols={[x.tagNo,t.tag,t.mcSex,t.mcAge,t.mcDescription,t.mcDisposition]} rows={board.casualties.map(r=>({key:r.casualtyId,urgent:r.triageTag==="IMMEDIATE",cells:[
     r.tag,
     board.canRecord?<select key="t" aria-label={t.mcSetTag} value={r.triageTag} disabled={busy} onChange={e=>void change(r,{action:"TRIAGE",triageTag:e.target.value})}>{TAGS.map(k=><option key={k} value={k}>{t.tags[k]}</option>)}</select>:<Pill tone={TAG_TONE[r.triageTag]??"off"}>{t.tags[r.triageTag]??r.triageTag}</Pill>,
     r.sex==="MALE"?t.mcMale:r.sex==="FEMALE"?t.mcFemale:x.notRecorded,
     r.estimatedAge!=null?x.ageYears.replace("{n}",String(r.estimatedAge)):"—",
     r.description??"—",
     board.canRecord?<select key="d" aria-label={t.mcDisposition} value={r.disposition} disabled={busy} onChange={e=>void change(r,{action:"DISPOSITION",disposition:e.target.value})}>{DISPOSITIONS.map(k=><option key={k} value={k}>{t.dispositions[k]}</option>)}</select>:(t.dispositions[r.disposition]??r.disposition)]}))}/>}
   {board.canRecord&&<form className="cx-fields" onSubmit={addCasualty} aria-label={t.mcRegister}>
    <label>{t.mcTag}<select value={c.tag} onChange={e=>setC({...c,tag:e.target.value})}>{TAGS.map(k=><option key={k} value={k}>{t.tags[k]}</option>)}</select></label>
    <label>{t.mcSex}<select value={c.sex} onChange={e=>setC({...c,sex:e.target.value})}><option value="">{x.notRecorded}</option><option value="MALE">{t.mcMale}</option><option value="FEMALE">{t.mcFemale}</option></select></label>
    <label>{t.mcAge}<input type="number" min={0} max={130} inputMode="numeric" value={c.age} onChange={e=>setC({...c,age:e.target.value})}/></label>
    <label>{t.mcDescription}<input value={c.description} maxLength={300} onChange={e=>setC({...c,description:e.target.value})}/></label>
    <div className="cx-row w"><button type="submit" className="button-primary b" disabled={busy}><UserPlus aria-hidden="true"/><span>{t.mcAdd}</span></button></div>
   </form>}
  </>}
 </Card></>;

 const historyCard=history&&<Card title={t.mcHistory} id="mc-hist">
  <Timeline empty={x.historyNone} items={history.map((h,i)=>({key:String(i),what:(h.level==="NORMAL"?t.mcNormal:h.level==="ALERT"?t.mcAlert:t.mcMass)+([h.incident,h.location].filter(Boolean).length?" · "+[h.incident,h.location].filter(Boolean).join(" · "):""),meta:h.recordedAt?showTime(h.recordedAt):"—",note:h.reason}))}/></Card>;
 return <><Head icon={Siren} title={t.mcTitle} sub={status&&typeof status!=="string"?(status.level==="NORMAL"?t.mcNormal:status.incident??t.mcAlert):t.mcStatus}/>{heading}{boardCard}{historyCard}</>;
}

function FiguresBody({t}:{t:EmText}){
 const {lang,today,zone,facility}=useStat();
 const x=X[lang];
 const [choice,setChoice]=useState<PeriodChoice>({preset:"today",from:"",to:""});
 const range=chosenRange(choice,today);
 const data=useAreaData(["triage"],range,zone);
 const rows=useMemo(()=>flatRows(data.responses,facility,lang),[data.responses,facility,lang]);
 return <>
  <Head icon={Activity} title={t.v_reports} sub={t.reportsNote}/>
  <Card title={t.reportsTitle} id="em-rep">
   <PeriodPicker id="em-period" value={choice} onChange={setChoice}/>
   {!range?(today?<Nothing message="period.choose"/>:<Busy/>):data.failed.length>0?data.failed.map(f=><Fail key={f.area} failure={f.failure} what={x.unread} onRetry={()=>data.retry(f.area)}/>)
    :data.loading?<Busy/>:rows.some(r=>r.status!=="NOT_CAPTURED")?<FigureTable rows={rows} caption={t.reportsTitle} showArea={false}/>:<Empty>{x.noFigures}</Empty>}
  </Card>
  <Card title={t.docs} id="em-docs">
   <p className="note"><Info aria-hidden="true" width={14} height={14}/> {t.docsNote}</p>
   <div className="cx-row"><Link className="button-secondary b" href={screenPath("M28-S22")}><Activity aria-hidden="true"/><span>{t.openStats}</span></Link></div>
  </Card>
 </>;
}
export function TriageFiguresView({t}:{t:EmText;lang?:Lang}){
 return <StatProvider screen="M28-S22"><FiguresBody t={t}/></StatProvider>;
}

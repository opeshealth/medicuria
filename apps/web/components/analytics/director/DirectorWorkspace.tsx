"use client";
/**
 * The drawn director workspace (12-director.html) in the drawing's own markup and scoped sheet (.dw-12, via Dw12), on the statistics and shell reads that exist:
 *  - hospital activity, money and departments are the statistics service's areas (outpatient, triage, inpatient, surgery, finance) for a chosen period;
 *  - a tile or card whose area the server refuses to this person is left out; one that cannot be read says so with "Try again"; a figure the service did not send is a word, never zero;
 *  - approvals, staff, supplies, quality and reports are links to the screens that own them, shown only when the shell says this session may open the module;
 *  - announcements, action follow-up, delegation, the director's account, cash and bank, supplier debts and budgets have no service: those screens say so and offer no form.
 * The screen is chosen with ?view=; the shell's role menu is not changed here.
 */
import {Activity,Banknote,BedDouble,Building2,CircleHelp,ClipboardCheck,FileText,Info,ListChecks,Megaphone,PackageOpen,Play,Settings,ShieldAlert,Stethoscope,UserCog,Users,Wallet,Bell,Signature,type LucideIcon} from "lucide-react";
import Link from "next/link";
import {useEffect,useMemo,useState,type ReactNode} from "react";
import {CriticalAlert,CriticalAlerts,StateMessage} from "../../dashboards/kit";
import {Bars,Card,Dw,Empty,Head,Kpis,Pill,Table,Tabs,type Kpi} from "../../dashboards/dw/dw";
import catalog from "../../../lib/app-shell/catalog.json";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {displayValue,flatRows,statusLabel} from "../../../lib/statistics/table.mjs";
import type {FlatRow,StatArea} from "../../../lib/statistics/types";
import {DepartmentActivity} from "../../statistics/DepartmentTable";
import {FigureTable} from "../../statistics/FigureTable";
import {PeriodPicker,chosenRange,type PeriodChoice} from "../../statistics/PeriodPicker";
import {monthOf} from "../../statistics/periods";
import {useAreaData,type AreaData} from "../../statistics/useAreaData";
import {Busy,StatProvider,failKey,isOff,useStat} from "../../statistics/ui";
import {DT,type DText} from "./director-text";

type View="home"|"approvals"|"money"|"activity"|"departments"|"staff"|"supplies"|"quality"|"followup"|"announce"|"delegation"|"reports"|"settings"|"account"|"notices"|"help";
const VIEWS:{id:View;icon:LucideIcon;off?:boolean}[]=[
 {id:"home",icon:ClipboardCheck},{id:"approvals",icon:Signature},{id:"money",icon:Wallet},{id:"activity",icon:Activity},{id:"departments",icon:Building2},{id:"staff",icon:Users},
 {id:"supplies",icon:PackageOpen},{id:"quality",icon:ShieldAlert},{id:"followup",icon:ListChecks,off:true},{id:"announce",icon:Megaphone,off:true},{id:"delegation",icon:UserCog,off:true},
 {id:"reports",icon:FileText},{id:"settings",icon:Settings},{id:"account",icon:Banknote,off:true},{id:"notices",icon:Bell},{id:"help",icon:CircleHelp},
];
const TEXT_KEY:Record<View,keyof DText>={home:"v_home",approvals:"v_approvals",money:"v_money",activity:"v_activity",departments:"v_departments",staff:"v_staff",supplies:"v_supplies",quality:"v_quality",
 followup:"v_followup",announce:"v_announce",delegation:"v_delegation",reports:"v_reports",settings:"v_settings",account:"v_account",notices:"v_notices",help:"v_help"};
const isView=(v:string|null):v is View=>VIEWS.some(x=>x.id===v);
const AREAS:readonly StatArea[]=["outpatient","triage","inpatient","surgery","finance"];

type ScreenInfo={id:string;en:string;fr:string;route:string};
const SCREENS=new Map<string,ScreenInfo>((catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)) as ScreenInfo[]).map(s=>[s.id,s]));
const LINKS:Partial<Record<View,string[]>>={
 approvals:["M29-S01","M24-S06","M21-S03","M19-S08","M24-S04"],staff:["M24-S01","M24-S02","M24-S03","M24-S04"],supplies:["M22-S01","M22-S03","M21-S01","M21-S03"],
 quality:["M33-S07","M34-S01","M34-S03"],reports:["M28-S24","M28-S25","M28-S27","M28-S22","M28-S21"],settings:["M29-S01","M19-S08"],notices:["M37-S01"],
};
const NOTE_KEY:Partial<Record<View,keyof DText>>={approvals:"waitingNote",staff:"staffNote",supplies:"suppliesNote",quality:"qualityNote",reports:"reportsNote",settings:"settingsNote",followup:"followNote",announce:"announceNote",delegation:"delegationNote",account:"accountNote"};

const rowOf=(rows:FlatRow[],key:string)=>rows.find(r=>r.indicatorKey===key&&r.breakdown==="");
const num=(r:FlatRow|undefined)=>r&&r.status==="OBSERVED"&&r.value!==""&&Number.isFinite(Number(r.value))?Number(r.value):null;
const bucketsOf=(rows:FlatRow[],key:string,dim:string)=>rows.filter(r=>r.indicatorKey===key&&r.status==="OBSERVED"&&Object.keys(r.dims).length===1&&r.dims[dim]!==undefined);

function Body({state}:{state:ShellState}){
 const {lang,today,zone,facility}=useStat();
 const t=DT[lang] as DText;
 const [view,setView]=useState<View>("home");
 const [choice,setChoice]=useState<PeriodChoice>({preset:"thisMonth",from:"",to:""});
 const [detail,setDetail]=useState<StatArea|null>(null);
 useEffect(()=>{const v=new URLSearchParams(window.location.search).get("view");if(isView(v))setView(v);},[]);
 const go=(v:View)=>{setView(v);const u=new URL(window.location.href);if(v==="home")u.searchParams.delete("view");else u.searchParams.set("view",v);window.history.replaceState(null,"",u.toString());};

 const day=useAreaData(AREAS,today?{from:today,to:today}:null,zone);
 const range=chosenRange(choice,today);
 const period=useAreaData(AREAS,range,zone);
 const month=useAreaData(["outpatient"],today?monthOf(today,0):null,zone);
 const dayRows=useMemo(()=>flatRows(day.responses,facility,lang) as FlatRow[],[day.responses,facility,lang]);
 const perRows=useMemo(()=>flatRows(period.responses,facility,lang) as FlatRow[],[period.responses,facility,lang]);
 const monRows=useMemo(()=>flatRows(month.responses,facility,lang) as FlatRow[],[month.responses,facility,lang]);

 const allowed=(id:string)=>{const s=SCREENS.get(id);return !!s&&isNavigableStatus(state.statuses[id.split("-")[0]]);};
 const name=(id:string)=>{const s=SCREENS.get(id);return s?s[lang]??s.en:id;};
 const linkRows=(v:View)=>(LINKS[v]??[]).filter(allowed);

 /** One statistics area of a read: "hide" when the server refuses it to this person, else its state. */
 const areaState=(d:AreaData,a:StatArea)=>{
  const s=d.states.find(x=>x.area===a);
  if(!s||s.phase==="loading")return {kind:"loading" as const};
  if(s.phase==="failed")return s.failure.kind==="forbidden"?{kind:"hide" as const}:{kind:"fail" as const,off:isOff(s.failure),text:isOff(s.failure)?t.moduleOff:t.unread};
  return {kind:"ready" as const};
 };
 const kpi=(d:AreaData,rows:FlatRow[],a:StatArea,key:string,label:string,icon:LucideIcon,extra?:Partial<Kpi>):Kpi|null=>{
  const st=areaState(d,a);
  if(st.kind==="hide")return null;
  if(st.kind==="loading")return {label,value:"…",icon,...extra};
  if(st.kind==="fail")return {label,value:"—",icon,tone:"off",hint:st.text};
  const r=rowOf(rows,key);
  return {label,value:r?displayValue(r,lang):statusLabel("MISSING",lang),icon,...extra};
 };
 const shown=(items:(Kpi|null)[])=>items.filter((k):k is Kpi=>k!==null);
 const retryBar=(d:AreaData)=>d.failed.some(f=>f.failure.kind!=="forbidden"&&!isOff(f.failure))?<StateMessage kind="error" message={t.unread} lang={lang} onRetry={d.reload} retryLabel={t.retry}/>:null;
 const linksTable=(v:View)=>{const ids=linkRows(v);return ids.length===0?<Empty>{t.noLinks}</Empty>:
  <Table cols={[t.screen,""]} rows={ids.map(id=>({key:id,cells:[<b key="n">{name(id)}</b>,<Link key="o" className="button-secondary b" href={screenPath(id)}><span>{t.open}</span></Link>]}))}/>;};
 const quality=day.states.reduce((n,s)=>s.phase==="ready"?n+s.data.quality.reduce((m,q)=>m+(q.count>0?q.count:0),0):n,0);

 /* ---------- My work ---------- */
 const nextApproval=linkRows("approvals")[0];
 const bars=bucketsOf(monRows,"outpatient.consultations_completed","clinic").map(r=>[r.dims.clinic,num(r)??0] as [string,number]).sort((a,b)=>b[1]-a[1]);
 const monthState=areaState(month,"outpatient");
 const home=<>
  <div className="hero">
   <div className="greet"><span>{t.welcome}</span><b>{t.v_home}</b></div>
   {nextApproval?<Link className="button-primary b" href={screenPath(nextApproval)}><Play aria-hidden="true"/><span>{t.nextApproval}</span></Link>:<button type="button" className="button-primary b" disabled><Play aria-hidden="true"/><span>{t.nextApproval}</span></button>}
   <button type="button" className="button-secondary b" disabled title={t.announceNote}><Megaphone aria-hidden="true"/><span>{t.announce}</span></button>
   {allowed("M28-S24")?<Link className="button-secondary b" href={screenPath("M28-S24")}><FileText aria-hidden="true"/><span>{t.dailyReport}</span></Link>:<button type="button" className="button-secondary b" disabled><FileText aria-hidden="true"/><span>{t.dailyReport}</span></button>}
  </div>
  <Kpis items={[
   {label:t.kWaiting,value:"—",icon:Signature,tone:"off",hint:t.notConnected,go:()=>go("approvals")},
   ...shown([kpi(day,dayRows,"finance","finance.collected_amount",t.kCash,Wallet,{go:()=>go("money")})]),
   ...shown([kpi(day,dayRows,"inpatient","inpatient.current_inpatients",t.kBeds,BedDouble,{go:()=>go("activity"),hint:(()=>{const b=rowOf(dayRows,"inpatient.beds_in_service");return b?"/ "+displayValue(b,lang):undefined;})()})]),
   {label:t.kSafety,value:"—",icon:ShieldAlert,tone:"off",hint:t.notConnected,go:()=>go("quality")},
  ]}/>
  <div className="home2">
   <div>
    <Card title={t.waitingCard} id="dr-wait"><p className="note">{t.waitingNote}</p>{linksTable("approvals")}</Card>
    {monthState.kind!=="hide"&&<Card title={t.byDept} id="dr-dept">
     {monthState.kind==="loading"?<Busy/>:monthState.kind==="fail"?<StateMessage kind={monthState.off?"unavailable":"error"} message={monthState.text} lang={lang} onRetry={monthState.off?undefined:month.reload} retryLabel={t.retry}/>:<Bars items={bars} empty={t.aNone}/>}
    </Card>}
   </div>
   <div>
    <Card title={t.attention} id="dr-attn">
     {day.loading?<Busy/>:quality>0?<CriticalAlerts label={t.attention}><CriticalAlert id="stat-attention" title={t.attentionN.replace("{n}",String(quality))} href={allowed("M28-S23")?screenPath("M28-S23"):undefined} actionLabel={t.attentionOpen}/></CriticalAlerts>:<Empty>{t.attentionNone}</Empty>}
    </Card>
    <Card title={t.money5} id="dr-money5"><p className="note"><Info aria-hidden="true" width={14} height={14}/> {t.money5None}</p></Card>
   </div>
  </div></>;

 /* ---------- Period bar ---------- */
 const periodBar=<div className="cx-card"><PeriodPicker id="dr-period" value={choice} onChange={setChoice}/></div>;
 const waitFor=(d:AreaData,a:StatArea,body:ReactNode)=>{const s=areaState(d,a);return s.kind==="hide"?null:s.kind==="loading"?<Busy/>:s.kind==="fail"?<StateMessage kind={s.off?"unavailable":"error"} message={s.text} lang={lang} onRetry={s.off?undefined:d.reload} retryLabel={t.retry}/>:body;};

 /* ---------- Money ---------- */
 const byDept=perRows.filter(r=>r.indicatorKey==="finance.charges_by_department"&&r.status==="OBSERVED"&&r.breakdown!=="");
 const money=<>
  {periodBar}{retryBar(period)}
  <Kpis items={shown([
   kpi(period,perRows,"finance","finance.collected_amount",t.mRevenue,Wallet),kpi(period,perRows,"finance","finance.invoiced_amount",t.mInvoiced,FileText),
   kpi(period,perRows,"finance","finance.outstanding_patient_amount",t.mOwedPatients,Users,{tone:"warn"}),kpi(period,perRows,"finance","finance.outstanding_payer_amount",t.mOwedInsurers,Building2,{tone:"warn"})])}/>
  {areaState(period,"finance").kind!=="hide"&&<Card title={t.mByDept} id="dr-bydept">{waitFor(period,"finance",byDept.length===0?<Empty>{t.aNone}</Empty>:
   <Table cols={[t.v_departments,t.value]} rows={byDept.map(r=>({key:r.breakdown,cells:[Object.values(r.dims).join(" · "),displayValue(r,lang)]}))}/>)}</Card>}
  <Card title={t.notConnected} id="dr-money-nc"><p className="note"><Info aria-hidden="true" width={14} height={14}/> {t.mNotConnected}</p></Card></>;

 /* ---------- Hospital activity ---------- */
 const tiles:{a:StatArea;key:string;label:string;icon:LucideIcon}[]=[
  {a:"outpatient",key:"outpatient.consultations_completed",label:t.aOut,icon:Stethoscope},{a:"triage",key:"triage.emergency_registrations",label:t.aEmerg,icon:ShieldAlert},
  {a:"inpatient",key:"inpatient.admissions",label:t.aAdm,icon:BedDouble},{a:"surgery",key:"surgery.cases_completed",label:t.aOps,icon:Activity}];
 const wards=bucketsOf(perRows,"inpatient.bed_occupancy_rate","ward");
 const waits=["outpatient.wait","triage.emergency_wait"].map(k=>rowOf(perRows,k)).filter((r):r is FlatRow=>!!r);
 const sexes=bucketsOf(perRows,"outpatient.registrations","sex").map(r=>[r.dims.sex==="male"?t.male:r.dims.sex==="female"?t.female:t.notRecorded,num(r)??0] as [string,number]);
 const detailRows=detail?perRows.filter(r=>r.area===detail):[];
 const activity=<>
  {periodBar}{retryBar(period)}
  <Kpis items={shown(tiles.map(x=>kpi(period,perRows,x.a,x.key,x.label,x.icon,{go:()=>setDetail(detail===x.a?null:x.a)})))}/>
  {detail&&<Card title={t.aDetail} id="dr-detail">{detailRows.some(r=>r.status!=="NOT_CAPTURED")?<FigureTable rows={detailRows} caption={t.aDetail} showArea={false}/>:<Empty>{t.aNone}</Empty>}</Card>}
  {areaState(period,"inpatient").kind!=="hide"&&<Card title={t.aWards} id="dr-wards">{waitFor(period,"inpatient",wards.length===0?<Empty>{t.aNone}</Empty>:
   <Table cols={[t.v_departments,t.value]} rows={wards.map(r=>({key:r.dims.ward,cells:[r.dims.ward,displayValue(r,lang)]}))}/>)}</Card>}
  <div className="home2"><Card title={t.aWait} id="dr-wait2">{waits.length===0?<Empty>{t.aNone}</Empty>:<Table cols={[t.indicator,t.value]} rows={waits.map(r=>({key:r.indicatorKey,cells:[r.indicator,displayValue(r,lang)]}))}/>}</Card>
   {areaState(period,"outpatient").kind!=="hide"&&<Card title={t.aSex} id="dr-sex"><Bars items={sexes} empty={t.aNone}/></Card>}</div></>;

 /* ---------- Departments ---------- */
 const departments=<>{periodBar}<Card title={t.v_departments} id="dr-deps"><p className="note">{t.dNote}</p>
  <DepartmentActivity rows={perRows} states={period.states} onRetry={period.retry}/></Card></>;

 /* ---------- Link screens and screens without a service ---------- */
 const linkScreen=(v:View)=><Card title={t[TEXT_KEY[v]] as string} id={"dr-"+v}>{NOTE_KEY[v]&&<p className="note"><Info aria-hidden="true" width={14} height={14}/> {t[NOTE_KEY[v]!] as string}</p>}{(LINKS[v]?.length??0)>0&&<><h3>{t.linksTitle}</h3>{linksTable(v)}</>}</Card>;
 const notConnected=(v:View)=><Card title={t[TEXT_KEY[v]] as string} id={"dr-"+v}><p className="note" role="status"><Info aria-hidden="true" width={14} height={14}/> <b>{t.notConnected}.</b> {t[NOTE_KEY[v]!] as string} {t.ncWhy}</p></Card>;
 const help=<Card title={t.helpTitle} id="dr-help"><ul className="linked">{([[t.h1,t.h1d,()=>go("approvals")],[t.h2,t.h2d,()=>go("activity")],[t.h3,t.h3d,()=>go("reports")]] as [string,string,()=>void][]).map(([a,b,fn])=>
  <li key={a}><button type="button" className="button-secondary b" onClick={fn}><span>{a}</span></button><p className="note">{b}</p></li>)}</ul></Card>;

 const body:Record<View,ReactNode>={home,money,activity,departments,help,
  approvals:linkScreen("approvals"),staff:linkScreen("staff"),supplies:linkScreen("supplies"),quality:linkScreen("quality"),reports:linkScreen("reports"),settings:linkScreen("settings"),notices:linkScreen("notices"),
  followup:notConnected("followup"),announce:notConnected("announce"),delegation:notConnected("delegation"),account:notConnected("account")};
 const icon=VIEWS.find(v=>v.id===view)!.icon;
 return <Dw n="12" home={view==="home"} attrs={{"data-director-workspace":"","data-view":view,lang}}>
  <Head icon={icon} title={t[TEXT_KEY[view]] as string} sub={t.sub}><Pill tone="rou">{facility||t.title}</Pill></Head>
  <Tabs label={t.menu} value={view} onChange={v=>go(v as View)} items={VIEWS.map(v=>({id:v.id,label:t[TEXT_KEY[v.id]] as string,icon:v.icon,note:v.off?t.notConnected:undefined}))}/>
  {body[view]}
 </Dw>;
}

export function DirectorWorkspace({state}:{state:ShellState}){
 return <StatProvider screen="M28-S01"><Body state={state}/></StatProvider>;
}

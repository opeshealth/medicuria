"use client";
/**
 * The results inbox exactly as drawn (2-doctor.html <INB> "one list, open, read, act, next", with the <GAP4> header and the <DOCX> list and
 * charts): To review / Critical / Waiting / Reviewed, the kind buttons (All, Laboratory, Blood, X-ray & CT, Ultrasound, Heart), the numbered
 * list (#, Patient, MRN, Result, Time, Flag, Open), the two charts, and the drawn side panel (the result, "What did you do?",
 * "Acknowledge and record, then next"). Open never leaves the page: the panel replaces the old result screens.
 * Every read and command is in use-results.ts; drawn actions without a service are on and say plainly that nothing was saved (owner order 14 December 2026).
 */
import {useEffect,useId,useMemo,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {AudioWaveform,BedDouble,CalendarPlus,Check,Circle,CircleCheck,ClipboardPlus,Clock,ExternalLink,Eye,FlaskConical,HeartPulse,IdCard,List as ListIcon,
 MousePointerClick,Phone,Pill,Printer,Radiation,Repeat,Bell,Droplet,TriangleAlert,User,type LucideIcon} from "lucide-react";
import d from "../drawing.module.css";
import p from "./page.module.css";
import {DrawnSidePanel} from "../DrawnSidePanel";
import {NOT_CONNECTED_LIST,NotYetForm,type NyForm} from "./not-yet";
import {WORDS,type Words} from "./words";
import {Bars,Card,Chart,Disabled,List,Offline,PageHead,ReadLines,Ring,ScreenState,Tabs,Who,cx,facts,fill,useOnline,type Col,type Lang,type Phase} from "./kit";
import {readDetail,useResults,type Detail,type Kind,type Row,type Src,type Waiting} from "./use-results";
import {readAllergies,type AllergyLine} from "./reads";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {usePatientIdentities,type PatientIdentity} from "../../shared-pickers/pickers";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {CriticalAlert,CriticalAlerts} from "../../dashboards/kit/Kit";
import {notSavedMessage,type Outcome} from "../../consultation/drawer-commands";
import {printElement} from "../../consultation/print-document";
import {PrintLetterhead,usePrintLetterhead} from "../../print/Letterhead";
import {CLINICAL_WORKSPACE_ROUTE,clinicalWorkspaceSessionBoundary,handoffClinicalWorkspace} from "../../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";

type Tab="review"|"critical"|"waiting"|"reviewed";
type Chip="all"|"lab"|"blood"|"xray"|"us"|"heart";
const KIND_ICON:Record<Kind,LucideIcon>={lab:FlaskConical,xray:Radiation,us:AudioWaveform,heart:HeartPulse};
const SOURCES:Record<Tab,Src[]>={review:["critical","lab","reports","imaging"],critical:["critical","lab","reports","imaging"],reviewed:["lab","reports","critAll"],waiting:["waitLab","waitImg"]};
const SRC_WORD:Record<Src,keyof Words>={critical:"srcCritical",critAll:"srcCritical",lab:"srcLab",reports:"srcReports",imaging:"srcImaging",waitLab:"srcWaitLab",waitImg:"srcWaitImg"};

export function DrawnResultsInbox({lang:asked}:{lang?:Lang}={}){
 useFacilityProfile();
 const [shell]=useShellLanguage();
 const lang:Lang=asked??(shell==="fr"?"fr":"en"),w=WORDS[lang];
 const me=useCurrentStaff(),online=useOnline();
 const res=useResults(me);
 const [tab,setTab]=useState<Tab>("review"),[chip,setChip]=useState<Chip>("all"),[open,setOpen]=useState<string|null>(null);
 const [toast,setToast]=useState(""),[remind,setRemind]=useState<string|null>(null);
 useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(""),2600);return()=>clearTimeout(t);},[toast]);
 const who=usePatientIdentities([...res.rows.map(r=>r.patientId),...res.waiting.map(x=>x.patientId)]);
 const name=(id:string)=>{const x=who[id];return x?.loading?w.loadingName:x?.name??w.nameUnknown;};
 const line=(id:string)=>facts(who[id]?.loading?undefined:who[id],w);

 const toReview=res.rows.filter(r=>!r.reviewed);
 const listAll=(t:Tab)=>t==="critical"?toReview.filter(r=>r.critical):t==="reviewed"?res.rows.filter(r=>r.reviewed):toReview;
 const byChip=(l:Row[],c:Chip)=>c==="all"?l:l.filter(r=>r.kind===c);
 const current=byChip(listAll(tab),chip);
 const ready=(t:Tab)=>SOURCES[t].every(s=>res.phases[s]==="ready");
 const count=(t:Tab)=>ready(t)?(t==="waiting"?res.waiting.length:listAll(t).length):undefined;

 // After an acknowledgement the list is read again and the next row opens (drawn: "then next").
 const nextAfter=useRef<{key:string;rows:Row[]}|null>(null);
 useEffect(()=>{
  const n=nextAfter.current;
  if(!n||n.rows===res.rows)return;// the list has not been read again yet
  nextAfter.current=null;
  const l=current.filter(r=>r.key!==n.key);
  setOpen(tab!=="reviewed"&&l.length?l[0].key:null);
 },[res.rows,current,tab]);

 const phasesOf=(t:Tab)=>SOURCES[t].map(s=>[s,res.phases[s]] as [Src,Phase]);
 const ph=phasesOf(tab);
 const words=(l:[Src,Phase][])=>[...new Set(l.map(([s])=>w[SRC_WORD[s]] as string))].join(", ");
 const failed=ph.filter(([,x])=>x==="failed"||x==="login"),denied=ph.filter(([,x])=>x==="denied"||x==="off");
 const whole:"reading"|"failed"|"denied"|"login"|null=ph.every(([,x])=>x==="reading")?"reading":ph.every(([,x])=>x==="denied")?"denied":ph.every(([,x])=>x==="login")?"login":ph.every(([,x])=>x==="failed"||x==="login"||x==="denied")&&failed.length?"failed":null;

 const tLabel=(r:Row)=>({lab:w.deptLab,xray:w.deptRad,us:w.deptRad,heart:w.deptHeart}[r.kind]);
 const wordsList={search:w.search,showing:w.showing,nothing:w.nothingMatches,page:w.page,sort:w.sort};
 const cols:Col<Row>[]=[
  {key:"n",label:w.num,icon:Circle,cell:(_,i)=>i+1},
  {key:"pt",label:w.patient,icon:User,primary:true,sort:r=>name(r.patientId),cell:r=><Who name={name(r.patientId)} line={line(r.patientId)}/>},
  {key:"mrn",label:w.mrn,icon:IdCard,cell:()=>"—"},
  {key:"res",label:w.result,icon:FlaskConical,sort:r=>r.name,cell:r=><><b className={d.n}>{r.name||"—"}</b><small className={d.small}>{tLabel(r)}</small></>},
  {key:"t",label:w.time,icon:Clock,time:true,sort:r=>Date.parse(r.at??"")||0,cell:r=><span className={p.time}><Clock aria-hidden="true"/> {r.at?showTime(r.at,{part:"time"}):"—"}</span>},
  {key:"f",label:w.flag,icon:Circle,sort:r=>r.critical?0:r.reviewed?2:1,cell:r=>r.critical&&!r.reviewed?<span className={cx(d.pill,d.urg)}>{w.flagCritical}</span>:r.reviewed?<span className={cx(d.pill,d.ok)}>{w.flagReviewed}</span>:<span className={cx(d.pill,d.rou)}>{w.flagNew}</span>},
  {key:"a",label:w.action,icon:MousePointerClick,action:true,cell:r=><button type="button" className={cx(d.sm,d.p,p.rowBtn)} aria-label={(r.reviewed?w.view:w.open)+": "+(r.name||"—")+", "+name(r.patientId)}
   onClick={()=>setOpen(r.key)}>{r.reviewed?<Eye aria-hidden="true"/>:<ExternalLink aria-hidden="true"/>}{r.reviewed?w.view:w.open}</button>},
 ];
 const remindId=useId();
 const wcols:Col<Waiting>[]=[
  {key:"pt",label:w.patient,icon:User,primary:true,sort:x=>name(x.patientId),cell:x=><Who name={name(x.patientId)} line={line(x.patientId)}/>},
  {key:"rq",label:w.request,icon:FlaskConical,sort:x=>x.name,cell:x=>x.name||"—"},
  {key:"s",label:w.sent,icon:Clock,time:true,sort:x=>Date.parse(x.at??"")||0,cell:x=>x.at?showTime(x.at,{part:"time"}):"—"},
  {key:"dp",label:w.department,icon:ClipboardPlus,sort:x=>x.dept,cell:x=>x.dept==="lab"?w.lab:w.imaging},
  {key:"a",label:"",icon:MousePointerClick,action:true,cell:x=><button type="button" className={cx(d.sm,p.rowBtn)} aria-describedby={remindId} onClick={()=>setRemind(name(x.patientId))}><Bell aria-hidden="true"/>{w.remind}</button>},
 ];
 const chips:[Chip,string,LucideIcon][]=[["all",w.all,ListIcon],["lab",w.lab,FlaskConical],["blood",w.blood,Droplet],["xray",w.xray,Radiation],["us",w.us,AudioWaveform],["heart",w.heart,HeartPulse]];
 const chipBase=listAll(tab==="waiting"?"review":tab);
 const bloodWhy=useId();
 const kindRows=(()=>{const m=new Map<string,number>();for(const r of toReview){const k=r.kind==="lab"?w.lab:r.kind==="us"?w.imaging:r.kind==="xray"?w.xray:w.heart;m.set(k,(m.get(k)??0)+1);}return [...m.entries()];})();
 const openRow=res.rows.find(r=>r.key===open)??null;
 const title=tab==="reviewed"?w.listReviewed:tab==="critical"?w.listCritical:w.listReview;

 return <div className={cx(d.root,p.page)} data-drawn-screen="results-inbox">
  {!online&&<Offline text={w.offline}/>}
  <PageHead icon={FlaskConical} title={w.title} line={w.line} id="dri-title"/>
  <Tabs label={w.lists} active={tab} onChange={k=>{setTab(k);setChip("all");}} tabs={[
   {key:"review",label:w.review,icon:FlaskConical,count:count("review")},{key:"critical",label:w.critical,icon:FlaskConical,count:count("critical")},
   {key:"waiting",label:w.waiting,icon:FlaskConical,count:count("waiting")},{key:"reviewed",label:w.reviewed,icon:FlaskConical,count:count("reviewed"),note:w.whyReviewedImaging}]}/>
  <span id={remindId} className="visually-hidden">{w.whyRemind}</span>
  {whole?<ScreenState kind={whole} w={w} onRetry={res.reload}/>:<>
   {tab!=="waiting"&&<ul className={p.chips} aria-label={w.kinds}>{chips.map(([k,l,I])=><li key={k}>
    {k==="blood"?<><button type="button" className={cx(d.sm,chip===k&&d.p)} aria-pressed={chip===k} aria-describedby={bloodWhy} onClick={()=>setChip(k)}><I aria-hidden="true"/>{l}</button><span id={bloodWhy} className="visually-hidden">{w.whyBlood}</span></>
    :<button type="button" className={cx(d.sm,chip===k&&d.p)} aria-pressed={chip===k} onClick={()=>setChip(k)}><I aria-hidden="true"/>{l}{ready(tab)?` (${byChip(chipBase,k).length})`:""}</button>}</li>)}</ul>}
   {tab==="waiting"?<Card icon={Clock} title={w.listWaiting} id="dri-wait">
    <ReadLines failed={failed.length?fill(w.readFailed,{x:words(failed)}):null} denied={denied.length?fill(w.readDenied,{x:words(denied)}):null}/>
    {res.waiting.length?<List caption={w.listWaiting} rows={res.waiting} cols={wcols} rowKey={x=>x.key} text={x=>[name(x.patientId),x.name,x.dept==="lab"?w.lab:w.imaging].join(" ")} w={wordsList}/>
     :!failed.length&&!denied.length&&<p className={p.none}><CircleCheck aria-hidden="true" width={16} height={16}/> {w.nothingHere}</p>}
   </Card>:chip==="blood"?<Card icon={Droplet} title={w.blood} id="dri-blood"><p className={p.none} data-not-connected>{NOT_CONNECTED_LIST[lang]}</p></Card>
   :<Card icon={ClipboardPlus} title={title+(ready(tab)?` (${current.length})`:"")} id="dri-list">
    <ReadLines failed={failed.length?fill(w.readFailed,{x:words(failed)}):null} denied={denied.length?fill(w.readDenied,{x:words(denied)}):null}/>
    {current.length?<List caption={title} rows={current} cols={cols} rowKey={r=>r.key} onRow={r=>setOpen(r.key)}
     text={r=>[name(r.patientId),r.name,tLabel(r)].join(" ")} w={wordsList}/>
     :!failed.length&&!denied.length&&<p className={p.none}><CircleCheck aria-hidden="true" width={16} height={16}/> {w.nothingHere}</p>}
   </Card>}
   {ready("review")&&<div className={p.charts}>
    <Chart icon={FlaskConical} title={w.byKind}><Ring rows={kindRows} label={w.toReviewLabel} none={w.chartNone}/></Chart>
    <Chart icon={TriangleAlert} title={w.critVsOther}><Bars rows={[[w.critical,toReview.filter(r=>r.critical).length],[w.other,toReview.filter(r=>!r.critical).length]]} none={w.chartNone}/></Chart>
   </div>}
  </>}
  <DrawnSidePanel open={!!openRow} title={openRow?fill(w.resultOf,{name:name(openRow.patientId)}):""} closeLabel={w.close} onClose={()=>setOpen(null)} width={780}>
   {openRow&&<ResultPanel key={openRow.key} row={openRow} w={w} lang={lang} me={me} who={who[openRow.patientId]} name={name(openRow.patientId)} imgRequests={res.imgRequests}
    acknowledge={res.acknowledge} repeatLab={res.repeatLab} onToast={setToast}
    onAcked={()=>{nextAfter.current={key:openRow.key,rows:res.rows};setToast(fill(w.toastReviewed,{name:name(openRow.patientId)}));res.reload();}}/>}
  </DrawnSidePanel>
  <NotYetForm open={remind!==null} form={{title:w.remind,submit:lang==="fr"?"Envoyer le rappel":"Send reminder",fields:[{label:"Message",kind:"area",required:true}]}}
   patient={remind} lang={lang} onClose={()=>setRemind(null)}/>
  <p className={d.toast} role="status" aria-live="polite">{toast}</p>
 </div>;
}
export default DrawnResultsInbox;

function ResultPanel({row,w,lang,me,who,name,imgRequests,acknowledge,repeatLab,onToast,onAcked}:{row:Row;w:Words;lang:Lang;me:string|null;who:PatientIdentity|undefined;name:string;
 imgRequests:Record<string,unknown>[]|undefined;acknowledge:ReturnType<typeof useResults>["acknowledge"];repeatLab:ReturnType<typeof useResults>["repeatLab"];
 onToast:(s:string)=>void;onAcked:()=>void}){
 const router=useRouter(),ids=useId(),head=usePrintLetterhead(lang),sheet=useRef<HTMLDivElement>(null),sel=useRef<HTMLSelectElement>(null);
 const [detail,setDetail]=useState<Detail>({state:"reading"}),[allergy,setAllergy]=useState<AllergyLine|null>(null),[attempt,setAttempt]=useState(0);
 const [choice,setChoice]=useState(""),[busy,setBusy]=useState(""),[alerts,setAlerts]=useState<{key:string;title:string;detail:string}[]>([]);
 const [form,setForm]=useState<"call"|"admit"|"followUp"|null>(null);
 useEffect(()=>{let live=true;setDetail({state:"reading"});void readDetail(row,imgRequests).then(x=>{if(live)setDetail(x);});return()=>{live=false;};},[row,imgRequests,attempt]);
 useEffect(()=>{let live=true;void readAllergies(row.patientId).then(x=>{if(live)setAllergy(x);});return()=>{live=false;};},[row.patientId]);
 const I=KIND_ICON[row.kind];
 const dept={lab:w.deptLab,xray:w.deptRad,us:w.deptRad,heart:w.deptHeart}[row.kind];
 const encounter=detail.state==="ready"?detail.encounterId||row.encounterId:row.encounterId;
 const crit=row.crits.find(c=>c.value);
 const critText=crit?[crit.analyte,crit.value,crit.unit].filter(Boolean).join(" "):"";
 const flagWord={normal:w.fNormal,high:w.fHigh,low:w.fLow,critical:w.fCritical,outside:w.fOutside,none:w.fNotEvaluated};
 const flagTone={normal:d.ok,high:d.warn,low:d.warn,critical:d.urg,outside:d.warn,none:d.rou};
 const fail=(key:string,o:Outcome<unknown>)=>setAlerts(a=>[...a.filter(x=>x.key!==key),{key,title:w.notRecordedTitle,detail:notSavedMessage(o,lang)}]);
 // Why the acknowledge button cannot be used (shown in place, read out).
 const ackWhy=detail.state==="failed"?w.resultFailed:detail.state==="reading"?w.resultsRead
  :row.source==="lab"&&!row.reportId&&!row.crits.length?w.whyNoReport:row.source==="lab"&&row.crits.length&&!crit?w.whyNoCritValue:row.source==="imaging"&&!row.versionId?w.whyNoReport:"";
 const ack=async()=>{
  if(row.critical&&row.source==="lab"&&!choice){onToast(w.toastChoose);sel.current?.focus();return;}
  setBusy("ack");setAlerts([]);
  try{
   const r=await acknowledge(row,row.source==="lab"?choice:"");
   if(r.ok){onAcked();return;}
   if(r.done.length)setAlerts([{key:"part",title:w.notRecordedTitle,detail:fill(w.partly,{x:r.done.join(", ")})+" "+r.failed.map(o=>notSavedMessage(o,lang)).join(" ")}]);
   else r.failed.forEach((o,i)=>fail("ack"+i,o));
  }finally{setBusy("");}
 };
 const repeat=async()=>{setBusy("rep");try{const o=await repeatLab({...row,encounterId:encounter});if(o.kind==="saved")onToast(fill(w.toastRepeat,{x:row.name}));else fail("rep",o);}finally{setBusy("");}};
 const prescribe=()=>{if(handoffClinicalWorkspace({patient:row.patientId,encounter},clinicalWorkspaceSessionBoundary()))router.push(CLINICAL_WORKSPACE_ROUTE);};
 const allergyPill=!allergy?null:allergy.state==="ok"?<span className={cx(d.pill,d.urg)}><TriangleAlert aria-hidden="true"/>{fill(w.allergy,{x:allergy.items.join(", ")})}</span>
  :allergy.state==="none"?<span className={cx(d.pill,d.ok)}><TriangleAlert aria-hidden="true"/>{w.noAllergy}</span>
  :<span className={cx(d.pill,d.warn)}><TriangleAlert aria-hidden="true"/>{allergy.state==="failed"?w.allergyFailed:w.allergyNotAssessed}</span>;
 const table=detail.state==="ready"?(detail.lines?<table className={d.tb}><thead><tr><th>{w.test}</th><th>{w.value}</th><th>{w.range}</th><th>{w.unit}</th><th>{w.flag}</th></tr></thead>
   <tbody>{detail.lines.map((l,i)=><tr key={i}><td>{l.test}</td><td><span className={l.flag==="critical"?p.bad:l.flag==="high"||l.flag==="low"||l.flag==="outside"?p.high:undefined}>{l.value}</span></td>
    <td>{l.range||"—"}</td><td>{l.unit}</td><td><span className={cx(d.pill,flagTone[l.flag])}>{flagWord[l.flag]}</span></td></tr>)}</tbody></table>
  :detail.report?<table className={d.tb}><thead><tr><th>{w.report}</th><th>{w.detail}</th></tr></thead>
   <tbody>{detail.report.map(([k,v])=><tr key={k}><td>{k==="findings"?w.findings:w.conclusion}</td><td>{v||"—"}</td></tr>)}</tbody></table>
  :<p className={d.g}>{w.reportNone}</p>):null;
 const earlier=detail.state==="ready"?(detail.earlier==="failed"?fill(w.earlier,{x:w.earlierFailed}):detail.earlier==="none"?fill(w.earlier,{x:row.source==="lab"?w.noEarlierResult:w.noEarlierStudy})
  :fill(w.earlier,{x:fill(w.earlierOn,{what:detail.earlier.what,date:showTime(detail.earlier.at,{part:"date"})})})):"";
 const reviewedByMe=!!row.ackBy&&!!me&&row.ackBy.toLowerCase()===me.toLowerCase();
 return <div data-resbox="">
  <div className={p.hdr}>
   <span className={p.ptBig} aria-hidden="true"><User/></span>
   <span style={{flex:1,minWidth:170}}><b className={p.ptName}>{name}</b><small className={d.small}>{[facts(who?.loading?undefined:who,w),w.mrn+" —"].filter(Boolean).join(" · ")}</small></span>
   {allergyPill}
  </div>
  <div className={p.what}><b><I aria-hidden="true"/> {row.name||"—"}</b><small className={d.small}>{fill(w.verified,{dept,time:row.at?showTime(row.at,{part:"time"}):"—"})}</small></div>
  {row.critical&&<div className={cx(d.pill,d.urg,p.critLine)} role="note"><TriangleAlert aria-hidden="true"/>{critText?fill(w.critLine,{x:critText}):w.critLineNoValue}</div>}
  {detail.state==="reading"&&<p className={d.g} role="status">{w.resultsRead}</p>}
  {detail.state==="failed"&&<p role="alert" className={p.failed}>{w.resultFailed} <button type="button" className={d.sm} onClick={()=>setAttempt(n=>n+1)}>{w.tryAgain}</button></p>}
  {table}
  {earlier&&<small className={cx(d.small,p.earlier)}>{earlier}</small>}
  {alerts.length>0&&<CriticalAlerts label={w.notRecordedTitle}>{alerts.map(a=><CriticalAlert key={a.key} id={ids+a.key} title={a.title} detail={a.detail}/>)}</CriticalAlerts>}
  {row.reviewed?<div className={cx(d.pill,d.ok,p.done)}><Check aria-hidden="true"/>{(reviewedByMe?w.reviewedByYou:w.reviewedBy)+(row.ackNote?" · "+row.ackNote:"")}</div>:<>
   {row.critical&&<><label className={d.label} htmlFor={ids+"rdo"}>{w.whatDid}</label>
    <select id={ids+"rdo"} ref={sel} className={cx(d.in,p.sel)} value={choice} onChange={e=>setChoice(e.target.value)} aria-describedby={row.source!=="lab"?ids+"rdw":undefined}>
     <option value="">{w.chooseAction}</option>{w.does.map(x=><option key={x}>{x}</option>)}</select>
    {row.source!=="lab"&&<span id={ids+"rdw"} className="visually-hidden">{w.whyImgNote}</span>}</>}
   <button type="button" className={cx(d.sm,d.p,p.ack)} disabled={!!ackWhy||busy==="ack"} aria-describedby={ackWhy?ids+"ackw":undefined} aria-busy={busy==="ack"||undefined} onClick={()=>void ack()}>
    <Check aria-hidden="true"/>{row.critical?w.ackCritical:w.ackNormal}</button>
   {ackWhy&&<span id={ids+"ackw"} className="visually-hidden">{ackWhy}</span>}
  </>}
  <div className={p.acts}>
   {encounter?<button type="button" className={d.sm} onClick={prescribe}><Pill aria-hidden="true"/>{w.prescribe}</button>:<Disabled icon={Pill} label={w.prescribe} why={w.whyNoVisit}/>}
   {row.source==="imaging"?<Disabled icon={Repeat} label={w.repeat} why={w.whyRepeatImaging}/>:!encounter||!row.testCodes.length?<Disabled icon={Repeat} label={w.repeat} why={w.whyNoVisit}/>
    :<button type="button" className={d.sm} disabled={busy==="rep"} aria-busy={busy==="rep"||undefined} onClick={()=>void repeat()}><Repeat aria-hidden="true"/>{w.repeat}</button>}
   <Disabled icon={Phone} label={w.call} why={w.whyCall} onPress={()=>setForm("call")}/>
   <Disabled icon={BedDouble} label={w.admit} why={w.whyAdmit} onPress={()=>setForm("admit")}/>
   <Disabled icon={CalendarPlus} label={w.followUp} why={w.whyFollow} onPress={()=>setForm("followUp")}/>
   <Disabled icon={User} label={w.record} why={w.whyRecord}/>
   <button type="button" className={d.sm} disabled={detail.state!=="ready"} onClick={()=>{if(sheet.current)printElement(sheet.current,row.name||w.result,lang);}}><Printer aria-hidden="true"/>{w.print}</button>
  </div>
  {form&&<NotYetForm open form={panelForms(lang)[form]} patient={name} lang={lang} onClose={()=>setForm(null)}/>}
  {/* The printable sheet: letterhead, title, patient, the same table. Kept out of view; printElement copies it into a print frame. */}
  <div hidden><div ref={sheet}>
   <PrintLetterhead model={head} lang={lang}/>
   <h4>{row.name}</h4>
   <p>{name}{facts(who?.loading?undefined:who,w)?" · "+facts(who?.loading?undefined:who,w):""} · {fill(w.verified,{dept,time:row.at?showTime(row.at):"—"})}</p>
   {row.critical&&<p>{critText?fill(w.critLine,{x:critText}):w.critLineNoValue}</p>}
   {table}
   {earlier&&<p>{earlier}</p>}
  </div></div>
 </div>;
}

/** The result panel's drawn side forms with no service yet (Call the patient, Admit, Book follow-up). */
function panelForms(lang:Lang):Record<"call"|"admit"|"followUp",NyForm>{
 const fr=lang==="fr";
 return {
  call:{title:fr?"Appeler le patient":"Call the patient",submit:fr?"Noter l’appel":"Record the call",
   fields:[{label:fr?"Résultat de l’appel":"Outcome of the call",kind:"select",options:fr?["Joint","Pas de réponse","Message laissé"]:["Reached","No answer","Message left"],required:true},{label:fr?"Ce qui a été dit":"What was said",kind:"area"}]},
  admit:{title:fr?"Hospitaliser le patient":"Admit patient",submit:fr?"Hospitaliser":"Admit",
   fields:[{label:fr?"Service":"Ward"},{label:fr?"Motif":"Reason",kind:"area",required:true}]},
  followUp:{title:fr?"Programmer un suivi":"Book follow-up",submit:fr?"Programmer":"Book",
   fields:[{label:"Date",kind:"date",required:true},{label:fr?"Motif":"Purpose",required:true}]},
 };
}

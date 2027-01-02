"use client";
/**
 * Reports, Settings and Help of drawings 16 and 17, in the drawings' markup. Reports read each register through its connector (a register that is
 * not connected says so; it is never shown as zero). Settings shows the drawn sections with their controls disabled and says why: the values are
 * the hospital's own and are read and changed on the existing settings screens, so nothing here is a sample value.
 */
import Link from "next/link";
import {useCallback,useEffect,useState} from "react";
import {refusedMessage} from "../../../lib/clinical/server-message";
import {api as bloodApi} from "../../../lib/blood-bank/client";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {clientIntents,requestIntent} from "../../../lib/uuid";
import {Bell,Check,CheckCheck,CircleCheck,Lock,Settings,TriangleAlert,Undo2} from "lucide-react";
import {Dw16} from "../../drawn/Dw16";
import {Dw17} from "../../drawn/Dw17";
import {shellClass} from "../../drawn-work/DrawnWork";
import {localiseDeep,useCurrencyCode} from "../../../lib/facility-currency";
import {PrintRowsButton} from "../PrintRowsButton";
import css from "../support.module.css";
import {CONNECTORS} from "./connectors";
import {iconOf} from "./icons";
import {SPECS,useLang,useRegisterRows} from "./RegisterApp";
import {AREA_DW,REPORT_SCOPE,screenHref,type Area} from "./routes";
import {R} from "./text";
import {m37When,useM37Inbox} from "../../../lib/m37-client";
import type {RegScreen,RegSpec} from "./types";
import {SETTINGS_17,type DrawnSettingIO,type DrawnSettingView} from "./settings-17";
import type {Lang} from "../support-text";
import {RegisterReport,periodWords,rowInPeriod,useOfficePeriod,type RegisterSource} from "../../office-reports/OfficeReports";
import {OW} from "../../office-reports/words";
import {mayBeCut} from "../../../lib/office-reports/figures";
import {VehicleUse} from "../../office-reports/VehicleUse";
import type {Range} from "../../statistics/periods";
import {numberAnswers} from "../../settings/ModuleSettingsPanel";
import {ReceivingHospitals} from "../../referrals/ReceivingHospitals";

const cx=(...c:(string|false|null|undefined)[])=>c.filter(Boolean).join(" ");
const Wrap=({dw,children}:{dw:16|17;children:React.ReactNode})=>dw===16?<Dw16 className={shellClass}>{children}</Dw16>:<Dw17>{children}</Dw17>;
// The drawings set page headings at weight 700; the app's base h1 uses the lighter title weight.
const H1={fontWeight:700} as const;
const Head=({icon,title,sub}:{icon:string;title:string;sub:string})=>{const I=iconOf(icon);return <div className="cx-head"><div className="cx-title"><span className="cx-mark"><I aria-hidden="true"/></span><div><h1 style={H1}>{title}</h1><p>{sub}</p></div></div></div>;};
const screensOf=(spec:RegSpec,area:Area)=>REPORT_SCOPE[area].map(id=>spec.screens.find(s=>s.id===id)).filter((s):s is RegScreen=>!!s);

function ReportCard({spec,screen,lang,range,onRead}:{spec:RegSpec;screen:RegScreen;lang:Lang;range:Range|null;onRead:(x:RegisterSource)=>void}){
 const r=R[lang],conn=CONNECTORS[screen.id],{state}=useRegisterRows(conn);
 const cut=state.cut||mayBeCut(state.rows.length);
 const inside=state.rows.filter(x=>rowInPeriod(x.at,range));
 const counts=Object.keys(spec.states).map(k=>[spec.states[k].l[lang],inside.filter(x=>x.st===k).length] as [string,number]).filter(x=>x[1]);
 // The page adds the same rows up in its key figures and its table: every register is read once.
 useEffect(()=>{onRead({id:screen.id,name:screen.n[lang],phase:state.phase,rows:state.rows.map(x=>({state:spec.states[x.st]?.l[lang]??x.st,at:x.at})),cut:state.cut||undefined});},[state,lang]); // eslint-disable-line react-hooks/exhaustive-deps
 const max=Math.max(1,...counts.map(x=>x[1]));
 const cols=screen.f.slice(0,3);
 // The paper has the rows the card counts: those of the chosen period, which it names.
 const paper=()=>({title:(lang==="fr"?"Registre · ":"Register · ")+screen.n[lang],cols:[r.docNumber,...cols.map(f=>f.l[lang]),r.state],rows:inside.map(x=>[x.id,...cols.map(f=>x.v[f.k]??""),spec.states[x.st]?.l[lang]??x.st]),filters:[periodWords(range,lang)],warnings:[cut&&OW[lang].cutList]});
 return <div className="cx-card"><div className="ch"><h2>{screen.n[lang]}</h2>
  <PrintRowsButton lang={lang} className="button-secondary b" disabled={state.phase!=="ready"||!inside.length} make={paper}/></div>
  {state.phase==="loading"?<p className={css.state} role="status">{r.loading}</p>
   :state.phase==="ready"?(counts.length?<div className="bars">{counts.map(([k,v])=><div key={k}><span>{k}</span><i><em style={{width:100*v/max+"%"}}/></i><b>{v}</b></div>)}</div>:<div className="cx-empty"><CircleCheck aria-hidden="true"/><b>{range?OW[lang].nothing:r.noneYet}</b></div>)
   :<p className={cx(css.state,css.bad)} role="status"><TriangleAlert aria-hidden="true" size={14}/> {state.phase==="unconnected"?<><b>{r.notConnected}.</b> {conn?.reasonRead?conn.reasonRead[lang]:r.noList}</>:state.phase==="login"?r.login:state.phase==="denied"?r.denied:state.phase==="off"?r.off:r.unreadable}</p>}
  {state.phase==="ready"&&cut&&<p className="fnote">{OW[lang].cutList}</p>}</div>;
}

export function RegisterReports({area}:{area:Area}){
 const lang=useLang(),r=R[lang],dw=AREA_DW[area],spec=localiseDeep(SPECS[dw],useCurrencyCode()),screens=screensOf(spec,area);
 const period=useOfficePeriod("all"),[reads,setReads]=useState<Record<string,RegisterSource>>({});
 const onRead=useCallback((x:RegisterSource)=>setReads(o=>({...o,[x.id]:x})),[]);
 return <Wrap dw={dw}><div data-register-page="reports">
  <Head icon="chart-bar" title={r.reports} sub={r.reportsSub}/>
  <RegisterReport period={period} lang={lang} shared sources={screens.map(s=>reads[s.id]??{id:s.id,name:s.n[lang],phase:"loading",rows:[]})}>
   <div className="grid3">{screens.map(s=><ReportCard key={s.id} spec={spec} screen={s} lang={lang} range={period.range} onRead={onRead}/>)}</div>
  </RegisterReport>
  {area==="transport"&&<VehicleUse period={period} lang={lang}/>}
 </div></Wrap>;
}

export function RegisterHelp({area}:{area:Area}){
 const lang=useLang(),r=R[lang],dw=AREA_DW[area],spec=localiseDeep(SPECS[dw],useCurrencyCode());
 return <Wrap dw={dw}><div data-register-page="help">
  <Head icon="help-circle" title={r.help} sub={r.helpSub}/>
  <div className="cx-card"><div className="ch"><h2>{r.commonTasks}</h2></div>
   <dl className="cx-kv">{screensOf(spec,area).map(s=><div key={s.id} style={{display:"contents"}}><dt><Link href={screenHref(s.id)} className={css.lnk}>{s.n[lang]}</Link></dt><dd>{s.sub[lang]}</dd></div>)}</dl></div>
 </div></Wrap>;
}

export function RegisterSettings({area,workingSettings}:{area:Area;workingSettings?:string}){
 const lang=useLang(),r=R[lang],dw=AREA_DW[area],spec=localiseDeep(SPECS[dw],useCurrencyCode());
 const [sec,setSec]=useState(spec.settings[0]?.id??"");
 const current=spec.settings.find(s=>s.id===sec)??spec.settings[0];
 // Blood bank rows read and propose the real M15 settings (two-person: a change is a proposal another person approves below).
 const m15=useM15Settings(area==="blood");
 // Drawing 17: every drawn row is a setting of the service that owns it (settings-17.ts), changed as a two-person proposal.
 const s17=useDrawnSettings(dw===17?SETTINGS_17:null);
 const [d17,setD17]=useState<Record<string,number>>({});
 const [draft,setDraft]=useState<Record<string,string>>({});const [why,setWhy]=useState("");const [msg,setMsg]=useState("");const [busy,setBusy]=useState(false);
 if(!current)return null;
 const live=(k:string)=>{const key=M15_ROW_KEY[k];return key&&m15.data?m15.data.settings.find(x=>x.key===key):undefined;};
 const shown=(k:string)=>{const st=live(k);if(!st)return "";if(k in draft)return draft[k];return Array.isArray(st.value)?(st.value as {code:string}[]).map(c=>c.code).join(", "):String(st.value??"");};
 const v17=(k:string)=>s17.data[k]??undefined;
 const dirty17=Object.keys(d17).filter(k=>v17(k)&&d17[k]!==v17(k)!.value);
 const dirty=[...Object.keys(draft).filter(k=>live(k)&&draft[k]!==shown2(k)),...dirty17];
 function shown2(k:string){const st=live(k);if(!st)return "";return Array.isArray(st.value)?(st.value as {code:string}[]).map(c=>c.code).join(", "):String(st.value??"");}
 const connected=(area==="blood"&&!!m15.data)||(dw===17&&Object.values(s17.data).some(Boolean));
 const editable=connected&&(area==="blood"?!!m15.data?.canEdit:Object.values(s17.data).some(x=>x?.canEdit));
 /** Sends each changed setting as a proposal with one reason. It stops at the first refusal and reads the settings again, so what was accepted and what
  * was not is visible. */
 const send=async()=>{
  if(busy||!dirty.length)return;
  if(why.trim().length<3){setMsg(r.sayWhy);return;}
  setBusy(true);setMsg("");
  try{
   for(const k of dirty17){
    const io=SETTINGS_17[k],view=v17(k);if(!io||!view)continue;
    const res=await io.propose(d17[k],why.trim(),view);
    if(!res.ok){setMsg(refusedMessage(lang==="fr"?"Refusé : ":"Refused: ",res.error,lang));await s17.load();return;}
   }
   setD17({});
   for(const k of dirty){
    if(k in SETTINGS_17)continue;
    const st=live(k)!;const raw=draft[k].trim();
    let value:unknown;
    if(Array.isArray(st.value)){const old=st.value as {code:string;en:string;fr:string}[];
     value=raw.split(/[,\s]+/).filter(Boolean).map(c=>c.toUpperCase()).map(c=>old.find(o=>o.code===c)??{code:c,en:c,fr:c});}
    else value=Number(raw);
    const body={value,expectedVersion:st.version,reason:why.trim()};const route="setting/"+st.key;const intent=requestIntent("POST","M15/"+route,body);
    const res=await bloodApi<unknown>("POST",route,{body:{commandId:clientIntents.id(intent),...body}});clientIntents.settle(intent,res.status);
    if(!res.ok){setMsg(refusedMessage(lang==="fr"?"Refusé : ":"Refused: ",res.error,lang));await m15.load();return;}
   }
   setDraft({});setWhy("");setMsg(lang==="fr"?"Envoyé pour approbation.":"Sent for approval.");await m15.load();await s17.load();
  }finally{setBusy(false);}
 };
 return <Wrap dw={dw}><div className={css.reg} data-register-page="settings">
  <Head icon="settings" title={r.settings} sub={r.settingsSub}/>
  {!connected&&<p className={cx("note",css.notConnected)} role="status"><TriangleAlert aria-hidden="true" size={14}/> <b>{r.notConnected}.</b> {r.settingsOff} {workingSettings&&<Link className={css.lnk} href={workingSettings}><u>{r.settingsOpen}</u></Link>}</p>}
  {connected&&!editable&&<p className="note" role="status">{r.settingsRead}</p>}
  <div className="su">
   <nav className="su-nav" aria-label={r.sections}>{spec.settings.map(s=>{const I=iconOf(s.icon);return <button key={s.id} type="button" aria-current={s.id===current.id} onClick={()=>setSec(s.id)}><I aria-hidden="true"/><span>{s.name[lang]}</span></button>;})}</nav>
   <div className="su-body"><section className="cx-card su-panel"><header><h2>{current.name[lang]}</h2>{current.desc&&<p>{current.desc[lang]}</p>}</header>
    {[...current.rows,...(ADDED_ROWS[current.id]??[])].map(row=>{const st=live(row.k);const on=!!st&&editable;return <div key={row.k} className={cx("su-row",row.type==="chips"&&"wide_")}><div><b>{row.label[lang]}</b></div>
     {row.type==="lock"?<span className="su-lock"><Lock aria-hidden="true" size={14}/>{r.alwaysOn}</span>
      :row.type==="toggle"&&v17(row.k)?<label className="su-sw"><input type="checkbox" disabled={!v17(row.k)!.canEdit} aria-label={row.label[lang]} checked={(d17[row.k]??v17(row.k)!.value)===1} onChange={e=>setD17(d=>({...d,[row.k]:e.target.checked?1:0}))}/><span/></label>
      :row.type==="number"&&v17(row.k)?<div className="su-in"><input type="number" min={1} disabled={!v17(row.k)!.canEdit} aria-label={row.label[lang]} value={d17[row.k]??v17(row.k)!.value} onChange={e=>setD17(d=>({...d,[row.k]:Number(e.target.value)}))}/>{row.unit&&<b>{row.unit[lang]}</b>}</div>
      :row.type==="toggle"&&st?<label className="su-sw"><input type="checkbox" disabled={!on} aria-label={row.label[lang]} checked={shown(row.k)==="1"} onChange={e=>setDraft(d=>({...d,[row.k]:e.target.checked?"1":"0"}))}/><span/></label>
      :row.type==="toggle"?<label className="su-sw"><input type="checkbox" disabled aria-label={row.label[lang]}/><span/><em>{r.valueUnread}</em></label>
      :row.type==="chips"?(st?<div className="su-in"><input disabled={!on} aria-label={row.label[lang]} value={shown(row.k)} spellCheck={false} onChange={e=>setDraft(d=>({...d,[row.k]:e.target.value}))}/></div>:<div className="su-chips"><em>{r.valueUnread}</em></div>)
      :<div className="su-in"><input disabled={!on} aria-label={row.label[lang]} placeholder={st?undefined:r.valueUnread} value={st?shown(row.k):undefined} onChange={st?e=>setDraft(d=>({...d,[row.k]:e.target.value})):undefined} type={row.type==="number"?"number":"text"}/>{row.unit&&<b>{row.unit[lang]}</b>}</div>}</div>;})}
   </section>
   <div className="su-bar"><span>{dirty.length?(lang==="fr"?`${dirty.length} changement(s) non enregistré(s)`:`${dirty.length} unsaved change(s)`):(lang==="fr"?"Aucun changement":"No unsaved change")}</span>
    <input disabled={!editable} placeholder={r.reasonChange} aria-label={r.reasonShort} value={why} onChange={e=>setWhy(e.target.value)}/>
    <button type="button" className="button-secondary b" disabled={!editable||!dirty.length} onClick={()=>{setDraft({});setD17({});setWhy("");setMsg("");}}><Undo2 aria-hidden="true"/>{r.discard}</button>
    <button type="button" className="button-primary b" disabled={!editable||!dirty.length||busy} onClick={()=>void send()}><Check aria-hidden="true"/>{r.sendApproval}</button></div>
   {msg&&<p className="note" role="status">{msg}</p>}
   {area==="referrals"&&editable&&<ReceivingHospitals lang={lang}/>}
   {area==="blood"&&<p className="note" data-blood-all-settings=""><Link className={css.lnk} href={BLOOD_SETTINGS_PANEL}><u>{lang==="fr"?"Tous les paramètres de la banque de sang (donneurs, conservation, produits, échantillons, réactions)":"All settings of the blood bank (donors, shelf life, products, samples, reactions)"}</u></Link></p>}
   {area==="blood"&&<BloodSettingProposals lang={lang} m15={m15}/>}
   {dw===17&&connected&&<DrawnSettingProposals lang={lang} data={s17.data} load={s17.load} labelOf={k=>spec.settings.flatMap(x=>[...x.rows,...(ADDED_ROWS[x.id]??[])]).find(x=>x.k===k)?.label[lang]??k}/>}</div>
  </div>
 </div></Wrap>;
}
function useDrawnSettings(ios:Record<string,DrawnSettingIO>|null){
 const [data,setData]=useState<Record<string,DrawnSettingView|null>>({});
 const load=useCallback(async()=>{if(!ios)return;const e=await Promise.all(Object.entries(ios).map(async([k,io])=>[k,await io.read()] as const));setData(Object.fromEntries(e));},[ios]);
 useEffect(()=>{void load();},[load]);
 return {data,load};
}
/** Changes of the drawing 17 settings waiting for a second person; the proposer is refused by each service and its database. */
function DrawnSettingProposals({lang,data,load,labelOf}:{lang:Lang;data:Record<string,DrawnSettingView|null>;load:()=>Promise<void>;labelOf:(k:string)=>string}){
 const w=PW[lang==="fr"?"fr":"en"];
 const [note,setNote]=useState<Record<string,string>>({});const [msg,setMsg]=useState("");const [busy,setBusy]=useState(false);
 const rows=Object.entries(data).flatMap(([k,v])=>(v?.proposals??[]).map(p=>({k,p,canEdit:!!v?.canEdit})));
 const shown=(k:string,n:number|null)=>n==null?"—":SETTINGS_TOGGLE.has(k)?(n===1?(lang==="fr"?"Oui":"Yes"):(lang==="fr"?"Non":"No")):String(n);
 const decide=async(k:string,id:string,approve:boolean)=>{
  if(busy)return;const n=(note[id]??"").trim();
  if(!approve&&n.length<3){setMsg(w.note);return;}
  setBusy(true);setMsg("");
  try{const r=await SETTINGS_17[k].decide(id,approve,approve?null:n);setMsg(r.ok?w.saved:refusedMessage(w.refused,r.error,lang));await load();}finally{setBusy(false);}
 };
 return <section className="cx-card su-panel" aria-labelledby="reg-proposals"><header><h2 id="reg-proposals">{w.title}</h2></header>
  {msg&&<p role="status" className="note">{msg}</p>}
  {!rows.length?<p className="note">{w.none}</p>
   :<div className="list-rows-wrap"><table className="list-rows"><thead><tr><th>{w.setting}</th><th>{w.value}</th><th>{w.reason}</th><th>{w.by}</th><th>{w.state}</th><th><span className="visually-hidden">Actions</span></th></tr></thead><tbody>
    {rows.map(({k,p,canEdit})=><tr key={p.proposalId}><td>{labelOf(k)}</td><td className="tabular">{shown(k,p.value)}</td><td>{p.reason??"—"}</td>
     <td className="tabular">{p.proposedBy.slice(0,8).toUpperCase()}</td><td>{w.states[p.status]??p.status}</td>
     <td>{p.status==="PROPOSED"&&canEdit&&<div className="cx-row">
      <input aria-label={w.note} placeholder={w.note} value={note[p.proposalId]??""} onChange={e=>setNote(x=>({...x,[p.proposalId]:e.target.value}))}/>
      <button type="button" className="button-primary b" disabled={busy} onClick={()=>void decide(k,p.proposalId,true)}><CircleCheck aria-hidden="true"/><span>{w.approve}</span></button>
      <button type="button" className="button-secondary b" disabled={busy} onClick={()=>void decide(k,p.proposalId,false)}><TriangleAlert aria-hidden="true"/><span>{w.reject}</span></button></div>}</td></tr>)}
   </tbody></table></div>}
 </section>;
}
const SETTINGS_TOGGLE=new Set(["two","chk","cons","esc"]);
/** Hospital choices the drawings do not show, added under their drawn section so an administrator finds the switch (owner, 22 December 2026). Off by default. */
const ADDED_ROWS:Record<string,RegSpec["settings"][number]["rows"]>={
 bb:[{k:"consent",type:"toggle",label:{en:"Blood is requested only with the patient’s recorded consent",fr:"Demande de sang seulement avec le consentement enregistré du patient"}},
  {k:"alone",type:"toggle",label:{en:"One person may record and validate a blood group or cross-match (another person confirms it afterwards)",fr:"Une seule personne peut saisir et valider un groupage ou une épreuve de compatibilité (une autre personne confirme après)"}}],
 mv:[{k:"cons",type:"toggle",label:{en:"A referral needs the patient’s recorded consent",fr:"Une orientation exige le consentement enregistré du patient"}},
  {k:"esc",type:"toggle",label:{en:"A second person resolves an escalated delay",fr:"Une seconde personne résout un retard escaladé"}}]};
/** The blood bank's part of the control panel, where every one of its settings stands. */
const BLOOD_SETTINGS_PANEL=screenPath("M29-S01")+"?view=settings&section=clinical&area=blood-bank";
/** Drawn row → M15 setting key (registers/facility-settings.d/blood-bank-rules.json). */
const M15_ROW_KEY:Record<string,string>={warn:"blood_expiry_warning_days",res:"blood_reservation_hold_hours",tests:"blood_screening_tests_required",consent:"blood_request_consent_required",alone:"blood_lab_one_person_allowed"};
type M15View={settings:SettingRow[];proposals:SettingProposal[];canEdit:boolean};
function useM15Settings(on:boolean){
 const [data,setData]=useState<M15View|null|undefined>(undefined);
 const load=useCallback(async()=>{if(!on)return;const res=await bloodApi<{settings:SettingRow[];proposals?:SettingProposal[];canEdit:boolean}>("GET","facility-settings");
  setData(res.ok?{settings:res.data.settings??[],proposals:res.data.proposals??[],canEdit:!!res.data.canEdit}:null);},[on]);
 useEffect(()=>{void load();},[load]);
 return {data,load};
}

/**
 * Blood bank settings waiting for a second person (M15 is two-person, V656): GET M15/facility-settings lists the proposals; a holder of the
 * edit permission other than the proposer approves or rejects (POST .../proposals/{id}/decision). One command id per decision intent, so a
 * retry after a lost answer replays the first decision. The service refuses the proposer (second_person_required) and a stale base version.
 */
type SettingRow={key:string;labelEn:string;labelFr:string;type?:string;min?:number;max?:number;value:unknown;version:number};
type SettingProposal={proposalId:string;key:string;value:unknown;reason:string|null;proposedBy:string;proposedAt:string;status:string;decisionNote?:string|null};
const PW={en:{title:"Waiting for approval",none:"No change is waiting for approval.",unread:"The proposals could not be read.",setting:"Setting",value:"New value",reason:"Reason",by:"Proposed by",state:"State",
 approve:"Approve",reject:"Reject",note:"Reason for rejecting (at least 3 characters)",saved:"Decision recorded.",refused:"Refused: ",retry:"Try again",
 states:{PROPOSED:"Waiting for approval",APPROVED:"Approved",REJECTED:"Rejected"} as Record<string,string>},
 fr:{title:"En attente d’approbation",none:"Aucun changement n’attend d’approbation.",unread:"Les propositions n’ont pas pu être lues.",setting:"Paramètre",value:"Nouvelle valeur",reason:"Motif",by:"Proposé par",state:"État",
 approve:"Approuver",reject:"Rejeter",note:"Motif du rejet (3 caractères au moins)",saved:"Décision enregistrée.",refused:"Refusé : ",retry:"Réessayer",
 states:{PROPOSED:"En attente d’approbation",APPROVED:"Approuvé",REJECTED:"Rejeté"} as Record<string,string>}};
function BloodSettingProposals({lang,m15}:{lang:Lang;m15:ReturnType<typeof useM15Settings>}){
 const w=PW[lang==="fr"?"fr":"en"];
 const {data,load}=m15;
 const [note,setNote]=useState<Record<string,string>>({});const [msg,setMsg]=useState("");const [busy,setBusy]=useState(false);
 const label=(k:string)=>{const s=data?.settings.find(x=>x.key===k);return s?(lang==="fr"?s.labelFr:s.labelEn):k;};
 // A proposed number that means yes or no is shown by its word.
 const said=(p:SettingProposal)=>numberAnswers(data?.settings.find(x=>x.key===p.key)??{},lang).find(o=>o.value===String(p.value))?.label;
 const decide=async(p:SettingProposal,approve:boolean)=>{
  if(busy)return;const n=(note[p.proposalId]??"").trim();
  if(!approve&&n.length<3){setMsg(w.note);return;}
  setBusy(true);setMsg("");
  const body={approve,note:approve?null:n};const route="setting-decision/"+p.proposalId;const intent=requestIntent("POST","M15/"+route,body);
  try{const r=await bloodApi<unknown>("POST",route,{body:{commandId:clientIntents.id(intent),...body}});clientIntents.settle(intent,r.status);
   setMsg(r.ok?w.saved:refusedMessage(w.refused,r.error,lang));await load();}finally{setBusy(false);}
 };
 return <section className="cx-card su-panel" aria-labelledby="bb-proposals"><header><h2 id="bb-proposals">{w.title}</h2></header>
  {msg&&<p role="status" className="note">{msg}</p>}
  {data===undefined?<p className="note">…</p>:data===null?<p className="note" role="alert">{w.unread} <button type="button" className="button-secondary b" onClick={()=>void load()}>{w.retry}</button></p>
   :!data.proposals.length?<p className="note">{w.none}</p>
   :<div className="list-rows-wrap"><table className="list-rows"><thead><tr><th>{w.setting}</th><th>{w.value}</th><th>{w.reason}</th><th>{w.by}</th><th>{w.state}</th><th><span className="visually-hidden">Actions</span></th></tr></thead><tbody>
    {data.proposals.map(p=><tr key={p.proposalId}><td>{label(p.key)}</td><td className="tabular">{said(p)??(typeof p.value==="object"?JSON.stringify(p.value):String(p.value))}</td><td>{p.reason??"—"}</td>
     <td className="tabular">{p.proposedBy.slice(0,8).toUpperCase()}</td><td>{w.states[p.status]??p.status}</td>
     <td>{p.status==="PROPOSED"&&data.canEdit&&<div className="cx-row">
      <input aria-label={w.note} placeholder={w.note} value={note[p.proposalId]??""} onChange={e=>setNote(x=>({...x,[p.proposalId]:e.target.value}))}/>
      <button type="button" className="button-primary b" disabled={busy} onClick={()=>void decide(p,true)}><CircleCheck aria-hidden="true"/><span>{w.approve}</span></button>
      <button type="button" className="button-secondary b" disabled={busy} onClick={()=>void decide(p,false)}><TriangleAlert aria-hidden="true"/><span>{w.reject}</span></button></div>}</td></tr>)}
   </tbody></table></div>}
 </section>;
}

/** Notifications of drawing 17: the drawn table (When · Message · Priority) with Settings and Mark all read, read from the person's own M37 inbox. */
export function RegisterNotifications({area,workingSettings}:{area:Area;workingSettings?:string}){
 const lang=useLang(),r=R[lang],dw=AREA_DW[area];
 const inbox=useM37Inbox();
 const fr=lang==="fr";
 const [problem,setProblem]=useState("");
 const unread=inbox.items.some(x=>!x.read);
 const off=inbox.phase==="denied"?r.denied:r.unreadable;
 return <Wrap dw={dw}><div data-register-page="notifications">
  <div className="cx-head"><div className="cx-title"><span className="cx-mark"><Bell aria-hidden="true"/></span><div><h1 style={H1}>{r.notifications}</h1><p>{r.notificationsSub}</p></div></div>
   <div className="cx-acts">{workingSettings?<Link className="button-secondary b" href={workingSettings}><Settings aria-hidden="true"/><span>{r.settings}</span></Link>:<button type="button" className="button-secondary b" disabled><Settings aria-hidden="true"/><span>{r.settings}</span></button>}
    <button type="button" className="button-secondary b" disabled={inbox.phase!=="ready"||!unread} onClick={()=>{setProblem("");void inbox.markAll().then(bad=>{if(bad)setProblem(fr?"Certaines notifications n’ont pas pu être marquées comme lues.":"Some notifications could not be marked read.");});}}><CheckCheck aria-hidden="true"/><span>{r.markAllRead}</span></button></div></div>
  {(inbox.phase==="failed"||inbox.phase==="denied")&&<p className={cx("note",css.notConnected)} role="alert"><TriangleAlert aria-hidden="true" size={14}/> {off}</p>}
  {problem&&<p className={cx("note",css.notConnected)} role="alert"><TriangleAlert aria-hidden="true" size={14}/> {problem}</p>}
  <div className="cx-card"><table className="list-rows"><thead><tr><th scope="col">{r.notifWhen}</th><th scope="col">{r.notifMessage}</th><th scope="col">{r.notifPriority}</th></tr></thead>
   <tbody>{inbox.phase==="ready"&&inbox.items.length?inbox.items.map(n=><tr key={n.id}>
    <td data-l={r.notifWhen}>{m37When(n.at)}</td>
    <td data-l={r.notifMessage}>{n.read?n.title:<b>{n.title}</b>}{!n.read&&<> <button type="button" className="button-secondary b" onClick={()=>{setProblem("");void inbox.markRead([n.id]).then(bad=>{if(bad)setProblem(fr?"Cette notification n’a pas pu être marquée comme lue.":"This notification could not be marked read.");});}}>{fr?"Marquer lu":"Mark read"}</button></>}</td>
    <td data-l={r.notifPriority}><span className={cx("pill",n.urgent?"urg":n.read?"rou":"warn")}>{n.urgent?"Urgent":n.read?(fr?"Lu":"Read"):(fr?"Nouveau":"New")}</span></td></tr>)
    :<tr><td colSpan={3}><div className="cx-empty" role="status"><CircleCheck aria-hidden="true"/><b>{inbox.phase==="loading"?r.loading:inbox.phase==="ready"?r.noNotice:off}</b></div></td></tr>}</tbody></table></div>
 </div></Wrap>;
}

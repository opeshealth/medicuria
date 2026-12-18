"use client";
/** The drawn screens of the patient portal that no service feeds yet, or that only summarise the others: My care, Family access, Reports, Notifications and Help. */
import {Bars,Btn,Card,Empty,Head,Ico,Kv,ListCard,NotConnected,Pill} from "./portal-kit";
import {StateView,useLoad,type Ctx} from "./portal-core";
import {MENU_ICON,PATIENT_MENU,PROXY_MENU,screenName,screenSub,type Screen} from "./portal-text";
import {humanize,statusWord} from "../../lib/patient-portal/words";
import {portalTime} from "../../lib/patient-portal/portal-time.mjs";

const listWords=(x:Ctx["x"])=>({all:x.all,search:x.search,sort:x.sort,asListed:x.asListed,byName:x.byName,nothing:x.nothing,export:x.export,printList:x.printList});

/** My care: What · When · Action needed · State. The portal service gives no care plan or to-do list yet, so the table is drawn empty and says why. */
export function SCareScreen({c}:{c:Ctx}){
 const {x,lang}=c;
 return <>
  <Head icon="home" title={screenName("care",lang)} sub={screenSub("care",lang)} actions={<Btn icon="check" label={x.markSeen} disabled why={x.careNo}/>}/>
  <NotConnected title={x.notConnected}>{x.careNo}</NotConnected>
  <ListCard<{id:string}> rows={[]} rowKey={r=>r.id} text={r=>r.id} tableLabel={screenName("care",lang)} exportName="care" t={listWords(x)} plain={r=>[r.id]} onPrint={()=>undefined}
   columns={[{label:x.what,render:r=>r.id},{label:x.when,render:()=>""},{label:x.actionNeeded,render:()=>""},{label:x.state,render:()=>""}]}/>
 </>;
}

/** Family access: Person · Relationship · Evidence · State. A patient cannot list or add a proxy through the portal; the people they act for are real and listed. */
export function SFamilyScreen({c,proxies,onAct}:{c:Ctx;proxies:{id:string;name:string;relationship:string}[];onAct:(id:string)=>void}){
 const {x,lang}=c;
 return <>
  <Head icon="users" title={screenName("family",lang)} sub={screenSub("family",lang)} actions={<Btn primary icon="plus" label={x.addProxy} disabled why={x.familyNo}/>}/>
  <NotConnected title={x.notConnected}>{x.familyNo}</NotConnected>
  <ListCard<{id:string}> rows={[]} rowKey={r=>r.id} text={r=>r.id} tableLabel={screenName("family",lang)} exportName="family-access" t={listWords(x)} plain={r=>[r.id]} onPrint={()=>undefined}
   columns={[{label:x.person,render:r=>r.id},{label:x.relationship,render:()=>""},{label:x.evidence,render:()=>""},{label:x.state,render:()=>""}]}/>
  {proxies.length>0&&<Card title={x.actingFor}>
   <div className="cx-tb"><table className="list-rows" aria-label={x.actingFor}>
    <thead><tr><th scope="col">{x.person}</th><th scope="col">{x.relationship}</th><th scope="col"><span className="visually-hidden">{x.actFor}</span></th></tr></thead>
    <tbody>{proxies.map(p=><tr key={p.id}><td data-l={x.person}><div><b>{p.name}</b></div></td><td data-l={x.relationship}><div>{p.relationship||"—"}</div></td>
     <td><div><Btn icon="users" label={x.actFor} disabled={c.busy} onClick={()=>onAct(p.id)}/></div></td></tr>)}</tbody></table></div></Card>}
 </>;
}

type Reg={screen:Screen;counts:[string,number][];rows:string[][];phase:import("./portal-core").Phase;code:string;reload:()=>void};
const tally=(states:string[])=>{const m=new Map<string,number>();for(const s of states)m.set(s,(m.get(s)||0)+1);return [...m.entries()] as [string,number][];};
/** Reports: each register by state, with a printed copy. The counts are of what the portal returned; nothing is estimated. */
export function SReportsScreen({c}:{c:Ctx}){
 const {t,x,lang}=c;
 const rec=useLoad<{items:{releaseId:string;title?:string;category?:string;releasedAt:string}[]}>("record",c.subject);
 const ap=useLoad<{id:string;serviceCode:string;status:string;startsAt:string|null;windowStart?:string|null}[]>("appointments",c.subject);
 const th=useLoad<{id:string;subjectLine:string;status:string}[]>("threads",c.subject);
 const bl=useLoad<{invoices?:{ref:string;description?:string;status?:string}[]}>("bills",c.subject);
 const cl=useLoad<{id:string;targetRef:string;statementText?:string|null;status:string}[]>("corrections",c.subject);
 const menu=c.role==="proxy"?PROXY_MENU:PATIENT_MENU;
 const reg=(r:Reg):Reg=>r;
 const regs:Reg[]=[
  reg({screen:"S02",counts:rec.data?[[x.active,rec.data.items.length]]:[],rows:(rec.data?.items??[]).map(i=>[i.title||humanize(i.category||""),x.active]),phase:rec.phase,code:rec.code,reload:()=>void rec.reload()}),
  reg({screen:"S03",counts:tally((ap.data??[]).filter(a=>a.status==="REQUESTED"||a.status==="DECLINED").map(a=>statusWord(a.status,lang))),rows:(ap.data??[]).filter(a=>a.status==="REQUESTED"||a.status==="DECLINED").map(a=>[humanize(a.serviceCode),statusWord(a.status,lang)]),phase:ap.phase,code:ap.code,reload:()=>void ap.reload()}),
  reg({screen:"S04",counts:tally((ap.data??[]).map(a=>statusWord(a.status,lang))),rows:(ap.data??[]).map(a=>[humanize(a.serviceCode)+" · "+portalTime(a.startsAt??a.windowStart,lang,c.zone),statusWord(a.status,lang)]),phase:ap.phase,code:ap.code,reload:()=>void ap.reload()}),
  reg({screen:"S05",counts:tally((th.data??[]).map(a=>statusWord(a.status,lang))),rows:(th.data??[]).map(a=>[a.subjectLine,statusWord(a.status,lang)]),phase:th.phase,code:th.code,reload:()=>void th.reload()}),
  reg({screen:"S08",counts:tally((bl.data?.invoices??[]).map(i=>i.status?statusWord(i.status,lang):"—")),rows:(bl.data?.invoices??[]).map(i=>[i.description||i.ref,i.status?statusWord(i.status,lang):"—"]),phase:bl.phase,code:bl.code,reload:()=>void bl.reload()}),
  reg({screen:"S09",counts:tally((cl.data??[]).map(a=>statusWord(a.status,lang))),rows:(cl.data??[]).map(a=>[a.statementText||a.targetRef,statusWord(a.status,lang)]),phase:cl.phase,code:cl.code,reload:()=>void cl.reload()}),
 ].filter(r=>menu.includes(r.screen));
 return <>
  <Head icon="chart-bar" title={screenName("reports",lang)} sub={screenSub("reports",lang)}/>
  <div className="grid3">
   {menu.includes("care")&&<Card title={screenName("care",lang)}><NotConnected title={x.notConnected}>{x.careNo}</NotConnected></Card>}
   {regs.map(r=><Card key={r.screen} title={screenName(r.screen,lang)} extra={<Btn icon="printer" label={x.register} disabled={!r.rows.length}
    onClick={()=>c.print({title:x.register+" — "+screenName(r.screen,lang),table:{columns:[x.item,x.state],rows:r.rows}})}/>}>
    <StateView phase={r.phase} code={r.code} t={t} onRetry={r.reload}/>
    {r.phase==="ready"&&<Bars rows={r.counts} empty={x.reportsNo}/>}
   </Card>)}
   {menu.includes("family")&&<Card title={screenName("family",lang)}><NotConnected title={x.notConnected}>{x.familyNo}</NotConnected></Card>}
  </div>
 </>;
}

/** Notifications: When · Message · Priority. The portal service returns none yet. */
export function SNoticesScreen({c}:{c:Ctx}){
 const {x,lang}=c;
 return <>
  <Head icon="bell" title={screenName("notices",lang)} sub={screenSub("notices",lang)} actions={<><Btn icon="settings" label={x.noticeSettings} disabled why={x.noticesNo}/><Btn icon="check" label={x.markAllRead} disabled why={x.noticesNo}/></>}/>
  <NotConnected title={x.notConnected}>{x.noticesNo}</NotConnected>
  <div className="cx-card"><Empty icon="bell">{x.nothing}</Empty></div>
  <div className="visually-hidden"><Pill tone="rou">{x.priority}</Pill></div>
 </>;
}

/** Help: the common tasks, one line for each screen of the menu. */
export function SHelpScreen({c}:{c:Ctx}){
 const {x,lang}=c;
 const menu=c.role==="proxy"?PROXY_MENU:PATIENT_MENU;
 return <>
  <Head icon="help-circle" title={screenName("help",lang)} sub={screenSub("help",lang)}/>
  <Card title={x.commonTasks}><Kv rows={menu.filter(s=>s!=="help").map(s=>[<><Ico name={MENU_ICON[s]}/> {screenName(s,lang)}</>,screenSub(s,lang)])}/></Card>
 </>;
}

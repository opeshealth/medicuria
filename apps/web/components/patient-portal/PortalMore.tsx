"use client";
/** The drawn screens of the patient portal that no service feeds yet, or that only summarise the others: My care, Family access, Reports, Notifications and Help. */
import {DateInput} from "../ui/DateInput";
import {useState} from "react";
import {Users} from "lucide-react";
import {Bars,Btn,Card,DrawnForm,Empty,FormField,Head,Ico,Kv,ListCard,Pill} from "./portal-kit";
import {InFrontDialog} from "../dashboards/kit";
import {Dw20} from "../drawn/Dw20";
import {toCode} from "../../lib/patient-portal/words";
import {StateView,useLoad,type Ctx} from "./portal-core";
import {MENU_ICON,PATIENT_MENU,PROXY_MENU,screenName,screenSub,type Screen} from "./portal-text";
import {humanize,statusWord} from "../../lib/patient-portal/words";
import {portalTime} from "../../lib/patient-portal/portal-time.mjs";

const listWords=(x:Ctx["x"])=>({all:x.all,search:x.search,sort:x.sort,asListed:x.asListed,byName:x.byName,nothing:x.nothing,export:x.export,printList:x.printList});

/** Words for the codes the care and notification views return; anything else is shown humanized. */
const CODE_WORDS:Record<string,[string,string]>={
 AWAIT_CONFIRMATION:["Wait for the hospital to confirm","Attendre la confirmation de l'hôpital"],
 CHECK_IN:["Check in now","Enregistrez votre arrivée maintenant"],ATTEND:["Come at the time shown","Venez à l'heure indiquée"],
 READ_REPLY:["Read the reply","Lire la réponse"],AWAIT_REVIEW:["Wait for the review","Attendre l'examen"],
 NEW_REPLY:["New reply from the care team","Nouvelle réponse de l'équipe de soins"],
 APPOINTMENT_CONFIRMED:["Appointment confirmed","Rendez-vous confirmé"],APPOINTMENT_DECLINED:["Appointment declined","Rendez-vous refusé"],
 APPOINTMENT_CANCELLED:["Appointment cancelled by the hospital","Rendez-vous annulé par l'hôpital"],
 RESULT_RELEASED:["New item in your record","Nouvel élément dans votre dossier"],
 CORRECTION_ACCEPTED:["Correction accepted","Correction acceptée"],CORRECTION_DECLINED:["Correction declined","Correction refusée"],
 ROUTINE:["Routine","Routine"],URGENT:["Urgent","Urgent"],UNREAD:["Unread","Non lu"],EXPIRED:["Expired","Expiré"]
};
const word=(v:unknown,lang:string)=>{const k=CODE_WORDS[String(v??"")];return k?k[lang==="fr"?1:0]:humanize(v);};
const st=(v:unknown,lang:"en"|"fr")=>CODE_WORDS[String(v??"")]?word(v,lang):statusWord(v,lang);
/** Where each line of My care is answered: the very appointment or conversation opens. */
const CARE_PAGE:Record<string,"S04"|"S05">={APPOINTMENT:"S04",MESSAGE:"S05"};
type CareRow={id:string;kind:string;text:string;action:string;state:string;at:string|null};
type FamilyRow={id:string;version:number;relationship:string;scopes:string[];evidenceOnFile:boolean;state:string;expiresAt:string};
type ProxyAsk={id:string;personName:string;relationship:string;scopes:string[];until:string;state:string;version:number};
/** Drawing 20 "May see" choices, mapped to the portal's access scopes. */
const MAY_SEE:[string,string,string[]][]=[["Appointments only","Rendez-vous",["MANAGE_APPOINTMENTS"]],
 ["Appointments and bills","Rendez-vous et factures",["MANAGE_APPOINTMENTS","VIEW_BILLING"]],
 ["Full released record","Dossier publié",["MANAGE_APPOINTMENTS","VIEW_BILLING","VIEW_RECORD"]]];
/** Add a proxy (drawing 20): Person · Relationship · Evidence · May see · Until. The hospital checks the evidence and decides. */
function ProxyAskDialog({c,open,onClose,onSent}:{c:Ctx;open:boolean;onClose:()=>void;onSent:()=>void}){
 const {x,lang}=c;const fr=lang==="fr";
 const [f,setF]=useState({person:"",rel:"",evidence:"",see:"0",until:""});const [err,setErr]=useState("");
 const set=(k:keyof typeof f)=>(v:string)=>setF(y=>({...y,[k]:v}));
 return <InFrontDialog open={open} onClose={onClose} lang={lang} busy={c.busy} dirty={Object.values(f).some(v=>v&&v!=="0")} icon={Users} initialFocus="close" title={x.addProxy}>
  <Dw20><DrawnForm okLabel={x.save} okIcon="send" busy={c.busy} disabled={c.offline} intro={fr?"L'hôpital vérifie le justificatif avant tout accès.":"The hospital checks the evidence before any access is given."} onSubmit={async()=>{
   const rel=toCode(f.rel);
   if(f.person.trim().length<2||!/^[A-Z][A-Z0-9_]{1,63}$/.test(rel)||f.evidence.trim().length<3||!/^\d{4}-\d{2}-\d{2}$/.test(f.until)){
    setErr(fr?"Remplissez tous les champs.":"Fill in every field.");return;}
   setErr("");
   if(await c.act("family/requests",{personName:f.person.trim(),relationshipCode:rel,evidenceText:f.evidence.trim(),scopes:MAY_SEE[+f.see][2],until:f.until})){
    setF({person:"",rel:"",evidence:"",see:"0",until:""});onSent();}}}>
   <FormField label={x.person} required><input required maxLength={160} autoComplete="off" value={f.person} onChange={e=>set("person")(e.target.value)}/></FormField>
   <FormField label={x.relationship} required><input required maxLength={60} autoComplete="off" value={f.rel} onChange={e=>set("rel")(e.target.value)}/></FormField>
   <FormField label={x.evidence} required><input required maxLength={160} autoComplete="off" value={f.evidence} onChange={e=>set("evidence")(e.target.value)}/></FormField>
   <FormField label={fr?"Peut voir":"May see"} required><select value={f.see} onChange={e=>set("see")(e.target.value)}>{MAY_SEE.map((m,i)=><option key={i} value={String(i)}>{fr?m[1]:m[0]}</option>)}</select></FormField>
   <FormField label={fr?"Jusqu’au":"Until"} required error={err||undefined}><DateInput type="date" required value={f.until} onChange={e=>set("until")(e.target.value)}/></FormField>
  </DrawnForm></Dw20>
 </InFrontDialog>;
}
/** A reason the service accepts. Until one is written the button waits, instead of a press that does nothing. */
const REASON=/^[A-Z][A-Z0-9_]{1,63}$/;
type NoticeRow={id:string;kind:string;text:string;priority:string;at:string};

/** My care: What · When · Action needed · State, from the patient's open appointments, unread replies and open corrections. */
export function SCareScreen({c}:{c:Ctx}){
 const {t,x,lang}=c;
 const r=useLoad<CareRow[]>("care",c.subject);
 const rows=r.data??[];
 const plain=(w:CareRow)=>[humanize(w.text),portalTime(w.at,lang,c.zone),word(w.action,lang),st(w.state,lang)];
 return <>
  <Head icon="home" title={screenName("care",lang)} sub={screenSub("care",lang)} actions={<Btn icon="check" label={x.markSeen} disabled={c.busy||c.offline||rows.length===0} onClick={async()=>{
   // Drawing 20 "Mark as seen": appointments and corrections are marked seen; an unread reply is marked read on its thread.
   for(const w of rows){
    const ok=w.kind==="MESSAGE"?await c.act("threads/"+w.id+"/read",{},{subject:c.subject||undefined})
     :await c.act("care/seen",{subject:c.subject||null,kind:w.kind,itemId:w.id});
    if(!ok)break;}
   void r.reload(true);}}/>}/>
  <StateView phase={r.phase} code={r.code} t={t} onRetry={()=>void r.reload()}/>
  <ListCard<CareRow> rows={rows} rowKey={w=>w.kind+w.id} text={w=>plain(w).join(" ")} tableLabel={screenName("care",lang)} exportName="care" t={listWords(x)} plain={plain}
   onPrint={()=>c.print({title:screenName("care",lang),table:{columns:[x.what,x.when,x.actionNeeded,x.state],rows:rows.map(plain)}})}
   columns={[{label:x.what,render:w=><b>{humanize(w.text)}</b>},{label:x.when,render:w=>portalTime(w.at,lang,c.zone)},{label:x.actionNeeded,render:w=>word(w.action,lang)},
    {label:x.state,render:w=><Pill tone={w.action==="CHECK_IN"?"warn":"rou"}>{st(w.state,lang)}</Pill>},
    {label:"",render:w=>CARE_PAGE[w.kind]?<Btn icon="eye" label={x.open} onClick={()=>c.go(CARE_PAGE[w.kind],w.id)}/>:null}]}/>
 </>;
}

/** Family access: Person · Relationship · Evidence · State. The patient sees who may act for them; adding one stays at the desk. */
export function SFamilyScreen({c,proxies,onAct}:{c:Ctx;proxies:{id:string;name:string;relationship:string}[];onAct:(id:string)=>void}){
 const {t,x,lang}=c;
 const own=c.role!=="proxy"&&!c.subject;
 const r=useLoad<FamilyRow[]>("family","",{},own);
 const rq=useLoad<ProxyAsk[]>("family/requests","",{},own);
 const [adding,setAdding]=useState(false);
 const [removing,setRemoving]=useState<FamilyRow|null>(null);const [why,setWhy]=useState("");
 const rows=r.data??[];
 const asks=rq.data??[];
 const plain=(g:FamilyRow)=>[humanize(g.relationship),g.scopes.map(humanize).join(", "),g.evidenceOnFile?x.onFile:x.notChecked,st(g.state,lang)];
 return <>
  <Head icon="users" title={screenName("family",lang)} sub={screenSub("family",lang)} actions={own?<Btn primary icon="plus" label={x.addProxy} disabled={c.busy||c.offline} onClick={()=>setAdding(true)}/>:undefined}/>
  {own&&<StateView phase={r.phase} code={r.code} t={t} onRetry={()=>void r.reload()}/>}
  {own&&<ListCard<FamilyRow> rows={rows} rowKey={g=>g.id} text={g=>plain(g).join(" ")} tableLabel={screenName("family",lang)} exportName="family-access" t={listWords(x)} plain={plain}
   onPrint={()=>c.print({title:screenName("family",lang),table:{columns:[x.person,x.relationship,x.evidence,x.state],rows:rows.map(plain)}})}
   columns={[{label:x.person,render:g=><b>{humanize(g.relationship)}</b>},{label:x.relationship,render:g=>g.scopes.map(humanize).join(", ")},
    {label:x.evidence,render:g=>g.evidenceOnFile?x.onFile:x.notChecked},
    {label:x.state,render:g=><Pill tone={g.state==="ACTIVE"?"ok":g.state==="REVOKED"||g.state==="EXPIRED"?"urg":"warn"}>{st(g.state,lang)}</Pill>},
    {label:"",render:g=>g.state==="ACTIVE"?<Btn icon="x" label={lang==="fr"?"Retirer":"Remove access"} disabled={c.busy||c.offline} onClick={()=>setRemoving(g)}/>:null}]}/>}
  {own&&<InFrontDialog open={!!removing} onClose={()=>{setRemoving(null);setWhy("");}} lang={lang} busy={c.busy} dirty={!!why} icon={Users} initialFocus="close" title={lang==="fr"?"Retirer l’accès":"Remove access"}>
   <Dw20><DrawnForm okLabel={lang==="fr"?"Retirer":"Remove access"} okIcon="x" busy={c.busy} disabled={c.offline||!REASON.test(toCode(why))} intro={lang==="fr"?"L’accès prend fin immédiatement.":"Access ends at once."} onSubmit={async()=>{
    const code=toCode(why);if(!REASON.test(code))return;
    if(removing&&await c.act("family/"+removing.id+"/remove",{expectedVersion:removing.version,reason:code})){setRemoving(null);setWhy("");void r.reload(true);}}}>
    <FormField label={lang==="fr"?"Motif":"Reason"} required><input required maxLength={60} autoComplete="off" value={why} onChange={e=>setWhy(e.target.value)}/></FormField>
   </DrawnForm></Dw20></InFrontDialog>}
  {own&&asks.length>0&&<Card title={x.addProxy}>
   <div className="cx-tb"><table className="list-rows" aria-label={x.addProxy}>
    <thead><tr><th scope="col">{x.person}</th><th scope="col">{x.relationship}</th><th scope="col">{x.state}</th><th scope="col"><span className="visually-hidden">{x.cancel}</span></th></tr></thead>
    <tbody>{asks.map(q=><tr key={q.id}><td data-l={x.person}><div><b>{q.personName}</b></div></td><td data-l={x.relationship}><div>{humanize(q.relationship)}</div></td>
     <td data-l={x.state}><div><Pill tone={q.state==="ACCEPTED"?"ok":q.state==="REFUSED"?"urg":q.state==="PENDING"?"warn":"rou"}>{st(q.state,lang)}</Pill></div></td>
     <td><div>{q.state==="PENDING"&&<Btn icon="x" label={x.cancel} disabled={c.busy||c.offline} onClick={async()=>{if(await c.act("family/requests/"+q.id+"/withdraw",{expectedVersion:q.version}))void rq.reload(true);}}/>}</div></td></tr>)}</tbody></table></div></Card>}
  {own&&<ProxyAskDialog c={c} open={adding} onClose={()=>setAdding(false)} onSent={()=>{setAdding(false);void rq.reload(true);}}/>}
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
 const care=useLoad<CareRow[]>("care",c.subject,{},menu.includes("care"));
 const fam=useLoad<FamilyRow[]>("family","",{},menu.includes("family")&&c.role!=="proxy"&&!c.subject);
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
   {menu.includes("care")&&<Card title={screenName("care",lang)}><StateView phase={care.phase} code={care.code} t={t} onRetry={()=>void care.reload()}/>
    {care.phase==="ready"&&<Bars rows={tally((care.data??[]).map(w=>word(w.action,lang)))} empty={x.reportsNo}/>}</Card>}
   {regs.map(r=><Card key={r.screen} title={screenName(r.screen,lang)} extra={<Btn icon="printer" label={x.register} disabled={!r.rows.length}
    onClick={()=>c.print({title:x.register+" — "+screenName(r.screen,lang),table:{columns:[x.item,x.state],rows:r.rows}})}/>}>
    <StateView phase={r.phase} code={r.code} t={t} onRetry={r.reload}/>
    {r.phase==="ready"&&<Bars rows={r.counts} empty={x.reportsNo}/>}
   </Card>)}
   {menu.includes("family")&&<Card title={screenName("family",lang)}>{c.role!=="proxy"&&!c.subject?<><StateView phase={fam.phase} code={fam.code} t={t} onRetry={()=>void fam.reload()}/>
    {fam.phase==="ready"&&<Bars rows={tally((fam.data??[]).map(g=>st(g.state,lang)))} empty={x.reportsNo}/>}</>:<Empty icon="users">{x.nothing}</Empty>}</Card>}
  </div>
 </>;
}

/** Notifications: When · Message · Priority, drawn from replies, appointment decisions, released results and corrections. */
export function SNoticesScreen({c}:{c:Ctx}){
 const {t,x,lang}=c;
 const r=useLoad<NoticeRow[]>("notices",c.subject);
 const rows=r.data??[];
 return <>
  <Head icon="bell" title={screenName("notices",lang)} sub={screenSub("notices",lang)} actions={<><Btn icon="settings" label={x.noticeSettings} disabled why={x.noticesNo}/><Btn icon="check" label={x.markAllRead} disabled why={x.markReadWhy}/></>}/>
  <StateView phase={r.phase} code={r.code} t={t} onRetry={()=>void r.reload()}/>
  {r.phase==="ready"&&(rows.length?<div className="cx-card"><div className="cx-tb"><table className="list-rows" aria-label={screenName("notices",lang)}>
   <thead><tr><th scope="col">{x.when2}</th><th scope="col">{x.messageCol}</th><th scope="col">{x.priority}</th></tr></thead>
   <tbody>{rows.map(n=><tr key={n.id}><td data-l={x.when2}><div>{portalTime(n.at,lang,c.zone)}</div></td>
    <td data-l={x.messageCol}><div><b>{word(n.kind,lang)}</b> · {humanize(n.text)}</div></td>
    <td data-l={x.priority}><div><Pill tone={n.priority==="URGENT"?"urg":"rou"}>{word(n.priority,lang)}</Pill></div></td></tr>)}</tbody></table></div></div>
   :<div className="cx-card"><Empty icon="bell">{x.nothing}</Empty></div>)}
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

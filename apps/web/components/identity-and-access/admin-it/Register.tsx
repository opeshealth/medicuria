"use client";
/**
 * One drawn register of drawing 15 (list page and record page), built from the drawing's register spec. The list and the record come from
 * the service named in bindings.ts; a register with no list says "Not connected" with the reason, and a step with no service keeps its form
 * but its Save stays off. Nothing is shown that was not read.
 */
import {useSavedNotice} from "../../ui/SavedNotice";
import Link from "next/link";
import {useRouter} from "next/navigation";
import dynamic from "next/dynamic";
import {useContext,useEffect,useMemo,useState,type ReactNode} from "react";
import {Dw15} from "../../drawn/Dw15";
import {printRegister} from "../../print/print-register";
import {PrintListLink} from "../../print-lists/PrintListLink";
import {BINDINGS,UNCONNECTED,type Values} from "../../../lib/identity-and-access/admin-it/bindings";
import {SPEC} from "../../../lib/identity-and-access/admin-it/spec";
import {attachFile,correctRecord,fileHref,readTrail,trailLines,type Trail} from "../../../lib/identity-and-access/admin-it/record-trail";
import {showTime} from "../../../lib/facility-profile";
import {pageOf} from "../../../lib/list-output";
import {ViewerAccess,useMayRead} from "../../../lib/app-shell/viewer-access";
import {PLANNING} from "../../../lib/identity-and-access/admin-it/planning";
import {ServerShownAbove} from "../../reliability/ui";
import {TEXT} from "../../../lib/identity-and-access/admin-it/text";
import {bi,canCreate,csvText,fieldLabel,LIST_PAGE,listColumns,readerWords,registerText,savedWord,stepLabel,type RoleKey,type Row} from "../../../lib/identity-and-access/admin-it/model";
import {stepsFor,type Rights} from "../../../lib/identity-and-access/admin-it/who-decides";
import {why5} from "../../../lib/identity-and-access/admin-it/bindings/shared";
import type {ActDef,FieldDef,ScreenDef,ToolDef} from "../../../lib/identity-and-access/admin-it/spec-types";
import {FormDialog,type FormSpec} from "./FormDialog";
import {LiveHandRuns} from "../../facility-configuration/control-panel/Backups";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {OlderFormsButton,useOpenOlderForms} from "./OlderForms";
import {pageHref} from "./nav";
import {UsualTemplates} from "./UsualTemplates";
import {Btn,Card,Empty,Head,Ico,Kv,NotConnected,Pages,PhaseMessage,Pill,Timeline,Toast,stateText} from "./ui";
import {useAdminData,type AdminData} from "./useAdminData";
import {useAuthorities,useGrantSteps,useMayWork} from "./use-work";
import css from "./admin-it.module.css";

type Dlg=FormSpec|null;
/* The server and the links between services, on the drawn Service health page only: read when that page is opened. */
const HealthPanels=dynamic(()=>import("../../reliability/HealthPanels").then(m=>m.HealthPanels));

/** A planning register says at its top that nothing else reads it, and where the real thing is made, with a button to each of those pages. */
function PlanningNotice({page,lang}:{page:string;lang:"en"|"fr"}){
 const access=useContext(ViewerAccess),plan=PLANNING[page];
 if(!plan)return null;
 const open=plan.open.filter(l=>access?.[l.area]!=="role");
 return <div data-planning-register="">
  <div className={css.nc} role="note"><Ico name="info"/><div><b>{lang==="fr"?"Registre de planification":"Planning register"}</b><span>{bi(plan.say,lang)}</span></div></div>
  {open.length>0&&<div className={"cx-row "+css.planOpen}>{open.map(l=><Link key={l.href} className="button-secondary b" href={l.href}><Ico name={l.icon}/><span>{bi(l.label,lang)}</span></Link>)}</div>}
 </div>;
}

/** No button restores a server: the page says where that is done. */
const RestoreNotice=({lang}:{lang:"en"|"fr"})=><p className="fnote" role="note">{lang==="fr"
 ?"La restauration d’un serveur est une commande lancée sur le serveur lui-même. Cette page guide et enregistre les étapes ; elle ne restaure rien."
 :"Restoring a server is a command run on the server itself. This page guides and records the steps; it restores nothing."}</p>;

/**
 * The drawing's second-person rule on screen: a step marked "second" is shown disabled, with "Another person must do this.", to the person
 * who did the record's last step (its latest history line, or its requester when there is no history yet). The names are compared as shown,
 * so this only helps the viewer; the service still refuses anyone deciding their own request, whatever the screen shows.
 */
function secondBlocked(a:ActDef,r:Row,user:string|null|undefined):boolean{
 if(!a.second||!user)return false;
 const last=r.log.length?r.log[r.log.length-1].by:(r.by??"");
 return !!last&&last===user;
}
const anotherPerson=(lang:"en"|"fr")=>lang==="fr"?"Une autre personne doit le faire.":"Another person must do this.";

/** One button of a record: a step the system carries out, or "Write a note" for every offered step that is only a note. */
type StepButton={id:string;label:string;icon:string;blocked:boolean;run:()=>void};

/** The forms and tools of a register, shared by its list and its record page. */
function useForms(page:string,s:ScreenDef,role:RoleKey,data:AdminData,items:Record<string,unknown>[]){
 const {lang,ctx}=data,t=TEXT[lang];
 const [dlg,setDlg]=useState<Dlg>(null);
 const notice=useSavedNotice(),say=notice.say;
 const binding=BINDINGS[page];
 const why=bi(binding?.why??UNCONNECTED[page],lang)||(lang==="fr"?"Aucun service n’enregistre encore cette étape.":"No service records this step yet.");
 const base=(title:string,submit:string,x:Partial<FormSpec>):FormSpec=>({title,submit,fields:[],wire:null,why,...x});
 const older=useOpenOlderForms();
 /** The page's working forms, when this register has them and no service takes the drawn form itself. */
 const working=binding?.forms?older:null,mayForm=useMayWork(),router=useRouter();
 /** The working form a drawn step opens for this person, or null: then the step is what its wire says. A note kept from an older form has none. */
 const opens=(step:string,row?:Row)=>older&&!row?.note&&binding?.working?.includes(step)&&mayForm("form."+page+"."+step)?older:null;
 /** A step that is only written in the history: its button reads "Write a note". */
 const noteOnly=(a:ActDef,row:Row)=>!!binding?.acts?.[a.id]?.recordOnly&&!opens(a.id,row);
 /** A job that gives rights is made by those who keep the jobs, in the working form of the page; the drawn form only describes a role. */
 const grants=useGrantSteps(page==="roles"),makesJobs=page==="roles"&&!!older&&(!grants||grants.includes("APPROVE"));
 const describeRole=lang==="fr"?"Décrire un rôle":"Describe a role";
 const createName=s.create?(lang==="fr"?s.create.fr:s.create.en):"";
 /** What the main button says: the drawn words only when it does what they say. */
 const createLabel=page==="roles"?(makesJobs?createName:describeRole):binding?.create?.recordOnly&&!opens("create")?t.recordOnly:createName;
 const create=()=>{
  if(binding?.makeAt){router.push(binding.makeAt);return;}
  if(makesJobs){older!("role");return;}
  const form=opens("create");if(form){form("create");return;}
  drawnCreate();
 };
 const drawnCreate=()=>{
  const make=binding?.create;if(!make&&working){working("create");return;}const noteOnly=make?.recordOnly;
  setDlg(base(page==="roles"?describeRole:createLabel,noteOnly?t.recordOnly:t.save,{fields:[...s.f.filter(f=>!make?.without?.includes(f.k)),...(make?.add??[])],load:make?.load,
  intro:noteOnly?[t.createNote,t.noteAbout(createName),bi(make?.recordOnlyWhy,lang)].filter(Boolean).join(" "):bi(make?.about,lang)||undefined,
  create:make?async(values,c)=>{const bad=make.check?.(values as Values,c);if(bad)return {ok:false as const,code:bad};const r=await make.run(values as Values,c);return r.ok?{ok:true as const,text:noteOnly?t.noted:t.done}:{ok:false as const,code:r.code};}:undefined}));};
 const act=(a:ActDef,row:Row)=>opens(a.id,row)?opens(a.id,row)!(a.id,row.key):!binding?.acts?.[a.id]&&working?working(a.id):setDlg(base(stepLabel(page,a,lang),stepLabel(page,a,lang),{
  subject:row.title,fields:binding?.acts?.[a.id]?.instead??a.fields??[],reason:a.reason,confirm:a.confirm,row,wire:binding?.acts?.[a.id]??null,intro:[bi(binding?.acts?.[a.id]?.about,lang),a.second?t.secondPerson:""].filter(Boolean).join(" ")||undefined}));
 /** The form of a note. Where several offered steps are only notes there is one button, and the form asks which of them the note is about. */
 const note=(acts:ActDef[],row:Row)=>{
  const one=acts.length===1,wires=acts.map(a=>binding!.acts![a.id]);
  const topics=acts.map(a=>stepLabel(page,a,"en")+"|"+stepLabel(page,a,"fr"));
  const topic:FieldDef={k:"noteAbout",en:"What the note is about",fr:"Sujet de la note",type:"select",opts:topics.join(";"),req:true};
  const more=[...new Map(acts.flatMap(a=>a.fields??[]).map(f=>[f.k,one?f:{...f,req:false}])).values()];
  setDlg(base(t.recordOnly,t.recordOnly,{subject:row.title,row,fields:one?more:[topic,...more],reason:true,confirm:one?acts[0].confirm:undefined,done:t.noted,
   intro:[t.recordOnlyWhy,one?t.noteAbout(stepLabel(page,acts[0],lang)):"",...wires.map(w=>bi(w.recordOnlyWhy,lang))].filter(Boolean).join(" "),
   wire:{check:why5,run:async(r,v,c)=>wires[one?0:topics.indexOf(String(v.noteAbout))].run(r,v,c)}}));
 };
 /** The buttons of a record: the steps that are carried out first, then one "Write a note" for all that are not. */
 const buttons=(acts:ActDef[],row:Row,user:string|null|undefined):StepButton[]=>{
  const notes=acts.filter(a=>noteOnly(a,row)),free=notes.filter(a=>!secondBlocked(a,row,user));
  return [...acts.filter(a=>!noteOnly(a,row)).map(a=>({id:a.id,label:stepLabel(page,a,lang),icon:a.icon,blocked:!binding?.acts?.[a.id]?.serviceSaysWho&&secondBlocked(a,row,user),run:()=>act(a,row)})),
   ...(notes.length?[{id:"note",label:t.recordOnly,icon:"pencil",blocked:!free.length,run:()=>note(free,row)}]:[])];
 };
 /* Record pages (V1240): a correction and an attachment are added to the record's history in the operations service. A correction changes no value,
    so it is called a note and asks only for what was wrong. */
 const [trailVersion,setTrailVersion]=useState(0);
 const correct=(row:Row)=>setDlg(base(t.correct,t.save,{subject:row.title,intro:t.correctNote,done:t.noted,fields:s.f.map(f=>({...f,req:false})),reason:true,reasonLabel:t.correctReason,row,
  wire:{run:async(r,v)=>{
   /* The drawing refuses a correction that changes nothing: the history can never be edited, so an empty correction line would stay for ever. */
   if(!s.f.some(f=>{const typed=String(v[f.k]??"").trim();return typed&&savedWord(f,typed,lang)!==String(r.v[f.k]??"").trim();}))return {ok:false,code:"nothing_changed"};
   const x=await correctRecord(page,r.key,v,typeof v.why==="string"?v.why:"");if(x.ok)setTrailVersion(n=>n+1);return x;}}}));
 const attach=(row:Row,maxBytes?:number)=>setDlg(base(t.attachAFile,t.attach,{subject:row.title,fields:[{k:"file",en:"File",fr:"Fichier",type:"file",opts:"",req:true}],row,
  wire:{noReason:true,run:async(r,v)=>{const f=v.file;if(!(f instanceof File))return {ok:false,code:"file"};const x=await attachFile(page,r.key,f,maxBytes);if(x.ok)setTrailVersion(n=>n+1);return x;}}}));
 /** Counts what the tools were asked, so the state of a backup that was just started is read at once. */
 const [asked,setAsked]=useState(0);
 const tool=(x:ToolDef)=>{
  const run=binding?.tools?.[x.id];
  setDlg(base(lang==="fr"?x.fr:x.en,x.id==="verify"?t.confirm:t.confirm,{fields:[...x.fields,...(binding?.toolAdd?.[x.id]??[])],
   create:run?async(values)=>{
    const r=await run(items,ctx,values as Values);
    setAsked(n=>n+1);
    if(!r.ok)return {ok:false as const,code:r.code};
    if(r.text==="started")return {ok:true as const,text:lang==="fr"?"Sauvegarde lancée sur le serveur. Son état est affiché au-dessus de la liste.":"Backup started on the server. Its state is shown above the list."};
    if(x.id==="verify"){if(r.text==="none")return {ok:true as const,text:t.verifyNone};const [bad,n]=r.text.split("/").map(Number);return {ok:true as const,text:t.verifyResult(n-bad,bad,n)};}
    return {ok:true as const,text:t.done};
   }:undefined}));
 };
 const node=<>
  {dlg&&<FormDialog spec={dlg} lang={lang} ctx={ctx} onClose={()=>setDlg(null)} onDone={m=>{setDlg(null);say(m);void data.reload();}}/>}
  <Toast notice={notice}/>
 </>;
 void role;
 return {create,createLabel,describe:makesJobs?{label:describeRole,run:drawnCreate}:null,buttons,correct,attach,tool,node,say,trailVersion,asked};
}

/** Steps the account page above already carries for an account prepared on screen: its approval and its jobs. */
const ABOVE=["send","ok","no","roles"];
/** `under`: shown below the account page, with the steps only this register has (suspend, reopen, close, recovery code, correction, files, history). */
export function RegisterPage({page,role,record,below,user,under}:{under?:boolean;page:string;role:RoleKey;record?:string|null;below?:ReactNode;user?:string|null}){
 const s=SPEC.screens[page];
 const data=useAdminData([page]);
 const router=useRouter();
 const {lang}=data,t=TEXT[lang];
 const read=data.reads[page]??{phase:"loading" as const,raws:[]};
 const rows=data.rows[page]??[];
 const forms=useForms(page,s,role,data,read.raws);
 const binding=BINDINGS[page];
 const why=bi(binding?.why??UNCONNECTED[page],lang);
 const name=bi(s.n,lang);
 const row=record?rows.find(r=>r.key===record):undefined;
 const may=useMayWork(),authorities=useAuthorities(),me=useCurrentStaff(),rights:Rights={may,authorities,me};
 return <>
  <Dw15 className={css.root}>
  {record&&row?<RecordView s={s} page={page} role={role} user={user} row={row} rights={rights} data={data} forms={forms} under={under} onBack={()=>router.push(pageHref(page))}/>
   :under?null:<ListView s={s} page={page} role={role} user={user} rights={rights} data={data} rows={rows} phase={read.phase} forms={forms} name={name} why={why}
     onOpen={r=>router.push(pageHref(page,r.key))}/>}
  {forms.node}
  <span className="visually-hidden" aria-live="polite">{record&&!row&&read.phase==="ready"?t.nothing:""}</span>
 </Dw15>
 {/* The Health screen opened below the drawn page leaves out what the drawn page already shows. */}
 {page==="health"?<ServerShownAbove.Provider value={true}>{below}</ServerShownAbove.Provider>:below}
 </>;
}

function ListView({s,page,role,user,rights,data,rows,phase,forms,name,why,onOpen}:{s:ScreenDef;page:string;role:RoleKey;user?:string|null;rights:Rights;data:AdminData;rows:Row[];phase:string;forms:ReturnType<typeof useForms>;
 name:string;why:string;onOpen:(r:Row)=>void}){
 const router=useRouter();
 const {lang}=data,t=TEXT[lang];
 const [tab,setTab]=useState("");const [q,setQ]=useState("");const [sort,setSort]=useState("");const [shownPage,setPage]=useState(0);
 useEffect(()=>{setPage(0);},[page,tab,q,sort]);
 const cols=listColumns(s,BINDINGS[page]?.columns);
 const states=useMemo(()=>[...new Set(rows.map(r=>r.st))],[rows]);
 const active=tab&&states.includes(tab)?tab:"";
 const term=q.trim().toLowerCase();
 let shown=rows.filter(r=>(!active||r.st===active)&&(!term||registerText(s,r,lang).includes(term)));
 if(sort==="name")shown=[...shown].sort((a,b)=>(a.title??"").localeCompare(b.title??""));
 // The screen shows one page of the list; the search, the file and the paper take the whole list.
 const at=pageOf(shown,shownPage,LIST_PAGE);
 const head=[...cols.map(c=>fieldLabel(c,lang)),t.state];
 const cell=(r:Row,f:typeof cols[number])=>r.v[f.k]||"";
 const table=()=>({columns:head,rows:shown.map(r=>[...cols.map(c=>cell(r,c)),stateText(r.st,lang)])});
 const exportCsv=()=>{
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([csvText(head,table().rows)],{type:"text/csv;charset=utf-8"}));a.download=page+".csv";a.click();URL.revokeObjectURL(a.href);forms.say(t.exportDone);
 };
 const acts=<>
  {/* A person whose job may not read this list is not offered to add to it; asking for access is meant for exactly that person. */}
  {canCreate(s,role)&&(phase!=="forbidden"||page==="requests")&&<Btn primary label={forms.createLabel} icon="plus" haspopup onClick={forms.create}/>}
  {canCreate(s,role)&&phase!=="forbidden"&&forms.describe&&<Btn label={forms.describe.label} icon="pencil" haspopup onClick={forms.describe.run}/>}
  {/* A device is added by enrolling it: that form lives on its own page. */}
  {page==="devices"&&canCreate(SPEC.screens.enrolments,role)&&<Btn primary label={bi([SPEC.screens.enrolments.create!.en,SPEC.screens.enrolments.create!.fr],lang)} icon="plus" onClick={()=>router.push(pageHref("enrolments"))}/>}
  {/* A drawn tool is a button only when a service carries it out (bindings: tools). The two that none does, Explore logs and traces and View API
      catalogue, opened a form whose Confirm could never be pressed: they are not shown. */}
  {s.tools.filter(x=>BINDINGS[page]?.tools?.[x.id]).map(x=><Btn key={x.id} label={lang==="fr"?x.fr:x.en} icon={x.icon} haspopup onClick={()=>forms.tool(x)}/>)}
  <OlderFormsButton lang={lang}/>
  {/* The jobs in plain words, every one of them, stand on a paper of their own. */}
  {page==="roles"&&phase==="ready"&&<PrintListLink list="jobs-and-rights" className="button-secondary b" label={["Print jobs and rights","Imprimer les postes et droits"]}/>}
  {phase==="ready"&&<Btn label={t.printList} icon="printer" haspopup disabled={!shown.length} onClick={()=>printRegister({title:name,filters:[active&&stateText(active,lang),q.trim()].filter(Boolean),table:table()},lang)}/>}
 </>;
 const ready=phase==="ready";
 return <>
  <Head icon={s.icon} title={name} sub={bi(s.sub,lang)} acts={acts} id="admin-it-h"/>
  <PlanningNotice page={page} lang={lang}/>
  {page==="recovery"&&<RestoreNotice lang={lang}/>}
  {s.note&&<div className="crit" role="alert"><Ico name="alert-triangle"/><div><b>{t.rule}</b><span>{bi(s.note,lang)}</span></div></div>}
  {phase==="none"&&<NotConnected lang={lang} text={t.notConnectedList} why={why}/>}
  {ready&&data.reads[page]?.stepsUnread&&<p className="fnote" role="status">{data.reads[page].stepsUnread==="forbidden"
   ?lang==="fr"?"Cette liste montre ce que le service a enregistré. Les suites notées à la main sur un dossier sont lues par l’administrateur informatique : demandez-lui si un dossier a été clos ainsi.":"This list shows what the service recorded. Follow-ups noted by hand on a record are read by the IT administrator: ask them whether a record was closed that way."
   :lang==="fr"?"Les étapes enregistrées sur ces dossiers n’ont pas pu être lues ; un état peut avoir changé depuis.":"The steps recorded on these records could not be read; a state may have changed since."}</p>}
  {ready&&data.reads[page]?.missing&&<p className="fnote" role="status">{bi(data.reads[page].missing,lang)}</p>}
  {ready&&page==="audit"&&<p className="fnote">{lang==="fr"?"Cette page montre les 100 dernières écritures. Une recherche vide ici ne prouve rien : pour chercher plus loin, ouvrez ":"This page shows the latest 100 entries. Finding nothing here proves nothing: to search further back, open "}
   <Link className="lnk" href="/workforce/activity-log">{lang==="fr"?"le journal d’activité":"the activity log"}</Link>.</p>}
  {ready&&page==="templates"&&<UsualTemplates lang={lang} onDone={()=>void data.reloadAll()}/>}
  {/* Nothing posts to the health board on a one-hospital installation: the server, its disk and certificate, and the links between services are what this page can truly show. */}
  {page==="health"&&phase!=="forbidden"&&phase!=="signin"&&<HealthPanels/>}
  {ready&&page==="backups"&&<LiveHandRuns locale={lang} asked={forms.asked} onEnded={()=>void data.reload()}/>}
  <div className="cx-card">
   {states.length>1&&<div className="cx-chips" role="group" aria-label={name}>
    {[["",t.all,rows.length] as const,...states.map(k=>[k,stateText(k,lang),rows.filter(r=>r.st===k).length] as const)].map(([k,l,n])=>
     <button key={k||"all"} type="button" aria-pressed={active===k} onClick={()=>setTab(k)}>{l}<em>{n}</em></button>)}
   </div>}
   <div className="cx-bar fil">
    <label className="cx-search"><Ico name="search"/><input type="search" value={q} maxLength={80} placeholder={t.search} aria-label={t.searchLabel} disabled={!ready} onChange={e=>setQ(e.target.value)}/></label>
    <label className="fsel">{t.sort}<select value={sort} disabled={!ready} onChange={e=>setSort(e.target.value)}><option value="">{t.asListed}</option><option value="name">{t.byName}</option></select></label>
    <span className="cx-count">{at.pages>1?`${at.from}–${at.to} / ${shown.length}`:`${shown.length} / ${rows.length}`}</span>
   </div>
   {shown.length?<div className="cx-tb"><table className="list-rows"><caption className="visually-hidden">{name}</caption>
    <thead><tr>{head.map((c,i)=><th key={i} scope="col">{c}</th>)}<th scope="col"><span className="visually-hidden">{t.open}</span></th></tr></thead>
    <tbody>{at.rows.map(r=>{
     const first=forms.buttons(stepsFor(page,s,r,role,rights).offered,r,user)[0];
     return <tr key={r.key} className={r.urgent?css.urgRow:undefined}>
      {cols.map((c,i)=><td key={c.k} data-l={fieldLabel(c,lang)}><div>{i?((r.short?.[c.k]??cell(r,c))||"—"):<b>{cell(r,c)||r.title||"—"}</b>}</div></td>)}
      <td data-l={t.state}><div><Pill code={r.st} lang={lang}/></div></td>
      <td><div>
       <Btn label={t.open} icon="eye" onClick={()=>onOpen(r)}/>
       {first&&<Btn primary label={first.label} icon={first.icon} haspopup
        disabled={first.blocked} title={first.blocked?anotherPerson(lang):undefined} onClick={first.run}/>}
      </div></td></tr>;})}</tbody></table></div>
    :phase!=="ready"&&phase!=="none"?<PhaseMessage bare phase={phase as never} lang={lang} holder={readerWords(page,lang)} onRetry={()=>void data.reloadAll()}/>
    :<Empty text={ready?(!rows.length&&bi(BINDINGS[page]?.none,lang)||t.nothing):t.notConnectedList} icon={ready&&!rows.length&&BINDINGS[page]?.none?"info":undefined}/>}
   <Pages at={at} total={shown.length} go={setPage} lang={lang}/>
  </div>
  <div className="listtools">
   <Btn label={t.export} icon="download" disabled={!shown.length} onClick={exportCsv}/>
  </div>
 </>;
}

function RecordView({s,page,role,user,row,rights,data,forms,onBack,under}:{under?:boolean;s:ScreenDef;page:string;role:RoleKey;user?:string|null;row:Row;rights:Rights;data:AdminData;forms:ReturnType<typeof useForms>;onBack:()=>void}){
 const {lang}=data,t=TEXT[lang];
 // A correction and a file are kept by the operations service; without its right both would be refused after the person typed them.
 const mayAdd=useMayRead("recordTrail");
 const name=bi(s.n,lang);
 const steps=stepsFor(page,s,row,role,rights);
 // Under the account page its own approval stands above; a waiting change of a working account is decided here only.
 const here=(a:ActDef)=>!under||Boolean(row.change)||!ABOVE.includes(a.id);
 const acts=steps.offered.filter(here);
 const others=steps.others.map(o=>({who:bi(o.who,lang),names:o.acts.filter(here).map(a=>stepLabel(page,a,lang)).join(", ")})).filter(o=>o.names);
 const whoTakes=others.map(o=><p key={o.who} className="fnote" role="status">{t.whoTakes(o.who,o.names)}</p>);
 const title=row.title||row.v[s.f[0].k]||"—";
 const [trail,setTrail]=useState<Trail|null>(null);
 useEffect(()=>{let live=true;void readTrail(page,row.key).then(r=>{if(live)setTrail(r.ok?r.trail:null);});return ()=>{live=false;};},[page,row.key,forms.trailVersion]);
 /* Lines only the service of this record keeps (the timeline of an incident); read again when a step gave the record a new row. */
 const [kept,setKept]=useState<Row["log"]>([]);const ctx=data.ctx;
 useEffect(()=>{let live=true;void BINDINGS[page]?.history?.(row.key,ctx).then(l=>{if(live)setKept(l);},()=>{});return ()=>{live=false;};},[page,row,ctx]);
 const label=(k:string)=>{const f=s.f.find(x=>x.k===k);return f?fieldLabel(f,lang):k;};
 const added=trail?trailLines(trail,lang,data.ctx.who,x=>showTime(x),label,(k,v)=>savedWord(s.f.find(f=>f.k===k),v,lang)):[];
 const log=[...added,...kept,...row.log];
 const files=trail?.files??[];
 const details:[string,ReactNode][]=[...s.f.map(f=>[fieldLabel(f,lang),row.v[f.k]||""] as [string,ReactNode]),...(row.extra??[])];
 const print=()=>printRegister({title:name+" · "+title,sections:[
  {heading:t.details,rows:details.map(([k,v])=>[k,typeof v==="string"?v:""] as [string,string])},
  {heading:t.history,rows:log.map(l=>[[l.at,l.by].filter(Boolean).join(" · "),l.what+(l.note?" : "+l.note:"")] as [string,string])}]},lang);
 const buttons=forms.buttons(acts,row,user).map((b,i)=><Btn key={b.id} primary={!under&&i===0} label={b.label} icon={b.icon} haspopup
  disabled={b.blocked} title={b.blocked?anotherPerson(lang):undefined} onClick={b.run}/>);
 return <>
  {under?<Card title={lang==="fr"?"Accès de ce compte":"Access of this account"} extra={<Pill code={row.st} lang={lang}/>}><div className="cx-row">{buttons}
   {mayAdd&&canCreate(s,role)&&<Btn label={t.correct} icon="pencil" haspopup onClick={()=>forms.correct(row)}/>}<Btn label={t.print} icon="printer" haspopup onClick={print}/></div>{whoTakes}</Card>:<>
  <p className="crumb"><button type="button" className="lnk" onClick={onBack}>{name}</button> / {title}</p>
  <Head icon={s.icon} title={title} sub={[row.by&&(lang==="fr"?"par ":"by ")+row.by,row.at&&!Number.isNaN(Date.parse(row.at))&&showTime(row.at,{part:"date"})].filter(Boolean).join(" · ")||undefined} id="admin-it-h"
   acts={<>
    <Pill code={row.st} lang={lang}/>
    {buttons}
    {mayAdd&&canCreate(s,role)&&<Btn label={t.correct} icon="pencil" haspopup onClick={()=>forms.correct(row)}/>}
    <Btn label={t.print} icon="printer" haspopup onClick={print}/>
    <OlderFormsButton lang={lang}/>
   </>}/>
  {page==="recovery"&&<RestoreNotice lang={lang}/>}
  <Card title={t.details}>{whoTakes}<Kv rows={details} missing="—"/>
   {row.link&&<div className="cx-row"><Link className="button-secondary b" href={row.link.href}><Ico name="arrow-right"/><span>{row.link.label}</span></Link></div>}
   {row.links&&<div className="cx-row">{row.links.map(l=><Link key={l.href} className="button-secondary b" href={l.href}><Ico name="arrow-right"/><span>{l.label}</span></Link>)}</div>}</Card></>}
  <Card title={t.attachments} extra={mayAdd&&<Btn label={t.attach} icon="paperclip" haspopup onClick={()=>forms.attach(row,trail?.maxBytes)}/>}>
   {row.files.length||files.length?<div className="cx-tb"><table className="list-rows"><thead><tr><th scope="col">{t.file}</th></tr></thead><tbody>
    {files.map(f=><tr key={f.id}><td><div><a href={fileHref(page,row.key,f.id)} download={f.name}>{f.name}</a> · {data.ctx.who(f.by)} · {showTime(f.at)}</div></td></tr>)}
    {row.files.map(f=><tr key={f}><td><div>{f}</div></td></tr>)}</tbody></table></div>:<Empty text={t.noFile}/>}
  </Card>
  <Card title={t.history}><Timeline lines={log} empty={t.nothingRecorded}/></Card>
 </>;
}

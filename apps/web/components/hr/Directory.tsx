"use client";
/** The staff list. Its actions (add a person, a department, a position) stand in the page head, right of the title, and each form
   opens in front of the list: under the list stands only Export / Print, where every list has it (styling section 7). Pay and contract terms are never shown here; a job without the right to staff records is
   told so and nothing is read. */
import {facilityToday} from "../../lib/facility-profile";
import {DateInput} from "../ui/DateInput";
import {Briefcase,Building2,FolderOpen,Plus,UserPlus,Users} from "lucide-react";
import {hireDateText} from "../../lib/hr/hire-date";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {HR_PATH} from "../../lib/hr/people/routes";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {InFrontDialog,StateMessage} from "../dashboards/kit";
import {useRef,useState} from "react";
import {call,newKey,UUID_RE} from "../../lib/hr/client";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel} from "../../lib/hr/i18n";
import {OfferedOperationsPicker} from "../content/OfferedOperationsPicker";
import {PrintListButton} from "./HrPrint";
import {DwBar,DwChips,DwEmpty,DwField,DwPages,DwPill,DwRow,DwSelect,DwTable,DwTools,DwWho,pillTone} from "./dw/Dw";
import {ActionButton,M24,ActionError,FailureView,fmtDay,HrFrame,HrHeadActions,Loading,Notice,styles,toneFor,useHr,useLoad,useStatusCounts} from "./ui";
import {departmentName,jobTitle} from "../../lib/service-names";

type Row={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string;status:string;classification:string;departmentCode:string;positionTitle:string;hireDate:string;hireDateKnown?:boolean};
const STATUSES=["ONBOARDING","ACTIVE","SUSPENDED","TERMINATED"] as const;
type Org={departments:{id:string;code:string;name:string}[];positions:{id:string;code:string;title:string;departmentId:string}[]};

/** The staff ID people sign in with; an older staff number, when HR kept one, follows it in small text. */
function StaffIdCell({r}:{r:Row}){
 const {t}=useHr();
 if(!r.staffId)return <>{r.staffNumber} <span className={styles.hint}>{t("dir.noId")}</span></>;
 return <>{r.staffId}{r.staffNumber!==r.staffId&&<> <span className={styles.hint} style={{display:"block"}}>{t("dir.oldNumber")}: <span style={{whiteSpace:"nowrap"}}>{r.staffNumber}</span></span></>}</>;
}

function Inner(){
 const {t,lang,caps}=useHr(),router=useRouter();
 /** The form open in front of the list: a new person, a new department or a new position. */
 const [form,setForm]=useState<null|"staff"|"dept"|"pos">(null);
 const mayManage=caps.can(M24.staffManage)!==false;
 const [q,setQ]=useState("");const [dept,setDept]=useState("");const [status,setStatus]=useState("");const [page,setPage]=useState(0);
 const [f,setF]=useState({number:"",given:"",family:"",dept:"",pos:"",hire:facilityToday(),cls:"STANDARD"});
 const [nd,setNd]=useState({code:"",name:""});const [np,setNp]=useState({code:"",title:"",dept:""});
 const [failure,setFailure]=useState<Failure|null>(null);const [done,setDone]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const key=useRef(newKey());
 const org=useLoad<Org>(s=>call("GET","organisation",{signal:s}),[done]);
 const list=useLoad<Page<Row>>(s=>call("GET","staff",{signal:s,query:{q:q.trim()||undefined,departmentId:dept||undefined,status:status||undefined,page,size:25}}),[q,dept,status,page,done],true);
 const counts=useStatusCounts("staff",STATUSES,{q:q.trim()||undefined,departmentId:dept||undefined},[q,dept,done]);
 const all=STATUSES.every(x=>counts[x]!==undefined)?STATUSES.reduce((n,x)=>n+(counts[x]??0),0):undefined;
 async function run<T>(fn:()=>Promise<Result<T>>,ok?:(data:any)=>void){
  if(busy)return;setBusy(true);setFailure(null);setDone(null);
  const r=await fn();setBusy(false);
  if(!r.ok){setFailure(r);return;}
  ok?.((r as any).data);setForm(null);
 }
 /** Every edit is a new intent with a new key; a retry keeps its key, so a person is added once. */
 const edit=(patch:Partial<typeof f>)=>{setF(x=>({...x,...patch}));key.current=newKey();setFailure(null);};
 const deptName=(code:string)=>(org.data?.departments??[]).find(d=>d.code===code)?.name||code;
 const deptIn=(name:string)=>departmentName(name,lang);
 const positions=(org.data?.positions??[]).filter(p=>!f.dept||p.departmentId===f.dept);
 const numberOk=!f.number||/^[A-Z0-9_-]{1,32}$/.test(f.number)&&!/^[A-Z]{2,6}-[0-9]{6}-[0-9]$/.test(f.number);
 const onboardReason=!numberOk||!f.given.trim()||!f.family.trim()||!UUID_RE.test(f.dept)||!UUID_RE.test(f.pos)||!f.hire?t("disabled.input"):null;

 return <>
  {/* Page actions: in the page head, right of the title. The main one is filled, the others outlined. */}
  <HrHeadActions>
   {mayManage&&<button type="button" className="button-primary b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("staff");}}><UserPlus aria-hidden="true"/><span>{t("dir.onboard")}</span></button>}
   {mayManage&&<button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("dept");}}><Building2 aria-hidden="true"/><span>{t("dir.newDept")}</span></button>}
   {mayManage&&<button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setFailure(null);setForm("pos");}}><Briefcase aria-hidden="true"/><span>{t("dir.newPos")}</span></button>}
  </HrHeadActions>
  {!form&&<ActionError failure={failure} onReload={()=>{setFailure(null);list.reload();}}/>}
  {done&&<Notice>{done}</Notice>}
  {org.phase==="failed"&&org.failure&&<FailureView failure={org.failure} onRetry={org.reload}/>}
  <section className="cx-card cx-list" aria-label={t("dir.title")}>
   <DwChips label={t("common.status")} value={status} onChange={x=>{setStatus(x);setPage(0);}}
    chips={[{key:"",label:t("common.any"),count:all},...STATUSES.map(x=>({key:x as string,label:enumLabel(lang,"staff",x),count:counts[x]}))]}/>
   <DwBar search={q} onSearch={v=>{setQ(v);setPage(0);}} searchLabel={t("dir.search")}
    filters={<DwSelect label={t("common.department")} value={dept} onChange={v=>{setDept(v);setPage(0);}}>
     <option value="">{t("common.any")}</option>{(org.data?.departments??[]).map(d=><option key={d.id} value={d.id}>{deptIn(d.name||d.code)}</option>)}</DwSelect>}
    count={list.data?`${list.data.items.length} / ${list.data.total}`:undefined}/>
   <p className="fnote">{t("dir.confidentialNote")}</p>
   <div aria-busy={list.phase==="loading"}>
    {list.phase==="loading"&&!list.data&&<Loading/>}
    {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
    {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<DwEmpty>{t("state.empty")}</DwEmpty>}
    {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
     <DwTable label={t("dir.title")} keys={list.data.items.map(r=>r.id)} cols={[t("dir.col.name"),t("dir.col.number"),t("dir.col.dept"),t("dir.col.status"),t("dir.col.hire"),t("common.actions")]}
      rows={list.data.items.map(r=>[
       <><DwWho name={`${r.familyName}, ${r.givenName}`} onOpen={()=>router.push(HR_PATH.file(r.id))}/>{r.classification==="CONFIDENTIAL"&&<DwPill tone="warn">{enumLabel(lang,"class",r.classification)}</DwPill>}</>,
       <span className={styles.mono}><StaffIdCell r={r}/></span>,
       `${deptIn(deptName(r.departmentCode))} · ${jobTitle(r.positionTitle,lang)}`,
       <DwPill tone={pillTone(toneFor(r.status))}>{enumLabel(lang,"staff",r.status)}</DwPill>,
       <span className="nowrap">{hireDateText(r,lang==="fr",fmtDay)}</span>,
       <Link className="button-secondary b" href={HR_PATH.file(r.id)}><FolderOpen aria-hidden="true"/><span>{t("dir.file")}</span></Link>])}/>
     <DwPages page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage} previous={t("common.previous")} next={t("common.next")}/></>}
   </div>
   <DwTools><PrintListButton title={t("pr.register")} label={t("pr.printRegister")} columns={[t("pr.colId"),t("pr.colName"),t("common.department"),t("pr.colJob"),t("pr.colHired"),t("common.status")]}
    load={async()=>{
     const out:string[][]=[];
     for(let p=0;p<20;p++){
      const res=await call<Page<Row>>("GET","staff",{query:{q:q.trim()||undefined,departmentId:dept||undefined,status:status||undefined,page:p,size:100}});
      if(!res.ok)return res;
      for(const r of res.data.items)out.push([r.staffId??r.staffNumber,`${r.familyName} ${r.givenName}`,deptIn(deptName(r.departmentCode)),jobTitle(r.positionTitle,lang),hireDateText(r,lang==="fr",fmtDay),enumLabel(lang,"staff",r.status)]);
      if((p+1)*100>=res.data.total)break;
     }
     return out;
    }}/></DwTools>
  </section>

  <InFrontDialog open={form==="staff"} onClose={()=>setForm(null)} title={t("dir.onboard")} icon={UserPlus} lang={lang} busy={busy}>
   {form==="staff"&&<ActionError failure={failure}/>}
   <form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
    <DwField label={t("dir.oldNumber")} hint={t("dir.idHint")}><input className={styles.mono} value={f.number} maxLength={32} onChange={e=>edit({number:e.target.value.trim().toUpperCase()})}/></DwField>
    <DwField required label={t("dir.hire")}><DateInput type="date" value={f.hire} onChange={e=>edit({hire:e.target.value})}/></DwField>
    <DwField required label={t("dir.given")}><input value={f.given} maxLength={120} onChange={e=>edit({given:e.target.value})}/></DwField>
    <DwField required label={t("dir.family")}><input value={f.family} maxLength={120} onChange={e=>edit({family:e.target.value})}/></DwField>
    <DwField required label={t("common.department")}><select value={f.dept} onChange={e=>edit({dept:e.target.value,pos:""})}>
     <option value="">-</option>{(org.data?.departments??[]).map(d=><option key={d.id} value={d.id}>{deptIn(d.name||d.code)}</option>)}</select></DwField>
    <DwField required label={t("common.position")}><select value={f.pos} onChange={e=>edit({pos:e.target.value})}>
     <option value="">-</option>{positions.map(p=><option key={p.id} value={p.id}>{jobTitle(p.title,lang)}</option>)}</select></DwField>
    <DwField label={t("dir.classification")}><select value={f.cls} onChange={e=>edit({cls:e.target.value})}>
     {["STANDARD","CONFIDENTIAL"].map(c=><option key={c} value={c}>{enumLabel(lang,"class",c)}</option>)}</select></DwField>
    <DwRow><ActionButton need={M24.staffManage} icon={UserPlus} tone="primary" label={t("dir.create")} reason={onboardReason} busy={busy}
     onClick={()=>void run(()=>call("POST","staff",{key:key.current,body:{staffNumber:f.number||null,givenName:f.given.trim(),familyName:f.family.trim(),departmentId:f.dept,positionId:f.pos,hireDate:f.hire,classification:f.cls,userRef:null}}),(created)=>{key.current=newKey();setF({...f,number:"",given:"",family:""});setDone(created?.staffId?t("dir.created").replace("{id}",created.staffId):t("dir.create"));})}/></DwRow>
   </form>
  </InFrontDialog>
  <InFrontDialog open={form==="dept"} onClose={()=>setForm(null)} title={t("dir.newDept")} icon={Building2} lang={lang} busy={busy}>
   {form==="dept"&&<ActionError failure={failure}/>}
    <form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
     <OfferedOperationsPicker kind="SERVICE" lang={lang} id="nd-offered" onPick={(_x,name,code)=>setNd({code,name})}/>
     <DwField required label={t("dir.code")}><input value={nd.code} maxLength={32} onChange={e=>setNd({...nd,code:e.target.value.trim().toUpperCase()})}/></DwField>
     <DwField required label={t("dir.name")}><input value={nd.name} maxLength={120} onChange={e=>setNd({...nd,name:e.target.value})}/></DwField>
     <DwRow><ActionButton need={M24.staffManage} icon={Plus} tone="primary" label={t("dir.addDept")} busy={busy} reason={/^[A-Z0-9_-]{1,32}$/.test(nd.code)&&nd.name.trim()?null:t("disabled.input")}
      onClick={()=>void run(()=>call("POST","departments",{body:{code:nd.code,name:nd.name.trim()}}),()=>{setNd({code:"",name:""});setDone(t("dir.addDept"));})}/></DwRow>
    </form>
  </InFrontDialog>
  <InFrontDialog open={form==="pos"} onClose={()=>setForm(null)} title={t("dir.newPos")} icon={Briefcase} lang={lang} busy={busy}>
   {form==="pos"&&<ActionError failure={failure}/>}
    <form className="cx-form" noValidate onSubmit={e=>e.preventDefault()}>
     <OfferedOperationsPicker kind="STAFF_TITLE" lang={lang} id="np-offered" onPick={(_x,name,code)=>setNp(v=>({...v,code,title:name.slice(0,120)}))}/>
     <DwField required label={t("dir.code")}><input value={np.code} maxLength={32} onChange={e=>setNp({...np,code:e.target.value.trim().toUpperCase()})}/></DwField>
     <DwField required label={t("dir.posTitle")}><input value={np.title} maxLength={120} onChange={e=>setNp({...np,title:e.target.value})}/></DwField>
     <DwField required label={t("common.department")}><select value={np.dept} onChange={e=>setNp({...np,dept:e.target.value})}>
      <option value="">-</option>{(org.data?.departments??[]).map(d=><option key={d.id} value={d.id}>{deptIn(d.name||d.code)}</option>)}</select></DwField>
     <DwRow><ActionButton need={M24.staffManage} icon={Plus} tone="primary" label={t("dir.addPos")} busy={busy} reason={/^[A-Z0-9_-]{1,32}$/.test(np.code)&&np.title.trim()&&UUID_RE.test(np.dept)?null:t("disabled.input")}
      onClick={()=>void run(()=>call("POST","positions",{body:{code:np.code,title:np.title.trim(),departmentId:np.dept}}),()=>{setNp({code:"",title:"",dept:""});setDone(t("dir.addPos"));})}/></DwRow>
    </form>
  </InFrontDialog>
 </>;
}
/** A job with this page in its menu but without the right to staff records (the gate): it is told what it may open instead, and nothing is asked. */
function NotForThisJob(){
 const {t,lang}=useHr();
 const fr=lang==="fr";
 return <StateMessage kind="denied" lang={lang} title={t("state.forbidden")}
  message={fr?"Les dossiers du personnel appartiennent aux Ressources humaines. Votre poste peut ouvrir le planning du personnel, qui montre qui travaille.":"Staff records belong to Human Resources. Your job can open the staff roster, which shows who is working."}
  action={<Link className="button-primary b" href={screenPath("M24-S03")}><Users aria-hidden="true"/>{fr?"Ouvrir le planning":"Open the staff roster"}</Link>}/>;
}
function Content(){return useMayRead("hrStaff")?<Inner/>:<NotForThisJob/>;}
export function Directory(){return <HrFrame screen="M24-S01" intro="dir.intro" drawn={9} icon={Users}><Content/></HrFrame>;}

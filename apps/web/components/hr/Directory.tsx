"use client";
import {FormSection,RequiredNote} from "../dashboards/kit/Form";
import {TabList,TabPanel} from "../dashboards/kit";
import {FolderOpen,Plus,UserPlus} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import Link from "next/link";
import {useRef,useState} from "react";
import {call,newKey,UUID_RE} from "../../lib/hr/client";
import type {Failure,Page,Result} from "../../lib/hr/client";
import {enumLabel} from "../../lib/hr/i18n";
import {OfferedOperationsPicker} from "../content/OfferedOperationsPicker";
import {ActionButton,M24,ActionError,Badge,Empty,FailureView,Field,fmtDay,HrFrame,Loading,Notice,Pager,styles,toneFor,useHr,useLoad,useStatusCounts} from "./ui";

type Row={id:string;staffId:string|null;staffNumber:string;givenName:string;familyName:string;status:string;classification:string;departmentCode:string;positionTitle:string;hireDate:string};
const STATUSES=["ONBOARDING","ACTIVE","SUSPENDED","TERMINATED"] as const;
type Org={departments:{id:string;code:string;name:string}[];positions:{id:string;code:string;title:string;departmentId:string}[]};

/** The staff ID people sign in with; an older staff number, when HR kept one, follows it in small text. */
function StaffIdCell({r}:{r:Row}){
 const {t}=useHr();
 if(!r.staffId)return <>{r.staffNumber} <span className={styles.hint}>{t("dir.noId")}</span></>;
 return <>{r.staffId}{r.staffNumber!==r.staffId&&<> <span className={styles.hint}>{t("dir.oldNumber")}: {r.staffNumber}</span></>}</>;
}

function Inner(){
 const {t,lang}=useHr();
 const [q,setQ]=useState("");const [dept,setDept]=useState("");const [status,setStatus]=useState("");const [page,setPage]=useState(0);
 const [f,setF]=useState({number:"",given:"",family:"",dept:"",pos:"",hire:new Date().toISOString().slice(0,10),cls:"STANDARD"});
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
  ok?.((r as any).data);
 }
 const edit=(patch:Partial<typeof f>)=>{setF(x=>({...x,...patch}));key.current=newKey();setFailure(null);};
 const deptName=(code:string)=>(org.data?.departments??[]).find(d=>d.code===code)?.name||code;
 const positions=(org.data?.positions??[]).filter(p=>!f.dept||p.departmentId===f.dept);
 const numberOk=!f.number||/^[A-Z0-9_-]{1,32}$/.test(f.number)&&!/^[A-Z]{2,6}-[0-9]{6}-[0-9]$/.test(f.number);
 const onboardReason=!numberOk||!f.given.trim()||!f.family.trim()||!UUID_RE.test(f.dept)||!UUID_RE.test(f.pos)||!f.hire?t("disabled.input"):null;

 return <div className={styles.cols}>
  <section className={styles.panel} aria-label={t("dir.title")}>
   <div className={styles.filters}>
    <Field id="dr-q" label={t("dir.search")}><input id="dr-q" type="search" maxLength={80} value={q} onChange={e=>{setQ(e.target.value);setPage(0);}}/></Field>
    <Field id="dr-d" label={t("common.department")}><select id="dr-d" value={dept} onChange={e=>{setDept(e.target.value);setPage(0);}}>
     <option value="">{t("common.any")}</option>{(org.data?.departments??[]).map(d=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></Field>
   </div>
   <p className={styles.hint}>{t("dir.confidentialNote")}</p>
   <TabList idPrefix="dr-status" label={t("common.status")} active={status} onChange={x=>{setStatus(x);setPage(0);}}
    tabs={[{key:"",label:t("common.any"),count:all},...STATUSES.map(x=>({key:x as string,label:enumLabel(lang,"staff",x),count:counts[x]}))]}/>
   <TabPanel idPrefix="dr-status" tabKey={status} active>
   <div aria-busy={list.phase==="loading"}>
    {list.phase==="loading"&&!list.data&&<Loading/>}
    {list.phase==="failed"&&list.failure&&<FailureView failure={list.failure} onRetry={list.reload}/>}
    {list.data&&list.data.items.length===0&&list.phase!=="failed"&&<Empty/>}
    {list.data&&list.data.items.length>0&&list.phase!=="failed"&&<>
     <div className={styles.tableWrap}><table className={styles.table}>
      <thead><tr><th scope="col">{t("dir.col.name")}</th><th scope="col">{t("dir.col.number")}</th><th scope="col">{t("dir.col.dept")}</th><th scope="col">{t("dir.col.status")}</th><th scope="col">{t("dir.col.hire")}</th><th scope="col">{t("common.actions")}</th></tr></thead>
      <tbody>{list.data.items.map(r=><tr key={r.id}>
       <th scope="row">{r.familyName}, {r.givenName}{r.classification==="CONFIDENTIAL"&&<> <Badge tone="warn">{enumLabel(lang,"class",r.classification)}</Badge></>}</th>
       <td className={styles.mono}><StaffIdCell r={r}/></td><td>{deptName(r.departmentCode)} · {r.positionTitle}</td>
       <td><Badge tone={toneFor(r.status)}>{enumLabel(lang,"staff",r.status)}</Badge></td><td>{fmtDay(r.hireDate)}</td>
       <td><Link className={styles.link} href={`${screenPath("M24-S02")}?staffId=${r.id}`}><FolderOpen aria-hidden="true" className="icon-md"/>{t("dir.open")}</Link></td></tr>)}</tbody></table></div>
     <ul className={styles.cards}>{list.data.items.map(r=><li key={r.id} className={styles.card}>
      <strong>{r.familyName}, {r.givenName}</strong> <span className={styles.mono}><StaffIdCell r={r}/></span>
      <dl><dt>{t("dir.col.dept")}</dt><dd>{deptName(r.departmentCode)} · {r.positionTitle}</dd><dt>{t("dir.col.status")}</dt><dd><Badge tone={toneFor(r.status)}>{enumLabel(lang,"staff",r.status)}</Badge></dd><dt>{t("dir.col.hire")}</dt><dd>{fmtDay(r.hireDate)}</dd></dl>
      <Link className={styles.link} href={`${screenPath("M24-S02")}?staffId=${r.id}`}><FolderOpen aria-hidden="true" className="icon-md"/>{t("dir.open")}</Link></li>)}</ul>
     <Pager page={list.data.page} size={list.data.size} total={list.data.total} onPage={setPage}/></>}
   </div>
   </TabPanel>
  </section>

  <div>
   <ActionError failure={failure} onReload={()=>{setFailure(null);list.reload();}}/>
   {done&&<Notice>{done}</Notice>}
   {org.phase==="failed"&&org.failure&&<FailureView failure={org.failure} onRetry={org.reload}/>}
   <section className={styles.panel} aria-label={t("dir.onboard")}>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("dir.onboard")} columns={2}>
      <Field id="on-n" label={t("dir.oldNumber")} hint={t("dir.idHint")}><input id="on-n" className={styles.mono} value={f.number} maxLength={32} onChange={e=>edit({number:e.target.value.trim().toUpperCase()})}/></Field>
      <Field id="on-h" required label={t("dir.hire")}><input id="on-h" type="date" value={f.hire} onChange={e=>edit({hire:e.target.value})}/></Field>
      <Field id="on-g" required label={t("dir.given")}><input id="on-g" value={f.given} maxLength={120} onChange={e=>edit({given:e.target.value})}/></Field>
      <Field id="on-f" required label={t("dir.family")}><input id="on-f" value={f.family} maxLength={120} onChange={e=>edit({family:e.target.value})}/></Field>
      <Field id="on-d" required label={t("common.department")}><select id="on-d" value={f.dept} onChange={e=>edit({dept:e.target.value,pos:""})}>
       <option value="">—</option>{(org.data?.departments??[]).map(d=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></Field>
      <Field id="on-p" required label={t("common.position")}><select id="on-p" value={f.pos} onChange={e=>edit({pos:e.target.value})}>
       <option value="">—</option>{positions.map(p=><option key={p.id} value={p.id}>{p.title}</option>)}</select></Field>
      <Field id="on-c" label={t("dir.classification")}><select id="on-c" value={f.cls} onChange={e=>edit({cls:e.target.value})}>
       {["STANDARD","CONFIDENTIAL"].map(c=><option key={c} value={c}>{enumLabel(lang,"class",c)}</option>)}</select></Field>
     </FormSection>
     <div className={styles.actions}><ActionButton need={M24.staffManage} icon={UserPlus} tone="primary" label={t("dir.create")} reason={onboardReason} busy={busy}
      onClick={()=>void run(()=>call("POST","staff",{key:key.current,body:{staffNumber:f.number||null,givenName:f.given.trim(),familyName:f.family.trim(),departmentId:f.dept,positionId:f.pos,hireDate:f.hire,classification:f.cls,userRef:null}}),(created)=>{key.current=newKey();setF({...f,number:"",given:"",family:""});setDone(created?.staffId?t("dir.created").replace("{id}",created.staffId):t("dir.create"));})}/></div></form>
   </section>
   <section className={styles.panel} aria-label={t("dir.newDept")}>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("dir.newDept")} columns={2}>
     <OfferedOperationsPicker kind="SERVICE" lang={lang} id="nd-offered" onPick={(_x,name,code)=>setNd({code,name})}/>
     <Field id="nd-c" required label={t("dir.code")}><input id="nd-c" value={nd.code} maxLength={32} onChange={e=>setNd({...nd,code:e.target.value.trim().toUpperCase()})}/></Field>
     <Field id="nd-n" required label={t("dir.name")}><input id="nd-n" value={nd.name} maxLength={120} onChange={e=>setNd({...nd,name:e.target.value})}/></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.staffManage} icon={Plus} label={t("dir.addDept")} busy={busy} reason={/^[A-Z0-9_-]{1,32}$/.test(nd.code)&&nd.name.trim()?null:t("disabled.input")}
     onClick={()=>void run(()=>call("POST","departments",{body:{code:nd.code,name:nd.name.trim()}}),()=>{setNd({code:"",name:""});setDone(t("dir.addDept"));})}/></div></form>
    <form className="form-stack" noValidate onSubmit={e=>e.preventDefault()}><RequiredNote lang={lang}/><FormSection legend={t("dir.newPos")} columns={2}>
     <OfferedOperationsPicker kind="STAFF_TITLE" lang={lang} id="np-offered" onPick={(_x,name,code)=>setNp(v=>({...v,code,title:name.slice(0,120)}))}/>
     <Field id="np-c" required label={t("dir.code")}><input id="np-c" value={np.code} maxLength={32} onChange={e=>setNp({...np,code:e.target.value.trim().toUpperCase()})}/></Field>
     <Field id="np-t" required label={t("dir.posTitle")}><input id="np-t" value={np.title} maxLength={120} onChange={e=>setNp({...np,title:e.target.value})}/></Field>
     <Field id="np-d" required label={t("common.department")} wide><select id="np-d" value={np.dept} onChange={e=>setNp({...np,dept:e.target.value})}>
      <option value="">—</option>{(org.data?.departments??[]).map(d=><option key={d.id} value={d.id}>{d.name||d.code}</option>)}</select></Field>
    </FormSection>
    <div className={styles.actions}><ActionButton need={M24.staffManage} icon={Plus} label={t("dir.addPos")} busy={busy} reason={/^[A-Z0-9_-]{1,32}$/.test(np.code)&&np.title.trim()&&UUID_RE.test(np.dept)?null:t("disabled.input")}
     onClick={()=>void run(()=>call("POST","positions",{body:{code:np.code,title:np.title.trim(),departmentId:np.dept}}),()=>{setNp({code:"",title:"",dept:""});setDone(t("dir.addPos"));})}/></div></form>
   </section>
  </div>
 </div>;
}
export function Directory(){return <HrFrame screen="M24-S01" intro="dir.intro"><Inner/></HrFrame>;}

"use client";
/** One drawn list (9-hr.html, "the one list"): status chips, search and at most two filters, most urgent first, pages, charts, export and print. */
import {Download,Plus,Printer,Upload} from "lucide-react";
import {useRouter} from "next/navigation";
import {useMemo,useState} from "react";
import {areaOf,col,columnsOf,filtersOf,hasStaff,pick,statusOf,URGENCY} from "../../../lib/hr/people/model";
import {HR_PATH} from "../../../lib/hr/people/routes";
import {isConnected} from "../../../lib/hr/people/source";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {DwBar,DwCard,DwChips,DwEmpty,DwHead,DwPages,DwSelect,DwTable,DwWho} from "../dw/Dw";
import {Bars,Btn,Crumb,NotConnected,Pill} from "./blocks";
import {createSpec,mayCreate,ownReport} from "./forms";
import {payHref} from "../pay/routes";
import {usePeople} from "./Frame";
import {icon} from "./icons";
import {cellValue,exportCsv,statusLabel,useOrg,useRows} from "./lists";
import {M24} from "../ui";
import {WorkByJobSetting} from "../../signing/WorkByJobSetting";
import styles from "./people.module.css";

import {useModuleOn} from "../../../lib/app-shell/viewer-access";

/** Lists whose new entry is made on its own page: device files are read, checked and applied on the import screen, office supplies are asked
 *  with the stock request form, and a final settlement is worked out in Payroll. */
const SCREENS:Record<string,string>={"attendance-imports":screenPath("M24-S04"),stock:"/workforce/stock-requests/new",settlements:payHref("settlement")};
export function ListPage({listKey}:{listKey:string}){
 const c=col(listKey);
 if(!c)return <NotFound/>;
 return <Inner key={listKey} listKey={listKey}/>;
}
function NotFound(){const {t}=usePeople();return <DwHead title={t("List not found","Liste introuvable")} icon={icon("Folder")}/>;}

function Inner({listKey}:{listKey:string}){
 const c=col(listKey)!;
 const p=usePeople();const {t,lang,role}=p;
 const router=useRouter();
 const org=useOrg();
 const data=useRows(listKey);
 const connected=isConnected(listKey);
 const [tab,setTab]=useState("All");const [q,setQ]=useState("");const [f1,setF1]=useState("");const [f2,setF2]=useState("");const [sort,setSort]=useState("urgent");const [page,setPage]=useState(0);
 const cols=columnsOf(c),filters=filtersOf(c),who=hasStaff(c);
 const area=areaOf(listKey);
 // A record of the staff register is entered with the right to staff files; people raise their own requests from their own pages.
 // Everybody can report their own blood exposure or accident.
 const screen=SCREENS[listKey],screenOn=useModuleOn(listKey==="stock"?"M22":""); // office supplies are not asked while the stores are switched off
 const canCreate=screenOn&&(ownReport(listKey,role)||c.create.includes(role)&&(!!screen||mayCreate(c,role==="self",p.caps.can(M24.staffManage))));
 const open=()=>p.openForm(createSpec(c,{lang,t,role,openForm:p.openForm,say:p.say},{onDone:data.reload}));
 const view=useMemo(()=>{
  const lc=q.trim().toLowerCase();
  const fk=[filters[0]?.k,filters[1]?.k];
  const rows=data.rows.filter(r=>(tab==="All"||r.status===tab)
   &&(!f1||r.f[fk[0]!]===f1)&&(!f2||r.f[fk[1]!]===f2)
   &&(!lc||(r.ref+" "+(r.staffName??"")+" "+Object.values(r.f).join(" ")).toLowerCase().includes(lc)));
  const tone=(r:typeof rows[number])=>URGENCY[statusOf(c,r.status).tone];
  return rows.sort((a,b)=>sort==="new"?b.createdAt.localeCompare(a.createdAt):sort==="old"?a.createdAt.localeCompare(b.createdAt):sort==="name"?(a.staffName??a.ref).localeCompare(b.staffName??b.ref):tone(a)-tone(b)||b.createdAt.localeCompare(a.createdAt));
 },[data.rows,tab,q,f1,f2,sort,c,filters]);
 const pages=Math.max(1,Math.ceil(view.length/10)),shown=view.slice(Math.min(page,pages-1)*10,Math.min(page,pages-1)*10+10);
 const present=c.statuses.filter(s=>data.rows.some(r=>r.status===s.k));
 const chips=[{key:"All",label:t("All","Tous"),count:connected?data.rows.length:undefined},...(connected?present:c.statuses).map(s=>({key:s.k,label:s.l[lang==="fr"?1:0],count:connected?data.rows.filter(r=>r.status===s.k).length:undefined}))];
 const header=[t("Reference","Référence"),who?t("Employee","Employé"):t("Record","Fiche"),...cols.map(f=>pick(f.l,lang)),t("Status","Statut"),""];
 const values=(f:typeof filters[number],i:0|1)=>[...new Set(data.rows.map(r=>r.f[f.k]).filter(Boolean))].map(v=><option key={v} value={v}>{cellValue(f,v,lang,org)}</option>);
 const table=shown.map(r=>{
  const st=statusOf(c,r.status);
  return [<b key="r">{r.ref}</b>,r.staffName?<DwWho key="w" name={r.staffName} sub={r.staffNo} onOpen={r.staffId?()=>router.push(HR_PATH.file(r.staffId!)):undefined}/>:<b key="w">{r.staffName??r.ref}</b>,
   ...cols.map(f=>cellValue(f,r.f[f.k],lang,org)),<Pill key="s" tone={st.tone}>{st.l[lang==="fr"?1:0]}</Pill>,
   <Btn key="o" label={t("Open","Ouvrir")} icon={icon("Eye")} href={HR_PATH.record(listKey,r.id)}/>];
 });
 // Records per month they were entered, oldest first; a record without a date is not counted.
 const months=[...new Set(data.rows.map(r=>r.createdAt.slice(0,7)).filter(m=>/^\d{4}-\d{2}$/.test(m)))].sort().slice(-6).map((m):[string,number]=>[`${m.slice(5)}/${m.slice(0,4)}`,data.rows.filter(r=>r.createdAt.startsWith(m)).length]);
 const printRows=()=>p.openPreview({name:pick(c.title,lang),no:c.key.toUpperCase(),title:pick(c.title,lang).toUpperCase(),body:
  <><table><thead><tr>{header.slice(0,-1).map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{view.map(r=><tr key={r.id}><td>{r.ref}</td><td>{r.staffName??"—"}</td>{cols.map(f=><td key={f.k}>{cellValue(f,r.f[f.k],lang,org)}</td>)}<td>{statusLabel(c,r.status,lang)}</td></tr>)}</tbody></table>
  <p>{data.capped?t(`This list is not complete: ${view.length} printed, from the first ${data.rows.length} of ${data.total}.`,`Cette liste n’est pas complète : ${view.length} imprimés, parmi les ${data.rows.length} premiers sur ${data.total}.`):t(`Total: ${view.length}`,`Total : ${view.length}`)}</p></>});
 const exportRows=()=>exportCsv(c.key,[header.slice(0,-1),...view.map(r=>[r.ref,r.staffName??"",...cols.map(f=>cellValue(f,r.f[f.k],lang,org)),statusLabel(c,r.status,lang)])]);
 return <>
  {area&&<Crumb><a className="lnk" href={HR_PATH.area(area.id)}>{pick(area.title,lang)}</a> / {pick(c.title,lang)}</Crumb>}
  <DwHead title={pick(c.title,lang)} sub={pick(c.sub,lang)} icon={icon(c.icon)} acts={canCreate?(screen
   ?<Btn kind="p" label={listKey==="attendance-imports"?t("Open the import screen","Ouvrir l’écran d’import"):pick(c.createLabel??["New","Nouveau"],lang)} icon={listKey==="attendance-imports"?Upload:Plus} href={screen}/>
   :<Btn kind="p" label={pick(c.createLabel??["New","Nouveau"],lang)} icon={Plus} onClick={open}/>):undefined}/>
  {!connected&&<NotConnected c={c} what={t("No rows can be shown and nothing can be saved from this list.","Aucune ligne ne peut être montrée et rien ne peut être enregistré depuis cette liste.")}/>}
  {data.phase==="failed"&&<div className={`${styles.banner} ${styles.warn}`} role="alert"><b>{data.failure?.kind==="forbidden"?t("Your job cannot read this list.","Votre poste ne peut pas lire cette liste."):data.failure?.kind==="unauthorized"?t("Sign in again to read this list.","Reconnectez-vous pour lire cette liste."):`${pick(c.title,lang)}: ${t("the HR service did not answer.","le service RH n’a pas répondu.")}`}</b> <button type="button" className="lnk" onClick={data.reload}>{t("Try again","Réessayer")}</button></div>}
  {/* Decided by the director or by HR, not proposed in this list: the rule for working before a registration is recorded. */}
  {listKey==="hr-rules"&&<WorkByJobSetting lang={lang==="fr"?"fr":"en"}/>}
  <div className="listtools">
   <label className="fsel">{t("Sort","Trier")}<select value={sort} onChange={e=>{setSort(e.target.value);setPage(0);}}><option value="urgent">{t("Most urgent first","Urgents d’abord")}</option><option value="new">{t("Newest first","Récents d’abord")}</option><option value="old">{t("Oldest first","Anciens d’abord")}</option><option value="name">{t("By name","Par nom")}</option></select></label>
   <Btn label={t("Export","Exporter")} icon={Download} onClick={exportRows} disabled={!view.length} title={t("Nothing to export","Rien à exporter")}/>
   <Btn label={t("Print list","Imprimer la liste")} icon={Printer} onClick={printRows} disabled={!view.length} title={t("Nothing to print","Rien à imprimer")}/>
  </div>
  <div className="cx-card cx-list">
   <DwChips label={t("Status","Statut")} value={tab} onChange={k=>{setTab(k);setPage(0);}} chips={chips}/>
   <DwBar search={q} onSearch={v=>{setQ(v);setPage(0);}} searchLabel={t("Search this list","Chercher dans la liste")}
    filters={<>{filters.map((f,i)=><DwSelect key={f.k} label={pick(f.l,lang)} value={i?f2:f1} onChange={v=>{(i?setF2:setF1)(v);setPage(0);}}><option value="">{t("All","Tous")}</option>{values(f,i as 0|1)}</DwSelect>)}</>}
    count={connected?`${view.length} / ${data.rows.length}`:undefined}/>
   {data.phase==="loading"?<p className="fnote" role="status">{t("Loading…","Chargement…")}</p>:
    shown.length?<DwTable cols={header} rows={table} keys={shown.map(r=>r.id)} label={pick(c.title,lang)}/>:
    <DwEmpty>{connected?t("Nothing here.","Rien ici."):t("Not connected: no rows to show.","Non connecté : aucune ligne à montrer.")}</DwEmpty>}
   <DwPages page={Math.min(page,pages-1)} size={10} total={view.length} onPage={setPage} previous={t("Previous","Précédent")} next={t("Next","Suivant")}/>
   {data.capped&&<p className="fnote">{t(`The first ${data.rows.length} of ${data.total} are shown.`,`Les ${data.rows.length} premiers sur ${data.total} sont montrés.`)}</p>}
  </div>
  <div className="grid2">
   <DwCard title={t("By status","Par statut")}>{connected&&data.rows.length?<Bars rows={present.map(s=>[s.l[lang==="fr"?1:0],data.rows.filter(r=>r.status===s.k).length])}/>:<p className="fnote">{connected?t("Nothing to count.","Rien à compter."):t("Not connected: there is nothing to count.","Non connecté : il n’y a rien à compter.")}</p>}</DwCard>
   {who&&<DwCard title={t("By department","Par service")}>{connected&&data.rows.some(r=>r.f.dept)?<Bars rows={[...new Set(data.rows.map(r=>r.f.dept||"—"))].map((d):[string,number]=>[d,data.rows.filter(r=>(r.f.dept||"—")===d).length])}/>:<p className="fnote">{connected?(data.rows.length?t("The department is not kept with this list.","Le service n’est pas gardé avec cette liste."):t("Nothing to count.","Rien à compter.")):t("Not connected: there is nothing to count.","Non connecté : il n’y a rien à compter.")}</p>}</DwCard>}
   {/* 9-hr: lists without a person (plans, pay periods...) are drawn with "By month" beside "By status" (18 Dec 2026 guide audit). */}
   {!who&&<DwCard title={t("By month","Par mois")}>{months.length?<Bars rows={months}/>:<p className="fnote">{connected?t("Nothing to count.","Rien à compter."):t("Not connected: there is nothing to count.","Non connecté : il n’y a rien à compter.")}</p>}</DwCard>}
  </div>
  {c.docs.length>0&&<DwCard title={t("Documents","Documents")}><p className="fnote">{c.docs.map(d=>pick(d.name,lang)).join(" · ")}. {t("Open a record to preview and print its document.","Ouvrez une fiche pour prévisualiser et imprimer son document.")}</p></DwCard>}
 </>;
}

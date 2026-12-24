"use client";
import {Banknote,Boxes,Building2,ClipboardCheck,IdCard,Network,Printer,Stethoscope,Users,X} from "lucide-react";
import {useEffect,useMemo,useRef,useState} from "react";
import type {ComponentType} from "react";
import register from "../../lib/facility-configuration/facility-settings.json";
import type {Setting} from "../../lib/facility-configuration/facility-settings";
import type {Hierarchy} from "../../lib/facility-configuration/hierarchy";
import {ConsultationPoints} from "../consultation/ConsultationPoints";
import {ArrivalQuestions} from "../consultation/ArrivalQuestions";
import {HospitalAreasEditor} from "../hospital-areas/HospitalAreasEditor";
import {Badge,Field,StateMessage} from "../dashboards/kit";
import {AwaitingApproval,useApprovals} from "./AwaitingApproval";
import {FirstDayLink} from "./FirstDayLink";
import {GovernanceSettingsForm} from "./GovernanceSettingsForm";
import {HierarchySection} from "./HierarchySection";
import {ProfileSection,profileDirty,useHospitalProfile} from "./ProfileSection";
import {SettingGroups} from "./SettingsRegister";
import {ReceptionSettingsForm} from "./ReceptionSettingsForm";
import {AREA,SECTIONS,SECTION_OF,type Locale,type SectionKey} from "./text";
import styles from "./facility-configuration.module.css";

// The hospital profile values have their own forms; every other registered setting is listed in its section.
const SETTINGS=(register as unknown as Setting[]).filter(s=>!s.key.startsWith("m29.facilityProfile."));
const sectionOf=(s:Setting):SectionKey=>SECTION_OF[s.module]??"support";
const ICONS:Record<SectionKey,ComponentType<{"aria-hidden"?:boolean|"true"}>>={profile:Building2,structure:Network,identity:IdCard,clinical:Stethoscope,billing:Banknote,documents:Printer,users:Users,support:Boxes,approvals:ClipboardCheck};
const isSection=(v:string|null):v is SectionKey=>!!v&&(SECTIONS as string[]).includes(v);

/** The hospital settings area: an index of sections on one side, the open section on the other. Each section saves on its own. */
export function SettingsArea({tree,locale,reloadKey}:{tree:Hierarchy;locale:Locale;reloadKey:number}){
 const t=AREA[locale];
 const [active,setActive]=useState<SectionKey>("profile");
 const [query,setQuery]=useState("");
 const store=useHospitalProfile();
 const approvals=useApprovals(locale);
 const pane=useRef<HTMLElement>(null);
 useEffect(()=>{const asked=new URLSearchParams(window.location.search).get("section");if(isSection(asked))setActive(asked);},[]);
 const unsaved=SECTIONS.some(s=>profileDirty(store,s));
 useEffect(()=>{
  if(!unsaved)return;
  const warn=(e:BeforeUnloadEvent)=>{e.preventDefault();};
  window.addEventListener("beforeunload",warn);
  return ()=>window.removeEventListener("beforeunload",warn);
 },[unsaved]);
 // The page Refresh reads the profile and the approvals again; values being edited are kept.
 const first=useRef(true);
 const latest=useRef({store,approvals});
 useEffect(()=>{latest.current={store,approvals};});
 useEffect(()=>{
  if(first.current){first.current=false;return;}
  const now=latest.current;
  if(!(["profile","billing","documents"] as const).some(section=>now.store.dirty(section).length>0))void now.store.load();
  now.approvals.reload();
 },[reloadKey]);
 const open=(section:SectionKey)=>{
  setActive(section);setQuery("");
  const url=new URL(window.location.href);url.searchParams.set("section",section);window.history.replaceState(null,"",url);
  pane.current?.focus();
 };
 const q=query.trim().toLowerCase();
 const found=useMemo(()=>!q?[]:SETTINGS.filter(s=>(s.labelEn+" "+s.labelFr).toLowerCase().includes(q)),[q]);
 const own=useMemo(()=>SETTINGS.filter(s=>sectionOf(s)===active),[active]);
 const departments=useMemo(()=>tree.nodes.filter(n=>n.recordType.includes("DEPARTMENT")&&n.title).map(n=>n.title),[tree]);
 return <div className={styles.area}>
  <nav className={styles.index} aria-label={t.index}>
   <Field lang={locale} label={t.find}><input type="search" value={query} maxLength={80} autoComplete="off" onChange={e=>setQuery(e.target.value)}/></Field>
   <ul>{SECTIONS.map(section=>{
    const Icon=ICONS[section];
    const waiting=section==="approvals"?approvals.rows.length:0;
    return <li key={section}><button type="button" className={styles.indexItem} aria-current={!q&&active===section?"true":undefined} onClick={()=>open(section)}>
     <Icon aria-hidden="true"/><strong>{t[section]}</strong>
     {(profileDirty(store,section)||waiting>0)&&<span className={styles.indexMeta}>
      {profileDirty(store,section)&&<Badge tone="warning">{t.changed}</Badge>}
      {waiting>0&&<Badge tone="info">{waiting} {t.waiting}</Badge>}</span>}
    </button></li>;
   })}</ul>
   <FirstDayLink lang={locale}/>
  </nav>
  <section ref={pane} tabIndex={-1} className={styles.section} aria-labelledby="m29-section-title" data-section={q?"search":active}>
   {q?<>
    <div className={styles.sectionHead}><h2 id="m29-section-title">{t.results}</h2>
     <button type="button" className="button-secondary" onClick={()=>setQuery("")}><X aria-hidden="true"/>{t.clearSearch}</button></div>
    {found.length===0?<StateMessage kind="empty" message={t.noResults}/>:<SettingGroups key={q} settings={found} locale={locale}/>}
   </>:<>
    <div><div className={styles.sectionHead}><h2 id="m29-section-title">{t[active]}</h2>{profileDirty(store,active)&&<Badge tone="warning">{t.changed}</Badge>}</div>
     <p className={styles.note}>{t[(active+"Note") as `${SectionKey}Note`]}</p></div>
    {(active==="profile"||active==="billing"||active==="documents")&&<ProfileSection key={active} section={active} locale={locale} store={store}/>}
    {active==="structure"&&<><HierarchySection tree={tree} locale={locale}/>
     <ConsultationPoints locale={locale} departments={departments}/>
     <ArrivalQuestions locale={locale}/>
     <HospitalAreasEditor locale={locale}/></>}
    {/* Reception desk settings (m01.reception.*) are written together with their version, so they have their own small form. */}
    {active==="identity"&&<ReceptionSettingsForm locale={locale}/>}
    {/* The clinical review settings (m30.*) are saved together with their version, by the administrators who hold that right. */}
    {active==="clinical"&&<GovernanceSettingsForm locale={locale}/>}
    {active==="approvals"?<AwaitingApproval locale={locale} approvals={approvals}/>:
     active==="profile"?null:<SettingGroups key={active} settings={own} locale={locale}/>}
   </>}
  </section>
 </div>;
}

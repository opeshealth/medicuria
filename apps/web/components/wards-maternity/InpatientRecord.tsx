"use client";
/**
 * The drawn inpatient record of 14-wards-maternity.html (profile, ten record tabs, their cards, buttons, forms and printed documents)
 * and the drawn Ward settings page. Driven by ward-record-spec.ts. No inpatient-stay, care-plan, fluid or discharge-plan service exists yet,
 * so every card shows its drawn columns with "Not connected: <reason>" and every form opens with its fields but cannot be saved.
 * Nothing here invents a patient, a reading or a dose.
 */
import {useEffect,useState} from "react";
import {ArrowLeft,BedDouble,Check,Lock,Settings,Users,X} from "lucide-react";
import Link from "next/link";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {Card,Empty,Head,Table} from "../drawn-work/DrawnWork";
import {Crumb,FormDialog,Kv,NotConnected,PTabs,Profile,Stack,type L} from "../drawn-work/DrawnKit";
import {PRINT_ICON as Printer,RECORD_TABS,WARD_SETTINGS,recordForm,tr} from "./ward-record-spec";
import {WardShell} from "./WardShell";
import {bff,uuid} from "../../lib/clinical-bff";
import {nursingCall} from "../../lib/nursing/client";
import {medicationCall} from "../../lib/dose-administration/client";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {PrintListButton,RetireRuleButton,WardFormButton} from "./WardDialogs";

const useL=():L=>{const [lang]=useShellLanguage();return lang==="fr"?"fr":"en";};

export function InpatientRecord({patient,bed,patientId,encounter}:{patient?:string;bed?:string;patientId?:string;encounter?:string}){
 const l=useL();
 const [tab,setTab]=useState("summary");
 const [form,setForm]=useState<string|null>(null);
 const T=RECORD_TABS.find(x=>x.key===tab)??RECORD_TABS[0];
 const read=useRecordTab(tab,patientId,encounter);
 const why=read.why?tr(l,read.why):tr(l,T.why);
 const idn=usePatientIdentities(patientId&&uuid.test(patientId)?[patientId]:[]);
 const name=patient||(patientId&&uuid.test(patientId)?patientLabel(idn[patientId],l):tr(l,["Patient not chosen","Patient non choisi"]));
 const dlg=form&&(()=>{const s=recordForm(form,l);return <FormDialog title={s.title} intro={s.intro} ok={s.ok} fields={s.fields} lang={l} close={tr(l,["Close","Fermer"])} notConnected={why} onClose={()=>setForm(null)}/>;})();
 return <div lang={l} data-ward-view="record"><WardShell>
  <Crumb label={tr(l,["Inpatients","Patients"])} here={name} href={screenPath("M04-S04")}/>
  <Profile initials={name.split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase()} name={name} line={(bed?tr(l,["Bed","Lit"])+" "+bed:"—")}/>
  <PTabs tabs={RECORD_TABS.map(x=>({key:x.key,label:tr(l,x.label),icon:x.icon}))} active={tab} onChange={setTab} label={tr(l,["Inpatient record","Dossier d’hospitalisation"])}/>
  <Stack>
   {!read.connected&&<NotConnected lang={l} why={why}/>}
   {T.key==="summary"&&<p className="cx-row"><WardFormButton k="action" l={l}/></p>}
   {T.cards.map((c,i)=><Card key={i} id={"rec-"+T.key+"-"+i} title={tr(l,c.title)}
     actions={c.actions?<div className="cx-row">{c.actions.map(a=><button key={a.form} type="button" className={a.primary?"button-primary b":"button-secondary b"} onClick={()=>setForm(a.form)}><a.icon aria-hidden="true"/>{tr(l,a.label)}</button>)}</div>:undefined}>
    {c.kv&&<Kv rows={c.kv.map(k=>[tr(l,k),"—"] as [string,string])}/>}
    {c.cols&&<Table caption={tr(l,c.title)} cols={c.cols.map(x=>tr(l,x))} rows={(read.cards[i]??[]).map((cells,k)=>({key:String(k),cells}))}/>}
    {c.docs&&<div className="cx-row">{c.docs.map(d=><button key={d.key} type="button" className="button-secondary b" disabled aria-disabled="true" title={why}><Printer aria-hidden="true"/>{tr(l,d.label)}</button>)}</div>}
    {!(read.cards[i]?.length)&&<Empty>{read.loading?tr(l,["Loading…","Chargement…"]):tr(l,c.empty)}</Empty>}
   </Card>)}
   {(T.key==="move"||T.key==="vitals"||T.key==="meds")&&<p className="cx-row"><Link className="button-secondary b" href={screenPath("M04-S04")+(bed?"?bed="+encodeURIComponent(bed):"")}><BedDouble aria-hidden="true"/>{tr(l,["Open the bed board","Ouvrir le tableau des lits"])}</Link></p>}
  </Stack>
  {dlg}
 </WardShell></div>;
}

type StayRow={patientId:string;encounterId:string;label:[string,string];at:string|null};
type StayRead=StayRow[]|"denied"|"unavailable"|null;
/** The two M04 lists behind the drawn pages: transfers awaiting the receiving ward (encounter worklist, awaiting=TRANSFER_ACCEPTANCE) and
 *  outcomes proposed and awaiting a second person (adt/outcomes). The server decides who is listed and refuses a viewer without the grant. */
function useStays(kind:"transfers"|"discharges"):StayRead{
 const [rows,setRows]=useState<StayRead>(null);
 useEffect(()=>{
  let live=true;
  void (async()=>{
   if(kind==="transfers"){
    const r=await bff<{items:{patientId:string;encounterId:string;updatedAt:string}[]}>("beds","GET","encounter-worklist-awaiting/transfer");
    if(!live)return;
    if(!r.ok){setRows(r.status===401||r.status===403?"denied":"unavailable");return;}
    setRows(Array.isArray(r.data?.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId))?r.data.items.map(x=>({patientId:x.patientId,encounterId:x.encounterId,label:["Waiting for the receiving ward","En attente du service d’accueil"],at:x.updatedAt??null})):"unavailable");
   }else{
    const r=await bff<{items:{patientId:string;encounterId:string;outcome:string;proposedAt:string}[]}>("beds","GET","outcomes-pending");
    if(!live)return;
    if(!r.ok){setRows(r.status===401||r.status===403?"denied":"unavailable");return;}
    setRows(Array.isArray(r.data?.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId))?r.data.items.map(x=>({patientId:x.patientId,encounterId:x.encounterId,label:OUTCOME_LABEL[x.outcome]??[x.outcome,x.outcome],at:x.proposedAt??null})):"unavailable");
   }
  })();
  return()=>{live=false;};
 },[kind]);
 return rows;
}
const LEFT_LABEL:Record<string,[string,string]>={DISCHARGED:["Discharged","Sorti"],LEFT_AGAINST_ADVICE:["Left against advice","Sorti contre avis"],DECEASED:["Deceased","Décédé"],ADMISSION_CANCELLED:["Admission cancelled","Admission annulée"]};
/** Stays ended in the hospital's "Left list days" window (facility setting m04.wards.leftListDays, V660; install default 30), then
 *  adt/outcomes-confirmed/{days} (bed:read). A setting that cannot be read falls back to the install default. */
function useLeft(on:boolean):StayRead{
 const [rows,setRows]=useState<StayRead>(null);
 useEffect(()=>{
  if(!on)return;let live=true;
  void bff<{leftListDays?:number}>("beds","GET","ward-list-settings").then(s=>{
  const d=s.ok&&Number.isInteger(s.data?.leftListDays)&&(s.data!.leftListDays as number)>=1&&(s.data!.leftListDays as number)<=90?s.data!.leftListDays as number:30;
  if(!live)return;
  return bff<{items:{patientId:string;encounterId:string;outcome:string;confirmedAt:string}[]}>("beds","GET","outcomes-confirmed/"+d).then(r=>{
   if(!live)return;
   if(!r.ok){setRows(r.status===401||r.status===403?"denied":"unavailable");return;}
   setRows(Array.isArray(r.data?.items)&&r.data.items.every(x=>uuid.test(x.patientId)&&uuid.test(x.encounterId))?r.data.items.map(x=>({patientId:x.patientId,encounterId:x.encounterId,label:LEFT_LABEL[x.outcome]??[x.outcome,x.outcome],at:x.confirmedAt??null})):"unavailable");
  });});
  return()=>{live=false;};
 },[on]);
 return rows;
}
const OUTCOME_LABEL:Record<string,[string,string]>={DISCHARGED:["Discharge to authorise","Sortie à autoriser"],LEFT_AGAINST_ADVICE:["Left against advice, to confirm","Sortie contre avis, à confirmer"],DECEASED:["Death, to confirm","Décès, à confirmer"],ADMISSION_CANCELLED:["Admission cancelled, to confirm","Admission annulée, à confirmer"]};

/** Drawn "Transfers" and "Discharges" list pages (patientTable): columns as drawn. Transfers awaiting acceptance and outcomes awaiting
 *  authorisation come from M04; the "Left" card lists outcomes confirmed in the hospital's "Left list days" window (m04.wards.leftListDays). */
export function WardStayList({kind}:{kind:"transfers"|"discharges"}){
 const l=useL();
 const cols=[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"],["",""]].map(x=>tr(l,x as [string,string]));
 const stays=useStays(kind);
 const list=Array.isArray(stays)?stays:[];
 const left=useLeft(kind==="discharges");
 const leftList=Array.isArray(left)?left:[];
 const who=usePatientIdentities([...list,...leftList].map(x=>x.patientId));
 const leftWhy=left==="denied"?tr(l,["your role may not read this list.","votre rôle ne peut pas lire cette liste."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."]);
 const readWhy=stays==="denied"?tr(l,["your role may not read this list.","votre rôle ne peut pas lire cette liste."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."]);
 const cards:[string,string][]=kind==="transfers"?[["Transfers","Transferts"]]:[["To authorise","À autoriser"],["Left","Sortis"]];
 const rowsOf=(src:StayRow[])=>src.map(x=>({key:x.encounterId,cells:["—",patientLabel(who[x.patientId],l),"—",tr(l,x.label),
  <Link key="o" className="button-open" href={"/workforce/wards/views/record?patientId="+x.patientId+"&encounter="+x.encounterId}><BedDouble aria-hidden="true"/>{tr(l,["Open","Ouvrir"])}</Link>]}));
 return <div lang={l} data-ward-view={kind}><WardShell>
  <Head variant="stock" icon={Users} title={tr(l,kind==="transfers"?["Transfers","Transferts"]:["Discharges","Sorties"])}
   sub={tr(l,kind==="transfers"?["A transfer happens when the receiving ward accepts.","Le transfert a lieu quand le service accepte."]:["Planned by one person, authorised by another.","Préparées par l’un, autorisées par l’autre."])}/>
  {(stays==="denied"||stays==="unavailable")&&<NotConnected lang={l} why={readWhy}/>}
  <p className="cx-row"><PrintListButton l={l} title={kind==="transfers"?["Transfers","Transferts"]:["Discharges","Sorties"]} cols={[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"]]}
   rows={Array.isArray(stays)?[...list,...leftList].map(x=>["—",patientLabel(who[x.patientId],l),"—",tr(l,x.label)]):undefined}/></p>
  {cards.map((c,i)=>{const live=i===0;const rows=rowsOf(live?list:leftList);const st=live?stays:left;
   return <Card key={i} id={kind+"-"+i} title={tr(l,c)}><Table caption={tr(l,c)} cols={cols} rows={rows}/>
    {!live&&(left==="denied"||left==="unavailable")&&<NotConnected lang={l} why={leftWhy}/>}
    {rows.length===0&&<Empty>{st===null?tr(l,["Loading…","Chargement…"]):tr(l,["Nothing to show.","Rien à afficher."])}</Empty>}</Card>;})}
 </WardShell></div>;
}

/** Drawn Ward settings (setupPage 'wards'): four sections; values are hospital settings, changed with a second person's approval. */
export function WardSettings(){
 const l=useL();
 const why=tr(l,["the ward settings are not yet read from or written to the facility settings service. Rounding hours per ward are set on the ward setup screen.","les paramètres des services ne sont pas encore lus ni écrits dans le service des paramètres. Les heures de tournée par service se règlent dans l’écran de configuration des services."]);
 return <div lang={l} data-ward-view="settings"><WardShell>
  <Head variant="stock" icon={Settings} title={tr(l,["Ward settings","Paramètres des services"])} sub={tr(l,["Chosen at installation; changed here afterwards. A second person approves.","Choisis à l’installation ; modifiables ici avec approbation."])}/>
  <NotConnected lang={l} why={why}/>
  <p className="cx-row"><WardFormButton k="rule" l={l}/><RetireRuleButton l={l}/></p>
  <Stack><LeftListDaysCard l={l}/><TaskRulesCard l={l}/>{WARD_SETTINGS.map(s=><Card key={s.id} id={"ws-"+s.id} title={tr(l,s.name)}>
   {s.desc&&<p className="fnote">{tr(l,s.desc)}</p>}
   <Kv rows={s.rows.map(r=>[tr(l,r.label),r.type==="lock"?<span key={r.k}><Lock aria-hidden="true"/> {tr(l,["Always on","Toujours actif"])}</span>:<span key={r.k}>—{r.unit?" "+r.unit:""}{r.help?<small> · {tr(l,r.help)}</small>:null}</span>] as [string,React.ReactNode])}/>
  </Card>)}</Stack>
  <p className="cx-row"><Link className="button-secondary b" href={screenPath("M04-S04")}><ArrowLeft aria-hidden="true"/>{tr(l,["Bed board","Tableau des lits"])}</Link></p>
 </WardShell></div>;
}

/** Facility setting m04.wards.leftListDays (V660): read with bed:read; an administrator (clinical:workflow_rules) stores a new version with a
 *  reason. The command id is fixed per open form, so a retry after a lost reply makes no duplicate; a change made meanwhile is refused (409). */
function LeftListDaysCard({l}:{l:L}){
 type V={leftListDays:number;defaultLeftListDays:number;min:number;max:number;version:number;changedAt:string|null};
 const [v,setV]=useState<V|"denied"|"unavailable"|null>(null);const [open,setOpen]=useState(false);const [cmd,setCmd]=useState("");const [n,setN]=useState(0);
 useEffect(()=>{let live=true;void bff<V>("beds","GET","ward-list-settings").then(r=>{if(!live)return;
  setV(r.ok&&Number.isInteger(r.data?.leftListDays)?r.data:r.status===401||r.status===403?"denied":"unavailable");});return()=>{live=false;};},[n]);
 const cur=typeof v==="object"&&v?v:null;
 return <Card id="ws-left-list" title={tr(l,["Discharges list","Liste des sorties"])}>
  <p className="fnote">{tr(l,["How many days of ended stays the ward Discharges page lists.","Nombre de jours de séjours terminés affichés sur la page Sorties."])}</p>
  {(v==="denied"||v==="unavailable")&&<NotConnected lang={l} why={v==="denied"?tr(l,["your role may not read this setting.","votre rôle ne peut pas lire ce paramètre."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."])}/>}
  <Kv rows={[[tr(l,["Days shown","Jours affichés"]),<span key="d">{cur?cur.leftListDays+" "+tr(l,["days","jours"]):"—"}{cur?<small> · {tr(l,["default","par défaut"])} {cur.defaultLeftListDays}{cur.version>0&&cur.changedAt?" · "+tr(l,["changed","modifié"])+" "+cur.changedAt.slice(0,10):""}</small>:null}</span>]]}/>
  {cur&&<p className="cx-row"><button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>{setCmd(crypto.randomUUID());setOpen(true);}}><Settings aria-hidden="true"/>{tr(l,["Change","Modifier"])}</button></p>}
  {open&&cur&&<FormDialog title={tr(l,["Discharges list","Liste des sorties"])} ok={tr(l,["Save","Enregistrer"])} close={tr(l,["Close","Fermer"])} lang={l} onClose={()=>setOpen(false)}
   fields={[{name:"days",label:tr(l,["Days shown (1 to 90)","Jours affichés (1 à 90)"]),type:"number",required:true},
    {name:"reason",label:tr(l,["Reason code (for example LOCAL_POLICY)","Code du motif (par exemple LOCAL_POLICY)"]),required:true}]}
   onSubmit={async f=>{
    const d=Number(f.days);if(!Number.isInteger(d)||d<cur.min||d>cur.max)return tr(l,["Enter a whole number from 1 to 90.","Saisissez un nombre entier de 1 à 90."]);
    const reason=(f.reason??"").trim().toUpperCase();if(!/^[A-Z][A-Z0-9_]{2,63}$/.test(reason))return tr(l,["Use capital letters, digits and _ (at least 3).","Utilisez des majuscules, chiffres et _ (au moins 3)."]);
    const r=await bff("beds","POST","ward-list-settings",{body:{commandId:cmd,leftListDays:d,reasonCode:reason,version:cur.version}});
    if(r.ok){setOpen(false);setN(x=>x+1);return null;}
    return r.status===403||r.status===401?tr(l,["Only an administrator may change this setting.","Seul un administrateur peut modifier ce paramètre."]):r.status===409?tr(l,["Someone changed this meanwhile; close and open again.","Quelqu’un l’a modifié entre-temps ; fermez et rouvrez."]):tr(l,["Not saved; try again.","Non enregistré ; réessayez."]);
   }}/>}
 </Card>;
}

/** Reads behind the record tabs, by the stay (patient and encounter ids from the address): observations (longitudinal read, per vital-sign
 *  code), the medication administration record (M07) and the stay's nursing tasks (M10). Each read is the existing service's own, so the
 *  server decides who may see what; a refusal or outage shows the drawn "Not connected" notice with its reason. Tabs without a read keep theirs. */
const VITALS=["8480-6","8462-4","8867-4","9279-1","8310-5","2708-6"] as const;
type TabRead={connected:boolean;loading:boolean;cards:Record<number,string[][]>;why?:[string,string]};
const hhmm=(iso:unknown)=>typeof iso==="string"&&iso.length>=16?iso.slice(0,10)+" "+iso.slice(11,16):"—";
function useRecordTab(tab:string,patientId?:string,encounter?:string):TabRead{
 const ids=!!patientId&&!!encounter&&uuid.test(patientId)&&uuid.test(encounter);
 const [st,setSt]=useState<TabRead>({connected:false,loading:false,cards:{}});
 useEffect(()=>{
  if(!ids||!["vitals","meds","plan"].includes(tab)){setSt({connected:false,loading:false,cards:{}});return;}
  let live=true;const p=patientId!.toLowerCase(),e=encounter!.toLowerCase();
  setSt({connected:true,loading:true,cards:{}});
  const fail=(status:number)=>live&&setSt({connected:false,loading:false,cards:{},why:status===401||status===403||status===404?["your role may not read this part of the record.","votre rôle ne peut pas lire cette partie du dossier."]:["the service did not answer; try again later.","le service n’a pas répondu ; réessayez plus tard."]});
  void (async()=>{
   if(tab==="vitals"){
    const by=new Map<string,Record<string,string>>();
    for(const code of VITALS){
     const r=await fetch("/api/clinical/longitudinal/"+p+"/"+e+"/observations?code="+encodeURIComponent(code)+"&limit=50",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}}).catch(()=>null);
     if(!r||r.status!==200){fail(r?.status??0);return;}
     const b=await r.json().catch(()=>null) as {patientId?:string;encounterId?:string;data?:{observations?:{value:string;unit:string;measuredAt:string;status:string}[]}}|null;
     if(!b||b.patientId!==p||b.encounterId!==e||!Array.isArray(b.data?.observations)){fail(503);return;}
     for(const o of b.data!.observations!){if(o.status==="ENTERED_IN_ERROR")continue;const k=hhmm(o.measuredAt);const row=by.get(k)??{};row[code]=o.value;by.set(k,row);}
    }
    const rows=[...by.entries()].sort((a,b)=>b[0].localeCompare(a[0])).map(([t,v])=>[t,v["8480-6"]||v["8462-4"]?(v["8480-6"]??"—")+"/"+(v["8462-4"]??"—"):"—",v["8867-4"]??"—",v["9279-1"]??"—",v["8310-5"]??"—",v["2708-6"]??"—","—"]);
    if(live)setSt({connected:true,loading:false,cards:{0:rows}});
   }else if(tab==="meds"){
    const r=await medicationCall<{doses?:{medication:string;medicationDisplay:string|null;doseValue:string|null;unit:string|null;route:string|null;scheduledAt:string|null;status:string;record:{occurredAt:string}|null}[]}>("GET","mar/"+p);
    if(!r.ok){fail(r.status);return;}
    const rows=(Array.isArray(r.data.doses)?r.data.doses:[]).map(d=>[d.medicationDisplay??d.medication,[d.doseValue,d.unit,d.route].filter(Boolean).join(" ")||"—",hhmm(d.scheduledAt),d.record?hhmm(d.record.occurredAt):d.status,""]);
    if(live)setSt({connected:true,loading:false,cards:{0:rows}});
   }else{
    const r=await nursingCall("GET","encounters/"+e+"/tasks",undefined,"limit=100");
    if(!r.ok){fail(r.status);return;}
    const list=Array.isArray(r.data.tasks)?(r.data.tasks as Record<string,unknown>[]):[];
    const rows=list.filter(x=>x&&typeof x==="object").map(x=>[String(x.description??x.categoryDisplay??"—"),hhmm(x.dueAt),String(x.status??"—"),""]);
    if(live)setSt({connected:true,loading:false,cards:{1:rows}});
   }
  })();
  return()=>{live=false;};
 },[tab,ids,patientId,encounter]);
 return st;
}

/** V661 ward task rules: every rule of the facility; a proposal is approved or declined by someone other than its author (the server refuses
 *  self-approval), an active rule is retired with the drawn confirmation. */
function TaskRulesCard({l}:{l:L}){
 type R={ruleId:string;categoryCode:string;minutesBeforeOverdue:number;critical:boolean;escalateAfterMinutes:number|null;secondNurseVerifies:boolean;policyReference:string;state:string;version:number};
 const [rows,setRows]=useState<R[]|"denied"|"unavailable"|null>(null);const [n,setN]=useState(0);const [msg,setMsg]=useState<string|null>(null);
 useEffect(()=>{const on=()=>setN(x=>x+1);window.addEventListener("ward-task-rules-changed",on);return()=>window.removeEventListener("ward-task-rules-changed",on);},[]);
 useEffect(()=>{let live=true;void bff<{rules?:R[]}>("beds","GET","ward-task-rules").then(r=>{if(!live)return;
  setRows(r.ok&&Array.isArray(r.data?.rules)?r.data.rules:r.status===401||r.status===403?"denied":"unavailable");});return()=>{live=false;};},[n]);
 const decide=async(x:R,decision:"APPROVE"|"DECLINE")=>{setMsg(null);
  const r=await bff("beds","POST","ward-task-rules/"+x.ruleId+"/decision",{body:{commandId:crypto.randomUUID(),version:x.version,decision}});
  if(r.ok){setN(k=>k+1);return;}
  setMsg(r.status===403?tr(l,["You cannot decide on your own proposal, or your role may not.","Vous ne pouvez pas décider de votre propre proposition, ou votre rôle ne le permet pas."]):r.status===409?tr(l,["The rule changed meanwhile.","La règle a changé entre-temps."]):tr(l,["Not saved; try again.","Non enregistré ; réessayez."]));};
 const STATE:Record<string,[string,string]>={PROPOSED:["Awaiting approval","En attente d’approbation"],ACTIVE:["Active","Active"],DECLINED:["Declined","Refusée"],RETIRED:["Retired","Retirée"]};
 const list=Array.isArray(rows)?rows:[];
 return <Card id="ws-task-rules" title={tr(l,["Task rules","Règles de tâches"])}>
  {(rows==="denied"||rows==="unavailable")&&<NotConnected lang={l} why={rows==="denied"?tr(l,["your role may not read the task rules.","votre rôle ne peut pas lire les règles."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."])}/>}
  {msg&&<p className="fnote" role="alert">{msg}</p>}
  <Table caption={tr(l,["Task rules","Règles de tâches"])} cols={[tr(l,["Category","Catégorie"]),tr(l,["Overdue after","Retard après"]),tr(l,["Escalation","Alerte"]),tr(l,["Second nurse","Second infirmier"]),tr(l,["Policy","Politique"]),tr(l,["State","État"]),""]}
   rows={list.map(x=>({key:x.ruleId,cells:[x.categoryCode,x.minutesBeforeOverdue+" min",x.critical&&x.escalateAfterMinutes?x.escalateAfterMinutes+" min":"—",x.secondNurseVerifies?tr(l,["Yes","Oui"]):tr(l,["No","Non"]),x.policyReference,tr(l,STATE[x.state]??[x.state,x.state]),
    x.state==="PROPOSED"?<span key="a" className="cx-row"><button type="button" className="button-secondary b" onClick={()=>void decide(x,"APPROVE")}><Check aria-hidden="true"/>{tr(l,["Approve","Approuver"])}</button><button type="button" className="button-secondary b" onClick={()=>void decide(x,"DECLINE")}><X aria-hidden="true"/>{tr(l,["Decline","Refuser"])}</button></span>
    :x.state==="ACTIVE"?<RetireRuleButton key="r" l={l} rule={{ruleId:x.ruleId,version:x.version}} onDone={()=>setN(k=>k+1)}/>:""]}))}/>
  {rows!==null&&list.length===0&&<Empty>{tr(l,["No rule yet.","Aucune règle."])}</Empty>}
 </Card>;
}

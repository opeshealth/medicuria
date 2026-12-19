"use client";
/**
 * The drawn inpatient record of 14-wards-maternity.html (profile, ten record tabs, their cards, buttons, forms and printed documents)
 * and the drawn Ward settings page. Driven by ward-record-spec.ts. No inpatient-stay, care-plan, fluid or discharge-plan service exists yet,
 * so every card shows its drawn columns with "Not connected: <reason>" and every form opens with its fields but cannot be saved.
 * Nothing here invents a patient, a reading or a dose.
 */
import {useEffect,useState} from "react";
import {ArrowLeft,BedDouble,Lock,Settings,Users} from "lucide-react";
import Link from "next/link";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {Card,Empty,Head,Table} from "../drawn-work/DrawnWork";
import {Crumb,FormDialog,Kv,NotConnected,PTabs,Profile,Stack,type L} from "../drawn-work/DrawnKit";
import {PRINT_ICON as Printer,RECORD_TABS,WARD_SETTINGS,recordForm,tr} from "./ward-record-spec";
import {WardShell} from "./WardShell";
import {bff,uuid} from "../../lib/clinical-bff";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {PrintListButton,RetireRuleButton,WardFormButton} from "./WardDialogs";

const useL=():L=>{const [lang]=useShellLanguage();return lang==="fr"?"fr":"en";};

export function InpatientRecord({patient,bed}:{patient?:string;bed?:string}){
 const l=useL();
 const [tab,setTab]=useState("summary");
 const [form,setForm]=useState<string|null>(null);
 const T=RECORD_TABS.find(x=>x.key===tab)??RECORD_TABS[0];
 const why=tr(l,T.why);
 const name=patient||tr(l,["Patient not chosen","Patient non choisi"]);
 const dlg=form&&(()=>{const s=recordForm(form,l);return <FormDialog title={s.title} intro={s.intro} ok={s.ok} fields={s.fields} lang={l} close={tr(l,["Close","Fermer"])} notConnected={why} onClose={()=>setForm(null)}/>;})();
 return <div lang={l} data-ward-view="record"><WardShell>
  <Crumb label={tr(l,["Inpatients","Patients"])} here={name} href={screenPath("M04-S04")}/>
  <Profile initials={name.split(/\s+/).map(x=>x[0]).join("").slice(0,2).toUpperCase()} name={name} line={(bed?tr(l,["Bed","Lit"])+" "+bed:"—")}/>
  <PTabs tabs={RECORD_TABS.map(x=>({key:x.key,label:tr(l,x.label),icon:x.icon}))} active={tab} onChange={setTab} label={tr(l,["Inpatient record","Dossier d’hospitalisation"])}/>
  <Stack>
   <NotConnected lang={l} why={why}/>
   {T.key==="summary"&&<p className="cx-row"><WardFormButton k="action" l={l}/></p>}
   {T.cards.map((c,i)=><Card key={i} id={"rec-"+T.key+"-"+i} title={tr(l,c.title)}
     actions={c.actions?<div className="cx-row">{c.actions.map(a=><button key={a.form} type="button" className={a.primary?"button-primary b":"button-secondary b"} onClick={()=>setForm(a.form)}><a.icon aria-hidden="true"/>{tr(l,a.label)}</button>)}</div>:undefined}>
    {c.kv&&<Kv rows={c.kv.map(k=>[tr(l,k),"—"] as [string,string])}/>}
    {c.cols&&<Table caption={tr(l,c.title)} cols={c.cols.map(x=>tr(l,x))} rows={[]}/>}
    {c.docs&&<div className="cx-row">{c.docs.map(d=><button key={d.key} type="button" className="button-secondary b" disabled aria-disabled="true" title={why}><Printer aria-hidden="true"/>{tr(l,d.label)}</button>)}</div>}
    <Empty>{tr(l,c.empty)}</Empty>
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
const OUTCOME_LABEL:Record<string,[string,string]>={DISCHARGED:["Discharge to authorise","Sortie à autoriser"],LEFT_AGAINST_ADVICE:["Left against advice, to confirm","Sortie contre avis, à confirmer"],DECEASED:["Death, to confirm","Décès, à confirmer"],ADMISSION_CANCELLED:["Admission cancelled, to confirm","Admission annulée, à confirmer"]};

/** Drawn "Transfers" and "Discharges" list pages (patientTable): columns as drawn. Transfers awaiting acceptance and outcomes awaiting
 *  authorisation come from M04; the "Left" card stays Not connected (no list of confirmed outcomes is served). */
export function WardStayList({kind}:{kind:"transfers"|"discharges"}){
 const l=useL();
 const cols=[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"],["",""]].map(x=>tr(l,x as [string,string]));
 const stays=useStays(kind);
 const list=Array.isArray(stays)?stays:[];
 const who=usePatientIdentities(list.map(x=>x.patientId));
 const leftWhy=tr(l,["no service lists the stays that have already ended.","aucun service ne liste encore les séjours terminés."]);
 const readWhy=stays==="denied"?tr(l,["your role may not read this list.","votre rôle ne peut pas lire cette liste."]):tr(l,["the bed service did not answer; try again later.","le service des lits n’a pas répondu ; réessayez plus tard."]);
 const cards:[string,string][]=kind==="transfers"?[["Transfers","Transferts"]]:[["To authorise","À autoriser"],["Left","Sortis"]];
 const rowsOf=()=>list.map(x=>({key:x.encounterId,cells:["—",patientLabel(who[x.patientId],l),"—",tr(l,x.label),
  <Link key="o" className="button-open" href={screenPath("M04-S04")}><BedDouble aria-hidden="true"/>{tr(l,["Open","Ouvrir"])}</Link>]}));
 return <div lang={l} data-ward-view={kind}><WardShell>
  <Head variant="stock" icon={Users} title={tr(l,kind==="transfers"?["Transfers","Transferts"]:["Discharges","Sorties"])}
   sub={tr(l,kind==="transfers"?["A transfer happens when the receiving ward accepts.","Le transfert a lieu quand le service accepte."]:["Planned by one person, authorised by another.","Préparées par l’un, autorisées par l’autre."])}/>
  {(stays==="denied"||stays==="unavailable")&&<NotConnected lang={l} why={readWhy}/>}
  <p className="cx-row"><PrintListButton l={l} title={kind==="transfers"?["Transfers","Transferts"]:["Discharges","Sorties"]} cols={[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"]]}/></p>
  {cards.map((c,i)=>{const live=i===0;const rows=live?rowsOf():[];
   return <Card key={i} id={kind+"-"+i} title={tr(l,c)}><Table caption={tr(l,c)} cols={cols} rows={rows}/>
    {!live&&<NotConnected lang={l} why={leftWhy}/>}
    {rows.length===0&&<Empty>{live&&stays===null?tr(l,["Loading…","Chargement…"]):tr(l,["Nothing to show.","Rien à afficher."])}</Empty>}</Card>;})}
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
  <Stack>{WARD_SETTINGS.map(s=><Card key={s.id} id={"ws-"+s.id} title={tr(l,s.name)}>
   {s.desc&&<p className="fnote">{tr(l,s.desc)}</p>}
   <Kv rows={s.rows.map(r=>[tr(l,r.label),r.type==="lock"?<span key={r.k}><Lock aria-hidden="true"/> {tr(l,["Always on","Toujours actif"])}</span>:<span key={r.k}>—{r.unit?" "+r.unit:""}{r.help?<small> · {tr(l,r.help)}</small>:null}</span>] as [string,React.ReactNode])}/>
  </Card>)}</Stack>
  <p className="cx-row"><Link className="button-secondary b" href={screenPath("M04-S04")}><ArrowLeft aria-hidden="true"/>{tr(l,["Bed board","Tableau des lits"])}</Link></p>
 </WardShell></div>;
}

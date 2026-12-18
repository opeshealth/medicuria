"use client";
/**
 * The drawn inpatient record of 14-wards-maternity.html (profile, ten record tabs, their cards, buttons, forms and printed documents)
 * and the drawn Ward settings page. Driven by ward-record-spec.ts. No inpatient-stay, care-plan, fluid or discharge-plan service exists yet,
 * so every card shows its drawn columns with "Not connected: <reason>" and every form opens with its fields but cannot be saved.
 * Nothing here invents a patient, a reading or a dose.
 */
import {useState} from "react";
import {ArrowLeft,BedDouble,Lock,Settings,Users} from "lucide-react";
import Link from "next/link";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {Card,Empty,Head,Table} from "../drawn-work/DrawnWork";
import {Crumb,FormDialog,Kv,NotConnected,PTabs,Profile,Stack,type L} from "../drawn-work/DrawnKit";
import {PRINT_ICON as Printer,RECORD_TABS,WARD_SETTINGS,recordForm,tr} from "./ward-record-spec";
import {WardShell} from "./WardShell";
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

/** Drawn "Transfers" and "Discharges" list pages (patientTable): columns as drawn, Not connected until an inpatient-stay list exists. */
export function WardStayList({kind}:{kind:"transfers"|"discharges"}){
 const l=useL();
 const cols=[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"],["",""]].map(x=>tr(l,x as [string,string]));
 const why=tr(l,["no service lists inpatient stays with their transfer or discharge state yet.","aucun service ne liste encore les séjours avec leur état de transfert ou de sortie."]);
 const cards:[string,string][]=kind==="transfers"?[["Transfers","Transferts"]]:[["To authorise","À autoriser"],["Left","Sortis"]];
 return <div lang={l} data-ward-view={kind}><WardShell>
  <Head variant="stock" icon={Users} title={tr(l,kind==="transfers"?["Transfers","Transferts"]:["Discharges","Sorties"])}
   sub={tr(l,kind==="transfers"?["A transfer happens when the receiving ward accepts.","Le transfert a lieu quand le service accepte."]:["Planned by one person, authorised by another.","Préparées par l’un, autorisées par l’autre."])}/>
  <NotConnected lang={l} why={why}/>
  <p className="cx-row"><PrintListButton l={l} title={kind==="transfers"?["Transfers","Transferts"]:["Discharges","Sorties"]} cols={[["Bed","Lit"],["Patient","Patient"],["Alerts","Alertes"],["State","État"]]}/></p>
  {cards.map((c,i)=><Card key={i} id={kind+"-"+i} title={tr(l,c)}><Table caption={tr(l,c)} cols={cols} rows={[]}/><Empty>{tr(l,["Nothing to show.","Rien à afficher."])}</Empty></Card>)}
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

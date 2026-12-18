"use client";
/**
 * Sterilisation (CSSD) pages of the drawing 13-theatre.html: Instrument sets, Steriliser cycles, Sterilisers, one set and one cycle, with their
 * forms (New set, Start a cycle, Daily test, Take out of service, Biological test, Recall this load). No service stores instrument sets,
 * cycles or sterilisers yet, so every page keeps its drawn place: the drawn columns, chips and cards, one honest "Not connected" line with the
 * reason, and forms that show their fields but cannot be saved. Nothing is read, nothing is made up, nothing pretends to save.
 * The contract sketches are in docs/drawings/contracts-needed/13-theatre.yaml.
 */
import {Activity,Box,CheckCheck,Download,Flame,Plus,PlayCircle,Printer,TriangleAlert,Wrench} from "lucide-react";
import {useState,type ReactNode} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {Card,Empty,Head,Table,cx,type Chip} from "../drawn-work/DrawnWork";
import {Crumb,FormDialog,Grid2,ListShell,NotConnected,Stack,pick,type FieldSpec,type L} from "../drawn-work/DrawnKit";
import {w13} from "../drawn-work/words13";
import {TheatreShell} from "./TheatreShell";
import {THEATRE_ROUTES} from "./theatre-routes";

export type CssdView="sets"|"cycles"|"sterilisers";
const why=(lang:L)=>pick(lang,"The hospital has no sterilisation service installed yet, so no instrument set, steriliser cycle or test can be shown or recorded here.","L'hôpital n'a pas encore de service de stérilisation installé : aucune boîte, aucun cycle ni aucun test ne peut être affiché ou enregistré ici.");

type FormKey="newSet"|"startCycle"|"dailyTest"|"outOfService"|"bioTest"|"recall";
const formSpec=(k:FormKey,lang:L):{title:string;ok:string;fields:FieldSpec[]}=>{
 const w=(s:string)=>w13(lang,s);
 switch(k){
  case "newSet":return {title:w("New set"),ok:w("Save"),fields:[{name:"name",label:w("Name"),required:true},{name:"pieces",label:w("Number of pieces"),type:"number",required:true,min:1}]};
  case "startCycle":return {title:w("Start a cycle"),ok:w("Start"),fields:[{name:"steriliser",label:w("Steriliser"),type:"select",required:true,options:[]},{name:"programme",label:w("Programme"),type:"select",required:true,options:[]}]};
  case "dailyTest":return {title:w("Daily test"),ok:w("Save"),fields:[{name:"result",label:w("Result"),type:"select",required:true,options:[["PASS",w("Pass")],["FAIL",w("Fail")]]}]};
  case "outOfService":return {title:w("Take out of service"),ok:w("Save"),fields:[{name:"found",label:w("What was found or repaired"),type:"textarea",required:true}]};
  case "bioTest":return {title:w("Biological test"),ok:w("Save"),fields:[{name:"steriliser",label:w("Steriliser"),type:"select",required:true,options:[]},{name:"result",label:w("Result"),type:"select",required:true,options:[["PASS",w("Pass")],["FAIL",w("Fail")]]}]};
  case "recall":return {title:w("Recall this load"),ok:w("Recall"),fields:[{name:"reason",label:w("Reason"),type:"textarea",required:true}]};
 }
};

const SET_STATES=["Issued to theatre","Sterile: ready","Used: to clean","Packed: to sterilise","Cleaned: to pack","In steriliser"];
const CYCLE_STATES=["Running","Released"];

function useQuery(){
 const [query,setQuery]=useState("");const [sort,setSort]=useState<"listed"|"name">("listed");const [chip,setChip]=useState("all");
 return {query,setQuery,sort,setSort,chip,setChip};
}

export function TheatreCssdScreen({view,id}:{view:CssdView|"set"|"cycle";id?:string}){
 const [lang]=useShellLanguage();const l:L=lang==="fr"?"fr":"en";const w=(s:string)=>w13(l,s);
 const [form,setForm]=useState<FormKey|null>(null);
 const q=useQuery();
 const reason=why(l);
 const labels={search:w("Search this list"),sort:w("Sort"),asListed:w("As listed"),byName:w("By name")};
 const exportBtn=<button type="button" className="button-secondary b" style={{minBlockSize:"var(--control-height)"}} disabled title={reason}><Download aria-hidden="true"/><span>{w("Export")}</span></button>;
 const printBtn=<button type="button" className="button-secondary b" style={{minBlockSize:"var(--control-height)"}} disabled title={reason}><Printer aria-hidden="true"/><span>{w("Print list")}</span></button>;
 const open=(k:FormKey,label:string,Icon:typeof Plus,primary?:boolean)=><button type="button" className={cx(primary?"button-primary":"button-secondary","b")} aria-haspopup="dialog" onClick={()=>setForm(k)}><Icon aria-hidden="true"/><span>{label}</span></button>;
 const dialog=form&&(()=>{const s=formSpec(form,l);return <FormDialog title={s.title} ok={s.ok} fields={s.fields} lang={l} close={w("Close")} notConnected={reason} onClose={()=>setForm(null)}/>;})();
 const chips=(items:string[]):Chip[]=>[{key:"all",label:w("All")},...items.map(s=>({key:s,label:w(s)}))];
 const frame=(children:ReactNode)=><div lang={l} data-theatre-cssd={view}><TheatreShell>{children}{dialog}</TheatreShell></div>;

 if(view==="sets")return frame(<>
  <Head variant="stock" icon={Box} title={w("Instrument sets")} sub={w("Each set from use back to sterile, traced to the patient.")} actions={open("newSet",w("New set"),Plus,true)}/>
  <ListShell {...q} onChip={q.setChip} onQuery={q.setQuery} onSort={q.setSort} chips={chips(SET_STATES)} chipsLabel={w("Instrument sets")} disabled shown={0} total={0} labels={labels} tools={<>{exportBtn}{printBtn}</>}>
   <Table caption={w("Instrument sets")} cols={[w("Set"),w("Pieces"),w("Cycle"),w("Sterile until"),w("State"),""]} rows={[]}/>
   <Empty>{reason}</Empty>
  </ListShell></>);
 if(view==="cycles")return frame(<>
  <Head variant="stock" icon={Flame} title={w("Steriliser cycles")} sub={w("Load, run, record the values and indicators, then a second person releases.")} actions={open("startCycle",w("Start a cycle"),PlayCircle,true)}/>
  <ListShell {...q} onChip={q.setChip} onQuery={q.setQuery} onSort={q.setSort} chips={chips(CYCLE_STATES)} chipsLabel={w("Steriliser cycles")} disabled shown={0} total={0} labels={labels} tools={<>{exportBtn}{printBtn}</>}>
   <Table caption={w("Steriliser cycles")} cols={[w("Cycle"),w("Steriliser"),w("Sets"),w("State"),""]} rows={[]}/>
   <Empty>{reason}</Empty>
  </ListShell></>);
 if(view==="sterilisers")return frame(<>
  <Head variant="stock" icon={Wrench} title={w("Sterilisers")} sub={w("Daily test before use; maintenance on date.")}/>
  <Card id="th-machines" title={w("Machines")} actions={<div className="cx-row">{open("dailyTest",w("Daily test"),Activity)}{open("outOfService",w("Take out of service"),Wrench)}</div>}>
   <Table caption={w("Machines")} cols={[w("Machine"),w("Daily test"),w("Maintenance due"),w("State"),""]} rows={[]}/>
   <Empty>{reason}</Empty>
  </Card>
  <Card id="th-bio" title={w("Biological tests (weekly)")} actions={open("bioTest",w("Record a test"),CheckCheck,true)}>
   <Table caption={w("Biological tests (weekly)")} cols={[w("Test"),w("Date"),w("Result"),w("By")]} rows={[]}/>
   <Empty>{reason}</Empty>
  </Card>
  <Card id="th-sthist" title={w("History")}><NotConnected lang={l} why={reason}/></Card></>);
 if(view==="set")return frame(<>
  <Crumb label={w("Instrument sets")} here={id??"—"} href={THEATRE_ROUTES.sets}/>
  <Head variant="stock" icon={Box} title={id??w("Instrument sets")} sub={reason} actions={<button type="button" className="button-secondary b" disabled title={reason}><Printer aria-hidden="true"/><span>{w("Print set label")}</span></button>}/>
  <Stack>
   <Card id="th-trace" title={w("Traceability")}><NotConnected lang={l} why={reason}/><div className="cx-row"><button type="button" className="button-secondary b" disabled title={reason}><Flame aria-hidden="true"/><span>{w("Open the cycle")}</span></button></div></Card>
   <Card id="th-used" title={w("Used for")}>
    <Table caption={w("Used for")} cols={[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State"),""]} rows={[]}/><Empty>{reason}</Empty></Card>
   <Card id="th-sethist" title={w("History")}><NotConnected lang={l} why={reason}/></Card>
  </Stack></>);
 return frame(<>
  <Crumb label={w("Steriliser cycles")} here={id??"—"} href={THEATRE_ROUTES.cycles}/>
  <Head variant="stock" icon={Flame} title={w("Cycle ")+(id??"")} sub={reason} actions={<>{open("recall",w("Recall this load"),TriangleAlert)}<button type="button" className="button-secondary b" disabled title={reason}><Printer aria-hidden="true"/><span>{w("Cycle record")}</span></button></>}/>
  <Stack>
   <Card id="th-values" title={w("Values and indicators")}><NotConnected lang={l} why={reason}/></Card>
   <Grid2>
    <Card id="th-load" title={w("Load")}><Table caption={w("Load")} cols={[w("Set"),w("State now"),""]} rows={[]}/><Empty>{reason}</Empty></Card>
    <Card id="th-patients" title={w("Patients who received a set from this load")}><Table caption={w("Patients who received a set from this load")} cols={[w("Time"),w("Patient"),w("Procedure"),w("Room"),w("State")]} rows={[]}/><Empty>{reason}</Empty></Card>
   </Grid2>
   <Card id="th-cyhist" title={w("History")}><NotConnected lang={l} why={reason}/></Card>
  </Stack></>);
}

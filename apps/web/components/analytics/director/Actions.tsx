/**
 * One page of the director's workspace (drawing 12). Action follow-up: the actions given, who has them, and when they are due.
 */
import {Check,Clock,ListChecks,Plus,Printer} from "lucide-react";
import {Btn,Chips,DocTable,Empty,Head,ListTools,NcTable,Pill,Table} from "../../dashboards/dw/dw";
import {Busy} from "../../statistics/ui";
import {PAGE,type DRow,dmy} from "./shared";
import type {Director} from "./context";

export function actionsPage(w:Director){
 const {tr,actions,sv,chip,personName,personLink,L,form_,setChip,listBar,markDone,exportList,doc}=w;
 const followWhy=tr("The actions could not be read.","Les actions n’ont pas pu être lues.");
 const fuAll=Array.isArray(actions)?actions:[],isLate=(x:DRow)=>x.state==="OPEN"&&x.late===true;
 const fuRows=sv("fu",fuAll.filter(x=>chip==="open"?x.state==="OPEN":chip==="late"?isLate(x):true),x=>String(x.title??""));
 const fuCols=[tr("Action","Action"),tr("Owner","Responsable"),tr("Due","Échéance"),""];
 const fuWord=(x:DRow)=>x.state==="DONE"?tr("Done","Fait"):isLate(x)?tr("Late","En retard"):tr("Open","Ouvert");
 const fuPlain=fuRows.map(x=>[String(x.title??""),personName(x.ownerId),dmy(x.dueOn),fuWord(x)]);
 return <>
  <Head icon={ListChecks} title={PAGE.followup[L]} sub={tr("What you asked people to do.","Ce que vous avez demandé.")}>
   <Btn primary icon={Plus} label={tr("New action","Nouvelle action")} onClick={form_("action")}/></Head>
  <div className="cx-card">
   <Chips label={PAGE.followup[L]} value={chip} onChange={setChip}
    items={[{id:"all",label:tr("All","Tous"),n:fuAll.length},{id:"open",label:tr("Open","Ouvert"),n:fuAll.filter(x=>x.state==="OPEN").length},
     {id:"late",label:tr("Late","En retard"),n:fuAll.filter(isLate).length}]}/>
   {listBar("fu",fuRows.length,fuAll.length)}
   {actions===null?<Busy/>
    :!Array.isArray(actions)?<NcTable cols={fuCols} why={followWhy}/>
    :fuRows.length===0?<Empty>{fuAll.length?tr("Nothing matches.","Rien ne correspond."):tr("No action given.","Aucune action confiée.")}</Empty>
    :<Table cols={fuCols}
     rows={fuRows.map(x=>({key:String(x.actionId),
      cells:[<><b>{String(x.question??x.title??"")}</b>{x.question!=null&&<small>{tr("Question asked","Question posée")}</small>}{x.doneNote!=null&&<small>{String(x.doneNote)}</small>}</>,personLink(x.ownerId),
       <span key="d" className="tnum">{dmy(x.dueOn)}{isLate(x)&&<> <Pill tone="urg" icon={Clock}>{tr("Late","En retard")}</Pill></>}</span>,
       x.state==="OPEN"?<Btn key="m" icon={Check} label={tr("Mark done","Marquer fait")} onClick={()=>markDone(x)}/>
        :<Pill key="s" tone="ok" icon={Check}>{tr("Done","Fait")}</Pill>]}))}/>}
  </div>
  <ListTools>{exportList("actions",[...fuCols.slice(0,3),tr("State","État")],fuPlain)}
   <Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!fuRows.length}
    onClick={()=>doc(PAGE.followup[L],<DocTable head={[...fuCols.slice(0,3),tr("State","État")]} rows={fuPlain}/>)}/></ListTools>
 </>;
}

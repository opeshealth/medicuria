"use client";
/** HR reports: the chosen period, for the hospital or one department, beside the period before; one line per department with the total. */
import {useMemo,useState} from "react";
import {Clock,LogOut,Palmtree,UserMinus,UserPlus,Users} from "lucide-react";
import {hrReport,type HrLine,type HrLists} from "../../lib/office-reports/hr";
import {DwSelect} from "../hr/dw/Dw";
import {Figures,PeriodBar,SheetCard,paperFigures,periodWords,useOfficePeriod,type Figure,type Sheet} from "./OfficeReports";
import {OW,type Lang} from "./words";

/** state of each list: read, still being read, refused or failed, or only its first part. */
export type ListState="ready"|"loading"|"none"|"cut";
export type HrStates={people:ListState;exits:ListState;leave:ListState;absences:ListState;overtime:ListState};

export function HrPeriod({lists,states,lang}:{lists:HrLists;states:HrStates;lang:Lang}){
 const fr=lang==="fr",w=OW[lang],period=useOfficePeriod("month"),{range}=period,[dept,setDept]=useState("");
 const depts=useMemo(()=>[...new Set(lists.people.filter(p=>!p.left).map(p=>p.dept))].filter(Boolean).sort((a,b)=>a.localeCompare(b)),[lists.people]);
 const r=useMemo(()=>range?hrReport(lists,range,dept):null,[lists,range?.from,range?.to,dept]); // eslint-disable-line react-hooks/exhaustive-deps
 /* Which list each column is counted from; joined and left stand on the staff file and on the departures. */
 const cols:{k:keyof HrLine;of:keyof HrStates;label:string;icon:typeof Users}[]=[{k:"staff",of:"people",label:fr?"Personnel aujourd’hui":"Staff today",icon:Users},{k:"joined",of:"people",label:fr?"Arrivées":"Joined",icon:UserPlus},{k:"left",of:"exits",label:fr?"Départs":"Left",icon:LogOut},
  {k:"leave",of:"leave",label:fr?"Congés approuvés":"Approved leave",icon:Palmtree},{k:"absences",of:"absences",label:fr?"Retards et absences":"Lateness and absences",icon:UserMinus},{k:"hours",of:"overtime",label:fr?"Heures supplémentaires":"Overtime hours",icon:Clock}];
 const show=(n:number)=>new Intl.NumberFormat(fr?"fr-FR":"en-GB").format(n);
 const value=(s:ListState,n:number)=>s==="loading"?"…":s==="none"?"—":s==="cut"?(fr?`${show(n)} ou plus`:`${show(n)} or more`):show(n);
 const sheet:Sheet={title:fr?"Personnel par service":"Staff by department",cols:[fr?"Service":"Department",...cols.map(c=>c.label)],
  rows:(r?.lines??[]).map(l=>[l.dept,...cols.map(c=>value(states[c.of],l.line[c.k]))]),total:r?[w.total,...cols.map(c=>value(states[c.of],r.now[c.k]))]:undefined};
 const cut=cols.some(c=>states[c.of]==="cut"),none=[...new Set(cols.filter(c=>states[c.of]==="none").map(c=>c.label))];
 const NOTE=fr?"Congés approuvés dont un jour au moins tombe dans la période ; départs clôturés ; heures supplémentaires demandées ou faites, sans celles refusées ou annulées.":"Approved leave with at least one day in the period; closed departures; overtime asked for or worked, without what was refused or cancelled.";
 const notRead=(fr?"Non lu, donc non compté : ":"Not read, so not counted: ")+none.join(", ")+".";
 const figures:Figure[]=!r?[]:cols.map(c=>{const st=states[c.of],plain=st==="ready"&&c.k!=="staff";return {icon:c.icon,label:c.label,value:value(st,r.now[c.k]),now:plain?r.now[c.k]:undefined,was:plain?r.was[c.k]:undefined,show,
    sub:st==="none"?(fr?"Non lu":"Not read"):undefined};});
 sheet.figures=paperFigures(figures,lang);sheet.notes=[...(cut?[w.cut]:[]),...(none.length?[notRead]:[]),NOTE];
 return <>
  <PeriodBar period={period} lang={lang}/>
  <div className="cx-card"><DwSelect label={fr?"Service":"Department"} value={dept} onChange={setDept}><option value="">{fr?"Tous les services":"All departments"}</option>{depts.map(d=><option key={d} value={d}>{d}</option>)}</DwSelect></div>
  {r&&range&&<><Figures lang={lang} items={figures}/>
   <SheetCard sheet={sheet} period={(dept?dept+" · ":"")+periodWords(range,lang)} lang={lang} empty={states.people==="loading"?w.loading:undefined}>
    {cut&&<p className="fnote">{w.cut}</p>}
    {none.length>0&&<p className="fnote">{notRead}</p>}
    <p className="fnote">{NOTE}</p></SheetCard></>}
 </>;
}

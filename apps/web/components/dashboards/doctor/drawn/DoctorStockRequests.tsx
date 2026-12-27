"use client";
/**
 * Stock requests, exactly as drawn (2-doctor.html, item under Help, the department request page, 13 Dec 2026): the head "Stock requests" with
 * "<department> / doctor · requests sent to the stock office", Back to my workspace, New request, the ten state chips with their counts, the
 * search and the list.
 *
 * Rows come from the M22 department stock request service (GET /api/v1/operations/M22/stores/requests?scope=mine through the operations
 * proxy, lib/stock-requests/api). New request and each row open the department request pages (/workforce/stock-requests), where the server
 * checks unit membership. A refusal or failure is said as such, never as an empty list.
 */
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {ArrowLeft,ArrowRight,CalendarDays,Hash,ListChecks,MousePointerClick,Package,Plus,Tag} from "lucide-react";
import {serviceWords} from "../../../../lib/service-words";
import {failure,listRequests,type RequestStatus,type StockRequestSummary} from "../../../../lib/stock-requests/api";
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {Btn,Head,Page,RowActs,Table,cx,matches,useLang,type Lang} from "./Kit";

const STATES={en:["All","Draft","Submitted","Approved","Picking","Issued","Part issued","Received","Rejected","Cancelled"],fr:["Toutes","Brouillon","Envoyée","Approuvée","En préparation","Délivrée","Délivrée en partie","Reçue","Refusée","Annulée"]};
/** The chip's statuses, in the drawn order (All first). HEAD_APPROVAL is still on its way to the office, so it counts as Submitted. */
const CHIP_STATUS:readonly(readonly RequestStatus[]|null)[]=[null,["DRAFT"],["HEAD_APPROVAL","SUBMITTED"],["APPROVED"],["PICKED"],["ISSUED"],["PART_ISSUED"],["RECEIVED"],["REJECTED"],["CANCELLED"]];
const DEPT_BASE="/workforce/stock-requests";
const TEXT={
 en:{title:"Stock requests",line:"Doctor · requests sent to the stock office",back:"Back to my workspace",add:"New request",states:"Status",search:"Search number, item or reason",
  none:"Stock requests could not be read. This does not mean there are none.",denied:"Your account cannot read department stock requests.",
  number:"Number",unit:"Unit",needed:"Needed by",lines:"Lines",state:"Status",action:"Action",open:"Open",list:"Your department stock requests",reading:"Reading…"},
 fr:{title:"Demandes de stock",line:"Médecin · demandes envoyées au magasin",back:"Retour à mon espace",add:"Nouvelle demande",states:"État",search:"Rechercher un numéro, un article ou un motif",
  none:"Les demandes de stock n’ont pas pu être lues. Cela ne veut pas dire qu’il n’y en a aucune.",denied:"Votre compte ne peut pas lire les demandes de stock du service.",
  number:"Numéro",unit:"Service",needed:"Pour le",lines:"Lignes",state:"État",action:"Action",open:"Ouvrir",list:"Les demandes de stock de votre service",reading:"Lecture…"},
} as const;

export function DoctorStockRequests({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const [state,setState]=useState(0);
 const [q,setQ]=useState("");
 const [read,setRead]=useState<{phase:"reading"|"ready"|"denied"|"failed";rows:StockRequestSummary[]}>({phase:"reading",rows:[]});
 useEffect(()=>{let live=true;
  listRequests({scope:"mine"}).then(rows=>{if(live)setRead({phase:"ready",rows});},e=>{if(live){const f=failure(e);setRead({phase:f.kind==="denied"||f.kind==="login"?"denied":"failed",rows:[]});}});
  return()=>{live=false;};},[]);
 const count=(i:number)=>{const want=CHIP_STATUS[i];return want?read.rows.filter(r=>want.includes(r.status)).length:read.rows.length;};
 const shown=useMemo(()=>{const want=CHIP_STATUS[state];return read.rows.filter(r=>(!want||want.includes(r.status))&&matches(q,r.requestNo,r.unitCode,r.requestedByName));},[read.rows,state,q]);
 const stateWord=(st:RequestStatus)=>{const i=CHIP_STATUS.findIndex(c=>c?.includes(st));return i>0?STATES[lang][i]:st;};
 const ready=read.phase==="ready",stockOn=useModuleOn("M22");
 return <Page data-drawn-doctor="stock-requests">
  <Head icon={Package} title={t.title} line={t.line} id="sr-title" actions={<><Btn icon={ArrowLeft} href="/workforce">{t.back}</Btn>{stockOn&&<Btn primary icon={Plus} href={DEPT_BASE+"/new"}>{t.add}</Btn>}</>}/>
  <div className={cx.tabs+" "+cx.chips} role="group" aria-label={t.states}>{STATES[lang].map((w,i)=><button key={w} type="button" className={cx.tab} aria-pressed={i===state} onClick={()=>setState(i)}>{w} <b aria-hidden={ready?undefined:"true"}>{ready?count(i):"—"}</b></button>)}</div>
  <input className={cx.in} type="search" aria-label={t.search} placeholder={t.search} value={q} onChange={e=>setQ(e.target.value)} disabled={!ready} aria-describedby={ready?undefined:"sr-why"}/>
  <div className={cx.gap10}/>
  <div className={cx.card} data-phase={read.phase}>{ready
   ?<Table lang={lang} caption={t.list} empty={!shown.length} cols={[{icon:Hash,label:t.number},{icon:Tag,label:t.unit},{icon:CalendarDays,label:t.needed},{icon:ListChecks,label:t.lines},{icon:ListChecks,label:t.state},{icon:MousePointerClick,label:t.action}]}>
     {shown.map(r=><tr key={r.requestNo}><td data-primary=""><Link href={DEPT_BASE+"/"+encodeURIComponent(r.requestNo)} prefetch={false}>{r.requestNo}</Link></td><td>{serviceWords(r.unitCode,lang)}</td><td>{r.neededBy}</td><td>{r.lineCount}</td><td>{stateWord(r.status)}</td>
      <td data-action=""><RowActs><Btn icon={ArrowRight} href={DEPT_BASE+"/"+encodeURIComponent(r.requestNo)}>{t.open}</Btn></RowActs></td></tr>)}
    </Table>
   :<p className={cx.empty} id="sr-why" role="status">{read.phase==="reading"?t.reading:read.phase==="denied"?t.denied:t.none}</p>}</div>
  <div className={cx.end}/>
 </Page>;
}
export default DoctorStockRequests;

"use client";
/**
 * A drawn register of 19-health-programmes: the list (state chips, search, sort, count, table, Export, Print list) and the record page (details, attachments,
 * history), with every drawn form. It reads through the programmes BFF where a service exists (lib/programmes/drawn/connectors.ts) and otherwise keeps the
 * drawn layout and says "Not connected: <reason>"; it never shows a sample row. Colours come from the stored status.
 */
import {SavedNotice,useSavedNotice} from "../../ui/SavedNotice";
import Link from "next/link";
import {useEffect,useMemo,useRef,useState} from "react";
import {ArrowDown,ClipboardList,Download,Eye,Plus,Printer,Search} from "lucide-react";
import {localiseDeep,useCurrencyCode} from "../../../lib/facility-currency";
import {SPEC,type Step} from "../../../lib/programmes/drawn/spec.generated.ts";
import {connectorOf,stateLabel,stepWrite,whyNoCreate,whyNoRead,whyNoStep,type Item} from "../../../lib/programmes/drawn/connectors.ts";
import {canCreate,csvOf,dayText,fieldLabel,pick,searchText,showValue,stateCounts,stepLabel,stepsFor,titleField,type Lang} from "../../../lib/programmes/drawn/logic.ts";
import {useLooksOnly} from "../../../lib/app-shell/viewer-access";
import {canOpen,hrefOf,looksOf,type RoleId} from "../../../lib/programmes/drawn/routes.ts";
import {W} from "../../../lib/programmes/drawn/words";
import {call,writeVia} from "../../../lib/programmes/client";
import {errorText} from "../../../lib/programmes/pages";
import {intentIds,requestIntent} from "../../../lib/uuid";
import {usePreview} from "../../drawn-support/DualPreview";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {iconOf} from "./icons";
import {Card,Crumb,Empty,Head,Kv,NotConnected,Pill,ReadNotice,Timeline,cx} from "./parts";
import {Frame} from "./Frame";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {FormDrawer,type FormSpec} from "./FormDrawer";
import {ORDER_WORDS,SENT_FIELDS,isPatientField,orderKindOf,sentOf} from "../../../lib/programmes/drawn/hospital-orders.ts";
import {patientLabel,usePatientIdentities} from "../../shared-pickers/pickers";
import {recordDoc,registerDoc} from "./docs";
import {useCasesOf,useRegisterRead} from "./useRead";
import {useSearchParams} from "next/navigation";
import {NEW,pressDone,pressFor} from "../../drawn-support/one-press";
import {hasHistory,historyLines,historyPaths} from "../../../lib/programmes/drawn/history.ts";
import {staffNames} from "../../drawn-support/register/staff-names";
import {caseSources,caseWords,formsAfter,isCaseField} from "../../../lib/programmes/drawn/cases.ts";
import {maternity,refusal as cardRefusal,type ChildVaccines} from "../../../lib/maternity/client";
import {already,cardAnswer,doseBody} from "../../../lib/programmes/drawn/child-vaccines.ts";
import {diseaseField,type Disease,type DiseaseAsk} from "../../../lib/programmes/drawn/diseases.ts";
import {fullAddress} from "../../../lib/patient-context/plain-address";
import {facilityToday,showTime} from "../../../lib/facility-profile";
import css from "./drawn.module.css";

const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
/** Dates that are usually today when the record is written (a vaccine given, a visit made, a signal seen, a cover checked). They stay free to change. */
const TODAY:Record<string,string>={vaccine:"f3",events:"f1",signals:"f3",check:"f2"};

function useLang():Lang{const [l]=useShellLanguage();return l==="fr"?"fr":"en";}

export function NotAllowed({lang}:{lang:Lang}){
 const w=W[lang];
 return <div data-programmes-state="not-allowed"><Head icon="lock" title={w.notAllowedTitle} sub={w.notAllowedLine}><Link className="button-primary b" href="/workforce/programmes"><span>{w.backToWork}</span></Link></Head></div>;
}

type Told={at:string;what:string;note?:string}[];
/** The history of the open record (read only). undefined: being read; null: it could not be read. */
function useHistory(id:string,item:Item|null,lang:Lang){
 const [got,setGot]=useState<{key:string;answers:unknown[]|null;names:Map<string,string>}|null>(null);
 const paths=item?historyPaths(id,item):[],key=item?[...paths,item.version??"",item.st].join("|"):"";
 useEffect(()=>{
  if(!key)return;
  let live=true;
  void Promise.all([Promise.all(paths.map(p=>call<unknown>("GET",p))),staffNames().catch(()=>new Map<string,string>())]).then(([all,names])=>{
   if(live)setGot({key,answers:all.every(r=>r.ok)?all.map(r=>r.ok?r.data:null):null,names});});
  return()=>{live=false;};
 },[key]);// eslint-disable-line react-hooks/exhaustive-deps -- the key names every reading
 return useMemo(():Told|null|undefined=>{
  if(!item||got?.key!==key)return undefined;
  // One of two readings that failed is said as such: half a history is not shown as the history.
  return got.answers&&historyLines(id,item,got.answers,lang).map(l=>({at:[l.at?showTime(l.at):"",(l.by&&got.names.get(l.by.toLowerCase()))||""].filter(Boolean).join(" · "),what:l.what,note:l.note}));
 },[got,key,lang]);// eslint-disable-line react-hooks/exhaustive-deps
}

/**
 * One drawn register: list, record and steps. A step that no service can carry out is shown with the reason and cannot be pressed as if it worked.
 */
export function RegisterPage({id,role,known,recordKey,detailedHref}:{id:string;role:RoleId;known:boolean;recordKey?:string|null;detailedHref?:string|null}){
 const lang=useLang(),w=W[lang],s=localiseDeep(SPEC.screens[id],useCurrencyCode());
 const allowed=!known||canOpen(role,id);
 const source=useRegisterRead(allowed?id:null);
 // A patient is shown by name. The record keeps the reference; only what is drawn, searched and printed changes.
 const patientKey=s.f.find(isPatientField)?.k;
 // A line that keeps only the reference of its case shows whose case it is, for the same reason.
 const caseKey=s.f.find(isCaseField)?.k,cases=useCasesOf(id,!!caseKey&&source.items.length>0);
 const people=usePatientIdentities([...(patientKey?source.items.map(x=>x.v[patientKey]):[]),...(caseKey?source.items.map(x=>x.patientRef):[]),...cases.map(c=>c.patient)].filter((x):x is string=>!!x&&UUID.test(x)));
 const read=useMemo(()=>patientKey||caseKey?{...source,items:source.items.map(x=>{
  const v={...x.v},named=(p:string)=>UUID.test(p)?patientLabel(people[p],lang):"";
  if(patientKey&&UUID.test(v[patientKey]??""))v[patientKey]=named(v[patientKey]);
  // The patient the service sends with the line counts when the case itself is not in the list that was read (older, or another disease).
  if(caseKey)v[caseKey]=caseWords(cases,v[caseKey],named,dayText)||named(x.patientRef??"")||v[caseKey];
  return {...x,v};})}:source,[source,people,cases,patientKey,caseKey,lang]);
 const orderKind=orderKindOf(id);
 const conn=connectorOf(id);
 const [tab,setTab]=useState("All"),[q,setQ]=useState(""),[sort,setSort]=useState("");
 const [form,setForm]=useState<FormSpec|null>(null);
 const said=useSavedNotice(),say=said.say;
 const preview=usePreview(lang);
 const keys=useRef(intentIds()).current,childCard=useRef<ChildVaccines|null>(null);
 const item=recordKey?read.items.find(x=>x.id===recordKey)??null:null;
 // A line opened by its address may be further down the list: the next pages are read until it is found.
 const seek=!!recordKey&&!item&&read.phase==="ready"&&!!read.more;
 useEffect(()=>{if(seek)source.next();},[seek,read.items.length]);// eslint-disable-line react-hooks/exhaustive-deps
 const total=read.total??read.items.length;
 const history=useHistory(id,item,lang);
 useEffect(()=>{setTab("All");setQ("");setSort("");},[id]);

 const cols=s.f.slice(0,3);
 const sentRows=(r:Item)=>{const x=sentOf(r.raw);return x&&r.st!=="READY"?SENT_FIELDS.map((f,i)=>[fieldLabel(f,lang),showValue(f,x[i],lang,w)] as [string,string]):[];};
 const titleOf=(r:Item)=>showValue(titleField(s),r.v[titleField(s).k],lang,w);
 /** A person outside the programme jobs who holds reading rights only (the hospital director) is offered no step. */
 const looks=useLooksOnly(looksOf(id))&&!known;
 const stepsOf=(r:Item)=>looks?[]:known?stepsFor(s,r.st,role):s.acts.filter(a=>a.from.includes(r.st));
 const may=!looks&&(known?canCreate(s,role):!!s.create);
 // Presentation only (the service still refuses with second_person_required): a second-person step is shown disabled to the person who
 // created the record, unless the hospital allowed one person for this row (single_person_allowed stamped on it).
 const me=useCurrentStaff();
 const selfBlocked=(a:Step,r:Item)=>a.second&&!!me&&String(r.raw.createdBy??"")===me&&r.raw.singlePersonAllowed!==true;

 const sendWrite=(step:Pick<Step,"id">,r:Item)=>async(vals:Record<string,string>):Promise<string|null>=>{
  const wr=stepWrite(id,step.id);
  if(!wr||(wr.when&&!wr.when(r)))return w.refused+whyNoStep(id)[lang==="en"?0:1];
  const body=wr.body(vals,r);
  if(!body)return w.refused;
  const path=wr.path(r),intent=requestIntent("POST",path,body);
  const via=typeof wr.via==="function"?wr.via(r):wr.via;
  const out=via?await writeVia<unknown>(via,path,body,keys.id(intent)):await call<unknown>("POST",path,body,keys.id(intent));
  keys.settle(intent,out.ok?200:out.status);
  if(out.ok){read.reload();say(w.saved);return null;}
  return errorText(lang,out.code)+(out.details.length?" "+out.details.join(" · "):"");
 };
 /** A step that makes a case asks which approved disease it is; the diseases are read when the form is asked for. */
 const openStep=async(step:Step,r:Item)=>{
  const w0=stepWrite(id,step.id);
  if(!w0?.disease||(w0.when&&!w0.when(r))||!w0.disease(r)){showStep(step,r);return;}
  const got=await call<{items?:Disease[]}>("GET","sur/conditions");
  showStep(step,r,got.ok?diseaseField(got.data.items??[],id,r):{field:null,codes:{},first:"",why:lang==="fr"?"La liste des maladies n'a pas pu être lue. Réessayez.":"The list of diseases could not be read. Try again."});
 };
 const showStep=(step:Step,r:Item,ask?:DiseaseAsk)=>{
  const wr=stepWrite(id,step.id),usable=!!wr&&(!wr.when||wr.when(r));
  // Some services refuse a step without a written reason even where the drawing does not flag one. The connector's body says so by
  // returning nothing when the reason is empty; then the form asks for it ("Reason or note") instead of the step being refused.
  const needsWhy=usable&&!!wr&&wr.body({},r)===null&&wr.body({why:"?"},r)!==null;
  setForm({title:stepLabel(step,lang),fields:ask?.field?[ask.field]:step.id==="sent"?SENT_FIELDS:[],values:ask?.first?{condition:ask.first}:undefined,confirm:step.confirm,reason:step.reason||needsWhy,submit:stepLabel(step,lang),
   intro:titleOf(r),notConnected:ask&&!ask.field?ask.why??(id==="labreview"?lang==="fr"?"Aucune maladie du programme paludisme (MAL) n'est encore approuvée dans cet hôpital. Approuvez-la d'abord dans la surveillance.":"No disease of the malaria programme (MAL) is approved in this hospital yet. Approve it first in surveillance.":lang==="fr"?"Aucune maladie n'est encore approuvée dans cet hôpital. Approuvez-la d'abord dans la surveillance.":"No disease is approved in this hospital yet. Approve it first in surveillance."):usable?null:whyNoStep(id)[lang==="en"?0:1],
   send:async v=>{const out=await sendWrite(step,r)(ask?{...v,condition:ask.codes[v.condition]??""}:v);if(!out&&ask)say(lang==="fr"?"Le cas est dans la liste des cas.":"The case is in the case list.");return out;}});
 };
 const openCreate=(asked="")=>{
  if(!s.create)return;
  const cr=conn?.create;
  if(!cr){setForm({title:pick(s.create,lang),fields:s.f,submit:w.save,notConnected:whyNoCreate(id)[lang==="en"?0:1],send:async()=>w.refused});return;}
  childCard.current=null;
  setForm({title:pick(s.create,lang),fields:s.f,submit:w.save,notConnected:null,childCard:id==="vaccine"?card=>{childCard.current=card;}:undefined,
   values:{...(TODAY[id]?{[TODAY[id]]:facilityToday()}:{}),...(asked&&patientKey&&UUID.test(asked)?{[patientKey]:asked}:{})},cases:caseSources(id).length?{screen:id,asked}:undefined,
   order:orderKind?{kind:orderKind}:undefined,send:async vals=>{
   const body=cr.body(vals);
   if(!body)return w.refused;
   // The dose goes on the child's own record first; the programme line follows only when it is there. A retry sends the same two commands again.
   let apart=false;
   if(id==="vaccine"){
    const dose=doseBody(vals,childCard.current);
    if(!dose)return w.refused;
    const doses="children/"+vals.f0+"/vaccines",found=already(childCard.current,vals,read.items);
    const put=found==="new"?await maternity<unknown>("POST",doses,{commandId:keys.id("child-dose|"+vals.f0+"|"+JSON.stringify(dose)),body:dose}):null;
    let answer=put?cardAnswer(put):found==="line"?"saved":"twice";
    // The record knows this dose although the form did not (not read, or written meanwhile): it is read again before the person is refused.
    if(answer==="twice"&&found==="new"){
     const now=await maternity<ChildVaccines>("GET",doses);
     if(now.ok&&Array.isArray(now.data?.items)&&already(now.data,vals,read.items)==="line")answer="saved";
    }
    if(answer==="twice")return lang==="fr"?"Cette dose est déjà notée pour cet enfant. Rien n'a été enregistré.":"This dose is already recorded for this child. Nothing was saved.";
    // A value the record refuses (a day to come, a next dose before this one) is refused again however often it is sent: the person is told to check it.
    if(answer==="failed"&&put&&!put.ok&&(put.status===400||put.status===422))return cardRefusal(lang,put);
    if(answer==="failed")return lang==="fr"?"Le carnet de l'enfant n'a pas pris la dose. Rien n'a été enregistré. Réessayez.":"The child's vaccine record did not take the dose. Nothing was saved. Try again.";
    apart=answer==="apart";
   }
   const intent=requestIntent("POST",cr.path,body);
   const out=await call<unknown>("POST",cr.path,body,keys.id(intent));
   keys.settle(intent,out.ok?200:out.status);
   if(out.ok){read.reload();say(!apart?w.saved:lang==="fr"?"Noté dans le programme seulement. Demandez à l'infirmière de le noter aussi dans le carnet de l'enfant.":"Saved in the programme only. Ask the nurse to record it on the child's vaccine record too.");return null;}
   return errorText(lang,out.code)+(out.details.length?" "+out.details.join(" · "):"");
  }});
 };
 const mayKeepOrder=(r:Item)=>{const wr=stepWrite(id,"order");return !!orderKind&&may&&!!wr&&(!wr.when||wr.when(r))&&r.src==="register";};
 const openOrder=(r:Item)=>{if(orderKind)setForm({title:ORDER_WORDS[orderKind][lang].add,fields:[],submit:w.save,intro:titleOf(r),notConnected:null,order:{kind:orderKind,patient:r.patientRef??""},
  send:sendWrite({id:"order"},r)});};

 // A button elsewhere named this record and its form (?do=next): the form opens here, without a second press of the same button. Read once, then left out
 // of the address. Nothing is saved by an address: the person still presses the form's button.
 const sp=useSearchParams(),press=sp?.get("do")??null,pressed=useRef("");
 useEffect(()=>{
  if(!press){pressed.current="";return;}
  const mark=(recordKey??"")+"|"+press;
  // While the line is still looked for on the next pages, the press waits: spent now, its form would never open.
  if(pressed.current===mark||read.phase==="loading"||seek)return;
  pressed.current=mark;
  window.history.replaceState(null,"",pressDone(fullAddress().href));
  if(!allowed||read.phase!=="ready")return;
  if(press===NEW){if(may&&conn?.create)openCreate(sp?.get("for")??"");return;}
  if(!item)return;
  const list=stepsOf(item).filter(a=>{const wr=stepWrite(id,a.id);return !selfBlocked(a,item)&&!!wr&&(!wr.when||wr.when(item));}),step=list.find(a=>a.id===press)??list[0];
  if(step)void openStep(step,item);
 },[press,recordKey,read.phase,item?.id]);// eslint-disable-line react-hooks/exhaustive-deps -- the rest is read at that moment

 const exportCsv=(rows:Item[])=>{
  const data=csvOf([[w.what,...cols.map(c=>fieldLabel(c,lang)),w.state],...rows.map(r=>[r.ref||r.id,...cols.map(c=>showValue(c,r.v[c.k],lang,w)),stateLabel(r.st,lang).text])]);
  const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([data],{type:"text/csv"}));a.download=s.id+".csv";a.click();URL.revokeObjectURL(a.href);say(lang==="en"?"File downloaded":"Fichier téléchargé");
 };

 const kinds=useMemo(()=>[...stateCounts(read.items).entries()],[read.items]);
 const shown=useMemo(()=>{
  let r=read.items.filter(x=>(tab==="All"||x.st===tab)&&(!q||searchText(x.ref,x.v,lang).includes(q.toLowerCase())));
  if(sort==="name")r=[...r].sort((a,b)=>titleOf(a).localeCompare(titleOf(b)));
  return r;
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[read.items,tab,q,sort,lang]);

 if(!allowed)return <Frame area="programmes"><NotAllowed lang={lang}/></Frame>;
 const I=iconOf(s.icon);void I;
 const why=whyNoRead(id)[lang==="en"?0:1];
 const title=pick(s.n,lang),sub=pick(s.sub,lang);
 const toolRow=<div className="listtools">
  <button type="button" className="button-secondary b" onClick={()=>exportCsv(shown)} disabled={!shown.length} title={shown.length?undefined:w.nothingHere}><Download aria-hidden="true"/><span>{w.export}</span></button></div>;
 /** The lines shown: the chosen state stands in the title, and a list read only in part says so. */
 const printList=()=>{const paper=registerDoc(s,shown,lang);
  preview.open({...paper,title:paper.title+(tab==="All"?"":" · "+stateLabel(tab,lang).text)+(q.trim()?" · "+q.trim():""),warning:read.more?(lang==="fr"?"Seuls les "+read.items.length+" premiers sur "+total+" ont été lus.":"Only the first "+read.items.length+" of "+total+" were read."):null});};
 const printButton=<button type="button" className="button-secondary b" onClick={printList} disabled={!shown.length} title={shown.length?undefined:w.noRow}><Printer aria-hidden="true"/><span>{w.printList}</span></button>;
 const detailedLink=detailedHref&&!looks?<Link className="button-secondary b" href={detailedHref}><span>{w.detailed}</span></Link>:null;

 // ---------- record ----------
 if(recordKey){
  const back=hrefOf(id);
  if((read.phase==="loading"&&!item)||seek)return <Frame area="programmes"><Crumb label={title} href={back} id={recordKey}/><p className={css.busy} role="status">{w.loading}</p></Frame>;
  if(!item){
   return <Frame area="programmes"><Crumb label={title} href={back} id={recordKey}/><ReadNotice phase={read.phase} lang={lang} retry={read.reload}/>
    {read.phase==="ready"&&<p className={css.nc} role="status">{w.notFound}</p>}
    {read.phase==="none"&&<NotConnected lang={lang} why={why}/>}</Frame>;
  }
  const acts=stepsOf(item);
  // From a case straight to the next form about it, with the case (or, on a page that asks the patient, the patient) already chosen.
  const after=looks?[]:formsAfter(id).filter(x=>(!known||canOpen(role,x)&&canCreate(SPEC.screens[x],role))&&!!connectorOf(x)?.create)
   .map(x=>({x,scr:SPEC.screens[x],asked:caseSources(x).length?item.id:item.patientRef??""})).filter(a=>a.asked);
  return <Frame area="programmes"><div data-record={item.id}>
   <Crumb label={title} href={back} id={item.ref||item.id}/>
   <Head icon={s.icon} title={titleOf(item)} sub={item.ref||undefined}>
    <Pill st={item.st} lang={lang}/>
    {acts.map((a,i)=>{const I2=iconOf(a.icon);const own=selfBlocked(a,item);return <button key={a.id} type="button" className={cx(i?"button-secondary":"button-primary","b")} onClick={()=>void openStep(a,item)} disabled={own} title={own?w.anotherPerson:undefined}><I2 aria-hidden="true"/><span>{stepLabel(a,lang)}</span></button>;})}
    {after.map(({x,scr,asked})=>{const I3=iconOf(scr.icon);return <Link key={x} className="button-secondary b" href={pressFor(hrefOf(x),asked)}><I3 aria-hidden="true"/><span>{pick(scr.n,lang)}</span></Link>;})}
    {mayKeepOrder(item)&&item.patientRef&&<button type="button" className="button-secondary b" onClick={()=>openOrder(item)}><ClipboardList aria-hidden="true"/><span>{ORDER_WORDS[orderKind!][lang].add}</span></button>}
    <button type="button" className="button-secondary b" onClick={()=>preview.open(recordDoc(s,item,lang,history))}><Printer aria-hidden="true"/><span>{w.print}</span></button>
    {detailedLink}
   </Head>
   <SavedNotice notice={said} className={css.busy}/>
   <Card title={w.details}><Kv rows={[[w.state,<Pill key="s" st={item.st} lang={lang}/>],...s.f.map(f=>[fieldLabel(f,lang),showValue(f,item.v[f.k],lang,w)] as [string,string]),
    ...(orderKind&&item.src==="register"?[[ORDER_WORDS[orderKind][lang].label,ORDER_WORDS[orderKind][lang][item.raw.ownerRef?"kept":"missing"]] as [string,string]]:[]),...sentRows(item)]}/></Card>
   <Card title={w.history}>{!hasHistory(id,item)
    ?<NotConnected lang={lang} why={lang==="en"?"No service gives the history of this record yet.":"Aucun service ne donne encore l'historique de cet enregistrement."}/>
    :history===undefined?<p className={css.busy} role="status">{w.loading}</p>
    :history?<Timeline items={history} empty={w.noneRecorded}/>:<p className={css.bad} role="status">{w.unread}</p>}</Card>
  </div>{form&&<FormDrawer spec={form} lang={lang} onClose={()=>setForm(null)}/>}{preview.node}</Frame>;
 }

 // ---------- list ----------
 // A list that is not this job's, or not switched on, takes no entry either: the button would only end in a refusal.
 const create=may&&read.phase!=="denied"&&read.phase!=="off"?s.create:null;
 return <Frame area="programmes">
  <Head icon={s.icon} title={title} sub={sub}>
   {create&&<button type="button" className="button-primary b" onClick={()=>openCreate()}><Plus aria-hidden="true"/><span>{pick(create,lang)}</span></button>}
   {printButton}
   {detailedLink}
  </Head>
  {!conn&&<NotConnected lang={lang} why={why}/>}
  <ReadNotice phase={read.phase} lang={lang} retry={read.reload}/>
  <SavedNotice notice={said} className={css.busy}/>
  <div className="cx-card">
   {kinds.length>0&&<div className="cx-chips" role="group" aria-label={w.state}>
    {["All",...kinds.map(k=>k[0])].map(k=><button key={k||"-"} type="button" aria-pressed={tab===k} onClick={()=>setTab(k)}>
     {k==="All"?w.all:stateLabel(k,lang).text}<em>{k==="All"?total:kinds.find(x=>x[0]===k)?.[1]}</em></button>)}</div>}
   <div className="cx-bar fil">
    <label className="cx-search"><Search aria-hidden="true"/><input value={q} onChange={e=>setQ(e.target.value)} placeholder={w.search} aria-label={lang==="en"?"Search":"Chercher"}/></label>
    <label className="fsel">{w.sort}<select value={sort} onChange={e=>setSort(e.target.value)}><option value="">{w.asListed}</option><option value="name">{w.byName}</option></select></label>
    <span className="cx-count" aria-live="polite">{shown.length} / {total}</span>
   </div>
   {shown.length?<div className="cx-tb"><table className="list-rows"><thead><tr>
     {cols.map(c=><th key={c.k} scope="col">{fieldLabel(c,lang)}</th>)}<th scope="col">{w.state}</th><th scope="col"><span className={css.sr}>{w.open}</span></th></tr></thead>
    <tbody>{shown.map(r=>{const first=stepsOf(r)[0],FI=first?iconOf(first.icon):null;
     return <tr key={r.id} className={r.st==="ALERT"||r.st==="HELD"?css.rurg:undefined}>
      {cols.map((c,i)=><td key={c.k} data-l={fieldLabel(c,lang)}><div>{i?showValue(c,r.v[c.k],lang,w):<><b>{showValue(c,r.v[c.k],lang,w)}</b>{r.ref&&<small>{r.ref}</small>}</>}</div></td>)}
      <td data-l={w.state}><div><Pill st={r.st} lang={lang}/></div></td>
      <td data-l={w.open}><div><Link className="button-secondary b" href={hrefOf(id,r.id)}><Eye aria-hidden="true"/><span>{w.open}</span></Link>
       {first&&FI&&<button type="button" className="button-primary b" onClick={()=>void openStep(first,r)}><FI aria-hidden="true"/><span>{stepLabel(first,lang)}</span></button>}</div></td></tr>;})}</tbody></table></div>
   :read.phase==="ready"?<Empty text={w.nothingHere}/>:null}
  </div>
  {read.more&&<p className={css.busy} role="status">{lang==="fr"?"Les "+read.items.length+" premiers sur "+total+". La recherche et le tri portent sur ces lignes.":"First "+read.items.length+" of "+total+". Search and sort work on these lines."} <button type="button" className="button-secondary b" onClick={source.next} data-register-more><ArrowDown aria-hidden="true"/><span>{lang==="fr"?"Suivants":"Next"}</span></button></p>}
  {toolRow}
  {form&&<FormDrawer spec={form} lang={lang} onClose={()=>setForm(null)}/>}{preview.node}
 </Frame>;
}



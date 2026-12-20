"use client";
/**
 * Cover & permission, Claims and Insurers & rules, as drawn (PAGES["Cover & permission"], ["Claims"], ["Insurers & rules"], their EXTRA
 * blocks and INSIGHT charts of 1-cashier-billing-finance.html), on the insurance service (M20) through its proxy. M20 is a gated module:
 * when it is not switched on the service refuses and the page says so; nothing here switches it on. A step recorded by one person is
 * confirmed by another (the service refuses the same person). Evidence files are fingerprinted (SHA-256) in the browser; the hospital
 * keeps the document itself.
 */
import {useCallback,useEffect,useState} from "react";
import {Archive,Checks as CheckCheck,Coins,Copy,Eraser,FileText,Gavel,Mail,Pause,Pencil,Plus,RefreshCw,Send,ShieldCheck,ShieldPlus,X,Building2} from "./icons";
import {api} from "../../../lib/insurance/client";
import {digestEvidence} from "../../../lib/insurance/evidence";
import {payerRuleBody,insuranceRefusal,insuranceCodeLabel} from "../../../lib/insurance/settings";
import {toMinor,decimalsFor} from "../../../lib/billing-and-cashier/amount";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {useBilling} from "../ui";
import {Actions,Amount,Badge,Btn,Card,Chart,Donut,Grid2,HBars,Head,KV,Kpis,List,Note,Page,Tabs,Who,useToast} from "./Kit";
import type {Act,Col,Field} from "./Kit";
import {numv,str,useFmt} from "./data";
import type {Row as R} from "./data";
import {useW} from "./words";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** End of the chosen day in hospital time (Africa/Douala, UTC+1, no daylight saving), as the instant the service stores. */
const endOfDay=(d:string)=>d?new Date(d+"T23:59:59+01:00").toISOString():"";
const short=(id:unknown)=>str(id).slice(0,8).toUpperCase();
const NOT_KEPT="Not kept yet: the insurance service has no field for it.";

/** A GET on the insurance proxy with a reload; a refusal (the module switched off included) is kept for the drawn "not answering" note. */
function useIns(route:string|null,query?:Record<string,string|number>,deps:unknown[]=[]){
 const [s,setS]=useState<{rows:R[];data?:R;failure?:string;loading:boolean}>({rows:[],loading:!!route});const q=JSON.stringify(query??{});
 useEffect(()=>{if(!route){setS({rows:[],loading:false});return;}let live=true;setS(o=>({...o,loading:true}));
  void api<R[]|R>("GET",route,{query:JSON.parse(q)}).then(r=>{if(!live)return;if(!r.ok){setS({rows:[],loading:false,failure:r.error});return;}
   setS({rows:Array.isArray(r.data)?r.data:[],data:Array.isArray(r.data)?undefined:r.data,loading:false});});
  return()=>{live=false;};},[route,q,...deps]); // eslint-disable-line react-hooks/exhaustive-deps
 return s;
}
function usePost(){
 const {lang}=useBilling();
 return useCallback(async(route:string,body:object)=>{const r=await api<R>("POST",route,{body});return r.ok?{ok:true as const,data:r.data}:{ok:false as const,msg:insuranceRefusal(r.error,lang)};},[lang]);
}
/** A file field that fingerprints the chosen file; the fingerprint is what the service keeps. */
function fileField(k:string,label:string,set:(sha:string)=>void,optional?:boolean):Field{
 return {k,label,type:"file",optional,onFile:f=>{set("");void digestEvidence(f).then(r=>set(r.ok?r.sha256:""));}};
}
function Gate({failure}:{failure?:string}){const w=useW();const {lang}=useBilling();if(!failure)return null;
 return <Note tone="urg">{failure==="insurance_unavailable"||failure==="request_failed"?w("The insurance service is not answering"):insuranceRefusal(failure,lang)}</Note>;}
const lbl=(s:unknown,lang:"en"|"fr")=>insuranceCodeLabel(s,lang);
const tally=(rows:R[],key:(r:R)=>string,val:(r:R)=>number=()=>1)=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const k=key(r);m[k]=(m[k]??0)+val(r);return m;},{})).sort((a,b)=>b[1]-a[1]);

/* ------------------------------------------------------------------ Cover & permission */
export function CoverPermission(){
 const w=useW();const f=useFmt();const {lang,digits}=useBilling();const toast=useToast();const post=usePost();
 const [tab,setTab]=useState<"Patient cover"|"Prior permission">("Patient cover");const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);
 const [sha,setSha]=useState("");const [pick,setPick]=useState("");
 const payers=useIns("payers",{limit:100},[tick]);const covers=useIns("coverages",{limit:100},[tick]);const auths=useIns(tab==="Prior permission"?"authorizations":null,{limit:100},[tick]);
 const payerName=(id:unknown)=>str(payers.rows.find(p=>p.id===id)?.name)||"—";
 /** The drawn "Pays": the insurer's part, 100 minus the patient's share kept on the payer (V137). */
 const payerPays=(id:unknown)=>{const s=payers.rows.find(p=>p.id===id)?.patient_share_percent;return s==null||str(s)===""?"—":String(Math.round((100-Number(s))*100)/100)+"%";};
 const card=(cv:R)=>str(cv.card_ref)||str(cv.member_ref);
 const names=usePatientNames([...covers.rows,...auths.rows].map(r=>str(r.patient_ref)).filter(Boolean));
 const done=(m:string)=>{setTick(x=>x+1);setSha("");toast.show(m);};
 const active=payers.rows.filter(p=>p.status==="ACTIVE");
 const coverLabel=(cv:R)=>names(cv.patient_ref)+" · "+payerName(cv.payer_id)+" · "+str(cv.member_ref);
 const pickedCover=covers.rows.find(cv=>cv.id===pick);
 const checks=useIns(pickedCover?"eligibility/"+str(pickedCover.id):null,{limit:50},[tick]);
 const rules=useIns(pickedCover?"rules/"+str(pickedCover.payer_id):null,undefined,[tick]);
 const selCover=tab==="Patient cover"?covers.rows.find(cv=>str(cv.id)===sel):undefined;
 const history=useIns(selCover?"eligibility/"+str(selCover.id):null,{limit:50},[tick]);
 const reg:Act={id:"reg",label:w("Register cover"),icon:<ShieldPlus aria-hidden="true"/>,kind:"p",
  form:{title:w("Register cover"),ok:w("Register"),fields:[{k:"p",label:w("Patient"),type:"text"},{k:"i",label:w("Insurer"),type:"select",options:active.map(p=>({v:str(p.id),l:str(p.name)}))},
   {k:"c",label:w("Card number"),type:"text",optional:true},{k:"to",label:w("Valid to"),type:"date",optional:true},{k:"pol",label:w("Policy number"),type:"text"},{k:"mem",label:w("Member number"),type:"text"},
   {k:"hold",label:w("Policy holder"),type:"text",optional:true},{k:"from",label:w("Cover from"),type:"date"}],
   run:async o=>{if(!UUID.test(o.p.trim()))return w("Enter the patient's record number (from Patients).");if(o.to&&o.to<o.from)return w("That cover has ended");
    const r=await post("coverage-create",{patientRef:o.p.trim(),payerId:o.i,policyRef:o.pol.trim(),memberRef:o.mem.trim(),holderRef:o.hold.trim()||null,coverageFrom:o.from,coverageTo:o.to||null,cardRef:o.c.trim()||null});
    if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 const units=(cur:string)=>decimalsFor(digits,cur);
 const pa:Act={id:"pa",label:w("New request"),icon:<Plus aria-hidden="true"/>,kind:"p",
  form:{title:w("Ask for permission"),ok:w("Save draft"),onChange:(k,v)=>{if(k==="p")setPick(v);if(k==="f")setSha("");},
   fields:[{k:"p",label:w("Patient"),type:"select",options:covers.rows.filter(cv=>cv.status==="ACTIVE").map(cv=>({v:str(cv.id),l:coverLabel(cv)}))},
    {k:"i",label:w("Insurer"),type:"text",optional:true,disabled:w("Taken from the patient's cover.")},
    {k:"s",label:w("Service"),type:"select",options:rules.rows.filter(r=>r.rule_kind==="CODE"&&!r.retired_at).map(r=>({v:str(r.code_system)+"|"+str(r.code),l:str(r.description)||str(r.code)}))},
    {k:"visit",label:w("Visit"),type:"text"},{k:"q",label:w("Quantity"),type:"text",def:"1"},{k:"cost",label:w("Expected cost"),type:"money"},{k:"from",label:w("From"),type:"date"},{k:"to",label:w("To"),type:"date"},
    {k:"cs",label:w("Clinical support reference"),type:"text"},fileField("f",w("Clinical support file"),setSha),{k:"due",label:w("Answer expected by"),type:"date",optional:true}],
   run:async o=>{const cv=covers.rows.find(x=>x.id===o.p);if(!cv)return w("Fill in:")+" "+w("Patient");
    const el=checks.rows.find(e=>e.decision==="ELIGIBLE"&&new Date(str(e.valid_until)).getTime()>Date.now());if(!el)return insuranceRefusal("eligibility_not_confirmed",lang);
    if(!UUID.test(o.visit.trim()))return w("Enter the visit number (from the patient's record).");if(!/^\d{1,6}$/.test(o.q)||Number(o.q)<1)return w("Fill in:")+" "+w("Quantity");
    const m=toMinor(o.cost,units(str(cv.currency))??0);if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Expected cost");if(!sha)return w("Fill in:")+" "+w("Clinical support file");if(o.to<o.from)return insuranceRefusal("invalid_dates",lang);
    const [sys,code]=o.s.split("|");
    const r=await post("auth-create",{eligibilityId:el.id,encounterRef:o.visit.trim(),requestedFrom:o.from,requestedTo:o.to,services:[{codeSystem:sys,serviceCode:code,quantity:Number(o.q),estimatedMinor:m.minor}],
     clinicalSupportRef:o.cs.trim(),clinicalSupportSha256:sha,responseDueAt:o.due?endOfDay(o.due):null});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 const coverPanel=(cv:R)=>{
  const elig:Act={id:"elig",label:w("Record eligibility"),icon:<ShieldCheck aria-hidden="true"/>,kind:"p",
   form:{title:w("Record the eligibility answer"),ok:w("Save"),onChange:k=>{if(k==="ev")setSha("");},fields:[{k:"a",label:w("Answer"),type:"select",options:["ELIGIBLE","NOT_ELIGIBLE","INCONCLUSIVE"].map(x=>({v:x,l:lbl(x,lang)}))},
    {k:"ref",label:w("Who said so, or reference"),type:"text"},fileField("ev",w("Evidence file"),setSha),{k:"a1",label:w("Confirmed from"),type:"date",optional:true},{k:"a2",label:w("Valid until"),type:"date"},{k:"ex",label:w("Exclusions"),type:"area",optional:true}],
    run:async o=>{if(!sha)return w("Fill in:")+" "+w("Evidence file");if(o.a==="ELIGIBLE"&&!o.a1)return w("Fill in:")+" "+w("Confirmed from");
     const r=await post("eligibility-record",{coverageId:cv.id,sourceResponseRef:o.ref.trim(),sourceResponseSha256:sha,decision:o.a,confirmedFrom:o.a1||null,confirmedTo:null,exclusions:o.ex.trim()||null,validUntil:endOfDay(o.a2)});
     if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const end:Act={id:"end",label:w("End cover"),icon:<X aria-hidden="true"/>,form:{title:w("End this cover"),ok:w("End cover"),fields:[{k:"why",label:w("Why"),type:"area",optional:true},{k:"last",label:w("Last covered day"),type:"date"}],
   run:async o=>{const r=await post("coverage-end/"+str(cv.id),{expectedVersion:numv(cv.version),endDate:o.last,reason:o.why.trim()||null});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const ended=cv.status==="ENDED";
  return <><Who n={names(cv.patient_ref)}/><KV rows={[[w("Insurer"),payerName(cv.payer_id)],[w("Card"),card(cv)],[w("Pays"),payerPays(cv.payer_id)],[w("Valid to"),str(cv.coverage_to)||"—"],[w("State"),<Badge key="s" s={lbl(cv.status,lang)} code={cv.status}/>],
   [w("Eligibility"),<Badge key="e" s={history.rows[0]?lbl(history.rows[0].decision,lang):w("Not checked")} code={history.rows[0]?history.rows[0].decision:"NOT_CHECKED"}/>]]}/>
   <Actions items={[!ended&&elig,!ended&&end]} open={open} setOpen={setOpen} onDone={done}/></>;};
 const authPanel=(a:R)=>{const v={expectedVersion:numv(a.version)};const s=str(a.status);
  const sub:Act={id:"psub",label:w("Mark submitted"),icon:<Send aria-hidden="true"/>,kind:"p",form:{title:w("Record that it was sent"),ok:w("Mark submitted"),icon:<Send aria-hidden="true"/>,
   fields:[{k:"r",label:w("Reference or courier slip"),type:"text",optional:true,disabled:w(NOT_KEPT)}],run:async()=>{const r=await post("auth-submit/"+str(a.id),v);if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const dec:Act={id:"pdec",label:w("Record decision"),icon:<Gavel aria-hidden="true"/>,kind:"p",form:{title:w("Record the insurer's decision"),ok:w("Save"),info:w("Confirmed by someone other than the person who prepared it."),onChange:k=>{if(k==="f")setSha("");},
   fields:[{k:"d",label:w("Decision"),type:"select",options:["APPROVED","DENIED"].map(x=>({v:x,l:lbl(x,lang)}))},{k:"r",label:w("Permission number or letter reference"),type:"text"},{k:"amt",label:w("Approved amount"),type:"money",optional:true},
    {k:"units",label:w("Units allowed"),type:"text",def:"1",optional:true},{k:"until",label:w("Valid until"),type:"date",optional:true},{k:"reason",label:w("Denial reason code, if denied"),type:"text",optional:true},fileField("f",w("Evidence file"),setSha)],
   run:async o=>{if(!sha)return w("Fill in:")+" "+w("Evidence file");const ok=o.d==="APPROVED";const m=toMinor(o.amt||"0",units(str(a.currency))??0);
    if(ok&&(!m.ok||!o.until))return w("Fill in:")+" "+w(!o.until?"Valid until":"Approved amount");if(!ok&&!/^[A-Za-z0-9_.-]{1,64}$/.test(o.reason.trim()))return w("Fill in:")+" "+w("Denial reason code, if denied");
    const r=await post("auth-decision/"+str(a.id),{...v,outcome:o.d,decisionRef:o.r.trim(),decisionSha256:sha,...(ok?{approvedMinor:m.ok?m.minor:0,limitUnits:o.units?Number(o.units):null,validUntil:endOfDay(o.until)}:{denialReasonCode:o.reason.trim()})});
    if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const exp:Act={id:"pexp",label:w(s==="APPROVED"?"Mark expired":"Cancel request"),icon:<X aria-hidden="true"/>,form:{title:w("Expire or cancel"),ok:w("Save"),
   fields:[{k:"k",label:w("What"),type:"select",options:[...(s==="APPROVED"?[{v:"expire",l:w("Expired")}]:[]),{v:"cancel",l:w("Cancelled")}]},{k:"why",label:w("Why"),type:"area",optional:true,disabled:w(NOT_KEPT)}],
   run:async o=>{const r=await post("auth-close/"+str(a.id)+"/"+o.k,v);if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  return <><Who n={names(a.patient_ref)} sub={short(a.id)}/><KV rows={[[w("Insurer"),payerName(a.payer_id)],[w("Service"),str((a.services as R[]|undefined)?.[0]?.service_code??(a.services as R[]|undefined)?.[0]?.serviceCode)||"—"],
   [w("Expected cost"),f.money(a.estimate_minor,a.currency)],[w("State"),<Badge key="s" s={lbl(s,lang)} code={s}/>],[w("Reference"),str(a.decision_ref)||"—"]]}/>
   <Actions items={[s==="DRAFT"&&sub,s==="SUBMITTED"&&dec,["DRAFT","SUBMITTED","APPROVED"].includes(s)&&exp]} open={open} setOpen={setOpen} onDone={done}/></>;};
 const coverCols:Col<R>[]=[{t:w("Patient"),f:cv=><Who n={names(cv.patient_ref)}/>,sort:cv=>names(cv.patient_ref)},{t:w("Insurer"),f:cv=>payerName(cv.payer_id),sort:cv=>payerName(cv.payer_id)},{t:w("Card"),f:cv=><code>{card(cv)}</code>},
  {t:w("Pays"),num:true,f:cv=>payerPays(cv.payer_id)},{t:w("Valid to"),f:cv=>str(cv.coverage_to)||"—",sort:cv=>str(cv.coverage_to)},{t:w("Eligibility"),f:cv=>cv.eligibility_decision?<Badge s={lbl(cv.eligibility_decision,lang)} code={cv.eligibility_decision}/>:"—"},{t:w("State"),f:cv=><Badge s={lbl(cv.status,lang)} code={cv.status}/>}];
 const authCols:Col<R>[]=[{t:w("Request"),f:a=><b>{short(a.id)}</b>},{t:w("Patient"),f:a=><Who n={names(a.patient_ref)}/>},{t:w("Insurer"),f:a=>payerName(a.payer_id)},
  {t:w("Service"),f:a=>str((a.services as R[]|undefined)?.[0]?.service_code)||"—"},{t:w("Cost"),num:true,f:a=>f.money(a.estimate_minor,a.currency)},{t:w("State"),f:a=><Badge s={lbl(a.status,lang)} code={a.status}/>}];
 const cur=str(auths.rows[0]?.currency);
 return <Page>
  <Head icon={<ShieldCheck aria-hidden="true"/>} title={w("Cover & permission")} sub={tab==="Patient cover"?w("Who is covered, and by whom"):w("Permission the insurer must give before some services")}>
   <Actions items={[tab==="Patient cover"?reg:pa]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Gate failure={payers.failure??covers.failure}/>
  <Tabs label={w("Cover & permission")} items={[{key:"Patient cover",label:w("Patient cover")},{key:"Prior permission",label:w("Prior permission")}]} value={tab} onChange={k=>{setTab(k);setSel(null);setOpen(null);}}/>
  {tab==="Patient cover"?<>
   <List label={w("Patient cover")} rows={covers.rows} cols={coverCols} rowKey={cv=>str(cv.id)} search={cv=>names(cv.patient_ref)+" "+str(cv.member_ref)+" "+payerName(cv.payer_id)}
    chips={payers.rows.map(p=>({key:str(p.id),label:str(p.name)}))} chipOf={cv=>[str(cv.payer_id)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={coverPanel} empty={w("Nothing to show.")}/>
   {selCover&&<Card title={w("Eligibility history")}><table className="list-rows cx-tb"><caption className="sr">{w("Eligibility history")}</caption>
    <thead><tr>{["Insurer","Card","Checked","Answer","Reference"].map(h=><th key={h} scope="col">{w(h)}</th>)}</tr></thead>
    <tbody>{history.rows.map(e=><tr key={str(e.id)}><td data-l={w("Insurer")}>{payerName(selCover.payer_id)}</td><td data-l={w("Card")}>{card(selCover)}</td><td data-l={w("Checked")}>{f.day(e.recorded_at??e.created_at)}</td>
     <td data-l={w("Answer")}><Badge s={lbl(e.decision,lang)} code={e.decision}/></td><td data-l={w("Reference")}>{str(e.source_response_ref)||"—"}</td></tr>)}</tbody></table>
    {!history.rows.length&&<p style={{color:"var(--muted)"}}>{w("Nothing to show.")}</p>}</Card>}
   <Grid2 insight><Chart title={w("Patients covered, by insurer")} sub={w("Number")}><HBars rows={tally(covers.rows,cv=>payerName(cv.payer_id))} fmt={String} none={w("Nothing yet")}/></Chart>
    <Chart title={w("Cover state")} sub={w("Number")}><HBars rows={tally(covers.rows,cv=>lbl(cv.status,lang))} fmt={String} none={w("Nothing yet")}/></Chart></Grid2>
  </>:<>
   <Gate failure={auths.failure}/>
   <List label={w("Prior permission")} rows={auths.rows} cols={authCols} rowKey={a=>str(a.id)} search={a=>short(a.id)+" "+names(a.patient_ref)}
    chips={["DRAFT","SUBMITTED","APPROVED","DENIED"].map(k=>({key:k,label:lbl(k,lang)}))} chipOf={a=>[str(a.status)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={authPanel} empty={w("Nothing to show.")}/>
   <Grid2 insight><Chart title={w("Requests by state")} sub={w("Number")}><HBars rows={tally(auths.rows,a=>lbl(a.status,lang))} fmt={String} none={w("Nothing yet")}/></Chart>
    <Chart title={w("Amount asked, by insurer")} sub={cur}><HBars rows={tally(auths.rows.filter(a=>str(a.currency)===cur),a=>payerName(a.payer_id),a=>numv(a.estimate_minor))} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart></Grid2>
  </>}
  {toast.node}
 </Page>;
}

/* ------------------------------------------------------------------ Claims */
const FLOW=["DRAFT","VALIDATED","SUBMITTED","ADJUDICATED","SETTLED"];
export function Claims(){
 const w=useW();const f=useFmt();const {lang,digits}=useBilling();const toast=useToast();const post=usePost();
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);const [sha,setSha]=useState("");
 const payers=useIns("payers",{limit:100},[tick]);const claims=useIns("claims",{limit:100},[tick]);const covers=useIns("coverages",{limit:100},[tick]);
 const approved=useIns("authorizations",{status:"APPROVED",limit:100},[tick]);
 const payerName=(id:unknown)=>str(payers.rows.find(p=>p.id===id)?.name)||"—";
 const names=usePatientNames([...claims.rows,...covers.rows].map(r=>str(r.patient_ref)).filter(Boolean));
 const picked=claims.rows.find(x=>str(x.id)===sel);const detail=useIns(picked?"claim/"+str(picked.id):null,undefined,[tick]);
 const rules=useIns(picked?"rules/"+str(picked.payer_id):null,undefined,[tick]);
 const done=(m:string)=>{setTick(x=>x+1);setSha("");toast.show(m);};
 const doc=(o:Record<string,string>)=>o.dref?.trim()&&sha?[{ref:o.dref.trim(),sha256:sha}]:null;
 const newClaim:Act={id:"newclaim",label:w("New claim"),icon:<Plus aria-hidden="true"/>,kind:"p",
  form:{title:w("New claim"),ok:w("Create draft"),onChange:k=>{if(k==="doc")setSha("");},fields:[{k:"a",label:w("Account with cover"),type:"select",options:covers.rows.filter(cv=>cv.status==="ACTIVE").map(cv=>({v:str(cv.id),l:names(cv.patient_ref)+" · "+payerName(cv.payer_id)}))},
   {k:"visit",label:w("Visit"),type:"text"},{k:"sd",label:w("Service date"),type:"date",optional:true},
   {k:"au",label:w("Approved permission"),type:"select",options:[{v:"",l:w("None needed")},...approved.rows.map(a=>({v:str(a.id),l:short(a.id)+" · "+names(a.patient_ref)+" · "+payerName(a.payer_id)}))],optional:true},{k:"dref",label:w("Supporting document"),type:"text"},fileField("doc",w("Supporting document")+" ("+w("file")+")",setSha)],
   run:async o=>{if(!UUID.test(o.visit.trim()))return w("Enter the visit number (from the patient's record).");const ev=doc(o);if(!ev)return insuranceRefusal("evidence_required",lang);
    if(claims.rows.some(x=>x.encounter_ref===o.visit.trim()&&x.status!=="CANCELLED"))return w("This account already has a claim");
    const r=await post("claim-prepare",{encounterRef:o.visit.trim(),coverageId:o.a,authorizationIds:o.au?[o.au]:[],evidence:ev,...(o.sd?{serviceDate:o.sd}:{})});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 const panel=(cl:R)=>{const s=str(cl.status);const v={expectedVersion:numv(cl.version)};const id=str(cl.id);const cur=str(cl.currency);const dec=decimalsFor(digits,cur)??0;
  const d=detail.data;const adj=((d?.adjudications as R[]|undefined)??[]);const appeals=((d?.appeals as R[]|undefined)??[]);
  const lastAdj=adj[adj.length-1];const recorded=adj.filter(a=>a.status==="RECORDED");const denied=lastAdj?.outcome==="DENIED";
  const simple=(aid:string,label:string,icon:React.ReactNode,route:string,title:string,ok:string,extra:Field[]=[],p?:boolean):Act=>({id:aid,label:w(label),icon,kind:p?"p":undefined,
   form:{title:w(title),ok:w(ok),fields:extra,run:async o=>{const r=await post(route,aid==="ccancel"?{...v,reason:str(o.why).trim()||null}:v);if(!r.ok)return r.msg;done(w("Saved"));return "";}}});
  const prep=simple("prep","Prepare and check",<Pencil aria-hidden="true"/>,"claim-validate/"+id,"Claim details","Save and check",[{k:"dx",label:w("Diagnosis code from the doctor"),type:"text",optional:true,disabled:w("Read from the visit by the insurance service.")}],true);
  prep.form!.info=w("The system checks the claim and lists what is wrong.");
  const send=simple("send","Mark submitted",<Send aria-hidden="true"/>,"claim-submit/"+id,"Record that it was sent","Mark submitted",[{k:"r",label:w("Submission reference"),type:"text",optional:true,disabled:w(NOT_KEPT)}],true);
  const cancel=simple("ccancel","Cancel claim",<X aria-hidden="true"/>,"claim-cancel/"+id,"Cancel the claim","Cancel claim",[{k:"why",label:w("Why"),type:"area",optional:true}]);
  const revise:Act={id:"revise",label:w("Revise"),icon:<Copy aria-hidden="true"/>,form:{title:w("Revise as a new version"),ok:w("Create version"),onChange:k=>{if(k==="doc")setSha("");},
   fields:[{k:"why",label:w("What changes"),type:"area",optional:true,disabled:w(NOT_KEPT)},{k:"dref",label:w("Supporting document"),type:"text"},fileField("doc",w("Supporting document")+" ("+w("file")+")",setSha)],
   run:async o=>{const ev=doc(o);if(!ev)return insuranceRefusal("evidence_required",lang);const r=await post("claim-revise/"+id,{...v,authorizationIds:[],evidence:ev});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const adjAct:Act={id:"adj",label:w("Record adjudication"),icon:<Mail aria-hidden="true"/>,kind:"p",form:{title:w("Insurer's adjudication"),ok:w("Save"),info:w("Confirmed by a second person."),onChange:k=>{if(k==="f")setSha("");},
   fields:[{k:"d",label:w("Decision"),type:"select",options:["PAID","PARTIAL","DENIED"].map(x=>({v:x,l:lbl(x,lang)}))},{k:"amt",label:w("Amount approved"),type:"money"},{k:"rm",label:w("Remittance reference"),type:"text"},
    fileField("f",w("Insurer's answer file"),setSha),{k:"codes",label:w("Denied line codes"),type:"text",optional:true}],
   run:async o=>{const m=toMinor(o.amt,dec);if(!m.ok||m.minor<0)return w("Fill in:")+" "+w("Amount approved");if(!sha)return w("Fill in:")+" "+w("Insurer's answer file");
    const lines=o.codes.split(/[,\s]+/).filter(Boolean).map(code=>({code}));if(o.d!=="PAID"&&!lines.length)return w("Enter the denied line codes");
    const r=await post("adjudication/"+id,{...v,outcome:o.d,approvedMinor:m.minor,deniedLines:lines,remittanceRef:o.rm.trim(),responseSha256:sha});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const confirm:Act={id:"confirm2",label:w("Confirm"),icon:<CheckCheck aria-hidden="true"/>,kind:"p",form:{title:w("Confirm the adjudication"),ok:w("Confirm"),info:w("A different person from the one who recorded it."),
   fields:[{k:"c",label:w("I have seen the insurer's answer"),type:"check"}],run:async o=>{if(o.c!=="true")return w("Fill in:")+" "+w("I have seen the insurer's answer");
    const r=await post("adjudication-confirm/"+str(recorded[0]?.id),{...v,claimId:id});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const settle:Act={id:"settle",label:w("Record money"),icon:<Coins aria-hidden="true"/>,kind:"p",form:{title:w("Record the money received"),ok:w("Settle"),info:w("The amount must equal what was accepted."),
   fields:[{k:"amt",label:w("Amount received"),type:"money"},{k:"r",label:w("Bank reference"),type:"text"}],
   run:async o=>{const m=toMinor(o.amt,dec);if(!m.ok)return w("Fill in:")+" "+w("Amount received");const r=await post("settlement/"+id,{...v,paymentRef:o.r.trim(),amountMinor:m.minor});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const grounds=rules.rows.filter(r=>r.rule_kind==="APPEAL_GROUND"&&r.code_system==="APPEAL"&&!r.retired_at);
  const appeal:Act={id:"appeal",label:w("Appeal"),icon:<Gavel aria-hidden="true"/>,form:{title:w("Appeal"),ok:w("Send appeal"),icon:<Gavel aria-hidden="true"/>,onChange:k=>{if(k==="doc")setSha("");},
   fields:[{k:"g",label:w("Insurer's appeal ground"),type:"select",options:grounds.map(r=>({v:str(r.code),l:str(r.description)||str(r.code)}))},{k:"n",label:w("Decision appealed and why"),type:"area",optional:true,disabled:w(NOT_KEPT)},
    {k:"dref",label:w("Documents"),type:"text"},fileField("doc",w("Documents")+" ("+w("file")+")",setSha)],
   run:async o=>{const ev=doc(o);if(!ev)return insuranceRefusal("evidence_required",lang);const a=adj.filter(x=>x.status==="CONFIRMED").pop();if(!a)return insuranceRefusal("not_appealable",lang);
    const r=await post("appeal/"+id,{...v,adjudicationId:a.id,groundCode:o.g,evidence:ev});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const appres:Act={id:"appres",label:w("Appeal outcome"),icon:<Gavel aria-hidden="true"/>,kind:"p",form:{title:w("Outcome of the appeal"),ok:w("Save"),onChange:k=>{if(k==="f")setSha("");},
   fields:[{k:"d",label:w("Outcome"),type:"select",options:["OVERTURNED","PARTIAL","UPHELD"].map(x=>({v:x,l:lbl(x,lang)}))},{k:"amt",label:w("Amount now approved"),type:"money"},{k:"r",label:w("Reference"),type:"text"},fileField("f",w("Answer file"),setSha)],
   run:async o=>{const m=toMinor(o.amt,dec);if(!m.ok)return w("Fill in:")+" "+w("Amount now approved");if(!sha)return w("Fill in:")+" "+w("Answer file");const ap=appeals[appeals.length-1];if(!ap)return insuranceRefusal("not_found",lang);
    const r=await post("appeal-decision/"+str(ap.id),{...v,claimId:id,outcome:o.d,approvedMinor:m.minor,decisionRef:o.r.trim(),decisionSha256:sha});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const writeoff:Act={id:"writeoff",label:w("Write off"),icon:<Eraser aria-hidden="true"/>,form:{title:w("Write off this claim"),ok:w("Write off"),icon:<Eraser aria-hidden="true"/>,info:w("The claim is closed for good. The amount returns to what the patient owes; the insurer's share is given up."),
   fields:[{k:"why",label:w("Reason"),type:"area"}],
   run:async o=>{const r=await post("claim-writeoff/"+id,{expectedVersion:numv(cl.version),reason:o.why.trim()});if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
  const at=FLOW.indexOf(s);
  return <><Who n={names(cl.patient_ref)} sub={short(id)+" · "+payerName(cl.payer_id)}/><Amount label={w("Claimed")}>{f.money(cl.total_minor,cur)}</Amount>
   <ol className="cx-steps">{FLOW.map((x,k)=><li key={x} className={k<at?"done":k===at?"now":undefined}>{lbl(x,lang)}</li>)}</ol>
   <KV rows={[[w("State"),<Badge key="s" s={lbl(s,lang)} code={s}/>],[w("Diagnosis"),str(cl.diagnosis_code)||"—"],[w("Version"),String(numv(cl.claim_version??cl.version)||1)],[w("Prepared by"),cl.prepared_by_me===true?w("You"):w("Another person")]]}/>
   {lastAdj&&lastAdj.outcome!=="PAID"&&<Note tone="urg">{lbl(lastAdj.outcome,lang)}</Note>}
   <Actions items={[s==="DRAFT"&&prep,s==="VALIDATED"&&send,s==="SUBMITTED"&&!recorded.length&&adjAct,s==="SUBMITTED"&&recorded.length>0&&confirm,s==="ADJUDICATED"&&!denied&&settle,s==="ADJUDICATED"&&lastAdj?.outcome!=="PAID"&&appeal,
    s==="APPEALED"&&appres,s==="VALIDATED"&&revise,(s==="DRAFT"||s==="VALIDATED")&&cancel,s==="ADJUDICATED"&&denied&&writeoff]} open={open} setOpen={setOpen} onDone={done}/></>;};
 const rows=claims.rows;const cur=str(rows[0]?.currency);const sum=(l:R[])=>f.money(l.reduce((s,x)=>s+numv(x.total_minor),0),cur);
 const cols:Col<R>[]=[{t:w("Claim"),f:x=><b>{short(x.id)}</b>,sort:x=>str(x.id)},{t:w("Patient"),f:x=><Who n={names(x.patient_ref)}/>,sort:x=>names(x.patient_ref)},{t:w("Insurer"),f:x=>payerName(x.payer_id),sort:x=>payerName(x.payer_id)},
  {t:w("Diagnosis"),f:x=>str(x.diagnosis_code)||"—"},{t:w("Amount"),num:true,f:x=>f.money(x.total_minor,x.currency),sort:x=>numv(x.total_minor)},{t:w("State"),f:x=><Badge s={lbl(x.status,lang)} code={x.status}/>,sort:x=>str(x.status)}];
 return <Page>
  <Head icon={<FileText aria-hidden="true"/>} title={w("Claims")} sub={w("Create, check, send, adjudicate, confirm, settle, appeal")}><Actions items={[newClaim]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Gate failure={claims.failure}/>
  <Kpis items={[{t:w("Drafts"),v:String(rows.filter(x=>x.status==="DRAFT").length),icon:<Pencil/>},{t:w("With insurers"),v:sum(rows.filter(x=>x.status==="SUBMITTED"||x.status==="APPEALED")),icon:<Send/>,tone:"warn"},
   {t:w("Denied"),v:"—",icon:<X/>,tone:"urg",sub:w("Read on each claim")},{t:w("Settled"),v:sum(rows.filter(x=>x.status==="SETTLED")),icon:<CheckCheck/>,tone:"ok"}]}/>
  <List label={w("Claims")} rows={rows} cols={cols} rowKey={x=>str(x.id)} search={x=>short(x.id)+" "+names(x.patient_ref)+" "+payerName(x.payer_id)}
   chips={["DRAFT","VALIDATED","SUBMITTED","ADJUDICATED","APPEALED","SETTLED","CANCELLED"].map(k=>({key:k,label:lbl(k,lang)}))} chipOf={x=>[str(x.status)]} sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={panel} empty={w("Nothing to show.")}/>
  <Grid2 insight><Chart title={w("Claims by state")} sub={w("Amount")}><HBars rows={tally(rows.filter(x=>str(x.currency)===cur),x=>lbl(x.status,lang),x=>numv(x.total_minor))} fmt={n=>f.money(n,cur)} none={w("Nothing yet")}/></Chart>
   <Chart title={w("Claims by insurer")} sub={w("Share")}><Donut rows={tally(rows.filter(x=>str(x.currency)===cur),x=>payerName(x.payer_id),x=>numv(x.total_minor))} label={w("Claims by insurer")} fmt={n=>f.money(n,cur)} short={n=>f.short(n,cur)} unit={cur} none={w("Nothing yet")}/></Chart></Grid2>
  {toast.node}
 </Page>;
}

/* ------------------------------------------------------------------ Insurers & rules */
export function InsurersRules(){
 const w=useW();const {lang}=useBilling();const toast=useToast();const post=usePost();
 const [tick,setTick]=useState(0);const [open,setOpen]=useState<string|null>(null);const [sel,setSel]=useState<string|null>(null);const [ruleFor,setRuleFor]=useState("");
 const payers=useIns("payers",{limit:100},[tick]);const rp=ruleFor||str(payers.rows[0]?.id);const rules=useIns(rp?"rules/"+rp:null,undefined,[tick,rp]);
 const done=(m:string)=>{setTick(x=>x+1);toast.show(m);};
 const st=(p:R)=>p.status==="ACTIVE"?"Active":p.status==="SUSPENDED"||p.status==="REFUSED"?"Ended":"Proposed";
 const newpay:Act={id:"newpay",label:w("New insurer"),icon:<Plus aria-hidden="true"/>,kind:"p",form:{title:w("New insurer"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
  fields:[{k:"n",label:w("Name"),type:"text"},{k:"code",label:w("Code"),type:"text",optional:true},{k:"pct",label:w("Pays (%)"),type:"text",optional:true},{k:"days",label:w("Days to send a claim"),type:"text",optional:true}],
  run:async o=>{const n=o.n.trim();if(n.length<2||n.length>160)return w("Fill in:")+" "+w("Name");
   const pct=o.pct.trim().replace(",","."),days=o.days.trim();
   if(pct&&!(/^\d{1,3}(\.\d{1,2})?$/.test(pct)&&Number(pct)<=100))return w("Fill in:")+" "+w("Pays (%)");
   if(days&&!(/^\d{1,3}$/.test(days)&&Number(days)>=1&&Number(days)<=730))return w("Fill in:")+" "+w("Days to send a claim");
   // The service keeps the patient's share; the drawn "Pays (%)" is the insurer's part (100 minus it).
   const r=await post("payer-create",{name:n,code:o.code.trim()||null,patientSharePercent:pct?Math.round((100-Number(pct))*100)/100:null,claimDays:days?Number(days):null});
   if(!r.ok)return r.msg;done(w("Saved"));return "";}}};
 const [authFor,setAuthFor]=useState<Record<string,string>>({});
 const payerIds=payers.rows.map(p=>str(p.id)).join(",");
 useEffect(()=>{let live=true;const ids=payerIds?payerIds.split(","):[];
  void Promise.all(ids.map(id=>api<R[]>("GET","rules/"+id).then(r=>[id,r.ok&&Array.isArray(r.data)?r.data:[]] as [string,R[]]))).then(all=>{if(!live)return;
   setAuthFor(Object.fromEntries(all.map(([id,rs])=>[id,rs.filter(r=>r.rule_kind==="AUTH_REQUIRED"&&r.requires_authorization===true&&!r.retired_at&&r.review_status!=="REFUSED").map(r=>str(r.description)||str(r.code)).join(", ")])));});
  return()=>{live=false;};},[payerIds,tick]);
 const needs=(p:R)=>[str(p.needs_authorization_note),authFor[str(p.id)]].filter(Boolean).join(" · ")||"—";
 const terms=useIns(sel?"terms/"+sel:null,undefined,[tick,sel]);const termsOpen=terms.rows.find(t=>t.status==="PROPOSED");
 const pays=(p:R)=>p.patient_share_percent==null||str(p.patient_share_percent)===""?"—":String(Math.round((100-Number(p.patient_share_percent))*100)/100)+"%";
 const refuse:(p:R)=>Act=p=>({id:"rejectpayer",label:w("Refuse"),icon:<X aria-hidden="true"/>,form:{title:w("Refuse"),ok:w("Refuse"),icon:<X aria-hidden="true"/>,
  fields:[{k:"why",label:w("Why"),type:"area"}],
  run:async o=>{const why=o.why.trim();if(!why)return w("Fill in:")+" "+w("Why");const r=await post("payer-refuse/"+str(p.id),{expectedVersion:numv(p.version),reason:why});if(!r.ok)return r.msg;done(w("Refused"));return "";}}});
 const panel=(p:R)=>{const status=(target:"ACTIVE"|"SUSPENDED")=>({form:{title:w(target==="ACTIVE"?"Second person: activate":"Suspend this insurer"),ok:w(target==="ACTIVE"?"Activate":"Suspend"),
   fields:target==="SUSPENDED"?[{k:"why",label:w("Why"),type:"area" as const,optional:true}]:[],
   run:async(o:Record<string,string>)=>{const r=await post("payer-status/"+str(p.id),{expectedVersion:numv(p.version),target,reason:str(o.why).trim()||null});if(!r.ok)return r.msg;done(w("Saved"));return "";}}});
  const s=st(p);
  return <><h2>{str(p.name)}</h2><KV rows={[[w("Code"),str(p.payer_code)||"—"],[w("Pays"),pays(p)],[w("Permission needed for"),needs(p)],[w("Days to claim"),str(p.claim_days)||"—"],[w("State"),<Badge key="s" s={s}/>]]}/>
   {termsOpen&&termsOpen.payer_id===p.id&&<Note tone="warn">{w("Waiting for a second person")}: {w("Insurer pays (%)")} {termsOpen.patient_share_percent==null?"—":String(Math.round((100-Number(termsOpen.patient_share_percent))*100)/100)} · {w("Days to send a claim")} {str(termsOpen.claim_days)||"—"} · {str(termsOpen.reason)}</Note>}
   <Actions items={[{id:"rules",label:w("Change rules"),icon:<Pencil aria-hidden="true"/>,kind:"p",form:{title:w("Change the rules"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
     fields:[{k:"pct",label:w("Insurer pays (%)"),type:"text",optional:true,def:p.patient_share_percent==null?"":String(Math.round((100-Number(p.patient_share_percent))*100)/100)},
      {k:"auth",label:w("Needs permission for"),type:"text",optional:true,def:str(p.needs_authorization_note)},{k:"days",label:w("Days to send a claim"),type:"text",optional:true,def:str(p.claim_days)},
      {k:"why",label:w("Why"),type:"area"}],
     run:async(o:Record<string,string>)=>{setRuleFor(str(p.id));const pct=o.pct.trim().replace(",","."),days=o.days.trim();
      if(pct&&!(/^\d{1,3}(\.\d{1,2})?$/.test(pct)&&Number(pct)<=100))return w("Fill in:")+" "+w("Insurer pays (%)");
      if(days&&!(/^\d{1,3}$/.test(days)&&Number(days)>=1&&Number(days)<=730))return w("Fill in:")+" "+w("Days to send a claim");
      const r=await post("terms-propose/"+str(p.id),{patientSharePercent:pct?Math.round((100-Number(pct))*100)/100:null,claimDays:days?Number(days):null,needsAuthorization:o.auth.trim()||null,reason:o.why.trim()});
      if(!r.ok)return r.msg;done(w("Sent for approval"));return "";}}},
    termsOpen&&termsOpen.payer_id===p.id&&{id:"approveterms",label:w("Second person: approve"),icon:<CheckCheck aria-hidden="true"/>,kind:"p" as const,form:{title:w("Change the rules"),ok:w("Approve"),fields:[],
     run:async()=>{const r=await post("terms-decision/"+str(termsOpen.id),{decision:"APPROVED"});if(!r.ok)return r.msg;done(w("Saved"));return "";}}},
    termsOpen&&termsOpen.payer_id===p.id&&{id:"refuseterms",label:w("Refuse"),icon:<X aria-hidden="true"/>,form:{title:w("Refuse"),ok:w("Refuse"),fields:[{k:"why",label:w("Why"),type:"area" as const}],
     run:async(o:Record<string,string>)=>{const r=await post("terms-decision/"+str(termsOpen.id),{decision:"REFUSED",reason:o.why.trim()});if(!r.ok)return r.msg;done(w("Refused"));return "";}}},
    s==="Active"&&{id:"susp",label:w("Suspend"),icon:<Pause aria-hidden="true"/>,...status("SUSPENDED")},
    s==="Proposed"&&{id:"activate",label:w("Second person: activate"),icon:<CheckCheck aria-hidden="true"/>,kind:"p" as const,...status("ACTIVE")},
    s==="Proposed"&&refuse(p),
    s==="Ended"&&{id:"reactivate",label:w("Reactivate"),icon:<RefreshCw aria-hidden="true"/>,...status("ACTIVE")}]} open={open} setOpen={setOpen} onDone={done}/></>;};
 const addRule:Act={id:"addrule",label:w("Add rule"),icon:<Plus aria-hidden="true"/>,kind:"p",form:{title:w("Add a payer rule"),ok:w("Send for approval"),icon:<Send aria-hidden="true"/>,
  fields:[{k:"p",label:w("Insurer"),type:"select",options:payers.rows.map(p=>({v:str(p.id),l:str(p.name)})),def:rp},{k:"kind",label:w("Rule"),type:"select",options:["CODE","AUTH_REQUIRED","APPEAL_GROUND"].map(k=>({v:k,l:k}))},
   {k:"system",label:w("Code system"),type:"text",optional:true},{k:"code",label:w("Code"),type:"text"},{k:"description",label:w("Description"),type:"text",optional:true}],
  run:async o=>{const b=payerRuleBody(o.kind==="APPEAL_GROUND"?{...o,system:"APPEAL",auth:"true"}:{...o,auth:"true"});if(!b)return insuranceRefusal("invalid",lang);
   const r=await post("rule-add/"+o.p,b);if(!r.ok)return r.msg;setRuleFor(o.p);done(w("Saved"));return "";}}};
 const cols:Col<R>[]=[{t:w("Insurer"),f:p=><b>{str(p.name)}</b>},{t:w("Pays"),num:true,f:p=>pays(p)},{t:w("Permission needed for"),f:p=>needs(p)},{t:w("Days to claim"),num:true,f:p=>str(p.claim_days)||"—"},{t:w("State"),f:p=><Badge s={st(p)}/>}];
 return <Page>
  <Head icon={<Building2 aria-hidden="true"/>} title={w("Insurers & rules")} sub={w("Insurers, their codes and rules. A second person activates.")}><Actions items={[newpay]} open={open} setOpen={setOpen} onDone={done}/></Head>
  <Gate failure={payers.failure}/>
  <List label={w("Insurers & rules")} rows={payers.rows} cols={cols} rowKey={p=>str(p.id)} search={p=>str(p.name)} chips={["Active","Proposed","Ended"].map(k=>({key:k,label:w(k)}))} chipOf={p=>[st(p)]}
   sel={sel} onSel={k=>{setSel(k);setOpen(null);}} panel={panel} empty={w("Nothing to show.")}/>
  <Card title={w("Rules by insurer")}>
   <div className="cx-period"><label>{w("Insurer")}<select className="in" value={rp} onChange={e=>setRuleFor(e.target.value)}>{payers.rows.map(p=><option key={str(p.id)} value={str(p.id)}>{str(p.name)}</option>)}</select></label></div>
   <table className="list-rows cx-tb"><caption className="sr">{w("Rules by insurer")}</caption><thead><tr>{["Rule","Code system","Code","Description","State",""].map(h=><th key={h} scope="col">{h?w(h):<span className="sr">{w("Action")}</span>}</th>)}</tr></thead>
    <tbody>{rules.rows.map(r=><tr key={str(r.id)}><td data-l={w("Rule")}>{str(r.rule_kind)}</td><td data-l={w("Code system")}>{str(r.code_system)}</td><td data-l={w("Code")}><code>{str(r.code)}</code></td><td data-l={w("Description")}>{str(r.description)||"—"}</td>
     <td data-l={w("State")}><Badge s={r.retired_at?"Retired":r.review_status==="PROPOSED"?"Proposed":r.review_status==="REFUSED"?"Refused":"Active"}/></td>
     <td>{!r.retired_at&&r.review_status==="PROPOSED"&&<Btn label={w("Approve")} icon={<CheckCheck aria-hidden="true"/>} kind="p" onClick={()=>void post("rule-review/"+str(r.id),{decision:"APPROVED"}).then(x=>done(x.ok?w("Saved"):x.msg))}/>}
      {!r.retired_at&&r.review_status!=="PROPOSED"&&r.review_status!=="REFUSED"&&<Btn label={w("Retire")} icon={<Archive aria-hidden="true"/>} onClick={()=>void post("rule-retire/"+str(r.id),{}).then(x=>done(x.ok?w("Saved"):x.msg))}/>}</td></tr>)}</tbody></table>
   {!rules.rows.length&&<p style={{color:"var(--muted)"}}>{w("Nothing to show.")}</p>}
   <Actions items={[addRule]} open={open} setOpen={setOpen} onDone={done}/>
  </Card>
  <Grid2 insight><Chart title={w("Share each insurer pays")} sub={w("Percent")}><HBars rows={payers.rows.filter(p=>p.patient_share_percent!=null&&str(p.patient_share_percent)!=="").map(p=>[str(p.name),Math.round((100-Number(p.patient_share_percent))*100)/100] as [string,number])} fmt={String} none={w("Nothing to show.")}/></Chart>
   <Chart title={w("Days allowed to claim")} sub={w("Days")}><HBars rows={payers.rows.filter(p=>p.claim_days!=null&&str(p.claim_days)!=="").map(p=>[str(p.name),Number(p.claim_days)] as [string,number])} fmt={String} none={w("Nothing to show.")}/></Chart></Grid2>
  {toast.node}
 </Page>;
}

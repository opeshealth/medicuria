"use client";
/**
 * My work of the gate attendant. No drawing exists for this job, so it uses the drawn home parts: the welcome line, the figures and two
 * lists, visitors expected today and visitors inside. Passes, blocks and every check in or out are the HR service's (visitors/*); the
 * staff ID scan is the existing gate scan. Patients and appointments are not shown: the job has no right to them.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {Ban,DoorOpen,LogIn,LogOut,Plus,Search,TicketCheck,Users} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {facilityDayOf,facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {call,newKey,type Failure} from "../../lib/hr/client";
import {useHomeSeal} from "../../lib/nursing/home-seal";
import {StateMessage} from "../dashboards/kit";
import {Card,Empty,Kpis,Table,cx,drawnCss as css,glassClass} from "../drawn-work/DrawnWork";
import {FormDialog} from "../drawn-work/DrawnKit";
import {GateAttendance} from "../hr/GateAttendance";
import {StockShell} from "../stock-office/StockShell";

type Pass={id:string;code:string;visitorName:string;phone:string|null;wardLabel:string|null;validFrom:string;validUntil:string;status:"ISSUED"|"CHECKED_IN"|"CHECKED_OUT"|"REVOKED";checkedInAt?:string|null;gateStatus?:string};
type Blocked={id:string;name:string;phone:string|null;reason:string|null};
type Read<T>={state:"loading"}|{state:"ok";items:T[];/** Longest validity of a pass, in hours: sent with the passes. */maxHours?:number}|{state:"failed";kind:Failure["kind"]};
const WORDS={
 en:{welcome:"Welcome back,",role:"Gate attendant",find:"Find a pass",issue:"Issue a pass",expected:"Expected today",inside:"Visitors inside",blocked:"Not allowed in",passes:"passes",now:"now",people:"people",
  visitor:"Visitor",going:"Going to",until:"Valid until",since:"Inside since",checkIn:"Check in",checkOut:"Check out",code:"Pass code",look:"Find",close:"Close",
  noneExpected:"No visitor is expected now.",noneInside:"No visitor is inside.",noneBlocked:"Nobody is on this list.",reason:"Reason",loading:"Loading…",
  failed:"This could not be read. This does not mean it is empty.",denied:"Your job does not include this list.",login:"Sign in again to continue.",
  name:"Visitor name",phone:"Phone",hours:"Valid for (hours)",hoursHint:(n:number)=>`At most ${n} h in this hospital.`,late:"The visit time is over",
  issued:(c:string)=>`Pass ${c} issued.`,entered:(n:string)=>`${n} is checked in.`,left:(n:string)=>`${n} is checked out.`,from:(d:string)=>`from ${d}`,
  gate:{VALID:"This pass is valid.",NOT_YET_VALID:"This pass is not valid yet.",EXPIRED:"This pass is over. Issue a new one.",BLOCKED:"This person is on the list of people not allowed in. Call your supervisor.",CHECKED_IN:"This visitor is inside.",CHECKED_OUT:"This visitor already left.",REVOKED:"This pass was cancelled."} as Record<string,string>,
  errors:{not_found:"No pass has this code.",visitor_blocked:"This person is on the list of people not allowed in. Call your supervisor.",permission_denied:"Your job does not include this step.",invalid_transition:"This pass cannot be used for this step. Read the list again.",invalid_visitor:"Check the name, the phone and the hours."} as Record<string,string>,
  error:"Not saved. Check the network and try again."},
 fr:{welcome:"Bon retour,",role:"Agent du poste de garde",find:"Trouver un laissez-passer",issue:"Délivrer un laissez-passer",expected:"Attendus aujourd’hui",inside:"Visiteurs présents",blocked:"Entrée interdite",passes:"laissez-passer",now:"maintenant",people:"personnes",
  visitor:"Visiteur",going:"Se rend à",until:"Valable jusqu’à",since:"Présent depuis",checkIn:"Enregistrer l’entrée",checkOut:"Enregistrer la sortie",code:"Code du laissez-passer",look:"Trouver",close:"Fermer",
  noneExpected:"Aucun visiteur n’est attendu pour l’instant.",noneInside:"Aucun visiteur n’est présent.",noneBlocked:"Personne n’est sur cette liste.",reason:"Motif",loading:"Chargement…",
  failed:"Ceci n’a pas pu être lu. Cela ne signifie pas que c’est vide.",denied:"Votre fonction ne donne pas accès à cette liste.",login:"Reconnectez-vous pour continuer.",
  name:"Nom du visiteur",phone:"Téléphone",hours:"Valable pendant (heures)",hoursHint:(n:number)=>`${n} h au plus dans cet hôpital.`,late:"L’heure de la visite est passée",
  issued:(c:string)=>`Laissez-passer ${c} délivré.`,entered:(n:string)=>`Entrée de ${n} enregistrée.`,left:(n:string)=>`Sortie de ${n} enregistrée.`,from:(d:string)=>`à partir de ${d}`,
  gate:{VALID:"Ce laissez-passer est valable.",NOT_YET_VALID:"Ce laissez-passer n’est pas encore valable.",EXPIRED:"Ce laissez-passer est périmé. Délivrez-en un nouveau.",BLOCKED:"Cette personne est sur la liste des entrées interdites. Appelez votre responsable.",CHECKED_IN:"Ce visiteur est présent.",CHECKED_OUT:"Ce visiteur est déjà sorti.",REVOKED:"Ce laissez-passer a été annulé."} as Record<string,string>,
  errors:{not_found:"Aucun laissez-passer n’a ce code.",visitor_blocked:"Cette personne est sur la liste des entrées interdites. Appelez votre responsable.",permission_denied:"Votre fonction ne permet pas cette étape.",invalid_transition:"Ce laissez-passer ne permet pas cette étape. Relisez la liste.",invalid_visitor:"Vérifiez le nom, le téléphone et les heures."} as Record<string,string>,
  error:"Non enregistré. Vérifiez le réseau et réessayez."},
};
async function read<T>(path:string):Promise<Read<T>>{
 const r=await call<{items:T[];maxHours?:number}>("GET",path);
 return r.ok?{state:"ok",items:Array.isArray(r.data?.items)?r.data.items:[],maxHours:r.data?.maxHours}:{state:"failed",kind:r.kind};
}

export function GateHome({user}:{user:string|null}){
 const [raw]=useShellLanguage();const lang=raw==="fr"?"fr":"en";const w=WORDS[lang];
 const seal=useHomeSeal();const profile=useFacilityProfile();
 const [passes,setPasses]=useState<Read<Pass>>({state:"loading"});const [blocked,setBlocked]=useState<Read<Blocked>>({state:"loading"});
 const [busy,setBusy]=useState("");const [said,setSaid]=useState<{ok:boolean;text:string}|null>(null);
 const [open,setOpen]=useState<"issue"|"find"|null>(null);const [found,setFound]=useState<Pass|null>(null);
 // Open passes hold both lists: those not used yet and the visitors inside. Someone inside after the visit time comes from the second read.
 const load=useCallback(async()=>{
  const [p,on,b]=await Promise.all([read<Pass>("visitors/passes"),read<Pass>("visitors/on-site"),read<Blocked>("visitors/blocked")]);
  setPasses(p.state!=="ok"?p:on.state!=="ok"?on:{state:"ok",maxHours:p.maxHours,items:[...p.items.filter(x=>x.status==="ISSUED"),...on.items]});setBlocked(b);},[]);
 useEffect(()=>{void load();const id=setInterval(()=>{if(document.visibilityState==="visible")void load();},30000);return()=>clearInterval(id);},[load]);
 // The hospital's own limit; 24 hours, its default, while the list has not been read.
 const longest=(passes.state==="ok"&&passes.maxHours)||24;
 const today=facilityToday(),items=passes.state==="ok"?passes.items:[];
 const expected=items.filter(p=>p.status==="ISSUED"&&(facilityDayOf(p.validFrom)??"")<=today),inside=items.filter(p=>p.status==="CHECKED_IN");
 const words=(code:string,details:string[]=[])=>code==="invalid_transition"&&details[0]&&w.gate[details[0]]?w.gate[details[0]]:w.errors[code]??w.error;
 const step=async(p:Pass,way:"check-in"|"check-out")=>{
  setBusy(p.id);setSaid(null);
  const r=await call<Pass>("POST","visitors/passes/"+encodeURIComponent(p.code)+"/"+way);
  setBusy("");setSaid(r.ok?{ok:true,text:way==="check-in"?w.entered(p.visitorName):w.left(p.visitorName)}:{ok:false,text:words(r.code,r.details)});
  setFound(null);await load();};
 // One key and one start time per pass being written: sending the same form again after a lost answer makes no second pass.
 const writing=useRef<{form:string;key:string;at:number}|null>(null);
 const date=new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:profile.timeZone||undefined}).format(new Date());
 const problem=(f:{kind:Failure["kind"]})=><StateMessage kind={f.kind==="forbidden"?"denied":f.kind==="unauthorized"?"login":"unavailable"} lang={lang}
  message={f.kind==="forbidden"?w.denied:f.kind==="unauthorized"?w.login:w.failed} onRetry={f.kind==="forbidden"||f.kind==="unauthorized"?undefined:()=>void load()}/>;
 const button=(p:Pass,way:"check-in"|"check-out")=><button key="a" type="button" className="button-primary b" disabled={busy!==""} onClick={()=>void step(p,way)}>
  {way==="check-in"?<LogIn aria-hidden="true"/>:<LogOut aria-hidden="true"/>}{way==="check-in"?w.checkIn:w.checkOut}</button>;
 const who=(p:Pass)=><span key="v"><b>{p.visitorName}</b><small>{[p.code,p.phone].filter(Boolean).join(" · ")}</small></span>;
 const n=(r:Read<unknown>,count:number)=>r.state==="ok"?count:"—";
 return <div className={seal.on?glassClass:undefined} style={seal.style}><StockShell><div data-gate-home="">
  <h1 id="my-work" className="visually-hidden">{lang==="fr"?"Mon travail":"My work"}</h1>
  <div className={css.homeTop}>
   <div className={css.welcome}><span>{w.welcome}</span><b>{user??""}</b><span>{w.role} · {date}</span></div>
   <button type="button" className={cx("button-primary",css.big)} onClick={()=>setOpen("issue")}><Plus aria-hidden="true"/>{w.issue}</button>
   <button type="button" className={cx("button-secondary",css.big)} onClick={()=>{setFound(null);setOpen("find");}}><Search aria-hidden="true"/>{w.find}</button>
   <GateAttendance lang={lang} kind="BADGE"/>
  </div>
  {said&&<p className={said.ok?css.line:css.crit} role={said.ok?"status":"alert"}>{said.text}</p>}
  {found&&<Card id="gate-found" title={found.visitorName} icon={TicketCheck}><p>{w.gate[found.gateStatus??""]??""} {found.wardLabel?w.going+" "+found.wardLabel+".":""}</p>
   <div className={css.actions}>{found.gateStatus==="VALID"?button(found,"check-in"):found.gateStatus==="CHECKED_IN"?button(found,"check-out"):null}</div></Card>}
  <Kpis label={w.role} items={[{key:"e",icon:TicketCheck,label:w.expected,value:n(passes,expected.length),sub:w.passes},{key:"i",icon:DoorOpen,label:w.inside,value:n(passes,inside.length),sub:w.now},
   {key:"b",icon:Ban,label:w.blocked,value:n(blocked,blocked.state==="ok"?blocked.items.length:0),sub:w.people}]}/>
  <Card id="gate-expected" title={w.expected} icon={TicketCheck} flush>{passes.state==="loading"?<StateMessage kind="loading" lang={lang} message={w.loading}/>:passes.state==="failed"?problem(passes)
   :expected.length===0?<Empty>{w.noneExpected}</Empty>:<Table caption={w.expected} cols={[w.visitor,w.going,w.until,""]} rows={expected.map(p=>({key:p.id,cells:[who(p),p.wardLabel??"—",showTime(p.validUntil),button(p,"check-in")]}))}/>}</Card>
  <Card id="gate-inside" title={w.inside} icon={Users} flush>{passes.state==="loading"?<StateMessage kind="loading" lang={lang} message={w.loading}/>:passes.state==="failed"?problem(passes)
   :inside.length===0?<Empty>{w.noneInside}</Empty>:<Table caption={w.inside} cols={[w.visitor,w.going,w.since,""]} rows={inside.map(p=>({key:p.id,cells:[who(p),p.wardLabel??"—",
    <span key="s">{p.checkedInAt?showTime(p.checkedInAt):"—"}{Date.parse(p.validUntil)<Date.now()&&<small>{w.late}</small>}</span>,button(p,"check-out")]}))}/>}</Card>
  <Card id="gate-blocked" title={w.blocked} icon={Ban} flush>{blocked.state==="loading"?<StateMessage kind="loading" lang={lang} message={w.loading}/>:blocked.state==="failed"?problem(blocked)
   :blocked.items.length===0?<Empty>{w.noneBlocked}</Empty>:<Table caption={w.blocked} cols={[w.visitor,w.reason]} rows={blocked.items.map(b=>({key:b.id,cells:[<span key="v"><b>{b.name}</b>{b.phone&&<small>{b.phone}</small>}</span>,b.reason??"—"]}))}/>}</Card>
  {open==="issue"&&<FormDialog lang={lang} title={w.issue} ok={w.issue} close={w.close} onClose={()=>setOpen(null)}
   fields={[{name:"name",label:w.name,required:true},{name:"phone",label:w.phone},{name:"going",label:w.going},{name:"hours",label:w.hours,type:"number",value:String(Math.min(4,longest)),min:1,max:longest,required:true,hint:w.hoursHint(longest)}]}
   onSubmit={async v=>{const hours=Number(v.hours);if(!Number.isInteger(hours)||hours<1||hours>longest)return w.hoursHint(longest);
    const form=JSON.stringify(v);if(writing.current?.form!==form)writing.current={form,key:newKey(),at:Date.now()};
    const {key,at}=writing.current,until=new Date(at+hours*3_600_000).toISOString();
    const r=await call<Pass>("POST","visitors/passes",{key,body:{visitorName:v.name,phone:v.phone||null,patientRef:null,wardLabel:v.going||null,validFrom:null,validUntil:until}});
    if(!r.ok){if(r.status>=400&&r.status<500&&r.status!==401)writing.current=null;return words(r.code,r.details);}
    writing.current=null;setOpen(null);setSaid({ok:true,text:w.issued(r.data.code)});void load();return null;}}/>}
  {open==="find"&&<FormDialog lang={lang} title={w.find} ok={w.look} close={w.close} onClose={()=>setOpen(null)} fields={[{name:"code",label:w.code,required:true}]}
   onSubmit={async v=>{const code=v.code.toUpperCase().replace(/\s/g,"");if(!/^[A-Z0-9-]{4,32}$/.test(code))return w.errors.not_found;
    const r=await call<Pass>("GET","visitors/passes/"+encodeURIComponent(code));if(!r.ok)return words(r.code,r.details);
    setSaid(null);setFound(r.data);setOpen(null);return null;}}/>}
 </div></StockShell></div>;
}

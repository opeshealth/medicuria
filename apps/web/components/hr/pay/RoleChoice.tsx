"use client";
/**
 * G-S03 "Facility, job and shift" (22-account-recovery-and-role.html, role screen), drawn field for field in English and French.
 * GET /api/v1/hr/me/workspace lists only what the person may choose: their own facility (from the verified token), their own job
 * and this facility's shifts. "Enter workspace" records the choice (POST /me/workspace, V738, each choice a new audited row) and
 * shows the drawn "Workspace opened" step with "Change job or shift". With exactly one facility and one job those lists are
 * preselected. Nothing is invented: when the service cannot be read the selects stay empty with the reason.
 */
import {LogIn,LogOut,RefreshCw} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {call} from "../../../lib/hr/client";
import {unlessLost} from "../../../lib/clinical/server-message";
import {jobTitle} from "../../../lib/service-names";
import {useHospitalName} from "../../../lib/hospital-name";
import {Dw22} from "../../drawn/Dw22";

const W={
 en:{title:"Choose where you are working",sub:"Only places and jobs you are allowed appear here.",facility:"Facility",job:"Job",shift:"Shift",enter:"Enter workspace",out:"Sign out",choose:"Choose",
  fill:"Fill in every field.",opened:"Workspace opened",openedSub:"Your choice is recorded. You can change it from your profile.",change:"Change job or shift",thisHospital:"This hospital",
  off:"The list of the facilities, jobs and shifts you may choose could not be read. Nothing is shown and nothing is saved.",failed:"Your choice was not saved. Try again.",again:"Read the lists again",
  noJob:"No job is recorded for your account. Human Resources links your account to your staff file.",noShift:"No shift is set up yet. Human Resources adds the shifts under Rosters."},
 fr:{title:"Choisissez votre poste de travail",sub:"Seuls les lieux et fonctions autorisés apparaissent ici.",facility:"Établissement",job:"Fonction",shift:"Poste",enter:"Ouvrir mon espace",out:"Se déconnecter",choose:"Choisir",
  fill:"Remplissez tous les champs.",opened:"Espace ouvert",openedSub:"Votre choix est enregistré. Vous pouvez le changer depuis votre profil.",change:"Changer de fonction ou de poste",thisHospital:"Cet hôpital",
  off:"La liste des établissements, fonctions et postes que vous pouvez choisir n’a pas pu être lue. Rien n’est affiché ni enregistré.",failed:"Votre choix n’a pas été enregistré. Réessayez.",again:"Relire les listes",
  noJob:"Aucune fonction n’est enregistrée pour votre compte. Les ressources humaines associent votre compte à votre dossier.",noShift:"Aucun poste horaire n’est encore créé. Les ressources humaines les ajoutent dans les plannings."},
} as const;
type Options={facilities:{id:string}[];jobs:{id:string;title:string;departmentName?:string}[];shifts:{id:string;code:string;startTime:string;endTime:string}[];
 current:{positionId:string;shiftTemplateId:string}|null};
const hm=(v:string)=>String(v??"").slice(0,5);

export function RoleChoice(){
 const [lang]=useShellLanguage();
 const w=W[lang==="fr"?"fr":"en"];
 const hospital=useHospitalName(lang==="fr"?"fr":"en");
 const [opts,setOpts]=useState<Options|null>(null);
 const [failed,setFailed]=useState(false);
 const [tick,setTick]=useState(0);
 const [v,setV]=useState({fac:"",job:"",shift:""});
 const [msg,setMsg]=useState("");
 const [step,setStep]=useState(1);
 const [busy,setBusy]=useState(false);
 const key=useMemo(()=>crypto.randomUUID(),[step,v.fac,v.job,v.shift]);
 useEffect(()=>{const c=new AbortController();setFailed(false);
  call<Options>("GET","me/workspace",{signal:c.signal}).then(r=>{
   if(!r.ok){if(r.code!=="aborted")setFailed(true);return;}
   setOpts(r.data);
   setV({fac:r.data.facilities.length===1?r.data.facilities[0]!.id:"",job:r.data.jobs.length===1?r.data.jobs[0]!.id:"",shift:r.data.current?.shiftTemplateId??""});
  });
  return()=>c.abort();},[tick]);
 const submit=async(e:React.FormEvent)=>{e.preventDefault();
  if(!v.fac||!v.job||!v.shift){setMsg(w.fill);return;}
  setBusy(true);setMsg("");
  const r=await call("POST","me/workspace",{key,body:{facilityId:v.fac,positionId:v.job,shiftTemplateId:v.shift}});
  setBusy(false);
  if(r.ok)setStep(2);else setMsg(unlessLost(r.code,lang,w.failed));
 };
 const off=failed||!opts;
 if(step===2)return <Dw22><main><section aria-labelledby="rc-title">
  <h1 id="rc-title" className="ok">{w.opened}</h1><p>{w.openedSub}</p>
  <div className="row"><button type="button" onClick={()=>setStep(1)}><RefreshCw aria-hidden="true" size={18}/> {w.change}</button></div>
 </section></main></Dw22>;
 return <Dw22><main>
  <section aria-labelledby="rc-title">
   <h1 id="rc-title">{w.title}</h1><p>{w.sub}</p>
   <form noValidate onSubmit={submit}>
    <label htmlFor="rc-fac">{w.facility}</label>
    <select id="rc-fac" disabled={off} aria-describedby={off?"rc-off":undefined} value={v.fac} onChange={e=>setV({...v,fac:e.target.value})}>
     <option value="">{off?"—":w.choose}</option>{opts?.facilities.map(f=><option key={f.id} value={f.id}>{hospital??w.thisHospital}</option>)}</select>
    <label htmlFor="rc-job">{w.job}</label>
    <select id="rc-job" disabled={off} aria-describedby={off?"rc-off":undefined} value={v.job} onChange={e=>setV({...v,job:e.target.value})}>
     <option value="">{off?"—":w.choose}</option>{opts?.jobs.map(j=><option key={j.id} value={j.id}>{jobTitle(j.title,lang==="fr"?"fr":"en")}</option>)}</select>
    <label htmlFor="rc-shift">{w.shift}</label>
    <select id="rc-shift" disabled={off} aria-describedby={off?"rc-off":undefined} value={v.shift} onChange={e=>setV({...v,shift:e.target.value})}>
     <option value="">{off?"—":w.choose}</option>{opts?.shifts.map(s=><option key={s.id} value={s.id}>{s.code} {hm(s.startTime)}–{hm(s.endTime)}</option>)}</select>
    {off?<p id="rc-off" className="err" role="note">{failed?<>{w.off} <button type="button" onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true" size={18}/> {w.again}</button></>:""}</p>:<p className="err" role="alert">{msg}</p>}
    {/* An empty list would stop the person without a word: it says what is missing and who adds it. */}
    {opts&&!opts.jobs.length&&<p className="err" role="note">{w.noJob}</p>}{opts&&!opts.shifts.length&&<p className="err" role="note">{w.noShift}</p>}
    {/* Drawing 22 puts Sign out and Enter workspace in one row, Sign out first. Sign out still posts to the logout route
        through the separate form below (form="rc-out"), so it never submits the workspace choice. */}
    <div className="row"><button type="submit" form="rc-out"><LogOut aria-hidden="true" size={18}/> {w.out}</button><button type="submit" className="go" disabled={off||busy}><LogIn aria-hidden="true" size={18}/> {w.enter}</button></div>
   </form>
   <form id="rc-out" method="post" action="/api/auth/logout" hidden/>
  </section></main></Dw22>;
}

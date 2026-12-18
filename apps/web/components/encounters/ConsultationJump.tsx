"use client";
/**
 * Inside one of the consultations' extra screens (2-doctor.html "mc-more", 17 Dec 2026): "Back to consultations" and one dropdown of the
 * other screens in place of a strip of buttons. Only the screens the signed-in menu can open are listed; the screen itself is unchanged.
 */
import {useRouter} from "next/navigation";
import {ArrowLeft} from "lucide-react";
import {screenLabel,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {CONSULTATION_SCREENS} from "./ConsultationsPage";
import s from "../dashboards/doctor/drawn-more.module.css";

const path=(id:string)=>{try{return screenPath(id);}catch{return null;}};

export function ConsultationJump({current}:{current:string}){
 const router=useRouter(),sidebar=useSidebarRoutes(),[shell]=useShellLanguage();
 const lang=shell==="fr"?"fr":"en";
 const open=CONSULTATION_SCREENS.filter(id=>id===current||sidebar.includes(path(id)??""));
 const home=path("M05-S01");
 return <div className={s.jump} data-consultation-jump="">
  {home&&<button type="button" className="button-secondary" onClick={()=>router.push(home)}><ArrowLeft aria-hidden="true"/>{lang==="fr"?"Retour aux consultations":"Back to consultations"}</button>}
  {open.length>1&&<select className={s.jumpSelect} aria-label={lang==="fr"?"Écran":"Screen"} value={current} onChange={e=>{const to=path(e.target.value);if(to)router.push(to);}}>
   {open.map(id=><option key={id} value={id}>{screenLabel(id,lang)}</option>)}
  </select>}
 </div>;
}
export default ConsultationJump;

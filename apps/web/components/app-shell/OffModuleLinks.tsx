"use client";
/**
 * A link to a page of a switched-off module says so and stays on the page, whatever screen the link stands on: nothing typed is lost and nobody lands
 * somewhere else. One guard for all links, so no screen can forget it. Buttons that open a page by code are answered by the web server (proxy.ts).
 */
import {useEffect,useRef,useState} from "react";
import {Undo2} from "lucide-react";
import {moduleLabel} from "../../lib/app-shell/workforce-routes.mjs";
import {offIn,switchedOffModule} from "../../lib/app-shell/module-pages.mjs";
import styles from "./app-shell.module.css";

const T={
 en:{title:(name:string)=>`${name}: switched off`,why:"This module is switched off at this hospital, so its page cannot be opened. A hospital administrator can switch it on in the control panel, under Modules.",back:"Stay on this page"},
 fr:{title:(name:string)=>`${name} : désactivé`,why:"Ce module est désactivé dans cet hôpital : sa page ne peut pas être ouverte. Un administrateur de l’hôpital peut l’activer dans le panneau de configuration, sous Modules.",back:"Rester sur cette page"},
} as const;

export function OffModuleLinks({lang,statuses}:{lang:"en"|"fr";statuses:Readonly<Record<string,string>>}){
 const [closed,setClosed]=useState<string|null>(null),off=offIn(statuses).join(" ");
 useEffect(()=>{
  if(!off)return;
  // On the window and before everything else: the link's own handler would already have started the way to the page.
  const stop=(event:MouseEvent)=>{
   const link=event.target instanceof Element?event.target.closest("a[href]"):null;
   if(!link)return;
   const to=new URL(link.getAttribute("href")??"",window.location.href);
   const id=to.origin===window.location.origin?switchedOffModule(to.pathname,off.split(" "),to.search):null;
   if(!id)return;
   event.preventDefault();event.stopImmediatePropagation();setClosed(id);
  };
  window.addEventListener("click",stop,true);
  return()=>window.removeEventListener("click",stop,true);
 },[off]);
 return closed?<OffNotice id={closed} lang={lang} onClose={()=>setClosed(null)}/>:null;
}
/** The words in front of the page. Escape and the one button close it; the browser gives the focus back to the link. */
function OffNotice({id,lang,onClose}:{id:string;lang:"en"|"fr";onClose:()=>void}){
 const box=useRef<HTMLDialogElement>(null),t=T[lang],name=id==="PROGRAMMES"?(lang==="fr"?"Programmes de santé":"Health programmes"):moduleLabel(id,lang);
 useEffect(()=>{const d=box.current;if(d&&!d.open)d.showModal();},[]);
 return <dialog ref={box} className={styles.signOutAsk} aria-labelledby="module-off" aria-describedby="module-off-why" data-module-off={id} onClose={onClose}>
  <h2 id="module-off">{t.title(name)}</h2>
  <p id="module-off-why">{t.why}</p>
  <div><button type="button" className="button-secondary" onClick={()=>box.current?.close()}><Undo2 size={20} aria-hidden="true"/>{t.back}</button></div>
 </dialog>;
}

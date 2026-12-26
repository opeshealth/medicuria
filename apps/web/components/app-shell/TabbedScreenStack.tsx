"use client";
/** Shows the panels of one clinical address (/workforce/clinical/<screen>) as keyboard-operable tabs instead of one long page. Layout only. */
import {startTransition,useEffect,useState,type ReactNode} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {TabList,TabPanel} from "../dashboards/kit/Controls";

interface StackedTab {
 id:string;
 labelEn:string;
 labelFr:string;
 content:ReactNode;
}

/**
 * Unstacks multi-panel clinical/operations screens into accessible WAI-ARIA tabs
 * using the shared v3.0 kit TabList/TabPanel (44/48px touch targets, semantic tokens).
 */
export function TabbedScreenStack({tabs,ariaLabelEn="Workspace sections",ariaLabelFr="Sections de l’espace"}:{
 tabs:StackedTab[];
 ariaLabelEn?:string;
 ariaLabelFr?:string;
}){
 const [lang]=useShellLanguage();
 const [active,setActive]=useState(tabs[0]?.id??"");
 // A link from another page may name the tab it means (?part=config). A name that is not one of the tabs changes nothing: "current" below falls back.
 // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is known in the browser only
 useEffect(()=>{const part=new URLSearchParams(window.location.search).get("part");if(part)setActive(part);},[]);
 if(!tabs.length)return null;
 const current=tabs.some(t=>t.id===active)?active:tabs[0].id;
 return <div data-tabbed-screen-stack style={{display:"grid",gap:"var(--space-4)"}}>
  <TabList
   idPrefix="stack"
   label={lang==="fr"?ariaLabelFr:ariaLabelEn}
   active={current}
   onChange={id=>startTransition(()=>setActive(id))} // each tab loads its own code: the open tab stays until the next one is ready
   tabs={tabs.map(t=>({key:t.id,label:lang==="fr"?t.labelFr:t.labelEn}))}
  />
  {tabs.map(tab=>(
   <TabPanel key={tab.id} idPrefix="stack" tabKey={tab.id} active={tab.id===current}>
    {tab.content}
   </TabPanel>
  ))}
 </div>;
}

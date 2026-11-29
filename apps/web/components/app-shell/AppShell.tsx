"use client";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode,type MouseEvent as ReactMouseEvent} from "react";
import catalog from "../../lib/app-shell/catalog.json";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {csrfHeader} from "../../lib/clinical-bff";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {Activity,Ambulance,Archive,ArrowRightLeft,BadgeCheck,BarChart3,BedDouble,Bell,BookOpen,Boxes,BriefcaseBusiness,Building2,CalendarDays,ChartNoAxesCombined,ChevronDown,ClipboardCheck,ClipboardList,Database,Droplet,FileText,Files,FlaskConical,HeartPulse,History,Home,KeyRound,LayoutGrid,Monitor,Network,Package,Pill,Plug,Receipt,RefreshCw,ScanLine,Scissors,Settings,ShieldAlert,ShieldCheck,ShoppingCart,Stethoscope,Truck,UserRound,Users,Utensils,Wallet,Wrench} from "lucide-react";
import {resolveScreenId,isNavigableStatus} from "../../lib/app-shell/navigation-contract.mjs";
import styles from "./app-shell.module.css";

type Lang="en"|"fr";
const T={
 en:{skip:"Skip to content",menu:"Menu",closeMenu:"Close menu",nav:"Work areas",tasks:"Tasks in this work area",noAreas:"Your work areas appear here after your access is verified.",workforce:"Workforce",platform:"Platform",user:"Signed in as",facility:"Facility",noFacility:"Facility not in session",notSigned:"Not signed in",signIn:"Sign in",signOut:"Sign out",signOutFailed:"Sign-out failed. Try again.",crumb:"Breadcrumb",home:"Home",lang:"Display: EN or FR",toEn:"EN, show this page in English",toFr:"FR, show this page in French"},
 fr:{skip:"Aller au contenu",menu:"Menu",closeMenu:"Fermer le menu",nav:"Espaces de travail",tasks:"Tâches de cet espace",noAreas:"Vos espaces de travail apparaissent ici une fois votre accès vérifié.",workforce:"Personnel",platform:"Plateforme",user:"Connecté en tant que",facility:"Établissement",noFacility:"Établissement absent de la session",notSigned:"Non connecté",signIn:"Se connecter",signOut:"Se déconnecter",signOutFailed:"Échec de la déconnexion. Réessayez.",crumb:"Fil d’Ariane",home:"Accueil",lang:"Affichage : EN ou FR",toEn:"EN, afficher cette page en anglais",toFr:"FR, afficher cette page en français"},
} as const;

// These workstations already render a complete task navigator. Preserve it once in the workspace.
const DOMAIN_TASK_NAV_MODULES=new Set(["M02","M07","M08","M09","M10","M15","M16","M19","M20","M24","M26","M28","M30","M32","M34","M35","M36","M37","M38","M39","M40"]);
const AREA_ICONS:Record<string,typeof Home>={"patient-access":Users,clinical:Stethoscope,diagnostics:FlaskConical,support:Truck,revenue:Wallet,workforce:Users,platform:Settings,analytics:BarChart3};
// Exact navigation icons from UI/UX Master v1.1 module registers.
const MODULE_ICONS:Record<string,typeof Home>={M01:Users,M02:CalendarDays,M03:Activity,M04:BedDouble,M05:FileText,M06:HeartPulse,M07:ShieldAlert,M08:Pill,M09:ClipboardCheck,M10:ClipboardList,M11:FlaskConical,M12:ScanLine,M13:Package,M14:Scissors,M15:Droplet,M16:ArrowRightLeft,M17:Stethoscope,M18:UserRound,M19:Receipt,M20:BadgeCheck,M21:ShoppingCart,M22:Boxes,M23:Wrench,M24:BriefcaseBusiness,M25:Ambulance,M26:Utensils,M27:Archive,M28:ChartNoAxesCombined,M29:Building2,M30:BookOpen,M31:Files,M32:ShieldCheck,M33:KeyRound,M34:History,M35:Plug,M36:Monitor,M37:Bell,M38:RefreshCw,M39:Network,M40:Database};

// One transient, non-sensitive path survives workforce/platform layout remounts.
// Only registered task paths and the two workspace homes can receive post-route focus.
const FOCUS_DESTINATIONS=new Set(["/workforce","/platform",...catalog.shared.screens,...catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens))].map(entry=>typeof entry==="string"?entry:new URL(entry.route,"https://synqoria.invalid").pathname).filter(path=>/^\/(?:workforce|platform)(?:\/|$)/.test(path)));
let nextShellFocus:string|null=null;

type Crumb={label:string;href:string|null};
function crumbs(id:string|null,lang:Lang):Crumb[]{
 if(!id)return [];
 for(const group of catalog.groups)for(const module of group.modules){
  const found=module.screens.find(s=>s.id===id);
  if(found)return [{label:group[lang],href:null},{label:module[lang],href:found.route},{label:found[lang],href:null}];
 }
 const found=catalog.shared.screens.find(s=>s.id===id);
 return found?[{label:catalog.shared[lang],href:null},{label:found[lang],href:null}]:[];
}

export function AppShell({shell,state,children}:{shell:"workforce"|"platform";state:ShellState;children:ReactNode}){
 const pathname=usePathname()||"/";
 const [lang,change]=useShellLanguage();
 const [open,setOpen]=useState(false);
 const [currentHref,setCurrentHref]=useState(pathname);
 const [headerHeight,setHeaderHeight]=useState(64);
 const [signOutError,setSignOutError]=useState(false);
const router=useRouter();
 const refreshed=useRef(false);
 // The session cookie is SameSite=Strict, so the first page after the issuer's redirect arrives without it. The readable CSRF cookie
 // proves a session was just issued; one same-origin refresh then renders the real state. The server still verifies it.
 useEffect(()=>{
  if(state.signedIn||refreshed.current||!document.cookie.includes("__Host-synq_ops_csrf="))return;
  refreshed.current=true;
  router.refresh();
 },[state.signedIn,router]);
 const headerRef=useRef<HTMLElement>(null);
 useEffect(()=>{
  const header=headerRef.current;
  if(!header)return;
  const update=()=>setHeaderHeight(Math.ceil(header.getBoundingClientRect().height));
  update();
  const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(update):null;
  observer?.observe(header);
  window.addEventListener("resize",update);
  return()=>{observer?.disconnect();window.removeEventListener("resize",update);};
 },[]);
 const menuButton=useRef<HTMLButtonElement>(null);
 const firstLink=useRef<HTMLAnchorElement>(null);
 const t=T[lang];
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 useEffect(()=>{setOpen(false);},[pathname]);
 useEffect(()=>{
  const sync=()=>{if(nextShellFocus&&nextShellFocus!==window.location.pathname)nextShellFocus=null;setCurrentHref(window.location.pathname+window.location.search+window.location.hash);};
  sync();
  window.addEventListener("popstate",sync);
  window.addEventListener("hashchange",sync);
  window.addEventListener("synqoria:navigation-change",sync);
  return()=>{
   window.removeEventListener("popstate",sync);
   window.removeEventListener("hashchange",sync);
   window.removeEventListener("synqoria:navigation-change",sync);
  };
 },[pathname]);
 // Move focus out of a closed mobile drawer only after an ordinary shell navigation commits.
 useEffect(()=>{
  if(nextShellFocus!==pathname){nextShellFocus=null;return;}
  // Consume after the frame so StrictMode replay can cancel and reschedule safely.
  const frame=requestAnimationFrame(()=>{
   if(nextShellFocus!==pathname||window.location.pathname!==pathname)return;
   nextShellFocus=null;
   document.getElementById("app-content")?.focus({preventScroll:true});
  });
  return()=>cancelAnimationFrame(frame);
 },[pathname]);
 // Shared starting cards and shell links use the same existing navigation intent.
 useEffect(()=>{
  const mark=(event:Event)=>{
   const href=(event as CustomEvent<unknown>).detail;
   nextShellFocus=null;
   if(typeof href!=="string")return;
   try{
    const destination=new URL(href,window.location.href);
    if(destination.origin===window.location.origin&&destination.pathname!==window.location.pathname&&FOCUS_DESTINATIONS.has(destination.pathname))nextShellFocus=destination.pathname;
   }catch{/* Invalid or external hints never control focus. */}
  };
  const back=()=>{nextShellFocus=null;};
  window.addEventListener("synqoria:navigation-intent",mark);
  window.addEventListener("popstate",back);
  return()=>{window.removeEventListener("synqoria:navigation-intent",mark);window.removeEventListener("popstate",back);};
 },[pathname]);
 const navigateIntent=(event:ReactMouseEvent<HTMLAnchorElement>,href:string)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.currentTarget?.target&&event.currentTarget.target!=="_self"||event.currentTarget?.hasAttribute("download"))return;
  setCurrentHref(href);setOpen(false);
  window.dispatchEvent(new CustomEvent("synqoria:navigation-intent",{detail:href}));
 };
 const activeScreenId=useMemo(()=>{
  const selected=resolveScreenId(catalog,currentHref);if(selected)return selected;
  const url=new URL(currentHref,"https://synqoria.invalid");
  if(url.searchParams.has("screen")||url.hash)return null;
  // Existing module landing hubs use the unique parent of their registered task routes.
  const hubs=catalog.groups.flatMap(group=>group.modules).filter(module=>module.screens.length>0&&module.screens.every(screen=>new URL(screen.route,"https://synqoria.invalid").pathname.replace(/\/[^/]+$/,"")===url.pathname));
  return hubs.length===1?hubs[0].screens[0].id:null;
 },[currentHref]);
 useEffect(()=>{
  if(!open)return;
  firstLink.current?.focus();
  const key=(e:KeyboardEvent)=>{
    if(e.key==="Escape"){e.preventDefault();setOpen(false);menuButton.current?.focus();return;}
    if(e.key!=="Tab")return;
    const sidebar=document.getElementById("app-sidebar");
    const list=Array.from(sidebar?.querySelectorAll<HTMLElement>('a[href],summary,[tabindex]:not([tabindex="-1"])')||[])
      .filter(el=>el.getClientRects().length>0);
    if(!list.length)return;
    if(e.shiftKey&&document.activeElement===list[0]){e.preventDefault();list[list.length-1].focus();}
    else if(!e.shiftKey&&document.activeElement===list[list.length-1]){e.preventDefault();list[0].focus();}
   };
  window.addEventListener("keydown",key);
  return()=>window.removeEventListener("keydown",key);
 },[open]);
 const trail=useMemo(()=>crumbs(activeScreenId,lang),[activeScreenId,lang]);
 const platformGroups=catalog.groups.filter(group=>group.id==="platform");
 const contextualPlatform=platformGroups.map(group=>({...group,modules:group.modules.filter(module=>module.id!=="M28"&&module.screens.some(screen=>screen.id===activeScreenId))})).filter(group=>group.modules.length>0);
 const groups=shell==="platform"?platformGroups:[...catalog.groups.filter(g=>g.id!=="platform"),...platformGroups.map(g=>({...g,id:"analytics",en:"Analytics and reports",fr:"Analyses et rapports",modules:g.modules.filter(m=>m.id==="M28")})),...contextualPlatform];
 const workAreas=groups.map(group=>({...group,modules:group.modules.filter(module=>isNavigableStatus(state.statuses[module.id])).map(module=>({...module,screens:module.screens.filter(screen=>shell!=="workforce"||!screen.route.startsWith("/portal/"))})).filter(module=>module.screens.length>0)})).filter(group=>group.modules.length>0);
 const currentModule=workAreas.flatMap(group=>group.modules).find(module=>module.screens.some(screen=>screen.id===activeScreenId));
 const currentArea=workAreas.find(group=>group.modules.some(module=>module.id===currentModule?.id));
 const home=shell==="platform"?"/platform":"/workforce";
 const signOut=async()=>{
  setSignOutError(false);
  try{
   const res=await fetch("/api/operations/auth/logout",{method:"POST",headers:csrfHeader(),credentials:"same-origin",cache:"no-store"});
   if(res.ok){window.location.href="/";return;}
  }catch{/* reported below */}
  setSignOutError(true);
 };
 return <div className={styles.shell} lang={lang} style={{"--nav-top":headerHeight+"px"} as CSSProperties}>
  <a className={styles.skip} href="#app-content">{t.skip}</a>
  <header ref={headerRef} className={styles.top}>
   <button ref={menuButton} type="button" className={styles.menu} aria-expanded={open} aria-controls="app-sidebar" onClick={()=>setOpen(v=>!v)}>{open?t.closeMenu:t.menu}</button>
   <Link className={styles.brand} href={home} onClick={event=>navigateIntent(event,home)}>SYNQORIA</Link>
   <nav className={styles.spaces} aria-label={lang==="fr"?"Espaces":"Spaces"}>
    <Link href="/workforce" onClick={event=>navigateIntent(event,"/workforce")} aria-current={shell==="workforce"?"page":undefined}>{t.workforce}</Link>
    <Link href="/platform" onClick={event=>navigateIntent(event,"/platform")} aria-current={shell==="platform"?"page":undefined}>{t.platform}</Link>
   </nav>
   <p className={styles.who}>
    {state.signedIn?<><span>{t.user} <strong>{state.user}</strong></span><span>{t.facility}: {state.facility||t.noFacility}</span></>:<span>{t.notSigned}</span>}
   </p>
   <div className={styles.controls}>
    <div role="group" aria-label={t.lang} className={styles.lang}>
     <button type="button" aria-pressed={lang==="en"} aria-label={t.toEn} onClick={()=>change("en")}>EN</button>
     <button type="button" aria-pressed={lang==="fr"} aria-label={t.toFr} onClick={()=>change("fr")}>FR</button>
    </div>
    {state.signedIn
     ?<button type="button" className={styles.signout} onClick={()=>void signOut()}>{t.signOut}</button>
     :<a className={styles.signin} href="/login">{t.signIn}</a>}
   </div>
   {signOutError&&<p role="alert" className={styles.signoutError}>{t.signOutFailed}</p>}
  </header>
  <div className={styles.body}>
   {open&&<div className={styles.backdrop} onClick={()=>{setOpen(false);menuButton.current?.focus();}} aria-hidden="true"/>}
   <aside id="app-sidebar" className={styles.sidebar} data-open={open||undefined} aria-label={t.nav}>
    <nav aria-label={t.nav}>
     <Link ref={firstLink} className={styles.homeLink} href={home} onClick={event=>navigateIntent(event,home)} aria-current={pathname===home?"page":undefined}><Home size={24} aria-hidden="true"/><span>{t.home}</span></Link>
     {workAreas.map(group=>{
      const Icon=AREA_ICONS[group.id]??LayoutGrid;
      const active=currentArea?.id===group.id;
      const confirmed=group.modules.filter(module=>state.statuses[module.id]==="available");
      const choices=confirmed.length?confirmed:group.modules;
      const entry=active?currentModule!:choices.find(module=>group.id==="clinical"&&module.id==="M05")??choices[0];
      const destination=(active?entry.screens.find(screen=>screen.id===activeScreenId):null)?.route??entry.screens[0].route;
      return <Link key={group.id} className={styles.areaLink} href={destination} onClick={event=>navigateIntent(event,destination)} aria-current={active?"page":undefined}><Icon size={22} aria-hidden="true"/><span>{group[lang]}</span></Link>;
     })}
     {workAreas.length===0&&<p className={styles.navHint}>{t.noAreas}</p>}
    </nav>
   </aside>
   <div className={styles.content}>
    {trail.length>0&&<nav className={styles.crumbs} aria-label={t.crumb}>
     <ol><li><Link href={home} onClick={event=>navigateIntent(event,home)}>{t.home}</Link></li>{trail.map((c,i)=><li key={i}>{i===trail.length-1?<span aria-current="page">{c.label}</span>:c.href?<Link href={c.href} onClick={event=>navigateIntent(event,c.href!)}>{c.label}</Link>:<span>{c.label}</span>}</li>)}</ol>
    </nav>}
    {currentArea&&currentArea.modules.length>1&&<nav className={styles.areaNav} aria-label={lang==="fr"?"Espaces dans "+currentArea.fr:"Workspaces in "+currentArea.en}>
     <details><summary>{lang==="fr"?"Changer d’espace : ":"Change workspace: "}{currentModule?.[lang]}<ChevronDown size={20} aria-hidden="true"/></summary><ul>{[...currentArea.modules].sort((a,b)=>Number(b.id===currentModule?.id)-Number(a.id===currentModule?.id)||Number(state.statuses[b.id]==="available")-Number(state.statuses[a.id]==="available")).map(module=>{const Icon=MODULE_ICONS[module.id]??LayoutGrid;const destination=(module.id===currentModule?.id?module.screens.find(screen=>screen.id===activeScreenId)?.route:null)??module.screens[0].route;return <li key={module.id}><Link href={destination} onClick={event=>navigateIntent(event,destination)} aria-current={currentModule?.id===module.id?"page":undefined}><Icon size={22} aria-hidden="true"/><span>{module[lang]}</span></Link></li>;})}</ul></details>
    </nav>}
    {currentModule&&!DOMAIN_TASK_NAV_MODULES.has(currentModule.id)&&<nav className={styles.taskNav} aria-label={t.tasks}>
     <details open={currentModule.screens.length<=7||undefined}><summary>{t.tasks}: {currentModule.screens.find(screen=>screen.id===activeScreenId)?.[lang]??currentModule[lang]}<ChevronDown size={20} aria-hidden="true"/></summary>
     <ul>{currentModule.screens.map(s=><li key={s.id}><Link href={s.route} onClick={event=>navigateIntent(event,s.route)} aria-current={activeScreenId===s.id?"page":undefined}>{s[lang]}</Link></li>)}</ul></details>
    </nav>}
    <div id="app-content" tabIndex={-1}>{children}</div>
   </div>
  </div>
 </div>;
}

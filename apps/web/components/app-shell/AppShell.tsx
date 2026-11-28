"use client";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode,type MouseEvent as ReactMouseEvent} from "react";
import catalog from "../../lib/app-shell/catalog.json";
import {setShellLang,useShellLangSync} from "../../lib/app-shell/lang-sync";
import {csrfHeader} from "../../lib/clinical-bff";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {Home,ChevronDown,LayoutGrid,HeartPulse,FlaskConical,Truck,Wallet,Users,Settings} from "lucide-react";
import {resolveScreenId,isNavigableStatus} from "../../lib/app-shell/navigation-contract.mjs";
import styles from "./app-shell.module.css";

type Lang="en"|"fr";
const T={
 en:{skip:"Skip to content",menu:"Menu",closeMenu:"Close menu",nav:"Work areas",tasks:"Tasks in this work area",noAreas:"Your work areas appear here after your access is verified.",workforce:"Workforce",platform:"Platform",user:"Signed in as",facility:"Facility",noFacility:"Facility not in session",notSigned:"Not signed in",signIn:"Sign in",signOut:"Sign out",signOutFailed:"Sign-out failed. Try again.",crumb:"Breadcrumb",home:"Home",lang:"Display: EN or FR",toEn:"EN, show this page in English",toFr:"FR, show this page in French"},
 fr:{skip:"Aller au contenu",menu:"Menu",closeMenu:"Fermer le menu",nav:"Espaces de travail",tasks:"Tâches de cet espace",noAreas:"Vos espaces de travail apparaissent ici une fois votre accès vérifié.",workforce:"Personnel",platform:"Plateforme",user:"Connecté en tant que",facility:"Établissement",noFacility:"Établissement absent de la session",notSigned:"Non connecté",signIn:"Se connecter",signOut:"Se déconnecter",signOutFailed:"Échec de la déconnexion. Réessayez.",crumb:"Fil d’Ariane",home:"Accueil",lang:"Affichage : EN ou FR",toEn:"EN, afficher cette page en anglais",toFr:"FR, afficher cette page en français"},
} as const;

const DOMAIN_TASK_NAV_MODULES=new Set(["M10","M19","M24","M28"]);
const AREA_ICONS:Record<string,typeof Home>={"patient-access":Users,clinical:HeartPulse,diagnostics:FlaskConical,support:Truck,revenue:Wallet,workforce:Users,platform:Settings};

type Crumb={label:string;href:string|null};
function crumbs(id:string|null,lang:Lang):Crumb[]{
 if(!id)return [];
 for(const group of catalog.groups)for(const module of group.modules){
  const found=module.screens.find(s=>s.id===id);
  if(found)return [{label:group[lang],href:null},{label:module[lang],href:module.screens[0].route},{label:found[lang],href:null}];
 }
 const found=catalog.shared.screens.find(s=>s.id===id);
 return found?[{label:catalog.shared[lang],href:null},{label:found[lang],href:null}]:[];
}

export function AppShell({shell,state,children}:{shell:"workforce"|"platform";state:ShellState;children:ReactNode}){
 const pathname=usePathname()||"/";
 const [lang,setLang]=useState<Lang>("en");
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
 useShellLangSync(setLang);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 useEffect(()=>{setOpen(false);},[pathname]);
 useEffect(()=>{
  const sync=()=>setCurrentHref(window.location.pathname+window.location.search+window.location.hash);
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
 const navigateIntent=(event:ReactMouseEvent<HTMLAnchorElement>,href:string)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  setCurrentHref(href);setOpen(false);
  window.dispatchEvent(new CustomEvent("synqoria:navigation-intent",{detail:href}));
 };
 const activeScreenId=useMemo(()=>resolveScreenId(catalog,currentHref),[currentHref]);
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
 const change=useCallback((next:Lang)=>{setLang(next);setShellLang(next);},[]);
 const trail=useMemo(()=>crumbs(activeScreenId,lang),[activeScreenId,lang]);
 const groups=shell==="platform"?catalog.groups.filter(g=>g.id==="platform"):[...catalog.groups.filter(g=>g.id!=="platform"),...catalog.groups.filter(g=>g.id==="platform").map(g=>({...g,id:"analytics",en:"Analytics and reports",fr:"Analyses et rapports",modules:g.modules.filter(m=>m.id==="M28")}))];
 const workAreas=groups.map(group=>({...group,modules:group.modules.filter(module=>isNavigableStatus(state.statuses[module.id])).map(module=>({...module,screens:module.screens.filter(screen=>shell!=="workforce"||!screen.route.startsWith("/portal/"))})).filter(module=>module.screens.length>0)})).filter(group=>group.modules.length>0);
 const currentModule=workAreas.flatMap(group=>group.modules).find(module=>module.screens.some(screen=>screen.id===activeScreenId));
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
   <Link className={styles.brand} href={home}>SYNQORIA</Link>
   <nav className={styles.spaces} aria-label={lang==="fr"?"Espaces":"Spaces"}>
    <Link href="/workforce" aria-current={shell==="workforce"?"page":undefined}>{t.workforce}</Link>
    <Link href="/platform" aria-current={shell==="platform"?"page":undefined}>{t.platform}</Link>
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
     :<a className={styles.signin} href="/api/operations/auth/start">{t.signIn}</a>}
   </div>
   {signOutError&&<p role="alert" className={styles.signoutError}>{t.signOutFailed}</p>}
  </header>
  <div className={styles.body}>
   {open&&<div className={styles.backdrop} onClick={()=>{setOpen(false);menuButton.current?.focus();}} aria-hidden="true"/>}
   <aside id="app-sidebar" className={styles.sidebar} data-open={open||undefined} aria-label={t.nav}>
    <nav aria-label={t.nav}>
     <Link ref={firstLink} className={styles.homeLink} href={home} aria-current={pathname===home?"page":undefined}><Home size={24} aria-hidden="true"/><span>{t.home}</span></Link>
     {workAreas.map(group=>{
      const Icon=AREA_ICONS[group.id]??LayoutGrid;
      const active=group.modules.some(module=>module.screens.some(screen=>screen.id===activeScreenId));
      return <details key={group.id} className={styles.workArea} open={active||undefined}>
       <summary><Icon size={24} aria-hidden="true"/><span>{group[lang]}</span><ChevronDown size={20} className={styles.chevron} aria-hidden="true"/></summary>
       <ul>{group.modules.map(module=><li key={module.id}><Link href={module.screens[0].route} onClick={event=>navigateIntent(event,module.screens[0].route)} aria-current={currentModule?.id===module.id?"true":undefined}>{module[lang]}</Link></li>)}</ul>
      </details>;
     })}
     {workAreas.length===0&&<p className={styles.navHint}>{t.noAreas}</p>}
    </nav>
   </aside>
   <div className={styles.content}>
    {trail.length>0&&<nav className={styles.crumbs} aria-label={t.crumb}>
     <ol><li><Link href={home}>{t.home}</Link></li>{trail.map((c,i)=><li key={i}>{i===trail.length-1?<span aria-current="page">{c.label}</span>:c.href?<Link href={c.href}>{c.label}</Link>:<span>{c.label}</span>}</li>)}</ol>
    </nav>}
    {currentModule&&!DOMAIN_TASK_NAV_MODULES.has(currentModule.id)&&<nav className={styles.taskNav} aria-label={t.tasks}>
     <p>{currentModule[lang]}</p>
     <ul>{currentModule.screens.map(s=><li key={s.id}><Link href={s.route} onClick={event=>navigateIntent(event,s.route)} aria-current={activeScreenId===s.id?"page":undefined}>{s[lang]}</Link></li>)}</ul>
    </nav>}
    <div id="app-content" tabIndex={-1}>{children}</div>
   </div>
  </div>
 </div>;
}

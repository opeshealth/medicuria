"use client";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from "react";
import catalog from "../../lib/app-shell/catalog.json";
import {setShellLang,useShellLangSync} from "../../lib/app-shell/lang-sync";
import {csrfHeader} from "../../lib/clinical-bff";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {STATUS_LABEL} from "./status-text";
import {resolveScreenId,isNavigableStatus} from "../../lib/app-shell/navigation-contract.mjs";
import styles from "./app-shell.module.css";

type Lang="en"|"fr";
const T={
 en:{skip:"Skip to content",menu:"Menu",closeMenu:"Close menu",nav:"Hospital modules",workforce:"Workforce",platform:"Platform",user:"Signed in as",facility:"Facility",noFacility:"Facility not in session",notSigned:"Not signed in",signIn:"Sign in",signOut:"Sign out",signOutFailed:"Sign-out failed. Try again.",crumb:"Breadcrumb",home:"Home",lang:"Display: EN or FR",toEn:"EN, show this page in English",toFr:"FR, show this page in French"},
 fr:{skip:"Aller au contenu",menu:"Menu",closeMenu:"Fermer le menu",nav:"Modules hospitaliers",workforce:"Personnel",platform:"Plateforme",user:"Connecté en tant que",facility:"Établissement",noFacility:"Établissement absent de la session",notSigned:"Non connecté",signIn:"Se connecter",signOut:"Se déconnecter",signOutFailed:"Échec de la déconnexion. Réessayez.",crumb:"Fil d’Ariane",home:"Accueil",lang:"Affichage : EN ou FR",toEn:"EN, afficher cette page en anglais",toFr:"FR, afficher cette page en français"},
} as const;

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
 const [headerHeight,setHeaderHeight]=useState(61);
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
 const navigateIntent=(href:string)=>{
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
 const groups=shell==="platform"?catalog.groups.filter(g=>g.id==="platform"):catalog.groups.filter(g=>g.id!=="platform");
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
    <nav>
     <Link ref={firstLink} className={styles.homeLink} href={home} aria-current={pathname===home?"page":undefined}>{t.home}</Link>
     {shell==="workforce"&&<details className={styles.module}>
      <summary>{catalog.shared[lang]}</summary>
      <ul>{catalog.shared.screens.map(s=><li key={s.id}><Link href={s.route} aria-current={activeScreenId===s.id?"page":undefined} onClick={()=>navigateIntent(s.route)}>{s[lang]}</Link></li>)}</ul>
     </details>}
     {groups.map(group=><section key={group.id} className={styles.group}>
      <h2>{group[lang]}</h2>
      {group.modules.map(module=>{
       const screens=module.screens.filter(s=>shell!=="workforce"||!s.route.startsWith("/portal/"));
       if(!screens.length)return null;
       const active=screens.some(s=>s.id===activeScreenId);
       const status=state.statuses[module.id];
       const allowed=isNavigableStatus(status);
       return <details key={module.id} className={styles.module} open={active||undefined}>
        <summary><span>{module[lang]}</span> <span className={styles.badge} data-status={status}>{STATUS_LABEL[lang][status]}</span></summary>
        <ul>{screens.map(s=><li key={s.id}>{allowed
         ?<Link href={s.route} onClick={()=>navigateIntent(s.route)} aria-current={activeScreenId===s.id?"page":undefined}>{s[lang]}</Link>
         :<span className={styles.unavailable} aria-disabled="true">{s[lang]}</span>}</li>)}</ul>
       </details>;
      })}
     </section>)}
    </nav>
   </aside>
   <div className={styles.content}>
    {trail.length>0&&<nav className={styles.crumbs} aria-label={t.crumb}>
     <ol><li><Link href={home}>{t.home}</Link></li>{trail.map((c,i)=><li key={i}>{i===trail.length-1?<span aria-current="page">{c.label}</span>:c.href?<Link href={c.href}>{c.label}</Link>:<span>{c.label}</span>}</li>)}</ol>
    </nav>}
    <div id="app-content" tabIndex={-1}>{children}</div>
   </div>
  </div>
 </div>;
}

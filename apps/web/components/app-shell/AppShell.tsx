"use client";
import {useFacilityProfile} from "../../lib/facility-profile";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import {useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode,type MouseEvent as ReactMouseEvent} from "react";
import catalog from "../../lib/app-shell/catalog.json";
import roleNav from "../../lib/app-shell/role-nav.json";
import {homePath as roleHomePath,homeArea,roleHomes} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {csrfHeader} from "../../lib/clinical-bff";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {Activity,ArrowRightLeft,BarChart3,Bell,Building2,ChevronDown,ChevronLeft,ChevronRight,CircleHelp,CircleUserRound,ClipboardList,FileText,FlaskConical,Home,Keyboard,LayoutGrid,ListOrdered,LogIn,LogOut,Menu,Moon,Pill,RefreshCw,Search,Settings,ShieldAlert,Stethoscope,Sun,Truck,UserPlus,Users,Wallet,X,type LucideIcon} from "lucide-react";
// Role-menu items get an icon from what they do, so items of one module are told apart at a glance.
const ROLE_ITEM_ICONS:[RegExp,LucideIcon][]=[[/regist|arriv|intake/i,UserPlus],[/queue|waiting|list/i,ListOrdered],[/reassess|sync|refresh/i,RefreshCw],[/assess|vital|monitor|observ/i,Activity],[/hand ?over|transfer|refer/i,ArrowRightLeft],[/hold|safety|alert|allerg|warn/i,ShieldAlert],[/medic|pharm|dispens|dose/i,Pill],[/lab|result|specimen|blood/i,FlaskConical],[/note|record|chart|doc|report/i,FileText],[/schedul|plan|roster|task/i,ClipboardList],[/patient|staff|user/i,Users]];
const roleItemIcon=(label:string)=>ROLE_ITEM_ICONS.find(([re])=>re.test(label))?.[1];
import {resolveScreenId,isNavigableStatus} from "../../lib/app-shell/navigation-contract.mjs";
import styles from "./app-shell.module.css";
import {Logo} from "../brand/Brand";
import {frenchRoleTitle} from "../../lib/app-shell/role-titles-fr.mjs";
import {SidebarRoutes} from "./ShellControls";
import {GlobalSearchModal,type SearchableScreen} from "./GlobalSearchModal";
import {KeyboardShortcutsModal} from "./KeyboardShortcutsModal";
import {NotificationBell} from "./NotificationBell";
import {MODULE_ICONS} from "./module-icons.mjs";
import {decodePreferences,encodePreferences,PREFERENCE_KEY} from "../../lib/workforce-preferences.mjs";
// Modules whose screens carry their own complete page navigator; the sidebar lists the module, not each page.
const DOMAIN_TASK_NAV_MODULES=new Set(["M01","M02","M03","M04","M05","M07","M08","M09","M10","M12","M15","M16","M17","M18","M19","M20","M24","M26","M27","M28","M29","M30","M31","M32","M33","M34","M35","M36","M37","M38","M39","M40"]);

type Lang="en"|"fr";
const T={
 en:{skip:"Skip to content",menu:"Menu",closeMenu:"Close menu",expandRail:"Expand navigation",collapseRail:"Collapse navigation",nav:"Work areas",tasks:"Tasks in this work area",noAreas:"Your work areas appear here after your access is verified.",workforce:"Workforce",platform:"Platform",user:"Signed in as",facility:"Facility",noFacility:"Facility not in session",myWork:"My work",areas:"Work areas",workspace:"Workspace",allAreas:"All work areas",search:"Find a patient",searchFull:"Search patient (name with date of birth, or record number)",searchShort:"Search patient",online:"Online",offline:"Offline",connection:"Connection",notSigned:"Not signed in",signIn:"Sign in",signOut:"Sign out",signOutFailed:"Sign-out failed. Try again.",crumb:"Breadcrumb",home:"Home",lang:"Display: EN or FR",toEn:"EN, show this page in English",toFr:"FR, show this page in French",notifications:"Notifications",account:"Account menu",preferences:"Preferences",help:"Help",myProfile:"My profile",shortcuts:"Keyboard shortcuts (?)",themeDarkOn:"Theme: Dark (Preview)",themeLightOn:"Theme: Warm Clinical"},
 fr:{skip:"Aller au contenu",menu:"Menu",closeMenu:"Fermer le menu",expandRail:"Déplier la navigation",collapseRail:"Replier la navigation",nav:"Espaces de travail",tasks:"Tâches de cet espace",noAreas:"Vos espaces de travail apparaissent ici une fois votre accès vérifié.",workforce:"Personnel",platform:"Plateforme",user:"Connecté en tant que",facility:"Établissement",noFacility:"Établissement absent de la session",myWork:"Mon travail",areas:"Espaces de travail",workspace:"Espace de travail",allAreas:"Tous les espaces de travail",search:"Trouver un patient",searchFull:"Rechercher un patient (nom avec date de naissance, ou numéro de dossier)",searchShort:"Rechercher un patient",online:"En ligne",offline:"Hors ligne",connection:"Connexion",notSigned:"Non connecté",signIn:"Se connecter",signOut:"Se déconnecter",signOutFailed:"Échec de la déconnexion. Réessayez.",crumb:"Fil d’Ariane",home:"Accueil",lang:"Affichage : EN ou FR",toEn:"EN, afficher cette page en anglais",toFr:"FR, afficher cette page en français",notifications:"Notifications",account:"Menu du compte",preferences:"Préférences",help:"Aide",myProfile:"Mon profil",shortcuts:"Raccourcis clavier (?)",themeDarkOn:"Thème : Sombre (Aperçu)",themeLightOn:"Thème : Clinique chaleureux"},
} as const;

const AREA_ICONS:Record<string,typeof Home>={"patient-access":Users,clinical:Stethoscope,diagnostics:FlaskConical,support:Truck,revenue:Wallet,workforce:Users,platform:Settings,analytics:BarChart3};

// One transient, non-sensitive path survives workforce/platform layout remounts.
// Only registered task paths and the two workspace homes can receive post-route focus.
const FOCUS_DESTINATIONS=new Set(["/workforce","/platform",...Object.values(roleHomes),...catalog.shared.screens,...catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens))].map(entry=>typeof entry==="string"?entry:new URL(entry.route,"https://medicuria.invalid").pathname).filter(path=>/^\/(?:workforce|platform)(?:\/|$)/.test(path)));
let nextShellFocus:string|null=null;
const STAFF_TITLE_FR:Record<string,string>={"General practitioner": "Médecin généraliste", "Specialist physician": "Médecin spécialiste", "Triage officer": "Agent de triage", "Ward nurse": "Infirmier de service", "Nursing supervisor": "Superviseur des soins infirmiers", "Receptionist": "Réceptionniste", "Appointment officer": "Agent des rendez-vous", "Pharmacist": "Pharmacien", "Laboratory technician": "Technicien de laboratoire", "Radiographer": "Technicien en radiologie", "Surgeon": "Chirurgien", "Blood bank officer": "Agent de la banque de sang", "Referral coordinator": "Coordonnateur des références", "Accountant": "Comptable", "Insurance officer": "Agent d’assurance", "Procurement officer": "Agent des achats", "Storekeeper": "Magasinier", "Biomedical engineer": "Ingénieur biomédical", "HR officer": "Agent des ressources humaines", "Ambulance dispatcher": "Régulateur d’ambulances", "Dietitian": "Diététicien", "Mortuary officer": "Agent de la morgue", "Medical records officer": "Agent des dossiers médicaux", "Hospital director": "Directeur de l’hôpital", "Hospital administrator": "Administrateur de l’hôpital", "Clinical content administrator": "Administrateur du contenu clinique", "Privacy officer": "Responsable de la protection des données", "Auditor": "Auditeur", "Security administrator": "Administrateur de la sécurité", "IT/integration officer": "Agent informatique et intégration", "Infrastructure administrator": "Administrateur de l’infrastructure", "Platform administrator": "Administrateur de la plateforme", "UHC officer": "Agent de la couverture santé universelle", "Communications officer": "Agent de communication", "Medical device data verifier": "Vérificateur des données des dispositifs médicaux", "Staff member": "Membre du personnel"};
const staffTitle=(raw:string|null,lang:string)=>{const name=raw??"";return lang==="fr"?STAFF_TITLE_FR[name]||frenchRoleTitle(name)||name:name;};
// Role menus from the design specification: labels and candidate destinations only. They grant nothing; a destination is offered
// only when the server-derived status lets this session open its work area, and every page still re-authorises.
const ROLE_AREAS=roleNav.areas as Record<string,string>;
const ROLE_MENUS=roleNav.roles as unknown as Record<string,{name?:string;en?:string;fr?:string;groups:{en:string;fr:string;ids:string[]}[]}>;
const SCREEN_INDEX=new Map<string,{route:string;module:string;en:string;fr:string}>([...catalog.shared.screens.map(s=>[s.id,{route:s.route,module:"SHARED",en:s.en,fr:s.fr}] as const),
 ...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>[s.id,{route:s.route,module:m.id,en:s.en,fr:s.fr}] as const)))]);
const ROLE_KEY="medicuria.roleHome";
const ROLE_SCOPE_KEY="medicuria.roleScope";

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
 const hospital=useFacilityProfile().values.hospitalName;
 const [lang,change]=useShellLanguage();
 const [open,setOpen]=useState(false);
 const [railExpanded,setRailExpanded]=useState(false);
 const [currentHref,setCurrentHref]=useState(pathname);
 const [headerHeight,setHeaderHeight]=useState(64);
 const [signOutError,setSignOutError]=useState(false);
 const [online,setOnline]=useState(true);
 // Profile menu: a native disclosure, closed by Escape (focus returns to its button), by a press outside it, or when focus leaves it.
 const [profileOpen,setProfileOpen]=useState(false);
 const profileRef=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  if(!profileOpen)return;
  const inside=(target:EventTarget|null)=>target instanceof Node&&!!profileRef.current?.contains(target);
  const key=(event:KeyboardEvent)=>{if(event.key!=="Escape")return;event.preventDefault();setProfileOpen(false);profileRef.current?.querySelector("summary")?.focus();};
  const away=(event:Event)=>{if(!inside(event.target))setProfileOpen(false);};
  window.addEventListener("keydown",key);
  document.addEventListener("pointerdown",away);
  document.addEventListener("focusin",away);
  return()=>{window.removeEventListener("keydown",key);document.removeEventListener("pointerdown",away);document.removeEventListener("focusin",away);};
 },[profileOpen]);
 // Infer the staff member's canonical home area from their server-verified title so deep-linked pages always have the right sidebar and My Work link.
 const inferRoleAreaFromUser=(raw:string|null):string|null=>{
  const u=(raw??"").toLowerCase();
  if(!u)return null;
  if(/triage/.test(u))return "M03";
  if(/ward nurse|infirmier|nursing/.test(u))return "M10";
  if(/surgeon|chirurgien/.test(u))return "M14";
  if(/specialist|spécialiste/.test(u))return "M17";
  if(/general practitioner|doctor|physician|médecin/.test(u))return "M05";
  if(/pharmacist|pharmacien/.test(u))return "M13";
  if(/lab|laboratoire/.test(u))return "M11";
  if(/radiograph|radiolog|imaging/.test(u))return "M12";
  if(/blood bank|banque de sang/.test(u))return "M15";
  if(/reception|réception/.test(u))return "M01";
  if(/appointment|rendez-vous/.test(u))return "M02";
  if(/accountant|comptable|billing|cashier/.test(u))return "M19";
  if(/insurance|assurance/.test(u))return "M20";
  if(/procurement|achats/.test(u))return "M21";
  if(/storekeeper|magasinier/.test(u))return "M22";
  if(/biomedical|biomédical/.test(u))return "M23";
  if(/hr |ressources humaines/.test(u))return "M24";
  if(/ambulance|transport/.test(u))return "M25";
  if(/dietitian|diététicien|nutrition/.test(u))return "M26";
  if(/mortuary|morgue/.test(u))return "M27";
  if(/director|directeur|management/.test(u))return "management";
  if(/hospital admin|administrateur de l’hôpital/.test(u))return "M29";
  if(/platform admin|infrastructure/.test(u))return "M39";
  if(/security admin|sécurité/.test(u))return "M33";
  if(/privacy|protection des données/.test(u))return "M32";
  if(/auditor|auditeur/.test(u))return "M34";
  if(/integration|informatique/.test(u))return "M35";
  if(/device|dispositif/.test(u))return "M36";
  if(/referral|référence/.test(u))return "M16";
  if(/uhc|couverture santé|surveillance|programme|épidémiologique/.test(u))return "programmes";
  if(/patient portal|portal support|portal verifier|portal activator|portail patient/.test(u))return "M18";
  if(/clinical content|formulary|contenu clinique/.test(u))return "M30";
  if(/medical records|dossiers médicaux|document/.test(u))return "M31";
  if(/communications|agent de communication|notification/.test(u))return "M37";
  if(/offline|hors ligne/.test(u))return "M38";
  if(/reliability|fiabilité|backup|incident.*verifier/.test(u))return "M40";
  return null;
 };
 const inferredArea=useMemo(()=>shell==="platform"?"M39":inferRoleAreaFromUser(state.user),[shell,state.user]);
 const [roleArea,setRoleArea]=useState<string|null>(inferredArea);
 const [searchOpen,setSearchOpen]=useState(false);
 const [shortcutsOpen,setShortcutsOpen]=useState(false);
 const [themePreview,setThemePreview]=useState<"light"|"dark">("light");
 useEffect(()=>{
  const apply=(raw:string|null)=>{
   const prefs=decodePreferences(raw);
   document.documentElement.dataset.medicuriaDensity=prefs.density;
   document.documentElement.dataset.medicuriaContrast=prefs.contrast;
   document.documentElement.dataset.medicuriaMotion=prefs.motion;
   document.documentElement.dataset.medicuriaTheme=prefs.theme;
   setThemePreview(prefs.theme);
  };
  try{apply(window.localStorage.getItem(PREFERENCE_KEY));}catch{/* storage unavailable */}
  const onStorage=(event:StorageEvent)=>{if(event.key===PREFERENCE_KEY)apply(event.newValue);};
  window.addEventListener("storage",onStorage);
  return()=>window.removeEventListener("storage",onStorage);
 },[]);
 const toggleThemePreview=()=>{
  const next=themePreview==="dark"?"light":"dark";
  setThemePreview(next);
  document.documentElement.dataset.medicuriaTheme=next;
  try{
   const cur=decodePreferences(window.localStorage.getItem(PREFERENCE_KEY));
   window.localStorage.setItem(PREFERENCE_KEY,encodePreferences({...cur,theme:next}));
  }catch{/* storage unavailable */}
 };
 const activeScope=state.signedIn?(state.scopeKey??state.user??""):null;
 useEffect(()=>{
  const here=homeArea(pathname);
  try{
   if(!activeScope){sessionStorage.removeItem(ROLE_KEY);sessionStorage.removeItem(ROLE_SCOPE_KEY);setRoleArea(null);return;}
   const prevScope=sessionStorage.getItem(ROLE_SCOPE_KEY);
   if(prevScope&&prevScope!==activeScope){
    sessionStorage.removeItem(ROLE_KEY);
    window.dispatchEvent(new CustomEvent("medicuria:session-reset"));
   }
   sessionStorage.setItem(ROLE_SCOPE_KEY,activeScope);
   // Preserve the user's primary role area for this session rather than hijacking the sidebar whenever they inspect another area's page.
   const stored=sessionStorage.getItem(ROLE_KEY);
   const primary=inferredArea??stored??here;
   if(primary&&!stored)sessionStorage.setItem(ROLE_KEY,primary);
   setRoleArea(primary);
  }catch{setRoleArea(inferredArea??here);}
 },[pathname,activeScope,inferredArea]);
 useEffect(()=>{const sync=()=>setOnline(navigator.onLine);sync();window.addEventListener("online",sync);window.addEventListener("offline",sync);return()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};},[]);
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
  const root=document.documentElement;
  // The page scroller reads the same measured height, so focus never scrolls content under the sticky header (globals.css).
  const update=()=>{const height=Math.ceil(header.getBoundingClientRect().height);setHeaderHeight(height);root.style.setProperty("--nav-top",height+"px");};
  update();
  const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(update):null;
  observer?.observe(header);
  window.addEventListener("resize",update);
  return()=>{observer?.disconnect();window.removeEventListener("resize",update);root.style.removeProperty("--nav-top");};
 },[]);
 const menuButton=useRef<HTMLButtonElement>(null);
 const firstLink=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{
  const mobile=window.matchMedia("(max-width:1023px)");
  let focused=document.activeElement;
  const track=(event:FocusEvent)=>{if(event.target instanceof Element)focused=event.target;};
  const update=()=>{
   const active=document.activeElement;
   // Browsers can blur a newly hidden control before delivering the media-query event.
   const previous=active===document.body?focused:active;
   if(!mobile.matches){
    setOpen(false);
    if(previous===menuButton.current)firstLink.current?.focus();
    return;
   }
   if(previous?.closest("#app-sidebar"))menuButton.current?.focus();
  };
  document.addEventListener("focusin",track);
  update();
  mobile.addEventListener("change",update);
  return()=>{document.removeEventListener("focusin",track);mobile.removeEventListener("change",update);};
 },[]);
 const t=T[lang];
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 useEffect(()=>{setOpen(false);setProfileOpen(false);},[pathname]);
 useEffect(()=>{
  const sync=()=>{if(nextShellFocus&&nextShellFocus!==window.location.pathname)nextShellFocus=null;setCurrentHref(window.location.pathname+window.location.search+window.location.hash);};
  sync();
  window.addEventListener("popstate",sync);
  window.addEventListener("hashchange",sync);
  window.addEventListener("medicuria:navigation-change",sync);
  return()=>{
   window.removeEventListener("popstate",sync);
   window.removeEventListener("hashchange",sync);
   window.removeEventListener("medicuria:navigation-change",sync);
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
  window.addEventListener("medicuria:navigation-intent",mark);
  window.addEventListener("popstate",back);
  return()=>{window.removeEventListener("medicuria:navigation-intent",mark);window.removeEventListener("popstate",back);};
 },[pathname]);
 const navigateIntent=(event:ReactMouseEvent<HTMLAnchorElement>,href:string)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.currentTarget?.target&&event.currentTarget.target!=="_self"||event.currentTarget?.hasAttribute("download"))return;
  setCurrentHref(href);setOpen(false);setProfileOpen(false);
  window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:href}));
 };
 const activeScreenId=useMemo(()=>{
  const selected=resolveScreenId(catalog,currentHref);if(selected)return selected;
  const url=new URL(currentHref,"https://medicuria.invalid");
  if(homeArea(url.pathname)||url.searchParams.has("screen")||url.hash)return null;
  // Existing module landing hubs use the unique parent of their registered task routes.
  const hubs=catalog.groups.flatMap(group=>group.modules).filter(module=>module.screens.length>0&&module.screens.every(screen=>new URL("legacyRoute" in screen && typeof screen.legacyRoute==="string"?screen.legacyRoute:screen.route,"https://medicuria.invalid").pathname.replace(/\/[^/]+$/,"")===url.pathname));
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
 const selectedHome=homeArea(new URL(currentHref,"https://medicuria.invalid").pathname);
 const contextualPlatform=platformGroups.map(group=>({...group,modules:group.modules.filter(module=>module.id!=="M28"&&(module.id===selectedHome||module.screens.some(screen=>screen.id===activeScreenId)))})).filter(group=>group.modules.length>0);
 const groups=shell==="platform"?platformGroups:[...catalog.groups.filter(g=>g.id!=="platform"),...platformGroups.map(g=>({...g,id:"analytics",en:"Analytics and reports",fr:"Analyses et rapports",modules:g.modules.filter(m=>m.id==="M28")})),...contextualPlatform];
 // Sidebar lists only what this session can open: once the server confirms any module, unconfirmed ("check") ones are hidden.
 const anyConfirmed=Object.values(state.statuses).some(status=>status==="available");
 const canOpen=(id:string)=>anyConfirmed?state.statuses[id]==="available":isNavigableStatus(state.statuses[id]);
 const workAreas=groups.map(group=>({...group,modules:group.modules.filter(module=>canOpen(module.id)).map(module=>({...module,screens:module.screens.filter(screen=>shell!=="workforce"||!screen.route.startsWith("/portal/"))})).filter(module=>module.screens.length>0)})).filter(group=>group.modules.length>0);
 const currentModule=workAreas.flatMap(group=>group.modules).find(module=>module.id===selectedHome||module.screens.some(screen=>screen.id===activeScreenId));
 // Health programmes are reporting/public-health work: one grouped section under "Analytics and reports", not a primary area.
 const inProgrammes=pathname.startsWith("/workforce/programmes");
 const currentArea=workAreas.find(group=>group.modules.some(module=>module.id===currentModule?.id))??(inProgrammes?workAreas.find(group=>group.id==="analytics"):undefined);
 const programmes=shell==="workforce"&&state.signedIn&&state.statuses.programmes==="available";
 const homePath=shell==="platform"?"/platform":"/workforce";
 const primaryHomeArea=roleArea??inferredArea??(selectedHome==="programmes"||selectedHome==="management"?selectedHome:currentModule?.id??null);
 const home=shell==="workforce"&&state.identityReady&&state.signedIn&&primaryHomeArea?
  roleHomePath(primaryHomeArea)+"#app-content":homePath;
 const workforceHome=shell==="workforce"?home:"/workforce";
 // Global Ctrl+K patient & screen search modal; available for signed-in workforce/platform sessions.
 const searchHref=shell==="workforce"&&state.signedIn&&isNavigableStatus(state.statuses.M01)?catalog.groups.flatMap(g=>g.modules).find(m=>m.id==="M01")?.screens[0]?.route??null:null;
 const searchableScreens=useMemo<SearchableScreen[]>(()=>workAreas.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>({id:s.id,label:s[lang],moduleLabel:m[lang],route:s.route})))),[workAreas,lang]);
 // Notification entry: live unread count badge + dropdown preview over the M37 inbox when authorised.
 const notificationsHref=state.signedIn&&isNavigableStatus(state.statuses.M37)?catalog.groups.flatMap(g=>g.modules).find(m=>m.id==="M37")?.screens[0]?.route??null:null;
 useEffect(()=>{
  if(!state.signedIn)return;
  const isEditable=(target:EventTarget|null)=>{
   if(!(target instanceof Element))return false;
   const tag=target.tagName.toLowerCase();
   return tag==="input"||tag==="textarea"||tag==="select"||Boolean(target.closest("[contenteditable='true']"));
  };
  const key=(e:KeyboardEvent)=>{
   if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==="k"){e.preventDefault();setSearchOpen(true);return;}
   if(isEditable(e.target))return;
   if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key==="?"){e.preventDefault();setShortcutsOpen(true);return;}
   if(e.altKey&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey){
    const k=e.key.toLowerCase();
    if(k==="h"){e.preventDefault();router.push(home);return;}
    if(k==="n"&&notificationsHref){e.preventDefault();router.push(notificationsHref);return;}
   }
  };
  window.addEventListener("keydown",key);return()=>window.removeEventListener("keydown",key);
 },[state.signedIn,router,home,notificationsHref]);
 const preferencesHref=SCREEN_INDEX.get("G-S06")?.route??null;
 const helpHref=SCREEN_INDEX.get("G-S11")?.route??null;
 const [allAreasOpen,setAllAreasOpen]=useState(false);
 const effectiveRoleKey=shell==="platform"?"R47":(roleArea?ROLE_AREAS[roleArea]:null);
 const roleMenu=state.signedIn&&effectiveRoleKey&&ROLE_MENUS[effectiveRoleKey]?ROLE_MENUS[effectiveRoleKey].groups.flatMap(group=>{
  if(group.ids.includes("G-S04"))return [];
  const open=group.ids.map(id=>({id,screen:SCREEN_INDEX.get(id)})).filter((x):x is {id:string;screen:{route:string;module:string;en:string;fr:string}}=>!!x.screen&&x.screen.route.startsWith("/workforce/")&&(x.screen.module==="SHARED"||canOpen(x.screen.module)));
  if(!open.length)return [];
  const first=open.find(x=>x.screen.module==="SHARED"||state.statuses[x.screen.module]==="available")??open[0];
  const current=open.find(x=>x.id===activeScreenId);
  const shown=current??first;
  return [{
   key:group.en,
   label:group[lang],
   href:shown.screen.route,
   active:!!current,
   icon:roleItemIcon(group.en)??MODULE_ICONS[shown.screen.module]??LayoutGrid,
   items:open.map(o=>({id:o.id,label:SCREEN_INDEX.get(o.id)![lang],href:o.screen.route,active:o.id===activeScreenId,icon:roleItemIcon(SCREEN_INDEX.get(o.id)!.en)??MODULE_ICONS[o.screen.module]??LayoutGrid})),
  }];
 }):[];
 const useRoleMenu=roleMenu.length>=1;
 const signOut=async()=>{
  setSignOutError(false);
  try{sessionStorage.removeItem(ROLE_KEY);sessionStorage.removeItem(ROLE_SCOPE_KEY);window.dispatchEvent(new CustomEvent("medicuria:session-reset"));}catch{/* storage unavailable */}
  try{
   const res=await fetch("/api/operations/auth/logout",{method:"POST",headers:csrfHeader(),credentials:"same-origin",cache:"no-store"});
   if(res.ok){window.location.href="/";return;}
  }catch{/* reported below */}
  setSignOutError(true);
 };
 // Workforce / Platform switch: in the profile menu for a signed-in user, in the bar otherwise.
 const spaces=<nav className={styles.spaces} aria-label={lang==="fr"?"Espaces":"Spaces"}>
  <Link href={workforceHome} onClick={event=>navigateIntent(event,workforceHome)} aria-current={shell==="workforce"?"page":undefined}><Users size={20} aria-hidden="true"/>{t.workforce}</Link>
  <Link href="/platform" onClick={event=>navigateIntent(event,"/platform")} aria-current={shell==="platform"?"page":undefined}><Settings size={20} aria-hidden="true"/>{t.platform}</Link>
 </nav>;
 return <div className={styles.shell} lang={lang} data-rail-expanded={railExpanded||undefined} style={{"--nav-top":headerHeight+"px"} as CSSProperties}>
  <a className={styles.skip} href="#app-content">{t.skip}</a>
  <header ref={headerRef} data-shell-header className={styles.top}>
   {state.signedIn&&<button ref={menuButton} type="button" className={styles.menu} aria-expanded={open} aria-controls="app-sidebar" onClick={()=>setOpen(v=>!v)}>{open?<X size={20} aria-hidden="true"/>:<Menu size={20} aria-hidden="true"/>}{open?t.closeMenu:t.menu}</button>}
   <Link className={styles.brand} href={home} onClick={event=>navigateIntent(event,home)} aria-label="Medicuria"><Logo height={30}/></Link>
   {state.signedIn&&<p className={styles.place} data-shell-place><Building2 size={24} aria-hidden="true"/><span>{hospital?<><strong>{hospital}</strong><span>{currentModule?.[lang]??(shell==="platform"?t.platform:t.workforce)}</span></>:<strong>{currentModule?.[lang]??(shell==="platform"?t.platform:t.workforce)}</strong>}</span></p>}
   {state.signedIn&&<button type="button" className={styles.search} onClick={()=>setSearchOpen(true)} data-shell-search title={t.searchFull} aria-label={t.searchFull} aria-haspopup="dialog"><Search size={20} aria-hidden="true"/><span className={styles.searchLong}>{t.search}</span><span className={styles.searchShort} aria-hidden="true">{t.searchShort}</span><kbd>Ctrl + K</kbd></button>}
   {state.signedIn&&<p className={styles.online} data-online={online} role="status"><span aria-hidden="true"/><span className="visually-hidden">{t.connection}: </span>{online?t.online:t.offline}</p>}
   <div className={state.signedIn?styles.controls+" "+styles.tools:styles.controls}>
    <div role="group" aria-label={t.lang} className={styles.lang}>
     <button type="button" aria-pressed={lang==="en"} aria-label={t.toEn} onClick={()=>change("en")}>EN</button>
     <button type="button" aria-pressed={lang==="fr"} aria-label={t.toFr} onClick={()=>change("fr")}>FR</button>
    </div>
    {notificationsHref&&<NotificationBell href={notificationsHref} lang={lang} scopeKey={activeScope} onNavigate={href=>setCurrentHref(href)}/>}
    {state.signedIn
     ?<>
      <details ref={profileRef} className={styles.profile} data-shell-profile open={profileOpen} onToggle={event=>setProfileOpen(event.currentTarget.open)}>
       <summary><CircleUserRound size={20} aria-hidden="true"/><span className="visually-hidden">{t.account}: </span><span className={styles.profileName}>{staffTitle(state.user,lang)}</span><ChevronDown size={16} aria-hidden="true"/></summary>
       <div className={styles.profileMenu}>
        <p className={styles.profileWho}><span>{t.user} <strong>{staffTitle(state.user,lang)}</strong></span>{hospital?<span>{hospital}</span>:null}</p>
        <ul>
         {shell==="workforce"&&<li><Link href="/workforce/my-profile" onClick={event=>navigateIntent(event,"/workforce/my-profile")}><CircleUserRound size={20} aria-hidden="true"/>{t.myProfile}</Link></li>}
         {preferencesHref&&<li><Link href={preferencesHref} onClick={event=>navigateIntent(event,preferencesHref)}><Settings size={20} aria-hidden="true"/>{t.preferences}</Link></li>}
         {helpHref&&<li><Link href={helpHref} onClick={event=>navigateIntent(event,helpHref)}><CircleHelp size={20} aria-hidden="true"/>{t.help}</Link></li>}
         <li><button type="button" className={styles.profileMenuAction} onClick={()=>{setProfileOpen(false);setShortcutsOpen(true);}}><Keyboard size={20} aria-hidden="true"/>{t.shortcuts}</button></li>
         <li><button type="button" className={styles.profileMenuAction} onClick={toggleThemePreview}>{themePreview==="dark"?<Sun size={20} aria-hidden="true"/>:<Moon size={20} aria-hidden="true"/>}{themePreview==="dark"?t.themeDarkOn:t.themeLightOn}</button></li>
        </ul>
        {spaces}
       </div>
      </details>
      <button type="button" className={styles.iconButton} aria-label={t.signOut} title={t.signOut} data-shell-signout onClick={()=>void signOut()}><LogOut size={20} aria-hidden="true"/></button>
     </>
     :<a className={styles.signin} href="/login"><LogIn size={20} aria-hidden="true"/>{t.signIn}</a>}
   </div>
   {signOutError&&<p role="alert" className={styles.signoutError}>{t.signOutFailed}</p>}
  </header>
  <div className={styles.body}>
   {open&&<div className={styles.backdrop} onClick={()=>{setOpen(false);menuButton.current?.focus();}} aria-hidden="true"/>}
   <aside id="app-sidebar" className={styles.sidebar} data-open={open||undefined} aria-label={lang==="fr"?"Barre latérale de navigation":"Sidebar navigation"}>
    <div className={styles.sideBrand} aria-hidden="true"><Logo height={34} reversed/></div>
    {state.signedIn&&<button type="button" className={styles.railToggle} aria-expanded={railExpanded} aria-label={railExpanded?t.collapseRail:t.expandRail} title={railExpanded?t.collapseRail:t.expandRail} onClick={()=>setRailExpanded(v=>!v)}>{railExpanded?<ChevronLeft size={20} aria-hidden="true"/>:<ChevronRight size={20} aria-hidden="true"/>}<span>{railExpanded?t.collapseRail:t.expandRail}</span></button>}
    {state.signedIn&&<nav aria-label={t.nav}>
     <Link ref={firstLink} className={styles.homeLink} href={home} onClick={event=>navigateIntent(event,home)} title={useRoleMenu?t.myWork:t.home} aria-current={pathname===homePath||homeArea(pathname)?"page":undefined}><Home size={20} aria-hidden="true"/><span>{useRoleMenu?t.myWork:t.home}</span></Link>
     {useRoleMenu&&<div data-role-menu={effectiveRoleKey}><p className={styles.sideLabel}>{t.workspace}</p>
      {roleMenu.map(item=><div key={item.key}><Link className={styles.areaLink} href={item.href} onClick={event=>navigateIntent(event,item.href)} title={item.label} aria-current={item.active?"page":undefined}><item.icon size={20} aria-hidden="true"/><span>{item.label}</span></Link>
       {item.active&&item.items.length>1&&<ul className={styles.sideTasks} aria-label={item.label}>{item.items.map(sub=><li key={sub.id}><Link href={sub.href} onClick={event=>navigateIntent(event,sub.href)} title={sub.label} aria-current={sub.active?"page":undefined}><sub.icon size={18} aria-hidden="true"/><span>{sub.label}</span></Link></li>)}</ul>}</div>)}</div>}
     {useRoleMenu&&workAreas.length>0&&<button type="button" className={styles.allAreasToggle} aria-expanded={allAreasOpen} title={allAreasOpen?(lang==="fr"?"Masquer tous les espaces":"Hide all work areas"):t.allAreas} onClick={()=>setAllAreasOpen(v=>!v)}><LayoutGrid size={18} aria-hidden="true"/><span>{allAreasOpen?(lang==="fr"?"Masquer tous les espaces":"Hide all work areas"):t.allAreas}</span></button>}
     {(!useRoleMenu||allAreasOpen)&&workAreas.length>0&&<p className={styles.sideLabel}>{useRoleMenu?t.allAreas:t.areas}</p>}
     {(!useRoleMenu||allAreasOpen)&&workAreas.map(group=>{
      const Icon=AREA_ICONS[group.id]??LayoutGrid;
      const active=currentArea?.id===group.id;
      const confirmed=group.modules.filter(module=>state.statuses[module.id]==="available");
      const choices=confirmed.length?confirmed:group.modules;
      const entry=active&&currentModule&&group.modules.some(module=>module.id===currentModule.id)?currentModule:choices.find(module=>group.id==="clinical"&&module.id==="M05")??choices[0];
      const destination=(active?entry.screens.find(screen=>screen.id===activeScreenId):null)?.route??entry.screens[0].route;
      const link=<Link key={group.id} className={styles.areaLink} href={destination} onClick={event=>navigateIntent(event,destination)} title={group[lang]} aria-current={active&&!roleMenu.some(item=>item.active)&&!(currentModule&&!DOMAIN_TASK_NAV_MODULES.has(currentModule.id)&&currentModule.screens.length>1)?"page":undefined}><Icon size={20} aria-hidden="true"/><span>{group[lang]}</span></Link>;
      if(!active)return link;
      // The sidebar is the only workspace and task navigation: the open area lists its other openable modules and every screen of
      // the current module, except modules whose page already renders their complete task navigator.
      const siblings=group.modules.filter(module=>module.id===currentModule?.id||state.statuses[module.id]==="available");
      const tasks=currentModule&&!DOMAIN_TASK_NAV_MODULES.has(currentModule.id)?currentModule.screens:[];
      // With the role menu shown, its WORKSPACE list already holds this area's pages: never list them twice.
      if(useRoleMenu||(siblings.length<2&&tasks.length<2))return link;
      return <div key={group.id}>{link}<ul className={styles.sideTasks} aria-label={lang==="fr"?"Pages de cet espace":"Pages in this work area"}>
       {siblings.length>1&&siblings.map(module=>{const ModuleIcon=MODULE_ICONS[module.id]??LayoutGrid;const here=module.id===currentModule?.id;const href=module.screens[0].route;
        return <li key={module.id}><Link href={href} onClick={event=>navigateIntent(event,href)} title={module[lang]} data-sidebar-module={module.id}><ModuleIcon size={20} aria-hidden="true"/><span>{module[lang]}</span></Link>
         {here&&tasks.length>1&&<ul>{tasks.map(screen=>{const TaskIcon=roleItemIcon(screen.en)??ModuleIcon;return <li key={screen.id}><Link href={screen.route} onClick={event=>navigateIntent(event,screen.route)} title={screen[lang]} aria-current={screen.id===activeScreenId?"page":undefined}><TaskIcon size={20} aria-hidden="true"/><span>{screen[lang]}</span></Link></li>;})}</ul>}</li>;})}
       {siblings.length<2&&tasks.map(screen=>{const TaskIcon=roleItemIcon(screen.en)??(currentModule?MODULE_ICONS[currentModule.id]:undefined)??FileText;return <li key={screen.id}><Link href={screen.route} onClick={event=>navigateIntent(event,screen.route)} title={screen[lang]} aria-current={screen.id===activeScreenId?"page":undefined}><TaskIcon size={20} aria-hidden="true"/><span>{screen[lang]}</span></Link></li>;})}
      </ul></div>;
     })}
     {programmes&&!workAreas.some(group=>group.id==="analytics")&&<Link className={styles.areaLink} href="/workforce/programmes" onClick={event=>navigateIntent(event,"/workforce/programmes")} aria-current={inProgrammes?"page":undefined}><LayoutGrid size={20} aria-hidden="true"/><span>{lang==="fr"?"Programmes de santé":"Health programmes"}</span></Link>}
     {workAreas.length===0&&!programmes&&<p className={styles.navHint}>{t.noAreas}</p>}
    </nav>}
   </aside>
   <div className={styles.content}>
    {trail.length>0&&<nav className={styles.crumbs} aria-label={t.crumb}>
     <ol><li><Link href={home} onClick={event=>navigateIntent(event,home)}>{t.home}</Link></li>{trail.map((c,i)=><li key={i}>{i===trail.length-1?<span aria-current="page">{c.label}</span>:c.href?<Link href={c.href} onClick={event=>navigateIntent(event,c.href!)}>{c.label}</Link>:<span>{c.label}</span>}</li>)}</ol>
    </nav>}
    {/* One page frame: breadcrumb, then the screen's own title and content. The sidebar is the only workspace and task navigation. */}
    {shell==="workforce"&&programmes&&(currentArea?.id==="analytics"||inProgrammes)&&<nav className={styles.areaNav} aria-label={lang==="fr"?"Programmes de santé":"Health programmes"}>
     <ul><li><Link href="/workforce/programmes" onClick={event=>navigateIntent(event,"/workforce/programmes")} aria-current={inProgrammes?"page":undefined}><LayoutGrid size={20} aria-hidden="true"/><span>{lang==="fr"?"Programmes de santé":"Health programmes"}</span></Link></li></ul>
    </nav>}
    <SidebarRoutes.Provider value={useRoleMenu?roleMenu.map(item=>item.href):[]}><main id="app-content" tabIndex={-1} key={state.scopeKey??(state.signedIn?"unresolved-session":"signed-out")}>{children}</main></SidebarRoutes.Provider>
   </div>
  </div>
  {state.signedIn&&<GlobalSearchModal open={searchOpen} onClose={()=>setSearchOpen(false)} screens={searchableScreens} patientSearchHref={searchHref} canSearchPatients={Boolean(searchHref)} lang={lang}/>}
  {state.signedIn&&<KeyboardShortcutsModal open={shortcutsOpen} onClose={()=>setShortcutsOpen(false)} lang={lang}/>}
 </div>;
}

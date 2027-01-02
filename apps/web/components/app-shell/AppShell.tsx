"use client";
/** Frame around every signed-in page (/workforce and /platform): top bar, sidebar, account menu, notices, screen lock and sign-out. The sidebar comes
 * from lib/app-shell/role-nav.json for the person's job. The menu grants nothing: it only hides what the session may not open, and the server decides
 * again on every page and every call. */
import {useFacilityProfile} from "../../lib/facility-profile";
import Link from "next/link";
import {SupportLine,isHelpAddress} from "./SupportLine";
import {usePathname,useRouter,useSearchParams} from "next/navigation";
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode,type MouseEvent as ReactMouseEvent} from "react";
import catalog from "../../lib/app-shell/catalog.json";
import roleNav,{dashboardProfile} from "../../lib/app-shell/role-nav.mjs";
import {conditionsOf,forgetNavConditions,hiddenByCondition,readNavConditions} from "../../lib/app-shell/nav-conditions.mjs";
import jobCards from "../../lib/job-cards.json";
import {homePath as roleHomePath,homeArea,roleHomes,sameView,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {csrfHeader} from "../../lib/clinical-bff";
import {cachedGetJson} from "../../lib/request-cache.mjs";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {Activity,Printer,TestTubeDiagonal,ArrowLeftRight,ArrowRightLeft,Banknote,Barcode,BarChart3,Bed,BookOpen,Box,Building2,Calendar,ChartColumn,Clock,HeartPulse,History,Hospital,House,LayoutDashboard,Microscope,ChevronDown,CircleHelp,CircleUserRound,ClipboardList,FileText,FlaskConical,HeartHandshake,Keyboard,LayoutGrid,Link as LinkIcon,ListChecks,ListOrdered,Lock,LogIn,LogOut,Menu,MessageSquare,MessagesSquare,Monitor,Moon,OctagonAlert,Package,Pill,QrCode,Search,Settings,ShieldCheck,ShoppingCart,Smartphone,Stethoscope,Sun,TestTube,Truck,Tv,Undo2,User,UserCheck,UserPlus,Users,UsersRound,Wallet,Wifi,WifiOff,X,type LucideIcon,CheckCheck,FileBadge,Folders,Landmark,ReceiptText,Tags,BriefcaseMedical,Calculator,CalendarClock,CalendarDays,CirclePlus,ClipboardCheck,Diff,DoorOpen,Droplet,FileOutput,FilePlus,FileSignature,FileSpreadsheet,GitCompare,IdCard,Image as ImageIcon,Inbox,Layers,LockKeyhole,MessageSquareWarning,PackageCheck,PackageMinus,PiggyBank,Radiation,Repeat,Replace,Route as RouteIcon,Scale,ScanBarcode,ScanLine,Send,Shapes,ShoppingBasket,Signature,SlidersHorizontal,SquareCheck,Store,Tag,Thermometer,Trash2,TriangleAlert,Warehouse,Wrench} from "lucide-react";
import {resolveScreenId,isNavigableStatus,PLATFORM_HOME_AREAS} from "../../lib/app-shell/navigation-contract.mjs";
import {OWN_SEARCH_WORDS,patientSearchBy} from "../../lib/registry/own-patients.ts";
import {isAdministrator,isDirector,recordsOf,RECORD_WORDS} from "../../lib/app-shell/own-records.ts";
import {profileHome} from "../../lib/app-shell/role-profile.mjs";
import {screenOffered} from "../../lib/app-shell/module-status.mjs";
import styles from "./app-shell.module.css";
import {Seal} from "../brand/Brand";
import {useHospitalName} from "../../lib/hospital-name";
import {departmentName,jobTitle as translatedJobTitle} from "../../lib/service-names";
import type {DisplaySize} from "../../lib/app-shell/display-size";
import {frenchRoleTitle} from "../../lib/app-shell/role-titles-fr.mjs";
import {DrawnReception,DrawnSidebar,OnlyScreens,SidebarRoutes} from "./ShellControls";
import {nurseScreens} from "../../lib/app-shell/nurse-pages.ts";
import {MORE_DRAWN_ICONS} from "./drawn-icons.mjs";
import {DRAWN_LOGO} from "./drawn-logo.mjs";
import {CurrentFacility,CurrentStaff} from "./CurrentStaff";
import {newPerson} from "../../lib/ui/forget-on-new-person";
import {forgetSearchWords,searchAddress} from "../../lib/app-shell/search-words.ts";
import {ViewerAccess,setViewerAccess} from "../../lib/app-shell/viewer-access";
import {useMyDepartmentLink} from "./my-department-link";
import {useStandInLink} from "./stand-in-link";
import {GlobalSearchModal,type SearchableScreen} from "./GlobalSearchModal";
import {KeyboardShortcutsModal} from "./KeyboardShortcutsModal";
import {NotificationBell} from "./NotificationBell";
import {ScreenLock} from "./ScreenLock";
import {SessionKeeper,askSession} from "./SessionKeeper";
import {IdleWarning} from "./IdleWarning";
import {RightsLate} from "./RightsLate";
import {answerTabs,hasUnsavedText,leaveForGood,otherTabsUnsaved,watchTyping} from "./unsaved-text.ts";
import {SignOutQuestion} from "./SignOutQuestion";
import {OffModuleLinks} from "./OffModuleLinks";
import {READS_BACK} from "../../lib/steady-reads.mjs";
import {oneAtATime} from "./session-keeper.mjs";
import {ACTIVITY_EVENTS,LAST_USED_STORE,LOCK_NAME_STORE,SCREEN_LOCK_ROUTE,coverAfter,idleDelay,idleLeft,joinTabs,lastUsedEntry,leftUnused,lockChange,lockMarkerPresent,warningLength,type Tabs} from "./screen-lock.mjs";
import {MODULE_ICONS} from "./module-icons.mjs";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {appliedTheme,DARK_THEME_PREVIEW,decodePreferences,encodePreferences,PREFERENCE_KEY} from "../../lib/workforce-preferences.mjs";

/** The person's own pages, reached from the account menu: preferences and accessibility (G-S06), help and support (G-S11). Never a role page. */
const ACCOUNT_SCREENS=["G-S06","G-S11"];
const T={
 en:{skip:"Skip to content",menu:"Menu",closeMenu:"Close menu",sidebar:"Sidebar navigation",nav:"Main menu",noAreas:"Your work areas appear here after your access is verified.",workforce:"Workforce",platform:"Platform",spaces:"Spaces",administration:"Administration",analytics:"Analytics and reports",management:"Hospital management",programmes:"Health programmes",user:"Signed in as",myWork:"My work",allAreas:"All my pages",otherPages:"Other pages",online:"Online",onlineLocal:"Online (Local)",offline:"Offline",connection:"Connection",offlineWork:"Open offline work status",signIn:"Sign in",signOut:"Sign out",signOutFailed:"Sign-out failed. Try again.",lang:"Display: EN or FR",toEn:"EN, show this page in English",toFr:"FR, show this page in French",account:"Account menu",preferences:"Preferences",help:"Help",myProfile:"My profile",shortcuts:"Keyboard shortcuts (?)",themeDarkOn:"Theme: Dark (Preview)",themeLightOn:"Theme: Warm Clinical",lock:"Lock screen",criticalWaiting:"critical results waiting",queueWaiting:"prescriptions waiting",noticesWaiting:"unread",searchDrawn:"Search patient (name, MRN, phone, or visit)",server:"Server: ",english:"English",french:"Français",scanSoon:"Not available yet: no barcode scanner is connected",oneHospital:"Your account works in this one hospital",hospitalWord:"Hospital",pressEnter:"Press Enter",iconsOnly:"Menu: show the icons only",showWords:"Menu: show the words"},
 fr:{skip:"Aller au contenu",menu:"Menu",closeMenu:"Fermer le menu",sidebar:"Barre latérale de navigation",nav:"Menu principal",noAreas:"Vos espaces de travail apparaissent ici une fois votre accès vérifié.",workforce:"Personnel",platform:"Plateforme",spaces:"Espaces",administration:"Administration",analytics:"Analyses et rapports",management:"Direction de l’hôpital",programmes:"Programmes de santé",user:"Connecté en tant que",myWork:"Mon travail",allAreas:"Toutes mes pages",otherPages:"Autres pages",online:"En ligne",onlineLocal:"en ligne (local)",offline:"Hors ligne",connection:"Connexion",offlineWork:"Ouvrir l’état du travail hors ligne",signIn:"Se connecter",signOut:"Se déconnecter",signOutFailed:"Échec de la déconnexion. Réessayez.",lang:"Affichage : EN ou FR",toEn:"EN, afficher cette page en anglais",toFr:"FR, afficher cette page en français",account:"Menu du compte",preferences:"Préférences",help:"Aide",myProfile:"Mon profil",shortcuts:"Raccourcis clavier (?)",themeDarkOn:"Thème : Sombre (Aperçu)",themeLightOn:"Thème : Clinique chaleureux",lock:"Verrouiller l’écran",criticalWaiting:"résultats critiques en attente",queueWaiting:"ordonnances en attente",noticesWaiting:"non lues",searchDrawn:"Rechercher un patient (nom, n° de dossier, téléphone ou visite)",server:"Serveur : ",english:"English",french:"Français",scanSoon:"Pas encore disponible : aucun lecteur de codes-barres n’est connecté",oneHospital:"Votre compte travaille dans ce seul hôpital",hospitalWord:"Hôpital",pressEnter:"Appuyez sur Entrée",iconsOnly:"Menu : icônes seules",showWords:"Menu : afficher les mots"},
} as const;

const AREA_ICONS:Record<string,LucideIcon>={"patient-access":Users,clinical:Stethoscope,diagnostics:FlaskConical,support:Truck,revenue:Wallet,workforce:Users,platform:Settings,analytics:BarChart3};

// One transient, non-sensitive path survives workforce/platform layout remounts.
// Only registered task paths and the two workspace homes can receive post-route focus.
const FOCUS_DESTINATIONS=new Set(["/workforce","/platform",...Object.values(roleHomes),...catalog.shared.screens,...catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens))].map(entry=>typeof entry==="string"?entry:new URL(entry.route,"https://medicuria.invalid").pathname).filter(path=>/^\/(?:workforce|platform)(?:\/|$)/.test(path)));
let nextShellFocus:string|null=null;
const staffTitle=(raw:string|null,lang:string)=>{const name=raw??"";return lang==="fr"?frenchRoleTitle(name)||name:name;};
// Role menus from the design specification: labels and candidate destinations only. They grant nothing; a destination is offered
// only when the server-derived status lets this session open its work area, and every page still re-authorises.
const NURSE_SCREENS=nurseScreens(roleNav);
const ROLE_AREAS=roleNav.areas as Record<string,string>;
type MenuLink={href:string;en:string;fr:string};
/** Work area of a menu link outside the screen catalogue (a section of a screen); a link of an unknown area is never offered. */
const LINK_AREAS:[string,string][]=[["/workforce/surgery/","M14"],["/workforce/laboratory/","M11"],["/workforce/radiology/","M12"],["/workforce/nurse?","M10"],["/workforce/ward-manager?","M04"]];
const linkArea=(href:string)=>LINK_AREAS.find(([prefix])=>href.startsWith(prefix))?.[1];
const ROLE_MENUS=roleNav.roles as unknown as Record<string,{name?:string;groups:{en:string;fr:string;ids:string[];links?:MenuLink[]}[]}>;
/** Sidebars exactly as the owner drew them (doctor, nurse, reception, laboratory, pharmacy and cashier, billing and finance drawings, 13 December 2026): role-nav.json "drawn".
 * Only the drawn sections, items and order. An item opens its address (href, when its work area is open) or the first of its pages this session may
 * open, and is not shown when there is none; ids also mark the item current. A job menu uses the drawing of the designed menu it behaves as.
 * gap: the extra pixels the drawing leaves above an item or a section. Labels and destinations only: they grant nothing, and every page re-authorises. */
/* setting: a drawn item a hospital setting can hide (for example m01.reception.stockRequestsScreen): read from "read" ({settings:[{key,value}]}),
 * hidden while its value equals hideWhen; shown when the setting cannot be read, which is the registered default. Hides only, grants nothing. */
/* showWhen: the opposite rule, for an item the drawing hides by default: shown only while the value equals showWhen, hidden while unread. */
/* when: a line only for whoever the hospital picked (lib/app-shell/nav-conditions.mjs): a named condition the server answers for this person, asked
 * after the first paint and kept for the session; hidden until it is answered yes. Hides only, grants nothing. */
type DrawnItemSetting={key:string;hideWhen?:string;showWhen?:string;read:string};
type DrawnItem={en:string;fr:string;icon:string;ids?:string[];href?:string;area?:string;count?:"critical"|"pharmacyQueue";match?:"exact";gap?:number;setting?:DrawnItemSetting;when?:string};
/** after: items the drawing places below Help (the 13 December drawings end with "Stock requests"); the same rules as section items. */
/** place: the line the drawing puts under the hospital in the top bar (cashier, billing and finance drawing: Cashier, Billing and insurance, Finance).
 * bar: a drawing's own top bar (pharmacy drawing): the white logo on a full-height sidebar, a wide search with a barcode button, the bell, a hospital
 * button and the person; language, lock and server state are in the account menu. Only a bar with sideLogo is a bar of its own; a bar without it
 * (laboratory drawing) puts its search and scan box in the one bar everybody has. Words and switches only: they grant nothing. */
type DrawnBar={search:{en:string;fr:string};scan?:{en:string;fr:string};hospitalPicker?:boolean;sideLogo?:boolean;scanEvent?:boolean};
/** A page that owns a scanner dialog (6-laboratory.html modal "scan") listens for this event; the bar's scan button sends it when the role's bar says scanEvent. */
export const SHELL_SCAN_EVENT="medicuria:scan-barcode";
// <total-pharmacy-lab> role names the drawn sidebar for its copied CSS.
type DrawnMenu={role?:string;home:{en:string;fr:string;icon:string;href?:string};help:boolean;helpGap?:number;place?:{en:string;fr:string};searchText?:{en:string;fr:string};bar?:DrawnBar;sections:{en:string|null;fr:string|null;gap?:number;items:DrawnItem[]}[];after?:DrawnItem[];
 /* total-reception: a drawn role whose drawing replaces every old page. "replaces" sends an old page of this role to its drawn page ("*" for any other
  * catalogued page, unless "keep" lists it); "allAreas":false takes the All my pages entry away. Server permissions are unchanged. */
 replaces?:Record<string,string>;keep?:string[];allAreas?:boolean;
 /* doctor-total-replacement: a role whose drawing is its whole UI: no All my pages. */total?:boolean;
 /* "top": the phone bar of drawings 1 to 4 (one navy row at the top); without it the phone bar is at the foot, as in the other drawings. */phone?:"top";
 /* "b": the shell of drawings 9 to 21 (header.top and nav#side of their style sheets: 34px rows, 14.5px labels, 20px icons), set on the shell as data-drawn-set. */set?:string};
const DRAWN=(roleNav as unknown as {drawn?:Record<string,DrawnMenu|string>}).drawn??{};
/** A drawn entry "@R31" is another profile's drawn menu (several profiles use one drawing's menu). */
const drawnMenu=(key:string|null):DrawnMenu|null=>{if(!key)return null;let own=Object.hasOwn(DRAWN,key)?DRAWN[key]:DRAWN[dashboardProfile(key)??""];if(typeof own==="string"&&own.startsWith("@"))own=DRAWN[own.slice(1)];return own&&typeof own==="object"?own:null;};
/** The drawings' Tabler icons drawn with their Lucide counterparts (Lucide only, one stroke width). */
const DRAWN_ICONS:Record<string,LucideIcon>={TestTubeDiagonal,ArrowLeftRight,ArrowRightLeft,Bed,BookOpen,Box,Calendar,ChartColumn,ClipboardList,Clock,FileText,FlaskConical,HeartPulse,History,Hospital,House,LayoutDashboard,Link:LinkIcon,ListChecks,MessageSquare,MessagesSquare,Microscope,Monitor,OctagonAlert,Package,Pill,QrCode,Settings,ShieldCheck,ShoppingCart,Smartphone,Stethoscope,TestTube,Tv,Undo2,User,UserCheck,UserPlus,Users,UsersRound,Banknote,Building2,CheckCheck,CircleHelp,FileBadge,Folders,Landmark,ReceiptText,Tags,Wallet,
 // Stock office and imaging drawings (7-stock-office.html, 8-imaging.html, 13 December 2026), closest Lucide icons.
 Activity,BriefcaseMedical,Calculator,CalendarClock,CalendarDays,CirclePlus,ClipboardCheck,Diff,DoorOpen,Droplet,FileOutput,FilePlus,FileSignature,FileSpreadsheet,GitCompare,HeartHandshake,IdCard,Image:ImageIcon,Inbox,Layers,ListOrdered,Lock,LockKeyhole,MessageSquareWarning,PackageCheck,PackageMinus,PiggyBank,Radiation,Repeat,Replace,Route:RouteIcon,Scale,ScanBarcode,ScanLine,Send,Shapes,ShoppingBasket,Signature,SlidersHorizontal,SquareCheck,Store,Tag,Thermometer,Trash2,TriangleAlert,Truck,Warehouse,Wrench,
 // Drawings 9 to 21 (18 December 2026).
 ...MORE_DRAWN_ICONS};
/** Pixel gaps of the drawings as a custom property (the section or item sets it, the style sheet spaces by it). */
const gapStyle=(name:string,px:number|undefined)=>px?{[name]:px+"px"} as CSSProperties:undefined;
/** The job title of a menu in the reader's language: the job sign-in card names it in French, the designed menus use the staff titles. */
const JOB_TITLES=jobCards as {menu:string;en:string;fr:string;second:boolean}[];
/** The menu page whose group shows a count: critical laboratory results waiting for acknowledgement (M11-S08), from the same read the doctor home uses. */
const CRITICAL_RESULTS_SCREEN="M11-S08",CRITICAL_RESULTS_API="/api/lab/proxy/critical/open",CRITICAL_IMAGING_API="/api/imaging/proxy/critical-alerts?state=open";
/** The pharmacy drawing's count on Prescription Queue: the active orders on the pharmacy queue (the service lists at most 200), from the read the pharmacist home uses. */
const PHARMACY_QUEUE_API="/api/pharmacy/proxy/queue",PHARMACY_QUEUE_CAP=200;
/** The session-lock screen (G-S07): it ends the sign-in. The lock button uses it only where the PIN screen lock is not configured. */
const LOCK_SCREEN="G-S07";
// Menu entries that need a permission, by screen id or address prefix. The server says which of them this session cannot use (state.hiddenMenu).
const MENU_PERMISSION_KEYS=Object.keys(roleNav.permissions);
const entryKey=(id:string,href:string)=>Object.hasOwn(roleNav.permissions,id)?id:MENU_PERMISSION_KEYS.filter(key=>key.startsWith("/")&&(href===key||href.startsWith(key+"/")||href.startsWith(key+"#"))).sort((a,b)=>b.length-a.length)[0]??null;
const SCREEN_INDEX=new Map<string,{route:string;module:string;en:string;fr:string}>([...catalog.shared.screens.map(s=>[s.id,{route:s.route,module:"SHARED",en:s.en,fr:s.fr}] as const),
 ...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>[s.id,{route:s.route,module:m.id,en:s.en,fr:s.fr}] as const)))]);
/** Up to this many open pages, a menu made from permissions lists the pages; above it, one row for each area. A layout choice, not a hospital value. */
const GENERATED_PAGES_MAX=24;
const SCOPE_STORE="medicuria.roleScope";
const DIRECTOR_PATHS:ReadonlySet<string>=new Set(["/workforce","/workforce/management","/workforce/analytics/director"]);
// An account without a job profile gets the menu its own title names, the same on every page. First match wins.
const TITLE_AREAS:[RegExp,string][]=[[/triage/,"M03"],[/\bnurse\b|ward nurse|infirmier|nursing/,"M10"],[/surgeon|chirurgien/,"M14"],[/specialist|spécialiste/,"M17"],[/general practitioner|doctor|physician|clinician|médecin/,"M05"],[/pharmacist|pharmacien/,"M13"],[/lab|laboratoire/,"M11"],[/radiograph|radiolog|imaging/,"M12"],[/blood bank|banque de sang/,"M15"],[/reception|réception/,"M01"],[/appointment|rendez-vous/,"M02"],[/accountant|comptable|billing|cashier/,"M19"],[/insurance|assurance/,"M20"],[/procurement|achats/,"M21"],[/storekeeper|magasinier/,"M22"],[/biomedical|biomédical/,"M23"],[/hr |ressources humaines/,"M24"],[/ambulance|transport/,"M25"],[/dietitian|diététicien|nutrition/,"M26"],[/mortuary|morgue/,"M27"],[/director|directeur|management/,"management"],[/hospital admin|facility admin|hierarchy editor|administrateur de l’(?:hôpital|établissement)/,"M29"],[/platform admin|infrastructure/,"M39"],[/security admin|sécurité/,"M33"],[/privacy|protection des données/,"M32"],[/auditor|auditeur/,"M34"],[/integration|informatique/,"M35"],[/device|dispositif/,"M36"],[/referral|référence/,"M16"],[/uhc|couverture santé|surveillance|programme|épidémiologique/,"programmes"],[/patient portal|portal support|portal verifier|portal activator|portail patient/,"M18"],[/clinical content|formulary|contenu clinique/,"M30"],[/medical records|dossiers médicaux|document/,"M31"],[/communications|agent de communication|notification/,"M37"],[/offline|hors ligne/,"M38"],[/reliability|fiabilité|backup|incident.*verifier/,"M40"]];
const titleArea=(raw:string|null)=>{const title=(raw??"").toLowerCase();return title?TITLE_AREAS.find(([re])=>re.test(title))?.[1]??null:null;};

/** One row and one block of the menu as shown, whether drawn or made from permissions. */
type MenuRow={key:string;label:string;href:string;active:boolean;icon:LucideIcon;count:boolean;queue:boolean;gap?:number};
type MenuBlock={key:string;label:string|null;gap?:number;items:MenuRow[]};
type MenuScreen={route:string;module:string;en:string;fr:string};

/** The one shell of every staff page. Which menu and bar a person gets depends only on who they are (the profile the server confirmed, else the account's
 * title), never on the page that is open: a job has its drawn menu, any other account the same frame with a menu of the areas it may open. */
export function AppShell({shell,state,size="large",children}:{shell:"workforce"|"platform";state:ShellState;size?:DisplaySize;children:ReactNode}){
 setViewerAccess(state.signedIn?state.statuses:null); // before the page inside runs its reads
 const pathname=usePathname()||"/";
 const router=useRouter();
 /** Fetches the page of the menu line the person is on, so the click still answers quickly. The router keeps one answer per address. */
 const fetchAhead=useCallback((event:{target:EventTarget})=>{
  const link=(event.target as Element).closest?.("a[href]"),href=link?.getAttribute("href");
  if(href?.startsWith("/"))router.prefetch(href);
 },[router]);
 const facility=useFacilityProfile().values;
 const [lang,change]=useShellLanguage();
 // In French the hospital's own French name (setting m31.branding.nameFr) when it has given one.
 const hospital=useHospitalName(lang,state.signedIn);
 const t=T[lang];
 // The tab title is made on the server from the language cookie: after an in-page EN/FR change the server renders the page again so the title follows.
 const shownLang=useRef(lang);
 useEffect(()=>{if(shownLang.current===lang)return;shownLang.current=lang;router.refresh();},[lang,router]);
 const [open,setOpen]=useState(false);
 // The laboratory drawing's Menu button: on a desktop the sidebar can leave only its icons.
 const [iconsOnly,setIconsOnly]=useState(false);
 // With its query from the first render, also on the server: a page such as /workforce?desk=documents was marked "My work" until the scripts ran.
 const firstQuery=useSearchParams()?.toString();
 const [currentHref,setCurrentHref]=useState(firstQuery?pathname+"?"+firstQuery:pathname);
 const [headerHeight,setHeaderHeight]=useState(64);
 const [signOutError,setSignOutError]=useState(false);
 const [online,setOnline]=useState(true);
 const [searchOpen,setSearchOpen]=useState(false);
 // The same dialog lists every page the session can open ("All my pages" in the account menu).
 const [pagesOpen,setPagesOpen]=useState(false);
 const [shortcutsOpen,setShortcutsOpen]=useState(false);
 const [themePreview,setThemePreview]=useState<"light"|"dark">("light");
 // Profile menu: a native disclosure, closed by Escape (focus returns to its button), by a press outside it, or when focus leaves it.
 const [profileOpen,setProfileOpen]=useState(false);
 const profileRef=useRef<HTMLDetailsElement>(null);
 // Language menu of the bar (drawn "EN ▾"): the same native disclosure, closed by Escape, a press outside it, or focus leaving it.
 const [langOpen,setLangOpen]=useState(false);
 const langRef=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  if(!langOpen)return;
  const inside=(target:EventTarget|null)=>target instanceof Node&&!!langRef.current?.contains(target);
  const key=(event:KeyboardEvent)=>{if(event.key!=="Escape")return;event.preventDefault();setLangOpen(false);langRef.current?.querySelector("summary")?.focus();};
  const away=(event:Event)=>{if(!inside(event.target))setLangOpen(false);};
  window.addEventListener("keydown",key);
  document.addEventListener("pointerdown",away);
  document.addEventListener("focusin",away);
  return()=>{window.removeEventListener("keydown",key);document.removeEventListener("pointerdown",away);document.removeEventListener("focusin",away);};
 },[langOpen]);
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
 useEffect(()=>{
  const apply=(raw:string|null)=>{
   const prefs=decodePreferences(raw);
   document.documentElement.dataset.medicuriaDensity=prefs.density;
   document.documentElement.dataset.medicuriaContrast=prefs.contrast;
   document.documentElement.dataset.medicuriaMotion=prefs.motion;
   document.documentElement.dataset.medicuriaTheme=appliedTheme(prefs.theme);
   document.documentElement.dataset.medicuriaTextSize=prefs.textSize;
   setThemePreview(appliedTheme(prefs.theme));
  };
  try{apply(window.localStorage.getItem(PREFERENCE_KEY));}catch{/* storage unavailable */}
  const onStorage=(event:StorageEvent)=>{if(event.key===PREFERENCE_KEY)apply(event.newValue);};
  window.addEventListener("storage",onStorage);
  return()=>window.removeEventListener("storage",onStorage);
 },[]);
 /** Switches this browser between light and dark while the dark theme is only a preview; the choice joins the other display preferences of this browser. */
 const toggleThemePreview=()=>{
  if(!DARK_THEME_PREVIEW)return;
  const next=themePreview==="dark"?"light":"dark";
  setThemePreview(next);
  document.documentElement.dataset.medicuriaTheme=appliedTheme(next);
  try{
   const cur=decodePreferences(window.localStorage.getItem(PREFERENCE_KEY));
   window.localStorage.setItem(PREFERENCE_KEY,encodePreferences({...cur,theme:next}));
  }catch{/* storage unavailable */}
 };
 // A changed session (another person, facility or set of permissions) clears what the open workbenches hold.
 const activeScope=state.signedIn?(state.scopeKey??state.user??""):null;
 // The same person signing in again keeps what they typed; the lists still read again.
 const scopeOwner=state.signedIn&&state.staffId?state.staffId+"/"+(state.facility??""):null,shownOwner=useRef<string|null>(null);
 useEffect(()=>{
  const samePerson=scopeOwner!==null&&shownOwner.current===scopeOwner;if(scopeOwner)shownOwner.current=scopeOwner;
  try{
   if(!activeScope){sessionStorage.removeItem(SCOPE_STORE);return;}
   const previous=sessionStorage.getItem(SCOPE_STORE);
   if(previous&&previous!==activeScope)newPerson(samePerson);
   sessionStorage.setItem(SCOPE_STORE,activeScope);
  }catch{/* storage unavailable */}
 },[activeScope,scopeOwner]);
 useEffect(()=>{const sync=()=>setOnline(navigator.onLine);sync();window.addEventListener("online",sync);window.addEventListener("offline",sync);return()=>{window.removeEventListener("online",sync);window.removeEventListener("offline",sync);};},[]);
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
  // offsetHeight is in the page's own pixels, whatever size the page is shown at (--page-zoom). The page scroller reads the same measured height, so focus never scrolls content under the sticky header (globals.css).
  const update=()=>{const height=header.offsetHeight;setHeaderHeight(height);root.style.setProperty("--nav-top",height+"px");};
  update();
  const observer=typeof ResizeObserver!=="undefined"?new ResizeObserver(update):null;
  observer?.observe(header);
  window.addEventListener("resize",update);
  return()=>{observer?.disconnect();window.removeEventListener("resize",update);root.style.removeProperty("--nav-top");};
 },[]);
 const menuButton=useRef<HTMLButtonElement>(null);
 // The drawn phone menu bar's Menu button (drawings #mbar): focus returns to whichever Menu button is on screen.
 const barMenuButton=useRef<HTMLButtonElement>(null);
 const focusMenu=()=>{const top=menuButton.current;if(top&&top.offsetParent===null&&barMenuButton.current){barMenuButton.current.focus();return;}menuButton.current?.focus();};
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
    if(previous===menuButton.current||previous===barMenuButton.current)firstLink.current?.focus();
    return;
   }
   if(previous?.closest("#app-sidebar"))focusMenu();
  };
  document.addEventListener("focusin",track);
  update();
  mobile.addEventListener("change",update);
  return()=>{document.removeEventListener("focusin",track);mobile.removeEventListener("change",update);};
 },[]);
 useEffect(()=>{document.documentElement.lang=lang;},[lang]);
 useEffect(()=>{setOpen(false);setProfileOpen(false);},[pathname]);
 useEffect(()=>{
  const sync=()=>{if(nextShellFocus&&nextShellFocus!==fullAddress().pathname)nextShellFocus=null;setCurrentHref(fullAddress().pathname+fullAddress().search+window.location.hash);};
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
   if(nextShellFocus!==pathname||fullAddress().pathname!==pathname)return;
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
    const destination=new URL(href,fullAddress().href);
    if(destination.origin===window.location.origin&&destination.pathname!==fullAddress().pathname&&FOCUS_DESTINATIONS.has(destination.pathname))nextShellFocus=destination.pathname;
   }catch{/* Invalid or external hints never control focus. */}
  };
  const back=()=>{nextShellFocus=null;};
  window.addEventListener("medicuria:navigation-intent",mark);
  window.addEventListener("popstate",back);
  return()=>{window.removeEventListener("medicuria:navigation-intent",mark);window.removeEventListener("popstate",back);};
 },[pathname]);
 const navigateIntent=(event:ReactMouseEvent<HTMLAnchorElement>,href:string)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.currentTarget?.target&&event.currentTarget.target!=="_self"||event.currentTarget?.hasAttribute("download"))return;
  const drawer=open;
  setCurrentHref(href);setOpen(false);setProfileOpen(false);
  window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:href}));
  // The links of the shell itself: many pages of the drawn menus are not in the screen catalogue, and focus goes to them all the same. Another view of the
  // open page changes no path: then focus moves only when the closing phone menu would hide the link that has it.
  const to=new URL(href,fullAddress().href);
  if(to.origin!==window.location.origin||!/^\/(?:workforce|platform)(?:\/|$)/.test(to.pathname))return;
  if(to.pathname!==fullAddress().pathname)nextShellFocus=to.pathname;
  else if(drawer)requestAnimationFrame(()=>document.getElementById("app-content")?.focus({preventScroll:true}));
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
    if(e.key==="Escape"){e.preventDefault();setOpen(false);focusMenu();return;}
    if(e.key!=="Tab")return;
    const sidebar=document.getElementById("app-sidebar");
    const list=Array.from(sidebar?.querySelectorAll<HTMLElement>('a[href],button,[tabindex]:not([tabindex="-1"])')||[])
      .filter(el=>el.getClientRects().length>0);
    if(!list.length)return;
    if(e.shiftKey&&document.activeElement===list[0]){e.preventDefault();list[list.length-1].focus();}
    else if(!e.shiftKey&&document.activeElement===list[list.length-1]){e.preventDefault();list[0].focus();}
   };
  window.addEventListener("keydown",key);
  return()=>window.removeEventListener("keydown",key);
 },[open]);

 // Work areas this session can open, whatever page is open. Once the server confirms any module, unconfirmed ones are hidden.
 const currentPath=new URL(currentHref,"https://medicuria.invalid").pathname;
 const selectedHome=homeArea(currentPath);
 const anyConfirmed=Object.values(state.statuses).some(status=>status==="available");
 const canOpen=(id:string)=>anyConfirmed?state.statuses[id]==="available":isNavigableStatus(state.statuses[id]);
 const workAreas=catalog.groups.map(group=>({...group,modules:group.modules.filter(module=>canOpen(module.id)).map(module=>({...module,screens:module.screens.filter(screen=>!screen.route.startsWith("/portal/")&&screenOffered(state.statuses,screen.id))})).filter(module=>module.screens.length>0)})).filter(group=>group.modules.length>0);
 // Health programmes are reporting/public-health work: one link, listed with the work areas.
 const inProgrammes=currentPath.startsWith("/workforce/programmes");
 const programmes=state.signedIn&&state.statuses.programmes==="available";

 // Who this is: the profile the server confirmed from the verified token or granted permissions (state.roleProfile), else the account's title.
 const titled=useMemo(()=>titleArea(state.account??state.user),[state.account,state.user]);
 const confirmedProfile=state.signedIn&&state.roleProfile&&ROLE_MENUS[state.roleProfile]?state.roleProfile:null;
 const profileArea=confirmedProfile?profileHome(confirmedProfile):null;
 const effectiveRoleKey=!state.signedIn?null:confirmedProfile??(titled?ROLE_AREAS[titled]??null:null);
 const roleArea=state.signedIn?profileArea??titled:null;
 const hiddenMenu=useMemo(()=>new Set(state.signedIn?state.hiddenMenu??[]:[]),[state.signedIn,state.hiddenMenu]);
 // The notifications page of the health programmes is the person's own inbox and nothing else: without the right to an inbox it could only refuse.
 const noInbox=(href:string)=>href==="/workforce/programmes/notifications"&&state.statuses["read.inbox"]==="role";
 const usable=(id:string,href:string)=>{const key=entryKey(id,href);return !noInbox(href)&&(!key||!hiddenMenu.has(key));};
 const here=new URL(currentHref,"https://medicuria.invalid");
 // A drawn desk page (?desk=patients) stays the current menu item when it is opened on a search or a record (&search=, &patient=).
 const sameDesk=(target:URL)=>[...target.searchParams.keys()].join()==="desk"&&target.searchParams.get("desk")===here.searchParams.get("desk");
 const designed=dashboardProfile(effectiveRoleKey),director=isDirector(designed);
 // The director's workspace has three addresses (My work, the management board, the menu's own): the open view decides the line, also on an opened record (&key=).
 const viewOf=(url:URL)=>DIRECTOR_PATHS.has(url.pathname)?url.searchParams.get("view")??"home":null;
 const linkActive=(href:string)=>{const target=new URL(href,"https://medicuria.invalid");
  if(director&&viewOf(target)&&viewOf(here))return viewOf(target)===viewOf(here);
  return target.pathname===here.pathname&&(!target.hash||target.hash===here.hash)&&(!target.search||sameView(target.search,here.search)||sameDesk(target));};
 // The pages of this role (role-nav.json roles) that this session can open; pages use the list to offer a link only where it opens.
 const roleGroups=effectiveRoleKey?ROLE_MENUS[effectiveRoleKey]?.groups??[]:[];
 const rolePages=roleGroups.filter(group=>!group.ids.includes("G-S04")).flatMap(group=>group.ids.map(id=>({id,screen:SCREEN_INDEX.get(id)})).filter((x):x is {id:string;screen:MenuScreen}=>!!x.screen&&!ACCOUNT_SCREENS.includes(x.id)&&x.screen.route.startsWith("/workforce/")&&(x.screen.module==="SHARED"||canOpen(x.screen.module))&&usable(x.id,x.screen.route)));
 // Pages of the role outside the screen catalogue (hospital areas, a settings section of a screen): offered only when their area is open to this session.
 const roleLinks=roleGroups.flatMap(group=>(group.links??[]).filter(link=>(link.href==="/workforce/hospital-areas"?true:link.href.startsWith("/workforce/programmes/")?programmes:linkArea(link.href)?canOpen(linkArea(link.href)!):false)&&usable(link.href,link.href)));
 // The drawn sidebar of this sign-in's job, exactly as drawn; the first item that matches the open page is the current one.
 const drawn=state.signedIn?drawnMenu(effectiveRoleKey):null;
 /* total-reception: an old page of a fully drawn role opens its drawn page instead (the old screens stay for the roles that still use them).
  * Somebody with a second job needs those pages for it, so nothing is replaced for them. */
 const drawnReplacement=shell==="workforce"&&!state.severalJobs&&drawn?.replaces&&activeScreenId&&!(drawn.keep??[]).includes(activeScreenId)?drawn.replaces[activeScreenId]??drawn.replaces["*"]??null:null;
 // A search goes along to the drawn page, so it opens filtered: its number only (search-words.ts), never the words.
 useEffect(()=>{if(!drawnReplacement)return;const q=new URLSearchParams(fullAddress().search).get("search");
  router.replace(q?drawnReplacement+(drawnReplacement.includes("?")?"&":"?")+"search="+encodeURIComponent(q):drawnReplacement);},[drawnReplacement,router]);
 // The reception drawing (4-reception.html): its typed search and bell are this role's only.
 const reception=drawn?.role==="reception";
 // Drawings 1 to 4 put the phone bar at the top; every other menu has it at the foot.
 const phoneTop=drawn?.phone==="top";
 // Start page preference: the first time a browser tab lands on a role home, a "queue" choice opens the patient queue instead. Once per tab, so Home still works afterwards.
 useEffect(()=>{if(!state.signedIn||!homeArea(pathname))return;
  try{if(window.sessionStorage.getItem("medicuria.startPage.done"))return;window.sessionStorage.setItem("medicuria.startPage.done","1");
   if(decodePreferences(window.localStorage.getItem(PREFERENCE_KEY)).startPage==="queue")router.replace(screenPath("M03-S01"));}catch{/* storage unavailable: stay home */}
 },[state.signedIn,pathname,router]);
 // The theatre settings need the right to read theatre work: without it they are not asked and the registered default applies.
 // Hospital settings that hide drawn items (DrawnItem.setting), read once per settings address for this sign-in's drawn menu.
 const [menuSettings,setMenuSettings]=useState<Record<string,string>>({});
 const settingReads=state.signedIn?[...new Set([...(state.person?[]:["/api/registry/proxy/reception-settings"]),...[...(drawn?.sections.flatMap(section=>section.items)??[]),...(drawn?.after??[])].flatMap(item=>item.setting&&!(state.statuses["read.theatre"]==="role"&&item.setting.read.startsWith("/api/operations/proxy/M14/"))?[item.setting.read]:[])])].sort().join("\n"):"";
 useEffect(()=>{
  if(!settingReads)return;
  let live=true;
  for(const url of settingReads.split("\n"))void fetch(url,{credentials:"same-origin",headers:{accept:"application/json"}}).then(r=>r.ok?r.json():null).then((body:{settings?:{key?:unknown;value?:unknown}[]}|null)=>{
   if(!live||!body)return;
   const found:Record<string,string>={};
   if(Array.isArray(body.settings)){for(const e of body.settings)if(typeof e?.key==="string"&&typeof e.value==="string")found[e.key]=e.value;}
   // The laboratory settings answer is a plain object (settingsShown: true or false), not a list of keys.
   // A list says only whether it holds anything: the authorities of this person (my-authorities) hide a page that would refuse them.
   else for(const [key,value] of Object.entries(body)){if(typeof value==="string"||typeof value==="boolean")found[key]=String(value);else if(Array.isArray(value))found[key]=value.length?"SOME":"NONE";}
   setMenuSettings(old=>({...old,...found}));
  }).catch(()=>{/* unreadable: the registered default (shown) applies */});
  return()=>{live=false;};
 },[settingReads]);
 // The drawings say "Online (Local)". It is said only where the hospital's own setting says the server runs on its premises (m01.facility.installationType);
 // a hosted server, or a setting that could not be read, stays plain "Online". The server reads it with the person, so the word is right at once.
 const onPremises=state.person?state.person.onPremises===true:menuSettings["m01.facility.installationType"]==="ON_PREMISES";
 const connectionWord=!online?t.offline:onPremises?t.onlineLocal:t.online;
 // Lines for whoever the hospital picked (DrawnItem.when): asked when the browser is idle after the first paint, once per person; hidden until answered yes.
 const [whenAnswers,setWhenAnswers]=useState<{person:string;answers:Record<string,boolean>}|null>(null);
 const whenNames=state.signedIn&&drawn?conditionsOf(drawn).join("\n"):"",whenPerson=state.signedIn?state.staffId??null:null;
 useEffect(()=>{
  if(!whenNames||!whenPerson)return;
  let live=true;
  const ask=()=>{void readNavConditions(whenNames.split("\n"),whenPerson).then(answers=>{if(live)setWhenAnswers({person:whenPerson,answers});});};
  const idle=typeof window.requestIdleCallback==="function"?window.requestIdleCallback(ask,{timeout:2000}):null,timer=idle===null?window.setTimeout(ask,0):null;
  return()=>{live=false;if(idle!==null)window.cancelIdleCallback(idle);if(timer!==null)window.clearTimeout(timer);};
 },[whenNames,whenPerson]);
 // An answer belongs to the person it was asked for: after another sign-in in the same tab the lines stay hidden until that person is answered.
 const navWhen=whenAnswers&&whenAnswers.person===whenPerson?whenAnswers.answers:null;
 const hiddenBySetting=(item:DrawnItem)=>hiddenByCondition(item,navWhen)||!!item.setting&&(item.setting.showWhen!==undefined?menuSettings[item.setting.key]!==item.setting.showWhen:menuSettings[item.setting.key]===item.setting.hideWhen);
 let drawnCurrent=false;
 // The rule the role menu already uses (a link with its own query or hash beats a page matched by id), for the drawn items that ask
 // for it with "match":"exact": e.g. pharmacy Settings (?view=settings) is not shown as Medication Review, which has the same page.
 const drawnExact=drawn?[...drawn.sections.flatMap(section=>section.items),...(drawn.after??[])].find(item=>(item.match==="exact"||/[?#]/.test(item.href??""))&&!!item.href&&(!item.area||canOpen(item.area))&&usable(item.href,item.href)&&linkActive(item.href))?.en??null:null;
 const drawnItem=(item:DrawnItem):MenuRow[]=>{
  if(hiddenBySetting(item))return [];
  const ids=item.ids??[];
  const direct=item.href&&(!item.area||canOpen(item.area))&&usable(item.href,item.href)?item.href:null;
  const page=ids.map(id=>({id,screen:SCREEN_INDEX.get(id)})).find((x):x is {id:string;screen:MenuScreen}=>!!x.screen&&x.screen.route.startsWith("/workforce/")&&(x.screen.module==="SHARED"||canOpen(x.screen.module))&&usable(x.id,x.screen.route));
  const href=direct??page?.screen.route;
  if(!href)return [];
  const active=!drawnCurrent&&(drawnExact?item.en===drawnExact:!!item.href&&linkActive(item.href)||!!activeScreenId&&ids.includes(activeScreenId));
  if(active)drawnCurrent=true;
  return [{key:item.en,label:item[lang],href,active,icon:DRAWN_ICONS[item.icon]??FileText,count:item.count==="critical",queue:item.count==="pharmacyQueue",gap:item.gap}];
 };
 // An account without a drawn menu (administrators, demonstration accounts): the same menu, made of the areas its permissions open. A few areas list
 // their pages; more list one row an area, and "All my pages" in the account menu lists every page.
 const openPages=workAreas.flatMap(group=>group.modules.flatMap(module=>module.screens)).length;
 const ownSections=():MenuBlock[]=>[...workAreas.flatMap(group=>openPages<=GENERATED_PAGES_MAX
   ?group.modules.map(module=>({key:module.id,label:module[lang],gap:6,items:module.screens.filter(screen=>usable(screen.id,screen.route)).map(screen=>({key:screen.id,label:screen[lang],href:screen.route,active:screen.id===activeScreenId,icon:MODULE_ICONS[module.id]??FileText,count:screen.id===CRITICAL_RESULTS_SCREEN,queue:false}))}))
   :[{key:group.id,label:group[lang],gap:6,items:group.modules.map(module=>({key:module.id,label:module[lang],href:module.screens[0].route,active:module.id===selectedHome||module.screens.some(screen=>screen.id===activeScreenId),icon:MODULE_ICONS[module.id]??AREA_ICONS[group.id]??LayoutGrid,count:module.screens.some(screen=>screen.id===CRITICAL_RESULTS_SCREEN),queue:false}))}]),
  ...(programmes?[{key:"programmes",label:"",gap:6,items:[{key:"programmes",label:t.programmes,href:"/workforce/programmes",active:inProgrammes,icon:HeartHandshake,count:false,queue:false}]}]:[])].filter(section=>section.items.length>0);
 const drawnSections:MenuBlock[]=!state.signedIn?[]:!drawn?ownSections():drawn.sections.map((section,index)=>({key:section.en??"section-"+index,label:section[lang],gap:section.gap??(section.en?6:1),items:section.items.flatMap(drawnItem)})).filter(section=>section.items.length>0);
 // "My department" belongs to the person, not to the job: it closes the menu of whoever heads or assists a department, and nobody else sees it.
 const myDepartment=useMyDepartmentLink(state.signedIn?state.staffId??null:null,lang,linkActive);
 if(myDepartment)drawnSections.push({key:"my-department",label:"",gap:6,items:[{...myDepartment,count:false,queue:false,gap:undefined}]});
 // "For the director" too: whoever stands in today sees it, in any job.
 const standIn=useStandInLink(state.signedIn?state.staffId??null:null,lang,pathname,linkActive);
 if(standIn)drawnSections.push({key:"stand-in",label:"",gap:6,items:[{...standIn,count:false,queue:false,gap:undefined}]});
 // The director and the administrators have a Notifications page of their own in the menu: the bell's "See all notifications" opens that same page.
 const noticesHref=director||isAdministrator(designed)?drawnSections.flatMap(section=>section.items).find(item=>item.key==="Notifications")?.href:undefined;
 // Items drawn below Help, shown by the same rule (hidden when this session may open none of their pages).
 const drawnAfter=drawn?.after?.flatMap(drawnItem)??[];
 // French sessions: the browser tab names the open drawn menu item in French when the page's own title is still English (handover 18 December).
 const drawnActiveLabel=[...drawnSections.flatMap(section=>section.items),...drawnAfter].find(item=>item.active)?.label??null;
 useEffect(()=>{
  if(lang!=="fr"||!drawnActiveLabel)return;
  const timer=window.setTimeout(()=>{if(!document.title.includes(drawnActiveLabel))document.title=drawnActiveLabel+" · Medicuria";},0);
  return()=>window.clearTimeout(timer);
 },[lang,drawnActiveLabel,currentHref]);
 // Count on the menu item of the critical-result acknowledgement page, read only when that page is on this session's menu.
 /** What the bell counts, for the menu line Notifications; the bell reads the inbox, the menu asks nothing itself. */
 const [noticeCount,setNoticeCount]=useState<number|null>(null);
 const criticalGroup=drawnSections.flatMap(section=>section.items).find(item=>item.count)?.key??null;
 const [criticalCount,setCriticalCount]=useState<number|null>(null),criticalImaging=canOpen("M12");
 useEffect(()=>{
  if(!criticalGroup){setCriticalCount(null);return;}
  let live=true;
  // A failed read shows no count (never zero): the results page itself says what failed and offers "Try again".
  // Shared only with a card of the page that asks in the same moment; nothing is kept.
  // The page behind this line holds the critical imaging findings too: those this person may acknowledge are counted with the laboratory's, once for each
  // examination. Without the imaging list the laboratory's own count stands.
  void Promise.all([cachedGetJson(CRITICAL_RESULTS_API,{ttlMs:0,sameMoment:true}),criticalImaging?cachedGetJson(CRITICAL_IMAGING_API,{ttlMs:0,sameMoment:true}).catch(()=>null):null])
   .then(([{status,body:answer},images])=>{const body=(status===200?answer:null) as {notifications?:{status?:string}[]}|null;
    const alerts=(images?.status===200?images.body as {items?:{requestId?:string;canAcknowledge?:boolean}[]}|null:null)?.items,findings=Array.isArray(alerts)?new Set(alerts.filter(a=>a.canAcknowledge===true).map(a=>a.requestId)).size:0;
    if(live)setCriticalCount(Array.isArray(body?.notifications)?body.notifications.filter(n=>n.status==="OPEN"||n.status===""||n.status==null).length+findings:null);})
   .catch(()=>{if(live)setCriticalCount(null);});
  return()=>{live=false;};
 },[criticalGroup,criticalImaging,pathname,activeScope]);
 // Count on the drawn Prescription Queue item: read only when that item is on this session's drawn menu. A failed read shows no count (never zero).
 const queueGroup=drawnSections.flatMap(section=>section.items).find(item=>item.queue)?.key??null;
 const [queueCount,setQueueCount]=useState<number|null>(null);
 useEffect(()=>{
  if(!queueGroup){setQueueCount(null);return;}
  let live=true;
  cachedGetJson(PHARMACY_QUEUE_API,{ttlMs:0,sameMoment:true})
   .then(({status,body:answer})=>{const body:unknown=status===200?answer:null;if(live)setQueueCount(Array.isArray(body)?body.length:null);})
   .catch(()=>{if(live)setQueueCount(null);});
  return()=>{live=false;};
 },[queueGroup,pathname,activeScope]);
 const menuRoutes=[...rolePages.map(page=>page.screen.route),...roleLinks.map(link=>link.href)].join(" ");
 const sidebarRoutes=useMemo(()=>menuRoutes?menuRoutes.split(" "):[],[menuRoutes]);

 // "My work": the person's own home, the same from every page. A drawn menu may name its own address (drawings 18 and 21 carry ?role= to the drawn home).
 const home=drawn?.home.href??(state.identityReady&&roleArea&&Object.hasOwn(roleHomes,roleArea)?roleHomePath(roleArea)+"#app-content":"/workforce");
 // The home of some jobs is a page of its own (HR, emergency, payroll, programmes, the gate, administration): it is home too, but not its other views (?view=).
 const ownHome=state.homePage?new URL(state.homePage,"https://medicuria.invalid"):null;
 const onOwnHome=!!ownHome&&ownHome.pathname===here.pathname&&(sameView(ownHome.search,here.search)||!ownHome.search&&[...here.searchParams.keys()].every(key=>key==="lang"||key==="role"));
 const onHome=currentPath==="/workforce"||!!selectedHome||director&&viewOf(here)==="home";
 // Exactly one line of the menu is the current one: the open page's own line, else "My work" when the home is open. aria-current is set in the sidebar only;
 // the phone bar repeats two of its lines, so it shows the state (data-current) and says it in a description, never as a second current line.
 const homeCurrent=(onHome||onOwnHome||!!drawn?.home.href&&linkActive(drawn.home.href))&&!drawnActiveLabel&&activeScreenId!=="G-S11";
 const barCurrent=(current:boolean)=>current?{"data-current":"","aria-description":lang==="fr"?"Page actuelle":"Current page"}:{};
 const homeLabel=drawn?drawn.home[lang]:t.myWork;
 const HomeIcon=drawn?DRAWN_ICONS[drawn.home.icon]??House:House;
 // Top bar: the hospital and the role's own work area, the same on every page (UI rules 1.3).
 const roleGroup=roleArea?catalog.groups.find(group=>group.modules.some(module=>module.id===roleArea)):undefined;
 const area=roleArea==="management"?t.management:roleArea==="programmes"?t.programmes:roleArea==="M28"?t.analytics:roleGroup?.id==="platform"?t.administration:roleGroup?.[lang]??t.workforce;
 // Global Ctrl+K patient and screen search; available for signed-in workforce and platform sessions.
 const searchHref=state.signedIn&&isNavigableStatus(state.statuses.M01)?SCREEN_INDEX.get("M01-S01")?.route??null:null;
 const searchableScreens=useMemo<SearchableScreen[]>(()=>workAreas.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>({id:s.id,label:s[lang],moduleLabel:m[lang],route:s.route})))),[workAreas,lang]);
 // Every page of the session for "All my pages": the open screens, the health programmes and the role's pages outside the screen catalogue.
 const everyPage:SearchableScreen[]=[...searchableScreens,...(programmes?[{id:"programmes",label:t.programmes,moduleLabel:t.otherPages,route:"/workforce/programmes"}]:[]),...roleLinks.map(link=>({id:link.href,label:link[lang],moduleLabel:t.otherPages,route:link.href}))];
 // Notification entry: live unread count and a preview of the inbox when authorised.
 const notificationsHref=state.signedIn&&isNavigableStatus(state.statuses.M37)?SCREEN_INDEX.get("M37-S01")?.route??null:null;
 useEffect(()=>{
  if(!state.signedIn)return;
  const isEditable=(target:EventTarget|null)=>{
   if(!(target instanceof Element))return false;
   const tagName=target.tagName.toLowerCase();
   return tagName==="input"||tagName==="textarea"||tagName==="select"||Boolean(target.closest("[contenteditable='true']"));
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
  // A page action that finds a patient where the role has no patient-search page asks the shell's own search (event medicuria:open-search).
   const find=()=>setSearchOpen(true);
   window.addEventListener("keydown",key);window.addEventListener("medicuria:open-search",find);
   return()=>{window.removeEventListener("keydown",key);window.removeEventListener("medicuria:open-search",find);};
 },[state.signedIn,router,home,notificationsHref]);
 const preferencesHref=SCREEN_INDEX.get("G-S06")?.route??null;
 const lockHref=SCREEN_INDEX.get(LOCK_SCREEN)?.route??null;
 // The signed-in person's own staff record: name, department and position. The server read it with the session (state.person), so the bar is right in the
 // first picture and nothing in it is replaced. Only when the server had no answer in time is it read here (GET /api/hr/proxy/me/profile, the read of
 // "My profile"). Without a linked staff record the bar keeps the account's name, which for job sign-ins is only the job ("Doctor"), and the work area.
 const [ownRecord,setMe]=useState<{name:string|null;title:string|null;department:string|null;departmentFr?:string}|null>(null);
 const personRead=!!state.person,me=state.person??ownRecord;
 useEffect(()=>{
  if(personRead||!state.signedIn){setMe(null);return;}
  const control=new AbortController();
  fetch("/api/hr/proxy/me/profile",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:control.signal})
   .then(res=>res.ok?res.json():null)
   .then((body:{linked?:boolean;employment?:{givenName?:unknown;familyName?:unknown;positionTitle?:unknown;departmentName?:unknown;departmentNameFr?:unknown}}|null)=>{
    if(control.signal.aborted)return;
    const record=body?.linked?body.employment:undefined;
    const text=(value:unknown)=>typeof value==="string"&&value.trim()?value.trim():null;
    const name=record?[text(record.givenName),text(record.familyName)].filter(Boolean).join(" "):"";
    setMe(record?{name:name||null,title:text(record.positionTitle),department:text(record.departmentName),departmentFr:text(record.departmentNameFr)??undefined}:null);
   })
   .catch(()=>{if(!control.signal.aborted)setMe(null);});
  return()=>control.abort();
 },[personRead,state.signedIn,activeScope]);
 // Top bar: the hospital over the person's department (else the work area); the person's name over the job title of this sign-in's menu
 // (else their position), once, when the name already is the title.
 // A drawing that names the line under the hospital (cashier, billing officer, finance manager) shows its words; the hospital and seal stay the profile's.
 const place=drawn?.place?.[lang]??(lang==="fr"&&me?.departmentFr||departmentName(me?.department??null,lang))??area;
 // drawnBar: the search and scan box of a drawing (pharmacy, laboratory). ownBar: the pharmacy drawing's own bar, the only one that really differs.
 const drawnBar=drawn?.bar??null,ownBar=drawnBar?.sideLogo?drawnBar:null;
 // The drawn words promise a patient search: a job whose service refuses it gets words for what the box does look in (its own lists, or pages).
 const searchBy=patientSearchBy(state.statuses,roleArea),records=state.signedIn?recordsOf(designed,state.statuses):null;
 const ownWords=searchBy==="registry"?null:records&&!searchBy?RECORD_WORDS[records].search[lang]:OWN_SEARCH_WORDS[searchBy??"none"][lang];
 const searchHint=ownWords??drawn?.searchText?.[lang]??t.searchDrawn,barHint=ownWords??drawnBar?.search[lang]??searchHint;
 // Reception types in the bar itself: Enter opens Patients filtered by the words. Ctrl + K keeps the quick search over patients and screens.
 const findPatients=(words:string)=>{
  const to=searchAddress("/workforce?desk=patients",words);
  setCurrentHref(to);setOpen(false);router.push(to);
 };
 const personName=me?.name??staffTitle(state.account??state.user,lang);
 const menuTitle=effectiveRoleKey?ROLE_MENUS[effectiveRoleKey]?.name??null:null;
 const jobTitle=menuTitle?(lang==="fr"?frenchRoleTitle(menuTitle)??JOB_TITLES.find(card=>card.menu===effectiveRoleKey&&card.en===menuTitle)?.fr??staffTitle(menuTitle,"fr"):menuTitle):null;
 const titleLine=jobTitle&&jobTitle!==personName?jobTitle:me?.title&&me.title!==personName?translatedJobTitle(me.title,lang):null;
 const receptionist=useMemo(()=>reception?{name:personName,job:titleLine}:null,[reception,personName,titleLine]);
 const helpHref=SCREEN_INDEX.get("G-S11")?.route??null;
 // What the open workbenches hold is cleared before the session ends, by sign-out and by the lock screen alike.
 const forgetSession=()=>{forgetSearchWords();forgetNavConditions();try{sessionStorage.removeItem(SCOPE_STORE);window.dispatchEvent(new CustomEvent("medicuria:session-reset"));}catch{/* storage unavailable */}};
 // Screen lock (doctor and nurse drawings): the lock button and the idle timer cover the screen and keep the sign-in; the person's own
 // PIN unlocks it (checked by the staff sign-in service). Where that is not configured, the button falls back to the session-lock screen.
 const [locked,setLocked]=useState(false);
 const [lockSettings,setLockSettings]=useState<{unlockTries:number;idleMinutes:number}|null>(null);
 const [lockName,setLockName]=useState<string|null>(null);
 // True while the lock is being asked for: the cover is already up but the marker is not there yet.
 const lockingRef=useRef(false);
 // Nothing of the shell stays open under the lock, or opens again after it.
 useEffect(()=>{if(!locked)return;setSearchOpen(false);setPagesOpen(false);setShortcutsOpen(false);setProfileOpen(false);setOpen(false);},[locked]);
 // Every open tab follows the lock: on arrival, on return to the tab (also with the back button) and when another tab says so.
 const lockedRef=useRef(false);
 lockedRef.current=locked;
 // After signing in again in another tab this page goes on under the new sign-in: its tag is taken over, so use of either tab counts for both.
 const [newTag,setNewTag]=useState<{from:string|null;tag:string}|null>(null);
 const signInTag=newTag&&newTag.from===(state.sessionTag??null)?newTag.tag:state.sessionTag??null;
 const takeTag=useCallback((tag:string)=>setNewTag({from:state.sessionTag??null,tag}),[state.sessionTag]);
 // The held sign-in is over: the cover stays and offers a new sign-in, so what was typed is still there for the same person.
 const [lockEnded,setLockEnded]=useState(false);
 // The time at which the screen locks, while the warning is shown.
 const [locksAt,setLocksAt]=useState<number|null>(null);
 // Open again as it was left. The page is not read again from the server: that could draw it anew and lose what was typed. Its lists read by themselves.
 const uncover=useCallback(()=>{
  setLocked(false);setLockEnded(false);
  try{sessionStorage.removeItem(LOCK_NAME_STORE);}catch{/* storage unavailable */}
  // The right PIN is a use of the screen: without this the next page would find the old time and lock again.
  try{localStorage.setItem(LAST_USED_STORE,lastUsedEntry(signInTag,Date.now()));}catch{/* storage unavailable */}
  if(state.signedIn)window.dispatchEvent(new Event(READS_BACK));else router.refresh();
 },[state.signedIn,router,signInTag]);
 const staffId=state.staffId??null;
 const tabs=useRef<Tabs|null>(null);
 const tellTabs=(type:"locked"|"unlocked"|"signedOut")=>tabs.current?.tell({type,tag:signInTag});
 useEffect(()=>{
  let live=true,asking=false;
  /** Follows a lock, an unlock or a sign-out made in another tab of the same browser. The cover is lifted only when the server names the same person; for
   * anybody else the page is loaded afresh, so nobody sees the work of the person before. */
  const follow=(message?:{type?:string;tag?:string|null}|null)=>{
   const next=lockChange({marked:lockMarkerPresent(document.cookie),locked:lockedRef.current,message:message??null,tag:signInTag});
   if(next==="lock"){setLocked(true);try{setLockName(sessionStorage.getItem(LOCK_NAME_STORE));}catch{/* storage unavailable */}}
   else if(next==="open")uncover();
   else if(next==="reload"){
    if(lockingRef.current||asking)return;
    if(message?.type==="signedOut"){setLocked(true);forgetSession();window.setTimeout(()=>leaveForGood(()=>window.location.reload()),50);return;}
    // The lock is gone without an unlock here: the sign-in ended, or somebody signed in. Only the server says who; the cover stays until then.
    asking=true;
    void oneAtATime(askSession).then(answer=>{
     if(!live||!lockedRef.current||lockingRef.current||lockMarkerPresent(document.cookie))return;
     const after=coverAfter(answer,staffId);
     if(after==="open"){if(answer?.tag)takeTag(answer.tag);uncover();}else if(after==="reload"){newPerson();window.setTimeout(()=>leaveForGood(()=>window.location.reload()),50);}else if(after==="ended")setLockEnded(true);
    }).finally(()=>{asking=false;});
   }
  };
  follow();
  const seen=()=>{if(document.visibilityState==="visible"&&!lockingRef.current)follow();};
  const line=joinTabs(follow);
  tabs.current=line;
  document.addEventListener("visibilitychange",seen);window.addEventListener("pageshow",seen);window.addEventListener("focus",seen);
  return()=>{live=false;tabs.current=null;line.leave();document.removeEventListener("visibilitychange",seen);window.removeEventListener("pageshow",seen);window.removeEventListener("focus",seen);};
 },[signInTag,staffId,uncover,takeTag]);
 const lockable=state.signedIn||locked;
 useEffect(()=>{
  if(!lockable)return;
  let live=true,again=0;
  // Asked again every minute: one lost answer must not leave the page without its lock, and a page open all shift follows a change of the setting.
  const retry=()=>{if(live)again=window.setTimeout(()=>{if(document.visibilityState==="visible")read();else retry();},60_000);};
  const read=()=>void fetch(SCREEN_LOCK_ROUTE,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(res=>res.ok?res.json():null)
   .then((body:{unlockTries?:number;idleMinutes?:number}|null)=>{if(!live)return;if(body&&Number.isInteger(body.unlockTries)&&Number.isInteger(body.idleMinutes)){const next={unlockTries:body.unlockTries!,idleMinutes:body.idleMinutes!};setLockSettings(old=>old&&old.unlockTries===next.unlockTries&&old.idleMinutes===next.idleMinutes?old:next);}})
   .catch(()=>{/* asked again below */}).finally(retry);
  read();
  return()=>{live=false;window.clearTimeout(again);};
 },[lockable,activeScope]);
 /** Locks the screen, by the button or after the idle time. The page is covered before the server answers. If the server cannot hold the lock, the
  * sign-in is ended instead: the screen is never left open. */
 const lockScreen=async()=>{
  setProfileOpen(false);
  if(lockedRef.current||lockingRef.current)return;
  try{sessionStorage.setItem(LOCK_NAME_STORE,personName);}catch{/* storage unavailable */}
  lockingRef.current=true;
  // The cover goes up at once, before the server answers; without an answer the sign-in ends below.
  if(lockSettings){setLockName(personName);setLockEnded(false);setLocked(true);}
  for(let tries=0;tries<(lockSettings?3:1);tries++)try{
   // Under the cover a short network fault is tried again before the sign-in is given up: leaving the page would lose what was typed.
   if(tries)await new Promise(resolve=>window.setTimeout(resolve,2000));
   const res=await oneAtATime(()=>fetch(SCREEN_LOCK_ROUTE,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({action:"lock"})}));
   if(res.ok){setLockName(personName);setLocked(true);lockingRef.current=false;tellTabs("locked");return;}
   // The sign-in had already ended: there is no session left to hold, the cover stays over the page.
   if(lockSettings&&(res.status===401||!csrfHeader()["x-synq-ops-csrf"])){lockingRef.current=false;setLockEnded(true);return;}
  }catch{/* falls back below */}
  // No PIN screen lock here: the session-lock screen ends the sign-in instead, so the screen is never left open.
  forgetSession();
  if(lockHref)window.location.href=lockHref;
 };
 const lockRef=useRef(lockScreen);
 lockRef.current=lockScreen;
 // total-doctor-pages: the drawn doctor profile's own "Lock screen" and "Sign out" buttons ask the shell, which owns both actions.
 const signOutRef=useRef<()=>Promise<void>>(async()=>{});
 useEffect(()=>{const lock=()=>void lockRef.current(),out=()=>void signOutRef.current();
  window.addEventListener("medicuria:lock-request",lock);window.addEventListener("medicuria:sign-out-request",out);
  return()=>{window.removeEventListener("medicuria:lock-request",lock);window.removeEventListener("medicuria:sign-out-request",out);};},[]);
 // Idle lock after the hospital's minutes without use; only while signed in, unlocked and with the PIN lock available.
 const idleMs=state.signedIn&&!locked&&lockSettings?idleDelay(lockSettings.idleMinutes):null;
 useEffect(()=>{
  setLocksAt(null);
  if(!idleMs)return;
  const warning=warningLength(idleMs);
  // The clock belongs to this sign-in and starts when the page opens; use in another tab of the same sign-in counts too.
  let last=Date.now(),kept=0,timer=0;
  /** Milliseconds left before the idle lock, counting use in the other tabs of the same sign-in. */
  const left=()=>{let stored:string|null=null;try{stored=localStorage.getItem(LAST_USED_STORE);}catch{/* storage unavailable */}return idleLeft(Date.now(),idleMs,last,stored,signInTag);};
  const check=()=>{window.clearTimeout(timer);const wait=left();if(wait<=0){setLocksAt(null);void lockRef.current();return;}
   // In the last minute the person is warned; it is looked at every second because use in another tab counts too.
   const warn=wait<=warning,at=Date.now()+wait;
   setLocksAt(old=>!warn?null:old!==null&&Math.abs(old-at)<500?old:at);
   timer=window.setTimeout(check,warn?Math.min(1000,wait):wait-warning);};
  const used=()=>{
   // The computer slept or the timer was held back: what is overdue locks now, the touch does not renew it.
   if(left()<=0){check();return;}
   last=Date.now();setLocksAt(null);
   if(last-kept>1000){kept=last;try{localStorage.setItem(LAST_USED_STORE,lastUsedEntry(signInTag,last));}catch{/* storage unavailable */}}
  };
  const back=()=>{if(document.visibilityState==="visible")check();};
  let before:string|null=null;try{before=localStorage.getItem(LAST_USED_STORE);}catch{/* storage unavailable */}
  // Opened again after the idle time with every page closed: only the person's own PIN goes on.
  if(leftUnused(Date.now(),idleMs,before,signInTag))void lockRef.current();else{used();check();}
  for(const name of ACTIVITY_EVENTS)window.addEventListener(name,used,{passive:true,capture:true});
  document.addEventListener("visibilitychange",back);
  return()=>{window.clearTimeout(timer);document.removeEventListener("visibilitychange",back);for(const name of ACTIVITY_EVENTS)window.removeEventListener(name,used,{capture:true});};
 },[idleMs,signInTag]);
 useEffect(()=>watchTyping(),[]);
 useEffect(()=>answerTabs(signInTag),[signInTag]);
 // Signing out empties every open tab of this sign-in, so words that may not be saved are asked about first, here or in another tab.
 const [signOutAsk,setSignOutAsk]=useState<"here"|"tabs"|null>(null);
 const signOut=async(sure=false)=>{
  setSignOutError(false);
  if(!sure){
   const where=hasUnsavedText()?"here":await otherTabsUnsaved(signInTag)?"tabs":null;
   if(where){setSignOutAsk(where);return;}
  }
  setSignOutAsk(null);
  try{
   const res=await oneAtATime(()=>fetch("/api/operations/auth/logout",{method:"POST",headers:csrfHeader(),credentials:"same-origin",cache:"no-store"}));
   // Only now is anything forgotten: after a sign-out that failed the person goes on with their text.
   if(res.ok){forgetSession();tellTabs("signedOut");leaveForGood(()=>{window.location.href="/";});return;}
  }catch{/* reported below */}
  setSignOutError(true);
 };
 signOutRef.current=signOut;
 // Workforce / Platform switch: in the account menu.
 // PG-17: "Platform" is offered only to a person for whom its page holds something; the other administration areas are in the menu and in "All my pages".
 const platformLink=shell==="platform"||PLATFORM_HOME_AREAS.some(id=>canOpen(id));
 const spaces=<nav className={styles.spaces} aria-label={t.spaces}>
  <Link href={home} onClick={event=>navigateIntent(event,home)} aria-current={shell==="workforce"?"page":undefined}><Users size={20} aria-hidden="true"/>{t.workforce}</Link>
  {platformLink&&<Link href="/platform" onClick={event=>navigateIntent(event,"/platform")} aria-current={shell==="platform"?"page":undefined}><Settings size={20} aria-hidden="true"/>{t.platform}</Link>}
 </nav>;
 // Pages the menu does not list stay reachable: "All my pages" in the account menu lists every page of the session, and Ctrl + K finds them.
 // A drawn menu marked total (the doctor's) or allAreas false is the whole UI of its role: no such entry, unless the person also holds another job.
 const canListAreas=(!drawn?.total&&drawn?.allAreas!==false||state.severalJobs===true)&&(workAreas.length>0||programmes);
 // CSS-05: the connection state is told by its word and by the icon's shape (Wifi or WifiOff), never by colour alone.
 const connectionIcon=online?<Wifi size={20} aria-hidden="true"/>:<WifiOff size={20} aria-hidden="true"/>;
 // The connection chip opens the offline work status (queued changes, conflicts) wherever the session may use it.
 const offlineHref=state.signedIn&&isNavigableStatus(state.statuses.M38)?SCREEN_INDEX.get("M38-S01")?.route??null:null;
 return <div className={styles.shell} lang={lang} data-screen-locked={locked||undefined} data-drawn-bar={ownBar?"":undefined} data-drawn-role={drawn?.role} data-drawn-set={drawn?drawn.set:state.signedIn?"b":undefined} data-phone-bar={phoneTop?"top":undefined} data-side={drawn?.role==="laboratory"&&iconsOnly?"icons":undefined} data-page-size={drawn?.role==="laboratory"?"large":size} style={{"--nav-top":headerHeight+"px"} as CSSProperties}>
  {locked&&<ScreenLock lang={lang} personName={state.signedIn?personName:lockName} personJob={state.signedIn?titleLine:null} idleMinutes={lockSettings?.idleMinutes??null} hospital={{name:hospital,city:facility.city,address:facility.address,phone:facility.phone,sealMediaType:facility.sealMediaType,sealBase64:facility.sealBase64}}
   sessionEnded={lockEnded} onUnlocked={()=>{uncover();tellTabs("unlocked");}}
   onSignedOut={()=>{forgetSession();tellTabs("signedOut");try{sessionStorage.removeItem(LOCK_NAME_STORE);}catch{/* storage unavailable */}leaveForGood(()=>{window.location.href="/";});}}/>}
  {state.signedIn&&!locked&&<OffModuleLinks lang={lang} statuses={state.statuses}/>}
  {signOutAsk&&!locked&&<SignOutQuestion lang={lang} where={signOutAsk} onStay={()=>setSignOutAsk(null)} onSignOut={()=>void signOut(true)}/>}
  {locksAt!==null&&!locked&&<IdleWarning lang={lang} locksAt={locksAt}/>}
  <a className={styles.skip} href="#app-content">{t.skip}</a>
  <header ref={headerRef} data-shell-header className={styles.top}>
   {state.signedIn&&<button ref={menuButton} type="button" className={styles.menu} aria-expanded={open} aria-controls="app-sidebar" onClick={()=>setOpen(v=>!v)}>{open?<X size={20} aria-hidden="true"/>:<Menu size={20} aria-hidden="true"/>}{open?t.closeMenu:t.menu}</button>}
   {/* Drawings: the Medicuria logo (one picture for every account), a divider, then the hospital seal with the hospital over the department. */}
   <Link className={ownBar?styles.brand+" "+styles.brandPhone:styles.brand} href={home} onClick={event=>navigateIntent(event,home)} aria-label="Medicuria">{/* eslint-disable-next-line @next/next/no-img-element -- a data image, nothing to optimise */}<img className={styles.drawnLogo} src={DRAWN_LOGO} alt="" width={204} height={45}/></Link>
   {state.signedIn&&!ownBar&&<span className={styles.barRule} aria-hidden="true" data-bar-rule/>}
   {state.signedIn&&!ownBar&&<p className={styles.place} title={hospital??undefined} data-shell-place>{hospital?<Seal hospitalName={facility.hospitalName} city={facility.city} sealMediaType={facility.sealMediaType} sealBase64={facility.sealBase64} size={48} id="bar-seal" className={styles.placeSeal}/>:<Building2 size={37} aria-hidden="true"/>}<span>{hospital?<><strong>{hospital}</strong><span data-shell-department>{place}</span></>:<strong data-shell-department>{place}</strong>}</span></p>}
   {/* The pharmacy drawing's search: one wide box with the search words and a barcode button. No scanner is connected yet, so the button says why. */}
   {state.signedIn&&drawnBar&&<div className={styles.barSearch} data-drawn-search><button type="button" className={styles.barSearchOpen} onClick={()=>setSearchOpen(true)} data-shell-search title={barHint} aria-label={barHint} aria-haspopup="dialog"><Search size={24} aria-hidden="true"/><span>{barHint}</span></button>{drawnBar.scan&&drawnBar.scanEvent&&<button type="button" className={styles.barScan} aria-label={drawnBar.scan[lang]} title={drawnBar.scan[lang]} aria-haspopup="dialog" data-shell-scan onClick={()=>window.dispatchEvent(new Event(SHELL_SCAN_EVENT))}><QrCode size={24} aria-hidden="true"/></button>}{drawnBar.scan&&!drawnBar.scanEvent&&<button type="button" className={styles.barScan} aria-disabled="true" aria-label={drawnBar.scan[lang]+". "+t.scanSoon} title={t.scanSoon} data-shell-scan onClick={event=>event.preventDefault()}><Barcode size={30} aria-hidden="true"/></button>}</div>}
   {state.signedIn&&reception&&searchHref&&<form className={styles.search} role="search" onSubmit={event=>{event.preventDefault();findPatients(event.currentTarget.querySelector("input")?.value??"");}} data-shell-search><Search size={22} aria-hidden="true"/><input type="search" className={styles.searchType} placeholder={searchHint} aria-label={searchHint} autoComplete="off" enterKeyHint="search"/><kbd className={styles.keyHint}>Ctrl + K</kbd><kbd className={styles.enterHint}>{t.pressEnter}</kbd></form>}
   {state.signedIn&&!drawnBar&&!(reception&&searchHref)&&<button type="button" className={styles.search} onClick={()=>setSearchOpen(true)} data-shell-search title={searchHint} aria-label={searchHint} aria-haspopup="dialog"><Search size={22} aria-hidden="true"/><span>{searchHint}</span><kbd>Ctrl + K</kbd></button>}
   {state.signedIn&&!ownBar&&(offlineHref
    ?<Link className={styles.online} data-online={online} href={offlineHref} onClick={event=>navigateIntent(event,offlineHref)} title={t.offlineWork}><span aria-hidden="true"/><span role="status"><span className={styles.onlineWord}>{t.server}{connectionWord}</span></span><span className="visually-hidden">. {t.offlineWork}</span></Link>
    :<p className={styles.online} data-online={online} role="status"><span aria-hidden="true"/><span className={styles.onlineWord}>{t.server}{connectionWord}</span></p>)}
   {/* A generic top-bar action slot: a page portals its drawn top-bar action here (6-laboratory.html: "Scan barcode"). */}
   {state.signedIn&&<div id="shell-topbar-actions" className={styles.topActions} data-shell-topbar-actions/>}
   <div className={state.signedIn?styles.controls+" "+styles.tools:styles.controls}>
    {/* The pharmacist's own bar has the same language menu (KB-02): the switch is in one place for every job. */}
    <details ref={langRef} className={styles.langMenu} data-bar-lang={state.signedIn||undefined} open={langOpen} onToggle={event=>setLangOpen(event.currentTarget.open)}>
     <summary aria-label={t.lang}>{lang.toUpperCase()}<ChevronDown size={16} aria-hidden="true"/></summary>
     <div role="group" aria-label={t.lang} className={styles.lang}>
      <button type="button" lang="en" aria-pressed={lang==="en"} onClick={()=>{change("en");setLangOpen(false);}}>{t.english}</button>
      <button type="button" lang="fr" aria-pressed={lang==="fr"} onClick={()=>{change("fr");setLangOpen(false);}}>{t.french}</button>
     </div>
    </details>
    {state.signedIn&&<button type="button" className={styles.barIcon} onClick={()=>void lockScreen()} aria-label={t.lock} title={t.lock} data-shell-lock data-lock-fallback={lockHref??undefined}><Lock size={24} aria-hidden="true"/></button>}
    {notificationsHref&&<NotificationBell key={activeScope} href={notificationsHref} allHref={noticesHref} lang={lang} scopeKey={activeScope} onNavigate={href=>setCurrentHref(href)} reception={reception} canRead={state.statuses["read.inbox"]!=="role"} onCount={setNoticeCount}/>}
    {state.signedIn&&notificationsHref&&!ownBar&&<span className={styles.barRule+" "+styles.afterBell} aria-hidden="true" data-bar-rule/>}
    {/* The pharmacy drawing's hospital button: the hospital of the profile. Only one hospital is set up for an account, so it changes nothing and says so. */}
    {state.signedIn&&drawnBar?.hospitalPicker&&hospital&&<button type="button" className={styles.hospitalPick} aria-disabled="true" aria-label={t.hospitalWord+": "+hospital+". "+t.oneHospital} title={t.oneHospital} data-shell-hospital onClick={event=>event.preventDefault()}><Hospital size={28} aria-hidden="true"/><span>{hospital}</span><ChevronDown size={16} aria-hidden="true"/></button>}
    {state.signedIn
     ?<details ref={profileRef} className={styles.profile} data-shell-profile open={profileOpen} onToggle={event=>setProfileOpen(event.currentTarget.open)}>
       <summary><span className={styles.avatar} aria-hidden="true"><User size={27}/></span><span className="visually-hidden">{t.account}: </span><span className={styles.profileText}><span className={styles.profileName}>{personName}</span>{titleLine&&<span className={styles.profileTitle} data-shell-job-title>{titleLine}</span>}</span><ChevronDown size={21} aria-hidden="true"/></summary>
       <div className={styles.profileMenu}>
        <p className={styles.profileWho}><span>{t.user} <strong>{personName}</strong></span>{titleLine?<span>{titleLine}</span>:null}{hospital?<span>{hospital}</span>:null}</p>
        <ul>
         <li><Link href="/workforce/my-profile" onClick={event=>navigateIntent(event,"/workforce/my-profile")}><CircleUserRound size={20} aria-hidden="true"/>{t.myProfile}</Link></li>
         {/* Anybody can be given an action, a question or an incident by management: this is where they find and close it. */}
         <li><Link prefetch={false} href="/workforce/given-to-me" onClick={event=>navigateIntent(event,"/workforce/given-to-me")} data-shell-given-to-me><Inbox size={20} aria-hidden="true"/>{lang==="fr"?"Confié à moi":"Given to me"}</Link></li>
         <li><Link prefetch={false} href="/workforce/print-lists" onClick={event=>navigateIntent(event,"/workforce/print-lists")} data-shell-print-lists><Printer size={20} aria-hidden="true"/>{lang==="fr"?"Listes à imprimer":"Print lists"}</Link></li>
         {state.statuses["M34.activity"]==="available"&&<li><Link prefetch={false} href="/workforce/activity-log" onClick={event=>navigateIntent(event,"/workforce/activity-log")} data-shell-activity-log><History size={20} aria-hidden="true"/>{lang==="fr"?"Journal d’activité":"Activity log"}</Link></li>}
         {preferencesHref&&<li><Link href={preferencesHref} onClick={event=>navigateIntent(event,preferencesHref)}><Settings size={20} aria-hidden="true"/>{t.preferences}</Link></li>}
         {/* The director's menu has its own Help page; the support page is another one, so it is named for what it is. */}
         {helpHref&&director&&<li><Link href={helpHref} onClick={event=>navigateIntent(event,helpHref)}><CircleHelp size={20} aria-hidden="true"/>{lang==="fr"?"Assistance":"Support"}</Link></li>}
         {helpHref&&!director&&<li><Link href={helpHref} onClick={event=>navigateIntent(event,helpHref)}><CircleHelp size={20} aria-hidden="true"/>{t.help}</Link></li>}
         {canListAreas&&<li><button type="button" className={styles.profileMenuAction} aria-haspopup="dialog" data-shell-all-areas onClick={()=>{setProfileOpen(false);setPagesOpen(true);}}><LayoutGrid size={20} aria-hidden="true"/>{t.allAreas}</button></li>}
         <li><button type="button" className={styles.profileMenuAction} onClick={()=>{setProfileOpen(false);setShortcutsOpen(true);}}><Keyboard size={20} aria-hidden="true"/>{t.shortcuts}</button></li>
         {DARK_THEME_PREVIEW&&<li><button type="button" className={styles.profileMenuAction} onClick={toggleThemePreview}>{themePreview==="dark"?<Sun size={20} aria-hidden="true"/>:<Moon size={20} aria-hidden="true"/>}{themePreview==="dark"?t.themeDarkOn:t.themeLightOn}</button></li>}
         {ownBar&&offlineHref&&<li><Link href={offlineHref} onClick={event=>navigateIntent(event,offlineHref)} data-shell-offline-menu>{connectionIcon}{t.offlineWork}</Link></li>}
         {state.reviewer&&<li><a href={"/login?switch=1&lang="+lang+"#choose-job"} data-shell-switch-account><ArrowLeftRight size={20} aria-hidden="true"/>{lang==="fr"?"Changer de compte":"Switch account"}</a></li>}
         <li><button type="button" className={styles.profileMenuAction} data-shell-signout-menu onClick={()=>{setProfileOpen(false);void signOut();}}><LogOut size={20} aria-hidden="true"/>{t.signOut}</button></li>
        </ul>
        {/* Phones: below 768 px the connection state is said here in words; below 480 px the lock moves here, below 360 px language too. */}
        {/* The pharmacy drawing has no server state in its bar: it is said here at every width, with the language and the lock (data-drawn-bar). */}
        <p className={styles.menuConnection} data-online={online} role={ownBar?"status":undefined}>{connectionIcon}{ownBar?<span>{t.server}{connectionWord}</span>:<span>{t.connection}: {online?t.online:t.offline}</span>}</p>
        <div className={styles.menuOnlySmall}>
         <div role="group" aria-label={t.lang} className={styles.lang} data-menu-lang>
          <button type="button" aria-pressed={lang==="en"} aria-label={t.toEn} onClick={()=>change("en")}>EN</button>
          <button type="button" aria-pressed={lang==="fr"} aria-label={t.toFr} onClick={()=>change("fr")}>FR</button>
         </div>
         <button type="button" className={styles.profileMenuAction} onClick={()=>void lockScreen()} data-shell-lock-menu><Lock size={20} aria-hidden="true"/>{t.lock}</button>
        </div>
        {spaces}
       </div>
      </details>
     :<a className={styles.signin} href="/login"><LogIn size={20} aria-hidden="true"/>{t.signIn}</a>}
   </div>
   {signOutError&&<p role="alert" className={styles.signoutError}>{t.signOutFailed}</p>}
   {lockable&&<SessionKeeper lang={lang} person={state.staffId??null} tag={signInTag} idleMs={idleMs} locked={locked} onTag={takeTag}/>}
  </header>
  <div className={styles.body}>
   {open&&<div className={styles.backdrop} onClick={()=>{setOpen(false);focusMenu();}} aria-hidden="true"/>}
   <aside id="app-sidebar" data-shell-sidebar className={styles.sidebar} data-open={open||undefined} aria-label={t.sidebar}>
    {/* The pharmacy drawing: the same logo, white, at the top of its full-height sidebar. */}
    {ownBar&&<div className={styles.sideBrand} aria-hidden="true" data-drawn-logo="">{/* eslint-disable-next-line @next/next/no-img-element -- a data image, nothing to optimise */}<img src={DRAWN_LOGO} alt="" width={200} height={44}/></div>}
    {/* A menu of 30 pages prefetched itself on every page: about 25 requests in front of the page's own reads. A page is now fetched ahead only when
       the pointer or the keyboard reaches its line. */}
    {state.signedIn&&<nav aria-label={t.nav} onPointerOver={fetchAhead} onFocus={fetchAhead}>
     {drawn?.role==="laboratory"&&<button type="button" className={styles.miniToggle} aria-expanded={!iconsOnly} aria-label={iconsOnly?t.showWords:t.iconsOnly} title={iconsOnly?t.showWords:t.iconsOnly} data-shell-mini onClick={()=>setIconsOnly(v=>!v)}><Menu size={25} aria-hidden="true"/></button>}
     <Link ref={firstLink} className={styles.homeLink} href={home} onClick={event=>navigateIntent(event,home)} title={homeLabel} aria-current={homeCurrent?"page":undefined}><HomeIcon size={20} aria-hidden="true"/><span>{homeLabel}</span></Link>
     {/* The menu of this person: the drawn sections, items and order of their job, or the areas their permissions open. */}
     {drawnSections.length>0&&<div data-role-menu={effectiveRoleKey??"own"} data-drawn-menu>{drawnSections.map(section=><div key={section.key} data-menu-section={section.key} style={gapStyle("--section-gap",section.gap)}>{section.label&&<p className={styles.sideLabel}>{section.label}</p>}
      <ul>{section.items.map(item=>{const notices=item.key==="Notifications";const count=notices?noticeCount??0:item.count&&criticalCount?criticalCount:item.queue&&queueCount?queueCount:0;const shown=notices&&count>9?"9+":item.queue&&count>=PHARMACY_QUEUE_CAP?PHARMACY_QUEUE_CAP+"+":String(count);return <li key={item.key} style={gapStyle("--item-gap",item.gap)}><Link prefetch={false} href={item.href} onClick={event=>navigateIntent(event,item.href)} title={item.label} aria-current={item.active?"page":undefined}><item.icon size={20} aria-hidden="true"/><span data-text={item.label}>{item.label}{count>0&&<span className="visually-hidden">, {shown} {notices?t.noticesWaiting:item.queue?t.queueWaiting:t.criticalWaiting}</span>}</span>{count>0&&<b className={item.queue?styles.navBadge+" "+styles.navBadgePill:styles.navBadge} aria-hidden="true" data-nav-count>{shown}</b>}</Link></li>;})}</ul></div>)}</div>}
     {drawnSections.length===0&&<p className={styles.navEmpty}>{t.noAreas}</p>}
     {helpHref&&(!drawn||drawn.help)&&<div className={styles.sideFoot} data-drawn-foot style={gapStyle("--item-gap",drawn?.helpGap)}><Link href={helpHref} onClick={event=>navigateIntent(event,helpHref)} title={t.help} aria-current={activeScreenId==="G-S11"?"page":undefined} data-shell-help><CircleHelp size={20} aria-hidden="true"/><span>{t.help}</span></Link></div>}
     {drawn&&drawnAfter.length>0&&<div data-menu-section="after" data-drawn-after><ul>{drawnAfter.map(item=><li key={item.key} style={gapStyle("--item-gap",item.gap)}><Link prefetch={false} href={item.href} onClick={event=>navigateIntent(event,item.href)} title={item.label} aria-current={item.active?"page":undefined}><item.icon size={20} aria-hidden="true"/><span>{item.label}</span></Link></li>)}</ul></div>}
    </nav>}
    {/* Drawings 1 to 4 on a phone: the drawn navy bar holds only Menu, the logo and the bell, so everything else of the top bar is here, in the opened menu. */}
    {state.signedIn&&phoneTop&&<div className={styles.phoneTools} data-phone-tools>
     <p className={styles.phoneWho}><User size={20} aria-hidden="true"/><span><strong>{personName}</strong>{titleLine&&<small>{titleLine}</small>}</span></p>
     <button type="button" onClick={()=>{setOpen(false);setSearchOpen(true);}} aria-haspopup="dialog"><Search size={20} aria-hidden="true"/>{searchHint}</button>
     <Link href="/workforce/my-profile" onClick={event=>navigateIntent(event,"/workforce/my-profile")}><CircleUserRound size={20} aria-hidden="true"/><span>{t.myProfile}</span></Link>
     {preferencesHref&&<Link href={preferencesHref} onClick={event=>navigateIntent(event,preferencesHref)}><Settings size={20} aria-hidden="true"/><span>{t.preferences}</span></Link>}
     <button type="button" onClick={()=>{setOpen(false);setShortcutsOpen(true);}}><Keyboard size={20} aria-hidden="true"/>{t.shortcuts}</button>
     <div role="group" aria-label={t.lang} className={styles.phoneLang}>
      <button type="button" lang="en" aria-pressed={lang==="en"} onClick={()=>change("en")}>{t.english}</button>
      <button type="button" lang="fr" aria-pressed={lang==="fr"} onClick={()=>change("fr")}>{t.french}</button>
     </div>
     {offlineHref?<Link href={offlineHref} onClick={event=>navigateIntent(event,offlineHref)}>{connectionIcon}<span>{t.server}{connectionWord}</span></Link>:<p>{connectionIcon}<span>{t.server}{connectionWord}</span></p>}
     <button type="button" onClick={()=>{setOpen(false);void lockScreen();}}><Lock size={20} aria-hidden="true"/>{t.lock}</button>
     <button type="button" onClick={()=>{setOpen(false);void signOut();}}><LogOut size={20} aria-hidden="true"/>{t.signOut}</button>
    </div>}
   </aside>
   {/* The drawings' phone menu bar (#mbar, 900px and under): My work, the menu's first page, and Menu, which opens the sidebar.
       Drawings 1 to 4 have their phone bar at the top instead (app-shell.module.css, data-phone-bar). */}
   {state.signedIn&&!phoneTop&&<nav className={styles.mbar} aria-label={lang==="fr"?"Menu du téléphone":"Phone menu"} data-shell-mbar>
    <Link href={home} onClick={event=>navigateIntent(event,home)} {...barCurrent(homeCurrent)}><HomeIcon size={21} aria-hidden="true"/><span>{homeLabel}</span></Link>
    {(()=>{const second=drawnSections.flatMap(section=>section.items)[0];return second?<Link href={second.href} onClick={event=>navigateIntent(event,second.href)} {...barCurrent(second.active)}><second.icon size={21} aria-hidden="true"/><span>{second.label}</span></Link>:null;})()}
    <button ref={barMenuButton} type="button" aria-expanded={open} aria-controls="app-sidebar" onClick={()=>setOpen(v=>!v)}>{open?<X size={21} aria-hidden="true"/>:<Menu size={21} aria-hidden="true"/>}<span>{open?t.closeMenu:t.menu}</span></button>
   </nav>}
   {/* One page frame for every page: nothing of the shell stands between the bar and the page. */}
   <div className={styles.content}>
    {/* The hospital seal, very faint, behind the workspace: it shows on the page background only (cards and tables are opaque), is not announced and is not printed. */}
    {/* Reception: only My work has the seal, and it draws its own (useHomeSeal); its inner pages are plain, as drawn. */}
    {state.signedIn&&onHome&&!receptionist&&<div className={styles.watermark} aria-hidden="true" data-workspace-seal><Seal hospitalName={facility.hospitalName} city={facility.city} sealMediaType={facility.sealMediaType} sealBase64={facility.sealBase64} size={480} id="workspace-seal"/></div>}
    {state.signedIn&&state.rightsLate&&!locked&&<RightsLate lang={lang}/>}
    <ViewerAccess.Provider value={state.signedIn?state.statuses:null}><SidebarRoutes.Provider value={sidebarRoutes}><OnlyScreens.Provider value={state.signedIn&&designed==="R06"?NURSE_SCREENS:null}><DrawnSidebar.Provider value={state.signedIn}><DrawnReception.Provider value={receptionist}><CurrentStaff.Provider value={state.signedIn?state.staffId??null:null}><CurrentFacility.Provider value={state.signedIn?state.facility??null:null}><main id="app-content" className={styles.main} lang={lang} tabIndex={-1} key={state.scopeKey??(state.signedIn?"unresolved-session":"signed-out")}>{children}{state.signedIn&&isHelpAddress(currentHref)&&!drawn?.total&&<SupportLine lang={lang} maySet={state.statuses["read.hospitalSettings"]==="available"}/>}</main></CurrentFacility.Provider></CurrentStaff.Provider></DrawnReception.Provider></DrawnSidebar.Provider></OnlyScreens.Provider></SidebarRoutes.Provider></ViewerAccess.Provider>
   </div>
  </div>
  {state.signedIn&&<GlobalSearchModal open={searchOpen&&!locked} onClose={()=>setSearchOpen(false)} screens={searchableScreens} patientSearchHref={searchHref} canSearchPatients={searchBy==="registry"} ownPatients={searchBy==="registry"?null:searchBy} records={records} lang={lang} drawnFind={Boolean(drawnBar)} patientsDesk={reception?"/workforce?desk=patients":null} onNavigate={setCurrentHref}/>}
  {state.signedIn&&canListAreas&&<GlobalSearchModal open={pagesOpen&&!locked} onClose={()=>setPagesOpen(false)} screens={everyPage} patientSearchHref={null} canSearchPatients={false} lang={lang} allPages onNavigate={setCurrentHref}/>}
  {state.signedIn&&<KeyboardShortcutsModal open={shortcutsOpen&&!locked} onClose={()=>setShortcutsOpen(false)} lang={lang}/>}
 </div>;
}

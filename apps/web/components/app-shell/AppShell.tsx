"use client";
import {useFacilityProfile} from "../../lib/facility-profile";
import Link from "next/link";
import {usePathname,useRouter} from "next/navigation";
import {createElement,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode,type MouseEvent as ReactMouseEvent} from "react";
import catalog from "../../lib/app-shell/catalog.json";
import roleNav,{dashboardProfile} from "../../lib/app-shell/role-nav.mjs";
import jobCards from "../../lib/job-cards.json";
import {homePath as roleHomePath,homeArea,roleHomes,ROLE_HINT_COOKIE,roleHintValue,screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {csrfHeader} from "../../lib/clinical-bff";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {Activity,TestTubeDiagonal,ArrowLeftRight,ArrowRightLeft,Banknote,Barcode,BarChart3,Bed,BookOpen,Box,Building2,Calendar,ChartColumn,Clock,Download,HeartPulse,History,Hospital,House,LayoutDashboard,Microscope,ChevronDown,ChevronLeft,ChevronRight,CircleCheck,CircleHelp,CircleUserRound,ClipboardList,Coins,FileText,FlaskConical,HeartHandshake,Home,Keyboard,LayoutGrid,Link as LinkIcon,ListChecks,ListOrdered,Lock,LogIn,LogOut,MapPin,Menu,MessageSquare,MessagesSquare,Monitor,Moon,OctagonAlert,Package,Pill,QrCode,RefreshCw,Search,Settings,ShieldAlert,ShieldCheck,ShoppingCart,Smartphone,Stethoscope,Sun,TestTube,Truck,Tv,Undo2,User,UserCheck,UserPlus,Users,UsersRound,Wallet,Wifi,WifiOff,X,type LucideIcon,CheckCheck,FileBadge,Folders,Landmark,Receipt,ReceiptText,Tags,BriefcaseMedical,Calculator,CalendarClock,CalendarDays,CirclePlus,ClipboardCheck,Diff,DoorOpen,Droplet,FileOutput,FilePlus,FileSpreadsheet,GitCompare,IdCard,Image as ImageIcon,Inbox,Layers,LockKeyhole,MessageSquareWarning,PackageCheck,PackageMinus,PiggyBank,Radiation,Repeat,Replace,Route as RouteIcon,Scale,ScanBarcode,ScanLine,Send,Shapes,ShoppingBasket,Signature,SlidersHorizontal,SquareCheck,Store,Tag,Thermometer,Trash2,TriangleAlert,Warehouse,Wrench} from "lucide-react";
import {resolveScreenId,isNavigableStatus} from "../../lib/app-shell/navigation-contract.mjs";
import {profileHome} from "../../lib/app-shell/role-profile.mjs";
import styles from "./app-shell.module.css";
import {Logo,Seal} from "../brand/Brand";
import {frenchRoleTitle} from "../../lib/app-shell/role-titles-fr.mjs";
import {DrawnReception,DrawnSidebar,SidebarRoutes} from "./ShellControls";
import {MORE_DRAWN_ICONS} from "./drawn-icons.mjs";
import {DRAWN_LOGO} from "./drawn-logo.mjs";
import {CurrentStaff} from "./CurrentStaff";
import {GlobalSearchModal,type SearchableScreen} from "./GlobalSearchModal";
import {KeyboardShortcutsModal} from "./KeyboardShortcutsModal";
import {NotificationBell} from "./NotificationBell";
import {ScreenLock} from "./ScreenLock";
import {ACTIVITY_EVENTS,LOCK_NAME_STORE,SCREEN_LOCK_ROUTE,idleDelay,lockMarkerPresent} from "./screen-lock.mjs";
import {MODULE_ICONS} from "./module-icons.mjs";
import {appliedTheme,DARK_THEME_PREVIEW,decodePreferences,encodePreferences,PREFERENCE_KEY} from "../../lib/workforce-preferences.mjs";

// Role-menu items get an icon from what they do, so items of one module are told apart at a glance.
const ROLE_ITEM_ICONS:[RegExp,LucideIcon][]=[[/^(hospital areas|services de l.h[oô]pital)$/i,MapPin],[/preferences|settings/i,Settings],[/^(dashboard|tableau de bord)$/i,LayoutDashboard],[/^(clinical figures|chiffres cliniques)$/i,HeartPulse],[/^(financial figures|chiffres financiers)$/i,Banknote],[/^exports$/i,Download],[/regist|arriv|intake/i,UserPlus],[/queue|waiting|list/i,ListOrdered],[/reassess|sync|refresh/i,RefreshCw],[/assess|vital|monitor|observ/i,Activity],[/hand ?over|transfer|referral/i,ArrowRightLeft],[/hold|safety|alert|allerg|warn/i,ShieldAlert],[/medic|pharm|dispens|dose/i,Pill],[/lab|result|specimen|blood/i,FlaskConical],[/note|record|chart|doc|report/i,FileText],[/schedul|plan|roster|task/i,ClipboardList],[/patient|staff|user/i,Users]];
const roleItemIcon=(label:string)=>ROLE_ITEM_ICONS.find(([re])=>re.test(label))?.[1];

/** The person's own pages reached from the profile menu: personal settings and accessibility (G-S06), help and support (G-S11). Never a sidebar menu group;
 * help is the one link at the foot of the sidebar (doctor and nurse drawings, 13 December). */
const ACCOUNT_SCREENS=["G-S06","G-S11"];
/** Screens that carry their own section tabs, so the shell shows no row of sibling screen links over them: the clinical workspace (M05-S01). */
const OWN_NAVIGATION_SCREENS=["M05-S01"];
const T={
 en:{skip:"Skip to content",menu:"Menu",closeMenu:"Close menu",expandRail:"Expand navigation",collapseRail:"Collapse navigation",sidebar:"Sidebar navigation",nav:"Work areas",areaPages:"Pages in this work area",noAreas:"Your work areas appear here after your access is verified.",workforce:"Workforce",platform:"Platform",spaces:"Spaces",administration:"Administration",analytics:"Analytics and reports",management:"Hospital management",programmes:"Health programmes",user:"Signed in as",myWork:"My work",areas:"Work areas",workspace:"Workspace",allAreas:"All work areas",hideAreas:"Hide all work areas",search:"Find a patient",searchFull:"Search patient (name with date of birth, or record number)",searchShort:"Search patient",online:"Online",onlineLocal:"Online (Local)",offline:"Offline",connection:"Connection",offlineWork:"Open offline work status",signIn:"Sign in",signOut:"Sign out",signOutFailed:"Sign-out failed. Try again.",crumb:"Breadcrumb",home:"Home",lang:"Display: EN or FR",toEn:"EN, show this page in English",toFr:"FR, show this page in French",account:"Account menu",preferences:"Preferences",help:"Help",myProfile:"My profile",shortcuts:"Keyboard shortcuts (?)",themeDarkOn:"Theme: Dark (Preview)",themeLightOn:"Theme: Warm Clinical",lock:"Lock screen",otherWork:"Other work",criticalWaiting:"critical results waiting",queueWaiting:"prescriptions waiting",searchDrawn:"Search patient (name, MRN, phone, or visit)",server:"Server: ",english:"English",french:"Français",scanSoon:"Not available yet: no barcode scanner is connected",oneHospital:"Your account works in this one hospital",hospitalWord:"Hospital"},
 fr:{skip:"Aller au contenu",menu:"Menu",closeMenu:"Fermer le menu",expandRail:"Déplier la navigation",collapseRail:"Replier la navigation",sidebar:"Barre latérale de navigation",nav:"Espaces de travail",areaPages:"Pages de cet espace",noAreas:"Vos espaces de travail apparaissent ici une fois votre accès vérifié.",workforce:"Personnel",platform:"Plateforme",spaces:"Espaces",administration:"Administration",analytics:"Analyses et rapports",management:"Direction de l’hôpital",programmes:"Programmes de santé",user:"Connecté en tant que",myWork:"Mon travail",areas:"Espaces de travail",workspace:"Espace de travail",allAreas:"Tous les espaces de travail",hideAreas:"Masquer tous les espaces",search:"Trouver un patient",searchFull:"Rechercher un patient (nom avec date de naissance, ou numéro de dossier)",searchShort:"Rechercher un patient",online:"En ligne",onlineLocal:"en ligne (local)",offline:"Hors ligne",connection:"Connexion",offlineWork:"Ouvrir l’état du travail hors ligne",signIn:"Se connecter",signOut:"Se déconnecter",signOutFailed:"Échec de la déconnexion. Réessayez.",crumb:"Fil d’Ariane",home:"Accueil",lang:"Affichage : EN ou FR",toEn:"EN, afficher cette page en anglais",toFr:"FR, afficher cette page en français",account:"Menu du compte",preferences:"Préférences",help:"Aide",myProfile:"Mon profil",shortcuts:"Raccourcis clavier (?)",themeDarkOn:"Thème : Sombre (Aperçu)",themeLightOn:"Thème : Clinique chaleureux",lock:"Verrouiller l’écran",otherWork:"Autres tâches",criticalWaiting:"résultats critiques en attente",queueWaiting:"ordonnances en attente",searchDrawn:"Rechercher un patient (nom, n° de dossier, téléphone ou visite)",server:"Serveur : ",english:"English",french:"Français",scanSoon:"Pas encore disponible : aucun lecteur de codes-barres n’est connecté",oneHospital:"Votre compte travaille dans ce seul hôpital",hospitalWord:"Hôpital"},
} as const;

const AREA_ICONS:Record<string,LucideIcon>={"patient-access":Users,clinical:Stethoscope,diagnostics:FlaskConical,support:Truck,revenue:Wallet,workforce:Users,platform:Settings,analytics:BarChart3};

// One transient, non-sensitive path survives workforce/platform layout remounts.
// Only registered task paths and the two workspace homes can receive post-route focus.
const FOCUS_DESTINATIONS=new Set(["/workforce","/platform",...Object.values(roleHomes),...catalog.shared.screens,...catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens))].map(entry=>typeof entry==="string"?entry:new URL(entry.route,"https://medicuria.invalid").pathname).filter(path=>/^\/(?:workforce|platform)(?:\/|$)/.test(path)));
let nextShellFocus:string|null=null;
const STAFF_TITLE_FR:Record<string,string>={"General practitioner": "Médecin généraliste", "Specialist physician": "Médecin spécialiste", "Triage officer": "Agent de triage", "Ward nurse": "Infirmier de service", "Nursing supervisor": "Superviseur des soins infirmiers", "Receptionist": "Réceptionniste", "Appointment officer": "Agent des rendez-vous", "Pharmacist": "Pharmacien", "Laboratory technician": "Technicien de laboratoire", "Radiographer": "Technicien en radiologie", "Surgeon": "Chirurgien", "Blood bank officer": "Agent de la banque de sang", "Referral coordinator": "Coordonnateur des références", "Accountant": "Comptable", "Insurance officer": "Agent d’assurance", "Procurement officer": "Agent des achats", "Storekeeper": "Magasinier", "Biomedical engineer": "Ingénieur biomédical", "HR officer": "Agent des ressources humaines", "Ambulance dispatcher": "Régulateur d’ambulances", "Dietitian": "Diététicien", "Mortuary officer": "Agent de la morgue", "Medical records officer": "Agent des dossiers médicaux", "Hospital director": "Directeur de l’hôpital", "Hospital administrator": "Administrateur de l’hôpital", "Clinical content administrator": "Administrateur du contenu clinique", "Privacy officer": "Responsable de la protection des données", "Auditor": "Auditeur", "Security administrator": "Administrateur de la sécurité", "IT/integration officer": "Agent informatique et intégration", "Infrastructure administrator": "Administrateur de l’infrastructure", "Platform administrator": "Administrateur de la plateforme", "UHC officer": "Agent de la couverture santé universelle", "Communications officer": "Agent de communication", "Medical device data verifier": "Vérificateur des données des dispositifs médicaux", "Staff member": "Membre du personnel"};
const staffTitle=(raw:string|null,lang:string)=>{const name=raw??"";return lang==="fr"?STAFF_TITLE_FR[name]||frenchRoleTitle(name)||name:name;};
// Role menus from the design specification: labels and candidate destinations only. They grant nothing; a destination is offered
// only when the server-derived status lets this session open its work area, and every page still re-authorises.
const ROLE_AREAS=roleNav.areas as Record<string,string>;
type MenuLink={href:string;en:string;fr:string};
/** Work area of a menu link outside the screen catalogue (a section of a screen); a link of an unknown area is never offered. */
const LINK_AREAS:[string,string][]=[["/workforce/surgery/","M14"],["/workforce/laboratory/","M11"],["/workforce/radiology/","M12"],["/workforce/nurse?","M10"],["/workforce/ward-manager?","M04"]];
const linkArea=(href:string)=>LINK_AREAS.find(([prefix])=>href.startsWith(prefix))?.[1];
// Laboratory jobs use the icons of the owner's approved laboratory drawing, drawn with their closest Lucide icons (Lucide only, one stroke width).
const LAB_MENU_ICONS:Record<string,LucideIcon>={"Laboratory orders & specimens":TestTube,"Bench worklist & results":ListChecks,"Verification and release":CircleCheck,
 "Laboratory settings":Settings,"Laboratory and imaging settings":Settings,"Theatre configuration":Settings,"Settings to approve":ShieldCheck,"Prices and payers":Coins,"Document templates":FileText};
const ROLE_MENUS=roleNav.roles as unknown as Record<string,{name?:string;groups:{en:string;fr:string;ids:string[];links?:MenuLink[]}[]}>;
/** Sidebar sections of a designed menu (doctor and nurse drawings): small labels over the menu groups they name. A job menu uses the sections of the
 * designed menu it behaves as. A group no section names is listed under "Other work", so nothing on a menu is lost. Labels only: they grant nothing. */
type MenuSection={en:string;fr:string;groups:string[]};
const MENU_SECTIONS=roleNav.sections as Record<string,MenuSection[]|undefined>;
/** Sidebars exactly as the owner drew them (doctor, nurse, reception, laboratory, pharmacy and cashier, billing and finance drawings, 13 December 2026): role-nav.json "drawn".
 * Only the drawn sections, items and order. An item opens its address (href, when its work area is open) or the first of its pages this session may
 * open, and is not shown when there is none; ids also mark the item current. A job menu uses the drawing of the designed menu it behaves as.
 * gap: the extra pixels the drawing leaves above an item or a section. Labels and destinations only: they grant nothing, and every page re-authorises. */
/* setting: a drawn item a hospital setting can hide (for example m01.reception.stockRequestsScreen): read from "read" ({settings:[{key,value}]}),
 * hidden while its value equals hideWhen; shown when the setting cannot be read, which is the registered default. Hides only, grants nothing. */
/* showWhen: the opposite rule, for an item the drawing hides by default: shown only while the value equals showWhen, hidden while unread. */
type DrawnItemSetting={key:string;hideWhen?:string;showWhen?:string;read:string};
type DrawnItem={en:string;fr:string;icon:string;ids?:string[];href?:string;area?:string;count?:"critical"|"pharmacyQueue";match?:"exact";gap?:number;setting?:DrawnItemSetting};
/** after: items the drawing places below Help (the 13 December drawings end with "Stock requests"); the same rules as section items. */
/** brand: the drawing's wordmark beside MEDICURIA (laboratory drawing: a round icon and "LAB"); words and an icon only. */
/** place: the line the drawing puts under the hospital in the top bar (cashier, billing and finance drawing: Cashier, Billing and insurance, Finance).
 * bar: a drawing's own top bar (pharmacy drawing): the white logo on a full-height sidebar, a wide search with a barcode button, the bell, a hospital
 * button and the person; language, lock and server state are in the account menu. Words and switches only: they grant nothing. */
type DrawnBar={search:{en:string;fr:string};scan?:{en:string;fr:string};hospitalPicker?:boolean;sideLogo?:boolean;topBrand?:boolean;scanEvent?:boolean};
/** A page that owns a scanner dialog (6-laboratory.html modal "scan") listens for this event; the bar's scan button sends it when the role's bar says scanEvent. */
export const SHELL_SCAN_EVENT="medicuria:scan-barcode";
// <total-pharmacy-lab> role names the drawn sidebar for its copied CSS.
type DrawnMenu={role?:string;home:{en:string;fr:string;icon:string;href?:string};help:boolean;helpGap?:number;brand?:{en:string;fr:string;icon:string};place?:{en:string;fr:string};searchText?:{en:string;fr:string};bar?:DrawnBar;sections:{en:string|null;fr:string|null;gap?:number;items:DrawnItem[]}[];after?:DrawnItem[];
 /* total-reception: a drawn role whose drawing replaces every old page. "replaces" sends an old page of this role to its drawn page ("*" for any other
  * catalogued page, unless "keep" lists it); "allAreas":false takes the All work areas item away. Server permissions are unchanged. */
 replaces?:Record<string,string>;keep?:string[];allAreas?:boolean;
 /* doctor-total-replacement: a role whose drawing is its whole UI: no All work areas. */total?:boolean;
 /* "b": the shell of drawings 9 to 21 (header.top and nav#side of their style sheets: 34px rows, 14.5px labels, 20px icons), set on the shell as data-drawn-set. */set?:string};
const DRAWN=(roleNav as unknown as {drawn?:Record<string,DrawnMenu|string>}).drawn??{};
/** A drawn entry "@R31" is another profile's drawn menu (several profiles use one drawing's menu). */
const drawnMenu=(key:string|null):DrawnMenu|null=>{if(!key)return null;let own=Object.hasOwn(DRAWN,key)?DRAWN[key]:DRAWN[dashboardProfile(key)??""];if(typeof own==="string"&&own.startsWith("@"))own=DRAWN[own.slice(1)];return own&&typeof own==="object"?own:null;};
/** The drawings' Tabler icons drawn with their Lucide counterparts (Lucide only, one stroke width). */
const DRAWN_ICONS:Record<string,LucideIcon>={TestTubeDiagonal,ArrowLeftRight,ArrowRightLeft,Bed,BookOpen,Box,Calendar,ChartColumn,ClipboardList,Clock,FileText,FlaskConical,HeartPulse,History,Hospital,House,LayoutDashboard,Link:LinkIcon,ListChecks,MessageSquare,MessagesSquare,Microscope,Monitor,OctagonAlert,Package,Pill,QrCode,Settings,ShieldCheck,ShoppingCart,Smartphone,Stethoscope,TestTube,Tv,Undo2,User,UserCheck,UserPlus,Users,UsersRound,Banknote,Building2,CheckCheck,CircleHelp,FileBadge,Folders,Landmark,Receipt,ReceiptText,Tags,Wallet,
 // Stock office and imaging drawings (7-stock-office.html, 8-imaging.html, 13 December 2026), closest Lucide icons.
 Activity,BriefcaseMedical,Calculator,CalendarClock,CalendarDays,CirclePlus,ClipboardCheck,Diff,DoorOpen,Droplet,FileOutput,FilePlus,FileSpreadsheet,GitCompare,HeartHandshake,IdCard,Image:ImageIcon,Inbox,Layers,ListOrdered,Lock,LockKeyhole,MessageSquareWarning,PackageCheck,PackageMinus,PiggyBank,Radiation,Repeat,Replace,Route:RouteIcon,Scale,ScanBarcode,ScanLine,Send,Shapes,ShoppingBasket,Signature,SlidersHorizontal,SquareCheck,Store,Tag,Thermometer,Trash2,TriangleAlert,Truck,Warehouse,Wrench,
 // Drawings 9 to 21 (18 December 2026).
 ...MORE_DRAWN_ICONS};
/** The drawings' avatar: a person (head, shoulders and collar), copied from the drawn picture; decorative. */
const AVATAR=<svg viewBox="0 0 24 24" width="31" height="31" fill="currentColor" aria-hidden="true" focusable="false"><circle cx="12" cy="7" r="4.6"/><path d="M12 12.6c-4.6 0-7.6 3.4-7.8 8.9h15.6c-.2-5.5-3.2-8.9-7.8-8.9z"/><path d="M11 13.2h2l.8 5-1.8 2-1.8-2z" fill="var(--neutral-bg)"/></svg>;
/** Pixel gaps of the drawings as a custom property (the section or item sets it, the style sheet spaces by it). */
const gapStyle=(name:string,px:number|undefined)=>px?{[name]:px+"px"} as CSSProperties:undefined;
/** The job title of a menu in the reader's language: the job sign-in card names it in French, the designed menus use the staff titles. */
const JOB_TITLES=jobCards as {menu:string;en:string;fr:string;second:boolean}[];
/** The menu page whose group shows a count: critical laboratory results waiting for acknowledgement (M11-S08), from the same read the doctor home uses. */
const CRITICAL_RESULTS_SCREEN="M11-S08",CRITICAL_RESULTS_API="/api/lab/proxy/critical/open";
/** The pharmacy drawing's count on Prescription Queue: the active orders on the pharmacy queue (the service lists at most 200), from the read the pharmacist home uses. */
const PHARMACY_QUEUE_API="/api/pharmacy/proxy/queue",PHARMACY_QUEUE_CAP=200;
/** The session-lock screen (G-S07): it ends the sign-in. The lock button uses it only where the PIN screen lock is not configured. */
const LOCK_SCREEN="G-S07";
// Menu entries that need a permission, by screen id or address prefix. The server says which of them this session cannot use (state.hiddenMenu).
const MENU_PERMISSION_KEYS=Object.keys(roleNav.permissions);
const entryKey=(id:string,href:string)=>Object.hasOwn(roleNav.permissions,id)?id:MENU_PERMISSION_KEYS.filter(key=>key.startsWith("/")&&(href===key||href.startsWith(key+"/")||href.startsWith(key+"#"))).sort((a,b)=>b.length-a.length)[0]??null;
const SCREEN_INDEX=new Map<string,{route:string;module:string;en:string;fr:string}>([...catalog.shared.screens.map(s=>[s.id,{route:s.route,module:"SHARED",en:s.en,fr:s.fr}] as const),
 ...catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>[s.id,{route:s.route,module:m.id,en:s.en,fr:s.fr}] as const)))]);
const SCOPE_STORE="medicuria.roleScope";
// A job title names its role home when the person opens a page directly, before any role home was seen in this sign-in. First match wins.
const TITLE_AREAS:[RegExp,string][]=[[/triage/,"M03"],[/\bnurse\b|ward nurse|infirmier|nursing/,"M10"],[/surgeon|chirurgien/,"M14"],[/specialist|spécialiste/,"M17"],[/general practitioner|doctor|physician|clinician|médecin/,"M05"],[/pharmacist|pharmacien/,"M13"],[/lab|laboratoire/,"M11"],[/radiograph|radiolog|imaging/,"M12"],[/blood bank|banque de sang/,"M15"],[/reception|réception/,"M01"],[/appointment|rendez-vous/,"M02"],[/accountant|comptable|billing|cashier/,"M19"],[/insurance|assurance/,"M20"],[/procurement|achats/,"M21"],[/storekeeper|magasinier/,"M22"],[/biomedical|biomédical/,"M23"],[/hr |ressources humaines/,"M24"],[/ambulance|transport/,"M25"],[/dietitian|diététicien|nutrition/,"M26"],[/mortuary|morgue/,"M27"],[/director|directeur|management/,"management"],[/hospital admin|facility admin|hierarchy editor|administrateur de l’(?:hôpital|établissement)/,"M29"],[/platform admin|infrastructure/,"M39"],[/security admin|sécurité/,"M33"],[/privacy|protection des données/,"M32"],[/auditor|auditeur/,"M34"],[/integration|informatique/,"M35"],[/device|dispositif/,"M36"],[/referral|référence/,"M16"],[/uhc|couverture santé|surveillance|programme|épidémiologique/,"programmes"],[/patient portal|portal support|portal verifier|portal activator|portail patient/,"M18"],[/clinical content|formulary|contenu clinique/,"M30"],[/medical records|dossiers médicaux|document/,"M31"],[/communications|agent de communication|notification/,"M37"],[/offline|hors ligne/,"M38"],[/reliability|fiabilité|backup|incident.*verifier/,"M40"]];
const titleArea=(raw:string|null)=>{const title=(raw??"").toLowerCase();return title?TITLE_AREAS.find(([re])=>re.test(title))?.[1]??null:null;};

type Crumb={label:string;href?:string;current?:boolean};
type MenuScreen={route:string;module:string;en:string;fr:string};

export function AppShell({shell,state,roleHint=null,children}:{shell:"workforce"|"platform";state:ShellState;roleHint?:string|null;children:ReactNode}){
 const pathname=usePathname()||"/";
 const router=useRouter();
 const facility=useFacilityProfile().values,hospital=facility.hospitalName;
 const [lang,change]=useShellLanguage();
 const t=T[lang];
 // The tab title is made on the server from the language cookie: after an in-page EN/FR change the server renders the page again so the title follows.
 const shownLang=useRef(lang);
 useEffect(()=>{if(shownLang.current===lang)return;shownLang.current=lang;router.refresh();},[lang,router]);
 const [open,setOpen]=useState(false);
 const [railExpanded,setRailExpanded]=useState(false);
 const [allAreasOpen,setAllAreasOpen]=useState(false);
 const [currentHref,setCurrentHref]=useState(pathname);
 const [headerHeight,setHeaderHeight]=useState(64);
 const [signOutError,setSignOutError]=useState(false);
 const [online,setOnline]=useState(true);
 const [searchOpen,setSearchOpen]=useState(false);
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
 useEffect(()=>{
  try{
   if(!activeScope){sessionStorage.removeItem(SCOPE_STORE);return;}
   const previous=sessionStorage.getItem(SCOPE_STORE);
   if(previous&&previous!==activeScope)window.dispatchEvent(new CustomEvent("medicuria:session-reset"));
   sessionStorage.setItem(SCOPE_STORE,activeScope);
  }catch{/* storage unavailable */}
 },[activeScope]);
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
  // The page scroller reads the same measured height, so focus never scrolls content under the sticky header (globals.css).
  const update=()=>{const height=Math.ceil(header.getBoundingClientRect().height);setHeaderHeight(height);root.style.setProperty("--nav-top",height+"px");};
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

 // Work areas this session can open. Once the server confirms any module, unconfirmed ones are hidden.
 const platformGroups=catalog.groups.filter(group=>group.id==="platform");
 const currentPath=new URL(currentHref,"https://medicuria.invalid").pathname;
 const selectedHome=homeArea(currentPath);
 const contextualPlatform=platformGroups.map(group=>({...group,modules:group.modules.filter(module=>module.id!=="M28"&&(module.id===selectedHome||module.screens.some(screen=>screen.id===activeScreenId)))})).filter(group=>group.modules.length>0);
 const groups=shell==="platform"?platformGroups:[...catalog.groups.filter(g=>g.id!=="platform"),...platformGroups.map(g=>({...g,id:"analytics",en:T.en.analytics,fr:T.fr.analytics,modules:g.modules.filter(m=>m.id==="M28")})),...contextualPlatform];
 const anyConfirmed=Object.values(state.statuses).some(status=>status==="available");
 const canOpen=(id:string)=>anyConfirmed?state.statuses[id]==="available":isNavigableStatus(state.statuses[id]);
 const workAreas=groups.map(group=>({...group,modules:group.modules.filter(module=>canOpen(module.id)).map(module=>({...module,screens:module.screens.filter(screen=>shell!=="workforce"||!screen.route.startsWith("/portal/"))})).filter(module=>module.screens.length>0)})).filter(group=>group.modules.length>0);
 const currentModule=workAreas.flatMap(group=>group.modules).find(module=>module.id===selectedHome||module.screens.some(screen=>screen.id===activeScreenId));
 // Health programmes are reporting/public-health work: one link, listed with the work areas.
 const inProgrammes=currentPath.startsWith("/workforce/programmes");
 const programmes=shell==="workforce"&&state.signedIn&&state.statuses.programmes==="available";

 // One role menu per sign-in (UI rules 1.1). The role is the one remembered for this sign-in, else the role home being opened, else
 // the job title, else the work area of the page opened first. Once known it is kept, so the menu never swaps when a link is followed.
 const tag=state.signedIn?state.sessionTag??null:null;
 const [remembered,setRemembered]=useState<{tag:string|null;area:string|null}>({tag,area:roleHint});
 const kept=remembered.tag===tag?remembered.area:roleHint;
 const titled=useMemo(()=>titleArea(state.user),[state.user]);
 // The role the server confirmed from the verified token or granted permissions (state.roleProfile) comes before the job title.
 const confirmedProfile=state.signedIn&&state.roleProfile&&ROLE_MENUS[state.roleProfile]?state.roleProfile:null;
 const profileArea=confirmedProfile?profileHome(confirmedProfile):null;
 const firstArea=currentModule&&ROLE_AREAS[currentModule.id]?currentModule.id:catalog.groups.flatMap(group=>group.modules).find(module=>ROLE_AREAS[module.id]&&state.statuses[module.id]==="available")?.id??null;
 const roleArea=!state.signedIn?null:shell==="platform"?"M39":kept??homeArea(pathname)??profileArea??titled??firstArea;
 useEffect(()=>{
  if(shell!=="workforce"||!roleArea||roleArea===kept)return;
  setRemembered({tag,area:roleArea});
  const value=roleHintValue(roleArea,tag);
  if(value)try{document.cookie=ROLE_HINT_COOKIE+"="+value+"; Path=/; Max-Age=43200; SameSite=Strict"+(window.location.protocol==="https:"?"; Secure":"");}catch{/* cookies unavailable: the role is kept for this page session only */}
 },[shell,roleArea,kept,tag]);
 const effectiveRoleKey=confirmedProfile??(roleArea?ROLE_AREAS[roleArea]??null:null);
 const labRole=!!effectiveRoleKey?.startsWith("JOB-LABORATORY");
 const hiddenMenu=useMemo(()=>new Set(state.signedIn?state.hiddenMenu??[]:[]),[state.signedIn,state.hiddenMenu]);
 const usable=(id:string,href:string)=>{const key=entryKey(id,href);return !key||!hiddenMenu.has(key);};
 const here=new URL(currentHref,"https://medicuria.invalid");
 // A drawn desk page (?desk=patients) stays the current menu item when it is opened on a search or a record (&q=, &patient=).
 const sameDesk=(target:URL)=>[...target.searchParams.keys()].join()==="desk"&&target.searchParams.get("desk")===here.searchParams.get("desk");
 const linkActive=(href:string)=>{const target=new URL(href,"https://medicuria.invalid");return target.pathname===here.pathname&&(!target.hash||target.hash===here.hash)&&(!target.search||target.search===here.search||sameDesk(target));};
 const roleMenu=effectiveRoleKey&&ROLE_MENUS[effectiveRoleKey]?ROLE_MENUS[effectiveRoleKey].groups.flatMap(group=>{
  // The role home ("My work") is the first sidebar link, not a group.
  if(group.ids.includes("G-S04"))return [];
  const pages=group.ids.map(id=>({id,screen:SCREEN_INDEX.get(id)})).filter((x):x is {id:string;screen:MenuScreen}=>!!x.screen&&!ACCOUNT_SCREENS.includes(x.id)&&x.screen.route.startsWith("/workforce/")&&(x.screen.module==="SHARED"||canOpen(x.screen.module))&&usable(x.id,x.screen.route));
  // Pages outside the screen catalogue (health programmes, a panel of a screen): offered only when their area is open to this session.
  const links=(group.links??[]).filter(link=>(link.href==="/workforce/hospital-areas"?true:link.href.startsWith("/workforce/programmes/")?programmes:linkArea(link.href)?canOpen(linkArea(link.href)!):false)&&usable(link.href,link.href));
  const items=[...pages.map(page=>({id:page.id,label:page.screen[lang],href:page.screen.route,active:!links.some(link=>{const target=new URL(link.href,"https://medicuria.invalid");return linkActive(link.href)&&!!(target.hash||target.search);})&&page.id===activeScreenId,icon:roleItemIcon(page.screen.en)??MODULE_ICONS[page.screen.module]??FileText})),
   ...links.map(link=>({id:link.href,label:link[lang],href:link.href,active:linkActive(link.href),icon:roleItemIcon(link.en)??(link.href.startsWith("/workforce/programmes/")?HeartHandshake:Settings)}))];
  if(!items.length)return [];
  const current=items.find(item=>item.active);
  const shown=current??items[0];
  return [{
   key:group.en,
   label:group[lang],
   href:shown.href,
   active:!!current,
   icon:roleItemIcon(group.en)??(pages[0]?MODULE_ICONS[pages[0].screen.module]:undefined)??shown.icon??LayoutGrid,
   items,
  }];
 }):[];
 const useRoleMenu=roleMenu.length>0;
 // The drawn sidebar of this sign-in's job, exactly as drawn; the first item that matches the open page is the current one.
 const drawn=state.signedIn&&shell==="workforce"?drawnMenu(effectiveRoleKey):null;
 /* total-reception: an old page of a fully drawn role opens its drawn page instead (the old screens stay for the roles that still use them). */
 const drawnReplacement=drawn?.replaces&&activeScreenId&&!(drawn.keep??[]).includes(activeScreenId)?drawn.replaces[activeScreenId]??drawn.replaces["*"]??null:null;
 // The words searched for (?q=) go along to the drawn page, so it opens filtered.
 useEffect(()=>{if(!drawnReplacement)return;const q=new URLSearchParams(window.location.search).get("q");
  router.replace(q?drawnReplacement+(drawnReplacement.includes("?")?"&":"?")+"q="+encodeURIComponent(q):drawnReplacement);},[drawnReplacement,router]);
 // The reception drawing (4-reception.html): its typed search and bell are this role's only.
 const reception=drawn?.role==="reception";
 // The reception and nurse drawings (3-nurse.html) share the drawn logo, the avatar icon, "Online (Local)" and the navy phone bar at the top.
 const drawnShell=reception||drawn?.role==="nurse";
 // Start page preference: the first time a browser tab lands on a role home, a "queue" choice opens the patient queue instead. Once per tab, so Home still works afterwards.
 useEffect(()=>{if(!state.signedIn||!homeArea(pathname))return;
  try{if(window.sessionStorage.getItem("medicuria.startPage.done"))return;window.sessionStorage.setItem("medicuria.startPage.done","1");
   if(decodePreferences(window.localStorage.getItem(PREFERENCE_KEY)).startPage==="queue")router.replace(screenPath("M03-S01"));}catch{/* storage unavailable: stay home */}
 },[state.signedIn,pathname,router]);
 // Hospital settings that hide drawn items (DrawnItem.setting), read once per settings address for this sign-in's drawn menu.
 const [menuSettings,setMenuSettings]=useState<Record<string,string>>({});
 const settingReads=drawn?[...new Set([...(drawnShell?["/api/registry/proxy/reception-settings"]:[]),...[...drawn.sections.flatMap(section=>section.items),...(drawn.after??[])].flatMap(item=>item.setting?[item.setting.read]:[])])].sort().join("\n"):"";
 useEffect(()=>{
  if(!settingReads)return;
  let live=true;
  for(const url of settingReads.split("\n"))void fetch(url,{credentials:"same-origin",headers:{accept:"application/json"}}).then(r=>r.ok?r.json():null).then((body:{settings?:{key?:unknown;value?:unknown}[]}|null)=>{
   if(!live||!body)return;
   const found:Record<string,string>={};
   if(Array.isArray(body.settings)){for(const e of body.settings)if(typeof e?.key==="string"&&typeof e.value==="string")found[e.key]=e.value;}
   // The laboratory settings answer is a plain object (settingsShown: true or false), not a list of keys.
   else for(const [key,value] of Object.entries(body))if(typeof value==="string"||typeof value==="boolean")found[key]=String(value);
   setMenuSettings(old=>({...old,...found}));
  }).catch(()=>{/* unreadable: the registered default (shown) applies */});
  return()=>{live=false;};
 },[settingReads]);
 // The reception and nurse drawings say "Online (Local)". It is said only where the hospital's own setting says the server runs on its premises
 // (m01.facility.installationType); a hosted server, or a setting that could not be read, stays plain "Online".
 const onPremises=drawnShell&&menuSettings["m01.facility.installationType"]==="ON_PREMISES";
 const connectionWord=!online?t.offline:onPremises?t.onlineLocal:t.online;
 const hiddenBySetting=(item:DrawnItem)=>!!item.setting&&(item.setting.showWhen!==undefined?menuSettings[item.setting.key]!==item.setting.showWhen:menuSettings[item.setting.key]===item.setting.hideWhen);
 let drawnCurrent=false;
 // The rule the role menu already uses (a link with its own query or hash beats a page matched by id), for the drawn items that ask
 // for it with "match":"exact": e.g. pharmacy Settings (?view=settings) is not shown as Medication Review, which has the same page.
 const drawnExact=drawn?[...drawn.sections.flatMap(section=>section.items),...(drawn.after??[])].find(item=>(item.match==="exact"||/[?#]/.test(item.href??""))&&!!item.href&&(!item.area||canOpen(item.area))&&usable(item.href,item.href)&&linkActive(item.href))?.en??null:null;
 const drawnItem=(item:DrawnItem)=>{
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
 const drawnSections=drawn?drawn.sections.map((section,index)=>({key:section.en??"section-"+index,label:section[lang],gap:section.gap??(section.en?6:1),items:section.items.flatMap(drawnItem)})).filter(section=>section.items.length>0):[];
 // Items drawn below Help, shown by the same rule (hidden when this session may open none of their pages).
 const drawnAfter=drawn?.after?.flatMap(drawnItem)??[];
 // French sessions: the browser tab names the open drawn menu item in French when the page's own title is still English (handover 18 December).
 const drawnActiveLabel=[...drawnSections.flatMap(section=>section.items),...drawnAfter].find(item=>item.active)?.label??null;
 useEffect(()=>{
  if(lang!=="fr"||!drawnActiveLabel)return;
  const timer=window.setTimeout(()=>{if(!document.title.includes(drawnActiveLabel))document.title=drawnActiveLabel+" · Medicuria";},0);
  return()=>window.clearTimeout(timer);
 },[lang,drawnActiveLabel,currentHref]);
 // Sections of the drawings: the designed menu's own sections, else those of the designed menu this job behaves as; otherwise one "Workspace" label.
 const sectionPlan=effectiveRoleKey?MENU_SECTIONS[effectiveRoleKey]??MENU_SECTIONS[dashboardProfile(effectiveRoleKey)??""]:undefined;
 const menuSections=sectionPlan?[
  ...sectionPlan.map(section=>({key:section.en,label:section[lang],items:section.groups.flatMap(name=>roleMenu.filter(item=>item.key===name))})),
  {key:"other",label:t.otherWork,items:roleMenu.filter(item=>!sectionPlan.some(section=>section.groups.includes(item.key)))},
 ].filter(section=>section.items.length>0):[{key:"workspace",label:t.workspace,items:roleMenu}];
 // Count on the menu group that holds the critical-result acknowledgement page, read only when that page is on this session's menu.
 const criticalGroup=drawn?drawnSections.flatMap(section=>section.items).find(item=>item.count)?.key??null:roleMenu.find(item=>item.items.some(page=>page.id===CRITICAL_RESULTS_SCREEN))?.key??null;
 const [criticalCount,setCriticalCount]=useState<number|null>(null);
 useEffect(()=>{
  if(!criticalGroup){setCriticalCount(null);return;}
  let live=true;
  // A failed read shows no count (never zero): the results page itself says what failed and offers "Try again".
  fetch(CRITICAL_RESULTS_API,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(res=>res.ok?res.json():null)
   .then((body:{notifications?:{status?:string}[]}|null)=>{if(live)setCriticalCount(Array.isArray(body?.notifications)?body.notifications.filter(n=>n.status==="OPEN"||n.status===""||n.status==null).length:null);})
   .catch(()=>{if(live)setCriticalCount(null);});
  return()=>{live=false;};
 },[criticalGroup,pathname,activeScope]);
 // Count on the drawn Prescription Queue item: read only when that item is on this session's drawn menu. A failed read shows no count (never zero).
 const queueGroup=drawn?drawnSections.flatMap(section=>section.items).find(item=>item.queue)?.key??null:null;
 const [queueCount,setQueueCount]=useState<number|null>(null);
 useEffect(()=>{
  if(!queueGroup){setQueueCount(null);return;}
  let live=true;
  fetch(PHARMACY_QUEUE_API,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(res=>res.ok?res.json():null)
   .then((body:unknown)=>{if(live)setQueueCount(Array.isArray(body)?body.length:null);})
   .catch(()=>{if(live)setQueueCount(null);});
  return()=>{live=false;};
 },[queueGroup,pathname,activeScope]);
 // The role navigation context includes all permitted pages, including workspace tabs.
 const menuRoutes=roleMenu.flatMap(item=>item.items.map(page=>page.href)).join(" ");
 const sidebarRoutes=useMemo(()=>menuRoutes?menuRoutes.split(" "):[],[menuRoutes]);

 const homePath=shell==="platform"?"/platform":"/workforce";
 // A drawn menu may name its own My work address (drawings 18 and 21 carry ?role= to the drawn role's home).
 const home=shell==="workforce"&&drawn?.home.href?drawn.home.href:shell==="workforce"&&state.identityReady&&roleArea?roleHomePath(roleArea)+"#app-content":homePath;
 const onHome=currentPath===homePath||!!selectedHome;
 const homeLabel=drawn?drawn.home[lang]:useRoleMenu?t.myWork:t.home;
 const HomeIcon=drawn?DRAWN_ICONS[drawn.home.icon]??Home:Home;
 // Top bar: the hospital and the role's own work area, the same on every page (UI rules 1.3).
 const roleGroup=roleArea?catalog.groups.find(group=>group.modules.some(module=>module.id===roleArea)):undefined;
 const area=shell==="platform"?t.platform:roleArea==="management"?t.management:roleArea==="programmes"?t.programmes:roleArea==="M28"?t.analytics:roleGroup?.id==="platform"?t.administration:roleGroup?.[lang]??t.workforce;
 // Breadcrumb: the role home, the open menu group (or the work area for a page outside the role menu), then the page.
 const openGroup=roleMenu.find(item=>item.active);
 const page=activeScreenId?SCREEN_INDEX.get(activeScreenId)?.[lang]:undefined;
 // The signed-in person's own pages (profile, preferences, help) belong to the profile menu, not to a work area: no sidebar entry,
 // "My profile" in the breadcrumb and one tab row for the three. The addresses stay the registered ones.
 const profilePath="/workforce/my-profile";
 const onProfile=currentPath===profilePath;
 const accountPage=shell==="workforce"&&(onProfile||(!!activeScreenId&&ACCOUNT_SCREENS.includes(activeScreenId)));
 const accountTabs=accountPage?[
  {id:"my-profile",label:t.myProfile,href:profilePath,active:onProfile,icon:CircleUserRound},
  ...ACCOUNT_SCREENS.flatMap(id=>{const screen=SCREEN_INDEX.get(id);return screen?[{id,label:id==="G-S06"?t.preferences:t.help,href:screen.route,active:id===activeScreenId,icon:id==="G-S06"?Settings:CircleHelp}]:[];}),
 ]:[];
 const parent=openGroup?.label??currentModule?.[lang]??(inProgrammes?t.programmes:undefined);
 const trail:Crumb[]=onHome?[{label:homeLabel,current:true}]
  :accountPage?[{label:homeLabel,href:home},onProfile?{label:t.myProfile,current:true}:{label:t.myProfile,href:profilePath},...(!onProfile&&page?[{label:page,current:true}]:[])]
  :[{label:homeLabel,href:home},...(parent&&parent!==page?[{label:parent,current:!page}]:[]),...(page?[{label:page,current:true}]:[])];
 // Top-level horizontal workspace tabs for the active clinical workflow or multi-screen work area.
 // The patient's own page (clinical workspace) opens clean: its eight tabs are the page's navigation, so no row of sibling screen links above it.
 const ownPage=!!activeScreenId&&OWN_NAVIGATION_SCREENS.includes(activeScreenId);
 const workspaceTabs=ownPage?[]:accountPage?accountTabs:openGroup&&openGroup.items.length>1
  ?openGroup.items
  :!onHome&&!openGroup&&currentModule&&currentModule.screens.length>1
   ?currentModule.screens.map(screen=>({
    id:screen.id,
    label:screen[lang],
    href:screen.route,
    active:screen.id===activeScreenId,
    icon:roleItemIcon(screen.en)??MODULE_ICONS[currentModule.id]??FileText,
   }))
   :[];
 const workspaceTabsLabel=accountPage?t.myProfile:openGroup?.label??currentModule?.[lang]??t.areaPages;
 const activeTabRef=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{
  activeTabRef.current?.scrollIntoView({block:"nearest",inline:"nearest"});
 },[activeScreenId]);

 // Global Ctrl+K patient and screen search; available for signed-in workforce and platform sessions.
 const searchHref=shell==="workforce"&&state.signedIn&&isNavigableStatus(state.statuses.M01)?SCREEN_INDEX.get("M01-S01")?.route??null:null;
 const searchableScreens=useMemo<SearchableScreen[]>(()=>workAreas.flatMap(g=>g.modules.flatMap(m=>m.screens.map(s=>({id:s.id,label:s[lang],moduleLabel:m[lang],route:s.route})))),[workAreas,lang]);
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
 // The signed-in person's own staff record (GET /api/hr/proxy/me/profile, the read of "My profile"): name, department and position. The sign-in token
 // names the account, which for job sign-ins is only the job ("Doctor"); without a linked staff record the bar keeps that name and the work area.
 const [me,setMe]=useState<{name:string|null;title:string|null;department:string|null}|null>(null);
 useEffect(()=>{
  if(shell!=="workforce"||!state.signedIn){setMe(null);return;}
  const control=new AbortController();
  fetch("/api/hr/proxy/me/profile",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:control.signal})
   .then(res=>res.ok?res.json():null)
   .then((body:{linked?:boolean;employment?:{givenName?:unknown;familyName?:unknown;positionTitle?:unknown;departmentName?:unknown}}|null)=>{
    if(control.signal.aborted)return;
    const record=body?.linked?body.employment:undefined;
    const text=(value:unknown)=>typeof value==="string"&&value.trim()?value.trim():null;
    const name=record?[text(record.givenName),text(record.familyName)].filter(Boolean).join(" "):"";
    setMe(record?{name:name||null,title:text(record.positionTitle),department:text(record.departmentName)}:null);
   })
   .catch(()=>{if(!control.signal.aborted)setMe(null);});
  return()=>control.abort();
 },[shell,state.signedIn,activeScope]);
 // Top bar: the hospital over the person's department (else the work area); the person's name over the job title of this sign-in's menu
 // (else their position), once, when the name already is the title.
 // A drawing that names the line under the hospital (cashier, billing officer, finance manager) shows its words; the hospital and seal stay the profile's.
 const place=drawn?.place?.[lang]??me?.department??area;
 const drawnBar=drawn?.bar??null;
 const searchHint=drawn?.searchText?.[lang]??t.searchDrawn;
 // Reception types in the bar itself: Enter opens Patients filtered by the words. Ctrl + K keeps the quick search over patients and screens.
 const findPatients=(words:string)=>{
  const q=words.trim(),to="/workforce?desk=patients"+(q?"&q="+encodeURIComponent(q):"");
  setCurrentHref(to);setOpen(false);router.push(to);
 };
 const personName=me?.name??staffTitle(state.user,lang);
 // The drawings' avatar shows the person's initials (two letters of the name; a demo account's SYNTHETIC marker is not a name).
 const initials=state.signedIn&&me?.name?me.name.split(/\s+/).filter(word=>/^\p{L}/u.test(word)&&word!=="SYNTHETIC").slice(0,2).map(word=>word[0]!.toUpperCase()).join(""):"";
 const menuTitle=effectiveRoleKey?ROLE_MENUS[effectiveRoleKey]?.name??null:null;
 const jobTitle=menuTitle?(lang==="fr"?JOB_TITLES.find(card=>card.menu===effectiveRoleKey&&card.en===menuTitle)?.fr??staffTitle(menuTitle,"fr"):menuTitle):null;
 const titleLine=jobTitle&&jobTitle!==personName?jobTitle:me?.title&&me.title!==personName?me.title:null;
 const receptionist=useMemo(()=>reception?{name:personName,job:titleLine}:null,[reception,personName,titleLine]);
 const helpHref=SCREEN_INDEX.get("G-S11")?.route??null;
 // What the open workbenches hold is cleared before the session ends, by sign-out and by the lock screen alike.
 const forgetSession=()=>{try{sessionStorage.removeItem(SCOPE_STORE);document.cookie=ROLE_HINT_COOKIE+"=; Path=/; Max-Age=0; SameSite=Strict";window.dispatchEvent(new CustomEvent("medicuria:session-reset"));}catch{/* storage unavailable */}};
 // Screen lock (doctor and nurse drawings): the lock button and the idle timer cover the screen and keep the sign-in; the person's own
 // PIN unlocks it (checked by the staff sign-in service). Where that is not configured, the button falls back to the session-lock screen.
 const [locked,setLocked]=useState(false);
 const [lockSettings,setLockSettings]=useState<{unlockTries:number;idleMinutes:number}|null>(null);
 const [lockName,setLockName]=useState<string|null>(null);
 useEffect(()=>{if(lockMarkerPresent(document.cookie)){setLocked(true);try{setLockName(sessionStorage.getItem(LOCK_NAME_STORE));}catch{/* storage unavailable */}}},[]);
 const lockable=shell==="workforce"&&(state.signedIn||locked);
 useEffect(()=>{
  if(!lockable)return;
  let live=true;
  fetch(SCREEN_LOCK_ROUTE,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(res=>res.ok?res.json():null)
   .then((body:{unlockTries?:number;idleMinutes?:number}|null)=>{if(live)setLockSettings(body&&Number.isInteger(body.unlockTries)&&Number.isInteger(body.idleMinutes)?{unlockTries:body.unlockTries!,idleMinutes:body.idleMinutes!}:null);})
   .catch(()=>{if(live)setLockSettings(null);});
  return()=>{live=false;};
 },[lockable,activeScope]);
 const lockScreen=async()=>{
  setProfileOpen(false);
  try{sessionStorage.setItem(LOCK_NAME_STORE,personName);}catch{/* storage unavailable */}
  try{
   const res=await fetch(SCREEN_LOCK_ROUTE,{method:"POST",credentials:"same-origin",cache:"no-store",headers:{"Content-Type":"application/json",...csrfHeader()},body:JSON.stringify({action:"lock"})});
   if(res.ok){setLockName(personName);setLocked(true);return;}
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
  if(!idleMs)return;
  let timer=window.setTimeout(()=>void lockRef.current(),idleMs);
  const used=()=>{window.clearTimeout(timer);timer=window.setTimeout(()=>void lockRef.current(),idleMs);};
  for(const name of ACTIVITY_EVENTS)window.addEventListener(name,used,{passive:true,capture:true});
  return()=>{window.clearTimeout(timer);for(const name of ACTIVITY_EVENTS)window.removeEventListener(name,used,{capture:true});};
 },[idleMs]);
 const signOut=async()=>{
  setSignOutError(false);
  forgetSession();
  try{
   const res=await fetch("/api/operations/auth/logout",{method:"POST",headers:csrfHeader(),credentials:"same-origin",cache:"no-store"});
   if(res.ok){window.location.href="/";return;}
  }catch{/* reported below */}
  setSignOutError(true);
 };
 signOutRef.current=signOut;
 // Workforce / Platform switch: in the profile menu for a signed-in user, in the bar otherwise.
 const workforceHome=shell==="workforce"?home:"/workforce";
 const spaces=<nav className={styles.spaces} aria-label={t.spaces}>
  <Link href={workforceHome} onClick={event=>navigateIntent(event,workforceHome)} aria-current={shell==="workforce"?"page":undefined}><Users size={20} aria-hidden="true"/>{t.workforce}</Link>
  <Link href="/platform" onClick={event=>navigateIntent(event,"/platform")} aria-current={shell==="platform"?"page":undefined}><Settings size={20} aria-hidden="true"/>{t.platform}</Link>
 </nav>;
 const showAreas=drawn?allAreasOpen&&drawn.allAreas!==false:!useRoleMenu||allAreasOpen;
 // Pages the drawn sidebar does not list stay reachable: All work areas (account menu) opens the work areas under the drawn menu; search finds them too.
 // A drawn menu marked total (the doctor's, role-nav.json drawn.R01) takes the All work areas entry away as well; every other drawn menu keeps it in the account menu only, never on the sidebar (tests/unified_workspace_navigation.test.mjs).
 const canListAreas=!drawn?.total&&(workAreas.length>0||programmes&&roleArea!=="programmes")&&drawn?.allAreas!==false;
 const programmesLink=programmes&&<Link href="/workforce/programmes" onClick={event=>navigateIntent(event,"/workforce/programmes")} title={t.programmes} aria-current={inProgrammes&&!openGroup?"page":undefined}><HeartHandshake size={20} aria-hidden="true"/><span>{t.programmes}</span></Link>;
 // CSS-05: the connection state is told by its word and by the icon's shape (Wifi or WifiOff), never by colour alone.
 const connectionIcon=online?<Wifi size={20} aria-hidden="true"/>:<WifiOff size={20} aria-hidden="true"/>;
 // The connection chip opens the offline work status (queued changes, conflicts) wherever the session may use it.
 const offlineHref=shell==="workforce"&&state.signedIn&&isNavigableStatus(state.statuses.M38)?SCREEN_INDEX.get("M38-S01")?.route??null:null;
 // Icon rail (1024 to 1279 px): the focused or hovered row's label shows as a tooltip beside the rail; this records where the row is.
 const placeRailTip=(event:{target:EventTarget})=>{const row=(event.target as HTMLElement).closest?.("a,button");if(row instanceof HTMLElement){const box=row.getBoundingClientRect();row.style.setProperty("--tip-top",(box.top+box.height/2)+"px");}};
 return <div className={styles.shell} lang={lang} data-rail-expanded={railExpanded||undefined} data-screen-locked={locked||undefined} data-drawn-bar={drawnBar?"":undefined} data-drawn-role={drawn?.role} data-drawn-set={drawn?.set} style={{"--nav-top":headerHeight+"px"} as CSSProperties}>
  {locked&&<ScreenLock lang={lang} personName={state.signedIn?personName:lockName} personJob={state.signedIn?titleLine:null} idleMinutes={lockSettings?.idleMinutes??null} hospital={{name:facility.hospitalName,city:facility.city,address:facility.address,phone:facility.phone,sealMediaType:facility.sealMediaType,sealBase64:facility.sealBase64}}
   onUnlocked={()=>{setLocked(false);try{sessionStorage.removeItem(LOCK_NAME_STORE);}catch{/* storage unavailable */}router.refresh();}}
   onSignedOut={()=>{forgetSession();try{sessionStorage.removeItem(LOCK_NAME_STORE);}catch{/* storage unavailable */}window.location.href="/";}}/>}
  <a className={styles.skip} href="#app-content">{t.skip}</a>
  <header ref={headerRef} data-shell-header className={styles.top}>
   {state.signedIn&&<button ref={menuButton} type="button" className={styles.menu} aria-expanded={open} aria-controls="app-sidebar" onClick={()=>setOpen(v=>!v)}>{open?<X size={20} aria-hidden="true"/>:<Menu size={20} aria-hidden="true"/>}{open?t.closeMenu:t.menu}</button>}
   {/* Drawings: the MEDICURIA wordmark, a divider, then the hospital seal with the hospital over the department (hospital profile and staff record). */}
   {(!drawnBar||drawnBar.topBrand)&&<Link className={styles.brand} href={home} onClick={event=>navigateIntent(event,home)} aria-label={drawn?.brand?"Medicuria "+drawn.brand[lang]:"Medicuria"} data-drawn-brand={drawn?.brand?"":undefined}>{drawn?.brand&&<span className={styles.brandMark} aria-hidden="true">{createElement(DRAWN_ICONS[drawn.brand.icon]??Microscope,{size:34})}</span>}{drawnShell?/* eslint-disable-line @next/next/no-img-element -- a data image, nothing to optimise */<img className={styles.drawnLogo} src={DRAWN_LOGO} alt="" width={204} height={45}/>
    :<span className={styles.wordmark} aria-hidden="true">MEDICURIA{drawn?.brand&&<> <span className={styles.wordmarkSuffix}>{drawn.brand[lang]}</span></>}</span>}</Link>}
   {state.signedIn&&!drawnBar&&<span className={styles.barRule} aria-hidden="true" data-bar-rule/>}
   {state.signedIn&&!drawnBar&&<p className={styles.place} data-shell-place>{hospital?<Seal hospitalName={facility.hospitalName} city={facility.city} sealMediaType={facility.sealMediaType} sealBase64={facility.sealBase64} size={48} id="bar-seal" className={styles.placeSeal}/>:<Building2 size={37} aria-hidden="true"/>}<span>{hospital?<><strong>{hospital}</strong><span data-shell-department>{place}</span></>:<strong data-shell-department>{place}</strong>}</span></p>}
   {/* The pharmacy drawing's search: one wide box with the search words and a barcode button. No scanner is connected yet, so the button says why. */}
   {state.signedIn&&drawnBar&&<div className={styles.barSearch} data-drawn-search><button type="button" className={styles.barSearchOpen} onClick={()=>setSearchOpen(true)} data-shell-search title={drawnBar.search[lang]} aria-label={drawnBar.search[lang]} aria-haspopup="dialog"><Search size={24} aria-hidden="true"/><span>{drawnBar.search[lang]}</span></button>{drawnBar.scan&&drawnBar.scanEvent&&<button type="button" className={styles.barScan} aria-label={drawnBar.scan[lang]} title={drawnBar.scan[lang]} aria-haspopup="dialog" data-shell-scan onClick={()=>window.dispatchEvent(new Event(SHELL_SCAN_EVENT))}><QrCode size={24} aria-hidden="true"/></button>}{drawnBar.scan&&!drawnBar.scanEvent&&<button type="button" className={styles.barScan} aria-disabled="true" aria-label={drawnBar.scan[lang]+". "+t.scanSoon} title={t.scanSoon} data-shell-scan onClick={event=>event.preventDefault()}><Barcode size={30} aria-hidden="true"/></button>}</div>}
   {state.signedIn&&reception&&searchHref&&<form className={styles.search} role="search" onSubmit={event=>{event.preventDefault();findPatients(String(new FormData(event.currentTarget).get("q")??""));}} data-shell-search><Search size={22} aria-hidden="true"/><input name="q" type="search" className={styles.searchType} placeholder={searchHint} aria-label={searchHint} autoComplete="off"/><kbd>Ctrl + K</kbd></form>}
   {state.signedIn&&!drawnBar&&!(reception&&searchHref)&&<button type="button" className={styles.search} onClick={()=>setSearchOpen(true)} data-shell-search title={searchHint} aria-label={searchHint} aria-haspopup="dialog"><Search size={22} aria-hidden="true"/>{drawn?.searchText?<span>{searchHint}</span>:<><span className={styles.searchLong}>{t.searchDrawn}</span><span className={styles.searchShort} aria-hidden="true">{t.searchShort}</span></>}<kbd>Ctrl + K</kbd></button>}
   {state.signedIn&&!drawnBar&&(offlineHref
    ?<Link className={styles.online} data-online={online} href={offlineHref} onClick={event=>navigateIntent(event,offlineHref)} title={t.offlineWork}><span aria-hidden="true"/><span role="status"><span className={styles.onlineWord}>{t.server}{connectionWord}</span></span><span className="visually-hidden">. {t.offlineWork}</span></Link>
    :<p className={styles.online} data-online={online} role="status"><span aria-hidden="true"/><span className={styles.onlineWord}>{t.server}{connectionWord}</span></p>)}
   {/* A generic top-bar action slot: a page portals its drawn top-bar action here (6-laboratory.html: "Scan barcode"). */}
   {state.signedIn&&<div id="shell-topbar-actions" className={styles.topActions} data-shell-topbar-actions/>}
   <div className={state.signedIn?styles.controls+" "+styles.tools:styles.controls}>
    {!drawnBar&&<details ref={langRef} className={styles.langMenu} data-bar-lang={state.signedIn||undefined} open={langOpen} onToggle={event=>setLangOpen(event.currentTarget.open)}>
     <summary aria-label={t.lang}>{lang.toUpperCase()}<ChevronDown size={16} aria-hidden="true"/></summary>
     <div role="group" aria-label={t.lang} className={styles.lang}>
      <button type="button" lang="en" aria-pressed={lang==="en"} onClick={()=>{change("en");setLangOpen(false);}}>{t.english}</button>
      <button type="button" lang="fr" aria-pressed={lang==="fr"} onClick={()=>{change("fr");setLangOpen(false);}}>{t.french}</button>
     </div>
    </details>}
    {state.signedIn&&!drawnBar&&<button type="button" className={styles.barIcon} onClick={()=>void lockScreen()} aria-label={t.lock} title={t.lock} data-shell-lock data-lock-fallback={lockHref??undefined}><Lock size={24} aria-hidden="true"/></button>}
    {notificationsHref&&<NotificationBell key={activeScope} href={notificationsHref} lang={lang} scopeKey={activeScope} onNavigate={href=>setCurrentHref(href)} reception={reception}/>}
    {state.signedIn&&notificationsHref&&!drawnBar&&<span className={styles.barRule+" "+styles.afterBell} aria-hidden="true" data-bar-rule/>}
    {/* The pharmacy drawing's hospital button: the hospital of the profile. Only one hospital is set up for an account, so it changes nothing and says so. */}
    {state.signedIn&&drawnBar?.hospitalPicker&&hospital&&<button type="button" className={styles.hospitalPick} aria-disabled="true" aria-label={t.hospitalWord+": "+hospital+". "+t.oneHospital} title={t.oneHospital} data-shell-hospital onClick={event=>event.preventDefault()}><Hospital size={28} aria-hidden="true"/><span>{hospital}</span><ChevronDown size={16} aria-hidden="true"/></button>}
    {state.signedIn
     ?<details ref={profileRef} className={styles.profile} data-shell-profile open={profileOpen} onToggle={event=>setProfileOpen(event.currentTarget.open)}>
       <summary><span className={styles.avatar} aria-hidden="true" data-drawn-avatar={drawnBar?"":undefined} data-initials={!drawnBar&&!drawnShell&&initials?"":undefined}>{drawnBar||drawnShell?<User size={drawnShell?27:28}/>:initials||AVATAR}</span><span className="visually-hidden">{t.account}: </span><span className={styles.profileText}><span className={styles.profileName}>{personName}</span>{titleLine&&<span className={styles.profileTitle} data-shell-job-title>{titleLine}</span>}</span><ChevronDown size={21} aria-hidden="true"/></summary>
       <div className={styles.profileMenu}>
        <p className={styles.profileWho}><span>{t.user} <strong>{personName}</strong></span>{titleLine?<span>{titleLine}</span>:null}{hospital?<span>{hospital}</span>:null}</p>
        <ul>
         {shell==="workforce"&&<li><Link href="/workforce/my-profile" onClick={event=>navigateIntent(event,"/workforce/my-profile")}><CircleUserRound size={20} aria-hidden="true"/>{t.myProfile}</Link></li>}
         {preferencesHref&&<li><Link href={preferencesHref} onClick={event=>navigateIntent(event,preferencesHref)}><Settings size={20} aria-hidden="true"/>{t.preferences}</Link></li>}
         {helpHref&&<li><Link href={helpHref} onClick={event=>navigateIntent(event,helpHref)}><CircleHelp size={20} aria-hidden="true"/>{t.help}</Link></li>}
         {drawn&&drawn.allAreas!==false&&canListAreas&&<li><button type="button" className={styles.profileMenuAction} aria-expanded={allAreasOpen} aria-controls="app-sidebar" data-shell-all-areas onClick={()=>{setProfileOpen(false);setAllAreasOpen(v=>!v);}}><LayoutGrid size={20} aria-hidden="true"/>{allAreasOpen?t.hideAreas:t.allAreas}</button></li>}
         <li><button type="button" className={styles.profileMenuAction} onClick={()=>{setProfileOpen(false);setShortcutsOpen(true);}}><Keyboard size={20} aria-hidden="true"/>{t.shortcuts}</button></li>
         {DARK_THEME_PREVIEW&&<li><button type="button" className={styles.profileMenuAction} onClick={toggleThemePreview}>{themePreview==="dark"?<Sun size={20} aria-hidden="true"/>:<Moon size={20} aria-hidden="true"/>}{themePreview==="dark"?t.themeDarkOn:t.themeLightOn}</button></li>}
         {drawnBar&&offlineHref&&<li><Link href={offlineHref} onClick={event=>navigateIntent(event,offlineHref)} data-shell-offline-menu>{connectionIcon}{t.offlineWork}</Link></li>}
         <li><button type="button" className={styles.profileMenuAction} data-shell-signout-menu onClick={()=>{setProfileOpen(false);void signOut();}}><LogOut size={20} aria-hidden="true"/>{t.signOut}</button></li>
        </ul>
        {/* Phones: below 768 px the connection state is said here in words; below 480 px the lock moves here, below 360 px language too. */}
        {/* The pharmacy drawing has no language, lock or server state in its bar: here they stay reachable at every width (data-drawn-bar). */}
        <p className={styles.menuConnection} data-online={online} role={drawnBar?"status":undefined}>{connectionIcon}{drawnBar?<span>{t.server}{connectionWord}</span>:<span>{t.connection}: {online?t.online:t.offline}</span>}</p>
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
  </header>
  <div className={styles.body}>
   {open&&<div className={styles.backdrop} onClick={()=>{setOpen(false);focusMenu();}} aria-hidden="true"/>}
   <aside id="app-sidebar" data-shell-sidebar className={styles.sidebar} data-open={open||undefined} aria-label={t.sidebar} onFocus={placeRailTip} onMouseOver={placeRailTip}>
    <div className={styles.sideBrand} aria-hidden="true" data-drawn-logo={drawnBar?.sideLogo?"":undefined}><Logo height={drawnBar?.sideLogo?44:34} reversed/></div>
    {state.signedIn&&<button type="button" className={styles.railToggle} aria-expanded={railExpanded} aria-label={railExpanded?t.collapseRail:t.expandRail} title={railExpanded?t.collapseRail:t.expandRail} onClick={()=>setRailExpanded(v=>!v)}>{railExpanded?<ChevronLeft size={20} aria-hidden="true"/>:<ChevronRight size={20} aria-hidden="true"/>}<span>{railExpanded?t.collapseRail:t.expandRail}</span></button>}
    {state.signedIn&&<nav aria-label={t.nav}>
     <Link ref={firstLink} className={styles.homeLink} href={home} onClick={event=>navigateIntent(event,home)} title={homeLabel} aria-current={(onHome||!!drawn?.home.href&&linkActive(drawn.home.href))&&!(drawn&&drawnCurrent)?"page":undefined}><HomeIcon size={20} aria-hidden="true"/><span>{homeLabel}</span></Link>
     {/* The drawn sidebar of this job: only the drawn sections, items and order. */}
     {drawn&&<div data-role-menu={effectiveRoleKey} data-drawn-menu>{drawnSections.map(section=><div key={section.key} data-menu-section={section.key} style={gapStyle("--section-gap",section.gap)}>{section.label&&<p className={styles.sideLabel}>{section.label}</p>}
      <ul>{section.items.map(item=>{const count=item.count&&criticalCount?criticalCount:item.queue&&queueCount?queueCount:0;const shown=item.queue&&count>=PHARMACY_QUEUE_CAP?PHARMACY_QUEUE_CAP+"+":String(count);return <li key={item.key} style={gapStyle("--item-gap",item.gap)}><Link href={item.href} onClick={event=>navigateIntent(event,item.href)} title={item.label} aria-current={item.active?"page":undefined}><item.icon size={20} aria-hidden="true"/><span data-text={item.label}>{item.label}{count>0&&<span className="visually-hidden">, {shown} {item.queue?t.queueWaiting:t.criticalWaiting}</span>}</span>{count>0&&<b className={item.queue?styles.navBadge+" "+styles.navBadgePill:styles.navBadge} aria-hidden="true" data-nav-count>{shown}</b>}</Link></li>;})}</ul></div>)}</div>}
     {/* Flat single-level role menu: workflow pages render as top-level horizontal tabs in the workspace pane. */}
     {!drawn&&useRoleMenu&&<div data-role-menu={effectiveRoleKey}>{menuSections.map(section=><div key={section.key} data-menu-section={section.key}><p className={styles.sideLabel}>{section.label}</p>
      <ul>{section.items.map(item=>{const count=item.key===criticalGroup&&criticalCount?criticalCount:0;return <li key={item.key}><Link href={item.href} onClick={event=>navigateIntent(event,item.href)} title={item.label} aria-current={item.active?"page":undefined}>{labRole&&LAB_MENU_ICONS[item.key]?createElement(LAB_MENU_ICONS[item.key],{size:20,"aria-hidden":true}):<item.icon size={20} aria-hidden="true"/>}<span data-text={item.label}>{item.label}{count>0&&<span className="visually-hidden">, {count} {t.criticalWaiting}</span>}</span>{count>0&&<b className={styles.navBadge} aria-hidden="true" data-nav-count>{count}</b>}</Link></li>;})}</ul></div>)}
      {roleArea==="programmes"&&programmesLink}</div>}
     {(drawn?allAreasOpen&&drawn.allAreas!==false:useRoleMenu)&&canListAreas&&<button type="button" className={styles.allAreasToggle} aria-expanded={allAreasOpen} title={allAreasOpen?t.hideAreas:t.allAreas} onClick={()=>setAllAreasOpen(v=>!v)}><LayoutGrid size={20} aria-hidden="true"/><span>{allAreasOpen?t.hideAreas:t.allAreas}</span></button>}
     {showAreas&&workAreas.map(group=>{
      const AreaIcon=AREA_ICONS[group.id]??LayoutGrid;
      return <div key={group.id} data-work-area={group.id}>
       <p className={styles.sideLabel}>{group[lang]}</p>
       <ul>{group.modules.map(module=>{
        const ModuleIcon=MODULE_ICONS[module.id]??AreaIcon;
        const activeModule=module.id===currentModule?.id&&!openGroup;
        const destination=(activeModule?module.screens.find(screen=>screen.id===activeScreenId):null)?.route??module.screens[0].route;
        return <li key={module.id}><Link href={destination} onClick={event=>navigateIntent(event,destination)} title={module[lang]} aria-current={activeModule?"page":undefined}><ModuleIcon size={20} aria-hidden="true"/><span>{module[lang]}</span></Link></li>;
       })}</ul>
      </div>;
     })}
     {showAreas&&roleArea!=="programmes"&&programmesLink}
     {!drawn&&!useRoleMenu&&workAreas.length===0&&!programmes&&<p className={styles.navHint}>{t.noAreas}</p>}
     {shell==="workforce"&&helpHref&&(!drawn||drawn.help)&&<div className={styles.sideFoot} data-drawn-foot={drawn?true:undefined} style={gapStyle("--item-gap",drawn?.helpGap)}><Link href={helpHref} onClick={event=>navigateIntent(event,helpHref)} title={t.help} aria-current={activeScreenId==="G-S11"?"page":undefined} data-shell-help><CircleHelp size={20} aria-hidden="true"/><span>{t.help}</span></Link></div>}
     {drawn&&drawnAfter.length>0&&<div data-menu-section="after" data-drawn-after><ul>{drawnAfter.map(item=><li key={item.key} style={gapStyle("--item-gap",item.gap)}><Link href={item.href} onClick={event=>navigateIntent(event,item.href)} title={item.label} aria-current={item.active?"page":undefined}><item.icon size={20} aria-hidden="true"/><span>{item.label}</span></Link></li>)}</ul></div>}
    </nav>}
    {/* Reception and the nurse on a phone: the drawn navy bar holds only Menu, the logo and the bell, so everything else of the top bar is here, in the opened menu. */}
    {state.signedIn&&drawnShell&&<div className={styles.phoneTools} data-phone-tools>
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
       Reception's and the nurse's drawings have their phone bar at the top instead (app-shell.module.css, data-drawn-role). */}
   {state.signedIn&&drawn&&!drawnShell&&<nav className={styles.mbar} aria-label={lang==="fr"?"Menu du téléphone":"Phone menu"} data-shell-mbar>
    <Link href={home} onClick={event=>navigateIntent(event,home)} aria-current={(onHome||!!drawn?.home.href&&linkActive(drawn.home.href))&&!drawnCurrent?"page":undefined}><HomeIcon size={21} aria-hidden="true"/><span>{homeLabel}</span></Link>
    {(()=>{const second=drawnSections.flatMap(section=>section.items)[0];return second?<Link href={second.href} onClick={event=>navigateIntent(event,second.href)} aria-current={second.active?"page":undefined}><second.icon size={21} aria-hidden="true"/><span>{second.label}</span></Link>:null;})()}
    <button ref={barMenuButton} type="button" aria-expanded={open} aria-controls="app-sidebar" onClick={()=>setOpen(v=>!v)}>{open?<X size={21} aria-hidden="true"/>:<Menu size={21} aria-hidden="true"/>}<span>{open?t.closeMenu:t.menu}</span></button>
   </nav>}
   {/* One page frame for the role home and every other page: breadcrumb, top-level horizontal workflow tabs, then page content. */}
   <div className={styles.content}>
    {/* The hospital seal, very faint, behind the workspace: it shows on the page background only (cards and tables are opaque), is not announced and is not printed. */}
    {/* Reception: only My work has the seal, and it draws its own (useHomeSeal); its inner pages are plain, as drawn. */}
    {state.signedIn&&onHome&&!receptionist&&<div className={styles.watermark} aria-hidden="true" data-workspace-seal><Seal hospitalName={facility.hospitalName} city={facility.city} sealMediaType={facility.sealMediaType} sealBase64={facility.sealBase64} size={480} id="workspace-seal"/></div>}
    {!onHome&&!drawn&&<nav className={styles.crumbs} aria-label={t.crumb}>
     <ol>{trail.map((crumb,i)=><li key={i}>{crumb.href?<Link href={crumb.href} onClick={event=>navigateIntent(event,crumb.href!)}>{crumb.label}</Link>:<span aria-current={crumb.current?"page":undefined}>{crumb.label}</span>}</li>)}</ol>
    </nav>}
    {workspaceTabs.length>0&&(!drawn||accountPage)&&<nav className={styles.workspaceTabs} data-workspace-tabs data-workspace-pages aria-label={workspaceTabsLabel}>
     <ul>{workspaceTabs.map(tab=><li key={tab.id}><Link ref={tab.active?activeTabRef:undefined} href={tab.href} onClick={event=>navigateIntent(event,tab.href)} aria-current={tab.active?"page":undefined}><tab.icon size={16} aria-hidden="true"/><span>{tab.label}</span></Link></li>)}</ul>
    </nav>}
    <SidebarRoutes.Provider value={sidebarRoutes}><DrawnSidebar.Provider value={!!drawn}><DrawnReception.Provider value={receptionist}><CurrentStaff.Provider value={state.signedIn?state.staffId??null:null}><main id="app-content" className={styles.main} lang={lang} tabIndex={-1} key={state.scopeKey??(state.signedIn?"unresolved-session":"signed-out")}>{children}</main></CurrentStaff.Provider></DrawnReception.Provider></DrawnSidebar.Provider></SidebarRoutes.Provider>
   </div>
  </div>
  {state.signedIn&&<GlobalSearchModal open={searchOpen} onClose={()=>setSearchOpen(false)} screens={searchableScreens} patientSearchHref={searchHref} canSearchPatients={Boolean(searchHref)} lang={lang} drawnFind={Boolean(drawnBar)} patientsDesk={reception?"/workforce?desk=patients":null} onNavigate={setCurrentHref}/>}
  {state.signedIn&&<KeyboardShortcutsModal open={shortcutsOpen} onClose={()=>setShortcutsOpen(false)} lang={lang}/>}
 </div>;
}

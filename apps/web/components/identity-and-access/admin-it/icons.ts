/** Icons of the administration and IT pages (15-administration-it.html), by the name the drawing gives them. */
import {Activity,ArrowLeft,ArrowLeftRight,ArrowRight,ArrowRightLeft,Archive,FileBadge,Ban,Bell,Book,BookA,Brain,ChartColumn,ChartLine,Check,CheckCheck,ChevronLeft,ChevronRight,CircleAlert,CircleCheck,CircleHelp,Clipboard,ClipboardCheck,Clock,CloudUpload,Copy,Database,DoorOpen,Download,Eye,FileOutput,FileText,Flag,GitMerge,Globe,HeartPulse,History,Hospital,House,IdCard,Info,KeyRound,LifeBuoy,Link,List,ListChecks,Loader,Lock,LockOpen,LogOut,MailWarning,MapPin,Menu,Merge,MessageSquare,MonitorSmartphone,Network,Paperclip,PenLine,Pencil,Phone,Pill,Play,PlugZap,Plus,Printer,RefreshCw,Repeat,Rocket,Search,Send,Server,ServerOff,Settings,Share2,ShieldCheck,Siren,SquarePlus,TestTube,Trash2,TriangleAlert,Truck,Undo2,Unlink,UserCheck,UserX,Users,Waypoints,WifiOff,Wrench,X,ShieldEllipsis,Smartphone,type LucideIcon} from "lucide-react";

/** The drawing's Tabler icon names, as the app's Lucide icons of the same meaning (one icon set, one stroke width). */
const MAP:Record<string,LucideIcon>={
 "activity":Activity,"alert-circle":CircleAlert,"alert-triangle":TriangleAlert,"archive":Archive,"arrow-back-up":Undo2,"arrows-exchange":ArrowLeftRight,"arrows-join":Merge,"ban":Ban,"bell":Bell,
 "book":Book,"brain":Brain,"building-bridge":Network,"building-hospital":Hospital,"certificate":FileBadge,"chart-bar":ChartColumn,"chart-line":ChartLine,"check":Check,"checklist":ListChecks,
 "checks":CheckCheck,"checkup-list":ClipboardCheck,"circle-check":CircleCheck,"clock":Clock,"cloud-upload":CloudUpload,"copy":Copy,"database":Database,"database-off":ServerOff,
 "device-heart-monitor":HeartPulse,"device-mobile-off":Smartphone,"devices":MonitorSmartphone,"door-exit":DoorOpen,"download":Download,"eye":Eye,"file-export":FileOutput,"file-text":FileText,
 "flag":Flag,"git-merge":GitMerge,"heartbeat":HeartPulse,"help-circle":CircleHelp,"history":History,"home":House,"id-badge":IdCard,"key":KeyRound,"lifebuoy":LifeBuoy,"link":Link,
 "list-details":List,"lock":Lock,"logout":LogOut,"mail-exclamation":MailWarning,"map-pin":MapPin,"menu-2":Menu,"message-2":MessageSquare,"paperclip":Paperclip,"pencil":Pencil,"phone":Phone,
 "pill":Pill,"player-play":Play,"plug-connected":PlugZap,"plus":Plus,"printer":Printer,"refresh":RefreshCw,"repeat":Repeat,"rocket":Rocket,"search":Search,"send":Send,"server":Server,
 "settings":Settings,"share":Share2,"shield-check":ShieldCheck,"shield-lock":ShieldEllipsis,"signature":PenLine,"square-plus":SquarePlus,"test-pipe":TestTube,"timeline":Waypoints,
 "transfer":ArrowRightLeft,"trash":Trash2,"truck":Truck,"unlink":Unlink,"urgent":Siren,"user-check":UserCheck,"user-x":UserX,"users":Users,"vocabulary":BookA,"wifi-off":WifiOff,
 "world":Globe,"writing":PenLine,"x":X,"lock-open":LockOpen,"tool":Wrench,"arrow-right":ArrowRight,"arrow-left":ArrowLeft,"loader":Loader,
 "chevron-left":ChevronLeft,"chevron-right":ChevronRight,"info":Info
};
export const icon=(name:string):LucideIcon=>MAP[name]??Clipboard;

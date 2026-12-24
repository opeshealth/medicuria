import {Activity,Ambulance,ArrowLeftRight,ArrowRight,Banknote,BarChart3,Bell,BellRing,Calculator,CalendarDays,Check,CheckCheck,CircleCheck,CircleDollarSign,CircleHelp,Clock,Coins,Download,DoorOpen,Eye,FileBadge,FileBarChart,FileText,Flag,Folder,GitMerge,Heart,HeartHandshake,House,IdCard,Landmark,LayoutDashboard,Link as LinkIcon,List,ListChecks,Lock,Menu,MessageSquare,MessageSquareWarning,MessagesSquare,Microscope,Network,OctagonAlert,Package,Paperclip,Pencil,PieChart,Pill,Play,Plug,Plus,Printer,ReceiptText as Receipt,RefreshCw,Scale,Search,Send,Settings,ShieldCheck,Syringe,Tags,TestTube,Thermometer,Truck,Undo2,UserPlus,Users,UsersRound,X,Merge,type LucideIcon} from "lucide-react";

/** The drawing names its icons from the Tabler set; the application uses Lucide (AGENTS.md section 6, one stroke width). */
const MAP:Record<string,LucideIcon>={
 activity:Activity,"alert-octagon":OctagonAlert,ambulance:Ambulance,"arrow-back-up":Undo2,"arrow-right":ArrowRight,"arrows-exchange":ArrowLeftRight,"arrows-join":Merge,bell:Bell,"bell-ringing":BellRing,
 "building-bank":Landmark,calculator:Calculator,"calendar-event":CalendarDays,cash:Coins,"cash-banknote":Banknote,"chart-bar":BarChart3,"chart-pie":PieChart,check:Check,checklist:ListChecks,checks:CheckCheck,
 "circle-check":CircleCheck,clock:Clock,"clock-dollar":CircleDollarSign,"door-enter":DoorOpen,download:Download,eye:Eye,"file-certificate":FileBadge,"file-invoice":Receipt,"file-text":FileText,flag:Flag,folder:Folder,
 "git-merge":GitMerge,heart:Heart,"heart-handshake":HeartHandshake,"help-circle":CircleHelp,home:House,"id-badge":IdCard,"layout-dashboard":LayoutDashboard,link:LinkIcon,list:List,lock:Lock,"menu-2":Menu,message:MessageSquare,
 "message-report":MessageSquareWarning,messages:MessagesSquare,microscope:Microscope,package:Package,paperclip:Paperclip,pencil:Pencil,pill:Pill,"player-play":Play,plug:Plug,plus:Plus,printer:Printer,"receipt-refund":Undo2,
 refresh:RefreshCw,report:FileBarChart,scale:Scale,search:Search,send:Send,settings:Settings,"shield-check":ShieldCheck,sitemap:Network,tags:Tags,temperature:Thermometer,"test-pipe":TestTube,"truck-delivery":Truck,
 "user-plus":UserPlus,users:Users,"users-group":UsersRound,vaccine:Syringe,x:X};
export const iconOf=(name:string):LucideIcon=>MAP[name]??FileText;

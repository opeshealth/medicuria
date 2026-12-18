import {
 Archive,ArrowLeftRight,ArrowRight,Banknote,Bell,BadgeCheck,BarChart3,CalendarClock,Calendar,Check,CheckCheck,ChefHat,CircleAlert,CircleCheck,CircleHelp,ClipboardList,Clock,
 Download,Eye,FileOutput,FileText,Folder,GitMerge,Hourglass,House,LayoutGrid,ListChecks,Lock,Menu,Monitor,Paperclip,Pencil,PenLine,Pill,Play,Plus,Printer,RefreshCw,Replace,
 ScanEye,ScatterChart,Search,Send,Settings,ShieldCheck,Stethoscope,TriangleAlert,Undo2,Users,Utensils,Wrench,X,FileBarChart,type LucideIcon
} from "lucide-react";

/** The drawings name Tabler icons; the app uses Lucide, one stroke width. Same meaning, same place. */
const MAP:Record<string,LucideIcon>={
 "alert-circle":CircleAlert,"alert-triangle":TriangleAlert,archive:Archive,"arrow-back-up":Undo2,"arrow-right":ArrowRight,"arrows-exchange":ArrowLeftRight,bell:Bell,
 "calendar-time":CalendarClock,calendar:Calendar,cash:Banknote,certificate:BadgeCheck,"chart-bar":BarChart3,"chart-dots":ScatterChart,check:Check,checklist:ListChecks,checks:CheckCheck,
 "chef-hat":ChefHat,"circle-check":CircleCheck,clipboard:ClipboardList,clock:Clock,"device-desktop":Monitor,download:Download,eye:Eye,"eye-check":ScanEye,"file-export":FileOutput,
 "file-text":FileText,folder:Folder,forms:FileText,"git-merge":GitMerge,"help-circle":CircleHelp,home:House,hourglass:Hourglass,"layout-grid":LayoutGrid,lock:Lock,"menu-2":Menu,
 paperclip:Paperclip,pencil:Pencil,"pill-off":Pill,"player-play":Play,plus:Plus,printer:Printer,refresh:RefreshCw,replace:Replace,report:FileBarChart,search:Search,send:Send,
 settings:Settings,"shield-check":ShieldCheck,signature:PenLine,stethoscope:Stethoscope,tool:Wrench,tray:Utensils,users:Users,x:X,
};
export function icon(name:string):LucideIcon{return MAP[name]??ArrowRight;}

/** The drawings' Tabler icon names as the Lucide icons of the same meaning (one stroke width, set by the sheet). */
import {Activity,Ambulance,ArrowLeftRight,ArrowRight,Banknote,BookOpen,Car,ChartColumn,Check,CheckCheck,CircleCheck,CircleHelp,Clipboard,ClipboardCheck,Clock,Download,Droplet,Eye,FileBadge,FileCheck,FilePlus,FileText,FlaskConical,Gavel,HeartHandshake,House,IdCard,Landmark,ListChecks,Lock,Map,Paperclip,Pencil,PhoneCall,Play,Plus,Printer,ReceiptText as Receipt,RefreshCw,Route,ScanLine,Search,Send,Settings,ShieldCheck,TestTube,Trash2,TriangleAlert,Truck,Undo2,X,Bell} from "lucide-react";
import type {LucideIcon} from "lucide-react";

const MAP:Record<string,LucideIcon>={
 "activity":Activity,"alert-triangle":TriangleAlert,"ambulance":Ambulance,"arrow-back-up":Undo2,"arrow-right":ArrowRight,"arrows-exchange":ArrowLeftRight,
 "bell":Bell,"book":BookOpen,"building-bank":Landmark,"car":Car,"cash":Banknote,"chart-bar":ChartColumn,"check":Check,"checklist":ClipboardCheck,"checks":CheckCheck,
 "circle-check":CircleCheck,"clipboard":Clipboard,"clock":Clock,"download":Download,"droplet":Droplet,"eye":Eye,"file-certificate":FileBadge,"file-check":FileCheck,
 "file-plus":FilePlus,"file-text":FileText,"flask":FlaskConical,"gavel":Gavel,"heart-handshake":HeartHandshake,"help-circle":CircleHelp,"home":House,"id-badge":IdCard,
 "list-check":ListChecks,"lock":Lock,"map-2":Map,"paperclip":Paperclip,"pencil":Pencil,"phone-call":PhoneCall,"player-play":Play,"plus":Plus,"printer":Printer,
 "receipt":Receipt,"refresh":RefreshCw,"route":Route,"scan":ScanLine,"search":Search,"send":Send,"settings":Settings,"shield-check":ShieldCheck,"test-pipe":TestTube,
 "trash":Trash2,"truck":Truck,"x":X,
};
export const iconOf=(name:string):LucideIcon=>MAP[name]??Clipboard;

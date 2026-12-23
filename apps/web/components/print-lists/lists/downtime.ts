/** Paper sheets for a power cut or a network failure, one per desk. The lines are made in lib/print-lists/downtime.ts. */
import {Activity,Banknote,ClipboardList,FileText,FlaskConical,NotebookPen,Pill,PowerOff,UserPlus,type LucideIcon} from "lucide-react";
import {DOWNTIME_SHEETS,downtimeSheet} from "../../../lib/print-lists/downtime";
import type {PrintGroup} from "../types";

const ICONS:Record<string,LucideIcon>={"downtime-registration":UserPlus,"downtime-triage":ClipboardList,"downtime-vital-signs":Activity,"downtime-orders":FileText,"downtime-results":FlaskConical,"downtime-notes":NotebookPen,"downtime-doses":Pill,"downtime-cashier":Banknote};
export const DOWNTIME:PrintGroup={id:"downtime",title:["Paper sheets for a power cut","Feuilles papier en cas de panne"],icon:PowerOff,
 lists:DOWNTIME_SHEETS.map(d=>({id:d.id,title:d.title,say:d.say,icon:ICONS[d.id]??ClipboardList,ref:d.ref,landscape:true,load:async({lang})=>downtimeSheet(d,lang)}))};

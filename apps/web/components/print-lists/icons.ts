/**
 * The icon in front of a column, a fact and a bed on a printed list (owner, 23 December 2026: "never forget icons where they are due in a document").
 * Chosen by the English words of the label, as the drawings choose theirs. The word always stands beside it; the icon never says something alone.
 */
import {Activity,Banknote,BedDouble,Briefcase,Building2,CalendarDays,CircleCheck,ClipboardList,FileText,FlaskConical,Hash,MapPin,Monitor,Package,Phone,Pill,ShieldAlert,Tag,Truck,User,Users,type LucideIcon} from "lucide-react";
const WORDS:[RegExp,LucideIcon][]=[
 [/\bbeds?\b/i,BedDouble],[/telephone|phone/i,Phone],[/isolation|allerg|danger|critical|risk|warning|failed/i,ShieldAlert],
 [/price|amount|paid|payment|fee|total due|balance|cost|value|refund|budget|insur|payer/i,Banknote],
 [/\b(state|status|outcome|passed|occupied|free|ready|released|approved)\b/i,CircleCheck],
 [/days? (left|in)|date|\bday|since|expir|until|month|year|\bage\b|\bon\b|\bat\b|when|time|hour|due|\bfrom\b|start|end\b|shift|situation|born|birth/i,CalendarDays],
 [/medicine|dose|strength|\bform\b|tablet|drug/i,Pill],[/test|analyte|range|sample|specimen|control|result|\blow\b|\bhigh\b|sex/i,FlaskConical],
 [/ward|department|service|floor|wing|area/i,Building2],[/room|place|location|where|shelf|address/i,MapPin],
 [/patients|people|staff|team/i,Users],[/patient|name|person|doctor|clinician|nurse|head|prescriber|\bby\b|holder|contact/i,User],
 [/job|role|grade|profession|contract|licen/i,Briefcase],[/supplier|manufacturer|delivery|transport|vehicle/i,Truck],
 [/machine|analyser|equipment|modality|model|serial/i,Monitor],[/stock|quantity|batch|lot|minimum|unit|count|item|pack|order/i,Package],
 [/number|code|reference|\bno\b|\bid\b|mrn|lines/i,Hash],[/note|reason|remark|diagnos|purpose|description/i,FileText],[/type|kind|category|class|group/i,Tag],[/activity|visits|admission|discharge/i,Activity]];
export const iconOf=(english:string):LucideIcon=>WORDS.find(([w])=>w.test(english))?.[1]??ClipboardList;
/** A column whose values are beds: each bed carries the bed icon too. */
export const isBedColumn=(english:string):boolean=>/^bed$/i.test(english.trim());
export {BedDouble};

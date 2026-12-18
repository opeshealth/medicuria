import type {ReactNode} from "react";
import type {Priority,RequestStatus} from "../../lib/stock-requests/api";
import {OFFICE_STATUS,PRIORITY,type Lang} from "../../lib/stock-requests/labels";
import colours from "../stock-office/drawn-colours.module.css";

/**
 * Status and priority tags of the stock office (7-stock-office), one meaning per colour (docs/drawings/COLOURS.md), taken from the stored
 * status or priority value: emergency = critical (solid red), urgent = outlined red, waiting or late = amber, finished or approved = green,
 * under way = blue, draft or cancelled = grey. The word is always on the tag.
 */
type Tone="critical"|"urgent"|"waiting"|"done"|"info"|"idle";
const STATUS_TONE:Record<RequestStatus,Tone>={DRAFT:"idle",HEAD_APPROVAL:"waiting",SUBMITTED:"waiting",APPROVED:"done",PICKED:"info",ISSUED:"waiting",PART_ISSUED:"waiting",RECEIVED:"done",REJECTED:"waiting",CANCELLED:"idle"};
const PRIORITY_TONE:Record<Priority,Tone|null>={ROUTINE:null,URGENT:"urgent",EMERGENCY:"critical"};
export function OfficeTag({tone,children}:{tone:Tone;children:ReactNode}){return <span className={`${colours.pill} ${colours[tone]}`}>{children}</span>;}
export function OfficeStatusTag({status,lang}:{status:RequestStatus;lang:Lang}){return <OfficeTag tone={STATUS_TONE[status]}>{OFFICE_STATUS[lang][status]}</OfficeTag>;}
export function OfficePriorityTag({priority,lang}:{priority:Priority;lang:Lang}){
 const tone=PRIORITY_TONE[priority];
 return tone?<OfficeTag tone={tone}>{PRIORITY[lang][priority]}</OfficeTag>:null;
}

// Typed browser client of the statistical report workflow of the analytics service, through the existing analytics proxy (paths are relative to it).
// The service enforces every permission and that a different person approves; nothing here decides who may do what.
import {call,type Failure,type Page,type Result} from "../analytics/client";
import {paperWardCodes} from "./paper.mjs";
import {readAllRows,settingsIdentity} from "./report-forms.mjs";
import type {FlatRow,RmaTemplate,StatArea} from "./types";

export type ReportStatus="DRAFT"|"READY"|"APPROVED"|"SUBMITTED"|"ACKNOWLEDGED"|"RETURNED"|"SUPERSEDED";
/** What is stored with a report: the flat rows it was built from, their digest, the template used and the areas read. */
export type ReportContent={rows:FlatRow[];digest:string;template?:{key:string;version:string};areas:StatArea[];
 /** How many indicators the services could not produce, the areas that could not be read when the report was saved, and the data-quality counts read with it. */
 notCaptured?:number;missingAreas?:string[];quality?:{area:string;key:string;en:string;fr:string;count:number}[];
 /** How the patients in the wards were counted. Absent: by exact time, the only way there was. */
 censusMethod?:string};
export type StatReportType={key:string;en?:string;fr?:string;frequency?:string;frequencies?:string[];submissionExpected?:boolean;[extra:string]:unknown};
export type StatReport={
 id:string;reportType:string;periodStart:string;periodEnd:string;status:ReportStatus;version:number;
 templateKey?:string|null;templateVersion?:string|null;cutoffAt?:string|null;
 /** The version of the official form the report was prepared with (null: the flat table of figures or the draft layout). It never changes. */
 templateId?:string|null;
 /** Only GET stat-reports/{id}: the facility identity written at the signature (null until signed), and the number of stored rows. */
 identity?:unknown;totalRows?:number|null;
 revisionNo?:number;supersedesId?:string|null;contentSha256?:string|null;changesTotal?:number|null;
 preparedBy?:string|null;readyAt?:string|null;approvedBy?:string|null;approvedAt?:string|null;approvalNote?:string|null;
 submittedBy?:string|null;submittedAt?:string|null;submissionRoute?:string|null;recipient?:string|null;receiptRef?:string|null;
 acknowledgedAt?:string|null;reopenReason?:string|null;createdAt?:string|null;
 /** Only GET stat-reports/{id} carries the figures, the changed figures of a revision, the revision chain and the output counts. */
 content?:ReportContent|null;changes?:ReportChange[]|null;revisions?:ReportRevision[];outputs?:ReportOutputs|null;
 [extra:string]:unknown;
};
export type ReportChange={indicator:string;breakdown:unknown;before:string|number|null;after:string|number|null};
export type ReportRevision={id:string;revisionNo:number;status:ReportStatus;supersedesId?:string|null;reopenReason?:string|null;createdAt?:string|null;[extra:string]:unknown};
export type ReportOutputs={printed?:number|null;exported?:number|null;lastPrintedAt?:string|null;lastExportedAt?:string|null};
export type CalendarEntry={reportType:string;periodStart:string;periodEnd:string;frequency?:string;dueAt?:string;status?:ReportStatus|"NOT_STARTED"|null;reportId?:string|null;
 revisionNo?:number|null;overdue?:boolean;[extra:string]:unknown};
export type Calendar={from:string;to:string;zone:string;asOf:string;items:CalendarEntry[]};
export type Listed<T>={items:T[];total:number};
export type ManualEntry={id:string;area:string;indicatorKey:string;breakdown?:Record<string,unknown>|null;periodStart:string;periodEnd:string;registerName:string;service?:string|null;
 value:string;coverage:"FULL"|"PARTIAL";note?:string|null;enteredBy?:string|null;enteredAt?:string|null;status:"ENTERED"|"REVIEWED"|"REJECTED";
 reviewedBy?:string|null;reviewedAt?:string|null;reviewNote?:string|null;[field:string]:unknown};
export type Correction={id:string;area:string;indicatorKey:string;sourceRef?:string|null;issue:string;ownerService:string;reportingNote?:string|null;
 status:"OPEN"|"RESOLVED"|"WITHDRAWN";raisedBy?:string|null;raisedAt?:string|null;resolvedBy?:string|null;resolvedAt?:string|null;resolution?:string|null;
 reportId?:string|null;version:number;[field:string]:unknown};
export type OutputKind="PRINT"|"EXPORT_CSV"|"EXPORT_XLSX"|"EXPORT_PDF"|"EXPORT_DHIS2";
/** One version of an official form for one report type (docs/statistics/REPORT_SUBMISSION_CONTRACT.md). `layout` comes only with one version read by itself. */
export type TemplateActivation={id:string;effectiveFrom:string;activatedBy?:string|null;activatedAt?:string|null};
export type StatTemplate={id:string;reportType:string;formName:string;revision:string;templateKey?:string;layoutBytes?:number;cells?:number;mappedCells?:number;
 createdBy?:string|null;createdAt?:string|null;status?:string;activations?:TemplateActivation[];layout?:RmaTemplate;effectiveFrom?:string;[extra:string]:unknown};
/** Facility identity and signatory titles: null where the setting is empty. */
export type Identity={facilityCode:string|null;facilityNameOnReports:string|null;district:string|null;region:string|null;dhis2OrgUnit:string|null;dhis2DatasetRma:string|null;
 preparerTitle:string|null;approverTitle:string|null;submitterTitle:string|null;surveillanceFocalPerson:string|null;censusMethod:string|null};
/** A cell of the form that is not in the DHIS2 file: it has no DHIS2 element (unmapped) or no figure (omitted, with the reason). */
export type Dhis2Cell={sectionId?:string;rowId?:string;columnId?:string;reason?:string;[extra:string]:unknown};
export type Dhis2File={reportId:string;payloadSha256:string;sent?:number;unmapped?:Dhis2Cell[];omitted?:Dhis2Cell[];
 dataValueSet:{dataSet:string;completeDate?:string;period:string;orgUnit:string;dataValues:{dataElement:string;categoryOptionCombo?:string;value:string}[]};[extra:string]:unknown};
export type TransmissionStatus="QUEUED"|"SENT"|"ACCEPTED"|"REJECTED"|"FAILED";
export type Transmission={id:string;reportId:string;revisionNo?:number;payloadSha256?:string;channel:string;status:TransmissionStatus;dataValues?:number|null;
 responseSummary?:string|null;imported?:number|null;updated?:number|null;ignored?:number|null;deleted?:number|null;createdBy?:string|null;createdAt?:string|null;updatedAt?:string|null;
 [extra:string]:unknown};
export type Outcome={status:Exclude<TransmissionStatus,"QUEUED">;responseSummary?:string;imported?:number;updated?:number;ignored?:number;deleted?:number};
/** The stored rows of a report are read this many at a time. */
export const CONTENT_PAGE=500;
/** The audit record of a printout or a saved file: what it was and how many rows, never the figures. */
export type OutputRecord=
 {kind:OutputKind;subject:"STAT_AREA";area:string;periodStart:string;periodEnd:string;rows:number}|
 {kind:OutputKind;subject:"STAT_REPORT";reportId:string;rows:number};
type Opts={signal?:AbortSignal};
type Write={key?:string;signal?:AbortSignal};
const id=(value:string)=>encodeURIComponent(value);

export function listReportTypes(opts?:Opts):Promise<Result<StatReportType[]>>{
 return call("GET","stat-report-types",opts);
}
export function createReport(body:{reportType:string;periodStart:string;periodEnd:string;templateId?:string;templateKey?:string;templateVersion?:string;cutoffAt:string;content:ReportContent},opts?:Write):Promise<Result<StatReport>>{
 return call("POST","stat-reports",{body,...opts});
}
export function saveReportContent(reportId:string,body:{expectedVersion:number;cutoffAt:string;content:ReportContent},opts?:Write):Promise<Result<StatReport>>{
 return call("POST","stat-reports/"+id(reportId)+"/content",{body,...opts});
}
export function markReportReady(reportId:string,body:{expectedVersion:number},opts?:Write):Promise<Result<StatReport>>{
 return call("POST","stat-reports/"+id(reportId)+"/ready",{body,...opts});
}
export function decideReport(reportId:string,body:{expectedVersion:number;approve:boolean;note:string},opts?:Write):Promise<Result<StatReport>>{
 return call("POST","stat-reports/"+id(reportId)+"/decision",{body,...opts});
}
export function submitReport(reportId:string,body:{expectedVersion:number;route:string;recipient:string;receiptRef?:string},opts?:Write):Promise<Result<StatReport>>{
 return call("POST","stat-reports/"+id(reportId)+"/submission",{body,...opts});
}
export function acknowledgeReport(reportId:string,body:{expectedVersion:number;receiptRef:string},opts?:Write):Promise<Result<StatReport>>{
 return call("POST","stat-reports/"+id(reportId)+"/acknowledgement",{body,...opts});
}
export function reviseReport(reportId:string,body:{expectedVersion:number;reason:string;content:ReportContent;cutoffAt:string},opts?:Write):Promise<Result<StatReport>>{
 return call("POST","stat-reports/"+id(reportId)+"/revision",{body,...opts});
}
export function listReports(query?:{type?:string;status?:ReportStatus;from?:string;to?:string;page?:number;size?:number},opts?:Opts):Promise<Result<Page<StatReport>>>{
 return call("GET","stat-reports",{query,...opts});
}
export function getReport(reportId:string,opts?:Opts):Promise<Result<StatReport>>{
 return call("GET","stat-reports/"+id(reportId),opts);
}
/** A report without its figures: its workflow record, the identity written at the signature, the output counts and the number of stored rows. */
export function getReportHead(reportId:string,opts?:Opts):Promise<Result<StatReport>>{
 return call("GET","stat-reports/"+id(reportId),{query:{withContent:false},...opts});
}
type ContentPage={version:number;totalRows:number;rows:FlatRow[];content?:Omit<ReportContent,"rows">|null};
function reportRows(reportId:string,offset:number,limit:number,opts?:Opts):Promise<Result<ContentPage>>{
 return call("GET","stat-reports/"+id(reportId)+"/content",{query:{offset,limit},...opts});
}
/**
 * A report with every stored row, read in pages so that a large report is not cut by the size limit of one answer.
 * Every page must belong to the same saved version; a page that fails, comes back short or belongs to another version fails the whole read,
 * so a report is never shown, printed or saved in part.
 */
export async function getReportWhole(reportId:string,opts?:Opts):Promise<Result<StatReport>>{
 // Where reading in pages is not offered (an address that is refused or not known), the report is read in one answer as before: whole, or not at all.
 const notOffered=(f:Failure)=>f.status===400||f.status===403||f.status===404;
 const head=await getReportHead(reportId,opts);
 if(!head.ok)return notOffered(head)?getReport(reportId,opts):head;
 const first=await reportRows(reportId,0,CONTENT_PAGE,opts);
 if(!first.ok)return notOffered(first)?getReport(reportId,opts):first;
 const stale:Failure={ok:false,kind:"conflict",status:409,code:"stale_version",details:[]};
 if(!Array.isArray(first.data?.rows)||first.data.version!==head.data.version)return stale;
 const version=first.data.version;
 const rest=await readAllRows(first.data.rows,first.data.totalRows,async(offset:number,limit:number)=>{
  const page=await reportRows(reportId,offset,limit,opts);
  return page.ok&&page.data.version!==version?stale:page;
 },CONTENT_PAGE);
 if(!rest.ok)return (rest.failure as Failure|null)??stale;
 const content=first.data.content;
 // A report saved without a list of rows keeps its content as it is.
 return {ok:true,status:head.status,data:{...head.data,content:content?{...content,rows:rest.rows} as ReportContent:null}};
}
export function listTemplates(reportType:string,opts?:Opts):Promise<Result<Listed<StatTemplate>>>{
 return call("GET","stat-templates",{query:{reportType},...opts});
}
/** One version with its layout: what a stored report is drawn with. */
export function getTemplate(templateId:string,opts?:Opts):Promise<Result<StatTemplate>>{
 return call("GET","stat-templates/"+id(templateId),opts);
}
/** The version in force for the period that starts on `periodStart`, with its layout; null when the hospital has assigned none for that period. */
export async function activeTemplate(reportType:string,periodStart:string,opts?:Opts):Promise<Result<StatTemplate|null>>{
 const r=await call<StatTemplate>("GET","stat-templates/active",{query:{reportType,period:periodStart},...opts});
 return !r.ok&&r.status===404&&r.code==="no_active_template"?{ok:true,status:404,data:null}:r;
}
export function createTemplate(body:{reportType:string;formName:string;revision:string;layout:RmaTemplate},opts?:Write):Promise<Result<StatTemplate>>{
 return call("POST","stat-templates",{body,...opts});
}
export function activateTemplate(templateId:string,body:{effectiveFrom:string},opts?:Write):Promise<Result<StatTemplate>>{
 return call("POST","stat-templates/"+id(templateId)+"/activation",{body,...opts});
}
/** Facility identity and signatory titles in force now, from the hospital settings. A failed read stays a failure: it is not "not configured". */
export async function loadIdentity(opts?:Opts):Promise<Result<Identity>>{
 const r=await call<unknown>("GET","facility-settings",opts);
 return r.ok?{ok:true,status:r.status,data:settingsIdentity(r.data) as Identity}:r;
}
/** The DHIS2 data value set of a signed report, with the cells that are not in it. */
export function getDhis2(reportId:string,opts?:Opts):Promise<Result<Dhis2File>>{
 return call("GET","stat-reports/"+id(reportId)+"/dhis2",opts);
}
/** Records that the submitter took that exact file to upload in DHIS2. Nothing is sent by the service. */
export function startTransmission(reportId:string,body:{payloadSha256:string},opts?:Write):Promise<Result<Transmission>>{
 return call("POST","stat-reports/"+id(reportId)+"/transmission",{body,...opts});
}
export function recordOutcome(reportId:string,transmissionId:string,body:Outcome,opts?:Write):Promise<Result<Transmission>>{
 return call("POST","stat-reports/"+id(reportId)+"/transmission/"+id(transmissionId)+"/outcome",{body,...opts});
}
export function listTransmissions(reportId:string,opts?:Opts):Promise<Result<Listed<Transmission>>>{
 return call("GET","stat-reports/"+id(reportId)+"/transmissions",opts);
}
export function reportCalendar(query:{from:string;to:string},opts?:Opts):Promise<Result<Calendar>>{
 return call("GET","stat-calendar",{query,...opts});
}
export function createManualEntry(body:Record<string,unknown>,opts?:Write):Promise<Result<ManualEntry>>{
 return call("POST","stat-manual-entries",{body,...opts});
}
export function listManualEntries(query?:{area?:string;status?:string;from?:string;to?:string;page?:number;size?:number},opts?:Opts):Promise<Result<Listed<ManualEntry>>>{
 return call("GET","stat-manual-entries",{query,...opts});
}
/**
 * The codes of the wards whose figures come from a paper register (hospital setting `stat_paper_register_wards`).
 * An account that may not read the hospital settings, or a service without them, gives no ward, so the screens still work.
 */
export async function loadPaperWards(opts?:Opts):Promise<Result<string[]>>{
 const r=await call<unknown>("GET","facility-settings/counting",opts);
 return r.ok?{ok:true,status:r.status,data:paperWardCodes(r.data)}:r;
}
/** What applyPaperRegisters needs for a period: the paper-register wards, the totals entered, and the failure when either could not be read. */
export type PaperTotals={wards:string[];entries:ManualEntry[];failure:Failure|null};
/**
 * The paper-register wards and the totals entered for a period: the one read behind every figure on screen, on paper, in a file and in a saved report.
 * Wards that cannot be read give none, so the figures stay as the services gave them. Totals that cannot be read give none while the wards stay,
 * so those wards read as missing and never as the count of an incomplete electronic record. Either way `failure` says so.
 */
export async function loadPaperTotals(period:{from:string;to:string},opts?:Opts):Promise<PaperTotals>{
 const wards=await loadPaperWards(opts);
 if(!wards.ok||wards.data.length===0)return {wards:[],entries:[],failure:wards.ok?null:wards};
 const entries=await listManualEntries({from:period.from,to:period.to},opts);
 return {wards:wards.data,entries:entries.ok&&Array.isArray(entries.data?.items)?entries.data.items:[],failure:entries.ok?null:entries};
}
export function reviewManualEntry(entryId:string,body:Record<string,unknown>,opts?:Write):Promise<Result<ManualEntry>>{
 return call("POST","stat-manual-entries/"+id(entryId)+"/review",{body,...opts});
}
export function createCorrection(body:Record<string,unknown>,opts?:Write):Promise<Result<Correction>>{
 return call("POST","stat-corrections",{body,...opts});
}
export function listCorrections(query?:{area?:string;status?:string;from?:string;to?:string;page?:number;size?:number},opts?:Opts):Promise<Result<Listed<Correction>>>{
 return call("GET","stat-corrections",{query,...opts});
}
export function resolveCorrection(correctionId:string,body:Record<string,unknown>,opts?:Write):Promise<Result<Correction>>{
 return call("POST","stat-corrections/"+id(correctionId)+"/resolution",{body,...opts});
}
/** Records a printout or a saved file BEFORE it is produced; when this is refused, nothing is printed or saved. */
export function recordOutput(record:OutputRecord,opts?:Write):Promise<Result<unknown>>{
 return call("POST","outputs",{body:record,...opts});
}

// A "sheet" is what the statistician previews, prints and exports: a title, a period, columns and rows of text.
// Pure functions, no browser or framework imports, so they are unit-tested (tests/m28_statistician_sheet.test.mjs).

/** A cell a spreadsheet would run as a formula is prefixed with an apostrophe. A plain number, also a negative one, is left alone. */
export function safeCell(value){
 const s=String(value??"");
 if(/^-?\d+(?:[.,]\d+)?$/.test(s))return s;
 return /^[=+\-@\t\r]/.test(s)?"'"+s:s;
}
function quote(value){
 const s=safeCell(value);
 return /[",\r\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s;
}
/** CSV text of a sheet (RFC 4180 line ends, UTF-8 byte order mark so Excel reads accents). Title, period and notes come first as comment rows. */
export function sheetCsv(sheet){
 const head=[[sheet.title],[sheet.period],...(sheet.facility?[[sheet.facility]]:[]),...(sheet.generated?[[sheet.generated]]:[]),...sheet.notes.map(n=>[n]),[]];
 const lines=[...head,sheet.columns,...sheet.rows].map(r=>r.map(quote).join(","));
 return "﻿"+lines.join("\r\n")+"\r\n";
}
/** A file name from a title and a day: lower case, ASCII letters, digits and hyphens only. */
export function sheetFilename(title,day){
 const base=String(title??"").normalize("NFD").replace(/[̀-ͯ]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,60)||"report";
 const d=/^\d{4}-\d{2}-\d{2}/.test(String(day??""))?String(day).slice(0,10):"";
 return base+(d?"-"+d:"")+".csv";
}

/**
 * What the audit trail is told when a sheet is printed or saved straight from a screen: the kind, what it was (dashboard, one indicator's values,
 * one report run) and how many rows. Never the title or the figures themselves.
 */
export function outputRecord(sheet,kind){
 if(kind!=="PRINT"&&kind!=="EXPORT_CSV")throw new Error("output kind");
 const r=sheet?.record;
 if(!r||!["DASHBOARD","METRIC_VALUES","RUN"].includes(r.subject))throw new Error("sheet has no record");
 const out={kind,subject:r.subject};
 if(r.subject==="RUN")out.runId=r.runId;
 if(r.subject==="METRIC_VALUES"){out.domain=r.domain;if(r.periodStart&&r.periodEnd){out.periodStart=r.periodStart;out.periodEnd=r.periodEnd;}}
 out.rows=(sheet.csvRows??sheet.rows).length;
 return out;
}

/**
 * Attendance file import (time clock export). Pure parsing, no I/O. The file names staff by their staff number, never by a system
 * identifier; the screen resolves numbers to staff records before anything is sent. Each line keeps its own import reference so the
 * service skips a line already imported.
 */
export const HEADER=["staff_number","work_date","clock_in","clock_out","reference"];
export const MAX_LINES=1000;
const DAY=/^\d{4}-\d{2}-\d{2}$/;
const REF=/^[A-Za-z0-9_.:/-]{1,120}$/;
const STAFF=/^[A-Za-z0-9_-]{1,32}$/;

function cells(line){
 const out=[];let cur="",quoted=false;
 for(let i=0;i<line.length;i++){
  const ch=line[i];
  if(quoted){if(ch==='"'){if(line[i+1]==='"'){cur+='"';i++;}else quoted=false;}else cur+=ch;}
  else if(ch==='"')quoted=true;
  else if(ch===","||ch===";"){out.push(cur.trim());cur="";}
  else cur+=ch;
 }
 out.push(cur.trim());
 return out;
}
/** A date-time of the file as an instant, or null. A time without offset is read in this computer's time zone, as on the capture form. */
function instant(text){
 if(!text)return null;
 const t=Date.parse(text.includes("T")?text:text.replace(" ","T"));
 return Number.isFinite(t)?new Date(t).toISOString():null;
}
/**
 * Returns {rows, problems}. A row is {line, staffNumber, workDate, clockIn, clockOut, importRef}. A problem is {line, field}: the screen
 * words it. Nothing is sent while there is a problem.
 */
export function parseAttendanceFile(text){
 const lines=String(text??"").replace(/^﻿/,"").split(/\r?\n/).filter(l=>l.trim()!=="");
 if(lines.length===0)return {rows:[],problems:[{line:0,field:"empty"}]};
 const head=cells(lines[0]).map(h=>h.toLowerCase());
 if(HEADER.some((h,i)=>head[i]!==h))return {rows:[],problems:[{line:1,field:"header"}]};
 if(lines.length-1>MAX_LINES)return {rows:[],problems:[{line:0,field:"too_many"}]};
 const rows=[],problems=[],refs=new Set();
 lines.slice(1).forEach((raw,i)=>{
  const line=i+2,[staffNumber="",workDate="",inText="",outText="",importRef=""]=cells(raw);
  const clockIn=instant(inText),clockOut=outText?instant(outText):null;
  if(!STAFF.test(staffNumber))problems.push({line,field:"staff_number"});
  else if(!DAY.test(workDate)||!Number.isFinite(Date.parse(workDate+"T00:00:00Z")))problems.push({line,field:"work_date"});
  else if(!clockIn)problems.push({line,field:"clock_in"});
  else if(outText&&(!clockOut||clockOut<=clockIn))problems.push({line,field:"clock_out"});
  else if(!REF.test(importRef)||refs.has(importRef))problems.push({line,field:"reference"});
  else{refs.add(importRef);rows.push({line,staffNumber:staffNumber.toUpperCase(),workDate,clockIn,clockOut,importRef});}
 });
 return {rows,problems};
}

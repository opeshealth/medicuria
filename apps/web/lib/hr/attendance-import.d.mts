// Reads the file of a time clock into attendance lines.
// Types only: the code and the reasons are in attendance-import.mjs; a change there is made here too.
export const HEADER:string[];
export const MAX_LINES:number;
export type ImportRow={line:number;staffNumber:string;workDate:string;clockIn:string;clockOut:string|null;importRef:string};
export type ImportProblem={line:number;field:"empty"|"header"|"too_many"|"staff_number"|"work_date"|"clock_in"|"clock_out"|"reference"};
export function parseAttendanceFile(text:string):{rows:ImportRow[];problems:ImportProblem[]};

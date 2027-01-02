/**
 * The hospital's printable lists (owner, 23 December 2026: "everything must be printable", on the letterhead, with the QR code and a reference).
 * One definition per list: where it is read, its columns and its rows. PrintListPage.tsx does the rest: choices, preview, paper, Excel file.
 * A list holds no right of its own: the services decide, and a refused read is said in words. No figure is ever invented: what is not recorded is "–".
 */
import type {LucideIcon} from "lucide-react";
import type {ReadName} from "../../lib/app-shell/viewer-access";
export type Lang="en"|"fr";
/** English, French. */
export type Bi=[string,string];
/** The colours of a printed value. Each also carries a word or a letter, never the colour alone. */
export type Tone="low"|"normal"|"high"|"danger"|"muted"|"critical";
export type Cell=string|number|null|undefined|{text:string;tone?:Tone;bold?:boolean;/** Not recorded: an empty box to write in on the verification copy. */write?:boolean};
export type Col={label:Bi;align?:"right"|"center";/** Share of the width, e.g. "12%". */width?:string;/** Kept in one line (codes, dates, amounts). */nowrap?:boolean};
export type Section={title?:string;rows:Cell[][]};
export type Sheet={cols:Col[];sections:Section[];/** The box above the table: what the list covers, totals. Label and value, in the asked language. */facts?:[string,string][];
 /** What the colours mean. */legend?:{tone:Tone;text:string}[];/** Sentences under the table: what was left out and why. */notes?:string[];
 /** In red above the table: this list is not complete, or a part could not be read. */alerts?:string[];
 /** A sheet to write on by hand: taller lines, a box round every cell. */blank?:boolean;
 /** A report of figures: the number of lines is not written beside a group, where it would read as one of its figures. */plainGroups?:boolean;
 /** Columns added to every line of the Excel file only: what the paper says once in its box (the period, the department). */inFile?:[Bi,string][]};
export type Option={value:string;label:string};
export type Param={key:string;label:Bi;/** "month" = YYYY-MM, "date" = YYYY-MM-DD, both start at today in the hospital's time zone. */kind:"choice"|"month"|"date";
 /** For "choice": the first one is taken first. */options?:(c:{lang:Lang;signal?:AbortSignal})=>Promise<Option[]>|Option[]};
export type Ctx={lang:Lang;param:Record<string,string>;signal?:AbortSignal};
export type PrintList={id:string;/** The right the services ask for this list, when the shell already knows whether the job has it (viewer-access.ts). */read?:ReadName;title:Bi;/** One line that says what is on it. */say:Bi;icon:LucideIcon;
 /** Start of the reference, 2 to 6 capitals: MED gives MED-20261223-0915-07. */ref:string;
 /** The module whose access the job needs (M13, M24...). A job known to have none does not see the list. */module?:string;
 /** Address parameters this list takes from the page that opened it: its own choices, and narrowings chosen there (a person, a department). */carries?:string[];
 /** Data the hospital keeps and verifies (stock, prices, staff, wards...): part of "All institutional lists" (registry.ts). */institutional?:boolean;
 /** The choices taken when several lists are printed as one job. What is not said here is the first choice, today and this month. */together?:Record<string,string>;
 landscape?:boolean;/** The two signature and stamp boxes. */signs?:boolean;params?:Param[];load:(c:Ctx)=>Promise<Sheet>};
export type PrintGroup={id:string;title:Bi;icon:LucideIcon;lists:PrintList[]};

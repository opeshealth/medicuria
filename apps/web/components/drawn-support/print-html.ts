/** What a register or a record gives to the shared preview (DualPreview.tsx): sections of names and values, and one table. */
export type PaperSection={heading:string;rows:[string,string|null|undefined][];/** Names of the two columns, when the rows are amounts: they print as a table, the amounts under each other. */amounts?:[string,string];/** The sums of the paper: they print at the right, the last one large. */sums?:boolean;/** The rows are places to sign, by hand. */toSign?:boolean};
export type PaperTable={columns:string[];rows:(string|null|undefined)[][]};

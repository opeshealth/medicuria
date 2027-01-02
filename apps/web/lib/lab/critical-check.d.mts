/** Null when the result was compared with a critical limit, or when the test was not done. */
export function criticalGap(row:Record<string,unknown>|null|undefined,lang:"en"|"fr",laboratory?:boolean):{words:string;warn:boolean}|null;
/** The laboratory may mark this value critical: entered or verified, a number or words, not marked already. */
export function canMarkCritical(row:Record<string,unknown>|null|undefined):boolean;

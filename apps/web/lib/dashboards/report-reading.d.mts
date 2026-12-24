// Whether a report still waits for its lists.
// Types only: the code and the reasons are in report-reading.mjs; a change there is made here too.
export function stillReading(phases:readonly string[],placing:boolean,late:boolean):boolean;

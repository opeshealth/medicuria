/** True while the report still waits for its lists. `late`: the time limit has passed, so the sheet is shown and a missing list is named as not read. */
export function stillReading(phases,placing,late){return !late&&(placing||phases.includes("reading"));}

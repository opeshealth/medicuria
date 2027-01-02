/** How many of these requests somebody else made. Without the viewer's account nothing is left out: a number too high is seen, one too low is not. */
export const othersCount=(rows:Record<string,unknown>[],viewer:string,asker:string[]):number=>rows.filter(r=>!viewer||!asker.some(k=>String(r[k]??"").toLowerCase()===viewer.toLowerCase())).length;

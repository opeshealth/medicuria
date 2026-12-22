export function inDayCount(rows:readonly {caseId:string;arrivedAt?:string|null}[],from:string,to:string):number|null;
export function priorityCounts(rows:readonly {priorityCode?:string|null;emergency?:boolean}[],labels:readonly {code:string;labelEn:string;labelFr:string}[],lang:"en"|"fr"):[string,number][];

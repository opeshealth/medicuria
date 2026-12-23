// Three rows of the drawn settings page belong to other services. The page reads and changes the value there, so each value exists once.
// bk: the hour the automatic backup starts, keep: the days a backup is kept (reliability-core); off: how long a device works without the
// server before its session ends (offline-sync-core).
const BACKUP="/api/reliability/proxy/facility-settings",OFFLINE="/api/offline/proxy/facility-settings";
/** @type {Record<string,{base:string,key:string,read:"backupSettings"|"offlineSettings"}>} */
export const MODULE_ROWS={
 bk:{base:BACKUP,key:"backup_night_minute",read:"backupSettings"},
 keep:{base:BACKUP,key:"backup_retention_days",read:"backupSettings"},
 off:{base:OFFLINE,key:"device_session_minutes",read:"offlineSettings"},
};
const two=n=>String(n).padStart(2,"0");
/** The stored number as the drawn row shows it: a time of day, days, or hours. @param {string} k @param {number} n */
export function shownValue(k,n){
 if(k==="bk")return two(Math.floor(n/60))+":"+two(n%60);
 return k==="off"?String(Math.round(n/60*100)/100):String(n);
}
/** What was typed, as the number the service stores, or null when it is not usable. @param {string} k @param {string} typed @returns {number|null} */
export function storedValue(k,typed){
 const v=String(typed).trim();
 if(k==="bk"){const t=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(v);return t?Number(t[1])*60+Number(t[2]):null;}
 if(k==="off")return /^\d{1,3}([.,]\d{1,2})?$/.test(v)?Math.round(Number(v.replace(",","."))*60):null;
 return /^\d{1,5}$/.test(v)?Number(v):null;
}

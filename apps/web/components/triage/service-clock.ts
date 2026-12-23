/**
 * The time of the hospital's service, not of this computer. Triage refuses a measurement dated before the arrival or in the future, so a workstation
 * whose clock is wrong could never sign. The difference is read from the Date header of the service's own answers; until one was read, this
 * computer's clock is used.
 */
let difference=0;
export function noteServiceTime(answer:{headers?:{get(name:string):string|null}}):void{
 const at=Date.parse(answer.headers?.get("date")??"");
 if(Number.isFinite(at))difference=at-Date.now();
}
export const serviceNow=():Date=>new Date(Date.now()+difference);

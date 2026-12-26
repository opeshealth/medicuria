/**
 * The unit of blood a person pressed on the dashboard, handed to the page where its form opens. Kept in the memory of this page only, for one minute
 * and one use: never in the address and never in browser storage. It grants nothing; the blood bank service checks every step again.
 */
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
let handed:{screen:string;unit:string;expires:number}|null=null;
export function handOffUnit(screen:string,unit:unknown,now=Date.now()):boolean{
 handed=typeof unit==="string"&&UUID.test(unit)?{screen,unit:unit.toLowerCase(),expires:now+60000}:null;return handed!==null;
}
/** Looks without taking: a page may be drawn twice before it is shown. clearUnit() is called once it is on screen. */
export const peekUnit=(screen:string,now=Date.now()):string=>handed&&handed.screen===screen&&handed.expires>=now?handed.unit:"";
export const clearUnit=():void=>{handed=null;};
/** What a person wrote, as the code the service keeps: "Box 4" is Box-4, "Poche cassée" is Poche-cassee. Letters keep their size. */
export const coded=(written:string):string=>written.trim().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/\s+/g,"-");

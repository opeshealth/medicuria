// The imaging department's own date format (setting m12.display.dateLocale). Pure, so it is unit tested without a browser.
/** A moment in the format of the language tag the department chose, on the hospital's clock. Null when no format is chosen: the screen then writes dates as every other screen does. */
export function departmentDateTime(value:string|number|Date,locale:string,zone?:string|null):string|null{
 if(!locale)return null;
 const d=new Date(value);
 if(Number.isNaN(d.getTime()))return "—";
 try{return new Intl.DateTimeFormat(locale,{year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",timeZone:zone||undefined}).format(d);}catch{return null;}
}
/** The language tag for dates written in words: the department's, else the reader's. */
export const wordsLocale=(locale:string,lang:string):string=>locale||(lang==="fr"?"fr-FR":"en-GB");

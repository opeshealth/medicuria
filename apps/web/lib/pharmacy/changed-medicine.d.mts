type Lang="en"|"fr";
type Asked={dose:string;unit:string;quantity:string};
export const DOSE_UNITS:string[];
export function changeMissing(asked:Asked,lang:Lang):string;
export function changeBody(code:string,reason:string,asked:Asked):{substituteProductCode:string;reason:string;doseValue:string;doseUnitCode:string;quantity:string};
export function newDoseWords(row:Record<string,unknown>|null|undefined,lang:Lang):string;
export function asGiven<T extends Record<string,unknown>>(rx:T|null,dispense:Record<string,unknown>|null|undefined):T|null;

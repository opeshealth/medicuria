export const DEFAULT_DIALLING_CODE:string;
export const NATIONAL_PLANS:Record<string,{length:number;first:string}>;
export const INTERNATIONAL_MIN:number;export const INTERNATIONAL_MAX:number;
export function diallingCode(code:string|null|undefined):string;
export function splitPhone(stored:string|null|undefined,code?:string|null):{other:boolean;national:string};
export function joinPhone(other:boolean,typed:string|null|undefined,code?:string|null):string;
export function typedPhone(typed:string|null|undefined,code?:string|null):{other:boolean;national:string};
export function phoneRemark(other:boolean,typed:string|null|undefined,code?:string|null):""|"national"|"international";

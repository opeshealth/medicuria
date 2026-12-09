export function wardSlug(code:string|null|undefined):string;
export function validWardSlug(slug:unknown):slug is string;
export function wardPath(code:string|null|undefined):string|null;
export function wardsForSlug<T extends {ward:string}>(wards:T[]|null|undefined,slug:string):T[];

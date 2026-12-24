// Readable ward addresses made from the ward code.
// Types only: the code and the reasons are in ward-slug.mjs; a change there is made here too.
export function wardSlug(code:string|null|undefined):string;
export function validWardSlug(slug:unknown):slug is string;
export function wardPath(code:string|null|undefined):string|null;
export function wardsForSlug<T extends {ward:string}>(wards:T[]|null|undefined,slug:string):T[];

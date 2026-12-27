// Which right changes a setting and which jobs hold it, so the page can say who to ask.
// Types only: the code and the reasons are in setting-rights.mjs; a change there is made here too.
export const SETTING_RIGHTS:Readonly<Record<string,readonly [service:string,en:string,fr:string,/** Any one of these opens the form; without it the key itself is the right. */anyOf?:readonly string[]]>>;
export function settingRight(permission:string):string|null;
export function proposeRight(permission:string):string|null;
export function decideRight(key:string,permission:string):string|null;
export function whoChanges(permission:string,lang:"en"|"fr"):string|null;

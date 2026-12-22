export const SETTING_RIGHTS:Readonly<Record<string,readonly [service:string,en:string,fr:string]>>;
export function settingRight(permission:string):string|null;
export function whoChanges(permission:string,lang:"en"|"fr"):string|null;

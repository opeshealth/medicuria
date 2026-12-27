// Types only: the code and the reasons are in module-pages.mjs; a change there is made here too.
export function modulesOfPage(pathname:string,search?:URLSearchParams|string):readonly (readonly string[])[]|null;
export function switchedOffModule(pathname:string,off:readonly string[],search?:URLSearchParams|string):string|null;
export function offIn(statuses:Readonly<Record<string,string>>|null|undefined):string[];

export function isOldPage(error:unknown):boolean;
export function mayLoadAfresh(store:Pick<Storage,"getItem"|"setItem">|null|undefined,now:number):boolean;

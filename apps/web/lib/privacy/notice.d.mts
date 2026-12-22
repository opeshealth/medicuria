export const STANDARD_VERSION:string;
export function privacyNotice(lang:"en"|"fr",hospital:{hospitalName?:string|null;address?:string|null;phone?:string|null;email?:string|null}|null,env?:Record<string,string|undefined>):{version:string;own:boolean;sections:[string|null,string][]};

// Exchanges the staff session for a token of one service.
// Types only: the code and the reasons are in service-token-exchange.mjs; a change there is made here too.
export declare const AUDIENCE_ENV: Readonly<Record<"analytics"|"audit"|"insurance"|"specialty"|"clinical"|"content"|"fleet"|"hr"|"integrations"|"nutrition"|"offline"|"operations"|"pharmacy"|"portal"|"privacy"|"programmes"|"referrals"|"reliability"|"scheduling",string>>;
export declare function sharedServiceTokenExchanger():ReturnType<typeof createServiceTokenExchanger>;
export declare function withSessionCheck(exchange:ReturnType<typeof createServiceTokenExchanger>,refused?:(token:string)=>Promise<boolean>,switches?:()=>Promise<{version:number|null;off:readonly string[]}>):ReturnType<typeof createServiceTokenExchanger>;
export declare function memberRead(method:string,path:string):boolean;
export declare function saidOff<T extends {ok:true;token:string}|{ok:false;status:number;error:string}>(answer:T,service:string,off:readonly string[]):T|{ok:false;status:number;error:string};
export declare function createServiceTokenExchanger(options?:{fetcher?:typeof fetch;now?:()=>number;maxEntries?:number}):(subjectToken:string,service:string,config:{audiences:Record<string,string|undefined>;clientId:string;clientSecret:string;tokenEndpoint:string;maxLoginAgeSeconds?:string|number|undefined;modulesVersion?:number;member?:boolean})=>Promise<{ok:true;token:string}|{ok:false;status:number;error:string}>;

export type GovernedRoute={action:"propose"|"read"|"approve";path:string;capability:string};
export declare const MAX_CONFIG_BODY:number;
export declare function parseConfigBody(action:string,value:unknown):unknown;
export declare function safetyConfigRoute(segments:string[]):GovernedRoute|null;
export declare function administrationPolicyRoute(segments:string[]):GovernedRoute|null;
export declare function handleGovernedConfig(request:Request,route:GovernedRoute,bodyText:string|null,options:{authorized:(env?:NodeJS.ProcessEnv)=>boolean;upstream:unknown;env?:NodeJS.ProcessEnv}):Promise<Response>;

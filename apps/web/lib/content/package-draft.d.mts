type Activation={subjectType:string;subjectId:string;subjectKey:string;status:string};
type Version={packageKey:string;sourceAttribution:string;definition?:unknown;goldenCases?:{caseName:string;facts:unknown;expected:unknown}[];dependsOn?:{key:string}[]};
export function packageInForce(activations:unknown,key:string|null|undefined):Activation|"choose"|null;
export function draftFrom(version:Version):{key:string;source:string;def:string;golden:string;deps:string};
export function withUsual(definition:Record<string,unknown>,systems:unknown,published?:Record<string,{code:string;status:string}[]>):{definition:Record<string,unknown>;dependsOn:string[];missing:string[];added:number};
export function routesFor(definition:unknown,entryRoute:string):string[];

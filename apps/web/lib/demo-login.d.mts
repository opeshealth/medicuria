export const SYNTHETIC_ISSUER:string;
export type DemoRole={id:string;persona:string;home:string;menu:string;portal:boolean;en:string;fr:string};
export const DEMO_ROLES:readonly DemoRole[];
export const NO_SIGN_IN:Readonly<Record<string,string>>;
export function demoLoginEnabled(env:Record<string,string|undefined>):boolean;
export function demoRole(id:unknown):DemoRole|null;

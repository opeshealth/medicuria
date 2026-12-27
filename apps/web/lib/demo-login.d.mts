// The job list of the demonstration sign-in, and whether it is switched on.
// Types only: the code and the reasons are in demo-login.mjs; a change there is made here too.
export const SYNTHETIC_ISSUER:string;
export type DemoRole={id:string;persona:string;home:string;menu:string;portal:boolean;en:string;fr:string;job?:boolean;second?:boolean;like?:string};
export const DEMO_ROLES:readonly DemoRole[];
export const JOB_ROLES:readonly DemoRole[];
export const TITLE_ROLES:readonly DemoRole[];
export const SIGN_IN_ROLES:readonly DemoRole[];
export const PORTAL_ROLE:DemoRole;
export type DrawnSignInGroup={drawing:string;en:string;fr:string;roles:readonly DemoRole[]};
export const DRAWN_SIGN_IN_GROUPS:readonly DrawnSignInGroup[];
export function withSecondPerson(roles:readonly DemoRole[]):DemoRole[];
export type SignInJob={id:string;en:string;fr:string;words:string};
export type SignInDepartment={id:string;en:string;fr:string;roles:SignInJob[]};
export function signInDepartments(choice?:{reviewersOnly?:boolean;secondPerson?:boolean}):SignInDepartment[];
export const HIDDEN_SIGN_IN:Readonly<Record<string,string>>;
export const PICKER_ROLES:readonly DemoRole[];
export const DEMO_SIGN_IN_ROLES:readonly DemoRole[];
export const NO_SIGN_IN:Readonly<Record<string,string>>;
export function demoLoginEnabled(env:Record<string,string|undefined>):boolean;
export function demoReviewersOnly(env:Record<string,string|undefined>):boolean;
export function demoRole(id:unknown,reviewersOnly?:boolean):DemoRole|null;

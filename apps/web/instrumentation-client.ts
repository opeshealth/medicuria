/** Runs in the browser before the router starts. Keeps the long internal numbers of records out of the address bar (lib/patient-context/plain-address.ts). */
import {installPlainAddress,routerMove} from "./lib/patient-context/plain-address";

installPlainAddress();
export function onRouterTransitionStart(url:string,type:"push"|"replace"|"traverse"):void{routerMove(url,type);}

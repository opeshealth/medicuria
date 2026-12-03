import type {MouseEvent as ReactMouseEvent} from "react";

/** Reuse the existing shell intent only for ordinary, unmodified current-tab navigation. */
export function workspaceNavigationIntent(event:ReactMouseEvent<HTMLAnchorElement>,href:string){
 if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.currentTarget.target&&event.currentTarget.target!=="_self"||event.currentTarget.hasAttribute("download"))return;
 window.dispatchEvent(new CustomEvent("medicuria:navigation-intent",{detail:href}));
}

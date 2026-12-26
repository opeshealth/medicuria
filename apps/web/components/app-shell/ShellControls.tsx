"use client";
/** Contexts through which the app shell tells a page what the frame already offers: the language switch, sign-out, the sidebar addresses and the drawn
 * menu. A page uses them so that it never repeats an action of the shell. */
import {createContext,useContext,type ReactNode} from "react";
import {NURSE_INPATIENTS} from "../../lib/app-shell/nurse-pages.ts";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";

const ShellOwnsControls=createContext(false);
/** The workforce and platform layouts render the one language switch and the one sign-out button in the shared shell. */
export function ShellControls({children}:{children:ReactNode}){
 return <ShellOwnsControls.Provider value={true}>{children}</ShellOwnsControls.Provider>;
}
/** A global control a workbench offers only when it runs without the shared shell. Workflow actions never belong in here. */
export function OutsideShell({children}:{children:ReactNode}){
 return useContext(ShellOwnsControls)?null:<>{children}</>;
}

/** Addresses the role menu already offers; a page never repeats them as quick actions. Empty outside the shell. */
export const SidebarRoutes=createContext<readonly string[]>([]);
export const useSidebarRoutes=()=>useContext(SidebarRoutes);

/** For a job that opens only the screens of its drawn menu (the nurse): those screens. null for every other job, whose pages decide by module. */
export const OnlyScreens=createContext<ReadonlySet<string>|null>(null);
/** True when this screen is known to send the person back to their own work. A hint for a button; the page itself decides. */
export function useRefusedScreen(id:string):boolean{const only=useContext(OnlyScreens);return !!only&&!only.has(id);}
/** The bed board, or for a nurse her own page of the patients and free beds: the board is not part of her job. */
export function useBedsPage():{href:string;board:boolean}{
 return useRefusedScreen("M04-S04")?{href:NURSE_INPATIENTS,board:false}:{href:screenPath("M04-S04"),board:true};
}

/** True when the signed-in job uses a sidebar exactly as the owner drew it (role-nav.json "drawn"): pages then follow the drawing, which has no
 * page tab strips. False outside the shell. */
export const DrawnSidebar=createContext(false);
export const useDrawnSidebar=()=>useContext(DrawnSidebar);

/** The signed-in receptionist (name and job as the top bar shows them) while the reception drawing's shell is in use, else null: a page several
 * roles share follows the reception drawing only then. Words for display only; it grants nothing. */
export const DrawnReception=createContext<{name:string;job:string|null}|null>(null);
export const useDrawnReception=()=>useContext(DrawnReception);

"use client";
import {createContext,useContext,type ReactNode} from "react";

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

/** True when the signed-in job uses a sidebar exactly as the owner drew it (role-nav.json "drawn"): pages then follow the drawing, which has no
 * page tab strips. False outside the shell. */
export const DrawnSidebar=createContext(false);
export const useDrawnSidebar=()=>useContext(DrawnSidebar);

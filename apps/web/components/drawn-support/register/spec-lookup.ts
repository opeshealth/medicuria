import {SPEC16} from "./spec16";
import {SPEC17} from "./spec17";
import type {RegScreen,RegSpec} from "./types";

/** A register screen of either drawing by its id, with no component code (safe in a server module). */
export function specOf(id:string):{spec:RegSpec;screen:RegScreen}|null{
 for(const spec of [SPEC16,SPEC17]){const screen=spec.screens.find(s=>s.id===id);if(screen)return {spec,screen};}
 return null;
}

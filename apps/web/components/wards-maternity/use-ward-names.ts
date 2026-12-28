"use client";
/**
 * Names on the ward pages. The practitioner register may hold only some of the staff, or nobody yet; the staff directory knows the rest.
 * Somebody who may read neither (a ward manager, for one) still reads the names the HR service gives every member of staff: without them the
 * doctor who signed a discharge was "Name not known". A person none of them knows is said in words: a piece of the internal number tells nothing.
 */
import {useCallback} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useWardStaff} from "../nursing/use-ward-staff";
import {colleague} from "../notes/use-staff-names";

export function useWardNames():(id:string)=>string{
 const [lang]=useShellLanguage(),staff=useWardStaff();
 return useCallback((id:string)=>colleague(staff,id)?.displayName??(lang==="fr"?"Nom non connu":"Name not known"),[staff,lang]);
}

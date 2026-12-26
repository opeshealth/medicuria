"use client";
/**
 * Names on the ward pages. The practitioner register may hold only some of the staff, or nobody yet; the staff directory knows the rest.
 * A person neither of them knows is said in words: a piece of the internal number tells the reader nothing.
 */
import {useCallback} from "react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useWardStaff} from "../nursing/use-ward-staff";

export function useWardNames():(id:string)=>string{
 const [lang]=useShellLanguage(),{people}=useWardStaff();
 return useCallback((id:string)=>people.find(p=>p.practitionerId.toLowerCase()===id.toLowerCase())?.displayName??(lang==="fr"?"Nom non connu":"Name not known"),[people,lang]);
}

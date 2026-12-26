"use client";
/**
 * Who wrote a line of the ward's chart. The practitioner register knows doctors only, so a nurse's own readings said "Staff member, ref. 6cf87e4b";
 * the staff directory, which the other nurse pages already read, knows the rest. For showing a name, never for a choice.
 */
import {useMemo} from "react";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {useStaffNames,type StaffList} from "../notes/use-staff-names";

export function useWardStaff():StaffList{
 const known=useStaffNames(),{entries}=useStaffDirectory();
 return useMemo(()=>({...known,people:[...known.people,...entries.flatMap(e=>e.userRef?[{practitionerId:e.userRef,displayName:e.displayName}]:[])]}),[known,entries]);
}

"use client";
import {createContext,useContext} from "react";

/**
 * The signed-in person's subject (the "sub" of the verified sign-in token), for presentation only: a screen may hide an Approve button
 * from the person who proposed the change. The services still refuse the same person on both halves; never rely on this for access.
 * null when nobody is signed in. Compare it only with actor ids the service records from that same subject.
 */
export const CurrentStaff=createContext<string|null>(null);
export const useCurrentStaff=()=>useContext(CurrentStaff);
/** The facility of this session, only to tell whose unsaved text a page holds; null when it is not known. */
export const CurrentFacility=createContext<string|null>(null);
export const useCurrentFacility=()=>useContext(CurrentFacility);

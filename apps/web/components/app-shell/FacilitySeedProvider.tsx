"use client";
/** Placed by the workforce and platform layouts around every page: hands the hospital's name, address and seal, already read on the server, to all
 * screens. It must not mark the public identity as the signed-in profile, because the time zone and formats come only from the profile. */
import {useLayoutEffect,useMemo,type ReactNode} from "react";
import {NEUTRAL_PROFILE,type Profile} from "../../lib/facility-configuration/facility-settings";
import {FacilitySeed,adoptFacilityProfile} from "../../lib/facility-profile";
import {PrintBrandingSeed,adoptPrintBranding,type PrintBranding} from "../print/print-branding";
import type {PublicIdentity} from "../../lib/patient-portal/public-identity";

const NO_BRANDING:PrintBranding={};
/** Gives every screen the hospital's name, address and seal from the first picture on. `profile` is the signed-in profile the server read for this page
 * (lib/app-shell/hospital-profile.ts): it counts as the page's read and the browser does not ask again. Without it the public identity is shown, never
 * marked as the read profile, and the browser reads the profile itself. */
export function FacilitySeedProvider({identity,profile,branding,children}:{identity:PublicIdentity|null;profile:Profile|null;/** Read by the server for a page in French only. */branding:PrintBranding|null;children:ReactNode}){
 // A layout effect: it runs before every screen's own effects, so their first read already knows the hospital's time zone; not while rendering, so the
 // browser's first picture equals the server's.
 useLayoutEffect(()=>{if(profile)adoptFacilityProfile(profile);},[profile]);
 useLayoutEffect(()=>{if(branding)adoptPrintBranding(branding);},[branding]);
 const seed=useMemo(()=>profile?profile:identity?.configured?{...NEUTRAL_PROFILE,values:{...NEUTRAL_PROFILE.values,hospitalName:identity.hospitalName,city:identity.city,address:identity.address,
  phone:identity.phone,email:identity.email,sealMediaType:identity.sealMediaType,sealBase64:identity.sealBase64}}:NEUTRAL_PROFILE,[identity,profile]);
 return <FacilitySeed.Provider value={seed}><PrintBrandingSeed.Provider value={branding??NO_BRANDING}>{children}</PrintBrandingSeed.Provider></FacilitySeed.Provider>;
}

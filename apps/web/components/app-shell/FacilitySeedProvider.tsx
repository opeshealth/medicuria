"use client";
import {useMemo,type ReactNode} from "react";
import {NEUTRAL_PROFILE} from "../../lib/facility-configuration/facility-settings";
import {FacilitySeed} from "../../lib/facility-profile";
import type {PublicIdentity} from "../../lib/patient-portal/public-identity";

/** Gives every screen the hospital's public name, address and seal from the first picture on. Currency, time zone and the rest still come from the
 * signed-in profile, so the seed is never marked as the read profile. */
export function FacilitySeedProvider({identity,children}:{identity:PublicIdentity;children:ReactNode}){
 const seed=useMemo(()=>identity.configured?{...NEUTRAL_PROFILE,values:{...NEUTRAL_PROFILE.values,hospitalName:identity.hospitalName,city:identity.city,address:identity.address,
  phone:identity.phone,email:identity.email,sealMediaType:identity.sealMediaType,sealBase64:identity.sealBase64}}:NEUTRAL_PROFILE,[identity]);
 return <FacilitySeed.Provider value={seed}>{children}</FacilitySeed.Provider>;
}

import type {CSSProperties} from "react";
import {useFacilityProfile} from "../facility-profile";

/**
 * The drawn home screens (17 Dec 2026, SHARED-STYLE .mc-glass): the hospital seal sits behind "My work" and the cards are flat glass.
 * The seal is the facility setting (an upload per hospital); without one the home stays plain. Inner pages and print never get it.
 * Spread `style` on the home's wrapper and add the module's glass class when `on` is true.
 */
export function useHomeSeal():{on:boolean;style:CSSProperties|undefined}{
 const fp=useFacilityProfile();
 const base=fp.values.sealBase64,type=fp.values.sealMediaType;
 if(!base||!type)return {on:false,style:undefined};
 return {on:true,style:{"--hospital-seal":`url(data:${type};base64,${base})`} as CSSProperties};
}

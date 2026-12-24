import type {CSSProperties} from "react";
import {useFacilityProfile} from "../facility-profile";
import {BRAND,sealSvg,uploadedSealUrl} from "../brand/marks.mjs";

/**
 * The drawn home screens (17 Dec 2026, SHARED-STYLE .mc-glass): the hospital seal sits behind "My work" and the cards are flat glass.
 * The seal is the same one the top bar shows: the hospital's own upload, else the default seal drawn with the name and city of its profile
 * (as drawn). It stays off until the profile is read, so no wrong name flashes. Inner pages and print never get it.
 * Spread `style` on the home's wrapper and add the module's glass class when `on` is true.
 */
export function useHomeSeal():{on:boolean;style:CSSProperties|undefined}{
 const fp=useFacilityProfile();
 // The server gives the public name and seal with the first picture, before the full profile is read.
 if(!fp.configured&&!fp.values?.hospitalName)return {on:false,style:undefined};
 const {hospitalName,city,sealMediaType,sealBase64}=fp.values;
 const url=uploadedSealUrl(sealMediaType,sealBase64)??"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(sealSvg({hospitalName:hospitalName??"",city:city??"",id:"home-seal",color:BRAND.blue}));
 return {on:true,style:{"--hospital-seal":`url("${url}")`} as CSSProperties};
}

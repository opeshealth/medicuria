/** Medicuria mark, wordmark and the hospital's round seal, for the sign-in page, the public pages and the shell. The seal shown is the one the hospital
 * uploaded in its settings; without it a plain seal with the hospital's name is drawn. */
/* eslint-disable @next/next/no-img-element */
import {transparentPng} from "../../lib/brand/transparent-png.mjs";
import {BRAND,logoSvg,markSvg,sealSvg,uploadedSealUrl} from "../../lib/brand/marks.mjs";

/**
 * Medicuria brand artwork as images. The drawings come from lib/brand/marks.mjs, which escapes every value it is given, and are shown as
 * SVG data images so that no page style can recolour them. Every drawing has a transparent background.
 */
const uri=(svg:string)=>"data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);

/** The leaf mark. reversed is for dark backgrounds. */
export function Mark({size=32,reversed=false,className}:{size?:number;reversed?:boolean;className?:string}){
 return <img className={className} src={uri(markSvg(reversed?{fill:BRAND.white,wave:BRAND.navy}:{}))} alt="Medicuria" width={size} height={size}/>;
}

/** The mark with the name. descriptor adds "Integrated Hospital Information System" under it. */
export function Logo({height=32,reversed=false,descriptor=false,className}:{height?:number;reversed?:boolean;descriptor?:boolean;className?:string}){
 return <img className={className} src={uri(logoSvg({descriptor,...(reversed?{fill:BRAND.white,wave:BRAND.navy,ink:BRAND.white}:{})}))} alt="Medicuria"
  height={height} width={Math.round(height*272/64)} data-brand-logo/>;
}

/**
 * The seal of a document or screen. A hospital that uploaded its own seal gets that image; otherwise the default Medicuria seal is drawn with the
 * hospital name and city of the M29 profile. Decorative: it certifies nothing, so it carries no alternative text.
 * address: where the uploaded seal is served (lib/patient-portal/seal-address.ts); the picture is then not written into the page.
 */
export function Seal({hospitalName,city,sealMediaType,sealBase64,address,size=96,color=BRAND.blue,id="seal",className,style}:
 {hospitalName?:string|null;city?:string|null;sealMediaType?:string|null;sealBase64?:string|null;address?:string|null;size?:number;color?:string;id?:string;className?:string;style?:React.CSSProperties}){
 const own=uploadedSealUrl(sealMediaType,sealBase64);
 return <img className={className} src={(own&&address)??own??uri(sealSvg({hospitalName:hospitalName??"",city:city??"",id,color}))} alt="" width={size} height={size}
  style={{objectFit:"contain",...style}} data-seal={own?"uploaded":"default"}/>;
}

/** The hospital's own seal in white, for dark panels. Nothing is drawn when the hospital has no seal or its picture has a solid background. */
export function WhiteSeal({sealMediaType,sealBase64,address,size=72,className}:{sealMediaType?:string|null;sealBase64?:string|null;address?:string|null;size?:number;className?:string}){
 const own=uploadedSealUrl(sealMediaType,sealBase64);
 return own&&transparentPng(sealBase64)?<img className={className} src={address??own} alt="" width={size} height={size} style={{objectFit:"contain",filter:"brightness(0) invert(1)"}} data-seal="white"/>:null;
}

// The Medicuria mark, logo and hospital seal as SVG text.
// Types only: the code and the reasons are in marks.mjs; a change there is made here too.
export declare const BRAND:Readonly<{navy:string;blue:string;teal:string;mist:string;white:string}>;
export declare const SERIF:string;
export declare const SEAL_FONT:string;
export declare const SANS:string;
export declare function xml(value:unknown):string;
export declare function markSvg(options?:{fill?:string;wave?:string;px?:number;title?:string}):string;
export declare function logoSvg(options?:{fill?:string;wave?:string;ink?:string;descriptor?:boolean;height?:number}):string;
export declare function sealSvg(options?:{hospitalName?:string;city?:string;color?:string;px?:number;id?:string}):string;
export declare function uploadedSealUrl(mediaType:unknown,base64:unknown):string|null;

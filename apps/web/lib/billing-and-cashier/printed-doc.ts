/** One printed copy, as the billing service answers a print request: the stored document, its number, its copy number and the paper it is for. */
export type PrintedDoc={
 documentId:string;
 docNumber?:string;
 docCode?:string;
 signature?:string;
 sha256?:string;
 contentDigest?:string;
 qrDataUrl?:string;
 copyNo?:number;
 duplicate?:boolean;
 official?:boolean;
 locale?:string;
 /** The paper the hospital prints this document on (A4, A4 landscape, A5 or 80mm). */
 paper?:string;
};

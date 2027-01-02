// The photo of a member of staff (V1590): what the staff service answers, and the words of its refusals.
import {call,newKey,type Result} from "./client.ts";

export type KeptPhoto={id:string;version:number;uploadedAt:string;dataUrl:string};
export type PhotoView={photo:KeptPhoto|null;waiting:KeptPhoto|null;mayChange:boolean;mayDecide:boolean;maxBytes:number;confirmation:boolean};
export type WaitingPhoto=KeptPhoto&{staffId:string;name:string};
/** Said to every place that shows the photo of this person, so the card, the head of the page and the list change together. */
export const PHOTO_CHANGED="medicuria:staff-photo-changed";
/** The one list a page of staff asks for at once (StaffPhotoService.LIST). */
export const PHOTO_LIST=50;

/** Null: the signed-in person's own photo. */
export const photoPath=(staffId:string|null)=>staffId?`staff/${staffId}/photo`:"me/photo";
/** A picture that came from the service and nothing else: never an address of another site. */
export const isPicture=(v:unknown):v is string=>typeof v==="string"&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(v);
export const sizeWords=(bytes:number,fr:boolean)=>{const mb=bytes/1048576;return mb>=1?`${(Math.round(mb*10)/10).toLocaleString(fr?"fr-FR":"en-GB")} ${fr?"Mo":"MB"}`:`${Math.round(bytes/1024)} ${fr?"Ko":"KB"}`;};

async function base64(file:Blob):Promise<string>{
 const u=new Uint8Array(await file.arrayBuffer());let bin="";
 for(let i=0;i<u.length;i+=0x8000)bin+=String.fromCharCode(...u.subarray(i,i+0x8000));
 return btoa(bin);
}
export type Attempt={name:string;size:number;stamp:number;key:string};
/** The key of this file: pressed again after a lost answer, the same file is the same command and is stored once. */
export function attemptFor(last:Attempt|null,file:{name:string;size:number;lastModified:number}):Attempt{
 return last&&last.name===file.name&&last.size===file.size&&last.stamp===file.lastModified?last:{name:file.name,size:file.size,stamp:file.lastModified,key:newKey()};
}
export async function sendPhoto(staffId:string|null,file:File,key:string):Promise<Result<{status:string}>>{
 return call("POST",photoPath(staffId),{key,body:{contentBase64:await base64(file)}});
}
/** The small photos of the people on one page of a list. No photo, or no answer: the initials stay. */
export async function smallPhotos(ids:string[],signal?:AbortSignal):Promise<Record<string,string>>{
 if(!ids.length)return {};
 const r=await call<{photos:Record<string,string>}>("GET","staff-photos",{query:{ids:ids.slice(0,PHOTO_LIST).join(",")},signal});
 return r.ok&&r.data?.photos?Object.fromEntries(Object.entries(r.data.photos).filter(([,v])=>isPicture(v))):{};
}
export function photoRefusal(code:string,maxBytes:number,fr:boolean):string|null{
 switch(code){
  case "photo_too_large":case "payload_too_large":return fr?`Ce fichier est trop gros. Le maximum est ${sizeWords(maxBytes,true)}.`:`This file is too large. The most is ${sizeWords(maxBytes,false)}.`;
  case "photo_type_refused":return fr?"Ce fichier n’est pas une photo JPEG ou PNG.":"This file is not a JPEG or PNG photo.";
  case "photo_unreadable":return fr?"Cette photo ne peut pas être lue. Essayez-en une autre.":"This photo cannot be read. Try another one.";
  case "photo_too_many_pixels":return fr?"Cette photo a trop de points. Prenez-la avec une taille plus petite.":"This photo has too many dots. Take it at a smaller size.";
  case "stale_version":return fr?"Cette photo a changé entre-temps. La page montre maintenant la dernière.":"This photo changed in the meantime. The page now shows the latest one.";
  case "decider_is_subject":return fr?"Personne ne confirme sa propre photo.":"Nobody confirms their own photo.";
  case "permission_denied":return fr?"Votre hôpital ne vous permet pas de changer cette photo.":"Your hospital does not let you change this photo.";
  default:return null;
 }
}

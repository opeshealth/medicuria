/**
 * Where staff download the phone app (setting web.staffAppDownload). MEDICURIA_STAFF_APP_URL, or the address saved on the settings page, gives a hospital's own copy, for example on its
 * own server when phones have no internet; "off" hides the offer. An address that is not https is never offered: the file must arrive unchanged.
 */
export const STAFF_APP_DEFAULT="https://www.medicuria.com/downloads/Medicuria.apk";
export function staffAppAddress(env){
 const set=String(env?.MEDICURIA_STAFF_APP_URL??"").trim();
 if(set.toLowerCase()==="off")return null;
 if(!set)return STAFF_APP_DEFAULT;
 try{const url=new URL(set);return url.protocol==="https:"&&!url.username&&!url.password?url.href:null;}catch{return null;}
}

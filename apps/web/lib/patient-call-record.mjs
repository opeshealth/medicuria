/** What the page sends when staff record a telephone call to a patient. The route (patient-calls.mjs) checks it again. */
import {oneLine} from "./one-line.mjs";

/** The answers the service keeps; only a patient who was reached was told something. */
export const CALL_ANSWERS=["REACHED","NO_ANSWER","MESSAGE_LEFT","WRONG_NUMBER"];

/** The record without its command id. Empty fields are left out. */
export function callRecord({patientId,outcome,message,regarding,phone}){
 // Joining lines adds characters, so the length is cut afterwards.
 const said=oneLine(message).slice(0,1000).trim(),about=oneLine(regarding).slice(0,200).trim(),number=phone.trim();
 return {patientId:patientId.toLowerCase(),outcome,...(said?{message:said}:{}),...(about?{regarding:about}:{}),...(number?{numberDialled:number}:{})};
}

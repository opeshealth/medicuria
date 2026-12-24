import {call,type Result} from "./client.ts";
/**
 * The signed-in person's own shifts and attendance of today (M24 me/workday). The service refuses it (403) to an account that is not linked to a staff
 * file, so the link is read first (me/profile, open to every member of staff) and the workday is asked only for a linked one.
 * "not_linked" is said in words by the screen: Human Resources links the account, nothing has failed.
 */
export async function readMyWorkday<T>(signal?:AbortSignal,ask:typeof call=call):Promise<Result<T>>{
 const me=await ask<{linked?:boolean}>("GET","me/profile",{signal});
 if(me.ok&&me.data?.linked===false)return {ok:false,kind:"forbidden",status:403,code:"not_linked",details:[]};
 return ask<T>("GET","me/workday",{signal});
}

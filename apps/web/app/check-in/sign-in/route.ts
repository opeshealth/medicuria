import {NextRequest,NextResponse} from "next/server";
import {opsConfig,opsCookieDefaults} from "../../../lib/operations-auth";
import {CHECKIN_RETURN_COOKIE,pointToken} from "../../../lib/check-in/return.mjs";

/** Remembers the scanned point for ten minutes, then opens the normal sign-in page. It signs nobody in. */
export async function GET(request:NextRequest){
 const token=pointToken(request.nextUrl.searchParams.get("point"));
 const lang=request.nextUrl.searchParams.get("lang")==="fr"?"fr":"en";
 let origin:string;
 try{origin=opsConfig().webOrigin;}
 catch{return NextResponse.json({error:"operations_identity_unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});}
 const response=NextResponse.redirect(origin+"/login?lang="+lang,303);
 response.headers.set("Cache-Control","no-store");
 if(token)response.cookies.set(CHECKIN_RETURN_COOKIE,token,{...opsCookieDefaults,maxAge:600});
 return response;
}

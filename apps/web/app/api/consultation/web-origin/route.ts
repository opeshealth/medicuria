import {NextResponse} from "next/server";
import {opsConfig} from "../../../../lib/operations-auth";

export const dynamic="force-dynamic";
/** The configured web origin, for the address inside a consultation-point QR. It is the public address of this site and carries no data. */
export function GET(){
 try{return NextResponse.json({origin:opsConfig().webOrigin},{headers:{"Cache-Control":"no-store"}});}
 catch{return NextResponse.json({error:"web_origin_not_configured"},{status:503,headers:{"Cache-Control":"no-store"}});}
}

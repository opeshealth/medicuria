import {NextResponse} from "next/server";
import {opsBeginLogin} from "../../../../../lib/operations-auth";

export async function GET(){
 try{return await opsBeginLogin();}
 catch{return NextResponse.json({error:"operations_identity_unavailable"},{status:503});}
}

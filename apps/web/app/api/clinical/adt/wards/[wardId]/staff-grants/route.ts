import {writeWardPrivilegeGrant} from "../../../../../../../lib/adt-commands.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function POST(request:Request,{params}:{params:Promise<{wardId:string}>}):Promise<Response>{
 const {wardId}=await params;
 return writeWardPrivilegeGrant(request,wardId);
}

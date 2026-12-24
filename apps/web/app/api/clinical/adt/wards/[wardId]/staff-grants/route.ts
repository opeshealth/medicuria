/** Reads and changes which staff may work on one ward. The clinical service checks the right of the person who asks. */
import {readWardPrivilegeGrants,revokeWardPrivilegeGrant,writeWardPrivilegeGrant} from "../../../../../../../lib/adt-commands.mjs";
export const runtime="nodejs";
export const dynamic="force-dynamic";
export async function GET(request:Request,{params}:{params:Promise<{wardId:string}>}):Promise<Response>{
 const {wardId}=await params;
 return readWardPrivilegeGrants(request,wardId);
}
export async function POST(request:Request,{params}:{params:Promise<{wardId:string}>}):Promise<Response>{
 const {wardId}=await params;
 return writeWardPrivilegeGrant(request,wardId);
}
export async function DELETE(request:Request,{params}:{params:Promise<{wardId:string}>}):Promise<Response>{
 const {wardId}=await params;
 return revokeWardPrivilegeGrant(request,wardId);
}

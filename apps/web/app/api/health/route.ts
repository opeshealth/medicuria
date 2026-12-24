/** Health check of the web app itself. It says nothing about the services behind it. */
import {NextResponse} from "next/server";

export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function GET():Promise<Response>{
 return NextResponse.json(
  {status:"ok",service:"medicuria-web"},
  {status:200,headers:{"Cache-Control":"no-store"}}
 );
}

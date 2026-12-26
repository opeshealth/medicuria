import type {NextRequest} from "next/server";
import {searchInBody} from "../../../../../lib/search-in-body";
import {safeQuery} from "../../../../../lib/hr/proxy-policy";
/** Search in the staff list by name or staff number: the words come in the body, the other filters are those of the list. */
export async function POST(request:NextRequest){return searchInBody(request,{name:"hr",audience:"hr",origin:"MEDICURIA_HR_API_ORIGIN",path:"/api/v1/hr/staff",question:asked=>safeQuery(asked,"staff",true)});}

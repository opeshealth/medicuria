import type {NextRequest} from "next/server";
import {searchInBody} from "../../../../../lib/search-in-body";
import {safeQuery} from "../../../../../lib/nutrition/proxy-policy";
/** Search in the patients of the nutrition worklist: the words come in the body, the other filters are those of the list. */
export async function POST(request:NextRequest){return searchInBody(request,{name:"nutrition",audience:"nutrition",origin:"MEDICURIA_NUTRITION_API_ORIGIN",path:"/api/v1/nutrition/worklist",question:asked=>safeQuery(asked,"worklist",true)});}

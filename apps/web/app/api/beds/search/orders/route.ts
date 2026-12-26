import type {NextRequest} from "next/server";
import {searchInBody} from "../../../../../lib/search-in-body";
import {scopedQuery,upstreamRoute} from "../../../../../lib/beds/proxy-policy";
/** The doctor's order search: it asks in the body, like the patient search. */
export async function POST(request:NextRequest){return searchInBody(request,{name:"beds",audience:"clinical",origin:"MEDICURIA_CLINICAL_API_ORIGIN",path:upstreamRoute("order-search")!,question:asked=>scopedQuery("GET",asked,"order-search",true)});}

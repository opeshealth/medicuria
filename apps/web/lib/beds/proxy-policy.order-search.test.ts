/**
 * The bed proxy: the doctor's search over orders can only be read, with five known questions.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {policy,scopedQuery,upstreamRoute} from "./proxy-policy";
describe("beds proxy: doctor order search",()=>{
 it("is a read-only route mapped to the clinical order search",()=>{
  expect(policy("GET","order-search")).toBe(true);
  expect(policy("POST","order-search")).toBe(false);
  expect(upstreamRoute("order-search")).toBe("/api/v1/clinical/orders/search");
 });
 it("passes only the five closed keys, each once and well formed",()=>{
  const all=()=>new URLSearchParams("q=blood&kind=lab&from=2026-12-01&limit=50&patient=0F8FAD5B-D9CB-469F-A165-70867728950E");
  expect(scopedQuery("GET",all(),"order-search")).toBeNull(); // a search asks in the body
  const ok=scopedQuery("GET",all(),"order-search",true);
  expect(ok?.get("patient")).toBe("0f8fad5b-d9cb-469f-a165-70867728950e");
  expect(ok?.get("q")).toBe("blood");
  expect(scopedQuery("GET",new URLSearchParams("kind=blood"),"order-search")).toBeNull();
  expect(scopedQuery("GET",new URLSearchParams("facility=x"),"order-search")).toBeNull();
  expect(scopedQuery("GET",new URLSearchParams("q=a&q=b"),"order-search",true)).toBeNull();
  expect(scopedQuery("GET",new URLSearchParams("limit=500"),"order-search")).toBeNull();
 });
 it("keeps every other route query-free",()=>{
  expect(scopedQuery("GET",new URLSearchParams("q=a"),"occupancy")).toBeNull();
  expect(scopedQuery("GET",new URLSearchParams(),"occupancy")?.size).toBe(0);
 });
});

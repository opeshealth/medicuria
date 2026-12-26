/**
 * The doctor's search over orders: when it asks, and how rows are read; a malformed row is dropped.
 * Needs the installed npm packages (vitest); no browser or database.
 */
import {describe,expect,it} from "vitest";
import {orderSearch,parseOrderSearch} from "./order-search";
const P="0f8fad5b-d9cb-469f-a165-70867728950e",O="7c9e6679-7425-40de-944b-e07fc1f90ae7";
describe("doctor order search adapter",()=>{
 it("sends only a trimmed text of at least two characters",()=>{
  expect(orderSearch(" a ")).toBeNull();
  expect(typeof orderSearch(" blood ")).toBe("function"); // what it sends: tests/people_search_words.test.mjs
 });
 it("maps the contract rows to the Orders list keys and drops malformed rows",()=>{
  const rows=parseOrderSearch({items:[
   {kind:"lab",orderId:O.toUpperCase(),patientId:P,status:"REQUESTED",code:"FBC",display:"Full blood count",orderedAt:"2026-12-10T08:01:00Z",orderedBy:null},
   {kind:"imaging",orderId:O,patientId:P,status:"CANCELLED",code:"CXR",display:null,orderedAt:"2026-12-10T08:02:00Z",orderedBy:null},
   {kind:"blood",orderId:O,patientId:P},{kind:"medication",orderId:"x",patientId:P}],truncated:false,unavailable:[]});
  expect(rows).toEqual([
   {key:"lab"+O,kind:"lab",id:O,patientId:P,what:"Full blood count",status:"REQUESTED",at:"2026-12-10T08:01:00Z"},
   {key:"img"+O,kind:"img",id:O,patientId:P,what:"CXR",status:"CANCELLED",at:"2026-12-10T08:02:00Z"}]);
  expect(parseOrderSearch({})).toBeNull();
 });
});

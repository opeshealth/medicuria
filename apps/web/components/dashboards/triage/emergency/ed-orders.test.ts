import {describe,expect,it} from "vitest";
import {edOrdersUrl,isOpenOrder,NEW_ORDER_SCREEN,DOSE_SCREEN} from "./ed-orders";
describe("emergency file orders",()=>{
 const id="0B6F3C1E-9A7D-4C2B-8E1F-2A3B4C5D6E7F";
 it("asks the existing order search for one patient only",()=>{
  expect(edOrdersUrl(id)).toBe("/api/beds/proxy/order-search?patient="+id.toLowerCase()+"&limit=50");
  expect(edOrdersUrl("nope")).toBeNull();
 });
 it("treats finished orders as closed",()=>{
  const o=(status:string)=>({key:"k",kind:"rx" as const,id:"i",patientId:"p",what:null,status,at:null});
  expect(isOpenOrder(o("ACTIVE"))).toBe(true);
  expect(isOpenOrder(o("COMPLETED"))).toBe(false);
  expect(isOpenOrder(o("cancelled"))).toBe(false);
 });
 it("sends new orders and doses to the existing screens",()=>{
  expect(NEW_ORDER_SCREEN).toEqual({rx:"M08-S03",lab:"M11-S02",img:"M12-S02"});
  expect(DOSE_SCREEN).toBe("M09-S02");
 });
});

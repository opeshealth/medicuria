/**
 * A hospital seal is drawn in white only when its image has a transparent background.
 * Needs no database, browser or running service.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {transparentPng} from "../apps/web/lib/brand/transparent-png.mjs";

const chunk=(kind,data)=>{const b=Buffer.alloc(12+data.length);b.writeUInt32BE(data.length,0);b.write(kind,4,"latin1");Buffer.from(data).copy(b,8);return b;};
const png=(colour,...chunks)=>Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",[0,0,0,1,0,0,0,1,8,colour,0,0,0]),...chunks,chunk("IDAT",[0]),chunk("IEND",[])]).toString("base64");

test("a seal is shown in white only when its background can be transparent",()=>{
 assert.equal(transparentPng(png(6)),true);
 assert.equal(transparentPng(png(3,chunk("PLTE",[0,0,0]),chunk("tRNS",[0]))),true);
 assert.equal(transparentPng(png(3,chunk("PLTE",[0,0,0]))),false);
 assert.equal(transparentPng(png(2)),false);
 assert.equal(transparentPng(null),false);
 assert.equal(transparentPng("not a picture"),false);
});
